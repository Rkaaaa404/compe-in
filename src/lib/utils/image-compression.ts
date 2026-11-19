export interface CompressedImageResult {
  blob: Blob;
  contentType: string;
  ext: 'webp' | 'jpg' | 'png' | 'gif';
}

const MAX_DIMENSION = 1200;
const TARGET_MAX_BYTES = 350 * 1024; // ~350 KB target (well under 1 MB)

/**
 * Client-side image resize + WebP compression using native Canvas API.
 * Shrinks multi-MB poster uploads down to ~50-200 KB WebP before uploading
 * to Supabase Storage to save storage and speed up dashboard rendering.
 *
 * Animated GIFs or unsupported browsers gracefully fall back to the original file.
 */
export async function compressPosterImage(
  file: File,
  fallbackExt: 'jpg' | 'png' | 'webp' | 'gif'
): Promise<CompressedImageResult> {
  // Preserve GIF animation as-is
  if (file.type.toLowerCase() === 'image/gif') {
    return { blob: file, contentType: file.type, ext: 'gif' };
  }

  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { blob: file, contentType: file.type, ext: fallbackExt };
  }

  try {
    const bitmap = await createImageBitmap(file);
    try {
      const scale = Math.min(
        1,
        MAX_DIMENSION / Math.max(bitmap.width, bitmap.height)
      );
      const targetW = Math.max(1, Math.round(bitmap.width * scale));
      const targetH = Math.max(1, Math.round(bitmap.height * scale));

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        return { blob: file, contentType: file.type, ext: fallbackExt };
      }

      ctx.drawImage(bitmap, 0, 0, targetW, targetH);

      const encode = (mime: string, quality: number) =>
        new Promise<Blob | null>((resolve) =>
          canvas.toBlob((b) => resolve(b), mime, quality)
        );

      // Try WebP first with progressive quality step-down if still above target
      let blob = await encode('image/webp', 0.82);
      if (blob && blob.type === 'image/webp') {
        if (blob.size > TARGET_MAX_BYTES) {
          const smaller = await encode('image/webp', 0.68);
          if (smaller && smaller.size < blob.size) blob = smaller;
        }
        // Only use compressed output if it's actually smaller or resized
        if (blob.size < file.size || scale < 1) {
          return { blob, contentType: 'image/webp', ext: 'webp' };
        }
      }

      // Fallback to JPEG if browser cannot encode WebP
      const jpegBlob = await encode('image/jpeg', 0.82);
      if (jpegBlob && (jpegBlob.size < file.size || scale < 1)) {
        return { blob: jpegBlob, contentType: 'image/jpeg', ext: 'jpg' };
      }

      return { blob: file, contentType: file.type, ext: fallbackExt };
    } finally {
      bitmap.close();
    }
  } catch {
    return { blob: file, contentType: file.type, ext: fallbackExt };
  }
}
