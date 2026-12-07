import Link from 'next/link';
import { requireSession } from '@/lib/auth';
import { PageHeader, Table, StatusBadge, Empty, Pager, FilterBar, Select, qs, Stat } from '@/components/ui';
import { PAGE_SIZE } from '@/lib/constants';
import { page as pg, safeLike } from '@/lib/data';
import { fmtDate } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
export const metadata = { title: 'Invoices & payments' };
const PS = ['draft', 'unpaid', 'partially_paid', 'paid', 'overdue', 'void'].map((v) => ({ value: v, label: v.replace('_', ' ') }));
export default async function Invoices({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams; const { supabase } = await requireSession('manager'); const p = pg(sp.page);
  let q = supabase.from('invoice_balances').select('*', { count: 'exact' });
  if (sp.status) q = q.eq('payment_status', sp.status); const term = safeLike(sp.q ?? ''); if (term) q = q.ilike('invoice_number', `%${term}%`);
  const { data, count } = await q.order('due_date', { ascending: false, nullsFirst: true }).range((p - 1) * PAGE_SIZE, p * PAGE_SIZE - 1);
  const ids = [...new Set((data ?? []).map((d: any) => d.customer_id))];
  const { data: cs } = ids.length ? await supabase.from('customers').select('id,name').in('id', ids) : { data: [] as any[] };
  const cname = new Map((cs ?? []).map((c: any) => [c.id, c.name]));
  const { data: od } = await supabase.from('invoice_balances').select('currency,balance_minor').eq('payment_status', 'overdue');
  const odBy: Record<string, number> = {}; (od ?? []).forEach((r: any) => { odBy[r.currency] = (odBy[r.currency] ?? 0) + r.balance_minor; });
  return (
    <>
      <PageHeader title="Invoices & payments" actions={<Link href="/invoices/new" className="btn-primary">New invoice</Link>} />
      {Object.keys(odBy).length > 0 && <div className="mb-4 grid gap-3 sm:grid-cols-3">{Object.entries(odBy).map(([c, v]) => <Stat key={c} label={`Overdue receivables (${c})`} value={formatMoney(v, c)} tone="bad" />)}</div>}
      <FilterBar action="/invoices"><input name="q" defaultValue={sp.q} placeholder="Invoice number" aria-label="Search invoice number" className="input !w-48" /><Select name="status" value={sp.status} options={PS} all="All statuses" /></FilterBar>
      {!data?.length ? <Empty title="No invoices yet" hint="Create an invoice from a project's payment schedule or here." /> : (
        <Table head={['Invoice', 'Customer', 'Status', 'Due', 'Total', 'Paid', 'Balance']}>
          {data.map((r: any) => (<tr key={r.invoice_id}>
            <td className="td"><Link href={`/invoices/${r.invoice_id}`} className="font-medium text-brand hover:underline">{r.invoice_number}</Link></td>
            <td className="td">{cname.get(r.customer_id) ?? '—'}</td><td className="td"><StatusBadge value={r.payment_status} text={r.payment_status.replace('_', ' ')} /></td>
            <td className="td">{fmtDate(r.due_date)}</td><td className="td tabular-nums">{formatMoney(r.total_minor, r.currency)}</td>
            <td className="td tabular-nums">{formatMoney(r.paid_minor, r.currency)}</td><td className="td tabular-nums font-medium">{r.status === 'issued' ? formatMoney(r.balance_minor, r.currency) : '—'}</td></tr>))}
        </Table>)}
      <Pager base={'/invoices' + qs({ q: sp.q, status: sp.status })} page={p} total={count ?? 0} size={PAGE_SIZE} />
    </>
  );
}
