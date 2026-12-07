import Link from 'next/link';
import { requireSession, isManager } from '@/lib/auth';
import { PageHeader, Table, StatusBadge, Empty, Pager, FilterBar, Select, qs, Avatar, Progress, pctOf, PayBadge } from '@/components/ui';
import { Submit } from '@/components/ActionForm';
import { BUSINESS_TYPES, LEAD_STATUSES, label, PAGE_SIZE } from '@/lib/constants';
import { page as pg, safeLike } from '@/lib/data';
import { fmtDate, todayNP } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { setCustomerArchived } from './actions';
export const metadata = { title: 'Customers' };

export default async function Customers({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams; const { supabase, profile } = await requireSession(); const p = pg(sp.page); const m = isManager(profile.role);
  let q = supabase.from('customers').select('id,name,business_type,contact_name,phone,lead_status,follow_up_date,archived_at,assignee:profiles!customers_assigned_to_fkey(full_name)', { count: 'exact' });
  q = sp.archived === '1' ? q.not('archived_at', 'is', null) : q.is('archived_at', null);
  if (sp.type) q = q.eq('business_type', sp.type);
  if (sp.status) q = q.eq('lead_status', sp.status);
  const term = safeLike(sp.q ?? ''); if (term) q = q.or(`name.ilike.%${term}%,contact_name.ilike.%${term}%,email.ilike.%${term}%`);
  const { data, count } = await q.order('name').range((p - 1) * PAGE_SIZE, p * PAGE_SIZE - 1);
  const ids = (data ?? []).map((c: any) => c.id);
  const [pr, cm] = ids.length ? await Promise.all([
    supabase.from('projects').select('customer_id,status,contracted_minor,currency').in('customer_id', ids).is('archived_at', null),
    m ? supabase.from('customer_money').select('customer_id,currency,paid_minor').in('customer_id', ids) : Promise.resolve({ data: [] as any[] })]) : [{ data: [] as any[] }, { data: [] as any[] }];
  const info = new Map<string, { n: number; active: number; agreed: number; paid: number; cur: string }>();
  for (const c of ids) info.set(c, { n: 0, active: 0, agreed: 0, paid: 0, cur: 'NPR' });
  for (const x of (pr.data ?? []) as any[]) { const i = info.get(x.customer_id)!; i.n++; if (x.status === 'active') i.active++; i.cur = x.currency; }
  // agreed = price of every project that is not cancelled, so "Not paid" shows as soon as a price is set
  for (const x of (pr.data ?? []) as any[]) { const i = info.get(x.customer_id)!; if (x.currency === i.cur && x.status !== 'cancelled') i.agreed += x.contracted_minor; }
  for (const x of (cm.data ?? []) as any[]) { const i = info.get(x.customer_id); if (i && x.currency === i.cur) i.paid += Number(x.paid_minor); }
  const today = todayNP(); const archivedView = sp.archived === '1';
  const base = '/customers' + qs({ q: sp.q, type: sp.type, status: sp.status, archived: sp.archived });
  return (
    <>
      <PageHeader title={archivedView ? 'Deleted customers' : 'Customers'} sub={m ? 'Everyone you sell to, what they have bought and what they have paid' : 'Customers on your projects or assigned to you'}
        actions={m && <Link href="/customers/new" className="btn-primary">New customer</Link>} />
      <FilterBar action="/customers">
        <input name="q" defaultValue={sp.q} placeholder="Search name, contact, email" aria-label="Search" className="input !w-64" />
        <Select name="type" value={sp.type} options={BUSINESS_TYPES} all="All types" />
        <Select name="status" value={sp.status} options={LEAD_STATUSES} all="All statuses" />
        <Select name="archived" value={sp.archived} options={[{ value: '1', label: 'Deleted (archived)' }]} all="Active" />
      </FilterBar>
      {!data?.length ? <Empty title={archivedView ? 'No deleted customers' : 'No customers found'} hint={archivedView ? 'Customers you delete are kept here so you can restore them.' : 'Try clearing filters, or add your first customer.'} action={m && !archivedView && <Link href="/customers/new" className="btn-primary">New customer</Link>} /> : (
        <Table head={['Customer', 'Status', 'Projects', ...(m ? ['Payment'] : []), 'Assigned to', 'Follow-up', ...(m ? ['Actions'] : [])]}>
          {data.map((c: any) => { const i = info.get(c.id)!; return (
            <tr key={c.id}>
              <td className="td"><div className="flex items-center gap-3"><Avatar name={c.name} /><div className="min-w-0"><Link href={`/customers/${c.id}`} className="font-medium text-brand hover:underline">{c.name}</Link><div className="text-xs text-mute">{label(BUSINESS_TYPES, c.business_type)}{c.contact_name ? ` · ${c.contact_name}` : ''}</div></div></div></td>
              <td className="td"><StatusBadge value={c.lead_status} text={label(LEAD_STATUSES, c.lead_status)} /></td>
              <td className="td">{i.n ? <>{i.n}<span className="block text-xs text-mute">{i.active} active</span></> : <span className="text-mute">—</span>}</td>
              {m && <td className="td w-56"><PayBadge paid={i.paid} agreed={i.agreed} />{(i.agreed > 0 || i.paid > 0) && <><p className="mt-1.5 text-xs tabular-nums text-mute">{formatMoney(i.paid, i.cur)} of {formatMoney(i.agreed, i.cur)}</p><Progress value={pctOf(i.paid, i.agreed)} tone="ok" label={`${c.name} paid`} className="mt-1" /></>}</td>}
              <td className="td">{c.assignee?.full_name ?? '—'}</td>
              <td className={`td whitespace-nowrap ${c.follow_up_date && c.follow_up_date <= today ? 'font-medium text-bad' : ''}`}>{fmtDate(c.follow_up_date)}</td>
              {m && <td className="td"><div className="flex gap-2">
                <Link href={`/customers/${c.id}/edit`} className="btn-ghost !px-3 !py-1.5">Edit</Link>
                <form action={setCustomerArchived}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="archive" value={c.archived_at ? '0' : '1'} />
                  <Submit variant={c.archived_at ? 'ghost' : 'danger'} className="!px-3 !py-1.5" confirm={c.archived_at ? `Restore ${c.name}?` : `Delete ${c.name}?\n\nThey move to "Deleted" and you can restore them later. Their projects, invoices and payment history are kept.`}>{c.archived_at ? 'Restore' : 'Delete'}</Submit></form></div></td>}
            </tr>); })}
        </Table>)}
      <Pager base={base} page={p} total={count ?? 0} size={PAGE_SIZE} />
    </>
  );
}
