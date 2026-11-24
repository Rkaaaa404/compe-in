import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { safeReturnPath } from '@/lib/utils/navigation';
/**
 * Check if Supabase is properly configured (not placeholder values).
 */
function isSupabaseConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return !!(
    url &&
    key &&
    !url.includes('placeholder') &&
    !key.includes('placeholder')
  );
}

function copyCookies(source: NextResponse, target: NextResponse): NextResponse {
  source.cookies.getAll().forEach((cookie) => {
    target.cookies.set(cookie);
  });
  return target;
}

/**
 * Proxy helper: refreshes the Supabase auth session on every request.
 * This ensures server-side components always have a valid session token.
 * Propagates session cookies on both request and response.
 */
export async function updateSession(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const search = request.nextUrl.search;
  const isApi = pathname === '/api' || pathname.startsWith('/api/');
  const isAuthExempt =
    pathname === '/login' || pathname === '/auth/callback' || pathname === '/invite';

  // Missing Supabase configuration
  if (!isSupabaseConfigured()) {
    if (isAuthExempt || isApi) {
      return NextResponse.next({ request });
    }
    const safeNext = safeReturnPath(pathname + search);
    const redirectUrl = new URL(
      `/login?error=auth_unavailable&next=${encodeURIComponent(safeNext)}`,
      request.url
    );
    return NextResponse.redirect(redirectUrl);
  }

  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  let userId: string | null = null;
  let isBackendOutage = false;

  // getClaims() refreshes an expired session like getUser(), but verifies the JWT
  // locally against the project's signing keys instead of calling the Auth server
  // on every navigation, prefetch, and API request. This is an optimistic gate:
  // requireUser() still does the authoritative getUser() + ban check.
  try {
    const { data, error } = await supabase.auth.getClaims();
    if (error) {
      if (error.status && error.status >= 500) {
        isBackendOutage = true;
      }
    } else {
      userId = data?.claims?.sub ?? null;
    }
  } catch {
    isBackendOutage = true;
  }

  // Auth backend 5xx / network outage: return 503 on protected pages without serving content
  if (isBackendOutage) {
    if (isApi || pathname === '/auth/callback') {
      return supabaseResponse;
    }
    const response503 = new NextResponse('Layanan autentikasi tidak dapat dihubungi saat ini', {
      status: 503,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
    return copyCookies(supabaseResponse, response503);
  }

  // APIs proceed to their own handlers/guards, never HTML redirects
  if (isApi) {
    return supabaseResponse;
  }

  // Authenticated user
  if (userId) {
    if (pathname === '/login') {
      const rawNext =
        request.nextUrl.searchParams.get('next') ||
        request.nextUrl.searchParams.get('redirectTo');
      const safeNext = safeReturnPath(rawNext);
      const redirectResponse = NextResponse.redirect(new URL(safeNext, request.url));
      return copyCookies(supabaseResponse, redirectResponse);
    }
    return supabaseResponse;
  }

  // Anonymous user
  if (isAuthExempt) {
    return supabaseResponse;
  }

  const safeNext = safeReturnPath(pathname + search);
  const redirectResponse = NextResponse.redirect(
    new URL(`/login?next=${encodeURIComponent(safeNext)}`, request.url)
  );
  return copyCookies(supabaseResponse, redirectResponse);
}
