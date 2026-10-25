import { updateSession } from '@/lib/supabase/proxy';
import { type NextRequest } from 'next/server';

/**
 * Next.js 16 proxy — runs on every matched request.
 * Refreshes Supabase auth session across requests and responses.
 */
export async function proxy(request: NextRequest) {
  return await updateSession(request);
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization)
     * - favicon.ico, sitemap.xml, robots.txt
     * - public assets
     */
    '/((?!_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
