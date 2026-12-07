import { requireSession } from '@/lib/auth';
import { PageHeader, Card } from '@/components/ui';
import { ActionForm, Field, Submit } from '@/components/ActionForm';
import { customerOptions, projectOptions } from '@/lib/data';
import { CURRENCIES } from '@/lib/constants';
import { minorToInput, bpsToPct } from '@/lib/money';
import { createInvoice } from '../actions';
export const metadata = { title: 'New invoice' };
export default async function NewInvoice({ searchParams }: { searchParams: Promise<{ project?: string; plan?: string }> }) {
  const sp = await searchParams; const { supabase } = await requireSession('manager');
  const [customers, projects, st] = await Promise.all([customerOptions(supabase), projectOptions(supabase), supabase.from('app_settings').select('key,value')]);
  const cfg = Object.fromEntries((st.data ?? []).map((r: any) => [r.key, r.value]));
  let proj: any = null, plan: any = null;
  if (sp.project) { const r = await supabase.from('projects').select('id,customer_id,currency').eq('id', sp.project).maybeSingle(); proj = r.data; }
  if (proj && sp.plan) { const r = await supabase.from('payment_plan_items').select('id,label,amount_minor').eq('id', sp.plan).eq('project_id', proj.id).maybeSingle(); plan = r.data; }
  return (
    <>
      <PageHeader title="New invoice" sub="Created as a draft. Totals are calculated by the database; the invoice locks when issued." />
      <Card><ActionForm action={createInvoice} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field name="customer_id" label="Customer" type="select" options={customers} blank="Select" defaultValue={proj?.customer_id} required />
          <Field name="project_id" label="Project (optional)" type="select" options={projects} blank="None" defaultValue={proj?.id} />
          <Field name="currency" label="Currency" type="select" options={CURRENCIES} defaultValue={proj?.currency ?? cfg.default_currency ?? 'NPR'} required />
          <Field name="tax_label" label="Tax label" defaultValue={cfg.tax_label ?? 'Tax'} required />
          <Field name="tax_rate" label="Tax rate %" inputMode="decimal" defaultValue={bpsToPct(Number(cfg.default_tax_rate_bps ?? 0))} required hint="Configurable. Confirm the correct rate with your accountant." />
          <Field name="discount" label="Discount (amount)" inputMode="decimal" defaultValue="0" />
          {plan && <input type="hidden" name="plan_item_id" value={plan.id} />}
        </div>
        <fieldset className="rounded-md border border-line p-3"><legend className="px-1 text-sm font-medium">Line items</legend>
          <div className="space-y-2">{[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="grid grid-cols-12 gap-2">
              <input name={`desc_${i}`} aria-label={`Item ${i + 1} description`} placeholder="Description" defaultValue={i === 0 && plan ? plan.label : ''} className="input col-span-12 sm:col-span-6" />
              <input name={`qty_${i}`} aria-label={`Item ${i + 1} quantity`} placeholder="Qty" inputMode="decimal" defaultValue={i === 0 && plan ? '1' : ''} className="input col-span-4 sm:col-span-2" />
              <input name={`price_${i}`} aria-label={`Item ${i + 1} unit price`} placeholder="Unit price" inputMode="decimal" defaultValue={i === 0 && plan ? minorToInput(plan.amount_minor) : ''} className="input col-span-8 sm:col-span-4" />
            </div>))}</div></fieldset>
        <Field name="notes" label="Notes" type="textarea" /><Submit>Create draft invoice</Submit>
      </ActionForm></Card>
    </>
  );
}
