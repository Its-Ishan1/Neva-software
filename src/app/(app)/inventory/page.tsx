import Link from 'next/link';
import { requireSession, isManager } from '@/lib/auth';
import { PageHeader, Table, Empty, Badge, Pager, FilterBar, Select, qs, Card } from '@/components/ui';
import { ActionForm, Field, Submit } from '@/components/ActionForm';
import { PAGE_SIZE } from '@/lib/constants';
import { page as pg } from '@/lib/data';
import { addSupplier } from './actions';
export const metadata = { title: 'Company stock' };
export default async function Inventory({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams; const { supabase, profile } = await requireSession(); const m = isManager(profile.role); const p = pg(sp.page);
  let q = supabase.from('inventory_items').select('id,name,sku,category,unit,quantity,reorder_level,is_asset,assignee:profiles!inventory_items_assigned_to_fkey(full_name)').limit(1000);
  q = sp.archived === '1' ? q.not('archived_at', 'is', null) : q.is('archived_at', null);
  if (sp.kind === 'asset') q = q.eq('is_asset', true); if (sp.kind === 'supply') q = q.eq('is_asset', false);
  const term = (sp.q ?? '').replace(/[%_,()*\\]/g, ' ').trim().slice(0, 80); if (term) q = q.or(`name.ilike.%${term}%,sku.ilike.%${term}%`);
  const { data } = await q.order('name'); let rows = (data ?? []) as any[];
  const isLow = (r: any) => Number(r.reorder_level) > 0 && Number(r.quantity) <= Number(r.reorder_level);
  const lowCount = rows.filter(isLow).length; if (sp.low === '1') rows = rows.filter(isLow);
  const total = rows.length; rows = rows.slice((p - 1) * PAGE_SIZE, p * PAGE_SIZE);
  return (
    <>
      <PageHeader title="Company stock & assets" sub={lowCount ? `${lowCount} item${lowCount > 1 ? 's' : ''} at or below reorder level` : 'Our own equipment and supplies (not customer software)'} actions={m && <Link href="/inventory/new" className="btn-primary">New item</Link>} />
      <FilterBar action="/inventory"><input name="q" defaultValue={sp.q} placeholder="Search name or SKU" aria-label="Search" className="input !w-56" />
        <Select name="kind" value={sp.kind} options={[{ value: 'asset', label: 'Assets' }, { value: 'supply', label: 'Supplies' }]} all="All items" />
        <Select name="low" value={sp.low} options={[{ value: '1', label: 'Low stock only' }]} all="Any level" /><Select name="archived" value={sp.archived} options={[{ value: '1', label: 'Archived' }]} all="Active" /></FilterBar>
      {!rows.length ? <Empty title="No items found" /> : (
        <Table head={['Item', 'SKU', 'Category', 'Quantity', 'Assigned to']}>{rows.map((r) => (
          <tr key={r.id}><td className="td"><Link href={`/inventory/${r.id}`} className="font-medium text-brand hover:underline">{r.name}</Link></td><td className="td">{r.sku}</td><td className="td">{r.category ?? '—'}</td>
            <td className="td tabular-nums">{Number(r.quantity)} {r.unit} {isLow(r) && <Badge tone="warn">Low stock</Badge>}</td><td className="td">{r.assignee?.full_name ?? (r.is_asset ? 'Unassigned' : '—')}</td></tr>))}</Table>)}
      <Pager base={'/inventory' + qs({ q: sp.q, kind: sp.kind, low: sp.low, archived: sp.archived })} page={p} total={total} size={PAGE_SIZE} />
      {m && <div className="mt-6 max-w-md"><Card title="Add a supplier"><ActionForm action={addSupplier} className="space-y-3" resetOnSuccess><Field name="name" label="Supplier name" required /><Field name="contact" label="Contact person" /><Field name="phone" label="Phone" type="tel" /><Submit variant="ghost">Add supplier</Submit></ActionForm></Card></div>}
    </>
  );
}
