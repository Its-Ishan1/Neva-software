import Link from 'next/link';
import { ActionForm, Field, Submit } from '@/components/ActionForm';
import { signIn } from './actions';
export const metadata = { title: 'Sign in' };
export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main className="grid min-h-screen place-items-center px-4">
      <div className="w-full max-w-sm">
        <h1 className="text-2xl font-semibold tracking-tight">Neva</h1>
        <p className="mb-6 mt-1 text-sm text-mute">Staff and owner sign-in. Accounts are created by the owner.</p>
        {error === 'inactive' && <p role="alert" className="mb-4 rounded-md bg-mari-soft px-3 py-2 text-sm text-mari-ink">Your account is deactivated. Contact the owner.</p>}
        {error === 'link' && <p role="alert" className="mb-4 rounded-md bg-bad-soft px-3 py-2 text-sm text-bad">That link is invalid or expired.</p>}
        <div className="card p-5">
          <ActionForm action={signIn} className="space-y-4">
            <Field name="email" label="Email" type="email" required />
            <Field name="password" label="Password" type="password" required />
            <Submit>Sign in</Submit>
          </ActionForm>
        </div>
        <p className="mt-4 text-sm"><Link href="/forgot-password" className="text-brand underline">Forgot password?</Link></p>
      </div>
    </main>
  );
}
