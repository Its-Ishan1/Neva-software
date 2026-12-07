import { ActionForm, Submit } from '@/components/ActionForm';
import { Empty, Card } from '@/components/ui';
import { fmtDateTime } from '@/lib/dates';
import { uploadFile, archiveFile } from '@/app/(app)/files/actions';
import type { SupabaseClient } from '@supabase/supabase-js';

export async function Files({ sb, scope, id, canArchive }: { sb: SupabaseClient; scope: 'project' | 'customer'; id: string; canArchive: boolean }) {
  const { data } = await sb.from('attachments').select('id,file_name,size_bytes,created_at,uploader:profiles!attachments_uploaded_by_fkey(full_name)')
    .eq(scope === 'project' ? 'project_id' : 'customer_id', id).is('archived_at', null).order('created_at', { ascending: false });
  return (
    <Card title="Files & documents">
      {!data?.length ? <Empty title="No files yet" hint="PDF, images, Word, Excel, CSV or text — up to 10 MB each." /> : (
        <ul className="divide-y divide-line">
          {data.map((f: any) => (
            <li key={f.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span className="min-w-0"><a className="truncate font-medium text-brand hover:underline" href={`/files/${f.id}`}>{f.file_name}</a>
                <span className="block text-xs text-mute">{(f.size_bytes / 1024).toFixed(0)} KB · {f.uploader?.full_name} · {fmtDateTime(f.created_at)}</span></span>
              {canArchive && <form action={archiveFile}><input type="hidden" name="id" value={f.id} /><button className="btn-ghost text-xs">Archive</button></form>}
            </li>))}
        </ul>)}
      <ActionForm action={uploadFile} className="mt-4 flex flex-wrap items-end gap-2" resetOnSuccess>
        <input type="hidden" name="scope" value={scope} /><input type="hidden" name="id" value={id} />
        <label className="text-sm"><span className="mb-1 block font-medium">Add a file</span><input type="file" name="file" required className="input !py-1.5" /></label>
        <Submit variant="ghost">Upload</Submit>
      </ActionForm>
    </Card>
  );
}
