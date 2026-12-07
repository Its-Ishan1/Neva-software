-- 0001_schema.sql : core schema. Money = bigint minor units (paisa). Timestamps = timestamptz (UTC).
create extension if not exists pgcrypto;

-- ---------- enums ----------
create type app_role as enum ('admin','manager','staff');
create type business_type as enum ('cafe','restaurant','gym','mart','company','startup','other');
create type lead_status as enum ('new','contacted','qualified','proposal_sent','won','lost','customer');
create type service_type as enum ('website','inventory_system','billing_pos','custom_software','maintenance','other');
create type project_status as enum ('lead','proposed','active','on_hold','completed','cancelled');
create type priority_level as enum ('low','medium','high','urgent');
create type task_status as enum ('todo','in_progress','blocked','done');
create type milestone_status as enum ('pending','in_progress','done');
create type plan_kind as enum ('advance','installment','final');
create type invoice_status as enum ('draft','issued','void');
create type payment_method as enum ('cash','bank_transfer','cheque','esewa','khalti','fonepay','card','other');
create type stock_reason as enum ('purchase','return','adjustment_in','issued','consumed','damaged','lost','adjustment_out','initial');
create type audit_action as enum ('insert','update','archive','void','delete');

-- ---------- helpers ----------
create function set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

-- ---------- staff ----------
create table profiles (
  id uuid primary key references auth.users(id) on delete restrict,
  full_name text not null check (length(trim(full_name)) between 1 and 120),
  email text not null,
  phone text,
  role app_role not null default 'staff',
  is_active boolean not null default false,   -- new accounts are inactive until an admin activates
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_profiles_upd before update on profiles for each row execute function set_updated_at();

-- ---------- settings ----------
create table app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
insert into app_settings(key,value) values
  ('default_currency','"NPR"'),
  ('default_tax_rate_bps','0'),            -- configurable; NOT verified against Nepal tax rules
  ('tax_label','"Tax (configure; unverified)"');

-- ---------- customers / leads ----------
create table customers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 200),
  business_type business_type not null default 'other',
  contact_name text,
  phone text, email text, address text, notes text,
  lead_source text,
  lead_status lead_status not null default 'new',
  assigned_to uuid references profiles(id),
  follow_up_date date,
  created_by uuid references profiles(id),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on customers(lead_status) where archived_at is null;
create index on customers(assigned_to);
create index on customers(follow_up_date) where archived_at is null;
create index customers_name_idx on customers(lower(name));
create trigger trg_customers_upd before update on customers for each row execute function set_updated_at();

-- ---------- projects ----------
create table projects (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references customers(id),
  name text not null check (length(trim(name)) between 1 and 200),
  description text,
  service service_type not null default 'other',
  status project_status not null default 'lead',
  priority priority_level not null default 'medium',
  start_date date, due_date date, completed_at timestamptz,
  contracted_minor bigint not null default 0 check (contracted_minor >= 0),
  currency char(3) not null default 'NPR' check (currency ~ '^[A-Z]{3}$'),
  deliverables text, internal_notes text,
  created_by uuid references profiles(id),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (due_date is null or start_date is null or due_date >= start_date)
);
create index on projects(customer_id);
create index on projects(status) where archived_at is null;
create index on projects(due_date) where archived_at is null;
create trigger trg_projects_upd before update on projects for each row execute function set_updated_at();

create function projects_completion() returns trigger language plpgsql as $$
begin
  if new.status = 'completed' and (tg_op='INSERT' or old.status <> 'completed') then
    new.completed_at = coalesce(new.completed_at, now());
  elsif new.status <> 'completed' then
    new.completed_at = null;
  end if;
  return new;
end $$;
create trigger trg_projects_completion before insert or update on projects for each row execute function projects_completion();

create table project_members (
  project_id uuid not null references projects(id),
  profile_id uuid not null references profiles(id),
  added_at timestamptz not null default now(),
  primary key (project_id, profile_id)
);
create index on project_members(profile_id);

create table milestones (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id),
  title text not null check (length(trim(title)) > 0),
  description text,
  status milestone_status not null default 'pending',
  due_date date, sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on milestones(project_id);
create trigger trg_milestones_upd before update on milestones for each row execute function set_updated_at();

create table tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id),
  customer_id uuid references customers(id),
  milestone_id uuid references milestones(id),
  title text not null check (length(trim(title)) > 0),
  description text,
  status task_status not null default 'todo',
  priority priority_level not null default 'medium',
  assignee_id uuid references profiles(id),
  due_date date,
  completed_at timestamptz,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on tasks(project_id);
create index on tasks(assignee_id, status);
create index on tasks(due_date) where status <> 'done';
create trigger trg_tasks_upd before update on tasks for each row execute function set_updated_at();

-- ---------- payment plan, invoices, payments, expenses ----------
create table payment_plan_items (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id),
  kind plan_kind not null,
  label text not null,
  amount_minor bigint not null check (amount_minor > 0),
  due_date date,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create index on payment_plan_items(project_id);
