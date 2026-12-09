import Link from 'next/link';
import { requireSession, isManager, ROLE_LABEL } from '@/lib/auth';
import { Card, Empty, Notice, StatusBadge, Badge, Progress, pctOf, Kpi, Avatar, Icon } from '@/components/ui';
import { PROJECT_STATUSES, LEAD_STATUSES, label } from '@/lib/constants';
import { formatMoney } from '@/lib/money';
import { addDays, fmtDate, fmtDateTime, todayNP } from '@/lib/dates';
import { describe } from '@/lib/audit';

export const metadata = { title: 'Overview' };
const RANGES: [string, string][] = [['30', '30 days'], ['90', '90 days'], ['365', '12 months'], ['all', 'All time']];
const OPEN_LEAD = ['new', 'contacted', 'qualified', 'proposal_sent'];
const STAGES: [string, string][] = [['new', 'New'], ['contacted', 'Contacted'], ['qualified', 'Qualified'], ['proposal_sent', 'Proposal sent'], ['won', 'Won'], ['customer', 'Customers']];
const TASK_COLS: [string, string, string][] = [['done', 'Done', 'bg-ok'], ['in_progress', 'In progress', 'bg-brand'], ['todo', 'To do', 'bg-line'], ['blocked', 'Blocked', 'bg-bad']];
const empty: Promise<{ data: any[] }> = Promise.resolve({ data: [] });

