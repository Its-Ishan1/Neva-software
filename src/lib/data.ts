import type { SupabaseClient } from '@supabase/supabase-js';
import type { Opt } from '@/lib/constants';
export async function staffOptions(sb: SupabaseClient): Promise<Opt[]> {
  const { data } = await sb.from('profiles').select('id, full_name').eq('is_active', true).order('full_name');
  return (data ?? []).map((p) => ({ value: p.id, label: p.full_name }));
}
export async function customerOptions(sb: SupabaseClient): Promise<Opt[]> {
  const { data } = await sb.from('customers').select('id, name').is('archived_at', null).order('name').limit(500);
  return (data ?? []).map((c) => ({ value: c.id, label: c.name }));
}
export async function projectOptions(sb: SupabaseClient): Promise<Opt[]> {
  const { data } = await sb.from('projects').select('id, name, customers(name)').is('archived_at', null).order('name').limit(500);
  return (data ?? []).map((p: any) => ({ value: p.id, label: `${p.name} — ${p.customers?.name ?? ''}` }));
}
export const page = (v?: string) => Math.max(1, Math.min(1000, parseInt(v ?? '1', 10) || 1));
/** escape % and _ and commas so user text cannot alter a PostgREST ilike/or filter */
export const safeLike = (q: string) => q.replace(/[%_,()*\\]/g, ' ').trim().slice(0, 80);
