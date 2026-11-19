import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { safeReturnPath } from '@/lib/utils/navigation';

/**
 * OAuth callback handler.
 * Supabase redirects here after Google OAuth login.
 * Exchanges the auth code for a session, then redirects to dashboard.
 */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const providerError = searchParams.get('error') || searchParams.get('error_description');
  const next = safeReturnPath(searchParams.get('next'));

  if (!code || providerError) {
    const desc = providerError || '';
    const errParam = /ban/i.test(desc)
      ? 'account_banned'
      : /invite_only|undangan|saving new user/i.test(desc)
      ? 'invite_required'
      : 'auth_callback_failed';
    return NextResponse.redirect(
      `${origin}/login?error=${errParam}&next=${encodeURIComponent(next)}`
    );
  }

  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error) {
      if (data?.user) {
        const { data: profile } = await supabase
          .from('users')
          .select('banned_at')
          .eq('id', data.user.id)
          .maybeSingle();

        if (profile?.banned_at) {
          await supabase.auth.signOut().catch(() => {});
          return NextResponse.redirect(`${origin}/login?error=account_banned`);
        }
      }
      return NextResponse.redirect(`${origin}${next}`);
    }
  } catch {
    // Catch configuration or exchange network failures without leaking secrets
  }

  return NextResponse.redirect(
    `${origin}/login?error=auth_callback_failed&next=${encodeURIComponent(next)}`
  );
}
