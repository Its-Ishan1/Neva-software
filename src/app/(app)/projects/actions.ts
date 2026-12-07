'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getActiveSession } from '@/lib/auth';
import { projectSchema, milestoneSchema, planItemSchema, fieldErrors, formObject, uuid, oneOf } from '@/lib/schemas';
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
