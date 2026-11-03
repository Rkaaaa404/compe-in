const POSTER_OBJECT_KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:jpg|jpeg|png|webp|gif)$/i;

export function isPosterObjectKey(value: string): boolean {
  return POSTER_OBJECT_KEY.test(value);
}

export function getPosterUrl(imagePath: string | null): string | null {
  if (!imagePath) return null;
  if (isPosterObjectKey(imagePath)) {
    return `/api/posters/${imagePath.split('/').map(encodeURIComponent).join('/')}`;
  }
  try {
    return new URL(imagePath).protocol === 'https:' ? imagePath : null;
  } catch {
    return null;
  }
}
