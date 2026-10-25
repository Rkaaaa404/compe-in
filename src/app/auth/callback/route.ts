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
    return NextResponse.redirect(
      `${origin}/login?error=auth_callback_failed&next=${encodeURIComponent(next)}`
    );
  }

  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error) {
      return NextResponse.redirect(`${origin}${next}`);
    }
  } catch {
    // Catch configuration or exchange network failures without leaking secrets
  }

  return NextResponse.redirect(
    `${origin}/login?error=auth_callback_failed&next=${encodeURIComponent(next)}`
  );
}
