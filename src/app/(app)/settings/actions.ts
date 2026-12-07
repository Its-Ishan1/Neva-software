'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getActiveSession } from '@/lib/auth';
import { oneOf, req, uuid, fieldErrors, formObject, currency } from '@/lib/schemas';
import { ROLES } from '@/lib/constants';
import { pctToBps } from '@/lib/money';
import { createAdminClient } from '@/lib/supabase/admin';
import { dbError, denied, fail, success, type ActionResult } from '@/lib/result';

// All actions here require the OWNER (admin) role, re-checked server-side against the database on every call.
export async function inviteStaff(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const s = await getActiveSession('admin'); if (!s) return denied();
  const v = z.object({ email: z.email('Enter a valid email').max(200), full_name: req(120), role: oneOf(ROLES) }).safeParse(formObject(fd));
  if (!v.success) return fail('Please fix the highlighted fields.', fieldErrors(v.error));
  let admin; try { admin = createAdminClient(); } catch { return fail('Server is missing SUPABASE_SERVICE_ROLE_KEY.'); }
  const { data, error } = await admin.auth.admin.inviteUserByEmail(v.data.email.toLowerCase(), { data: { full_name: v.data.full_name }, redirectTo: `${process.env.NEXT_PUBLIC_SITE_URL}/auth/confirm?next=/set-password` });
  if (error || !data.user) return fail('Could not send the invitation. The email may already be registered.');
  const { error: e2 } = await s.supabase.from('profiles').update({ role: v.data.role, is_active: true, full_name: v.data.full_name }).eq('id', data.user.id); // done as the owner => audited with actor
  if (e2) return dbError(e2);
  revalidatePath('/settings'); return success(`Invitation sent to ${v.data.email}.`);
}
export async function changeRole(fd: FormData) {
  const s = await getActiveSession('admin'); if (!s) return;
  const v = z.object({ id: uuid, role: oneOf(ROLES) }).safeParse(formObject(fd)); if (!v.success || v.data.id === s.profile.id) return;
  await s.supabase.from('profiles').update({ role: v.data.role }).eq('id', v.data.id); revalidatePath('/settings');
}
export async function setActive(fd: FormData) {
  const s = await getActiveSession('admin'); if (!s) return;
  const v = z.object({ id: uuid, active: z.enum(['0', '1']) }).safeParse(formObject(fd)); if (!v.success || v.data.id === s.profile.id) return;
  const active = v.data.active === '1';
  const { error } = await s.supabase.from('profiles').update({ is_active: active }).eq('id', v.data.id); if (error) return;
  try { await createAdminClient().auth.admin.updateUserById(v.data.id, { ban_duration: active ? 'none' : '876000h' }); } catch { /* DB-level is_active already blocks all data access */ }
  revalidatePath('/settings');
}
export async function saveBusinessSettings(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const s = await getActiveSession('admin'); if (!s) return denied();
  const v = z.object({ default_currency: currency, tax_rate: z.string().regex(/^\d{1,2}(\.\d{1,2})?$/, 'e.g. 13 or 13.5'), tax_label: req(40) }).safeParse(formObject(fd));
  if (!v.success) return fail('Please fix the highlighted fields.', fieldErrors(v.error));
  const rows = [{ key: 'default_currency', value: v.data.default_currency }, { key: 'default_tax_rate_bps', value: pctToBps(v.data.tax_rate) }, { key: 'tax_label', value: v.data.tax_label }];
  const { error } = await s.supabase.from('app_settings').upsert(rows.map((r) => ({ ...r, updated_at: new Date().toISOString() })), { onConflict: 'key' });
  if (error) return dbError(error); revalidatePath('/settings'); return success('Settings saved.');
}
