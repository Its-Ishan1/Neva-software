import { cache } from 'react';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

export type Role = 'admin' | 'manager' | 'staff';
export type Profile = { id: string; full_name: string; email: string; role: Role; is_active: boolean };
export const ROLE_LABEL: Record<Role, string> = { admin: 'Owner', manager: 'Manager', staff: 'Staff' };
const RANK: Record<Role, number> = { staff: 0, manager: 1, admin: 2 };

/** Loaded ONCE per request (React cache) so the layout, the page and any actions share one auth + profile lookup. */
const loadSession = cache(async () => {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase.from('profiles').select('id, full_name, email, role, is_active').eq('id', user.id).maybeSingle();
  const profile = data as Profile | null;
  if (!profile || !profile.is_active) return null;
  return { supabase, user, profile };
});

/** Returns the verified, ACTIVE session or null. Roles here are only a UX/early-exit check: RLS is the real enforcement. */
export async function getActiveSession(min: Role = 'staff') {
  const s = await loadSession();
  if (!s || RANK[s.profile.role] < RANK[min]) return null;
  return s;
}

/** For pages: redirects instead of returning null. */
export async function requireSession(min: Role = 'staff') {
  const s = await getActiveSession(min);
  if (s) return s;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (user) {
    const { data } = await supabase.from('profiles').select('is_active, role').eq('id', user.id).maybeSingle();
    if (data?.is_active) redirect('/?denied=1');
    await supabase.auth.signOut();
    redirect('/login?error=inactive');
  }
  redirect('/login');
}
export const isManager = (r: Role) => r === 'manager' || r === 'admin';
