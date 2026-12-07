import { NextResponse, type NextRequest } from 'next/server';
import { getActiveSession } from '@/lib/auth';
import { uuid } from '@/lib/schemas';

// Authorises via RLS (attachments row + storage policy), then redirects to a 60-second signed URL. Files are never public.
export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const s = await getActiveSession(); if (!s) return new NextResponse('Unauthorized', { status: 401 });
  const { id } = await ctx.params; if (!uuid.safeParse(id).success) return new NextResponse('Not found', { status: 404 });
  const { data: a } = await s.supabase.from('attachments').select('storage_path,file_name,archived_at').eq('id', id).maybeSingle();
  if (!a || a.archived_at) return new NextResponse('Not found', { status: 404 });
  const { data, error } = await s.supabase.storage.from('documents').createSignedUrl(a.storage_path, 60, { download: a.file_name });
  if (error || !data) return new NextResponse('Not found', { status: 404 });
  return NextResponse.redirect(data.signedUrl, { status: 302, headers: { 'Cache-Control': 'private, no-store' } });
}
