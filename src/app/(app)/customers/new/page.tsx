import { requireSession } from '@/lib/auth';
import { PageHeader, Card } from '@/components/ui';
import { staffOptions } from '@/lib/data';
import { CustomerForm } from '../CustomerForm';
export const metadata = { title: 'New customer' };
export default async function NewCustomer() {
  const { supabase } = await requireSession('manager');
  return (<><PageHeader title="New customer" /><Card><CustomerForm staff={await staffOptions(supabase)} /></Card></>);
}
