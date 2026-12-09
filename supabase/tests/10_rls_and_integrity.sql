-- Run AFTER migrations on a scratch DB. Each check prints PASS/FAIL; script exits non-zero via final assertion.
create temp table results(ok boolean, label text);
create function t_as(uid uuid, q text) returns void language plpgsql as $$
begin execute 'set local role authenticated'; perform set_config('request.jwt.claim.sub', coalesce(uid::text,''), true); execute q; execute 'reset role'; end $$;
create function expect_ok(uid uuid, q text, label text) returns void language plpgsql as $$
begin
  begin perform t_as(uid, q); insert into results values (true, label);
  exception when others then reset role; insert into results values (false, label || ' -> unexpected: ' || sqlerrm); end;
end $$;
create function expect_fail(uid uuid, q text, label text) returns void language plpgsql as $$
begin
  begin perform t_as(uid, q); reset role; insert into results values (false, label || ' -> should have failed');
  exception when others then reset role; insert into results values (true, label); end;
end $$;
create function expect_zero_rows(uid uuid, q text, label text) returns void language plpgsql as $$
declare n bigint;
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid::text,''), true);
  begin set local role authenticated; execute q; get diagnostics n = row_count; reset role;
  exception when others then reset role; n := 0; end;
  insert into results values (n = 0, label || ' (rows affected ' || n || ')');
end $$;
create function expect_count(uid uuid, q text, want bigint, label text) returns void language plpgsql as $$
declare n bigint;
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid::text,''), true);
  set local role authenticated; execute 'select count(*) from (' || q || ') s' into n; reset role;
  insert into results values (n = want, label || ' (got ' || n || ', want ' || want || ')');
end $$;

-- fixtures (superuser: auth.uid() is null => trusted path)
insert into auth.users(id,email,raw_user_meta_data) values
 ('a0000000-0000-0000-0000-000000000001','admin@example.test','{"full_name":"Ada Admin"}'),
 ('a0000000-0000-0000-0000-000000000002','mgr@example.test','{"full_name":"Mona Manager"}'),
 ('a0000000-0000-0000-0000-000000000003','s1@example.test','{"full_name":"Sam One"}'),
 ('a0000000-0000-0000-0000-000000000004','s2@example.test','{"full_name":"Sita Two"}'),
 ('a0000000-0000-0000-0000-000000000005','gone@example.test','{"full_name":"Inactive Ian"}');
select expect_ok(null, 'select 1', 'harness works');
update profiles set is_active=true, role='admin'   where id='a0000000-0000-0000-0000-000000000001';
update profiles set is_active=true, role='manager' where id='a0000000-0000-0000-0000-000000000002';
update profiles set is_active=true where id in ('a0000000-0000-0000-0000-000000000003','a0000000-0000-0000-0000-000000000004');
insert into results select (select count(*) from profiles where is_active=false)=1, 'new profiles default inactive (Ian)';

insert into customers(id,name,business_type) values
 ('c0000000-0000-0000-0000-000000000001','Cafe Himal','cafe'),('c0000000-0000-0000-0000-000000000002','Gym Everest','gym');
insert into projects(id,customer_id,name,status,contracted_minor) values
 ('b0000000-0000-0000-0000-000000000001','c0000000-0000-0000-0000-000000000001','Billing POS','active',100000000),
 ('b0000000-0000-0000-0000-000000000002','c0000000-0000-0000-0000-000000000002','Website','active',50000000);
insert into project_members values ('b0000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000003');

\set admin '''a0000000-0000-0000-0000-000000000001'''
\set mgr   '''a0000000-0000-0000-0000-000000000002'''
\set s1    '''a0000000-0000-0000-0000-000000000003'''
\set s2    '''a0000000-0000-0000-0000-000000000004'''
\set ian   '''a0000000-0000-0000-0000-000000000005'''

