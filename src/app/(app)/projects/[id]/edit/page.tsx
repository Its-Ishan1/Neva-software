import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireSession } from '@/lib/auth';
import { PageHeader, Card } from '@/components/ui';
import { customerOptions } from '@/lib/data';
import { uuid } from '@/lib/schemas';
import { ProjectForm } from '../../ProjectForm';
export const metadata = { title: 'Edit project' };
export default async function EditProject({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; if (!uuid.safeParse(id).success) notFound();
  const { supabase } = await requireSession('manager');
  const { data: p } = await supabase.from('projects').select('*').eq('id', id).maybeSingle(); if (!p) notFound();
  return (<><PageHeader title={`Edit ${p.name}`} actions={<Link href={`/projects/${id}`} className="btn-ghost">Cancel</Link>} /><Card><ProjectForm p={p} customers={await customerOptions(supabase)} /></Card></>);
}
