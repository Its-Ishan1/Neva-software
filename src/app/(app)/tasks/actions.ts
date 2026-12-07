'use server';
import { revalidatePath } from 'next/cache';
import { getActiveSession } from '@/lib/auth';
import { taskSchema, fieldErrors, formObject, oneOf, uuid } from '@/lib/schemas';
import { TASK_STATUSES } from '@/lib/constants';
import { dbError, denied, fail, success, type ActionResult } from '@/lib/result';

export async function createTask(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const s = await getActiveSession(); if (!s) return denied();
  const parsed = taskSchema.safeParse(formObject(fd));
  if (!parsed.success) return fail('Please fix the highlighted fields.', fieldErrors(parsed.error));
  const { data: proj } = await s.supabase.from('projects').select('customer_id').eq('id', parsed.data.project_id).maybeSingle();
  if (!proj) return fail('Project not found or not accessible.');
  const { error } = await s.supabase.from('tasks').insert({ ...parsed.data, customer_id: proj.customer_id });
  if (error) return dbError(error);
  revalidatePath('/tasks'); revalidatePath(`/projects/${parsed.data.project_id}`); revalidatePath('/');
  return success('Task added.');
}
export async function setTaskStatus(fd: FormData) {
  const s = await getActiveSession(); if (!s) return;
  const id = uuid.safeParse(fd.get('id')); const st = oneOf(TASK_STATUSES).safeParse(fd.get('status'));
  if (!id.success || !st.success) return;
  await s.supabase.from('tasks').update({ status: st.data, completed_at: st.data === 'done' ? new Date().toISOString() : null }).eq('id', id.data);
  revalidatePath('/', 'layout');
}
