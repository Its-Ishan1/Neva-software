import Link from 'next/link';
import { requireSession } from '@/lib/auth';
import { PageHeader, Table, StatusBadge, Empty, Card, FilterBar, Select, Badge } from '@/components/ui';
import { TASK_STATUSES, PRIORITIES, label } from '@/lib/constants';
import { projectOptions, staffOptions } from '@/lib/data';
import { fmtDate, todayNP, addDays } from '@/lib/dates';
import { TaskForm } from './TaskForm';
import { setTaskStatus } from './actions';
export const metadata = { title: 'Tasks' };

export default async function Tasks({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams; const { supabase, profile } = await requireSession(); const today = todayNP(); const view = sp.view === 'board' ? 'board' : sp.view === 'upcoming' ? 'upcoming' : 'list';
  let q = supabase.from('tasks').select('id,title,status,priority,due_date,project_id,assignee_id,projects(name),assignee:profiles!tasks_assignee_id_fkey(full_name)').limit(300);
  if (sp.mine === '1') q = q.eq('assignee_id', profile.id);
  if (sp.status) q = q.eq('status', sp.status); else if (view !== 'board' && sp.showdone !== '1') q = q.neq('status', 'done');
  if (sp.priority) q = q.eq('priority', sp.priority);
  if (sp.overdue === '1') q = q.lt('due_date', today).neq('status', 'done');
  if (view === 'upcoming') q = q.gte('due_date', today).lte('due_date', addDays(today, 14));
  const { data } = await q.order('due_date', { ascending: true, nullsFirst: false });
  const rows = (data ?? []) as any[]; const [projects, staff] = await Promise.all([projectOptions(supabase), staffOptions(supabase)]);
  const Row = (t: any) => (
    <li key={t.id} className="rounded-md border border-line bg-white p-2.5 text-sm">
      <Link href={`/projects/${t.project_id}`} className="text-xs text-brand hover:underline">{t.projects?.name}</Link>
      <p className="font-medium">{t.title}</p>
      <p className={`text-xs ${t.due_date && t.due_date < today && t.status !== 'done' ? 'text-bad' : 'text-mute'}`}>{t.assignee?.full_name ?? 'Unassigned'} · {fmtDate(t.due_date)}</p>
      <form action={setTaskStatus} className="mt-2 flex gap-1"><input type="hidden" name="id" value={t.id} />
        <select name="status" defaultValue={t.status} className="input !py-1 !text-xs" aria-label={`Status of ${t.title}`}>{TASK_STATUSES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select><button className="btn-ghost !px-2 !py-1 !text-xs">Move</button></form>
    </li>);
  const tabs = [['list', 'List'], ['board', 'Board'], ['upcoming', 'Next 14 days']];
  return (
    <>
      <PageHeader title="Tasks" />
      <div role="tablist" aria-label="Task views" className="mb-4 flex gap-1">{tabs.map(([k, l]) => <Link key={k} href={`/tasks?view=${k}${sp.mine === '1' ? '&mine=1' : ''}`} role="tab" aria-selected={view === k} className={view === k ? 'btn-primary' : 'btn-ghost'}>{l}</Link>)}</div>
      <FilterBar action="/tasks"><input type="hidden" name="view" value={view} />
        <Select name="mine" value={sp.mine} options={[{ value: '1', label: 'Assigned to me' }]} all="Everyone" />
        <Select name="status" value={sp.status} options={TASK_STATUSES} all={view === 'board' ? 'All columns' : 'Open tasks'} />
        <Select name="priority" value={sp.priority} options={PRIORITIES} all="Any priority" />
        <Select name="overdue" value={sp.overdue} options={[{ value: '1', label: 'Overdue only' }]} all="Any date" /></FilterBar>
      {!rows.length ? <Empty title="No tasks match" hint="Clear filters or add a task below." /> : view === 'board' ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">{TASK_STATUSES.map((col) => (
          <section key={col.value} aria-label={col.label} className="rounded-lg bg-paper/70 p-2 ring-1 ring-line">
            <h2 className="mb-2 flex justify-between px-1 text-sm font-semibold">{col.label}<span className="text-mute">{rows.filter((r) => r.status === col.value).length}</span></h2>
            <ul className="space-y-2">{rows.filter((r) => r.status === col.value).map(Row)}</ul></section>))}</div>
      ) : (
        <Table head={['Task', 'Project', 'Assignee', 'Priority', 'Status', 'Due']}>
          {rows.map((t) => { const od = t.due_date && t.due_date < today && t.status !== 'done'; return (
            <tr key={t.id}><td className="td font-medium">{t.title}</td>
              <td className="td"><Link href={`/projects/${t.project_id}`} className="text-brand hover:underline">{t.projects?.name}</Link></td>
              <td className="td">{t.assignee?.full_name ?? '—'}</td><td className="td"><StatusBadge value={t.priority} text={label(PRIORITIES, t.priority)} /></td>
              <td className="td"><StatusBadge value={t.status} text={label(TASK_STATUSES, t.status)} /></td>
              <td className={`td ${od ? 'font-medium text-bad' : ''}`}>{fmtDate(t.due_date)} {od && <Badge tone="bad">Overdue</Badge>}</td></tr>); })}
        </Table>)}
      <div className="mt-6 max-w-2xl"><Card title="Add a task"><TaskForm projects={projects} staff={staff} /></Card></div>
    </>
  );
}
