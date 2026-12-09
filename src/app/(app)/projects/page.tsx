import Link from 'next/link';
import { requireSession, isManager } from '@/lib/auth';
import { PageHeader, Table, StatusBadge, Empty, Pager, FilterBar, Select, qs, Badge, Progress, pctOf, PayBadge } from '@/components/ui';
import { Submit } from '@/components/ActionForm';
import { PROJECT_STATUSES, SERVICES, label, PAGE_SIZE } from '@/lib/constants';
import { page as pg, safeLike } from '@/lib/data';
import { fmtDate, todayNP } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { setProjectArchived } from './actions';
export const metadata = { title: 'Projects' };
export default async function Projects({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams; const { supabase, profile } = await requireSession(); const p = pg(sp.page); const m = isManager(profile.role); const today = todayNP();
  let q = supabase.from('projects').select('id,name,service,status,priority,due_date,contracted_minor,currency,archived_at,customers(name)', { count: 'exact' });
  q = sp.archived === '1' ? q.not('archived_at', 'is', null) : q.is('archived_at', null);
  if (sp.status === 'overdue') q = q.lt('due_date', today).in('status', ['proposed', 'active', 'on_hold']);
  else if (sp.status) q = q.eq('status', sp.status);
  if (sp.service) q = q.eq('service', sp.service);
  const term = safeLike(sp.q ?? ''); if (term) q = q.ilike('name', `%${term}%`);
  const { data, count } = await q.order('due_date', { ascending: true, nullsFirst: false }).range((p - 1) * PAGE_SIZE, p * PAGE_SIZE - 1);
  const ids = (data ?? []).map((r: any) => r.id);
  const [finR, progR] = await Promise.all([
    m && ids.length ? supabase.from('project_financials').select('project_id,received_minor').in('project_id', ids) : Promise.resolve({ data: [] as any[] }),
    ids.length ? supabase.from('project_progress').select('*').in('project_id', ids) : Promise.resolve({ data: [] as any[] })]);
  const rec = new Map<string, number>((finR.data ?? []).map((x: any) => [x.project_id, Number(x.received_minor)]));
  const prog = new Map<string, any>((progR.data ?? []).map((x: any) => [x.project_id, x]));
  const archivedView = sp.archived === '1';
  return (
    <>
      <PageHeader title={archivedView ? 'Deleted projects' : 'Projects'} actions={m && <Link href="/projects/new" className="btn-primary">New project</Link>} />
      <FilterBar action="/projects">
        <input name="q" defaultValue={sp.q} placeholder="Search project name" aria-label="Search" className="input !w-60" />
        <Select name="status" value={sp.status} options={[...PROJECT_STATUSES, { value: 'overdue', label: 'Overdue' }]} all="All statuses" />
        <Select name="service" value={sp.service} options={SERVICES} all="All services" />
        <Select name="archived" value={sp.archived} options={[{ value: '1', label: 'Deleted (archived)' }]} all="Active" />
      </FilterBar>
      {!data?.length ? <Empty title="No projects match" hint={m ? 'Create a project from a customer or here.' : 'You are not assigned to any projects yet.'} /> : (
        <Table head={['Project', 'Customer', 'Status', 'Work done', 'Due', ...(m ? ['Payment', 'Actions'] : [])]}>
          {data.map((r: any) => { const late = r.due_date && r.due_date < today && ['proposed', 'active', 'on_hold'].includes(r.status);
            const pr = prog.get(r.id); const v = pctOf(pr?.tasks_total ? pr.tasks_done : pr?.milestones_done ?? 0, pr?.tasks_total ? pr.tasks_total : pr?.milestones_total ?? 0);
            return (<tr key={r.id}>
              <td className="td"><Link href={`/projects/${r.id}`} className="font-medium text-brand hover:underline">{r.name}</Link><div className="text-xs text-mute">{label(SERVICES, r.service)}</div></td>
              <td className="td">{r.customers?.name ?? '—'}</td>
              <td className="td"><div className="flex flex-wrap gap-1"><StatusBadge value={r.status} text={label(PROJECT_STATUSES, r.status)} />{late && <Badge tone="bad">Overdue</Badge>}</div></td>
              <td className="td w-40"><div className="flex items-center gap-2"><Progress value={v} tone={v === 100 ? 'ok' : 'brand'} label={`${r.name} work done`} /><span className="w-9 text-right text-xs tabular-nums text-mute">{v === null ? '—' : `${Math.round(v)}%`}</span></div></td>
              <td className="td whitespace-nowrap">{fmtDate(r.due_date)}</td>
              {m && <td className="td w-52"><PayBadge paid={rec.get(r.id) ?? 0} agreed={r.contracted_minor} />{r.contracted_minor > 0 && <p className="mt-1 text-xs tabular-nums text-mute">{formatMoney(rec.get(r.id) ?? 0, r.currency)} of {formatMoney(r.contracted_minor, r.currency)}</p>}</td>}
              {m && <td className="td"><div className="flex gap-2">{!r.archived_at && r.status !== 'cancelled' && <Link href={`/projects/${r.id}#payments`} className="btn-primary !px-3 !py-1.5">Payment</Link>}<Link href={`/projects/${r.id}/edit`} className="btn-ghost !px-3 !py-1.5">Edit</Link>
                <form action={setProjectArchived}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="archive" value={r.archived_at ? '0' : '1'} />
                  <Submit variant={r.archived_at ? 'ghost' : 'danger'} className="!px-3 !py-1.5" confirm={r.archived_at ? `Restore ${r.name}?` : `Delete ${r.name}?\n\nIt moves to "Deleted" and you can restore it later. Invoices, payments and history are kept.`}>{r.archived_at ? 'Restore' : 'Delete'}</Submit></form></div></td>}
            </tr>); })}
        </Table>)}
      <Pager base={'/projects' + qs({ q: sp.q, status: sp.status, service: sp.service, archived: sp.archived })} page={p} total={count ?? 0} size={PAGE_SIZE} />
    </>
  );
}
