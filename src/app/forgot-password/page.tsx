import Link from 'next/link';
import { ActionForm, Field, Submit } from '@/components/ActionForm';
import { requestReset } from '../login/actions';
export const metadata = { title: 'Reset password' };
export default function Forgot() {
  return (
    <main className="grid min-h-screen place-items-center px-4"><div className="w-full max-w-sm">
      <h1 className="mb-6 text-2xl font-semibold tracking-tight">Reset password</h1>
      <div className="card p-5"><ActionForm action={requestReset} className="space-y-4"><Field name="email" label="Work email" type="email" required /><Submit>Send reset link</Submit></ActionForm></div>
      <p className="mt-4 text-sm"><Link href="/login" className="text-brand underline">Back to sign in</Link></p>
    </div></main>
  );
}