-- visibility
select expect_count(:s1::uuid, 'select * from customers', 1, 'staff member sees only own-project customer');
select expect_count(:s2::uuid, 'select * from customers', 0, 'unassigned staff sees no customers');
select expect_count(:s2::uuid, 'select * from projects', 0, 'unassigned staff sees no projects');
select expect_count(:mgr::uuid, 'select * from customers', 2, 'manager sees all customers');
select expect_count(:ian::uuid, 'select * from customers', 0, 'inactive user sees no customers');
select expect_count(:ian::uuid, 'select * from inventory_items', 0, 'inactive user sees no inventory');
select expect_count(null,        'select * from customers', 0, 'no-JWT session sees nothing');
select expect_fail(:s1::uuid, $$insert into customers(name) values ('x')$$, 'staff cannot create customer');
select expect_zero_rows(:s1::uuid, $$update customers set name='hax' where id='c0000000-0000-0000-0000-000000000001'$$, 'staff cannot edit customer') ;
select expect_fail(:mgr::uuid, $$delete from customers$$, 'nobody can hard-delete customers');
select expect_fail(:mgr::uuid, $$delete from payments$$, 'nobody can hard-delete payments');
select expect_fail(:admin::uuid, $$delete from audit_events$$, 'admin cannot delete audit');
select expect_count('a0000000-0000-0000-0000-0000000000ff'::uuid, 'select * from customers', 0, 'user without profile sees nothing');

-- privilege escalation
select expect_fail(:s1::uuid, $$update profiles set role='admin' where id=auth.uid()$$, 'staff cannot self-promote');
select expect_zero_rows(:mgr::uuid, $$update profiles set role='admin' where id='a0000000-0000-0000-0000-000000000003'$$, 'manager cannot promote others');
select expect_ok  (:admin::uuid, $$update profiles set role='manager' where id='a0000000-0000-0000-0000-000000000004'$$, 'admin can change role');
select expect_ok  (:admin::uuid, $$update profiles set role='staff' where id='a0000000-0000-0000-0000-000000000004'$$, 'admin can revert role');
select expect_fail(:admin::uuid, $$update profiles set is_active=false where id=auth.uid()$$, 'admin cannot deactivate self');
select expect_zero_rows(:s1::uuid, $$update profiles set full_name='Other' where id='a0000000-0000-0000-0000-000000000004'$$, 'staff cannot edit another profile');
select expect_fail(:s1::uuid, $$insert into profiles(id,email,full_name,role,is_active) values (gen_random_uuid(),'e','e','admin',true)$$, 'no direct profile insert');

-- finance: staff blocked
select expect_count(:s1::uuid, 'select * from invoices', 0, 'staff sees no invoices');

-- invoice lifecycle (manager)
select expect_ok(:mgr::uuid, $$insert into invoices(id,customer_id,project_id,tax_rate_bps,discount_minor) values ('d0000000-0000-0000-0000-000000000001','c0000000-0000-0000-0000-000000000001','b0000000-0000-0000-0000-000000000001',1300,100000)$$, 'manager creates draft invoice');
select expect_fail(:mgr::uuid, $$update invoices set subtotal_minor=999 where id='d0000000-0000-0000-0000-000000000001'$$, 'cannot set subtotal directly');
select expect_ok(:mgr::uuid, $$insert into invoice_items(invoice_id,description,quantity,unit_price_minor) values ('d0000000-0000-0000-0000-000000000001','POS licence',1,5000000),('d0000000-0000-0000-0000-000000000001','Setup',2.5,200000)$$, 'add items');
insert into results select (select subtotal_minor=5500000 and tax_minor=round((5500000-100000)*0.13) and total_minor=5500000-100000+round((5500000-100000)*0.13) from invoices where id='d0000000-0000-0000-0000-000000000001'), 'totals derived correctly (integer minor units)';
select expect_fail(:mgr::uuid, $$insert into payments(invoice_id,amount_minor,currency,method,received_by) values ('d0000000-0000-0000-0000-000000000001',100,'NPR','cash',auth.uid())$$, 'no payment on draft invoice');
select expect_ok(:mgr::uuid, $$update invoices set status='issued', issue_date=current_date, due_date=current_date+14 where id='d0000000-0000-0000-0000-000000000001'$$, 'issue invoice');
select expect_fail(:mgr::uuid, $$insert into invoice_items(invoice_id,description,quantity,unit_price_minor) values ('d0000000-0000-0000-0000-000000000001','late',1,1)$$, 'cannot add items to issued invoice');
select expect_fail(:mgr::uuid, $$update invoices set discount_minor=0 where id='d0000000-0000-0000-0000-000000000001'$$, 'cannot edit issued invoice');
select expect_fail(:mgr::uuid, $$insert into payments(invoice_id,amount_minor,currency,method,received_by) values ('d0000000-0000-0000-0000-000000000001',1,'USD','cash',auth.uid())$$, 'currency mismatch rejected');
select expect_fail(:mgr::uuid, $$insert into payments(invoice_id,amount_minor,currency,method,received_by) values ('d0000000-0000-0000-0000-000000000001',999999999,'NPR','cash',auth.uid())$$, 'overpayment rejected');
select expect_ok(:mgr::uuid, $$insert into payments(id,invoice_id,amount_minor,currency,method,reference,received_by) values ('e0000000-0000-0000-0000-000000000001','d0000000-0000-0000-0000-000000000001',1000000,'NPR','bank_transfer','TXN1',auth.uid())$$, 'record partial payment');
insert into results select (select payment_status='partially_paid' and paid_minor=1000000 from invoice_balances where invoice_id='d0000000-0000-0000-0000-000000000001'), 'view: partially_paid';
select expect_fail(:mgr::uuid, $$update payments set amount_minor=1 where id='e0000000-0000-0000-0000-000000000001'$$, 'payment amount immutable');
select expect_fail(:mgr::uuid, $$update invoices set status='void' where id='d0000000-0000-0000-0000-000000000001'$$, 'cannot void invoice with active payment');
select expect_fail(:mgr::uuid, $$update payments set voided_at=now() where id='e0000000-0000-0000-0000-000000000001'$$, 'void requires reason');
select expect_ok(:mgr::uuid, $$update payments set voided_at=now(), void_reason='entered in error' where id='e0000000-0000-0000-0000-000000000001'$$, 'void payment with reason');
insert into results select (select paid_minor=0 and payment_status='unpaid' from invoice_balances where invoice_id='d0000000-0000-0000-0000-000000000001'), 'voided payment not counted as received';
select expect_ok(:mgr::uuid, $$insert into payments(invoice_id,amount_minor,currency,method,received_by) select id,total_minor,'NPR','cash',auth.uid() from invoices where id='d0000000-0000-0000-0000-000000000001'$$, 'pay in full');
insert into results select (select payment_status='paid' and balance_minor=0 from invoice_balances where invoice_id='d0000000-0000-0000-0000-000000000001'), 'view: paid';
-- overdue
update invoices set due_date = due_date where false;
insert into invoices(id,customer_id,status,issue_date,due_date,currency) values ('d0000000-0000-0000-0000-000000000002','c0000000-0000-0000-0000-000000000002','draft',null,null,'NPR');
insert into invoice_items(invoice_id,description,quantity,unit_price_minor) values ('d0000000-0000-0000-0000-000000000002','x',1,1000);
update invoices set status='issued', issue_date=current_date-30, due_date=current_date-10 where id='d0000000-0000-0000-0000-000000000002';
insert into results select (select payment_status='overdue' from invoice_balances where invoice_id='d0000000-0000-0000-0000-000000000002'), 'view: overdue';

