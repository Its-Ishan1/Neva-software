'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getActiveSession } from '@/lib/auth';
import { itemMasterSchema, movementSchema, fieldErrors, formObject, req, opt } from '@/lib/schemas';
import { dbError, denied, fail, success, type ActionResult } from '@/lib/result';

export async function saveItem(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const s = await getActiveSession('manager'); if (!s) return denied();
  const v = itemMasterSchema.safeParse(formObject(fd)); if (!v.success) return fail('Please fix the highlighted fields.', fieldErrors(v.error));
  const id = String(fd.get('id') ?? '');
  if (!v.data.is_asset) v.data.assigned_to = null;
  const { data, error } = await (id ? s.supabase.from('inventory_items').update(v.data).eq('id', id).select('id').maybeSingle() : s.supabase.from('inventory_items').insert(v.data).select('id').single());
  if (error) return dbError(error); if (!data) return fail('Item not found.');
  if (!id) { // opening stock goes through the movement ledger, never a direct quantity write
    const open = String(fd.get('opening') ?? '').trim();
    if (open && Number(open) > 0) { const m = await s.supabase.from('stock_movements').insert({ item_id: data.id, quantity_delta: open, reason: 'initial', note: 'Opening stock' }); if (m.error) return dbError(m.error); }
  }
  revalidatePath('/inventory'); redirect(`/inventory/${data.id}`);
}
export async function recordMovement(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const s = await getActiveSession(); if (!s) return denied();
  const v = movementSchema.safeParse(formObject(fd)); if (!v.success) return fail('Please fix the highlighted fields.', fieldErrors(v.error));
  const delta = (v.data.direction === 'out' ? '-' : '') + v.data.quantity;
  const { error } = await s.supabase.from('stock_movements').insert({ item_id: v.data.item_id, quantity_delta: delta, reason: v.data.reason, note: v.data.note });
  if (error) return dbError(error);
  revalidatePath(`/inventory/${v.data.item_id}`); revalidatePath('/inventory'); revalidatePath('/'); return success('Stock updated.');
}
export async function setItemArchived(fd: FormData) {
  const s = await getActiveSession('manager'); if (!s) return; const id = String(fd.get('id'));
  await s.supabase.from('inventory_items').update({ archived_at: fd.get('archive') === '1' ? new Date().toISOString() : null }).eq('id', id); revalidatePath('/inventory'); revalidatePath(`/inventory/${id}`);
}
export async function addSupplier(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const s = await getActiveSession('manager'); if (!s) return denied();
  const v = z.object({ name: req(120), contact: opt(120), phone: opt(30) }).safeParse(formObject(fd)); if (!v.success) return fail('Supplier name is required.', fieldErrors(v.error));
  const { error } = await s.supabase.from('suppliers').insert(v.data); if (error) return dbError(error);
  revalidatePath('/inventory', 'layout'); return success('Supplier added.');
}
