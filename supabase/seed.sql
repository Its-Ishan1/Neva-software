-- Fictional sample data only. Safe to run once on a dev project AFTER the first admin exists. Do not run in production.
do $$
declare adm uuid; c1 uuid; c2 uuid; p1 uuid; inv uuid; it uuid;
begin
  select id into adm from public.profiles where role = 'admin' and is_active limit 1;
  if adm is null then raise notice 'No active admin yet - create the first admin, then re-run seed.'; return; end if;
  if exists (select 1 from public.customers where name = 'Sample Cafe Himalaya') then raise notice 'Seed already applied'; return; end if;

  insert into public.customers(name,business_type,contact_name,phone,email,address,lead_status,assigned_to,follow_up_date,created_by)
  values ('Sample Cafe Himalaya','cafe','Test Owner','+977-9800000001','owner@cafe.example','Kathmandu (fictional)','customer',adm,current_date+3,adm) returning id into c1;
  insert into public.customers(name,business_type,contact_name,email,lead_status,assigned_to,follow_up_date,created_by)
  values ('Sample Gym Summit','gym','Test Manager','gym@example.test','qualified',adm,current_date+1,adm) returning id into c2;

  insert into public.projects(customer_id,name,service,status,priority,start_date,due_date,contracted_minor,currency,created_by)
  values (c1,'Billing & POS system','billing_pos','active','high',current_date-20,current_date+25,15000000,'NPR',adm) returning id into p1;
  insert into public.project_members values (p1, adm);
  insert into public.milestones(project_id,title,status,due_date) values (p1,'Requirements signed off','done',current_date-10),(p1,'UAT','pending',current_date+15);
  insert into public.tasks(project_id,customer_id,title,status,priority,assignee_id,due_date,created_by)
  values (p1,c1,'Configure receipt printer','todo','medium',adm,current_date+2,adm),(p1,c1,'Import menu items','in_progress','high',adm,current_date-1,adm);

  insert into public.payment_plan_items(project_id,kind,label,amount_minor,due_date,sort_order) values
    (p1,'advance','50% advance',7500000,current_date-20,1),(p1,'final','Final payment',7500000,current_date+25,2);
  insert into public.invoices(customer_id,project_id,plan_item_id,currency,tax_rate_bps)
    select c1,p1,id,'NPR',0 from public.payment_plan_items where project_id=p1 and kind='advance' returning id into inv;
  insert into public.invoice_items(invoice_id,description,quantity,unit_price_minor) values (inv,'Advance - Billing & POS',1,7500000);
  update public.invoices set status='issued', issue_date=current_date-20, due_date=current_date-6 where id=inv;
  insert into public.payments(invoice_id,amount_minor,currency,method,reference,received_by) values (inv,5000000,'NPR','bank_transfer','SAMPLE-TXN-001',adm);

  insert into public.inventory_items(name,sku,category,unit,reorder_level) values ('Thermal receipt printer','EQ-PRN-01','Equipment','pcs',2) returning id into it;
  insert into public.stock_movements(item_id,quantity_delta,reason,note,staff_id) values (it,3,'initial','Opening stock (sample)',adm);
end $$;
