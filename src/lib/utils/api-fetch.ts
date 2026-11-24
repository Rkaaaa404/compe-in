/** Fired after any successful data change made from this browser tab. */
export const DATA_CHANGED_EVENT = 'compein:data-changed';

/** POST endpoints that only compute or read; they don't change stored data. */
const READ_ONLY_ENDPOINTS = ['/api/chat', '/api/extract', '/api/refine-description', '/api/invitations/inspect'];

export function notifyDataChanged(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(DATA_CHANGED_EVENT));
}

/**
 * fetch() for the app's own API. A successful non-GET request signals that data
 * changed, so ClientCacheSync discards cached pages and nothing stays stale.
 */
export async function apiFetch(input: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(input, init);
  const method = (init?.method ?? 'GET').toUpperCase();
  if (res.ok && method !== 'GET' && !READ_ONLY_ENDPOINTS.some((path) => input.startsWith(path))) {
    notifyDataChanged();
  }
  return res;
}
