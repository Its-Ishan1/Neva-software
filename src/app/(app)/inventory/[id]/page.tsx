import { notFound } from 'next/navigation';
import { requireSession, isManager } from '@/lib/auth';
import { PageHeader, Card, Table, Badge, Notice, Stat } from '@/components/ui';
import { ActionForm, Field, Submit } from '@/components/ActionForm';
import { staffOptions } from '@/lib/data';
import { STOCK_IN, STOCK_OUT, label } from '@/lib/constants';
import { fmtDateTime } from '@/lib/dates';
import { uuid } from '@/lib/schemas';
import { ItemForm } from '../ItemForm';
import { recordMovement, setItemArchived } from '../actions';
export default async function ItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; if (!uuid.safeParse(id).success) notFound();
  const { supabase: sb, profile } = await requireSession(); const m = isManager(profile.role);
  const { data: it } = await sb.from('inventory_items').select('*').eq('id', id).maybeSingle(); if (!it) notFound();
  const [mv, staff, sup] = await Promise.all([
    sb.from('stock_movements').select('id,quantity_delta,reason,note,moved_at,who:profiles!stock_movements_staff_id_fkey(full_name)').eq('item_id', id).order('moved_at', { ascending: false }).limit(100),
    staffOptions(sb), sb.from('suppliers').select('id,name').is('archived_at', null).order('name')]);
  const low = Number(it.reorder_level) > 0 && Number(it.quantity) <= Number(it.reorder_level);
  return (
    <>
      <PageHeader title={it.name} sub={<span className="flex gap-2">SKU {it.sku}{it.is_asset && <Badge tone="brand">Asset</Badge>}{low && <Badge tone="warn">Low stock</Badge>}</span>}
        actions={m && <form action={setItemArchived}><input type="hidden" name="id" value={id} /><input type="hidden" name="archive" value={it.archived_at ? '0' : '1'} /><Submit variant="danger" confirm={it.archived_at ? 'Restore item?' : 'Archive this item? Movement history is kept.'}>{it.archived_at ? 'Restore' : 'Archive'}</Submit></form>} />
      {it.archived_at && <Notice>Archived items cannot receive stock movements.</Notice>}
      <div className="mb-5 grid gap-3 sm:grid-cols-3"><Stat label="On hand" value={`${Number(it.quantity)} ${it.unit}`} tone={low ? 'warn' : undefined} sub="Calculated from movements" /><Stat label="Reorder level" value={`${Number(it.reorder_level)} ${it.unit}`} /></div>
      <div className="grid gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          <Card title="Movement history"><Table head={['When', 'Change', 'Reason', 'By', 'Note']}>{(mv.data ?? []).map((x: any) => (
            <tr key={x.id}><td className="td">{fmtDateTime(x.moved_at)}</td><td className={`td tabular-nums font-medium ${Number(x.quantity_delta) < 0 ? 'text-bad' : 'text-ok'}`}>{Number(x.quantity_delta) > 0 ? '+' : ''}{Number(x.quantity_delta)}</td>
              <td className="td">{label([...STOCK_IN, ...STOCK_OUT], x.reason)}</td><td className="td">{x.who?.full_name}</td><td className="td">{x.note}</td></tr>))}</Table></Card>
          {m && <Card title="Edit item"><details><summary className="cursor-pointer text-sm font-medium text-brand">Show form</summary><div className="mt-4"><ItemForm item={it} staff={staff} suppliers={(sup.data ?? []).map((s: any) => ({ value: s.id, label: s.name }))} /></div></details></Card>}
        </div>
        {!it.archived_at && <Card title="Record stock movement"><ActionForm action={recordMovement} className="space-y-3" resetOnSuccess><input type="hidden" name="item_id" value={id} />
          <Field name="direction" label="Direction" type="select" options={[{ value: 'in', label: 'Stock in' }, { value: 'out', label: 'Stock out' }]} defaultValue="in" required />
          <Field name="reason" label="Reason" type="select" options={[...STOCK_IN.map((o) => ({ ...o, label: 'In: ' + o.label })), ...STOCK_OUT.map((o) => ({ ...o, label: 'Out: ' + o.label }))]} required hint="Reason must match the direction." />
          <Field name="quantity" label={`Quantity (${it.unit})`} inputMode="decimal" required /><Field name="note" label="Note" /><Submit>Record movement</Submit></ActionForm></Card>}
      </div>
    </>
  );
}
