import { createHash, timingSafeEqual } from 'node:crypto';

/** Constant-time check of a server-to-server shared secret (min. 16 chars). */
export function isAuthorizedInternal(header: string | null, secret: string | undefined): boolean {
  if (!secret || secret.length < 16 || !header) return false;
  const a = createHash('sha256').update(header).digest();
  const b = createHash('sha256').update(secret).digest();
  return timingSafeEqual(a, b);
}
