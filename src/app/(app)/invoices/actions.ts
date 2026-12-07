'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getActiveSession } from '@/lib/auth';
import { invoiceSchema, itemSchema, issueSchema, paymentSchema, expenseSchema, fieldErrors, formObject, uuid, req } from '@/lib/schemas';
import { pctToBps } from '@/lib/money';
import { dbError, denied, fail, success, type ActionResult } from '@/lib/result';

export async function createInvoice(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const s = await getActiveSession('manager'); if (!s) return denied();
  const parsed = invoiceSchema.safeParse(formObject(fd));
  if (!parsed.success) return fail('Please fix the highlighted fields.', fieldErrors(parsed.error));
  const items: { description: string; quantity: string; unit_price_minor: number; sort_order: number }[] = [];
  for (let i = 0; i < 6; i++) {
    const d = String(fd.get(`desc_${i}`) ?? '').trim(), qty = String(fd.get(`qty_${i}`) ?? '').trim(), price = String(fd.get(`price_${i}`) ?? '').trim();
    if (!d && !price) continue;
    const it = itemSchema.safeParse({ description: d, quantity: qty || '1', unit_price: price });
    if (!it.success) return fail(`Line ${i + 1}: ${it.error.issues[0].message}`);
    items.push({ description: it.data.description, quantity: it.data.quantity, unit_price_minor: it.data.unit_price, sort_order: i });
  }
  if (!items.length) return fail('Add at least one line item.');
  const v = parsed.data;
  if (v.project_id) { // customer and project must agree; plan item must belong to the project
    const { data: pr } = await s.supabase.from('projects').select('customer_id').eq('id', v.project_id).maybeSingle();
    if (!pr || pr.customer_id !== v.customer_id) return fail('That project does not belong to the selected customer.', { project_id: 'Mismatch' });
    if (v.plan_item_id) { const { data: pi } = await s.supabase.from('payment_plan_items').select('id').eq('id', v.plan_item_id).eq('project_id', v.project_id).maybeSingle(); if (!pi) return fail('Payment schedule item does not belong to this project.'); }
  } else if (v.plan_item_id) return fail('Choose a project to link a payment schedule item.');
  const { data: inv, error } = await s.supabase.from('invoices').insert({
    customer_id: v.customer_id, project_id: v.project_id, plan_item_id: v.plan_item_id, currency: v.currency, tax_label: v.tax_label,
    tax_rate_bps: pctToBps(v.tax_rate), discount_minor: v.discount, notes: v.notes }).select('id').single();
  if (error) return dbError(error);
  const { error: e2 } = await s.supabase.from('invoice_items').insert(items.map((i) => ({ ...i, invoice_id: inv.id })));
  if (e2) { await s.supabase.from('invoices').update({ status: 'void' }).eq('id', inv.id); return dbError(e2); } // don't leave an empty draft around
  revalidatePath('/invoices');
  redirect(`/invoices/${inv.id}`);
}
export async function issueInvoice(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const s = await getActiveSession('manager'); if (!s) return denied();
  const v = issueSchema.safeParse(formObject(fd)); if (!v.success) return fail('Please fix the dates.', fieldErrors(v.error));
  const { error } = await s.supabase.from('invoices').update({ status: 'issued', issue_date: v.data.issue_date, due_date: v.data.due_date }).eq('id', v.data.invoice_id);
  if (error) return dbError(error);
  revalidatePath(`/invoices/${v.data.invoice_id}`); revalidatePath('/invoices'); return success('Invoice issued. It is now locked.');
}
export async function voidInvoice(fd: FormData) {
  const s = await getActiveSession('manager'); if (!s) return; const id = String(fd.get('id'));
  await s.supabase.from('invoices').update({ status: 'void' }).eq('id', id); revalidatePath(`/invoices/${id}`); revalidatePath('/invoices');
}
export async function recordPayment(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const s = await getActiveSession('manager'); if (!s) return denied();
  const v = paymentSchema.safeParse(formObject(fd)); if (!v.success) return fail('Please fix the highlighted fields.', fieldErrors(v.error));
  const { data: inv } = await s.supabase.from('invoices').select('currency').eq('id', v.data.invoice_id).maybeSingle(); if (!inv) return fail('Invoice not found.');
  const { error } = await s.supabase.from('payments').insert({
    invoice_id: v.data.invoice_id, amount_minor: v.data.amount, currency: inv.currency, method: v.data.method, reference: v.data.reference,
    paid_at: `${v.data.paid_on}T12:00:00+05:45`, received_by: v.data.received_by, notes: v.data.notes });
  if (error) return dbError(error); // overpayment / wrong state are rejected inside the transaction by the database
  revalidatePath(`/invoices/${v.data.invoice_id}`); revalidatePath('/invoices'); revalidatePath('/'); return success('Payment recorded.');
}
export async function voidPayment(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const s = await getActiveSession('manager'); if (!s) return denied();
  const v = z.object({ id: uuid, invoice_id: uuid, reason: req(200) }).safeParse(formObject(fd)); if (!v.success) return fail('A reason is required.', fieldErrors(v.error));
  const { error } = await s.supabase.from('payments').update({ voided_at: new Date().toISOString(), void_reason: v.data.reason }).eq('id', v.data.id);
  if (error) return dbError(error);
  revalidatePath(`/invoices/${v.data.invoice_id}`); revalidatePath('/'); return success('Payment voided.');
}
export async function addExpense(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const s = await getActiveSession('admin'); if (!s) return denied();
  const v = expenseSchema.safeParse(formObject(fd)); if (!v.success) return fail('Please fix the highlighted fields.', fieldErrors(v.error));
  const { amount, ...rest } = v.data;
  const { error } = await s.supabase.from('expenses').insert({ ...rest, amount_minor: amount });
  if (error) return dbError(error);
  revalidatePath('/expenses'); revalidatePath('/'); return success('Expense recorded.');
}
export async function voidExpense(fd: FormData) {
  const s = await getActiveSession('admin'); if (!s) return;
  await s.supabase.from('expenses').update({ voided_at: new Date().toISOString() }).eq('id', String(fd.get('id'))); revalidatePath('/expenses'); revalidatePath('/');
}
