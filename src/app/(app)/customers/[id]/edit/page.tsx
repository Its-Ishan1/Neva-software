import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireSession } from '@/lib/auth';
import { PageHeader, Card } from '@/components/ui';
import { staffOptions } from '@/lib/data';
import { uuid } from '@/lib/schemas';
import { CustomerForm } from '../../CustomerForm';
export const metadata = { title: 'Edit customer' };
export default async function EditCustomer({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; if (!uuid.safeParse(id).success) notFound();
  const { supabase } = await requireSession('manager');
  const { data: c } = await supabase.from('customers').select('*').eq('id', id).maybeSingle(); if (!c) notFound();
  return (<><PageHeader title={`Edit ${c.name}`} actions={<Link href={`/customers/${id}`} className="btn-ghost">Cancel</Link>} /><Card><CustomerForm c={c} staff={await staffOptions(supabase)} /></Card></>);
}
