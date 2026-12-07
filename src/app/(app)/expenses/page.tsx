import Link from 'next/link';
import { requireSession } from '@/lib/auth';
import { PageHeader, Table, Empty, Card, Pager, qs } from '@/components/ui';
import { ActionForm, Field, Submit } from '@/components/ActionForm';
import { CURRENCIES, PAGE_SIZE } from '@/lib/constants';
import { page as pg, projectOptions } from '@/lib/data';
import { fmtDate, todayNP } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { addExpense, voidExpense } from '../invoices/actions';
export const metadata = { title: 'Expenses' };
export default async function Expenses({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams; const { supabase } = await requireSession('admin'); const p = pg(sp.page);
  const { data, count } = await supabase.from('expenses').select('id,category,description,amount_minor,currency,spent_on,project_id,projects(name)', { count: 'exact' }).is('voided_at', null).order('spent_on', { ascending: false }).range((p - 1) * PAGE_SIZE, p * PAGE_SIZE - 1);
  const projects = await projectOptions(supabase);
  return (
    <>
      <PageHeader title="Expenses" sub="Project-linked or general company spending." />
      <div className="grid gap-5 xl:grid-cols-3">
        <div className="xl:col-span-2">{!data?.length ? <Empty title="No expenses yet" /> : (
          <Table head={['Date', 'Category', 'Project', 'Amount', '']}>{data.map((e: any) => (
            <tr key={e.id}><td className="td">{fmtDate(e.spent_on)}</td><td className="td">{e.category}<div className="text-xs text-mute">{e.description}</div></td>
              <td className="td">{e.project_id ? <Link className="text-brand hover:underline" href={`/projects/${e.project_id}`}>{e.projects?.name}</Link> : 'General'}</td>
              <td className="td tabular-nums">{formatMoney(e.amount_minor, e.currency)}</td>
              <td className="td"><form action={voidExpense}><input type="hidden" name="id" value={e.id} /><Submit variant="ghost" confirm="Remove this expense from totals?">Void</Submit></form></td></tr>))}</Table>)}
          <Pager base={'/expenses' + qs({})} page={p} total={count ?? 0} size={PAGE_SIZE} /></div>
        <Card title="Record an expense"><ActionForm action={addExpense} className="space-y-3" resetOnSuccess>
          <Field name="category" label="Category" required placeholder="Hosting, travel, equipment…" /><Field name="description" label="Description" />
          <Field name="amount" label="Amount" inputMode="decimal" required /><Field name="currency" label="Currency" type="select" options={CURRENCIES} defaultValue="NPR" required />
          <Field name="spent_on" label="Date" type="date" defaultValue={todayNP()} required /><Field name="project_id" label="Project (optional)" type="select" options={projects} blank="General expense" />
          <Submit>Save expense</Submit></ActionForm></Card>
      </div>
    </>
  );
}
