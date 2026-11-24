import { cache } from 'react';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { ServiceError } from '@/lib/services/errors';
import { safeReturnPath } from '@/lib/utils/navigation';
import type { User, SupabaseClient } from '@supabase/supabase-js';

export interface VerifiedUserSession {
  user: User;
  supabase: SupabaseClient;
  /** public.users.role, read in the same query as the ban check. */
  role: string | null;
}

/**
 * Reusable server-side auth gate.
 * Verifies session using createClient() and auth.getUser().
 * Throws ServiceError(401) on missing/invalid session.
 * Throws ServiceError(503) if auth backend is offline/unreachable.
 * Memoized per server request with React cache(), so pages and the services
 * they call share one Auth round-trip and one profile query.
 */
export const requireUser = cache(async (): Promise<VerifiedUserSession> => {
  let supabase: SupabaseClient;
  try {
    supabase = await createClient();
  } catch {
    throw new ServiceError(503, 'Layanan autentikasi tidak tersedia saat ini');
  }

  try {
    const { data, error } = await supabase.auth.getUser();

    if (error) {
      if (error.status && error.status >= 500) {
        throw new ServiceError(503, 'Layanan autentikasi tidak dapat dihubungi');
      }
      throw new ServiceError(
        401,
        'Autentikasi diperlukan. Silakan masuk terlebih dahulu.'
      );
    }

    if (!data?.user) {
      throw new ServiceError(
        401,
        'Autentikasi diperlukan. Silakan masuk terlebih dahulu.'
      );
    }

    // Enforce admin ban immediately on every server request
    let role: string | null = null;
    if (typeof supabase.from === 'function') {
      const { data: profile } = await supabase
        .from('users')
        .select('banned_at, role')
        .eq('id', data.user.id)
        .maybeSingle();

      if (profile?.banned_at) {
        if (typeof supabase.auth.signOut === 'function') {
          await supabase.auth.signOut().catch(() => {});
        }
        throw new ServiceError(
          403,
          'Akun Anda telah diblokir oleh administrator.'
        );
      }
      role = profile?.role ?? null;
    }

    return { user: data.user, supabase, role };
  } catch (err: unknown) {
    if (err instanceof ServiceError) throw err;
    throw new ServiceError(503, 'Layanan autentikasi tidak dapat dihubungi');
  }
});

/**
 * Server-page specific auth gate.
 * Calls requireUser(), redirects 401 to /login?next=..., redirects banned 403 to /login?error=account_banned,
 * and rethrows other failures.
 */
export async function requirePageUser(returnPath: string): Promise<VerifiedUserSession> {
  try {
    return await requireUser();
  } catch (err: unknown) {
    if (err instanceof ServiceError && err.status === 401) {
      redirect(`/login?next=${encodeURIComponent(safeReturnPath(returnPath))}`);
    }
    if (err instanceof ServiceError && err.status === 403 && err.message.includes('diblokir')) {
      redirect('/login?error=account_banned');
    }
    throw err;
  }
}

/**
 * Resolves catalog authorization for the current session.
 * Checks authoritative is_catalog_restricted RPC.
 * Throws ServiceError(503) if RPC fails or returns non-boolean.
 */
export async function getCatalogAccess(
  supabase: SupabaseClient
): Promise<{ canCreateCompetition: boolean }> {
  try {
    const { data, error } = await supabase.rpc('is_catalog_restricted');
    if (error || typeof data !== 'boolean') {
      throw new ServiceError(503, 'Layanan otorisasi tidak tersedia saat ini');
    }
    return { canCreateCompetition: !data };
  } catch (err: unknown) {
    if (err instanceof ServiceError) throw err;
    throw new ServiceError(503, 'Layanan otorisasi tidak tersedia saat ini');
  }
}
