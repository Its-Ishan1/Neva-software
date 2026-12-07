import { ActionForm, Field, Submit } from '@/components/ActionForm';
import { setPassword } from '../login/actions';
import { createClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';
export const metadata = { title: 'Set password' };
export default async function SetPassword() {
  const supabase = await createClient(); const { data: { user } } = await supabase.auth.getUser(); if (!user) redirect('/login');
  return (
    <main className="grid min-h-screen place-items-center px-4"><div className="w-full max-w-sm">
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">Choose a password</h1><p className="mb-6 text-sm text-mute">At least 10 characters.</p>
      <div className="card p-5"><ActionForm action={setPassword} className="space-y-4">
        <Field name="password" label="New password" type="password" required /><Field name="confirm" label="Confirm password" type="password" required /><Submit>Save and continue</Submit>
      </ActionForm></div>
    </div></main>
  );
}
