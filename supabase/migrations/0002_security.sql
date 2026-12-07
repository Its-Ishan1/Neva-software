-- 0002_security.sql : access helpers, integrity triggers, audit, grants, RLS, storage.

-- ===== access helpers (SECURITY DEFINER so policies never recurse; fixed search_path) =====
create function is_active() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and is_active) $$;
create function is_manager() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and is_active and role in ('manager','admin')) $$;
create function is_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and is_active and role = 'admin') $$;
create function is_project_member(pid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_active() and exists (select 1 from public.project_members where project_id = pid and profile_id = auth.uid()) $$;
create function can_view_project(pid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_manager() or public.is_project_member(pid) $$;
create function can_view_customer(cid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_manager()
      or (public.is_active() and (
           exists (select 1 from public.customers where id = cid and assigned_to = auth.uid())
        or exists (select 1 from public.projects p join public.project_members m on m.project_id = p.id
                   where p.customer_id = cid and m.profile_id = auth.uid()))) $$;
create function safe_uuid(t text) returns uuid language sql immutable set search_path = '' as $$
  select case when t ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then t::uuid end $$;
create function can_access_path(p text) returns boolean language sql stable security definer set search_path = '' as $$
  select case split_part(p,'/',1)
    when 'projects'  then coalesce(public.can_view_project(public.safe_uuid(split_part(p,'/',2))), false)
    when 'customers' then coalesce(public.can_view_customer(public.safe_uuid(split_part(p,'/',2))), false)
    else false end $$;

-- ===== new auth user -> inactive staff profile (an admin activates / sets role server-side) =====
create function handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id, email, full_name, role, is_active)
  values (new.id, new.email, coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'),''), new.email), 'staff', false);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

-- ===== stamp acting user (client cannot spoof created_by / staff_id / etc.) =====
create function stamp_actor() returns trigger language plpgsql as $$
begin
  if auth.uid() is not null then
    new := jsonb_populate_record(new, jsonb_build_object(tg_argv[0], auth.uid()));
  end if;
  return new;
end $$;
create trigger trg_stamp before insert on customers for each row execute function stamp_actor('created_by');
create trigger trg_stamp before insert on projects for each row execute function stamp_actor('created_by');
create trigger trg_stamp before insert on tasks for each row execute function stamp_actor('created_by');
create trigger trg_stamp before insert on invoices for each row execute function stamp_actor('created_by');
create trigger trg_stamp before insert on expenses for each row execute function stamp_actor('recorded_by');
create trigger trg_stamp before insert on attachments for each row execute function stamp_actor('uploaded_by');
create trigger trg_stamp before insert on stock_movements for each row execute function stamp_actor('staff_id');

-- ===== profile privilege guard =====
create function profiles_guard() returns trigger language plpgsql as $$
begin
  if auth.uid() is not null then  -- null = service role / SQL editor (trusted)
    if new.id <> old.id or new.email <> old.email then raise exception 'immutable profile field'; end if;
    if new.role <> old.role or new.is_active <> old.is_active then
      if not public.is_admin() then raise exception 'only admins can change role or active status'; end if;
      if old.id = auth.uid() then raise exception 'admins cannot change their own role or active status'; end if;
    end if;
  end if;
  return new;
end $$;
create trigger trg_profiles_guard before update on profiles for each row execute function profiles_guard();

-- ===== inventory: quantity only changes through stock_movements =====
create function inventory_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if new.quantity <> 0 then raise exception 'create items with quantity 0 and record an initial stock movement'; end if;
  elsif new.quantity <> old.quantity and pg_trigger_depth() < 2 then
    raise exception 'quantity can only change via stock movements';
  end if;
  return new;
end $$;
create trigger trg_inv_guard before insert or update on inventory_items for each row execute function inventory_guard();

-- SECURITY DEFINER: staff may record movements (RLS-gated) but may not UPDATE items directly
create function stock_apply() returns trigger language plpgsql security definer set search_path = '' as $$
declare it public.inventory_items%rowtype;
begin
  select * into it from public.inventory_items where id = new.item_id for update;
  if not found then raise exception 'unknown item'; end if;
  if it.archived_at is not null then raise exception 'item is archived'; end if;
  if it.quantity + new.quantity_delta < 0 then raise exception 'insufficient stock'; end if;
  update public.inventory_items set quantity = quantity + new.quantity_delta where id = new.item_id;
  return new;
end $$;
create trigger trg_stock_apply before insert on stock_movements for each row execute function stock_apply();

-- ===== append-only tables =====
create function forbid_change() returns trigger language plpgsql as $$
begin raise exception '% is append-only', tg_table_name; end $$;
create trigger trg_audit_immutable before update or delete on audit_events for each row execute function forbid_change();
create trigger trg_stock_immutable before update or delete on stock_movements for each row execute function forbid_change();
create trigger trg_audit_notruncate before truncate on audit_events for each statement execute function forbid_change();
create trigger trg_stock_notruncate before truncate on stock_movements for each statement execute function forbid_change();

-- ===== invoices: totals computed in the database =====
create function invoices_calc() returns trigger language plpgsql as $$
declare active_paid bigint;
begin
  if tg_op = 'INSERT' then
    if pg_trigger_depth() < 2 then new.subtotal_minor := 0; end if;
    if new.status <> 'draft' then raise exception 'create invoices as draft, add items, then issue'; end if;
  else
    if pg_trigger_depth() < 2 and new.subtotal_minor <> old.subtotal_minor then
      raise exception 'invoice subtotal is derived from line items';
    end if;
    if old.status <> 'draft' then
      if old.status = 'void' then raise exception 'void invoices are immutable'; end if;
      if (new.customer_id, new.project_id, new.plan_item_id, new.currency, new.issue_date, new.due_date,
          new.discount_minor, new.tax_rate_bps, new.invoice_number, new.subtotal_minor)
         is distinct from
         (old.customer_id, old.project_id, old.plan_item_id, old.currency, old.issue_date, old.due_date,
          old.discount_minor, old.tax_rate_bps, old.invoice_number, old.subtotal_minor) then
        raise exception 'issued invoices cannot be edited; void and re-issue instead';
      end if;
      if new.status = 'draft' then raise exception 'cannot return an issued invoice to draft'; end if;
    end if;
    if new.status = 'void' and old.status <> 'void' then
      select coalesce(sum(amount_minor),0) into active_paid from public.payments where invoice_id = new.id and voided_at is null;
      if active_paid > 0 then raise exception 'void the invoice payments first'; end if;
      new.voided_at := now();
    end if;
  end if;
  if new.status <> 'draft' and new.discount_minor > new.subtotal_minor then raise exception 'discount exceeds subtotal'; end if;
  new.tax_minor   := round(greatest(new.subtotal_minor - new.discount_minor, 0) * new.tax_rate_bps / 10000.0)::bigint;
  new.total_minor := greatest(new.subtotal_minor - new.discount_minor, 0) + new.tax_minor;
  return new;
end $$;
create trigger trg_invoices_calc before insert or update on invoices for each row execute function invoices_calc();

create function invoice_items_guard() returns trigger language plpgsql as $$
declare st public.invoice_status; inv uuid;
begin
  inv := case when tg_op = 'DELETE' then old.invoice_id else new.invoice_id end;
  if tg_op = 'UPDATE' and new.invoice_id <> old.invoice_id then raise exception 'cannot move line items'; end if;
  select status into st from public.invoices where id = inv for update;
  if st is distinct from 'draft' then raise exception 'line items can only change on draft invoices'; end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger trg_items_guard before insert or update or delete on invoice_items for each row execute function invoice_items_guard();

create function invoice_items_recalc() returns trigger language plpgsql as $$
declare inv uuid := case when tg_op = 'DELETE' then old.invoice_id else new.invoice_id end;
begin
  update public.invoices set subtotal_minor =
    coalesce((select sum(line_total_minor) from public.invoice_items where invoice_id = inv), 0)
  where id = inv;
  return null;
end $$;
create trigger trg_items_recalc after insert or update or delete on invoice_items for each row execute function invoice_items_recalc();

-- ===== payments: transactional overpayment check + immutability =====
create function payments_before_insert() returns trigger language plpgsql as $$
declare inv public.invoices%rowtype; paid bigint;
begin
  select * into inv from public.invoices where id = new.invoice_id for update;   -- serialises concurrent payments
  if not found then raise exception 'unknown invoice'; end if;
  if inv.status <> 'issued' then raise exception 'payments can only be recorded on issued invoices'; end if;
  if new.currency <> inv.currency then raise exception 'payment currency must match invoice currency'; end if;
  if new.voided_at is not null then raise exception 'cannot create a voided payment'; end if;
  select coalesce(sum(amount_minor),0) into paid from public.payments where invoice_id = new.invoice_id and voided_at is null;
  if paid + new.amount_minor > inv.total_minor then raise exception 'payment exceeds outstanding balance'; end if;
  return new;
end $$;
create trigger trg_payments_ins before insert on payments for each row execute function payments_before_insert();

create function payments_before_update() returns trigger language plpgsql as $$
begin
  if old.voided_at is not null then raise exception 'voided payments are immutable'; end if;
  if (new.invoice_id, new.amount_minor, new.currency, new.paid_at, new.method, new.reference, new.received_by, new.notes)
     is distinct from
     (old.invoice_id, old.amount_minor, old.currency, old.paid_at, old.method, old.reference, old.received_by, old.notes) then
    raise exception 'payments cannot be edited; void and re-record instead';
  end if;
  if new.voided_at is null or new.void_reason is null or length(trim(new.void_reason)) = 0 then
    raise exception 'a void reason is required';
  end if;
  new.voided_by := coalesce(auth.uid(), new.voided_by);
  return new;
end $$;
create trigger trg_payments_upd before update on payments for each row execute function payments_before_update();

-- ===== audit =====
create function audit_row() returns trigger language plpgsql security definer set search_path = '' as $$
declare o jsonb; n jsonb; act public.audit_action; det jsonb; rid text; pid uuid; src jsonb;
begin
  o := case when tg_op = 'INSERT' then '{}'::jsonb else to_jsonb(old) end;
  n := case when tg_op = 'DELETE' then '{}'::jsonb else to_jsonb(new) end;
  src := case when tg_op = 'DELETE' then o else n end;
  rid := coalesce(src->>'id', (src->>'project_id') || ':' || (src->>'profile_id'), src->>'key');
  pid := case when tg_table_name = 'projects' then (src->>'id')::uuid else (src->>'project_id')::uuid end;
  act := case when tg_op = 'INSERT' then 'insert' when tg_op = 'DELETE' then 'delete'
              when o->>'archived_at' is null and n->>'archived_at' is not null then 'archive'
              when o->>'voided_at' is null and n->>'voided_at' is not null then 'void'
              else 'update' end;
  if tg_argv[0] = 'values' then
    det := case when tg_op = 'INSERT' then n when tg_op = 'DELETE' then o else
      (select coalesce(jsonb_object_agg(k, jsonb_build_object('old', o->k, 'new', n->k)), '{}')
         from jsonb_object_keys(n) k where n->k is distinct from o->k and k <> 'updated_at') end;
  else  -- 'keys': record which columns changed, never the (possibly personal) values
    det := jsonb_build_object('changed', case when tg_op = 'UPDATE' then
      (select coalesce(jsonb_agg(k), '[]') from jsonb_object_keys(n) k where n->k is distinct from o->k and k <> 'updated_at') else '[]'::jsonb end);
  end if;
  if tg_op = 'UPDATE' and det = '{}'::jsonb then return null; end if;
  insert into public.audit_events(actor_id, action, table_name, record_id, project_id, details)
  values (auth.uid(), act, tg_table_name, rid, pid, det);
  return null;
end $$;
create trigger trg_audit after insert or update or delete on profiles for each row execute function audit_row('values');
create trigger trg_audit after insert or update or delete on project_members for each row execute function audit_row('values');
create trigger trg_audit after insert or update on projects for each row execute function audit_row('values');
create trigger trg_audit after insert or update on invoices for each row execute function audit_row('values');
create trigger trg_audit after insert or update on payments for each row execute function audit_row('values');
create trigger trg_audit after insert or update on payment_plan_items for each row execute function audit_row('values');
create trigger trg_audit after insert or update on expenses for each row execute function audit_row('values');
create trigger trg_audit after insert or update on app_settings for each row execute function audit_row('values');
create trigger trg_audit after insert or update on customers for each row execute function audit_row('keys');
create trigger trg_audit after insert or update on tasks for each row execute function audit_row('keys');
create trigger trg_audit after insert or update on attachments for each row execute function audit_row('keys');
create trigger trg_audit after update on inventory_items for each row execute function audit_row('keys');

-- ===== reporting views (security_invoker: RLS of the caller applies) =====
create view invoice_balances with (security_invoker = true) as
select i.id as invoice_id, i.invoice_number, i.customer_id, i.project_id, i.plan_item_id, i.status, i.currency,
       i.total_minor, i.due_date,
       coalesce(p.paid, 0) as paid_minor,
       i.total_minor - coalesce(p.paid, 0) as balance_minor,
       case when i.status = 'void' then 'void'
            when i.status = 'draft' then 'draft'
            when coalesce(p.paid,0) >= i.total_minor then 'paid'
            when i.due_date < (now() at time zone 'Asia/Kathmandu')::date then 'overdue'
            when coalesce(p.paid,0) > 0 then 'partially_paid'
            else 'unpaid' end as payment_status
from public.invoices i
left join lateral (select sum(amount_minor) as paid from public.payments where invoice_id = i.id and voided_at is null) p on true;

create view project_financials with (security_invoker = true) as
select pr.id as project_id, pr.currency, pr.contracted_minor,
  coalesce(sum(b.total_minor) filter (where b.status = 'issued'), 0)::bigint as invoiced_minor,
  coalesce(sum(b.paid_minor)  filter (where b.status = 'issued'), 0)::bigint as received_minor,
  coalesce(sum(b.total_minor) filter (where pp.kind = 'advance' and b.status = 'issued'), 0)::bigint as advance_invoiced_minor,
  coalesce(sum(b.paid_minor)  filter (where pp.kind = 'advance' and b.status = 'issued'), 0)::bigint as advance_received_minor,
  coalesce(sum(b.total_minor) filter (where pp.kind = 'final' and b.status = 'issued'), 0)::bigint as final_invoiced_minor,
  coalesce(sum(b.paid_minor)  filter (where pp.kind = 'final' and b.status = 'issued'), 0)::bigint as final_received_minor
from public.projects pr
left join public.invoice_balances b on b.project_id = pr.id
left join public.payment_plan_items pp on pp.id = b.plan_item_id
group by pr.id;

-- ===== grants: deny by default, then allow what RLS will further restrict =====
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from anon;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;

grant select, insert, update on customers, projects, milestones, tasks, payment_plan_items, invoices, expenses,
      inventory_items, suppliers, attachments, app_settings to authenticated;
grant select, insert, update, delete on project_members, invoice_items to authenticated;
grant select, insert, update on payments to authenticated;
grant select, update on profiles to authenticated;
grant select, insert on stock_movements to authenticated;
grant select on audit_events, invoice_balances, project_financials to authenticated;

-- ===== RLS =====
alter table profiles enable row level security;            alter table app_settings enable row level security;
alter table customers enable row level security;           alter table projects enable row level security;
alter table project_members enable row level security;     alter table milestones enable row level security;
alter table tasks enable row level security;               alter table payment_plan_items enable row level security;
alter table invoices enable row level security;            alter table invoice_items enable row level security;
alter table payments enable row level security;            alter table expenses enable row level security;
alter table suppliers enable row level security;           alter table inventory_items enable row level security;
alter table stock_movements enable row level security;     alter table attachments enable row level security;
alter table audit_events enable row level security;

create policy profiles_select on profiles for select to authenticated using (id = auth.uid() or is_active());
create policy profiles_update on profiles for update to authenticated
  using (is_active() and (id = auth.uid() or is_admin())) with check (id = auth.uid() or is_admin());

create policy settings_select on app_settings for select to authenticated using (is_active());
create policy settings_write  on app_settings for insert to authenticated with check (is_admin());
create policy settings_update on app_settings for update to authenticated using (is_admin()) with check (is_admin());

create policy customers_select on customers for select to authenticated using (can_view_customer(id));
create policy customers_insert on customers for insert to authenticated with check (is_manager());
create policy customers_update on customers for update to authenticated using (is_manager()) with check (is_manager());

create policy projects_select on projects for select to authenticated using (can_view_project(id));
create policy projects_insert on projects for insert to authenticated with check (is_manager());
create policy projects_update on projects for update to authenticated using (is_manager()) with check (is_manager());

create policy members_select on project_members for select to authenticated using (can_view_project(project_id));
create policy members_insert on project_members for insert to authenticated with check (is_manager());
create policy members_update on project_members for update to authenticated using (is_manager()) with check (is_manager());
create policy members_delete on project_members for delete to authenticated using (is_manager());

create policy milestones_select on milestones for select to authenticated using (can_view_project(project_id));
create policy milestones_insert on milestones for insert to authenticated with check (is_manager());
create policy milestones_update on milestones for update to authenticated using (is_manager()) with check (is_manager());

create policy tasks_select on tasks for select to authenticated
  using (is_manager() or (is_active() and assignee_id = auth.uid()) or is_project_member(project_id));
create policy tasks_insert on tasks for insert to authenticated
  with check (is_manager() or is_project_member(project_id));
create policy tasks_update on tasks for update to authenticated
  using (is_manager() or (is_active() and assignee_id = auth.uid()))
  with check (is_manager() or (is_project_member(project_id) and assignee_id = auth.uid()));

-- financial records: managers/admins only (business decision: staff see no money data)
create policy plan_select on payment_plan_items for select to authenticated using (is_manager());
create policy plan_insert on payment_plan_items for insert to authenticated with check (is_manager());
create policy plan_update on payment_plan_items for update to authenticated using (is_manager()) with check (is_manager());
create policy invoices_select on invoices for select to authenticated using (is_manager());
create policy invoices_insert on invoices for insert to authenticated with check (is_manager());
create policy invoices_update on invoices for update to authenticated using (is_manager()) with check (is_manager());
create policy items_all on invoice_items for all to authenticated using (is_manager()) with check (is_manager());
create policy payments_select on payments for select to authenticated using (is_manager());
create policy payments_insert on payments for insert to authenticated with check (is_manager());
create policy payments_update on payments for update to authenticated using (is_manager()) with check (is_manager());
create policy expenses_select on expenses for select to authenticated using (is_manager());
create policy expenses_insert on expenses for insert to authenticated with check (is_manager());
create policy expenses_update on expenses for update to authenticated using (is_manager()) with check (is_manager());

create policy suppliers_select on suppliers for select to authenticated using (is_active());
create policy suppliers_insert on suppliers for insert to authenticated with check (is_manager());
create policy suppliers_update on suppliers for update to authenticated using (is_manager()) with check (is_manager());
create policy inv_select on inventory_items for select to authenticated using (is_active());
create policy inv_insert on inventory_items for insert to authenticated with check (is_manager());
create policy inv_update on inventory_items for update to authenticated using (is_manager()) with check (is_manager());
create policy stock_select on stock_movements for select to authenticated using (is_active());
create policy stock_insert on stock_movements for insert to authenticated with check (is_active());

create policy attach_select on attachments for select to authenticated using (
  (project_id is not null and can_view_project(project_id)) or (customer_id is not null and can_view_customer(customer_id)));
create policy attach_insert on attachments for insert to authenticated with check (
  can_access_path(storage_path) and
  ((project_id is not null and can_view_project(project_id)) or (customer_id is not null and can_view_customer(customer_id))));
create policy attach_update on attachments for update to authenticated using (is_manager()) with check (is_manager());

create policy audit_select on audit_events for select to authenticated using (is_manager());

-- ===== private storage bucket =====
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
 ('documents','documents', false, 10485760, array['application/pdf','image/png','image/jpeg','image/webp','text/plain','text/csv',
  'application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy documents_select on storage.objects for select to authenticated
  using (bucket_id = 'documents' and public.can_access_path(name));
create policy documents_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and public.can_access_path(name));
-- no update/delete policies: files are archived via attachments.archived_at, never overwritten by users
