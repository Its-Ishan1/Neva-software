import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireSession, isManager } from '@/lib/auth';
import { PageHeader, Card, StatusBadge, Empty, Notice, Kpi, Progress, pctOf, PayBadge } from '@/components/ui';
import { Files } from '@/components/Files';
import { PROJECT_STATUSES, BUSINESS_TYPES, label } from '@/lib/constants';
import { formatMoney } from '@/lib/money';
import { fmtDate } from '@/lib/dates';
import { uuid } from '@/lib/schemas';
import { setCustomerArchived } from '../actions';
import { Submit } from '@/components/ActionForm';

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; if (!uuid.safeParse(id).success) notFound();
  const { supabase, profile } = await requireSession(); const m = isManager(profile.role);
  const { data: c } = await supabase.from('customers').select('*').eq('id', id).maybeSingle(); if (!c) notFound();
  const { data: projects } = await supabase.from('projects').select('id,name,status,due_date,contracted_minor,currency').eq('customer_id', id).is('archived_at', null).order('created_at', { ascending: false });
  const list = (projects ?? []) as any[]; const pids = list.map((p) => p.id);
  const [progR, finR, cmR] = await Promise.all([
    pids.length ? supabase.from('project_progress').select('*').in('project_id', pids) : Promise.resolve({ data: [] as any[] }),
    m && pids.length ? supabase.from('project_financials').select('project_id,received_minor').in('project_id', pids) : Promise.resolve({ data: [] as any[] }),
    m ? supabase.from('customer_money').select('currency,paid_minor,invoiced_minor').eq('customer_id', id) : Promise.resolve({ data: [] as any[] }),
  ]);
  const prog = new Map<string, any>((progR.data ?? []).map((x: any) => [x.project_id, x]));
  const rec = new Map<string, number>((finR.data ?? []).map((x: any) => [x.project_id, Number(x.received_minor)]));
  const tasksTotal = (progR.data ?? []).reduce((a: number, x: any) => a + x.tasks_total, 0), tasksDone = (progR.data ?? []).reduce((a: number, x: any) => a + x.tasks_done, 0);
  const workPct = pctOf(tasksDone, tasksTotal);
  const cur = list.find((p) => p.currency)?.currency ?? 'NPR';
  const agreed = list.filter((p) => p.currency === cur && p.status !== 'cancelled').reduce((a, p) => a + p.contracted_minor, 0);
  const paid = (cmR.data ?? []).filter((x: any) => x.currency === cur).reduce((a: number, x: any) => a + Number(x.paid_minor), 0);
  const left = Math.max(agreed - paid, 0);
  const otherCur = new Set(list.map((p) => p.currency)); otherCur.delete(cur);
  return (
    <>
      <PageHeader title={c.name} sub={<span className="flex flex-wrap items-center gap-2"><StatusBadge value={c.lead_status} />{m && <PayBadge paid={paid} agreed={agreed} />} {label(BUSINESS_TYPES, c.business_type)}{c.contact_name ? ` · ${c.contact_name}` : ''}{c.phone ? ` · ${c.phone}` : ''}</span>}
        actions={m && <>{list.filter((p) => p.status !== 'cancelled').length === 1 && <Link className="btn-primary" href={`/projects/${list.filter((p) => p.status !== 'cancelled')[0].id}#payments`}>Record payment</Link>}<Link href={`/customers/${c.id}/edit`} className="btn-ghost">Edit</Link><form action={setCustomerArchived}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="archive" value={c.archived_at ? '0' : '1'} />
          <Submit variant="danger" confirm={c.archived_at ? 'Restore this customer?' : 'Delete this customer?\n\nThey move to "Deleted" and you can restore them later. Projects, invoices and payment history are kept.'}>{c.archived_at ? 'Restore' : 'Delete'}</Submit></form></>} />
      {c.archived_at && <Notice>This customer is archived. Records and history are preserved.</Notice>}
      <section aria-label="Customer summary" className={`mb-6 grid gap-4 sm:grid-cols-2 ${m ? 'xl:grid-cols-4' : 'xl:grid-cols-2'}`}>
        <Kpi icon="folder" label="Projects" value={list.length} sub={`${list.filter((p) => p.status === 'active').length} active · ${list.filter((p) => p.status === 'completed').length} completed`} />
        <div className="card p-4"><p className="text-sm text-mute">Work done across projects</p><p className="mt-0.5 text-2xl font-semibold tabular-nums">{workPct === null ? '—' : `${Math.round(workPct)}%`}</p><Progress value={workPct} tone="brand" label="Work done" className="mt-2" /><p className="mt-1.5 text-xs text-mute">{tasksTotal ? `${tasksDone} of ${tasksTotal} tasks` : 'No tasks yet'}</p></div>
        {m && <Kpi icon="receipt" label="Customer has paid" value={formatMoney(paid, cur)} tone="ok" sub={`of ${formatMoney(agreed, cur)} agreed`} />}
        {m && <Kpi icon="wallet" label="Still to pay" value={formatMoney(left, cur)} tone={left > 0 ? 'warn' : 'ok'} sub={left > 0 ? 'Agreed amount not yet received' : 'Fully paid'} />}
      </section>
      {m && otherCur.size > 0 && <Notice>This customer also has projects in {[...otherCur].join(', ')}. Totals above show {cur} only.</Notice>}
      <div className="grid gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          <Card title="Projects" actions={m && <Link className="btn-ghost" href={`/projects/new?customer=${c.id}`}>Add project</Link>}>
            {!list.length ? <Empty title="No projects yet" hint={m ? 'Add the first project for this customer.' : undefined} /> : <ul className="divide-y divide-line">{list.map((p) => {
              const pr = prog.get(p.id); const v = pctOf(pr?.tasks_total ? pr.tasks_done : pr?.milestones_done ?? 0, pr?.tasks_total ? pr.tasks_total : pr?.milestones_total ?? 0);
              return (<li key={p.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex items-center justify-between gap-3"><Link className="font-medium text-brand hover:underline" href={`/projects/${p.id}`}>{p.name}</Link><StatusBadge value={p.status} text={label(PROJECT_STATUSES, p.status)} /></div>
                <div className="mt-2 flex items-center gap-3"><Progress value={v} tone={v === 100 ? 'ok' : 'brand'} label={`${p.name} work done`} /><span className="w-10 text-right text-xs tabular-nums text-mute">{v === null ? '—' : `${Math.round(v)}%`}</span></div>
                <p className="mt-1 text-xs text-mute">Due {fmtDate(p.due_date)}{m ? ` · paid ${formatMoney(rec.get(p.id) ?? 0, p.currency)} of ${formatMoney(p.contracted_minor, p.currency)}` : ''}{m && p.status !== 'cancelled' && <Link href={`/projects/${p.id}#payments`} className="ml-3 font-medium text-brand hover:underline">Record payment</Link>}</p></li>); })}</ul>}
          </Card>
          <Card title="Customer details" actions={m && <Link className="btn-ghost" href={`/customers/${c.id}/edit`}>Edit</Link>}>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">{[['Contact', c.contact_name], ['Phone', c.phone], ['Email', c.email], ['Address', c.address], ['Lead source', c.lead_source], ['Follow-up', c.follow_up_date ? fmtDate(c.follow_up_date) : null], ['Notes', c.notes]].map(([k, v]) => <div key={k as string}><dt className="text-mute">{k}</dt><dd className="whitespace-pre-wrap">{v ?? '—'}</dd></div>)}</dl></Card>
        </div>
        <Files sb={supabase} scope="customer" id={c.id} canArchive={m} />
      </div>
    </>
  );
}
