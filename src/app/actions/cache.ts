'use server';

import { revalidatePath } from 'next/cache';

/**
 * Drops every page the browser has cached (the client cache keeps visited pages
 * for `staleTimes.dynamic`). Called after the user changes data so no page shows
 * stale results. Pages here are rendered per request, so there is no server
 * cache to rebuild; only the client copies are discarded.
 */
export async function invalidateAppCache(): Promise<void> {
  revalidatePath('/', 'layout');
}
