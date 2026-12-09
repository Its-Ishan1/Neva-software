-- 0004: record client payments directly against a PROJECT (no invoice needed), as many times as you like.
-- Run AFTER 0001-0003.

alter table payments alter column invoice_id drop not null;
alter table payments add column if not exists project_id uuid references projects(id);
alter table payments add constraint payments_target_chk check (invoice_id is not null or project_id is not null);
create index if not exists payments_project_idx on payments(project_id) where voided_at is null;

-- Overpayment protection, now for both kinds of payment (serialised by row locks).
create or replace function payments_before_insert() returns trigger language plpgsql as $$
declare inv public.invoices%rowtype; pr public.projects%rowtype; paid bigint; received bigint;
begin
  if new.voided_at is not null then raise exception 'cannot create a voided payment'; end if;
  if new.invoice_id is not null then
    select * into inv from public.invoices where id = new.invoice_id for update;   -- serialises concurrent payments
    if not found then raise exception 'unknown invoice'; end if;
    if inv.status <> 'issued' then raise exception 'payments can only be recorded on issued invoices'; end if;
    if new.currency <> inv.currency then raise exception 'payment currency must match invoice currency'; end if;
    select coalesce(sum(amount_minor),0) into paid from public.payments where invoice_id = new.invoice_id and voided_at is null;
    if paid + new.amount_minor > inv.total_minor then raise exception 'payment exceeds outstanding balance'; end if;
  else
    if new.project_id is null then raise exception 'a payment needs a project or an invoice'; end if;
    select * into pr from public.projects where id = new.project_id for update;
    if not found then raise exception 'unknown project'; end if;
    if pr.status = 'cancelled' then raise exception 'cannot record payments on a cancelled project'; end if;
    if new.currency <> pr.currency then raise exception 'payment currency must match the project currency (%)', pr.currency; end if;
    if pr.contracted_minor <= 0 then raise exception 'set the agreed amount on the project before recording payments'; end if;
    select coalesce((select sum(amount_minor) from public.payments where project_id = pr.id and invoice_id is null and voided_at is null), 0)
         + coalesce((select sum(p.amount_minor) from public.payments p join public.invoices i on i.id = p.invoice_id
                     where i.project_id = pr.id and p.voided_at is null), 0) into received;
    if received + new.amount_minor > pr.contracted_minor then
      raise exception 'that is more than the remaining balance (% % left). If it includes extra work, raise the agreed amount first.',
        pr.currency, to_char((pr.contracted_minor - received) / 100.0, 'FM999,999,999,990.00');
    end if;
  end if;
  return new;
end $$;

create or replace function payments_before_update() returns trigger language plpgsql as $$
begin
  if old.voided_at is not null then raise exception 'voided payments are immutable'; end if;
  if (new.invoice_id, new.project_id, new.amount_minor, new.currency, new.paid_at, new.method, new.reference, new.received_by, new.notes)
     is distinct from
     (old.invoice_id, old.project_id, old.amount_minor, old.currency, old.paid_at, old.method, old.reference, old.received_by, old.notes) then
    raise exception 'payments cannot be edited; void and re-record instead';
  end if;
  if new.voided_at is null or new.void_reason is null or length(trim(new.void_reason)) = 0 then
    raise exception 'a void reason is required';
  end if;
  new.voided_by := coalesce(auth.uid(), new.voided_by);
  return new;
end $$;

-- Totals now include direct payments. New columns are appended (invoice-only vs direct).
create or replace view project_financials with (security_invoker = true) as
select pr.id as project_id, pr.currency, pr.contracted_minor,
  coalesce(sum(b.total_minor) filter (where b.status = 'issued'), 0)::bigint as invoiced_minor,
  (coalesce(sum(b.paid_minor) filter (where b.status = 'issued'), 0)
     + coalesce((select sum(d.amount_minor) from public.payments d where d.project_id = pr.id and d.invoice_id is null and d.voided_at is null), 0))::bigint as received_minor,
  coalesce(sum(b.total_minor) filter (where pp.kind = 'advance' and b.status = 'issued'), 0)::bigint as advance_invoiced_minor,
  coalesce(sum(b.paid_minor)  filter (where pp.kind = 'advance' and b.status = 'issued'), 0)::bigint as advance_received_minor,
  coalesce(sum(b.total_minor) filter (where pp.kind = 'final' and b.status = 'issued'), 0)::bigint as final_invoiced_minor,
  coalesce(sum(b.paid_minor)  filter (where pp.kind = 'final' and b.status = 'issued'), 0)::bigint as final_received_minor,
  coalesce(sum(b.paid_minor) filter (where b.status = 'issued'), 0)::bigint as invoice_received_minor,
  coalesce((select sum(d.amount_minor) from public.payments d where d.project_id = pr.id and d.invoice_id is null and d.voided_at is null), 0)::bigint as direct_received_minor
from public.projects pr
left join public.invoice_balances b on b.project_id = pr.id
left join public.payment_plan_items pp on pp.id = b.plan_item_id
group by pr.id;

create or replace view customer_money with (security_invoker = true) as
select customer_id, currency,
  sum(invoice_count)::int as invoice_count, sum(invoiced_minor)::bigint as invoiced_minor, sum(paid_minor)::bigint as paid_minor
from (
  select b.customer_id, b.currency, count(*)::int as invoice_count, coalesce(sum(b.total_minor), 0)::bigint as invoiced_minor, coalesce(sum(b.paid_minor), 0)::bigint as paid_minor
  from public.invoice_balances b where b.status = 'issued' group by b.customer_id, b.currency
  union all
  select pr.customer_id, d.currency, 0, 0::bigint, coalesce(sum(d.amount_minor), 0)::bigint
  from public.payments d join public.projects pr on pr.id = d.project_id
  where d.invoice_id is null and d.voided_at is null group by pr.customer_id, d.currency
) x group by customer_id, currency;

grant select on project_financials, customer_money to authenticated;
