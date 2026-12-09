import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireSession, isManager } from '@/lib/auth';
import { PageHeader, Card, StatusBadge, Empty, Notice, Stat, Badge, Progress, pctOf, PayBadge } from '@/components/ui';
import { ActionForm, Field, Submit } from '@/components/ActionForm';
import { Files } from '@/components/Files';
import { staffOptions } from '@/lib/data';
import { PROJECT_STATUSES, SERVICES, MILESTONE_STATUSES, PLAN_KINDS, PRIORITIES, PAY_METHODS, label } from '@/lib/constants';
import { formatMoney } from '@/lib/money';
import { fmtDate, fmtDateTime, todayNP } from '@/lib/dates';
import { uuid } from '@/lib/schemas';
import { TaskForm } from '../../tasks/TaskForm';
import { setTaskStatus } from '../../tasks/actions';
import { setProjectArchived, addMember, removeMember, addMilestone, setMilestoneStatus, addPlanItem, recordProjectPayment, voidProjectPayment } from '../actions';

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; if (!uuid.safeParse(id).success) notFound();
  const { supabase: sb, profile } = await requireSession(); const m = isManager(profile.role); const owner = profile.role === 'admin'; const today = todayNP();
  const { data: p } = await sb.from('projects').select('*, customers(id,name)').eq('id', id).maybeSingle(); if (!p) notFound();
  const [members, milestones, tasks, staff, progR] = await Promise.all([
    sb.from('project_members').select('profile_id, profiles(full_name)').eq('project_id', id),
    sb.from('milestones').select('*').eq('project_id', id).order('sort_order').order('due_date'),
    sb.from('tasks').select('id,title,status,priority,due_date,assignee:profiles!tasks_assignee_id_fkey(full_name)').eq('project_id', id).order('due_date', { nullsFirst: false }),
    staffOptions(sb),
    sb.from('project_progress').select('*').eq('project_id', id).maybeSingle(),
  ]);
  let fin: any = null, plan: any[] = [], invs: any[] = [], exps: any[] = [], audit: any[] = [], customers: any[] = [];
  if (m) {
    const r = await Promise.all([
      sb.from('project_financials').select('*').eq('project_id', id).maybeSingle(),
      sb.from('payment_plan_items').select('*').eq('project_id', id).order('sort_order').order('due_date'),
      sb.from('invoice_balances').select('*').eq('project_id', id).order('due_date'),
      owner ? sb.from('expenses').select('id,category,description,amount_minor,currency,spent_on,voided_at').eq('project_id', id).is('voided_at', null).order('spent_on', { ascending: false }) : Promise.resolve({ data: [] as any[] }),
    ]);
    fin = r[0].data; plan = r[1].data ?? []; invs = r[2].data ?? []; exps = r[3].data ?? []; 
    const a = owner ? await sb.from('audit_events').select('id,occurred_at,action,table_name,details,actor_id').eq('project_id', id).order('occurred_at', { ascending: false }).limit(15) : { data: [] as any[] };
    audit = a.data ?? [];
  }
  let pays: any[] = [];
  if (m) {
    const invIds = invs.map((i: any) => i.invoice_id);
    const pq = sb.from('payments').select('id,amount_minor,currency,paid_at,method,reference,voided_at,void_reason,invoice_id,project_id,receiver:profiles!payments_received_by_fkey(full_name),invoices(invoice_number)').order('paid_at', { ascending: false }).order('created_at', { ascending: false });
    const { data: pd } = await (invIds.length ? pq.or(`project_id.eq.${id},invoice_id.in.(${invIds.join(',')})`) : pq.eq('project_id', id));
    pays = pd ?? [];
  }
  const names = new Map(staff.map((s) => [s.value, s.label]));
  const memberIds = new Set((members.data ?? []).map((x: any) => x.profile_id));
  const pr: any = progR.data; const wp = pctOf(pr?.tasks_total ? pr.tasks_done : pr?.milestones_done ?? 0, pr?.tasks_total ? pr.tasks_total : pr?.milestones_total ?? 0);
  const balance = Math.max(p.contracted_minor - Number(fin?.received_minor ?? 0), 0);
  const late = p.due_date && p.due_date < today && ['proposed', 'active', 'on_hold'].includes(p.status);
  const invByPlan = new Map(invs.filter((i) => i.plan_item_id).map((i) => [i.plan_item_id, i]));
  return (
    <>
      <PageHeader title={p.name} sub={<span className="flex flex-wrap items-center gap-2"><Link className="text-brand hover:underline" href={`/customers/${p.customers?.id}`}>{p.customers?.name}</Link>
        <StatusBadge value={p.status} text={label(PROJECT_STATUSES, p.status)} /><Badge>{label(PRIORITIES, p.priority)} priority</Badge>{m && fin && <PayBadge paid={fin.received_minor} agreed={p.contracted_minor} />}{late && <Badge tone="bad">Overdue</Badge>}</span>}
        actions={m && <><Link href={`/projects/${p.id}/edit`} className="btn-ghost">Edit</Link><form action={setProjectArchived}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="archive" value={p.archived_at ? '0' : '1'} />
          <Submit variant="danger" confirm={p.archived_at ? 'Restore this project?' : 'Delete this project?\n\nIt moves to "Deleted" and you can restore it later. Invoices, payments and history are kept.'}>{p.archived_at ? 'Restore' : 'Delete'}</Submit></form></>} />
      {p.archived_at && <Notice>This project is archived.</Notice>}
      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <Stat label="Service" value={<span className="text-base">{label(SERVICES, p.service)}</span>} sub={`${fmtDate(p.start_date)} → ${fmtDate(p.due_date)}`} />
        <div className="card p-4"><p className="text-sm text-mute">Work done</p>
          <p className="mt-0.5 text-2xl font-semibold tabular-nums">{wp === null ? '—' : `${Math.round(wp)}%`}</p>
          <Progress value={wp} tone={wp === 100 ? 'ok' : 'brand'} label="Work done" className="mt-2" />
          <p className="mt-1.5 text-xs text-mute">{pr?.tasks_total ? `${pr.tasks_done} of ${pr.tasks_total} tasks` : 'No tasks yet'}{pr?.milestones_total ? ` · ${pr.milestones_done} of ${pr.milestones_total} milestones` : ''}</p></div>
        {m && fin && <>
          <Stat label="Contracted" value={formatMoney(p.contracted_minor, p.currency)} sub="Agreed price (not revenue)" />
          <Stat label="Received" value={formatMoney(fin.received_minor, p.currency)} tone="ok" sub={`Invoiced ${formatMoney(fin.invoiced_minor, p.currency)}`} />
          <Stat label="Still to collect" value={formatMoney(Math.max(p.contracted_minor - fin.received_minor, 0), p.currency)} tone={p.contracted_minor > fin.received_minor ? 'warn' : 'ok'} sub="Contracted − received" />
        </>}
      </div>
      <div className="grid gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          {!m && <Card title="Overview"><p className="whitespace-pre-wrap text-sm">{p.description ?? 'No description.'}</p>{p.deliverables && <p className="mt-3 whitespace-pre-wrap text-sm"><b>Deliverables:</b> {p.deliverables}</p>}</Card>}
          {m && (
            <div id="payments"><Card title="Payments from the client" actions={fin && <PayBadge paid={fin.received_minor} agreed={p.contracted_minor} />}>
              <div className="grid gap-4 text-sm sm:grid-cols-3">
                <div><p className="text-mute">Agreed amount</p><p className="mt-0.5 text-xl font-semibold tabular-nums">{formatMoney(p.contracted_minor, p.currency)}</p></div>
                <div><p className="text-mute">Paid so far</p><p className="mt-0.5 text-xl font-semibold tabular-nums text-ok">{formatMoney(fin?.received_minor ?? 0, p.currency)}</p></div>
                <div><p className="text-mute">Balance left</p><p className={`mt-0.5 text-xl font-semibold tabular-nums ${balance > 0 ? 'text-mari-ink' : 'text-ok'}`}>{formatMoney(balance, p.currency)}</p></div>
              </div>
              <Progress value={pctOf(fin?.received_minor ?? 0, p.contracted_minor)} tone="ok" label="Paid" className="mt-3" />
              {p.contracted_minor <= 0 ? <div className="mt-4"><Notice>Set the agreed amount first so payments can be tracked. <Link className="font-medium underline" href={`/projects/${id}/edit`}>Edit project</Link></Notice></div>
                : p.status === 'cancelled' ? <div className="mt-4"><Notice>This project is cancelled, so new payments cannot be recorded.</Notice></div>
                : balance <= 0 ? <div className="mt-4"><Notice tone="ok">Fully paid. Nothing left to collect.</Notice></div> : (
                <div className="mt-5 border-t border-line pt-4"><h3 className="mb-3 text-sm font-semibold">Record a payment</h3>
                  <ActionForm action={recordProjectPayment} idPrefix="pay" resetOnSuccess className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <input type="hidden" name="project_id" value={id} />
                    <Field name="amount" label={`Amount received (${p.currency})`} inputMode="decimal" required hint={`Up to ${formatMoney(balance, p.currency)}`} />
                    <Field name="paid_on" label="Date received" type="date" defaultValue={today} required />
                    <Field name="method" label="How was it paid?" type="select" options={PAY_METHODS} defaultValue="cash" required />
                    <Field name="received_by" label="Received by" type="select" options={staff} defaultValue={profile.id} required />
                    <Field className="lg:col-span-2" name="reference" label="Receipt / transaction ID (optional)" />
                    <Field className="lg:col-span-1" name="notes" label="Note (optional)" />
                    <div className="flex items-end"><Submit confirm="Record this payment? It will count as money received.">Record payment</Submit></div>
                  </ActionForm></div>)}
              <div className="mt-5 border-t border-line pt-4"><h3 className="mb-2 text-sm font-semibold">Payment history</h3>
                {!pays.length ? <p className="text-sm text-mute">No payments recorded yet.</p> : (
                  <ul className="divide-y divide-line text-sm">{pays.map((x: any) => (
                    <li key={x.id} className="py-2.5"><div className="flex flex-wrap items-center justify-between gap-2">
                      <span className={x.voided_at ? 'text-mute line-through' : 'font-medium tabular-nums'}>{formatMoney(x.amount_minor, x.currency)} <span className="font-normal text-mute">· {label(PAY_METHODS, x.method)}</span></span>
                      <span className="text-xs text-mute">{fmtDate(x.paid_at)} · received by {x.receiver?.full_name}{x.reference ? ` · ref ${x.reference}` : ''}</span></div>
                      {x.voided_at ? <p className="text-xs text-bad">Voided: {x.void_reason}</p>
                        : x.invoice_id ? <p className="text-xs text-mute">Paid against invoice <Link className="text-brand hover:underline" href={`/invoices/${x.invoice_id}`}>{x.invoices?.invoice_number}</Link></p>
                        : <details className="mt-1"><summary className="cursor-pointer text-xs text-bad">Entered by mistake? Void this payment</summary>
                            <ActionForm action={voidProjectPayment} idPrefix={`void-${x.id}`} className="mt-2 flex flex-wrap items-end gap-2"><input type="hidden" name="id" value={x.id} /><input type="hidden" name="project_id" value={id} />
                              <Field name="reason" label="Reason" required /><Submit variant="danger" confirm="Void this payment? The paid total will go down by this amount.">Void payment</Submit></ActionForm></details>}
                    </li>))}</ul>)}
              </div>
            </Card></div>)}
          <Card title={`Tasks (${tasks.data?.length ?? 0})`}>
            {!tasks.data?.length ? <Empty title="No tasks yet" /> : (
              <ul className="divide-y divide-line">{tasks.data.map((t: any) => (
                <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span><span className={t.status === 'done' ? 'text-mute line-through' : 'font-medium'}>{t.title}</span>
                    <span className={`block text-xs ${t.due_date && t.due_date < today && t.status !== 'done' ? 'text-bad' : 'text-mute'}`}>{t.assignee?.full_name ?? 'Unassigned'} · due {fmtDate(t.due_date)}</span></span>
                  <form action={setTaskStatus} className="flex gap-1"><input type="hidden" name="id" value={t.id} />
                    <select name="status" defaultValue={t.status} className="input !w-auto !py-1" aria-label={`Status of ${t.title}`}>{['todo', 'in_progress', 'blocked', 'done'].map((s) => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}</select>
                    <button className="btn-ghost !py-1">Set</button></form>
                </li>))}</ul>)}
            <details className="mt-4"><summary className="cursor-pointer text-sm font-medium text-brand">Add a task</summary><div className="mt-3"><TaskForm projectId={id} staff={staff} /></div></details>
          </Card>
          <Card title="Milestones">
            {!milestones.data?.length ? <Empty title="No milestones" /> : <ul className="divide-y divide-line">{milestones.data.map((x: any) => (
              <li key={x.id} className="flex items-center justify-between gap-2 py-2 text-sm"><span>{x.title}<span className="block text-xs text-mute">due {fmtDate(x.due_date)}</span></span>
                {m ? <form action={setMilestoneStatus} className="flex gap-1"><input type="hidden" name="id" value={x.id} />
                  <select name="status" defaultValue={x.status} className="input !w-auto !py-1" aria-label={`Status of ${x.title}`}>{MILESTONE_STATUSES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select><button className="btn-ghost !py-1">Set</button></form>
                  : <StatusBadge value={x.status} />}</li>))}</ul>}
            {m && <ActionForm action={addMilestone} className="mt-4 flex flex-wrap items-end gap-2" resetOnSuccess><input type="hidden" name="project_id" value={id} />
              <Field name="title" label="New milestone" required /><Field name="due_date" label="Due" type="date" /><Submit variant="ghost">Add</Submit></ActionForm>}
          </Card>
          {m && <Card title="Payment schedule" actions={<Link className="btn-ghost" href={`/invoices/new?project=${id}`}>New invoice</Link>}>
            {!plan.length ? <Empty title="No payment schedule" hint="Add the advance, installments and final payment agreed with the customer." /> : (
              <ul className="divide-y divide-line">{plan.map((it: any) => { const inv = invByPlan.get(it.id);
                return (<li key={it.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span><b>{it.label}</b> <Badge>{label(PLAN_KINDS, it.kind)}</Badge><span className="block text-xs text-mute">due {fmtDate(it.due_date)}</span></span>
                  <span className="flex items-center gap-2"><span className="tabular-nums">{formatMoney(it.amount_minor, p.currency)}</span>
                    {inv ? <Link href={`/invoices/${inv.invoice_id}`}><StatusBadge value={inv.payment_status} /></Link> : <Link className="btn-ghost !py-1" href={`/invoices/new?project=${id}&plan=${it.id}`}>Create invoice</Link>}</span></li>); })}</ul>)}
            <ActionForm action={addPlanItem} className="mt-4 grid gap-2 sm:grid-cols-5" resetOnSuccess><input type="hidden" name="project_id" value={id} />
              <Field name="kind" label="Type" type="select" options={PLAN_KINDS} defaultValue="advance" required /><Field name="label" label="Label" required />
              <Field name="amount" label="Amount" inputMode="decimal" required /><Field name="due_date" label="Due" type="date" /><div className="flex items-end"><Submit variant="ghost">Add</Submit></div></ActionForm>
          </Card>}
          {owner && <Card title="Expenses on this project">{!exps.length ? <Empty title="No expenses recorded" /> : <ul className="divide-y divide-line text-sm">{exps.map((e: any) => <li key={e.id} className="flex justify-between py-2"><span>{e.category}<span className="block text-xs text-mute">{e.description} · {fmtDate(e.spent_on)}</span></span><span className="tabular-nums">{formatMoney(e.amount_minor, e.currency)}</span></li>)}</ul>}
            <Link className="mt-3 inline-block text-sm text-brand hover:underline" href="/expenses">Record an expense →</Link></Card>}
        </div>
        <div className="space-y-5">
          <Card title="Team">
            <ul className="space-y-1 text-sm">{(members.data ?? []).map((x: any) => (
              <li key={x.profile_id} className="flex items-center justify-between">{x.profiles?.full_name}{m && <form action={removeMember}><input type="hidden" name="project_id" value={id} /><input type="hidden" name="profile_id" value={x.profile_id} /><button className="text-xs text-bad hover:underline">Remove</button></form>}</li>))}</ul>
            {m && <ActionForm action={addMember} className="mt-3 flex items-end gap-2"><input type="hidden" name="project_id" value={id} />
              <Field className="flex-1" name="profile_id" label="Add member" type="select" options={staff.filter((s) => !memberIds.has(s.value))} blank="Choose…" /><Submit variant="ghost">Add</Submit></ActionForm>}
          </Card>
          <Files sb={sb} scope="project" id={id} canArchive={m} />
          {owner && <Card title="Recent activity">{!audit.length ? <p className="text-sm text-mute">Nothing yet.</p> : <ul className="space-y-2 text-xs">{audit.map((a: any) => (
            <li key={a.id}><b>{names.get(a.actor_id) ?? 'System'}</b> {a.action} {a.table_name.replace(/_/g, ' ')}<span className="block text-mute">{fmtDateTime(a.occurred_at)}</span></li>))}</ul>}</Card>}
        </div>
      </div>
    </>
  );
}
