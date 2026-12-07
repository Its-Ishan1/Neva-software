import { NextResponse, type NextRequest } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';

// Invite / recovery links land here: verify the one-time token hash, create the session, continue to /set-password.
export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const token_hash = searchParams.get('token_hash'); const type = searchParams.get('type') as EmailOtpType | null;
  const next = searchParams.get('next') ?? '/set-password';
  const safeNext = next.startsWith('/') && !next.startsWith('//') ? next : '/set-password'; // no open redirect
  const url = req.nextUrl.clone(); url.search = '';
  if (token_hash && type) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash });
    if (!error) { url.pathname = safeNext; return NextResponse.redirect(url); }
  }
  url.pathname = '/login'; url.searchParams.set('error', 'link');
  return NextResponse.redirect(url);
}
