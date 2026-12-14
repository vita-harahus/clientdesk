-- ClientDesk: schema, roles, Row Level Security, storage rules and audit log.
-- The browser talks to these tables directly, so every rule lives here.
-- The UI only hides buttons; the database is what actually says no.
--
-- Rules in one paragraph:
--   * Several firms (organizations) share one database. Nobody ever reads another firm's rows.
--   * Firm admin: every client of their firm, users, invites, FAQ, audit log.
--   * Accountant: only the clients assigned to them.
--   * Client: only their own company.
--   * Staff (admin, accountant) must sign in with an authenticator code: without `aal2`
--     in their session they read nothing but their own profile.
--   * Nobody can change their own role. Open sign-up gives a client with no firm.
--   * Files live in a private bucket; the folder name decides who may read them.
--   * Every upload, review, status change, role change and file open is logged.

create extension if not exists pgcrypto;

-- ── Types ────────────────────────────────────────────────────────────────
create type public.app_role as enum ('admin', 'accountant', 'client');
create type public.period_status as enum ('documents', 'in_progress', 'review', 'filed');
create type public.item_status as enum ('missing', 'received', 'verified', 'needs_replacement');
create type public.doc_type as enum (
  'bank_statement', 'credit_card_statement', 'invoice', 'receipt',
  'payroll_report', 'loan_statement', 'tax_form', 'other'
);

-- ── Tables ───────────────────────────────────────────────────────────────
create table public.organizations (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  created_at  timestamptz not null default now()
);

create table public.clients (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references public.organizations (id),
  company_name   text not null check (length(company_name) between 1 and 200),
  industry       text not null default '',
  accountant_id  uuid,
  created_at     timestamptz not null default now()
);

create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  org_id       uuid references public.organizations (id),
  role         public.app_role not null default 'client',
  client_id    uuid references public.clients (id),
  full_name    text not null default '',
  email        text not null unique,
  title        text not null default '',
  mfa_enabled  boolean not null default false,
  created_at   timestamptz not null default now(),
  -- A client account belongs to exactly one company; staff to none.
  constraint client_link check ((role = 'client') or client_id is null)
);

alter table public.clients
  add constraint clients_accountant_fk foreign key (accountant_id) references public.profiles (id) on delete set null;

create table public.periods (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid not null references public.clients (id),
  label       text not null check (length(label) between 1 and 60),
  status      public.period_status not null default 'documents',
  due_date    date not null,
  created_at  timestamptz not null default now()
);

create table public.checklist_items (
  id         uuid primary key default gen_random_uuid(),
  period_id  uuid not null references public.periods (id) on delete cascade,
  title      text not null check (length(title) between 1 and 120),
  doc_type   public.doc_type not null default 'other',
  required   boolean not null default true,
  status     public.item_status not null default 'missing',
  note       text not null default '',
  sort       integer not null default 0
);

create table public.documents (
  id             uuid primary key default gen_random_uuid(),
  client_id      uuid not null references public.clients (id),
  item_id        uuid references public.checklist_items (id) on delete restrict,
  file_name      text not null,
  file_path      text not null unique,
  mime           text not null default 'application/octet-stream',
  size           bigint not null default 0,
  ai_type        public.doc_type,
  ai_period      text,
  ai_confidence  real check (ai_confidence between 0 and 1),
  ai_item_id     uuid references public.checklist_items (id) on delete set null,
  ai_reason      text not null default '',
  uploaded_by    uuid not null references public.profiles (id),
  created_at     timestamptz not null default now()
);

create table public.messages (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid not null references public.clients (id),
  author_id   uuid not null references public.profiles (id),
  body        text not null check (length(body) between 1 and 4000),
  created_at  timestamptz not null default now()
);

create table public.audit_log (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id),
  user_id     uuid references public.profiles (id) on delete set null,
  action      text not null,
  entity      text not null,
  entity_id   uuid,
  detail      text not null default '',
  created_at  timestamptz not null default now()
);

create table public.faq_entries (
  id        uuid primary key default gen_random_uuid(),
  org_id    uuid not null references public.organizations (id),
  question  text not null check (length(question) between 1 and 300),
  answer    text not null check (length(answer) between 1 and 2000)
);

