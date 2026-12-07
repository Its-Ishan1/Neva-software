import { ActionForm, Field, Submit } from '@/components/ActionForm';
import { BUSINESS_TYPES, LEAD_STATUSES } from '@/lib/constants';
import type { Opt } from '@/lib/constants';
import { saveCustomer } from './actions';

export function CustomerForm({ c, staff }: { c?: any; staff: Opt[] }) {
  return (
    <ActionForm action={saveCustomer} className="grid gap-4 sm:grid-cols-2">
      {c && <input type="hidden" name="id" value={c.id} />}
      <Field className="sm:col-span-2" name="name" label="Business / customer name" defaultValue={c?.name} required />
      <Field name="business_type" label="Business type" type="select" options={BUSINESS_TYPES} defaultValue={c?.business_type ?? 'cafe'} required />
      <Field name="contact_name" label="Primary contact" defaultValue={c?.contact_name} />
      <Field name="phone" label="Phone" type="tel" defaultValue={c?.phone} />
      <Field name="email" label="Email" type="email" defaultValue={c?.email} />
      <Field className="sm:col-span-2" name="address" label="Address" defaultValue={c?.address} />
      <Field name="lead_source" label="Lead source" defaultValue={c?.lead_source} placeholder="Referral, Facebook, walk-in…" />
      <Field name="lead_status" label="Lead status" type="select" options={LEAD_STATUSES} defaultValue={c?.lead_status ?? 'new'} required />
      <Field name="assigned_to" label="Assigned staff" type="select" options={staff} blank="Unassigned" defaultValue={c?.assigned_to} />
      <Field name="follow_up_date" label="Follow-up date" type="date" defaultValue={c?.follow_up_date} />
      <Field className="sm:col-span-2" name="notes" label="Notes" type="textarea" defaultValue={c?.notes} />
      <div className="sm:col-span-2"><Submit>{c ? 'Save changes' : 'Create customer'}</Submit></div>
    </ActionForm>
  );
}