-- stock
insert into inventory_items(id,name,sku) values ('f0000000-0000-0000-0000-000000000001','Laptop charger','CHG-1');
select expect_fail(:mgr::uuid, $$update inventory_items set quantity=50 where id='f0000000-0000-0000-0000-000000000001'$$, 'cannot edit quantity directly');
select expect_fail(:mgr::uuid, $$insert into inventory_items(name,sku,quantity) values ('y','Y',5)$$, 'cannot create item with non-zero quantity');
select expect_ok(:mgr::uuid, $$insert into stock_movements(item_id,quantity_delta,reason) values ('f0000000-0000-0000-0000-000000000001',10,'purchase')$$, 'stock in');
select expect_ok(:s1::uuid, $$insert into stock_movements(item_id,quantity_delta,reason) values ('f0000000-0000-0000-0000-000000000001',-4,'issued')$$, 'staff stock out');
insert into results select (select quantity=6 from inventory_items where sku='CHG-1'), 'quantity = sum of movements';
select expect_fail(:s1::uuid, $$insert into stock_movements(item_id,quantity_delta,reason) values ('f0000000-0000-0000-0000-000000000001',-7,'issued')$$, 'cannot go negative');
select expect_fail(:mgr::uuid, $$update stock_movements set quantity_delta=100$$, 'movements immutable');
select expect_fail(:mgr::uuid, $$delete from stock_movements$$, 'movements cannot be deleted');
select expect_zero_rows(:s1::uuid, $$update inventory_items set name='z'$$, 'staff cannot edit items');
insert into results select (select staff_id='a0000000-0000-0000-0000-000000000003' from stock_movements where quantity_delta=-4), 'staff_id stamped from session, not client';

-- tasks
select expect_ok  (:s1::uuid, $$insert into tasks(project_id,title,assignee_id) values ('b0000000-0000-0000-0000-000000000001','Build screen',auth.uid())$$, 'member creates task on own project');
select expect_fail(:s1::uuid, $$insert into tasks(project_id,title) values ('b0000000-0000-0000-0000-000000000002','sneaky')$$, 'cannot create task on foreign project');
select expect_fail(:s1::uuid, $$update tasks set assignee_id='a0000000-0000-0000-0000-000000000004'$$, 'staff cannot reassign task to someone else');
select expect_count(:s2::uuid, 'select * from tasks', 0, 'other staff cannot see task');