create table public.invites (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations (id),
  email        text not null,
  role         public.app_role not null,
  client_id    uuid references public.clients (id),
  token        text not null unique default encode(gen_random_bytes(24), 'hex'),
  invited_by   uuid not null references public.profiles (id),
  expires_at   timestamptz not null default now() + interval '7 days',
  accepted_at  timestamptz,
  created_at   timestamptz not null default now(),
  constraint invite_client check ((role = 'client') = (client_id is not null))
);

create index on public.clients (org_id);
create index on public.clients (accountant_id);
create index on public.profiles (org_id);
create index on public.periods (client_id);
create index on public.checklist_items (period_id);
create index on public.documents (client_id);
create index on public.documents (item_id);
create index on public.messages (client_id, created_at);
create index on public.audit_log (org_id, created_at desc);

-- ── Who am I (security definer so policies can call them without recursion) ──
create function public.my_role() returns public.app_role
language sql stable security definer set search_path = '' as $$
  select role from public.profiles where id = auth.uid()
$$;

create function public.my_org() returns uuid
language sql stable security definer set search_path = '' as $$
  select org_id from public.profiles where id = auth.uid()
$$;

create function public.my_client() returns uuid
language sql stable security definer set search_path = '' as $$
  select client_id from public.profiles where id = auth.uid()
$$;

-- Staff need password + authenticator code (aal2). Clients may use 2FA but do not have to.
create function public.aal_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select p.role = 'client' from public.profiles p where p.id = auth.uid())
    or coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2',
    false)
$$;

create function public.can_see_client(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.clients c
    join public.profiles me on me.id = auth.uid()
    where c.id = cid
      and c.org_id = me.org_id
      and public.aal_ok()
      and (
        me.role = 'admin'
        or (me.role = 'accountant' and c.accountant_id = me.id)
        or (me.role = 'client' and me.client_id = c.id)
      )
  )
$$;

create function public.is_staff_of_client(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.can_see_client(cid) and public.my_role() in ('admin', 'accountant')
$$;

create function public.is_org_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.my_role() = 'admin' and public.aal_ok(), false)
$$;