create unique index one_advance_per_project on payment_plan_items(project_id) where kind='advance';
create unique index one_final_per_project on payment_plan_items(project_id) where kind='final';

create sequence invoice_number_seq;
create function next_invoice_number() returns text language sql security definer set search_path = '' as $$
  select 'INV-' || to_char(now() at time zone 'UTC','YYYY') || '-' || lpad(nextval('public.invoice_number_seq')::text, 5, '0') $$;

create table invoices (
  id uuid primary key default gen_random_uuid(),
  invoice_number text not null unique default next_invoice_number(),
  customer_id uuid not null references customers(id),
  project_id uuid references projects(id),
  plan_item_id uuid references payment_plan_items(id),
  status invoice_status not null default 'draft',
  currency char(3) not null default 'NPR' check (currency ~ '^[A-Z]{3}$'),
  issue_date date, due_date date,
  subtotal_minor bigint not null default 0 check (subtotal_minor >= 0),  -- maintained by trigger
  discount_minor bigint not null default 0 check (discount_minor >= 0),
  tax_label text not null default 'Tax',
  tax_rate_bps int not null default 0 check (tax_rate_bps between 0 and 10000),
  tax_minor bigint not null default 0,
  total_minor bigint not null default 0 check (total_minor >= 0),
  notes text,
  created_by uuid references profiles(id),
  voided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'issued' or (issue_date is not null and due_date is not null and total_minor > 0)),
  check (due_date is null or issue_date is null or due_date >= issue_date)
);
create index on invoices(customer_id);
create index on invoices(project_id);
create index on invoices(status, due_date);
create trigger trg_invoices_upd before update on invoices for each row execute function set_updated_at();

create table invoice_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references invoices(id),
  description text not null check (length(trim(description)) > 0),
  quantity numeric(12,3) not null check (quantity > 0),
  unit_price_minor bigint not null check (unit_price_minor >= 0),
  line_total_minor bigint generated always as (round(quantity * unit_price_minor)::bigint) stored,
  sort_order int not null default 0
);
create index on invoice_items(invoice_id);

create table payments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references invoices(id),
  amount_minor bigint not null check (amount_minor > 0),
  currency char(3) not null,
  paid_at timestamptz not null default now(),
  method payment_method not null,
  reference text,
  received_by uuid not null references profiles(id),
  notes text,
  voided_at timestamptz, void_reason text, voided_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  check ((voided_at is null) = (void_reason is null))
);
create index on payments(invoice_id) where voided_at is null;
create index on payments(paid_at);

create table expenses (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references projects(id),     -- null = general expense
  category text not null,
  description text,
  amount_minor bigint not null check (amount_minor > 0),
  currency char(3) not null default 'NPR' check (currency ~ '^[A-Z]{3}$'),
  spent_on date not null default current_date,
  recorded_by uuid not null references profiles(id),
  voided_at timestamptz,
  created_at timestamptz not null default now()
);
create index on expenses(project_id);
create index on expenses(spent_on);

-- ---------- company stock & assets ----------
create table suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null, contact text, phone text, email text, notes text,
  archived_at timestamptz,
  created_at timestamptz not null default now()
);

create table inventory_items (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  sku text not null unique,
  category text, unit text not null default 'pcs',
  quantity numeric(14,3) not null default 0 check (quantity >= 0),  -- maintained ONLY by stock_movements trigger
  reorder_level numeric(14,3) not null default 0 check (reorder_level >= 0),
  is_asset boolean not null default false,
  assigned_to uuid references profiles(id),        -- asset assignment
  supplier_id uuid references suppliers(id),
  notes text,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on inventory_items(category);
create index on inventory_items(assigned_to);
create trigger trg_inv_upd before update on inventory_items for each row execute function set_updated_at();

create table stock_movements (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references inventory_items(id),
  quantity_delta numeric(14,3) not null check (quantity_delta <> 0),
  reason stock_reason not null,
  note text,
  moved_at timestamptz not null default now(),
  staff_id uuid not null references profiles(id),
  created_at timestamptz not null default now()
);
create index on stock_movements(item_id, moved_at desc);

-- ---------- files ----------
create table attachments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references projects(id),
  customer_id uuid references customers(id),
  storage_path text not null unique,
  file_name text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 10485760),
  uploaded_by uuid not null references profiles(id),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  check (project_id is not null or customer_id is not null),
  check (mime_type in ('application/pdf','image/png','image/jpeg','image/webp','text/plain','text/csv',
    'application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'))
);
create index on attachments(project_id);
create index on attachments(customer_id);

-- ---------- audit ----------
create table audit_events (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_id uuid,                       -- null = system / service role
  action audit_action not null,
  table_name text not null,
  record_id text not null,
  project_id uuid,
  details jsonb not null default '{}'
);
create index on audit_events(table_name, record_id);
create index on audit_events(occurred_at desc);
create index on audit_events(project_id);
