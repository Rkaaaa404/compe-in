import jsQR from 'jsqr';
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';

/**
 * Reads QR codes printed on posters (usually the registration or guidebook link).
 * Pure JS (jsQR + jpeg-js/pngjs) so it runs on Vercel without native modules.
 * WebP and other formats are skipped.
 */

const MAX_PIXELS = 4096 * 4096;

function decodePixels(bytes: Uint8Array, mediaType: string): { data: Uint8ClampedArray; width: number; height: number } | null {
  try {
    if (mediaType === 'image/jpeg') {
      const img = jpeg.decode(bytes, { useTArray: true, maxResolutionInMP: 17, formatAsRGBA: true });
      return { data: new Uint8ClampedArray(img.data.buffer, img.data.byteOffset, img.data.byteLength), width: img.width, height: img.height };
    }
    if (mediaType === 'image/png') {
      const img = PNG.sync.read(Buffer.from(bytes));
      return { data: new Uint8ClampedArray(img.data.buffer, img.data.byteOffset, img.data.byteLength), width: img.width, height: img.height };
    }
  } catch {
    return null;
  }
  return null;
}

/** Returns http(s) URLs encoded in QR codes found in the image (at most one per image). */
export function readQrUrls(bytes: Uint8Array, mediaType: string): string[] {
  const img = decodePixels(bytes, mediaType);
  if (!img || img.width * img.height > MAX_PIXELS) return [];
  const code = jsQR(img.data, img.width, img.height, { inversionAttempts: 'attemptBoth' });
  const text = code?.data?.trim();
  if (!text || !/^https?:\/\/\S+$/i.test(text)) return [];
  return [text];
}
