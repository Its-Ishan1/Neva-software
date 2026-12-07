'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { getActiveSession } from '@/lib/auth';
import { customerSchema, fieldErrors, formObject } from '@/lib/schemas';
import { dbError, denied, fail, type ActionResult } from '@/lib/result';

export async function saveCustomer(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const s = await getActiveSession('manager'); if (!s) return denied();
  const parsed = customerSchema.safeParse(formObject(fd));
  if (!parsed.success) return fail('Please fix the highlighted fields.', fieldErrors(parsed.error));
  const id = String(fd.get('id') ?? '');
  const q = id ? s.supabase.from('customers').update(parsed.data).eq('id', id).select('id').maybeSingle()
              : s.supabase.from('customers').insert(parsed.data).select('id').single();
  const { data, error } = await q;
  if (error) return dbError(error);
  if (!data) return fail('Customer not found or not editable.');
  revalidatePath('/customers');
  redirect(`/customers/${data.id}`);
}
export async function setCustomerArchived(fd: FormData) {
  const s = await getActiveSession('manager'); if (!s) return;
  const id = String(fd.get('id')); const archive = fd.get('archive') === '1';
  await s.supabase.from('customers').update({ archived_at: archive ? new Date().toISOString() : null }).eq('id', id);
  revalidatePath('/customers'); revalidatePath(`/customers/${id}`);
}
