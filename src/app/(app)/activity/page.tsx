import { requireSession } from '@/lib/auth';
import { PageHeader, Table, Empty, Pager, FilterBar, Select, qs, Badge } from '@/components/ui';
import { PAGE_SIZE } from '@/lib/constants';
import { page as pg } from '@/lib/data';
import { fmtDateTime } from '@/lib/dates';
import { describe } from '@/lib/audit';
export const metadata = { title: 'Activity log' };
const TABLES = ['payments', 'invoices', 'projects', 'customers', 'tasks', 'profiles', 'project_members', 'expenses', 'attachments', 'inventory_items', 'payment_plan_items', 'app_settings'];
export default async function Activity({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams; const { supabase } = await requireSession('admin'); const p = pg(sp.page);
  let q = supabase.from('audit_events').select('id,occurred_at,actor_id,action,table_name,record_id,details', { count: 'exact' });
  if (sp.table && TABLES.includes(sp.table)) q = q.eq('table_name', sp.table); if (sp.actor) q = q.eq('actor_id', sp.actor);
  const { data, count } = await q.order('occurred_at', { ascending: false }).range((p - 1) * PAGE_SIZE, p * PAGE_SIZE - 1);
  const { data: ppl } = await supabase.from('profiles').select('id,full_name'); const names = new Map((ppl ?? []).map((x: any) => [x.id, x.full_name]));
  return (
    <>
      <PageHeader title="Activity log" sub="Append-only record of important changes: payments, invoices, projects, roles and more." />
      <FilterBar action="/activity"><Select name="table" value={sp.table} options={TABLES.map((t) => ({ value: t, label: t.replace(/_/g, ' ') }))} all="All records" />
        <Select name="actor" value={sp.actor} options={(ppl ?? []).map((x: any) => ({ value: x.id, label: x.full_name }))} all="Everyone" /></FilterBar>
      {!data?.length ? <Empty title="No activity found" /> : (
        <Table head={['When', 'Who', 'What', 'Detail']}>{data.map((a: any) => (
          <tr key={a.id}><td className="td whitespace-nowrap">{fmtDateTime(a.occurred_at)}</td><td className="td">{names.get(a.actor_id) ?? <Badge>System</Badge>}</td>
            <td className="td">{a.table_name.replace(/_/g, ' ')}</td><td className="td">{describe(a)}</td></tr>))}</Table>)}
      <Pager base={'/activity' + qs({ table: sp.table, actor: sp.actor })} page={p} total={count ?? 0} size={PAGE_SIZE} />
    </>
  );
}
