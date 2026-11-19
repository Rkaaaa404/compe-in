import { describe, it, expect } from 'vitest';
import { computeGanttLanes } from '@/lib/utils/gantt';

describe('computeGanttLanes', () => {
  it('separates adjacent milestones into distinct lanes when custom visual intervals overlap', () => {
    const stages = [
      {
        id: 's1',
        start_date: '2026-11-05T00:00:00.000Z',
        end_date: '2026-11-05T12:00:00.000Z',
        leftPct: 30,
        rightPct: 42, // visual minWidth occupies 30%..42%
      },
      {
        id: 's2',
        start_date: '2026-11-08T00:00:00.000Z',
        end_date: '2026-11-08T12:00:00.000Z',
        leftPct: 35,
        rightPct: 47, // overlaps visually with s1 even though 3 days later
      },
      {
        id: 's3',
        start_date: '2026-11-20T00:00:00.000Z',
        end_date: '2026-11-20T12:00:00.000Z',
        leftPct: 50,
        rightPct: 62, // clear of s1 (42 < 50)
      },
    ];

    const { stagedItems, laneCount } = computeGanttLanes(stages, {
      getInterval: (s) => ({ start: s.leftPct, end: s.rightPct }),
    });

    expect(laneCount).toBe(2);
    expect(stagedItems.find((s) => s.id === 's1')?.laneIndex).toBe(0);
    expect(stagedItems.find((s) => s.id === 's2')?.laneIndex).toBe(1);
    expect(stagedItems.find((s) => s.id === 's3')?.laneIndex).toBe(0);
  });
});
