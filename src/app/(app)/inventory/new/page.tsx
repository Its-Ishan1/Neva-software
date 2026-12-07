import { requireSession } from '@/lib/auth';
import { PageHeader, Card } from '@/components/ui';
import { staffOptions } from '@/lib/data';
import { ItemForm } from '../ItemForm';
export const metadata = { title: 'New stock item' };
export default async function NewItem() {
  const { supabase } = await requireSession('manager');
  const [staff, sup] = await Promise.all([staffOptions(supabase), supabase.from('suppliers').select('id,name').is('archived_at', null).order('name')]);
  return (<><PageHeader title="New stock item or asset" /><Card><ItemForm staff={staff} suppliers={(sup.data ?? []).map((s: any) => ({ value: s.id, label: s.name }))} /></Card></>);
}
