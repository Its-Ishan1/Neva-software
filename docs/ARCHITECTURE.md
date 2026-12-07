# Architecture & plan

**Stack**: Next.js (App Router, TS) + Supabase (Postgres/Auth/Storage) + Tailwind/shadcn + Zod.
**Principle**: the database is the security boundary. Next.js server code uses the *user's* session (anon key + cookie) so RLS applies;
the service-role key is confined to two admin-only server actions (invite / deactivate / set role).

## Data model (supabase/migrations)
profiles(role, is_active) · customers · projects · project_members · milestones · tasks · payment_plan_items (advance/installment/final) ·
invoices + invoice_items · payments (void, never delete) · expenses · suppliers · inventory_items · stock_movements (append-only) ·
attachments (+ private `documents` bucket) · audit_events (append-only) · app_settings.
Views (security_invoker): `invoice_balances` (derived payment status), `project_financials` (contracted vs invoiced vs received).

## Integrity enforced in the DB
- Money = bigint minor units; currency per row; payment currency must equal invoice currency.
- Invoice subtotal/tax/total derived by trigger; items editable only while draft; issued invoices immutable; void blocked while payments exist.
- Payments: row-locks the invoice, rejects overpayment/draft/void; immutable except void-with-reason. "Received" counts only non-void payments.
- Stock: quantity changes only through `stock_movements` (trigger); no negatives; movements immutable.
- Audit: trigger-written, append-only; customer/task/file audit stores changed column *names* only (no PII copies).
- No DELETE privilege on business tables (except project_members, draft invoice_items). Archive via `archived_at`.

## Access rules (business decisions flagged)
| Data | Admin/Manager | Staff |
|---|---|---|
| Customers, projects, milestones | all (write) | read only those on projects they're a member of / assigned customers |
| Tasks | all | read own/project tasks; create on own projects; update only own-assigned |
| Invoices, payments, payment plans | Owner + Manager | **none** (staff do not see money) |
| Expenses (and therefore profit), audit log, staff & settings | **Owner only** | **none** |
| Inventory/suppliers | write | read all; may record stock movements |
| Files | per project/customer access | upload/read only for projects/customers they can view |
| Staff, roles, settings | admin only | own name/phone |
Decisions to confirm: may staff create leads? may staff see project contract values? may staff see all stock movements?

## Application layer
Next.js server components query Supabase **as the signed-in user** (anon key + session cookie), so RLS applies to every read/write.
Server actions validate with Zod, re-check role against the database, map DB errors to safe messages. The service-role client
is imported only by owner-gated actions (invite, ban/unban, storage rollback). Middleware refreshes the session and blocks
unauthenticated access; every page also calls `requireSession(minRole)`.
