import { describe, it, expect } from 'vitest';
import { computeStatus, isDataStale, getNearestDeadline, getNextStageAfter } from '@/lib/utils/status';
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
  });

  it('yields unscheduled when stages are empty', () => {
    expect(computeStatus([], frozenNow)).toBe('unscheduled');
    expect(getNearestDeadline([], frozenNow)).toBeNull();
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

  describe('getNearestDeadline', () => {
    it('chooses earliest-ending active registration over earlier future registration', () => {
      const activeStage = createStage({
        id: 'active-stage',
        name: 'Active Registration',
        type: 'registration',
        start_date: '2026-11-01T00:00:00.000Z',
        end_date: '2026-11-20T00:00:00.000Z',
      });
      const futureStage = createStage({
        id: 'future-stage',
        name: 'Future Registration Wave',
        type: 'registration',
        start_date: '2026-11-06T00:00:00.000Z',
        end_date: '2026-11-07T00:00:00.000Z',
      });

      const nearest = getNearestDeadline([futureStage, activeStage], frozenNow);
      expect(nearest?.id).toBe('active-stage');
      expect(nearest?.end_date).toBe('2026-11-20T00:00:00.000Z');
    });

    it('chooses earliest-ending future registration when no registration is active', () => {
      const future1 = createStage({
        id: 'future-1',
        name: 'Wave 2',
        type: 'registration',
        start_date: '2026-11-10T00:00:00.000Z',
        end_date: '2026-11-25T00:00:00.000Z',
      });
      const future2 = createStage({
        id: 'future-2',
        name: 'Wave 1',
        type: 'registration',
        start_date: '2026-11-07T00:00:00.000Z',
        end_date: '2026-11-15T00:00:00.000Z',
      });

      const nearest = getNearestDeadline([future1, future2], frozenNow);
      expect(nearest?.id).toBe('future-2');
    });

    it('treats stage at exact end instant as no longer active', () => {
      const exactEndStage = createStage({
        id: 'exact-end',
        type: 'registration',
        start_date: '2026-11-01T00:00:00.000Z',
        end_date: frozenNow.toISOString(),
      });
      const nearest = getNearestDeadline([exactEndStage], frozenNow);
      expect(nearest).toBeNull();
    });
  });

  describe('getNextStageAfter', () => {
    const multiStages: Stage[] = [
      createStage({ id: 'reg', name: 'Pendaftaran', type: 'registration', sort_order: 0 }),
      createStage({ id: 'sub', name: 'Seleksi Substansi', type: 'submission', sort_order: 1 }),
      createStage({ id: 'ann', name: 'Pengumuman Top 60', type: 'announcement', sort_order: 2 }),
      createStage({ id: 'top60', name: 'Essential Training (60 Tim)', type: 'event', sort_order: 3 }),
      createStage({ id: 'final', name: 'Grand Final', type: 'event', sort_order: 4 }),
    ];

    it('advances from current submission stage past announcement to next qualifying round', () => {
      expect(getNextStageAfter(multiStages, 'sub')?.id).toBe('top60');
      expect(getNextStageAfter(multiStages, 'top60')?.id).toBe('final');
      expect(getNextStageAfter(multiStages, 'final')).toBeNull();
    });

    it('picks first post-selection round when currentStageId is null', () => {
      expect(getNextStageAfter(multiStages, null)?.id).toBe('top60');
    });
  });
});
