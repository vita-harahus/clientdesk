-- Access checks for ClientDesk, run against a real Postgres with the migration and seed loaded.
-- Two firms, and in each: 1 admin, 1 accountant and 2 client users.
--   Ledgerline: admin@ledgerline.demo, marcus@ (accountant), elena@juniperoak, sam@northsidephysio
--   Brightbook: admin@brightbook.demo, nadia@ (accountant), tom@pinecrestauto, isla@harborviewflorist
-- Each block runs as one person (role "authenticated" + their JWT claims, like a browser request).
-- A failed check raises an error and stops the run.
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null

create or replace function pg_temp.login(email text, aal text default 'aal2') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id from auth.users u where u.email = login.email), 'aal', aal)::text, false);
  set role authenticated;
end $$;

create or replace function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'FAIL: %', what; end if;
  raise notice 'PASS: %', what;
end $$;

create or replace function pg_temp.affected(stmt text) returns int language plpgsql as $$
declare n int;
begin
  execute stmt;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function pg_temp.refused(stmt text, what text) returns void language plpgsql as $$
begin
  begin
    execute stmt;
  exception when insufficient_privilege or raise_exception then
    raise notice 'PASS: % (refused)', what;
    return;
  end;
  raise exception 'FAIL: % was allowed', what;
end $$;

-- Every account in the matrix: what it should see.
create temp table matrix (email text, firm text, role text, clients int, people int);
insert into matrix values
  ('admin@ledgerline.demo',          'Ledgerline Accounting', 'admin',      10, 14),
  ('marcus@ledgerline.demo',         'Ledgerline Accounting', 'accountant',  5,  9),
  ('elena@juniperoak.demo',          'Ledgerline Accounting', 'client',      1,  3),
  ('sam@northsidephysio.demo',       'Ledgerline Accounting', 'client',      1,  2),
  ('admin@brightbook.demo',          'Brightbook CPA',        'admin',       3,  5),
  ('nadia@brightbook.demo',          'Brightbook CPA',        'accountant',  2,  4),
  ('tom@pinecrestauto.demo',         'Brightbook CPA',        'client',      1,  2),
  ('isla@harborviewflorist.demo',    'Brightbook CPA',        'client',      1,  2);
grant select on matrix to authenticated;

-- A file in each of two clients' folders (one per firm), uploaded the way the app does it.
insert into storage.objects (bucket_id, name)
select 'documents', d.file_path from documents d
where d.id in ((select id from documents where client_id = '00000000-0000-4000-8002-000000000001' limit 1),
               (select id from documents where client_id = '00000000-0000-4000-8002-000000000011' limit 1));

-- ── Nobody signed in ──
set role anon;
select pg_temp.refused($$ select count(*) from clients $$, 'anonymous reads clients');
select pg_temp.refused($$ select count(*) from documents $$, 'anonymous reads documents');
select pg_temp.check((select count(*) from storage.objects) = 0, 'anonymous sees no files');
select pg_temp.check((select status from get_invite('demo-invite-accountant')) = 'valid', 'anonymous can look up an invite by its link');
select pg_temp.check((select count(*) from get_invite('not-a-real-token')) = 0, 'a made-up invite link shows nothing');
reset role;

-- ── The matrix: each account sees only its own firm, and only its own clients ──
do $$
declare m record;
begin
  for m in select * from matrix loop
    perform pg_temp.login(m.email);
    perform pg_temp.check((select count(*) from clients) = m.clients, format('%s sees %s client(s)', m.email, m.clients));
    perform pg_temp.check(not exists (select 1 from clients c join organizations o on o.id = c.org_id where o.name <> m.firm)
      and (select count(*) from organizations) = 1 and (select name from organizations) = m.firm,
      format('%s sees only %s', m.email, m.firm));
    perform pg_temp.check((select count(*) from profiles) = m.people, format('%s sees %s people', m.email, m.people));
    perform pg_temp.check(not exists (select 1 from documents d where d.client_id not in (select id from clients))
      and not exists (select 1 from periods p where p.client_id not in (select id from clients))
      and not exists (select 1 from messages x where x.client_id not in (select id from clients)),
      format('%s sees documents, periods and messages of own clients only', m.email));
    perform pg_temp.check(not exists (select 1 from storage.objects o where public.storage_client(o.name) not in (select id from clients)),
      format('%s reads files of own clients only', m.email));
    perform pg_temp.check((select count(*) from audit_log) = 0 or (m.role = 'admin' and not exists (
      select 1 from audit_log a where a.org_id <> (select org_id from profiles where id = auth.uid()))),
      format('%s reads the audit log only as admin of own firm', m.email));
    perform pg_temp.check(not exists (select 1 from faq_entries f join organizations o on o.id = f.org_id where o.name <> m.firm),
      format('%s reads own firm''s FAQ only', m.email));
    perform pg_temp.refused($q$ update profiles set role = case when role = 'admin' then 'accountant' else 'admin' end::app_role
      where id = auth.uid() $q$, format('%s changes own role', m.email));
    perform pg_temp.refused($q$ update profiles set org_id = case when org_id = '00000000-0000-4000-8000-000000000001'
      then '00000000-0000-4000-8000-000000000002' else '00000000-0000-4000-8000-000000000001' end::uuid where id = auth.uid() $q$,
      format('%s moves themselves to the other firm', m.email));
    if m.role = 'client' then
      perform pg_temp.refused($q$ update profiles set client_id = '00000000-0000-4000-8002-000000000013' where id = auth.uid() $q$,
        format('%s moves themselves to another company', m.email));
    end if;
    perform pg_temp.refused($q$ update profiles set mfa_enabled = not mfa_enabled where id = auth.uid() $q$,
      format('%s fakes the 2FA flag', m.email));
    perform pg_temp.refused($q$ select set_user_role(auth.uid(), 'admin', null) $q$, format('%s changes own role by function', m.email));
    perform pg_temp.refused($q$ insert into audit_log (org_id, action, entity) values ((select id from organizations limit 1), 'fake', 'x') $q$,
      format('%s writes to the audit log', m.email));
    reset role;
  end loop;
