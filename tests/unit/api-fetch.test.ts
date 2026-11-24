import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { apiFetch, DATA_CHANGED_EVENT } from '@/lib/utils/api-fetch';

describe('apiFetch', () => {
  const events: string[] = [];
  const target = new EventTarget();

  beforeEach(() => {
    events.length = 0;
    vi.stubGlobal('window', target);
    target.addEventListener(DATA_CHANGED_EVENT, () => events.push('changed'));
  });
  afterEach(() => vi.unstubAllGlobals());

  const stubFetch = (status: number) =>
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status })));

  it('signals a data change after a successful mutation', async () => {
    stubFetch(200);
    await apiFetch('/api/my/competitions', { method: 'POST', body: '{}' });
    await apiFetch('/api/workspaces/1/manage', { method: 'delete' });
    expect(events).toEqual(['changed', 'changed']);
  });

  it('stays quiet for reads, failures and compute-only endpoints', async () => {
    stubFetch(200);
    await apiFetch('/api/my/conflicts?newCompetitionId=x');
    await apiFetch('/api/chat', { method: 'POST' });
    await apiFetch('/api/extract', { method: 'POST' });
    stubFetch(403);
    await apiFetch('/api/my/competitions', { method: 'POST' });
    expect(events).toEqual([]);
  });
});
