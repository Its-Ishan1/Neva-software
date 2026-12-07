# Neva — internal business management app

One secure web app for your company staff and owners: customers & leads, projects, tasks, invoices & payments, expenses,
company stock/assets, files, an owner overview, and an owner-only settings area. Staff-only (no public sign-up, no customer portal).

**Stack**: Next.js 15 (App Router, TypeScript) · Supabase (Postgres, Auth, private Storage) · Tailwind · Zod.

## Who sees what
| | Owner (`admin`) | Manager | Staff |
|---|---|---|---|
| Overview: customers, projects, work progress, customer payments | ✔ | ✔ | “My work”: own tasks, projects (with progress), follow-ups |
| **Profit, expenses** | **✔ (owner only)** | ✘ | ✘ |
| Customers / projects | all | all | only those on projects they are members of / assigned to |
| Invoices, payments, expenses, payment schedule | ✔ | ✔ | ✘ |
| Company stock | manage | manage | view + record movements |
| Activity (audit) log | ✔ (owner only) | ✘ | ✘ |
| Staff invites, roles, deactivation, business defaults | ✔ (owner only) | ✘ | ✘ |

These rules are enforced by Postgres Row Level Security (`supabase/migrations/0002_security.sql`), not just hidden in the UI.

## Setup

### 1. Create a Supabase project
Dashboard → **Authentication → Providers → Email**: keep Email enabled, **turn OFF “Allow new users to sign up”**
(defence in depth: even if left on, new accounts are created inactive and see nothing).
**Authentication → URL Configuration**: Site URL = your app URL (e.g. `http://localhost:3000`).

### 2. Email templates (needed for invites & password reset)
**Authentication → Email Templates**. Change the link in both **Invite user** and **Reset password** to:
```
{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite&next=/set-password
{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/set-password
```
(first line for Invite, second for Reset). For production configure your own SMTP provider.

### 3. Run the migrations
Easiest: SQL Editor → paste and run, in this order, `supabase/migrations/0001_schema.sql`, `0002_security.sql`, then `0003_owner_only_and_progress.sql` (choose “Run and enable RLS” if asked).
Or with the Supabase CLI: `supabase link --project-ref <ref> && supabase db push`.

### 4. Environment variables
```bash
cp .env.example .env.local     # then fill in values from Dashboard → Project Settings → API
```
`SUPABASE_SERVICE_ROLE_KEY` is server-only (used solely for owner invite/deactivate and storage cleanup). Never commit it.

### 5. Install and run
```bash
npm install
npm run build && npm start     # fast, recommended. http://localhost:3000
# npm run dev                  # slower; only for changing code
```

### 6. Create the first owner (safely)
1. Dashboard → Authentication → Users → **Add user** (your email + a strong password, “auto confirm”).
2. SQL Editor (trusted context):
```sql
update public.profiles set role = 'admin', is_active = true where email = 'you@yourcompany.com';
```
3. Sign in at `/login`. From **Owner settings** invite everyone else; they get an email to set their own password.

### 7. Optional sample data (dev only, fictional)
After step 6, run `supabase/seed.sql` in the SQL Editor. Do not run it in production.

## Tests
```bash
npm run typecheck
bash supabase/tests/run_local.sh      # 69 SQL checks against a scratch local Postgres (needs a local superuser psql)
```
See `tests-e2e/` for the browser harness.

## Known limits / decisions needed
See `docs/ARCHITECTURE.md` and the “What is not verified” list in the hand-off message.
