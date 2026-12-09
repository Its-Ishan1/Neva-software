import { z } from 'zod';
import { parseMoney } from '@/lib/money';
import { BUSINESS_TYPES, LEAD_STATUSES, SERVICES, PROJECT_STATUSES, PRIORITIES, TASK_STATUSES, PLAN_KINDS, PAY_METHODS, STOCK_IN, STOCK_OUT, CURRENCIES, MILESTONE_STATUSES } from '@/lib/constants';
import type { Opt } from '@/lib/constants';

const blank = (v: unknown) => (v === '' || v === undefined || v === null ? null : v);
export const req = (max = 200) => z.string({ error: 'Required' }).trim().min(1, 'Required').max(max, `Max ${max} characters`);
export const opt = (max = 2000) => z.preprocess(blank, z.string().trim().max(max, `Max ${max} characters`).nullable());
export const uuid = z.string({ error: 'Required' }).pipe(z.guid('Invalid selection'));
export const optUuid = z.preprocess(blank, z.guid('Invalid selection').nullable());
export const date = z.string({ error: 'Required' }).pipe(z.iso.date('Use a valid date'));
export const optDate = z.preprocess(blank, z.iso.date('Use a valid date').nullable());
export const oneOf = (opts: Opt[]) => z.string({ error: 'Required' }).refine((v) => opts.some((o) => o.value === v), 'Invalid choice');
export const optEmail = z.preprocess(blank, z.email('Enter a valid email').max(200).nullable());
export const optPhone = z.preprocess(blank, z.string().trim().regex(/^[0-9+()\-\s]{6,20}$/, 'Enter a valid phone number').nullable());
export const money = (positive = true) => z.string({ error: 'Required' }).transform((s, ctx) => {
  const m = parseMoney(s);
  if (m === null) { ctx.addIssue({ code: 'custom', message: 'Enter an amount like 15000 or 15000.50' }); return z.NEVER; }
  if (positive && m <= 0) { ctx.addIssue({ code: 'custom', message: 'Must be greater than zero' }); return z.NEVER; }
  return m;
});
export const optMoney = z.preprocess(blank, money(false).nullable());
export const currency = oneOf(CURRENCIES);

export const customerSchema = z.object({
  name: req(200), business_type: oneOf(BUSINESS_TYPES), contact_name: opt(120), phone: optPhone, email: optEmail,
  address: opt(300), notes: opt(4000), lead_source: opt(100), lead_status: oneOf(LEAD_STATUSES),
  assigned_to: optUuid, follow_up_date: optDate,
});
export const projectSchema = z.object({
  customer_id: uuid, name: req(200), description: opt(4000), service: oneOf(SERVICES), status: oneOf(PROJECT_STATUSES),
  priority: oneOf(PRIORITIES), start_date: optDate, due_date: optDate, contracted: money(false), currency,
  deliverables: opt(4000), internal_notes: opt(4000),
}).refine((v) => !v.start_date || !v.due_date || v.due_date >= v.start_date, { path: ['due_date'], message: 'Due date must be on or after start date' });
export const taskSchema = z.object({
  project_id: uuid, title: req(200), description: opt(4000), priority: oneOf(PRIORITIES), assignee_id: optUuid, due_date: optDate, milestone_id: optUuid,
});
export const milestoneSchema = z.object({ project_id: uuid, title: req(200), due_date: optDate });
export const planItemSchema = z.object({ project_id: uuid, kind: oneOf(PLAN_KINDS), label: req(120), amount: money(true), due_date: optDate });
export const invoiceSchema = z.object({
  customer_id: uuid, project_id: optUuid, plan_item_id: optUuid, currency, tax_label: req(40), tax_rate: z.string().regex(/^\d{1,2}(\.\d{1,2})?$/, 'e.g. 13 or 13.5'),
  discount: z.preprocess((v) => (v === '' || v == null ? '0' : v), money(false)), notes: opt(2000),
});
export const itemSchema = z.object({
  description: req(300),
  quantity: z.string().regex(/^\d{1,9}(\.\d{1,3})?$/, 'Quantity like 1 or 2.5').refine((v) => Number(v) > 0, 'Must be > 0'),
  unit_price: money(false),
});
export const issueSchema = z.object({ invoice_id: uuid, issue_date: date, due_date: date })
  .refine((v) => v.due_date >= v.issue_date, { path: ['due_date'], message: 'Due date must be on/after issue date' });
export const paymentSchema = z.object({
  invoice_id: uuid, amount: money(true), method: oneOf(PAY_METHODS), reference: opt(120), paid_on: date, received_by: uuid, notes: opt(500),
});
export const projectPaymentSchema = z.object({
  project_id: uuid, amount: money(true), method: oneOf(PAY_METHODS), reference: opt(120), paid_on: date, received_by: uuid, notes: opt(500),
});
export const expenseSchema = z.object({ project_id: optUuid, category: req(80), description: opt(300), amount: money(true), currency, spent_on: date });
export const itemMasterSchema = z.object({
  name: req(200), sku: req(60), category: opt(80), unit: req(20), reorder_level: z.preprocess((v) => (v === '' ? '0' : v), z.string().regex(/^\d{1,9}(\.\d{1,3})?$/, 'Number like 5')),
  is_asset: z.preprocess((v) => v === 'on', z.boolean()), assigned_to: optUuid, supplier_id: optUuid, notes: opt(1000),
});
export const movementSchema = z.object({
  item_id: uuid, direction: z.enum(['in', 'out']), reason: z.string(), quantity: z.string().regex(/^\d{1,9}(\.\d{1,3})?$/, 'Number like 2 or 1.5').refine((v) => Number(v) > 0, 'Must be > 0'), note: opt(300),
}).refine((v) => (v.direction === 'in' ? STOCK_IN : STOCK_OUT).some((o) => o.value === v.reason), { path: ['reason'], message: 'Invalid reason' });

/** zod issues -> {field: first message} */
export function fieldErrors(err: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of err.issues) { const k = String(i.path[0] ?? '_'); if (!out[k]) out[k] = i.message; }
  return out;
}
export const formObject = (fd: FormData) => Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === 'string'));
export { MILESTONE_STATUSES, TASK_STATUSES };
