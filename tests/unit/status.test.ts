import { describe, it, expect } from 'vitest';
import { computeStatus, isDataStale } from '@/lib/utils/status';
import type { Stage } from '@/types';

function createStage(overrides: Partial<Stage>): Stage {
  return {
    id: 's-1',
    competition_id: 'c-1',
    name: 'Stage',
    type: 'registration',
    is_attendance_required: false,
    start_date: '2026-11-01T00:00:00.000Z',
    end_date: '2026-11-10T00:00:00.000Z',
    is_free: true,
    price_idr: 0,
    price_note: null,
    sort_order: 0,
    created_at: '2026-10-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('Competition Status & Staleness Computation', () => {
  const frozenNow = new Date('2026-11-05T12:00:00.000Z');

  it('yields upcoming when registration is in the future and nothing active', () => {
    const stages = [
      createStage({
        type: 'registration',
        start_date: '2026-11-10T00:00:00.000Z',
        end_date: '2026-11-20T00:00:00.000Z',
      }),
    ];
    expect(computeStatus(stages, frozenNow)).toBe('upcoming');
  });

  it('yields open when active registration end is > 7 days away', () => {
    const stages = [
      createStage({
        type: 'registration',
        start_date: '2026-11-01T00:00:00.000Z',
        end_date: '2026-11-20T00:00:00.000Z', // 15 days away
      }),
    ];
    expect(computeStatus(stages, frozenNow)).toBe('open');
  });

  it('yields closing_soon when active registration end is <= 7 days away', () => {
    const stages = [
      createStage({
        type: 'registration',
        start_date: '2026-11-01T00:00:00.000Z',
        end_date: '2026-11-10T00:00:00.000Z', // 4.5 days away
      }),
    ];
    expect(computeStatus(stages, frozenNow)).toBe('closing_soon');
  });

  it('yields ongoing when registration closed but active submission stage is running', () => {
    const stages = [
      createStage({
        type: 'registration',
        start_date: '2026-10-01T00:00:00.000Z',
        end_date: '2026-11-01T00:00:00.000Z', // expired
      }),
      createStage({
        type: 'submission',
        start_date: '2026-11-01T00:00:00.000Z',
        end_date: '2026-11-15T00:00:00.000Z', // active
      }),
    ];
    expect(computeStatus(stages, frozenNow)).toBe('ongoing');
  });

  it('yields ongoing for zero-duration non-registration at exact now', () => {
    const stages = [
      createStage({
        type: 'announcement',
        start_date: '2026-11-05T12:00:00.000Z',
        end_date: '2026-11-05T12:00:00.000Z',
      }),
    ];
    expect(computeStatus(stages, frozenNow)).toBe('ongoing');
  });

  it('yields ongoing between phases when previous stage started and next is future non-reg', () => {
    const stages = [
      createStage({
        type: 'registration',
        start_date: '2026-10-01T00:00:00.000Z',
        end_date: '2026-10-20T00:00:00.000Z', // expired
      }),
      createStage({
        type: 'event',
        start_date: '2026-11-20T00:00:00.000Z', // future event
        end_date: '2026-11-25T00:00:00.000Z',
      }),
    ];
    // Registration already took place, currently waiting for final event -> ongoing
    expect(computeStatus(stages, frozenNow)).toBe('ongoing');
  });

  it('yields ended when all stages have expired', () => {
    const stages = [
      createStage({
        start_date: '2026-10-01T00:00:00.000Z',
        end_date: '2026-10-20T00:00:00.000Z',
      }),
    ];
    expect(computeStatus(stages, frozenNow)).toBe('ended');
    expect(computeStatus([], frozenNow)).toBe('ended');
  });

  it('identifies stale data: null is stale, > 30 days is stale', () => {
    expect(isDataStale(null, frozenNow)).toBe(true);
    expect(isDataStale(undefined, frozenNow)).toBe(true);

    // Exactly 30 days old: 2026-10-06 12:00 UTC -> not stale
    const thirtyDaysAgo = new Date(frozenNow.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
    expect(isDataStale(thirtyDaysAgo, frozenNow)).toBe(false);

    // 30 days + 1 minute old -> stale
    const thirtyOneDaysAgo = new Date(
      frozenNow.getTime() - (30 * 24 * 60 * 60 * 1000 + 60000)
    ).toISOString();
    expect(isDataStale(thirtyOneDaysAgo, frozenNow)).toBe(true);
  });
});
