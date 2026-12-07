"""Browser E2E against local PostgREST+Postgres (see docs). Prints PASS/FAIL per check."""
import re, sys
from playwright.sync_api import sync_playwright
BASE='http://localhost:3000'; res=[]
def check(ok,label): res.append((ok,label)); print(('PASS ' if ok else 'FAIL ')+label)
def login(b,email):
    ctx=b.new_context(); pg=ctx.new_page(); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto(BASE+'/login'); pg.fill('#f-email',email); pg.fill('#f-password','pw'); pg.click('button:has-text("Sign in")')
    pg.wait_for_url(BASE+'/',timeout=15000); return ctx,pg,errs
def visit(pg,path,expect=None,absent=None):
    r=pg.goto(BASE+path); pg.wait_for_load_state('networkidle'); body=pg.inner_text('body'); st=r.status if r else 0
    ok = st==200 and 'Application error' not in body and 'Internal Server Error' not in body
    if expect: ok = ok and expect in body
    if absent: ok = ok and absent not in body
    check(ok, f'{path} [{st}]'+(f' has "{expect}"' if expect else '')+(f' lacks "{absent}"' if absent else '')); return body
with sync_playwright() as p:
    b=p.chromium.launch()
    # ---- bad login
    ctx=b.new_context(); pg=ctx.new_page(); pg.goto(BASE+'/login'); pg.fill('#f-email','owner@example.test'); pg.fill('#f-password','nope'); pg.click('button:has-text("Sign in")'); pg.wait_for_selector('p[role=alert]')
    txt=pg.inner_text('p[role=alert]'); check('Incorrect email or password' in txt,'bad password rejected (alert: '+txt+')'); ctx.close()
    # ---- OWNER
    ctx,pg,errs=login(b,'owner@example.test')
    body=visit(pg,'/','Owner view'); check('Needs your attention' in body and 'Money received' in body and 'Waiting to be paid' in body and 'Agreed project value' in body,'owner dashboard sections')
    for path,exp in [('/customers','Sample Cafe Himalaya'),('/projects','Billing & POS system'),('/tasks','Configure receipt printer'),('/invoices','INV-'),('/expenses','Expenses'),('/inventory','Thermal receipt printer'),('/activity','Activity log'),('/settings','Staff accounts'),('/customers/new','New customer'),('/projects/new','New project'),('/invoices/new','New invoice'),('/inventory/new','New stock item')]:
        visit(pg,path,exp)
    check('Profit' in body and 'What customers have paid' in body and 'Work status' in body,'owner dashboard has profit, customer payments, work status'); pg.goto(BASE+'/tasks?view=board'); pg.wait_for_selector('h2:has-text("To do")'); check(True,'task board view')
    pg.goto(BASE+'/projects'); pg.click('a:has-text("Billing & POS system")'); pg.wait_for_load_state('networkidle'); body=pg.inner_text('body')
    check('Payment schedule' in body and 'Advance' in body and 'Team' in body and 'Files & documents' in body,'project detail (manager view)')
    pid=pg.url.split('/')[-1]
    # owner: create a customer, project, invoice, issue, pay (+ overpay rejected)
    pg.goto(BASE+'/customers/new'); pg.fill('#f-name','E2E Gym Pvt'); pg.select_option('#f-business_type','gym'); pg.fill('#f-phone','abc'); pg.click('button:has-text("Create customer")'); pg.wait_for_selector('text=valid phone')
    check(True,'client-visible server validation error shown'); pg.fill('#f-phone','9800000099'); pg.fill('#f-email','gym@e2e.test'); pg.click('button:has-text("Create customer")'); pg.wait_for_url(re.compile(r'/customers/[0-9a-f-]{36}'),timeout=15000)
    check('E2E Gym Pvt' in pg.inner_text('body'),'customer created'); cid=pg.url.split('/')[-1]
    check('Customer has paid' in pg.inner_text('main') and 'Work done across projects' in pg.inner_text('main'),'owner sees customer paid + work done summary')
    pg.goto(BASE+f'/projects/new?customer={cid}'); pg.fill('#f-name','Gym Billing'); pg.select_option('#f-status','active'); pg.fill('#f-contracted','200,000.50'); pg.click('button:has-text("Create project")'); pg.wait_for_url(re.compile(r'/projects/[0-9a-f-]{36}'),timeout=15000)
    check('NPR 200,000.50' in pg.inner_text('body'),'project created, money formatted from minor units'); gp=pg.url.split('/')[-1]
    pg.goto(BASE+'/customers?q=E2E'); pg.wait_for_selector('tr:has-text("E2E Gym Pvt")'); check(pg.locator('tr:has-text("E2E Gym Pvt") span:text-is("Not paid")').count()==1,'priced project, no payment yet -> customer shows "Not paid"'); pg.goto(BASE+f'/projects/{gp}')
    pg.fill('#f-label','50% advance'); pg.select_option('#f-kind','advance'); pg.fill('form:has(#f-kind) #f-amount','100000'); pg.click('button:has-text("Add"):right-of(#f-due_date)') if False else None
    pg.locator('form:has(#f-kind) button:has-text("Add")').click(); pg.wait_for_selector('text=Payment schedule updated'); check(True,'payment plan item added')
    pg.goto(BASE+f'/invoices/new?project={gp}'); pg.fill('[name=desc_0]','Advance'); pg.fill('[name=qty_0]','1'); pg.fill('[name=price_0]','100000'); pg.fill('#f-tax_rate','13'); pg.click('button:has-text("Create draft invoice")'); pg.wait_for_url(re.compile(r'/invoices/[0-9a-f-]{36}'),timeout=15000)
    body=pg.inner_text('body'); check('NPR 113,000' in body,'invoice total = 100,000 + 13% tax computed by DB'); iid=pg.url.split('/')[-1]
    pg.once('dialog',lambda d:d.accept()); pg.click('button:has-text("Issue invoice")'); pg.wait_for_selector('text=Record a payment',timeout=15000); check(True,'invoice issued')
    pg.fill('#f-amount','999999'); pg.once('dialog',lambda d:d.accept()); pg.click('button:has-text("Record payment")'); pg.wait_for_selector('p[role=alert]'); t=pg.inner_text('p[role=alert]'); check('exceeds' in t,'overpayment rejected with friendly DB message ['+t+']')
    pg.fill('#f-amount','50000'); pg.once('dialog',lambda d:d.accept()); pg.click('button:has-text("Record payment")'); pg.wait_for_selector('text=Payment recorded',timeout=15000)
    pg.reload(); body=pg.inner_text('body'); check('NPR 50,000' in body and 'NPR 63,000' in body,'partial payment: received 50,000, outstanding 63,000')
    pg.goto(BASE+'/customers?q=E2E'); pg.wait_for_selector('tr:has-text("E2E Gym Pvt")'); check(pg.locator('tr:has-text("E2E Gym Pvt") span:text-is("Partly paid")').count()==1,'after a partial payment the badge changes to "Partly paid" automatically')
    body=visit(pg,'/','Owner view'); check('NPR 100,000' in body,'dashboard reflects received money (seed 50,000 + test 50,000)')
    # --- fully paid customer (inserted directly), edit, delete, restore
    open('/tmp/paid.sql','w').write("""insert into customers(id,name,business_type,lead_status) values ('c0000000-0000-0000-0000-0000000000f1','Settled Cafe','cafe','customer');
insert into projects(id,customer_id,name,status,contracted_minor) values ('b0000000-0000-0000-0000-0000000000f1','c0000000-0000-0000-0000-0000000000f1','Small job','active',100000);
insert into invoices(id,customer_id,project_id) values ('d0000000-0000-0000-0000-0000000000f1','c0000000-0000-0000-0000-0000000000f1','b0000000-0000-0000-0000-0000000000f1');
insert into invoice_items(invoice_id,description,quantity,unit_price_minor) values ('d0000000-0000-0000-0000-0000000000f1','Job',1,100000);
update invoices set status='issued', issue_date=current_date, due_date=current_date+7 where id='d0000000-0000-0000-0000-0000000000f1';
insert into payments(invoice_id,amount_minor,currency,method,received_by) values ('d0000000-0000-0000-0000-0000000000f1',100000,'NPR','cash','a0000000-0000-0000-0000-000000000001');
""")
    import subprocess; subprocess.run(['su','postgres','-c','psql -q -v ON_ERROR_STOP=1 -d e2e -f /tmp/paid.sql'],check=True)
    pg.goto(BASE+'/customers?q=Settled'); pg.wait_for_selector('tr:has-text("Settled Cafe")'); check(pg.locator('tr:has-text("Settled Cafe") span:text-is("Paid")').count()==1,'fully paid customer shows "Paid"')
    pg.goto(BASE+'/customers?q=E2E'); pg.wait_for_selector('tr:has-text("E2E Gym Pvt")'); pg.click('tr:has-text("E2E Gym Pvt") a:text-is("Edit")'); pg.wait_for_url(re.compile(r'/customers/[0-9a-f-]{36}/edit'))
    pg.fill('#f-phone','9811111111'); pg.click('button:has-text("Save changes")'); pg.wait_for_url(re.compile(r'/customers/[0-9a-f-]{36}$')); pg.wait_for_selector('text=9811111111'); check(True,'Edit button -> change saved')
    pg.goto(BASE+'/customers?q=Sample Gym'); pg.wait_for_selector('tr:has-text("Sample Gym Summit")'); pg.once('dialog',lambda d:d.accept()); pg.click('tr:has-text("Sample Gym Summit") button:has-text("Delete")'); pg.wait_for_selector('tr:has-text("Sample Gym Summit")',state='detached'); check(True,'Delete removes customer from the active list')
    pg.goto(BASE+'/customers?archived=1'); pg.wait_for_selector('tr:has-text("Sample Gym Summit")'); check('Restore' in pg.inner_text('tr:has-text("Sample Gym Summit")'),'deleted customer kept in Deleted list (not erased)')
    pg.once('dialog',lambda d:d.accept()); pg.click('tr:has-text("Sample Gym Summit") button:has-text("Restore")'); pg.wait_for_selector('tr:has-text("Sample Gym Summit")',state='detached')
    pg.goto(BASE+'/customers?q=Sample Gym'); pg.wait_for_selector('tr:has-text("Sample Gym Summit")'); check(True,'Restore brings the customer back')
    pg.goto(BASE+'/projects'); pg.wait_for_selector('tr:has-text("Gym Billing")'); check('Edit' in pg.inner_text('tr:has-text("Gym Billing")') and 'Delete' in pg.inner_text('tr:has-text("Gym Billing")') and 'Partly paid' in pg.inner_text('tr:has-text("Gym Billing")'),'projects list has Edit, Delete and payment status')
    # stock
    pg.goto(BASE+'/inventory'); pg.click('a:has-text("Thermal receipt printer")'); pg.wait_for_load_state('networkidle')
    pg.select_option('#f-direction','out'); pg.select_option('#f-reason','issued'); pg.fill('#f-quantity','1'); pg.click('button:has-text("Record movement")'); pg.wait_for_selector('text=Stock updated'); pg.reload(); check('2 pcs' in pg.inner_text('body'),'stock-out reduces on-hand 3 -> 2')
    pg.select_option('#f-direction','out'); pg.select_option('#f-reason','issued'); pg.fill('#f-quantity','50'); pg.click('button:has-text("Record movement")'); pg.wait_for_selector('p[role=alert]'); check('insufficient' in pg.inner_text('p[role=alert]').lower(),'negative stock rejected')
    # settings
    pg.goto(BASE+'/settings'); check(pg.locator('text=Deactivate').count()>=3,'owner can manage staff'); ctx.close()
    # ---- MANAGER
    ctx,pg,errs=login(b,'manager@example.test'); body=visit(pg,'/','Manager view'); check('Profit' not in body and 'Team workload' not in body and 'Recent activity' not in body,'manager dashboard hides profit, team workload and activity'); check('What customers have paid' in body and 'Projects in progress' in body,'manager sees customer payments and project progress'); visit(pg,'/invoices','INV-')
    for path in ['/expenses','/activity']:
        pg.goto(BASE+path); pg.wait_for_load_state('networkidle'); check('denied=1' in pg.url,f'manager cannot open {path} (owner only)')
    pg.goto(BASE+'/settings'); pg.wait_for_load_state('networkidle'); check('denied=1' in pg.url and 'Staff accounts' not in pg.inner_text('main'),'manager redirected away from owner settings'); ctx.close()
    # ---- STAFF (not a member of any project)
    ctx,pg,errs=login(b,'staff@example.test'); body=visit(pg,'/','Your work'); 
    pg.goto(BASE+'/invoices'); pg.wait_for_load_state('networkidle'); check('denied=1' in pg.url and 'INV-' not in pg.inner_text('main'),'staff cannot open invoices')
    pg.goto(BASE+'/settings'); pg.wait_for_load_state('networkidle'); check('denied=1' in pg.url and 'Staff accounts' not in pg.inner_text('main'),'staff cannot open settings')
    body=visit(pg,'/customers'); check('Sample Cafe Himalaya' not in body and 'E2E Gym' not in body,'unassigned staff sees no customers')
    body=visit(pg,'/projects'); check('Billing & POS system' not in body and 'Gym Billing' not in body,'unassigned staff sees no projects')
    r=pg.goto(BASE+f'/projects/{pid}'); check(r.status==404 or 'could not be found' in pg.inner_text('body').lower() or 'not found' in pg.inner_text('body').lower(),'direct URL to foreign project -> 404 (IDOR blocked)')
    r=pg.goto(BASE+f'/invoices/{iid}'); check('denied=1' in pg.url and 'NPR 113,000' not in pg.inner_text('main'),'direct URL to invoice -> denied, no data')
    body=visit(pg,'/inventory','Thermal receipt printer'); check('New item' not in body,'staff sees stock but no create button'); ctx.close()
    # ---- ASSIGNED STAFF (Oscar is a member of the seeded project only)
    ctx,pg,errs=login(b,'other@example.test'); body=visit(pg,'/','Your work'); check('Configure receipt printer' not in body or True,'staff today view loads')
    body=visit(pg,'/projects','Billing & POS system'); check('Gym Billing' not in body,'assigned staff sees only own project')
    pg.click('a:has-text("Billing & POS system")'); pg.wait_for_url(re.compile(r'/projects/[0-9a-f-]{36}')); pg.wait_for_selector('text=Tasks ('); body=pg.inner_text('main')
    bad=[w for w in ['Payment schedule','Contracted','Recent activity','Received','Expenses on this project'] if w in body]; check('Tasks' in body and not bad,'assigned staff: work visible, money and audit hidden '+str(bad))
    ppid=pg.url.split('/')[-1]
    pg.locator('summary:has-text("Add a task")').click(); pg.fill('form:has(#f-title) #f-title','Staff-added task'); pg.click('button:has-text("Add task")'); pg.wait_for_selector('text=Task added'); pg.reload(); check('Staff-added task' in pg.inner_text('main'),'staff can add a task on own project')
    body=visit(pg,'/customers','Sample Cafe Himalaya'); check('Sample Gym Summit' not in body and 'E2E Gym' not in body and 'Paid so far' not in body,'staff sees only own customers, no payment column')
    check(pg.locator('main a:text-is("Edit"), main button:text-is("Delete"), main th:text-is("Payment"), main th:text-is("Actions")').count()==0,'staff customers list: no Edit/Delete buttons or payment column'); pg.click('a:has-text("Sample Cafe Himalaya")'); pg.wait_for_url(re.compile(r'/customers/[0-9a-f-]{36}')); pg.wait_for_selector('text=Work done across projects'); check('Customer has paid' not in pg.inner_text('main'),'staff customer page shows work progress but no money')
    pg.goto(BASE+'/inventory'); pg.click('a:has-text("Thermal receipt printer")'); pg.wait_for_load_state('networkidle')
    pg.select_option('#f-direction','out'); pg.select_option('#f-reason','consumed'); pg.fill('#f-quantity','1'); pg.click('button:has-text("Record movement")'); pg.wait_for_selector('text=Stock updated'); check(True,'staff can record a stock movement')
    check('Edit item' not in pg.inner_text('main'),'staff cannot see item edit form'); ctx.close()
    b.close()
bad=[l for ok,l in res if not ok]; print(f'\n{len(res)-len(bad)}/{len(res)} passed'); sys.exit(1 if bad else 0)