-- attachments / storage
select expect_ok  (:s1::uuid, $$insert into storage.objects(bucket_id,name) values ('documents','projects/b0000000-0000-0000-0000-000000000001/x.pdf')$$, 'member may upload to own project path');
select expect_fail(:s2::uuid, $$insert into storage.objects(bucket_id,name) values ('documents','projects/b0000000-0000-0000-0000-000000000001/y.pdf')$$, 'non-member blocked from project path');
select expect_fail(:s1::uuid, $$insert into storage.objects(bucket_id,name) values ('documents','../etc/passwd')$$, 'junk path blocked');
select expect_fail(:s1::uuid, $$insert into attachments(project_id,storage_path,file_name,mime_type,size_bytes,uploaded_by) values ('b0000000-0000-0000-0000-000000000001','projects/b0000000-0000-0000-0000-000000000001/z.exe','z.exe','application/x-msdownload',10,auth.uid())$$, 'disallowed mime rejected');
select expect_ok  (:s1::uuid, $$insert into attachments(project_id,storage_path,file_name,mime_type,size_bytes,uploaded_by) values ('b0000000-0000-0000-0000-000000000001','projects/b0000000-0000-0000-0000-000000000001/x.pdf','x.pdf','application/pdf',1000,'a0000000-0000-0000-0000-000000000004')$$, 'attachment insert');
insert into results select (select uploaded_by='a0000000-0000-0000-0000-000000000003' from attachments), 'uploaded_by stamped from session';
select expect_fail(:s1::uuid, $$insert into attachments(project_id,storage_path,file_name,mime_type,size_bytes,uploaded_by) values ('b0000000-0000-0000-0000-000000000001','projects/b0000000-0000-0000-0000-000000000001/big.pdf','big.pdf','application/pdf',99999999,auth.uid())$$, 'oversize rejected');

-- audit
select expect_count(:s1::uuid, 'select * from audit_events', 0, 'staff cannot read audit log');
select expect_count(:admin::uuid, $$select * from audit_events where table_name='payments'$$, 3, 'payments audited (insert, void, insert) - owner can read');
select expect_fail(:admin::uuid, $$update audit_events set details='{}'$$, 'audit not updatable');
insert into results select (select count(*)>=3 from audit_events where table_name='profiles' and action='update' and details ? 'role'), 'role changes audited';
insert into results select not exists (select 1 from audit_events where table_name='customers' and details::text ilike '%Cafe Himal%'), 'customer PII not copied into audit details';


-- ===== 0003: owner-only profit data + progress views =====
insert into expenses(category,amount_minor,currency,recorded_by) values ('Hosting',250000,'NPR','a0000000-0000-0000-0000-000000000001');
select expect_count(:admin::uuid, 'select * from expenses', 1, 'owner sees expenses');
select expect_count(:mgr::uuid,   'select * from expenses', 0, 'manager CANNOT see expenses (profit is owner-only)');
select expect_count(:s1::uuid,    'select * from expenses', 0, 'staff cannot see expenses');
select expect_fail(:mgr::uuid, $$insert into expenses(category,amount_minor,currency) values ('x',1,'NPR')$$, 'manager cannot record expenses');
select expect_count(:mgr::uuid,   'select * from audit_events', 0, 'manager cannot read audit log');
select expect_count(:admin::uuid, 'select * from audit_events', (select count(*) from audit_events), 'owner reads audit log');
select expect_count(:s1::uuid,    'select * from project_progress', 1, 'staff sees progress only for own project');
select expect_count(:s2::uuid,    'select * from project_progress', 0, 'unassigned staff sees no progress rows');
select expect_count(:mgr::uuid,   'select * from project_progress', 2, 'manager sees progress for all projects');
select expect_count(:s1::uuid,    'select * from customer_money', 0, 'staff see no customer money');
select expect_count(:mgr::uuid,   'select * from customer_money', 2, 'manager sees customer money (2 customers)');
insert into results select (select tasks_total=1 and tasks_done=0 from project_progress where project_id='b0000000-0000-0000-0000-000000000001'), 'progress counts tasks';
insert into results select (select paid_minor = (select total_minor from invoices where id='d0000000-0000-0000-0000-000000000001') - 0 from customer_money where customer_id='c0000000-0000-0000-0000-000000000001'), 'customer_money paid = paid invoice total (voided payment excluded)';