end $$;

-- ── Two-step sign-in for staff ──
select pg_temp.login('marcus@ledgerline.demo', 'aal1');
select pg_temp.check((select count(*) from clients) = 0, 'accountant without authenticator code sees no clients');
select pg_temp.check((select count(*) from profiles) = 1, 'accountant without authenticator code sees only own profile');
select pg_temp.check((select count(*) from documents) = 0, 'accountant without authenticator code sees no documents');
reset role;
select pg_temp.login('admin@ledgerline.demo', 'aal1');
select pg_temp.check((select count(*) from audit_log) = 0, 'admin without authenticator code cannot read the audit log');
reset role;
select pg_temp.login('elena@juniperoak.demo', 'aal1');
select pg_temp.check((select count(*) from clients) = 1, 'client without 2FA still sees own company');
reset role;

-- ── Client (Elena, Juniper & Oak) ──
select pg_temp.login('elena@juniperoak.demo');
create temp table t_missing as
  select i.id from checklist_items i join periods p on p.id = i.period_id
  where i.status = 'missing' and p.status = 'documents' limit 1;
create temp table t_other_item as
  select i.id from checklist_items i limit 0;
reset role;
insert into t_other_item select i.id from checklist_items i join periods p on p.id = i.period_id
  where p.client_id = '00000000-0000-4000-8002-000000000002' limit 1;
select pg_temp.login('elena@juniperoak.demo');
select pg_temp.check((select count(*) from t_missing) = 1, 'client has a missing item to upload');
-- Upload the way the app does: the file to storage, then the row.
insert into storage.objects (bucket_id, name)
values ('documents', '00000000-0000-4000-8000-000000000001/00000000-0000-4000-8002-000000000001/11111111-1111-4111-8111-111111111111/statement.pdf');
insert into documents (id, client_id, item_id, file_name, file_path, mime, size, uploaded_by)
values ('11111111-1111-4111-8111-111111111111', '00000000-0000-4000-8002-000000000001', (select id from t_missing), 'statement.pdf',
  '00000000-0000-4000-8000-000000000001/00000000-0000-4000-8002-000000000001/11111111-1111-4111-8111-111111111111/statement.pdf',
  'application/pdf', 1000, '00000000-0000-4000-8001-000000000002');
select pg_temp.check((select uploaded_by from documents where id = '11111111-1111-4111-8111-111111111111') = auth.uid(),
  'the database records the real uploader, not what the browser sent');
select pg_temp.check((select status from checklist_items where id = (select id from t_missing)) = 'received', 'upload marks the item as received');
select pg_temp.refused($$ insert into storage.objects (bucket_id, name) values ('documents',
  '00000000-0000-4000-8000-000000000001/00000000-0000-4000-8002-000000000002/x/evil.pdf') $$, 'client uploads a file into another client''s folder');
select pg_temp.refused($$ insert into storage.objects (bucket_id, name) values ('documents',
  '00000000-0000-4000-8000-000000000002/00000000-0000-4000-8002-000000000001/x/evil.pdf') $$, 'client uploads a file under the wrong firm');
select pg_temp.refused($$ insert into documents (client_id, file_name, file_path, uploaded_by) values
  ('00000000-0000-4000-8002-000000000002', 'a.pdf', 'x/y/z/a.pdf', auth.uid()) $$, 'client adds a document to another client');
