import { ActionForm, Field, Submit } from '@/components/ActionForm';
import { SERVICES, PROJECT_STATUSES, PRIORITIES, CURRENCIES, type Opt } from '@/lib/constants';
import { minorToInput } from '@/lib/money';
import { saveProject } from './actions';
export function ProjectForm({ p, customers, defaultCustomer }: { p?: any; customers: Opt[]; defaultCustomer?: string }) {
  return (
    <ActionForm action={saveProject} className="grid gap-4 sm:grid-cols-2">
      {p && <input type="hidden" name="id" value={p.id} />}
      <Field className="sm:col-span-2" name="name" label="Project name" defaultValue={p?.name} required />
      <Field name="customer_id" label="Customer" type="select" options={customers} blank="Select customer" defaultValue={p?.customer_id ?? defaultCustomer} required />
      <Field name="service" label="Service type" type="select" options={SERVICES} defaultValue={p?.service ?? 'website'} required />
      <Field name="status" label="Status" type="select" options={PROJECT_STATUSES} defaultValue={p?.status ?? 'lead'} required />
      <Field name="priority" label="Priority" type="select" options={PRIORITIES} defaultValue={p?.priority ?? 'medium'} required />
      <Field name="start_date" label="Start date" type="date" defaultValue={p?.start_date} />
      <Field name="due_date" label="Due date" type="date" defaultValue={p?.due_date} />
      <Field name="contracted" label="Contracted amount" inputMode="decimal" defaultValue={p ? minorToInput(p.contracted_minor) : '0.00'} required hint="Agreed price; invoices and payments are tracked separately." />
      <Field name="currency" label="Currency" type="select" options={CURRENCIES} defaultValue={p?.currency ?? 'NPR'} required />
      <Field className="sm:col-span-2" name="description" label="Description" type="textarea" defaultValue={p?.description} />
      <Field className="sm:col-span-2" name="deliverables" label="Deliverables" type="textarea" defaultValue={p?.deliverables} />
      <Field className="sm:col-span-2" name="internal_notes" label="Internal notes" type="textarea" defaultValue={p?.internal_notes} />
      <div className="sm:col-span-2"><Submit>{p ? 'Save changes' : 'Create project'}</Submit></div>
    </ActionForm>
  );
}
