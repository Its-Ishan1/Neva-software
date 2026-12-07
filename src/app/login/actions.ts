'use server';
import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { fail, success, type ActionResult } from '@/lib/result';
import { limited } from '@/lib/ratelimit';

const creds = z.object({ email: z.email('Enter a valid email').max(200), password: z.string().min(1, 'Required').max(200) });
async function ip() { const h = await headers(); return (h.get('x-forwarded-for') ?? 'local').split(',')[0].trim(); }

export async function signIn(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const parsed = creds.safeParse({ email: fd.get('email'), password: fd.get('password') });
  if (!parsed.success) return fail('Enter your email and password.');
  if (limited(`login:${await ip()}:${parsed.data.email.toLowerCase()}`)) return fail('Too many attempts. Wait a minute and try again.');
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return fail('Incorrect email or password.'); // same message for unknown user / bad password / banned
  const { data: { user } } = await supabase.auth.getUser();
  const { data: p } = await supabase.from('profiles').select('is_active').eq('id', user!.id).maybeSingle();
  if (!p?.is_active) { await supabase.auth.signOut(); return fail('This account is not active. Contact the owner.'); }
  redirect('/');
}
export async function requestReset(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const email = z.email().safeParse(fd.get('email'));
  if (!email.success) return fail('Enter a valid email.');
  if (limited(`reset:${await ip()}`, 4, 300_000)) return fail('Too many requests. Try again in a few minutes.');
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(email.data, { redirectTo: `${process.env.NEXT_PUBLIC_SITE_URL}/auth/confirm?next=/set-password` });
  return success('If that email belongs to a staff account, a reset link has been sent.'); // never reveal whether it exists
}
export async function signOut() { const s = await createClient(); await s.auth.signOut(); redirect('/login'); }
export async function setPassword(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const p = z.object({ password: z.string().min(10, 'Use at least 10 characters').max(128), confirm: z.string() }).refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'Passwords do not match' }).safeParse({ password: fd.get('password'), confirm: fd.get('confirm') });
  if (!p.success) return fail(p.error.issues[0].message);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return fail('Your link has expired. Request a new one.');
  const { error } = await supabase.auth.updateUser({ password: p.data.password });
  if (error) return fail('Could not set password. Try a stronger one.');
  redirect('/');
}