select pg_temp.refused($$ insert into documents (client_id, item_id, file_name, file_path, uploaded_by) values
  ('00000000-0000-4000-8002-000000000001', (select id from t_other_item), 'a.pdf',
   '00000000-0000-4000-8000-000000000001/00000000-0000-4000-8002-000000000001/z/a.pdf', auth.uid()) $$,
  'client files a document under another client''s checklist');
select pg_temp.refused($$ insert into documents (client_id, file_name, file_path, uploaded_by) values
  ('00000000-0000-4000-8002-000000000001', 'a.pdf', 'somewhere/else/a.pdf', auth.uid()) $$, 'client stores a file outside the company folder');
select pg_temp.check(pg_temp.affected($$ update checklist_items set status = 'verified' $$) = 0, 'client cannot mark own documents as verified');
select pg_temp.check(pg_temp.affected($$ update periods set status = 'filed' $$) = 0, 'client cannot change the work status');
select pg_temp.check(pg_temp.affected($$ update documents set item_id = null $$) = 0, 'client cannot re-sort files');
select pg_temp.refused($$ delete from documents $$, 'client deletes documents');
insert into messages (client_id, author_id, body) values ('00000000-0000-4000-8002-000000000001', auth.uid(), 'Uploaded the statement.');
select pg_temp.refused($$ insert into messages (client_id, author_id, body) values
  ('00000000-0000-4000-8002-000000000002', auth.uid(), 'hi') $$, 'client writes into another client''s thread');
select pg_temp.refused($$ insert into messages (client_id, author_id, body) values
  ('00000000-0000-4000-8002-000000000001', (select accountant_id from clients limit 1), 'fake') $$, 'client writes a message in the accountant''s name');
select pg_temp.refused($$ insert into faq_entries (org_id, question, answer) values (
  '00000000-0000-4000-8000-000000000001', 'q', 'a') $$, 'client edits the FAQ');
select pg_temp.refused($$ select create_invite('friend@example.com', 'client', '00000000-0000-4000-8002-000000000001') $$, 'client invites someone');
select pg_temp.refused($$ select log_document_open((select id from t_other_item)) $$, 'client opens a file it cannot see');
reset role;

-- ── Accountant (Marcus) ──
select pg_temp.login('marcus@ledgerline.demo');
select pg_temp.check(not exists (select 1 from clients where accountant_id <> auth.uid()), 'accountant sees only assigned clients');
update checklist_items set status = 'verified' where id = (select id from t_missing);
select pg_temp.check((select status from checklist_items where id = (select id from t_missing)) = 'verified', 'accountant verifies a document');
select log_document_open('11111111-1111-4111-8111-111111111111');
select pg_temp.check(pg_temp.affected($$ update checklist_items set status = 'verified'
  where period_id in (select id from periods where client_id = '00000000-0000-4000-8002-000000000006') $$) = 0,
  'accountant cannot touch another accountant''s client');
select pg_temp.refused($$ update periods set status = 'filed'
  where client_id = '00000000-0000-4000-8002-000000000001' and status = 'documents' $$, 'accountant skips straight to Filed');
select pg_temp.check(pg_temp.affected($$ update periods set status = 'in_progress'
  where client_id = '00000000-0000-4000-8002-000000000001' and status = 'documents' $$) = 1, 'accountant moves a period one step');
select pg_temp.refused($$ update documents set file_name = 'renamed.pdf' where id = '11111111-1111-4111-8111-111111111111' $$, 'accountant edits an uploaded file''s details');
select pg_temp.check(pg_temp.affected($$ update clients set accountant_id = auth.uid() $$) = 0,
  'accountant cannot reassign clients (only the admin can)');
select pg_temp.refused($$ select create_invite('new@ledgerline.demo', 'accountant', null) $$, 'accountant invites an accountant');
select pg_temp.refused($$ select create_invite('x@example.com', 'client', '00000000-0000-4000-8002-000000000006') $$, 'accountant invites a user to someone else''s client');
select pg_temp.check((select role from create_invite('ops@juniperoak.demo', 'client', '00000000-0000-4000-8002-000000000001')) = 'client',
  'accountant invites a user to their own client');
select pg_temp.refused($$ select set_user_role((select id from profiles where email = 'elena@juniperoak.demo'), 'accountant', null) $$, 'accountant changes someone''s role');
create temp table t_period as select (create_period('00000000-0000-4000-8002-000000000001', 'December 2026', current_date + 30)).id;
select pg_temp.check((select count(*) from checklist_items where period_id = (select id from t_period)) >= 4, 'new period copies the last checklist');
reset role;

