-- 0003: (1) profit-related and sensitive data become OWNER-ONLY, (2) progress/customer-money views for the dashboards.
-- Run AFTER 0001 and 0002.

-- (1) Expenses (needed to compute profit) and the audit log are visible/editable by the owner (admin) only.
drop policy if exists expenses_select on expenses;
drop policy if exists expenses_insert on expenses;
drop policy if exists expenses_update on expenses;
create policy expenses_select on expenses for select to authenticated using (is_admin());
create policy expenses_insert on expenses for insert to authenticated with check (is_admin());
create policy expenses_update on expenses for update to authenticated using (is_admin()) with check (is_admin());

drop policy if exists audit_select on audit_events;
create policy audit_select on audit_events for select to authenticated using (is_admin());

-- (2) Work progress per project. security_invoker => the caller's RLS applies, so staff only see their own projects.
create or replace view project_progress with (security_invoker = true) as
select p.id as project_id,
  (select count(*) from public.tasks t where t.project_id = p.id)::int                          as tasks_total,
  (select count(*) from public.tasks t where t.project_id = p.id and t.status = 'done')::int    as tasks_done,
  (select count(*) from public.milestones m where m.project_id = p.id)::int                     as milestones_total,
  (select count(*) from public.milestones m where m.project_id = p.id and m.status = 'done')::int as milestones_done
from public.projects p;

-- Money per customer per currency (issued invoices only; void/draft excluded). Visible to managers/owner only, via invoice RLS.
create or replace view customer_money with (security_invoker = true) as
select b.customer_id, b.currency,
  count(*)::int as invoice_count,
  coalesce(sum(b.total_minor), 0)::bigint as invoiced_minor,
  coalesce(sum(b.paid_minor), 0)::bigint  as paid_minor
from public.invoice_balances b
where b.status = 'issued'
group by b.customer_id, b.currency;

grant select on project_progress, customer_money to authenticated;