function greeting() {
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kathmandu', hour: 'numeric', hour12: false }).format(new Date()));
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export default async function Dashboard({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams; const { supabase: sb, profile } = await requireSession();
  const today = todayNP(); const m = isManager(profile.role);
  if (!m) return <StaffWork sb={sb} profile={profile} today={today} denied={sp.denied === '1'} />;
  const owner = profile.role === 'admin';

  const range = RANGES.some(([k]) => k === sp.range) ? sp.range! : '30';
  const rangeText = RANGES.find(([k]) => k === range)![1];
  const since = range === 'all' ? '1970-01-01' : addDays(today, -Number(range));
  const [custR, prjR, progR, taskR, finR, cmR, recvR, expR, odR, auditR, peopleR, lowR, fuR]: any[] = await Promise.all([
    sb.from('customers').select('id,name,lead_status,created_at').is('archived_at', null).limit(5000),
    sb.from('projects').select('id,name,status,due_date,contracted_minor,currency,customer_id,customers(name)').is('archived_at', null).limit(3000),
    sb.from('project_progress').select('*').limit(3000),
    sb.from('tasks').select('id,title,status,due_date,project_id,assignee_id').limit(5000),
    sb.from('project_financials').select('*'),
    sb.from('customer_money').select('*'),
    sb.from('payments').select('amount_minor,currency').is('voided_at', null).gte('paid_at', `${since}T00:00:00+05:45`).limit(10000),
    owner ? sb.from('expenses').select('amount_minor,currency').is('voided_at', null).gte('spent_on', since).limit(10000) : empty,
    sb.from('invoice_balances').select('invoice_id,currency,balance_minor').eq('payment_status', 'overdue').limit(500),
    owner ? sb.from('audit_events').select('id,occurred_at,actor_id,action,table_name,details').order('occurred_at', { ascending: false }).limit(6) : empty,
    sb.from('profiles').select('id,full_name,is_active'),
    sb.from('inventory_items').select('id,name,quantity,reorder_level').is('archived_at', null).gt('reorder_level', 0).limit(1000),
    sb.from('customers').select('id,name,follow_up_date').is('archived_at', null).not('lead_status', 'in', '(lost,customer)').lte('follow_up_date', today).order('follow_up_date').limit(20),
  ]);
  const customers = custR.data ?? []; const projects = prjR.data ?? []; const tasks = taskR.data ?? []; const people = peopleR.data ?? [];
  const names = new Map<string, string>(people.map((x: any) => [x.id, x.full_name]));
  const prog = new Map<string, any>((progR.data ?? []).map((x: any) => [x.project_id, x]));
  const fin = new Map<string, any>((finR.data ?? []).map((x: any) => [x.project_id, x]));
  const currencies = [...new Set(projects.map((p: any) => p.currency))] as string[];
  const cur = currencies.includes(sp.currency ?? '') ? sp.currency! : (currencies.includes('NPR') || !currencies.length ? 'NPR' : currencies[0]);

  // ---- work
  const open = tasks.filter((t: any) => t.status !== 'done'); const overdueTasks = open.filter((t: any) => t.due_date && t.due_date < today);
  const doneCount = tasks.length - open.length; const overallPct = pctOf(doneCount, tasks.length);
  const byStatus = (s: string) => tasks.filter((t: any) => t.status === s).length;
  const overdueProj = projects.filter((p: any) => p.due_date && p.due_date < today && ['proposed', 'active', 'on_hold'].includes(p.status));
  const active = projects.filter((p: any) => p.status === 'active'); const completed = projects.filter((p: any) => p.status === 'completed');
  const running = projects.filter((p: any) => ['active', 'on_hold'].includes(p.status)).sort((a: any, b: any) => (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999')).slice(0, 8);
  const pname = new Map<string, string>(projects.map((p: any) => [p.id, p.name]));
  // ---- customers
  const newCust = range === 'all' ? customers.length : customers.filter((c: any) => c.created_at >= `${since}T00:00:00`).length;
  const openLeads = customers.filter((c: any) => OPEN_LEAD.includes(c.lead_status)).length;
  const stageCount = (k: string) => customers.filter((c: any) => c.lead_status === k).length; const maxStage = Math.max(1, ...STAGES.map(([k]) => stageCount(k)));
  // ---- money (one currency at a time; integer minor units)
  const sum = (k: string) => (finR.data ?? []).filter((x: any) => x.currency === cur).reduce((a: number, x: any) => a + Number(x[k]), 0);
  const contracted = projects.filter((p: any) => p.currency === cur && ['active', 'on_hold', 'completed'].includes(p.status)).reduce((a: number, p: any) => a + p.contracted_minor, 0);
  const pipeline = projects.filter((p: any) => p.currency === cur && ['lead', 'proposed'].includes(p.status)).reduce((a: number, p: any) => a + p.contracted_minor, 0);
  const invoiced = sum('invoiced_minor'), received = sum('received_minor'), invReceived = sum('invoice_received_minor');
  const recvPeriod = (recvR.data ?? []).filter((x: any) => x.currency === cur).reduce((a: number, x: any) => a + x.amount_minor, 0);
  const expPeriod = (expR.data ?? []).filter((x: any) => x.currency === cur).reduce((a: number, x: any) => a + x.amount_minor, 0);
  const profit = recvPeriod - expPeriod;
  const odList = (odR.data ?? []).filter((r: any) => r.currency === cur); const overdueMoney = odList.reduce((a: number, r: any) => a + r.balance_minor, 0);
  const unpaid = Math.max(invoiced - invReceived, 0), notInvoiced = Math.max(contracted - received - unpaid, 0);
  const stillToCollect = projects.filter((p: any) => p.currency === cur && ['active', 'on_hold', 'completed'].includes(p.status)).reduce((a: number, p: any) => a + Math.max(p.contracted_minor - Number(fin.get(p.id)?.received_minor ?? 0), 0), 0);
  const base = Math.max(contracted, invoiced, 1); const pct = (n: number) => `${Math.min(100, Math.round((n / base) * 100))}%`;
  // customer payments table
  const paidBy = new Map<string, number>((cmR.data ?? []).filter((x: any) => x.currency === cur).map((x: any) => [x.customer_id, Number(x.paid_minor)]));
  const rows = customers.map((c: any) => {
    const ps = projects.filter((p: any) => p.customer_id === c.id);
    const agreed = ps.filter((p: any) => p.currency === cur && p.status !== 'cancelled').reduce((a: number, p: any) => a + p.contracted_minor, 0);
    return { id: c.id, name: c.name, projects: ps.length, agreed, paid: paidBy.get(c.id) ?? 0 };
  }).filter((r: any) => r.agreed > 0 || r.paid > 0).sort((a: any, b: any) => b.paid - a.paid || b.agreed - a.agreed).slice(0, 6);
  const low = (lowR.data ?? []).filter((i: any) => Number(i.quantity) <= Number(i.reorder_level)); const fu = fuR.data ?? [];
  const load = new Map<string, { open: number; late: number }>(); open.forEach((t: any) => { if (!t.assignee_id) return; const l = load.get(t.assignee_id) ?? { open: 0, late: 0 }; l.open++; if (t.due_date && t.due_date < today) l.late++; load.set(t.assignee_id, l); });

  const attention = [
    overdueMoney > 0 && { text: `${odList.length} overdue invoice${odList.length > 1 ? 's' : ''}`, detail: `${formatMoney(overdueMoney, cur)} still to collect`, href: '/invoices?status=overdue', hot: true },
    overdueProj.length > 0 && { text: `${overdueProj.length} project${overdueProj.length > 1 ? 's are' : ' is'} past the due date`, detail: overdueProj.slice(0, 2).map((p: any) => p.name).join(', '), href: '/projects?status=overdue', hot: true },
    overdueTasks.length > 0 && { text: `${overdueTasks.length} task${overdueTasks.length > 1 ? 's are' : ' is'} overdue`, detail: overdueTasks.slice(0, 2).map((t: any) => t.title).join(', '), href: '/tasks?overdue=1', hot: true },
    fu.length > 0 && { text: `${fu.length} customer follow-up${fu.length > 1 ? 's' : ''} due`, detail: fu.slice(0, 2).map((c: any) => c.name).join(', '), href: '/customers' },
    low.length > 0 && { text: `${low.length} stock item${low.length > 1 ? 's' : ''} running low`, detail: low.slice(0, 2).map((i: any) => i.name).join(', '), href: '/inventory?low=1' },
  ].filter(Boolean) as { text: string; detail: string; href: string; hot?: boolean }[];

  return (
    <div className="mx-auto max-w-7xl">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-2xl font-semibold tracking-tight">{greeting()}, {profile.full_name.split(' ')[0]}</h1>
          <p className="mt-1 text-sm text-mute">{ROLE_LABEL[profile.role]} view · {fmtDate(today)}</p></div>
        <nav aria-label="Time period" className="flex flex-wrap items-center gap-1 rounded-lg bg-white p-1 text-sm shadow-card ring-1 ring-line">
          {RANGES.map(([k, t]) => <Link key={k} href={`/?range=${k}&currency=${cur}`} aria-current={range === k ? 'true' : undefined} className={`whitespace-nowrap rounded-md px-3 py-1.5 ${range === k ? 'bg-side text-white' : 'text-ink hover:bg-paper'}`}>{t}</Link>)}
        </nav>
      </div>
      {sp.denied === '1' && <Notice tone="bad">You don&apos;t have access to that page.</Notice>}

      <section aria-label="Key numbers" className={`mb-6 grid gap-4 sm:grid-cols-2 ${owner ? 'lg:grid-cols-3 2xl:grid-cols-5' : 'xl:grid-cols-4'}`}>
        <Kpi icon="users" label="Customers" value={customers.length} sub={<>{newCust} new · {openLeads} open leads</>} href="/customers" />
        <Kpi icon="folder" label="Active projects" value={active.length} sub={`${completed.length} completed`} href="/projects?status=active" />
        <Kpi icon="check" label="Pending work" value={open.length} sub={overdueTasks.length ? <span className="font-medium text-bad">{overdueTasks.length} overdue</span> : 'None overdue'} tone={overdueTasks.length ? 'warn' : 'brand'} href="/tasks" />
        <Kpi icon="receipt" label={`Money received · ${rangeText}`} value={formatMoney(recvPeriod, cur)} sub={`${formatMoney(stillToCollect, cur)} still to collect`} tone="ok" href="/invoices" />
        {owner && <Kpi icon="trend" label={`Profit · ${rangeText}`} value={formatMoney(profit, cur)} sub={`Received minus ${formatMoney(expPeriod, cur)} expenses`} tone={profit < 0 ? 'bad' : 'ok'} href="/expenses" />}
      </section>

      <div className="mb-6 grid gap-5 lg:grid-cols-5">
        <section aria-labelledby="attn" className="lg:col-span-3">
          <h2 id="attn" className="mb-3 text-base font-semibold">Needs your attention</h2>
          {attention.length === 0 ? (
            <div className="card flex items-center gap-3 border-ok/30 bg-ok-soft px-4 py-5"><span aria-hidden className="text-xl text-ok">✓</span><p className="text-sm font-medium text-ok">All clear. Nothing is overdue today.</p></div>
          ) : (
            <ul className="space-y-2">{attention.map((a) => (
              <li key={a.text}><Link href={a.href} className={`card flex items-center justify-between gap-3 border-l-4 px-4 py-3 hover:shadow-md ${a.hot ? 'border-l-bad' : 'border-l-mari'}`}>
                <span className="min-w-0"><span className="block text-sm font-semibold">{a.text}</span><span className="block truncate text-xs text-mute">{a.detail}</span></span><span aria-hidden className="text-mute">→</span></Link></li>))}</ul>)}
        </section>
        <section aria-labelledby="work" className="lg:col-span-2">
          <h2 id="work" className="mb-3 text-base font-semibold">Work status</h2>
          <div className="card p-4">
            <div className="flex items-end justify-between"><div><p className="text-3xl font-semibold tabular-nums">{overallPct === null ? '—' : `${Math.round(overallPct)}%`}</p><p className="text-sm text-mute">of all tasks done</p></div><p className="text-sm text-mute">{doneCount} of {tasks.length} tasks</p></div>
            <div role="img" aria-label={TASK_COLS.map(([k, l]) => `${byStatus(k)} ${l}`).join(', ')} className="mt-3 flex h-3 overflow-hidden rounded-full bg-line">
              {TASK_COLS.map(([k, , c]) => <div key={k} className={c} style={{ width: `${tasks.length ? (byStatus(k) / tasks.length) * 100 : 0}%` }} />)}</div>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">{TASK_COLS.map(([k, l, c]) => (
              <div key={k} className="flex items-center justify-between"><dt className="flex items-center gap-2 text-mute"><span aria-hidden className={`h-2.5 w-2.5 rounded-full ${c} ${k === 'todo' ? 'ring-1 ring-mute/30' : ''}`} />{l}</dt><dd className="font-medium tabular-nums">{byStatus(k)}</dd></div>))}</dl>
          </div>
        </section>
      </div>

      <section aria-labelledby="proj" className="mb-6">
        <div className="mb-3 flex items-center justify-between"><h2 id="proj" className="text-base font-semibold">Projects in progress</h2><Link href="/projects" className="text-sm text-brand hover:underline">All projects</Link></div>
        {!running.length ? <Empty title="No active projects yet" hint="Projects you start will show their progress and payments here." action={<Link href="/projects/new" className="btn-primary">New project</Link>} /> : (
          <div className="card overflow-x-auto"><table className="w-full min-w-[720px] border-collapse">
            <thead className="border-b border-line"><tr><th scope="col" className="th">Project</th><th scope="col" className="th">Work done</th><th scope="col" className="th">Due</th><th scope="col" className="th">Paid by customer</th></tr></thead>
            <tbody className="divide-y divide-line">{running.map((p: any) => {
              const pr = prog.get(p.id); const done = pr?.tasks_total ? pr.tasks_done : pr?.milestones_done ?? 0; const tot = pr?.tasks_total ? pr.tasks_total : pr?.milestones_total ?? 0;
              const v = pctOf(done, tot); const f = fin.get(p.id); const late = p.due_date && p.due_date < today;
              return (<tr key={p.id}>
                <td className="td"><Link href={`/projects/${p.id}`} className="font-medium text-brand hover:underline">{p.name}</Link><div className="text-xs text-mute">{p.customers?.name} {p.status === 'on_hold' && <Badge tone="warn">On hold</Badge>}</div></td>
                <td className="td w-56"><div className="flex items-center gap-3"><Progress value={v} tone={v === 100 ? 'ok' : 'brand'} label={`${p.name} progress`} /><span className="w-10 text-right text-xs tabular-nums text-mute">{v === null ? '—' : `${Math.round(v)}%`}</span></div><p className="mt-1 text-xs text-mute">{tot ? `${done} of ${tot} ${pr?.tasks_total ? 'tasks' : 'milestones'}` : 'No tasks yet'}</p></td>
                <td className={`td whitespace-nowrap ${late ? 'font-medium text-bad' : ''}`}>{fmtDate(p.due_date)}</td>
                <td className="td w-64"><div className="flex items-center gap-3"><Progress value={pctOf(f?.received_minor ?? 0, p.contracted_minor)} tone="ok" label="Paid" /></div><p className="mt-1 text-xs text-mute tabular-nums">{formatMoney(f?.received_minor ?? 0, p.currency)} of {formatMoney(p.contracted_minor, p.currency)}</p></td>
              </tr>); })}</tbody></table></div>)}
      </section>

      <div className="mb-6 grid gap-5 lg:grid-cols-5">
        <Card title="Lead pipeline" className="lg:col-span-2" actions={<Link className="text-sm text-brand hover:underline" href="/customers">Customers</Link>}>
          <ul className="space-y-3">{STAGES.map(([k, l]) => (
            <li key={k}><div className="mb-1 flex justify-between text-sm"><span>{l}</span><span className="font-medium tabular-nums">{stageCount(k)}</span></div><Progress value={(stageCount(k) / maxStage) * 100} tone={k === 'won' || k === 'customer' ? 'ok' : 'brand'} label={l} /></li>))}</ul>
        </Card>
        <Card title="What customers have paid" className="lg:col-span-3" actions={<span className="text-xs text-mute">{cur}</span>}>
          {!rows.length ? <Empty title="No payments yet" hint="Once a project has an agreed price and invoices, each customer's payments show here." /> : (
            <ul className="divide-y divide-line">{rows.map((r: any) => (
              <li key={r.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex items-center justify-between gap-3"><span className="flex min-w-0 items-center gap-2"><Avatar name={r.name} size={7} /><Link href={`/customers/${r.id}`} className="truncate text-sm font-medium hover:text-brand">{r.name}</Link></span>
                  <span className="shrink-0 text-sm tabular-nums"><b className="font-semibold">{formatMoney(r.paid, cur)}</b> <span className="text-mute">of {formatMoney(r.agreed, cur)}</span></span></div>
                <Progress value={pctOf(r.paid, r.agreed)} tone="ok" label={`${r.name} paid`} className="mt-2" /></li>))}</ul>)}
        </Card>
      </div>

      <section aria-labelledby="money" className="mb-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 id="money" className="text-base font-semibold">Money overview ({cur})</h2>
          {currencies.length > 1 && <nav aria-label="Currency" className="flex gap-1 text-sm">{currencies.map((c) => <Link key={c} href={`/?range=${range}&currency=${c}`} className={`rounded-md px-2.5 py-1 ${c === cur ? 'bg-side text-white' : 'hover:bg-white'}`}>{c}</Link>)}</nav>}</div>
        <div className="card p-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div><p className="text-sm text-mute">Still to collect from clients</p><p className="mt-1 text-xl font-semibold tabular-nums">{formatMoney(stillToCollect, cur)}</p><p className="text-xs text-mute">Agreed amounts minus payments received</p></div>
            <div><p className="text-sm text-mute">Overdue</p><p className={`mt-1 text-xl font-semibold tabular-nums ${overdueMoney > 0 ? 'text-bad' : 'text-ok'}`}>{formatMoney(overdueMoney, cur)}</p><p className="text-xs text-mute">{overdueMoney > 0 ? 'Past the due date' : 'Nothing late'}</p></div>
            <div><p className="text-sm text-mute">Agreed project value</p><p className="mt-1 text-xl font-semibold tabular-nums">{formatMoney(contracted, cur)}</p><p className="text-xs text-mute">Active, paused and finished projects</p></div>
          </div>
          {contracted + invoiced > 0 && (<>
            <div role="img" aria-label={`Of ${formatMoney(contracted, cur)} agreed: ${formatMoney(received, cur)} received, ${formatMoney(unpaid, cur)} invoiced but unpaid, ${formatMoney(notInvoiced, cur)} not yet invoiced`} className="mt-4 flex h-3 overflow-hidden rounded-full bg-line"><div className="bg-ok" style={{ width: pct(received) }} /><div className="bg-mari" style={{ width: pct(unpaid) }} /></div>
            <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
              <div className="flex items-start gap-2"><span aria-hidden className="mt-1.5 h-2.5 w-2.5 rounded-full bg-ok" /><div><dt className="text-mute">Received</dt><dd className="font-medium tabular-nums">{formatMoney(received, cur)}</dd></div></div>
              <div className="flex items-start gap-2"><span aria-hidden className="mt-1.5 h-2.5 w-2.5 rounded-full bg-mari" /><div><dt className="text-mute">Invoiced, not paid</dt><dd className="font-medium tabular-nums">{formatMoney(unpaid, cur)}</dd></div></div>
              <div className="flex items-start gap-2"><span aria-hidden className="mt-1.5 h-2.5 w-2.5 rounded-full bg-line ring-1 ring-mute/30" /><div><dt className="text-mute">Still to pay (not invoiced yet)</dt><dd className="font-medium tabular-nums">{formatMoney(notInvoiced, cur)}</dd></div></div></dl></>)}
          <details className="mt-4 border-t border-line pt-3"><summary className="cursor-pointer text-sm font-medium text-brand">More money details</summary>
            <dl className="mt-3 grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
              {[['Advance payments received', formatMoney(sum('advance_received_minor'), cur)], ['Advance still unpaid', formatMoney(Math.max(sum('advance_invoiced_minor') - sum('advance_received_minor'), 0), cur)],
                ['Final payments received', formatMoney(sum('final_received_minor'), cur)], ['Final payments still unpaid', formatMoney(Math.max(sum('final_invoiced_minor') - sum('final_received_minor'), 0), cur)],
                ...(owner ? [[`Expenses · ${rangeText}`, formatMoney(expPeriod, cur)], [`Profit · ${rangeText}`, formatMoney(profit, cur)]] : []),
                ['Possible future work (leads, proposals)', formatMoney(pipeline, cur)], ['Total received, all time', formatMoney(received, cur)]].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3 border-b border-line/60 pb-1"><dt className="text-mute">{k}</dt><dd className="font-medium tabular-nums">{v}</dd></div>))}</dl>
            <p className="mt-2 text-xs text-mute">Profit = money received in the period minus recorded expenses. Possible future work is only an estimate. Only recorded payments count as received.</p></details>
        </div>
      </section>

      {owner && (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card title="Team workload"><ul className="divide-y divide-line text-sm">{people.filter((x: any) => x.is_active).map((x: any) => { const l = load.get(x.id) ?? { open: 0, late: 0 }; return (
            <li key={x.id} className="flex items-center justify-between py-2"><span className="flex items-center gap-2"><Avatar name={x.full_name} size={7} />{x.full_name}</span><span className="flex gap-2"><Badge>{l.open} open</Badge>{l.late > 0 && <Badge tone="bad">{l.late} overdue</Badge>}</span></li>); })}</ul></Card>
          <Card title="Recent activity" actions={<Link className="text-sm text-brand hover:underline" href="/activity">Full log</Link>}>
            {!(auditR.data ?? []).length ? <p className="text-sm text-mute">Nothing yet.</p> : <ul className="space-y-2 text-sm">{auditR.data.map((a: any) => <li key={a.id}><b className="font-medium">{names.get(a.actor_id) ?? 'System'}</b> {describe(a)} <span className="text-mute">· {a.table_name.replace(/_/g, ' ')} · {fmtDateTime(a.occurred_at)}</span></li>)}</ul>}</Card>
        </div>)}
    </div>
  );
}

async function StaffWork({ sb, profile, today, denied }: { sb: any; profile: any; today: string; denied: boolean }) {
  const [t, c, pm] = await Promise.all([
    sb.from('tasks').select('id,title,status,due_date,project_id,projects(name)').eq('assignee_id', profile.id).neq('status', 'done').order('due_date', { nullsFirst: false }).limit(100),
    sb.from('customers').select('id,name,follow_up_date').eq('assigned_to', profile.id).is('archived_at', null).not('follow_up_date', 'is', null).lte('follow_up_date', addDays(today, 7)).order('follow_up_date').limit(20),
    sb.from('project_members').select('projects(id,name,status,due_date,customers(name))').eq('profile_id', profile.id).limit(50)]);
  const tasks = (t.data ?? []) as any[]; const late = tasks.filter((x) => x.due_date && x.due_date < today);
  const week = tasks.filter((x) => x.due_date && x.due_date >= today && x.due_date <= addDays(today, 7));
  const projs = (pm.data ?? []).map((x: any) => x.projects).filter(Boolean).filter((p: any) => !['completed', 'cancelled'].includes(p.status));
  const { data: progData } = projs.length ? await sb.from('project_progress').select('*').in('project_id', projs.map((p: any) => p.id)) : { data: [] };
  const prog = new Map<string, any>((progData ?? []).map((x: any) => [x.project_id, x]));
  const li = (x: any, bad = false) => <li key={x.id} className="flex items-start justify-between gap-3 py-2.5 text-sm"><span className="min-w-0"><Link href={`/projects/${x.project_id}`} className="font-medium hover:text-brand">{x.title}</Link><span className="block truncate text-xs text-mute">{x.projects?.name}</span></span><span className={`shrink-0 text-xs ${bad ? 'font-medium text-bad' : 'text-mute'}`}>{fmtDate(x.due_date)}</span></li>;
  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-6"><h1 className="text-2xl font-semibold tracking-tight">{greeting()}, {profile.full_name.split(' ')[0]}</h1><p className="mt-1 text-sm text-mute">Your work · {fmtDate(today)}</p></div>
      {denied && <Notice tone="bad">You don&apos;t have access to that page.</Notice>}
      <section aria-label="Key numbers" className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon="check" label="My open tasks" value={tasks.length} href="/tasks?mine=1" />
        <Kpi icon="alert" label="Overdue" value={late.length} tone={late.length ? 'bad' : 'ok'} sub={late.length ? 'Please update these first' : 'You are on track'} href="/tasks?mine=1&overdue=1" />
        <Kpi icon="trend" label="Due this week" value={week.length} tone="warn" href="/tasks?mine=1&view=upcoming" />
        <Kpi icon="folder" label="My projects" value={projs.length} href="/projects" />
      </section>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="My tasks" actions={<Link className="text-sm text-brand hover:underline" href="/tasks?mine=1">All my tasks</Link>}>
          {!tasks.length ? <Empty title="No open tasks" hint="You're all caught up. New tasks assigned to you appear here." /> : <ul className="divide-y divide-line">{[...late.map((x) => li(x, true)), ...tasks.filter((x) => !late.includes(x)).slice(0, 8).map((x) => li(x))]}</ul>}</Card>
        <Card title="My projects">
          {!projs.length ? <Empty title="Not on any project yet" hint="A manager will add you to projects." /> : <ul className="divide-y divide-line">{projs.map((p: any) => { const pr = prog.get(p.id); const v = pctOf(pr?.tasks_done ?? 0, pr?.tasks_total ?? 0); return (
            <li key={p.id} className="py-3 first:pt-0 last:pb-0"><div className="flex justify-between gap-3 text-sm"><span className="min-w-0"><Link className="font-medium text-brand hover:underline" href={`/projects/${p.id}`}>{p.name}</Link><span className="block truncate text-xs text-mute">{p.customers?.name}</span></span><span className="shrink-0 text-xs text-mute">due {fmtDate(p.due_date)}</span></div>
              <div className="mt-2 flex items-center gap-3"><Progress value={v} label={`${p.name} progress`} /><span className="w-10 text-right text-xs tabular-nums text-mute">{v === null ? '—' : `${Math.round(v)}%`}</span></div></li>); })}</ul>}</Card>
        <Card title="Customer follow-ups">{!(c.data ?? []).length ? <p className="text-sm text-mute">No follow-ups this week.</p> : <ul className="divide-y divide-line text-sm">{c.data.map((x: any) => <li key={x.id} className="flex justify-between py-2"><Link className="text-brand hover:underline" href={`/customers/${x.id}`}>{x.name}</Link><span className={`text-xs ${x.follow_up_date <= today ? 'font-medium text-bad' : 'text-mute'}`}>{fmtDate(x.follow_up_date)}</span></li>)}</ul>}</Card>
      </div>
    </div>
  );
}