-- ── Admin (Hannah, Ledgerline) ──
select pg_temp.login('admin@ledgerline.demo');
select pg_temp.check(exists (select 1 from audit_log where action = 'document.uploaded' and entity_id = '11111111-1111-4111-8111-111111111111'), 'audit log shows the upload');
select pg_temp.check(exists (select 1 from audit_log where action = 'document.verified'), 'audit log shows the review');
select pg_temp.check(exists (select 1 from audit_log where action = 'document.opened' and entity_id = '11111111-1111-4111-8111-111111111111'), 'audit log shows who opened the file');
select pg_temp.check(exists (select 1 from audit_log where action = 'period.status_changed' and detail like '%documents → in_progress%'), 'audit log shows the status change');
select pg_temp.refused($$ select set_user_role(auth.uid(), 'client', '00000000-0000-4000-8002-000000000001') $$, 'admin changes their own role');
select pg_temp.refused($$ update clients set accountant_id = (select id from profiles where email = 'elena@juniperoak.demo')
  where id = '00000000-0000-4000-8002-000000000001' $$, 'admin assigns a client user as accountant');
update clients set accountant_id = (select id from profiles where email = 'priya@ledgerline.demo') where id = '00000000-0000-4000-8002-000000000002';
select pg_temp.check(exists (select 1 from audit_log where action = 'client.accountant_changed' and detail like 'Northside Physio%Priya Shah'), 'reassigning a client is logged');
select set_user_role((select id from profiles where email = 'ben@juniperoak.demo'), 'client', '00000000-0000-4000-8002-000000000003');
select pg_temp.check((select client_id from profiles where email = 'ben@juniperoak.demo') = '00000000-0000-4000-8002-000000000003', 'admin moves a client user to another company');
select pg_temp.refused($$ select set_user_role((select id from profiles where email = 'tom@pinecrestauto.demo'), 'admin', null) $$, 'admin changes a user of another firm');
select pg_temp.refused($$ select create_invite('x@example.com', 'client', '00000000-0000-4000-8002-000000000011') $$, 'admin invites someone into another firm''s client');
create temp table t_inv as select token from create_invite('jamie@example.com', 'accountant', null);
reset role;

-- ── Admin of the other firm (Oliver, Brightbook) ──
select pg_temp.login('admin@brightbook.demo');
select pg_temp.check((select count(*) from documents where id = '11111111-1111-4111-8111-111111111111') = 0, 'other firm cannot see the new upload');
select pg_temp.check(not exists (select 1 from storage.objects where name like '00000000-0000-4000-8000-000000000001/%'), 'other firm cannot read Ledgerline files');
select pg_temp.check(pg_temp.affected($$ update clients set company_name = 'x' where org_id = '00000000-0000-4000-8000-000000000001' $$) = 0, 'other firm cannot edit Ledgerline clients');
select pg_temp.refused($$ select log_document_open('11111111-1111-4111-8111-111111111111') $$, 'other firm opens a Ledgerline file');
select pg_temp.refused($$ insert into clients (org_id, company_name) values ('00000000-0000-4000-8000-000000000001', 'Sneaky Ltd') $$, 'other firm adds a client to Ledgerline');
reset role;

-- ── Sign-up: an invite decides the role; open sign-up gets nothing ──
insert into auth.users (id, email, raw_user_meta_data) values
  ('22222222-2222-4222-8222-222222222222', 'jamie@example.com', json_build_object('full_name', 'Jamie Cole', 'invite_token', (select token from t_inv))::jsonb),
  ('33333333-3333-4333-8333-333333333333', 'stranger@example.com', '{"full_name":"Stranger","invite_token":"guess"}'::jsonb),
  ('44444444-4444-4444-8444-444444444444', 'reuse@example.com', json_build_object('invite_token', (select token from t_inv))::jsonb);
select pg_temp.check((select role from profiles where email = 'jamie@example.com') = 'accountant'
  and (select org_id from profiles where email = 'jamie@example.com') = '00000000-0000-4000-8000-000000000001', 'invite link gives the invited role and firm');
select pg_temp.check((select role from profiles where email = 'stranger@example.com') = 'client'
  and (select org_id from profiles where email = 'stranger@example.com') is null, 'open sign-up gives a client with no firm');
select pg_temp.check((select org_id from profiles where email = 'reuse@example.com') is null, 'an invite works once and only for its email');
select pg_temp.login('stranger@example.com');
select pg_temp.check((select count(*) from clients) = 0 and (select count(*) from documents) = 0 and (select count(*) from profiles) = 1,
  'a self-registered account sees nothing but itself');
select pg_temp.refused($$ update profiles set role = 'admin', org_id = '00000000-0000-4000-8000-000000000001' where id = auth.uid() $$,
  'a self-registered account promotes itself');
reset role;

\o
\echo 'All access checks passed.'