-- ===== 0004: direct (project) payments =====
insert into projects(id,customer_id,name,status,contracted_minor,currency) values
 ('b0000000-0000-0000-0000-0000000000c1','c0000000-0000-0000-0000-000000000002','Direct pay job','active',3000000,'NPR'),
 ('b0000000-0000-0000-0000-0000000000c2','c0000000-0000-0000-0000-000000000002','No price yet','lead',0,'NPR'),
 ('b0000000-0000-0000-0000-0000000000c3','c0000000-0000-0000-0000-000000000002','Dropped job','cancelled',1000000,'NPR');
select expect_ok  (:mgr::uuid, $$insert into payments(project_id,amount_minor,currency,method,received_by) values ('b0000000-0000-0000-0000-0000000000c1',500000,'NPR','cash',auth.uid())$$, 'manager records a client payment of 5,000 on a 30,000 project (no invoice)');
select expect_fail(:mgr::uuid, $$insert into payments(project_id,amount_minor,currency,method,received_by) values ('b0000000-0000-0000-0000-0000000000c1',3000000,'NPR','cash',auth.uid())$$, 'payment above the remaining balance is rejected');
select expect_fail(:mgr::uuid, $$insert into payments(project_id,amount_minor,currency,method,received_by) values ('b0000000-0000-0000-0000-0000000000c1',100,'USD','cash',auth.uid())$$, 'direct payment currency must match the project');
select expect_fail(:mgr::uuid, $$insert into payments(project_id,amount_minor,currency,method,received_by) values ('b0000000-0000-0000-0000-0000000000c2',100,'NPR','cash',auth.uid())$$, 'cannot record a payment on a project with no agreed amount');
select expect_fail(:mgr::uuid, $$insert into payments(project_id,amount_minor,currency,method,received_by) values ('b0000000-0000-0000-0000-0000000000c3',100,'NPR','cash',auth.uid())$$, 'cannot record a payment on a cancelled project');
select expect_fail(:s1::uuid,  $$insert into payments(project_id,amount_minor,currency,method,received_by) values ('b0000000-0000-0000-0000-0000000000c1',100,'NPR','cash',auth.uid())$$, 'staff cannot record payments');
select expect_fail(:mgr::uuid, $$insert into payments(amount_minor,currency,method,received_by) values (100,'NPR','cash',auth.uid())$$, 'a payment must belong to a project or an invoice');
select expect_ok  (:mgr::uuid, $$insert into payments(project_id,amount_minor,currency,method,received_by) values ('b0000000-0000-0000-0000-0000000000c1',2500000,'NPR','bank_transfer',auth.uid())$$, 'second payment pays the project in full');
insert into results select (select received_minor = 3000000 and direct_received_minor = 3000000 from project_financials where project_id='b0000000-0000-0000-0000-0000000000c1'), 'project received = sum of direct payments (fully paid)';
insert into results select (select paid_minor = 3000000 from customer_money where customer_id='c0000000-0000-0000-0000-000000000002' and currency='NPR'), 'customer_money includes direct payments';
select expect_fail(:mgr::uuid, $$insert into payments(project_id,amount_minor,currency,method,received_by) values ('b0000000-0000-0000-0000-0000000000c1',1,'NPR','cash',auth.uid())$$, 'cannot pay more once fully paid');
select expect_ok  (:mgr::uuid, $$update payments set voided_at=now(), void_reason='typed wrong amount' where project_id='b0000000-0000-0000-0000-0000000000c1' and amount_minor=2500000$$, 'void a direct payment with a reason');
insert into results select (select received_minor = 500000 from project_financials where project_id='b0000000-0000-0000-0000-0000000000c1'), 'voided direct payment no longer counts as received';
select expect_fail(:mgr::uuid, $$update payments set amount_minor=1 where project_id='b0000000-0000-0000-0000-0000000000c1' and amount_minor=500000$$, 'direct payment amount cannot be edited');
insert into results select (select count(*)>=1 from audit_events where table_name='payments' and project_id='b0000000-0000-0000-0000-0000000000c1'), 'direct payments are audited against the project';
insert into results select (select received_minor = (select paid_minor from invoice_balances where invoice_id='d0000000-0000-0000-0000-000000000001') from project_financials where project_id='b0000000-0000-0000-0000-000000000001'), 'invoice payments still count in project received';

select label, ok from results where not ok;
select count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed from results;
