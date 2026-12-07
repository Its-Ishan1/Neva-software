'use server';
import { revalidatePath } from 'next/cache';
import { randomUUID } from 'crypto';
import { getActiveSession } from '@/lib/auth';
import { ALLOWED_MIME, MAX_FILE } from '@/lib/constants';
import { dbError, denied, fail, success, type ActionResult } from '@/lib/result';
import { createAdminClient } from '@/lib/supabase/admin';
import { uuid } from '@/lib/schemas';

function sniffOk(mime: string, b: Uint8Array): boolean {
  const h = (...x: number[]) => x.every((v, i) => b[i] === v);
  switch (mime) {
    case 'application/pdf': return h(0x25, 0x50, 0x44, 0x46);
    case 'image/png': return h(0x89, 0x50, 0x4e, 0x47);
    case 'image/jpeg': return h(0xff, 0xd8, 0xff);
    case 'image/webp': return h(0x52, 0x49, 0x46, 0x46);
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
    case 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': return h(0x50, 0x4b);
    case 'application/msword': case 'application/vnd.ms-excel': return h(0xd0, 0xcf, 0x11, 0xe0);
    default: return !b.slice(0, 512).includes(0); // text/csv: reject binary
  }
}

export async function uploadFile(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const s = await getActiveSession(); if (!s) return denied();
  const scope = fd.get('scope') === 'customer' ? 'customer' : 'project';
  const id = uuid.safeParse(fd.get('id')); const file = fd.get('file');
  if (!id.success || !(file instanceof File) || file.size === 0) return fail('Choose a file to upload.');
  if (file.size > MAX_FILE) return fail('File is larger than 10 MB.');
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!ALLOWED_MIME[file.type]?.includes(ext)) return fail('This file type is not allowed.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!sniffOk(file.type, bytes)) return fail('File contents do not match its type.');
  const safe = file.name.replace(/[^A-Za-z0-9._-]+/g, '_').slice(-80);
  const path = `${scope === 'project' ? 'projects' : 'customers'}/${id.data}/${randomUUID()}-${safe}`;
  const up = await s.supabase.storage.from('documents').upload(path, bytes, { contentType: file.type, upsert: false });
  if (up.error) return fail('Upload was refused. You may not have access to this record.');
  const { error } = await s.supabase.from('attachments').insert({ [scope === 'project' ? 'project_id' : 'customer_id']: id.data, storage_path: path, file_name: file.name.slice(0, 200), mime_type: file.type, size_bytes: file.size });
  if (error) { await createAdminClient().storage.from('documents').remove([path]); return dbError(error); } // rollback orphan
  revalidatePath(`/${scope}s/${id.data}`);
  return success('File uploaded.');
}
export async function archiveFile(fd: FormData) {
  const s = await getActiveSession('manager'); if (!s) return;
  await s.supabase.from('attachments').update({ archived_at: new Date().toISOString() }).eq('id', String(fd.get('id')));
  revalidatePath('/', 'layout');
}
