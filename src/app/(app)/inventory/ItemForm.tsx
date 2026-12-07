import { ActionForm, Field, Submit } from '@/components/ActionForm';
import type { Opt } from '@/lib/constants';
import { saveItem } from './actions';
export function ItemForm({ item, staff, suppliers }: { item?: any; staff: Opt[]; suppliers: Opt[] }) {
  return (
    <ActionForm action={saveItem} className="grid gap-4 sm:grid-cols-2">
      {item && <input type="hidden" name="id" value={item.id} />}
      <Field className="sm:col-span-2" name="name" label="Item name" defaultValue={item?.name} required />
      <Field name="sku" label="SKU / code" defaultValue={item?.sku} required /><Field name="category" label="Category" defaultValue={item?.category} placeholder="Laptop, cable, stationery…" />
      <Field name="unit" label="Unit" defaultValue={item?.unit ?? 'pcs'} required /><Field name="reorder_level" label="Reorder level" inputMode="decimal" defaultValue={item?.reorder_level ?? 0} hint="Low-stock warning at or below this quantity." />
      {!item && <Field name="opening" label="Opening quantity" inputMode="decimal" hint="Recorded as the first stock movement." />}
      <Field name="supplier_id" label="Supplier" type="select" options={suppliers} blank="None" defaultValue={item?.supplier_id} />
      <Field name="is_asset" label="This is an asset (equipment assigned to a person)" type="checkbox" defaultValue={item?.is_asset} />
      <Field name="assigned_to" label="Assigned to (assets)" type="select" options={staff} blank="Unassigned" defaultValue={item?.assigned_to} />
      <Field className="sm:col-span-2" name="notes" label="Notes" type="textarea" defaultValue={item?.notes} />
      <div className="sm:col-span-2"><Submit>{item ? 'Save changes' : 'Create item'}</Submit></div>
    </ActionForm>
  );
}
