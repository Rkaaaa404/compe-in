import { describe, it, expect } from 'vitest';
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';
import {
  computeGanttLanes,
  getTimelinePercent,
  getTimelineMonths,
  getTimelineWeekLines,
} from '@/lib/utils/gantt';
import { APP_TIME_ZONE } from '@/lib/utils/dates';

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

describe('timeline positioning (shared by bars, headers, gridlines)', () => {
  // Timeline starting 2026-09-28 00:00 WIB, 100 days long
  const start = fromZonedTime('2026-09-28', APP_TIME_ZONE);
  const totalDays = 100;

  it('draws the end date inclusively (a one-day stage has one day of width)', () => {
    const s = getTimelinePercent('2026-12-16T01:00:00+07:00', start, totalDays);
    const e = getTimelinePercent('2026-12-16T23:00:00+07:00', start, totalDays, 'end');
    expect(e - s).toBeCloseTo(1, 5);
  });

  it('uses WIB calendar days regardless of the UTC timestamp', () => {
    // 2026-11-30T18:00Z is already 1 Dec in WIB
    expect(getTimelinePercent('2026-11-30T18:00:00Z', start, totalDays)).toBe(
      getTimelinePercent('2026-12-01T00:00:00+07:00', start, totalDays)
    );
  });

  it('aligns month headers exactly with bars starting on the 1st', () => {
    const months = getTimelineMonths(start, totalDays);
    const dec = months.find((m) => formatInTimeZone(m.start, APP_TIME_ZONE, 'yyyy-MM') === '2026-12');
    expect(dec?.leftPct).toBe(getTimelinePercent('2026-12-01T09:00:00+07:00', start, totalDays));
    // Months tile the axis with no gaps or overlaps
    const total = months.reduce((sum, m) => sum + m.widthPct, 0);
    expect(total).toBeCloseTo(100, 5);
    for (let i = 1; i < months.length; i++) {
      expect(months[i].leftPct).toBeCloseTo(months[i - 1].leftPct + months[i - 1].widthPct, 5);
    }
  });

  it('places overlapping stages of one competition in parallel lanes at their real dates', () => {
    // Huawei ICT: Registrasi 1 Okt–16 Des overlaps Penyisihan 1–31 Des
    const stages = [
      { id: 'penyisihan', start_date: '2026-12-01T00:00:00+07:00', end_date: '2026-12-31T23:59:00+07:00' },
      { id: 'registrasi', start_date: '2026-10-01T00:00:00+07:00', end_date: '2026-12-16T23:59:00+07:00' },
    ];
    const { stagedItems, laneCount } = computeGanttLanes(stages, {
      getInterval: (s) => ({
        start: getTimelinePercent(s.start_date, start, totalDays),
        end: getTimelinePercent(s.end_date, start, totalDays, 'end'),
      }),
    });
    expect(laneCount).toBe(2);
    const reg = stagedItems.find((s) => s.id === 'registrasi')!;
    const pen = stagedItems.find((s) => s.id === 'penyisihan')!;
    expect(reg.laneIndex).not.toBe(pen.laneIndex);
    expect(getTimelinePercent(reg.start_date, start, totalDays)).toBeLessThan(
      getTimelinePercent(pen.start_date, start, totalDays)
    );
  });

  it('puts weekly gridlines on Mondays', () => {
    const lines = getTimelineWeekLines(start, totalDays); // 2026-09-28 is a Monday
    expect(lines[0]).toBe(0);
    expect(lines[1]).toBeCloseTo(7, 5);
  });
});
