import { z } from 'zod/v4';
import { ServiceError } from '@/lib/services/errors';
import type { ExtractionImage } from '@/lib/ai/extract';

/**
 * Instagram posts are read by the ig-fetch worker on the VM (deploy/ig-fetch),
 * which returns the full caption and every carousel image URL. Images are then
 * downloaded here, only from Instagram's CDN hosts.
 */

const IG_IMAGE_HOST = /(^|\.)(cdninstagram\.com|fbcdn\.net)$/i;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_IMAGES = 10;

const workerResponseSchema = z.object({
  caption: z.string().max(10000).nullable().optional(),
  owner: z.string().max(100).nullable().optional(),
  images: z.array(z.string().max(4096)).max(20),
  bio_url: z.string().max(2048).nullable().optional(),
});

export type InstagramPost = { caption: string; owner: string | null; images: string[]; bioUrl: string | null };

export function isAllowedInstagramImage(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && IG_IMAGE_HOST.test(u.hostname);
  } catch {
    return false;
  }
}

export const INSTAGRAM_BLOCKED = 'instagram_blocked';

/** ServiceError resets its prototype, so callers check details.code instead of a subclass. */
function blocked(message = 'Instagram tidak dapat dibaca otomatis'): ServiceError {
  return new ServiceError(502, message, { code: INSTAGRAM_BLOCKED });
}

export async function fetchInstagramPost(url: string, signal?: AbortSignal): Promise<InstagramPost> {
  const endpoint = process.env.IG_FETCH_URL;
  const secret = process.env.IG_FETCH_SECRET;
  if (!endpoint || !secret) throw blocked('Worker Instagram belum dikonfigurasi');

  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secret}` },
      body: JSON.stringify({ url }),
      signal: AbortSignal.any([AbortSignal.timeout(30000), ...(signal ? [signal] : [])]),
      cache: 'no-store',
    });
  } catch {
    throw blocked('Worker Instagram tidak dapat dihubungi');
  }
  if (!res.ok) throw blocked();
  const parsed = workerResponseSchema.safeParse(await res.json().catch(() => null));
  if (!parsed.success) throw blocked();
  return {
    caption: parsed.data.caption ?? '',
    owner: parsed.data.owner ?? null,
    images: parsed.data.images.filter(isAllowedInstagramImage).slice(0, MAX_IMAGES),
    bioUrl: parsed.data.bio_url ?? null,
  };
}

/** Downloads allowed CDN images; failures are skipped so one bad slide does not sink the post. */
export async function downloadInstagramImages(urls: string[], signal?: AbortSignal): Promise<ExtractionImage[]> {
  const results = await Promise.all(
    urls.filter(isAllowedInstagramImage).slice(0, MAX_IMAGES).map(async (url) => {
      try {
        const res = await fetch(url, {
          redirect: 'error',
          signal: AbortSignal.any([AbortSignal.timeout(15000), ...(signal ? [signal] : [])]),
          cache: 'no-store',
        });
        const type = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
        if (!res.ok || !['image/jpeg', 'image/png', 'image/webp'].includes(type)) return null;
        const declared = Number(res.headers.get('content-length') || 0);
        if (declared > MAX_IMAGE_BYTES) return null;
        const buf = new Uint8Array(await res.arrayBuffer());
        if (buf.byteLength > MAX_IMAGE_BYTES) return null;
        return { image: buf, mediaType: type } satisfies ExtractionImage;
      } catch {
        return null;
      }
    })
  );
  return results.filter((r): r is NonNullable<typeof r> => r !== null);
}
