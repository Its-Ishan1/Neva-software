import { requireSession } from '@/lib/auth';
import { PageHeader, Card } from '@/components/ui';
import { customerOptions } from '@/lib/data';
import { ProjectForm } from '../ProjectForm';
export const metadata = { title: 'New project' };
export default async function NewProject({ searchParams }: { searchParams: Promise<{ customer?: string }> }) {
  const { supabase } = await requireSession('manager'); const { customer } = await searchParams;
  return (<><PageHeader title="New project" /><Card><ProjectForm customers={await customerOptions(supabase)} defaultCustomer={customer} /></Card></>);
}
