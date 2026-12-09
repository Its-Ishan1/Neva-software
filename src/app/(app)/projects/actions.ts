'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getActiveSession } from '@/lib/auth';
import { projectSchema, milestoneSchema, planItemSchema, projectPaymentSchema, req, fieldErrors, formObject, uuid, oneOf } from '@/lib/schemas';
import { MILESTONE_STATUSES } from '@/lib/constants';
import { dbError, denied, fail, success, type ActionResult } from '@/lib/result';

export async function saveProject(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const s = await getActiveSession('manager'); if (!s) return denied();
  const parsed = projectSchema.safeParse(formObject(fd));
  if (!parsed.success) return fail('Please fix the highlighted fields.', fieldErrors(parsed.error));
  const { contracted, ...rest } = parsed.data; const row = { ...rest, contracted_minor: contracted };
  const id = String(fd.get('id') ?? '');
  const { data, error } = await (id ? s.supabase.from('projects').update(row).eq('id', id).select('id').maybeSingle() : s.supabase.from('projects').insert(row).select('id').single());
  if (error) return dbError(error);
  if (!data) return fail('Project not found or not editable.');
  if (!id) await s.supabase.from('project_members').insert({ project_id: data.id, profile_id: s.profile.id });
  revalidatePath('/projects');
  redirect(`/projects/${data.id}`);
}
export async function setProjectArchived(fd: FormData) {
  const s = await getActiveSession('manager'); if (!s) return;
  const id = String(fd.get('id'));
  await s.supabase.from('projects').update({ archived_at: fd.get('archive') === '1' ? new Date().toISOString() : null }).eq('id', id);
  revalidatePath('/projects'); revalidatePath(`/projects/${id}`);
}
export async function addMember(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const s = await getActiveSession('manager'); if (!s) return denied();
  const v = z.object({ project_id: uuid, profile_id: uuid }).safeParse(formObject(fd)); if (!v.success) return fail('Choose a team member.');
  const { error } = await s.supabase.from('project_members').insert(v.data);
  if (error) return dbError(error);
  revalidatePath(`/projects/${v.data.project_id}`); return success('Team member added.');
}
export async function removeMember(fd: FormData) {
  const s = await getActiveSession('manager'); if (!s) return;
  const v = z.object({ project_id: uuid, profile_id: uuid }).safeParse(formObject(fd)); if (!v.success) return;
  await s.supabase.from('project_members').delete().eq('project_id', v.data.project_id).eq('profile_id', v.data.profile_id);
  revalidatePath(`/projects/${v.data.project_id}`);
}
export async function addMilestone(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const s = await getActiveSession('manager'); if (!s) return denied();
  const v = milestoneSchema.safeParse(formObject(fd)); if (!v.success) return fail('Please fix the highlighted fields.', fieldErrors(v.error));
  const { error } = await s.supabase.from('milestones').insert(v.data);
  if (error) return dbError(error);
  revalidatePath(`/projects/${v.data.project_id}`); return success('Milestone added.');
}
export async function setMilestoneStatus(fd: FormData) {
  const s = await getActiveSession('manager'); if (!s) return;
  const id = uuid.safeParse(fd.get('id')); const st = oneOf(MILESTONE_STATUSES).safeParse(fd.get('status')); if (!id.success || !st.success) return;
  await s.supabase.from('milestones').update({ status: st.data }).eq('id', id.data); revalidatePath('/projects', 'layout');
}
export async function addPlanItem(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const s = await getActiveSession('manager'); if (!s) return denied();
  const v = planItemSchema.safeParse(formObject(fd)); if (!v.success) return fail('Please fix the highlighted fields.', fieldErrors(v.error));
  const { amount, ...rest } = v.data;
  const { error } = await s.supabase.from('payment_plan_items').insert({ ...rest, amount_minor: amount });
  if (error) return dbError(error);
  revalidatePath(`/projects/${v.data.project_id}`); return success('Payment schedule updated.');
}

/** Record money received from the client against the project. No invoice needed; can be done any number of times. */
export async function recordProjectPayment(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const s = await getActiveSession('manager'); if (!s) return denied();
  const v = projectPaymentSchema.safeParse(formObject(fd)); if (!v.success) return fail('Please fix the highlighted fields.', fieldErrors(v.error));
  const { data: pr } = await s.supabase.from('projects').select('currency').eq('id', v.data.project_id).maybeSingle(); if (!pr) return fail('Project not found.');
  const { error } = await s.supabase.from('payments').insert({
    project_id: v.data.project_id, invoice_id: null, amount_minor: v.data.amount, currency: pr.currency, method: v.data.method, reference: v.data.reference,
    paid_at: `${v.data.paid_on}T12:00:00+05:45`, received_by: v.data.received_by, notes: v.data.notes });
  if (error) return dbError(error); // the database rejects amounts above the remaining balance
  revalidatePath(`/projects/${v.data.project_id}`); revalidatePath('/projects'); revalidatePath('/customers', 'layout'); revalidatePath('/');
  return success('Payment recorded.');
}
export async function voidProjectPayment(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const s = await getActiveSession('manager'); if (!s) return denied();
  const v = z.object({ id: uuid, project_id: uuid, reason: req(200) }).safeParse(formObject(fd)); if (!v.success) return fail('A reason is required.', fieldErrors(v.error));
  const { error } = await s.supabase.from('payments').update({ voided_at: new Date().toISOString(), void_reason: v.data.reason }).eq('id', v.data.id);
  if (error) return dbError(error);
  revalidatePath(`/projects/${v.data.project_id}`); revalidatePath('/projects'); revalidatePath('/customers', 'layout'); revalidatePath('/');
  return success('Payment voided.');
}
