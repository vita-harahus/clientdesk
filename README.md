# ClientDesk

**A client portal for a small accounting firm: clients upload their monthly documents to one place, accountants see who is missing what, and nobody chases files through email threads again.**

Each client gets a checklist for the month (bank statements, payroll, receipts), uploads files from the browser, and messages their accountant in one thread. Accountants see only their own clients, the firm admin sees everyone, and every action lands in an audit log. AI suggests which checklist item an upload belongs to, drafts reminder messages, and answers simple client questions, while a person always confirms.

> Demo firm: _Ledgerline Accounting_, with ten made-up small-business clients. A second firm, _Brightbook CPA_, shows that firms never see each other's data. All data is made up.

![Client home](docs/screenshots/client-home.png)

## Try it

**Live demo: [vita-harahus.github.io/clientdesk](https://vita-harahus.github.io/clientdesk/)**. Pick a demo account on the sign-in page, no sign-up needed.

Or run it locally:

```bash
npm install
npm run dev
```

Then open `http://localhost:5173` and pick a demo account. No accounts, keys or servers needed: in demo mode the data and files live in your browser, and **Reset demo** in the sidebar brings everything back.

| Account                    | Role       | What they see                                      |
| -------------------------- | ---------- | -------------------------------------------------- |
| `admin@ledgerline.demo`    | Firm admin | Every client, team and invites, audit log          |
| `marcus@ledgerline.demo`   | Accountant | Only the 5 clients assigned to Marcus              |
| `elena@juniperoak.demo`    | Client     | Juniper & Oak Bakery: checklist, uploads, messages |
| `sam@northsidephysio.demo` | Client     | Northside Physio, a client with overdue documents  |
| `admin@brightbook.demo`    | Firm admin | A second firm, to show the walls between firms     |

Password for all of them: `demo1234`.

Staff sign in with two-factor authentication. In demo mode a small **Demo authenticator app** appears on the screen with a real, changing 6-digit code (standard TOTP), so you can try the step without a phone.

## The problem

A small bookkeeping firm closes the books for a few dozen businesses every month. The documents arrive as email attachments, WhatsApp photos and shared-drive links. Accountants keep a private spreadsheet of who has sent what, spend the first week of every month chasing the same people, and sometimes work from the wrong file. Clients don't know what is still missing, and sensitive files sit in inboxes forever.

## The solution

- **For the client:** one page that says what is needed this month, a progress bar, drag-and-drop upload, and one message thread with their accountant.
- **For the accountant:** a caseload view that sorts clients by what needs attention (new files to review, overdue, waiting on the client), a client page to verify files or ask for a replacement, and a one-click reminder draft.
- **For the firm admin:** people and roles, invites, client assignments, help answers for the assistant, and a full audit log.

### The monthly flow

1. The accountant opens a period with a checklist for the client.
2. The client uploads files. AI suggests the matching checklist item; the client confirms or picks "Not sure".
3. The accountant verifies each file or asks for a replacement with a note.
4. The period moves through **Collecting documents → In progress → Review → Filed**, one step at a time (staff only, and each move is logged).

## AI features (a person always confirms)

| Feature         | Who uses it | What it does                                                                          |
| --------------- | ----------- | ------------------------------------------------------------------------------------- |
| Sort upload     | Client      | Reads the file name and type, suggests the checklist item and document type           |
| Draft reminder  | Accountant  | Writes a polite reminder listing exactly what is missing; editable before send        |
| Quick questions | Client      | Answers from the firm's help notes; anything else becomes a message to the accountant |

In demo mode these run as simple rules in the browser. With Supabase they run in the `ai` Edge Function through the Claude API, with structured output checked against a schema. The model is set by the `ANTHROPIC_MODEL` secret.

The function also turns on the API's server-side **refusal fallback** (`fallbacks: "default"`): if the model declines a request, the API retries it on a fallback model automatically. You can remove the `betas` and `fallbacks` lines in `supabase/functions/ai/handlers.ts` if you don't want that.

## Security

- **Row Level Security on every table.** A client reads only their own company, an accountant only assigned clients, an admin only their own firm. The same rules guard the private `documents` storage bucket.
- **Two-factor sign-in for staff** (Supabase Auth MFA, TOTP). Staff policies require an `aal2` session.
- **Audit log written by database triggers**, so it can't be skipped from the browser, and only admins can read it.
- **Invites** with single-use tokens that expire; roles can't be changed by the person themselves.
- **Tested:** `npm run test:rls` runs 159 access checks against a throwaway Postgres (who can read, write, upload, move a period, change a role, read the audit log). `npm test` runs 35 app tests, including the same rules in the demo backend, the main screens in each role, and a guard against horizontal scrolling.

The readable version of the rules is `src/lib/permissions.ts`; the enforced version is `supabase/migrations/`.

## Tech stack

- **Front end:** React 19, TypeScript, Vite, Tailwind CSS v4, Radix UI, React Router, lucide icons
- **Back end:** Supabase (Postgres, Auth with MFA, Storage, Edge Functions)
- **AI:** Claude API via the Anthropic TypeScript SDK, structured output with Zod schemas
- **Tests:** Vitest and Testing Library for the app, plain SQL against Postgres for the access rules, oxlint

One `DataApi` interface has two implementations: a demo backend (localStorage and IndexedDB) that mirrors the database rules, and a Supabase backend. The app picks one from `.env`.

## How it was built

I designed the screens, the roles and the monthly flow, then built the app with Claude Code. I set the scope and the edge cases (a client who uploads the wrong file, an accountant who must not see a colleague's clients, a second firm in the same database, a period moved by mistake) and checked every screen in each role.

## Change the look

All colours, fonts, radii and shadows are design tokens in `src/index.css` (the `@theme` block): text, backgrounds, the sidebar, the brand green and honey accent, and the colours for each period and checklist status. Change them there and every screen follows. Shared pieces live in `src/components/ui/`.

## Connect your own Supabase (optional)

1. Create a project at supabase.com and copy its URL and anon key into `.env` (see `.env.example`).
2. Apply the schema: `supabase link --project-ref <your-ref>` then `supabase db push`.
3. Load demo data: run `supabase/seed.sql` in the SQL editor (regenerate it with `npm run seed:sql`). Staff set up their authenticator app on first sign-in.
4. For AI features, set the server secrets and deploy the function:
   ```bash
   supabase secrets set ANTHROPIC_API_KEY=<your key> ANTHROPIC_MODEL=<a current Claude model ID>
   supabase functions deploy ai
   ```
5. `npm run dev` now uses Supabase. Sign in with the same demo emails and `demo1234`.

## Scripts

| Command               | What it does                                 |
| --------------------- | -------------------------------------------- |
| `npm run dev`         | Start the app                                |
| `npm run build`       | Type-check and build                         |
| `npm test`            | App, rules and screen tests                  |
| `npm run test:rls`    | Access checks against a throwaway Postgres   |
| `npm run typecheck`   | App and Edge Function types                  |
| `npm run lint`        | Lint with oxlint                             |
| `npm run screenshots` | Save case screenshots to `docs/screenshots/` |

Screenshots need a browser once: `npx playwright install chromium`. `npm run test:rls` needs Postgres 15+ installed locally (see `scripts/test-rls.sh`).

## What I would build next

- Email reminders on a schedule, with the accountant's approval
- Signed engagement letters and year-end tax packs
- Bank feed connections instead of statement uploads
- A mobile camera flow for receipts