create function public.period_client(pid uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select client_id from public.periods where id = pid
$$;

create function public.item_client(iid uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select p.client_id from public.checklist_items i join public.periods p on p.id = i.period_id where i.id = iid
$$;

create function public.client_accountant(cid uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select accountant_id from public.clients where id = cid
$$;

-- Internal: the only way rows get into audit_log.
create function public.write_audit(p_org uuid, p_action text, p_entity text, p_entity_id uuid, p_detail text)
returns void language sql security definer set search_path = '' as $$
  insert into public.audit_log (org_id, user_id, action, entity, entity_id, detail)
  values (p_org, auth.uid(), p_action, p_entity, p_entity_id, coalesce(p_detail, ''))
$$;
revoke execute on function public.write_audit(uuid, text, text, uuid, text) from public;

-- True when the change comes straight from a browser request, not from one of our functions.
create function public.from_browser() returns boolean
language sql stable as $$ select current_user in ('authenticated', 'anon') $$;

-- ── New accounts ─────────────────────────────────────────────────────────
-- An invite decides the firm, role and company. Open sign-up always gives a client with no firm.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  inv public.invites;
begin
  select * into inv from public.invites
   where token = new.raw_user_meta_data ->> 'invite_token'
     and lower(email) = lower(new.email)
     and accepted_at is null
     and expires_at > now()
   for update;

  if inv.id is not null then
    insert into public.profiles (id, org_id, role, client_id, full_name, email, title)
    values (new.id, inv.org_id, inv.role, inv.client_id,
            coalesce(new.raw_user_meta_data ->> 'full_name', ''), lower(new.email),
            case when inv.role = 'client' then 'Owner' else '' end);
    update public.invites set accepted_at = now() where id = inv.id;
    insert into public.audit_log (org_id, user_id, action, entity, entity_id, detail)
    values (inv.org_id, new.id, 'invite.accepted', 'invite', inv.id,
            coalesce(new.raw_user_meta_data ->> 'full_name', new.email) || ' joined as ' || inv.role);
  else
    insert into public.profiles (id, org_id, role, client_id, full_name, email)
    values (new.id, null, 'client', null, coalesce(new.raw_user_meta_data ->> 'full_name', ''), lower(new.email));
  end if;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ── Guards ───────────────────────────────────────────────────────────────
-- People may edit their own name and title. Role, firm, company, email and the 2FA flag
-- change only through the functions below, never by a direct update from the browser.
create function public.profiles_guard() returns trigger
language plpgsql as $$
begin
  if public.from_browser() and (
       new.role is distinct from old.role or new.org_id is distinct from old.org_id
    or new.client_id is distinct from old.client_id or new.email is distinct from old.email
    or new.mfa_enabled is distinct from old.mfa_enabled or new.id is distinct from old.id) then
    raise exception 'Only the firm admin can change roles and access.' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger profiles_guard before update on public.profiles
  for each row execute function public.profiles_guard();

-- The accountant of a client must be staff of the same firm.
create function public.clients_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare acc public.profiles;
begin
  if new.accountant_id is not null then
    select * into acc from public.profiles where id = new.accountant_id;
    if acc.id is null or acc.org_id is distinct from new.org_id or acc.role = 'client' then
      raise exception 'The accountant must work at the same firm.' using errcode = '42501';
    end if;
  end if;
  if tg_op = 'UPDATE' and new.org_id is distinct from old.org_id then
    raise exception 'A client cannot move to another firm.' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' then
    perform public.write_audit(new.org_id, 'client.created', 'client', new.id, new.company_name);
  elsif new.accountant_id is distinct from old.accountant_id then
    perform public.write_audit(new.org_id, 'client.accountant_changed', 'client', new.id,
      new.company_name || ': ' || coalesce((select full_name from public.profiles where id = old.accountant_id), 'nobody')
      || ' → ' || coalesce(acc.full_name, 'nobody'));
  end if;
  return new;
end $$;
create trigger clients_guard before insert or update on public.clients
  for each row execute function public.clients_guard();

-- Periods move one step at a time (forward, or back to fix a mistake) and never change client.
create function public.periods_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  steps public.period_status[] := array['documents', 'in_progress', 'review', 'filed'];
  org uuid := (select org_id from public.clients where id = new.client_id);
begin
  if tg_op = 'UPDATE' then
    if new.client_id is distinct from old.client_id then
      raise exception 'A period cannot move to another client.' using errcode = '42501';
    end if;
    if new.status is distinct from old.status then
      if abs(array_position(steps, new.status) - array_position(steps, old.status)) <> 1 then
        raise exception 'Move the period one step at a time.' using errcode = '42501';
      end if;
      perform public.write_audit(org, 'period.status_changed', 'period', new.id,
        new.label || ': ' || old.status || ' → ' || new.status);
    end if;
  else
    perform public.write_audit(org, 'period.created', 'period', new.id, new.label);
  end if;
  return new;
end $$;
create trigger periods_guard before insert or update on public.periods
  for each row execute function public.periods_guard();

create function public.items_audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  rec public.checklist_items := case when tg_op = 'DELETE' then old else new end;
  org uuid := (select c.org_id from public.periods p join public.clients c on c.id = p.client_id where p.id = rec.period_id);
begin
  if tg_op = 'UPDATE' and new.period_id is distinct from old.period_id then
    raise exception 'A checklist item cannot move to another period.' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' then
    -- create_period() copies a whole checklist at once; one "period.created" line is enough.
    if coalesce(current_setting('clientdesk.copying_checklist', true), '') <> 'on' then
      perform public.write_audit(org, 'checklist.item_added', 'checklist_item', new.id, new.title);
    end if;
  elsif tg_op = 'DELETE' then
    perform public.write_audit(org, 'checklist.item_removed', 'checklist_item', old.id, old.title);
  elsif new.status is distinct from old.status then
    perform public.write_audit(org,
      case new.status when 'verified' then 'document.verified'
                      when 'needs_replacement' then 'document.replacement_requested'
                      else 'checklist.status_changed' end,
      'checklist_item', new.id, new.title || ': ' || old.status || ' → ' || new.status);
  end if;
  return rec;
end $$;
create trigger items_audit before insert or update or delete on public.checklist_items
  for each row execute function public.items_audit();

-- Uploads: the server fills in who uploaded and checks the file sits in this client's folder.
-- A client's upload marks the checklist item as received. Staff can only re-sort a file.
create function public.documents_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  cli public.clients := (select c from public.clients c where c.id = new.client_id);
  item_title text;
begin
  if new.item_id is not null and public.item_client(new.item_id) is distinct from new.client_id then
    raise exception 'That checklist item belongs to another client.' using errcode = '42501';
  end if;
  if new.ai_item_id is not null and public.item_client(new.ai_item_id) is distinct from new.client_id then
    new.ai_item_id := null;
  end if;

  if tg_op = 'INSERT' then
    new.uploaded_by := coalesce(auth.uid(), new.uploaded_by);
    new.created_at := now();
    if split_part(new.file_path, '/', 1) <> cli.org_id::text
       or split_part(new.file_path, '/', 2) <> cli.id::text then
      raise exception 'Files must be stored in the client''s own folder.' using errcode = '42501';
    end if;
  else
    -- Only the checklist item may change after upload.
    if (new.client_id, new.file_name, new.file_path, new.mime, new.size, new.uploaded_by, new.created_at)
       is distinct from (old.client_id, old.file_name, old.file_path, old.mime, old.size, old.uploaded_by, old.created_at) then
      raise exception 'Uploaded files cannot be changed, only sorted.' using errcode = '42501';
    end if;
  end if;

  if new.item_id is not null and (tg_op = 'INSERT' or new.item_id is distinct from old.item_id) then
    update public.checklist_items set status = 'received', note = ''
     where id = new.item_id and status in ('missing', 'needs_replacement')
     returning title into item_title;
    item_title := coalesce(item_title, (select title from public.checklist_items where id = new.item_id));
  end if;

  perform public.write_audit(cli.org_id,
    case when tg_op = 'INSERT' then 'document.uploaded' else 'document.sorted' end,
    'document', new.id, new.file_name || coalesce(' → ' || item_title, case when tg_op = 'INSERT' then ' (unsorted)' else '' end));
  return new;
end $$;
create trigger documents_guard before insert or update on public.documents
  for each row execute function public.documents_guard();

create function public.faq_audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare rec public.faq_entries := case when tg_op = 'DELETE' then old else new end;
begin
  perform public.write_audit(rec.org_id, 'faq.updated', 'faq_entry', rec.id,
    case tg_op when 'INSERT' then 'Added' when 'DELETE' then 'Removed' else 'Edited' end || ': "' || rec.question || '"');
  return rec;
end $$;
create trigger faq_audit after insert or update or delete on public.faq_entries
  for each row execute function public.faq_audit();

-- ── Row Level Security ───────────────────────────────────────────────────
alter table public.organizations   enable row level security;
alter table public.profiles        enable row level security;
alter table public.clients         enable row level security;
alter table public.periods         enable row level security;
alter table public.checklist_items enable row level security;
alter table public.documents       enable row level security;
alter table public.messages        enable row level security;
alter table public.audit_log       enable row level security;
alter table public.faq_entries     enable row level security;
alter table public.invites         enable row level security;

create policy org_select on public.organizations for select to authenticated
  using (id = public.my_org() and public.aal_ok());

-- Your own profile is always readable (the app needs your role before the 2FA step).
create policy profiles_select on public.profiles for select to authenticated using (
  id = auth.uid()
  or (
    public.aal_ok() and org_id = public.my_org() and (
      public.my_role() = 'admin'
      or (public.my_role() = 'accountant' and (role <> 'client' or public.can_see_client(client_id)))
      or (public.my_role() = 'client' and (client_id = public.my_client() or id = public.client_accountant(public.my_client())))
    )
  )
);
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create policy clients_select on public.clients for select to authenticated using (public.can_see_client(id));
create policy clients_insert on public.clients for insert to authenticated
  with check (public.is_org_admin() and org_id = public.my_org());
create policy clients_update on public.clients for update to authenticated
  using (public.is_org_admin() and org_id = public.my_org()) with check (org_id = public.my_org());

create policy periods_select on public.periods for select to authenticated using (public.can_see_client(client_id));
create policy periods_insert on public.periods for insert to authenticated with check (public.is_staff_of_client(client_id));
create policy periods_update on public.periods for update to authenticated
  using (public.is_staff_of_client(client_id)) with check (public.is_staff_of_client(client_id));

create policy items_select on public.checklist_items for select to authenticated
  using (public.can_see_client(public.period_client(period_id)));
create policy items_insert on public.checklist_items for insert to authenticated
  with check (public.is_staff_of_client(public.period_client(period_id)));
create policy items_update on public.checklist_items for update to authenticated
  using (public.is_staff_of_client(public.period_client(period_id)))
  with check (public.is_staff_of_client(public.period_client(period_id)));
create policy items_delete on public.checklist_items for delete to authenticated
  using (public.is_staff_of_client(public.period_client(period_id)));

create policy documents_select on public.documents for select to authenticated using (public.can_see_client(client_id));
create policy documents_insert on public.documents for insert to authenticated with check (public.can_see_client(client_id));
create policy documents_update on public.documents for update to authenticated
  using (public.is_staff_of_client(client_id)) with check (public.is_staff_of_client(client_id));

create policy messages_select on public.messages for select to authenticated using (public.can_see_client(client_id));
create policy messages_insert on public.messages for insert to authenticated
  with check (public.can_see_client(client_id) and author_id = auth.uid());

create policy audit_select on public.audit_log for select to authenticated
  using (public.is_org_admin() and org_id = public.my_org());

create policy faq_select on public.faq_entries for select to authenticated
  using (org_id = public.my_org() and public.aal_ok());
create policy faq_write on public.faq_entries for all to authenticated
  using (public.is_org_admin() and org_id = public.my_org())
  with check (public.is_org_admin() and org_id = public.my_org());

create policy invites_select on public.invites for select to authenticated
  using (org_id = public.my_org() and public.aal_ok() and (public.my_role() = 'admin' or invited_by = auth.uid()));

-- The log, the firms and invites are written only by the functions in this file.
revoke insert, update, delete on public.audit_log, public.organizations, public.invites from anon, authenticated;
revoke delete on public.profiles, public.clients, public.periods, public.documents, public.messages from anon, authenticated;
revoke all on all tables in schema public from anon;

-- ── Functions the app calls (RPC) ────────────────────────────────────────
-- Invite someone. Admin: any role. Accountant: client users of their own clients only.
create function public.create_invite(p_email text, p_role public.app_role, p_client_id uuid)
returns public.invites language plpgsql security definer set search_path = '' as $$
declare
  inv public.invites;
  me public.profiles := (select p from public.profiles p where p.id = auth.uid());
begin
  if me.id is null or not public.aal_ok() then raise exception 'Please sign in.' using errcode = '42501'; end if;
  if me.role = 'client' then raise exception 'Clients cannot invite people.' using errcode = '42501'; end if;
  if me.role = 'accountant' and (p_role <> 'client' or not public.can_see_client(p_client_id)) then
    raise exception 'Accountants can invite clients only.' using errcode = '42501';
  end if;
  if p_role = 'client' and not public.can_see_client(p_client_id) then
    raise exception 'Pick a client of your firm.' using errcode = '42501';
  end if;
  if p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Enter a valid email address.'; end if;
  insert into public.invites (org_id, email, role, client_id, invited_by)
  values (me.org_id, lower(trim(p_email)), p_role, case when p_role = 'client' then p_client_id end, me.id)
  returning * into inv;
  perform public.write_audit(me.org_id, 'invite.created', 'invite', inv.id, 'Invited ' || inv.email || ' as ' || inv.role);
  return inv;
end $$;

-- What the invite page shows before sign-up. Works without signing in; reveals nothing else.
create function public.get_invite(p_token text)
returns table (email text, role public.app_role, org_name text, company_name text, status text)
language sql stable security definer set search_path = '' as $$
  select i.email, i.role, o.name, c.company_name,
         case when i.accepted_at is not null then 'accepted' when i.expires_at < now() then 'expired' else 'valid' end
  from public.invites i
  join public.organizations o on o.id = i.org_id
  left join public.clients c on c.id = i.client_id
  where i.token = p_token
$$;
grant execute on function public.get_invite(text) to anon, authenticated;

create function public.set_user_role(p_user uuid, p_role public.app_role, p_client_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare target public.profiles := (select p from public.profiles p where p.id = p_user);
begin
  if not public.is_org_admin() then raise exception 'Only the firm admin can change roles.' using errcode = '42501'; end if;
  if p_user = auth.uid() then raise exception 'You cannot change your own role.' using errcode = '42501'; end if;
  if target.id is null or target.org_id is distinct from public.my_org() then
    raise exception 'User not found.' using errcode = '42501';
  end if;
  if p_role = 'client' and not public.can_see_client(p_client_id) then
    raise exception 'Pick a client of your firm.' using errcode = '42501';
  end if;
  update public.profiles
     set role = p_role, client_id = case when p_role = 'client' then p_client_id end
   where id = p_user;
  perform public.write_audit(target.org_id, 'user.role_changed', 'profile', p_user,
    target.full_name || ': ' || target.role || ' → ' || p_role);
end $$;

-- Open a new period with the same checklist as the client's last one.
create function public.create_period(p_client_id uuid, p_label text, p_due date)
returns public.periods language plpgsql security definer set search_path = '' as $$
declare
  prev uuid;
  per public.periods;
begin
  if not public.is_staff_of_client(p_client_id) then raise exception 'Not your client.' using errcode = '42501'; end if;
  select id into prev from public.periods where client_id = p_client_id order by created_at desc limit 1;
  insert into public.periods (client_id, label, due_date) values (p_client_id, p_label, p_due) returning * into per;
  perform set_config('clientdesk.copying_checklist', 'on', true);
  insert into public.checklist_items (period_id, title, doc_type, required, sort)
  select per.id, title, doc_type, required, sort from public.checklist_items where period_id = prev;
  perform set_config('clientdesk.copying_checklist', 'off', true);
  return per;
end $$;

-- Called when someone opens a file, right before the app asks Storage for a short-lived link.
create function public.log_document_open(p_doc uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.documents := (select x from public.documents x where x.id = p_doc);
begin
  if d.id is null or not public.can_see_client(d.client_id) then
    raise exception 'Document not found.' using errcode = '42501';
  end if;
  perform public.write_audit((select org_id from public.clients where id = d.client_id),
    'document.opened', 'document', d.id, d.file_name);
end $$;

create function public.log_sign_in() returns void
language plpgsql security definer set search_path = '' as $$
declare org uuid := public.my_org();
begin
  if org is not null and public.aal_ok() then
    perform public.write_audit(org, 'auth.signed_in', 'profile', auth.uid(),
      case when coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2' then 'Signed in with password + authenticator code'
           else 'Signed in with password' end);
  end if;
end $$;

-- Copies "has a verified authenticator" from Supabase Auth into the profile (shown to the admin).
create function public.sync_mfa() returns void
language plpgsql security definer set search_path = '' as $$
declare
  has_factor boolean := exists (select 1 from auth.mfa_factors where user_id = auth.uid() and status = 'verified');
  before boolean := (select mfa_enabled from public.profiles where id = auth.uid());
begin
  update public.profiles set mfa_enabled = has_factor where id = auth.uid();
  if has_factor and not coalesce(before, false) and public.my_org() is not null then
    perform public.write_audit(public.my_org(), 'auth.mfa_enabled', 'profile', auth.uid(), 'Turned on two-step sign-in');
  end if;
end $$;

revoke execute on all functions in schema public from anon;
grant execute on function public.get_invite(text) to anon;

-- ── File storage ─────────────────────────────────────────────────────────
-- Private bucket. Path: <org_id>/<client_id>/<document_id>/<file name>.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', false, 26214400, array[
  'application/pdf', 'image/jpeg', 'image/png', 'image/heic', 'image/webp',
  'application/zip', 'text/csv', 'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do nothing;

create function public.storage_client(path text) returns uuid
language sql immutable as $$
  select case when split_part(path, '/', 2) ~ '^[0-9a-f-]{36}$' then split_part(path, '/', 2)::uuid end
$$;

create function public.storage_path_ok(path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.clients c
    where c.id = public.storage_client(path) and split_part(path, '/', 1) = c.org_id::text
  ) and public.can_see_client(public.storage_client(path))
$$;

create policy documents_read on storage.objects for select to authenticated
  using (bucket_id = 'documents' and public.storage_path_ok(name));
create policy documents_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and public.storage_path_ok(name));
-- No update or delete policy: uploaded files stay as they were sent.
