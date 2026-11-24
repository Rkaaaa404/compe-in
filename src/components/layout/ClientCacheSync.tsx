'use client';

import { useEffect } from 'react';
import { invalidateAppCache } from '@/app/actions/cache';
import { DATA_CHANGED_EVENT } from '@/lib/utils/api-fetch';

/**
 * Visited pages are reused from the client cache (next.config staleTimes) so
 * switching tabs doesn't reload them. When this tab changes data, every cached
 * page is discarded at once; bursts of changes are coalesced into one call.
 */
export function ClientCacheSync() {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onChange = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        invalidateAppCache().catch(() => {
          // Offline or session ended: cached pages expire on their own.
        });
      }, 150);
    };
    window.addEventListener(DATA_CHANGED_EVENT, onChange);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(DATA_CHANGED_EVENT, onChange);
    };
  }, []);
  return null;
}
