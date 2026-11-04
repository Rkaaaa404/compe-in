import { describe, it, expect } from 'vitest';
import { computeWeekTracks, getMonthWeekLayout, type MonthDayEvent } from '@/lib/utils/calendar';
import type { CalendarEvent } from '@/types';

function createMockEvent(overrides: Partial<CalendarEvent>): CalendarEvent {
  return {
    id: 'stage-1',
    competitionId: 'comp-1',
    competitionName: 'Test Competition',
    competitionSlug: 'test-competition',
    competitionCategory: 'hackathon',
    competitionLevel: 'national',
    organizer: 'Test Org',
    imagePath: null,
    guidebookUrl: null,
    stageName: 'Babak Penyisihan',
    stageType: 'submission',
    isAttendanceRequired: false,
    startDate: '2026-09-28T00:00:00.000Z',
    endDate: '2026-10-04T23:59:59.000Z',
    isFree: true,
    priceIdr: null,
    priceNote: null,
    isJoined: false,
    ...overrides,
  };
}

// 2026-09-28 (Monday) to 2026-10-04 (Sunday)
const sept28WeekDays = [
  new Date('2026-09-28T00:00:00.000Z'),
  new Date('2026-09-29T00:00:00.000Z'),
  new Date('2026-09-30T00:00:00.000Z'),
  new Date('2026-10-01T00:00:00.000Z'),
  new Date('2026-10-02T00:00:00.000Z'),
  new Date('2026-10-03T00:00:00.000Z'),
  new Date('2026-10-04T00:00:00.000Z'),
];

describe('computeWeekTracks', () => {
  it('returns empty assigned array and trackCount 0 when events array is empty', () => {
    const result = computeWeekTracks(sept28WeekDays, []);
    expect(result.assigned).toEqual([]);
    expect(result.trackCount).toBe(0);
  });

  it('handles multi-day event spanning full 7-day week (continues prior and next)', () => {
    // Starts Sept 20 (before this week) and ends Oct 10 (after this week)
    const event = createMockEvent({
      id: 'full-week',
      startDate: '2026-09-20T00:00:00.000Z',
      endDate: '2026-10-10T23:59:59.000Z',
    });

    const { assigned, trackCount } = computeWeekTracks(sept28WeekDays, [event]);

    expect(trackCount).toBe(1);
    expect(assigned).toHaveLength(1);
    expect(assigned[0]).toMatchObject({
      startCol: 0,
      endCol: 6,
      span: 7,
      continuesPrior: true,
      continuesNext: true,
      trackIdx: 0,
    });
  });

  it('handles event starting mid-week (Wednesday) and continuing to next week', () => {
    // 2026-09-30 is Wednesday (col 2). Ends 2026-10-10 (next week).
    // In WIB: 2026-09-30 09:00:00 WIB is 2026-09-30T02:00:00.000Z.
    const event = createMockEvent({
      id: 'wed-next',
      startDate: '2026-09-30T02:00:00.000Z',
      endDate: '2026-10-10T12:00:00.000Z',
    });

    const { assigned, trackCount } = computeWeekTracks(sept28WeekDays, [event]);

    expect(trackCount).toBe(1);
    expect(assigned).toHaveLength(1);
    expect(assigned[0]).toMatchObject({
      startCol: 2,
      endCol: 6,
      span: 5,
      continuesPrior: false,
      continuesNext: true,
      trackIdx: 0,
    });
  });

  it('handles event starting previous week and ending mid-week (Friday)', () => {
    // Starts 2026-09-20 (prior week). Ends 2026-10-02 (Friday, col 4).
    // In WIB: 2026-10-02 18:00:00 WIB is 2026-10-02T11:00:00.000Z.
    const event = createMockEvent({
      id: 'prior-fri',
      startDate: '2026-09-20T00:00:00.000Z',
      endDate: '2026-10-02T11:00:00.000Z',
    });

    const { assigned, trackCount } = computeWeekTracks(sept28WeekDays, [event]);

    expect(trackCount).toBe(1);
    expect(assigned).toHaveLength(1);
    expect(assigned[0]).toMatchObject({
      startCol: 0,
      endCol: 4,
      span: 5,
      continuesPrior: true,
      continuesNext: false,
      trackIdx: 0,
    });
  });

  it('handles single-day event on Saturday', () => {
    // Saturday is 2026-10-03 (col 5)
    // 2026-10-03 10:00 to 16:00 WIB
    const event = createMockEvent({
      id: 'sat-only',
      startDate: '2026-10-03T03:00:00.000Z',
      endDate: '2026-10-03T09:00:00.000Z',
    });

    const { assigned, trackCount } = computeWeekTracks(sept28WeekDays, [event]);

    expect(trackCount).toBe(1);
    expect(assigned).toHaveLength(1);
    expect(assigned[0]).toMatchObject({
      startCol: 5,
      endCol: 5,
      span: 1,
      continuesPrior: false,
      continuesNext: false,
      trackIdx: 0,
    });
  });

  it('packs non-overlapping events into the same track (trackIdx 0)', () => {
    // Event A: Monday to Tuesday (col 0 - 1)
    const eventA = createMockEvent({
      id: 'event-a',
      competitionName: 'Alpha Comp',
      startDate: '2026-09-28T01:00:00.000Z',
      endDate: '2026-09-29T10:00:00.000Z',
    });

    // Event B: Thursday to Friday (col 3 - 4)
    const eventB = createMockEvent({
      id: 'event-b',
      competitionName: 'Beta Comp',
      startDate: '2026-10-01T01:00:00.000Z',
      endDate: '2026-10-02T10:00:00.000Z',
    });

    const { assigned, trackCount } = computeWeekTracks(sept28WeekDays, [eventA, eventB]);

    expect(trackCount).toBe(1);
    expect(assigned).toHaveLength(2);
    expect(assigned.find((a) => a.event.id === 'event-a')?.trackIdx).toBe(0);
    expect(assigned.find((a) => a.event.id === 'event-b')?.trackIdx).toBe(0);
  });

  it('assigns distinct tracks to overlapping events and places longer span in track 0', () => {
    // Event Long: Monday to Sunday (col 0 - 6, span 7)
    const eventLong = createMockEvent({
      id: 'event-long',
      competitionName: 'Long Hackathon',
      startDate: '2026-09-28T01:00:00.000Z',
      endDate: '2026-10-04T10:00:00.000Z',
    });

    // Event Short: Tuesday to Wednesday (col 1 - 2, span 2)
    const eventShort = createMockEvent({
      id: 'event-short',
      competitionName: 'Short Workshop',
      startDate: '2026-09-29T01:00:00.000Z',
      endDate: '2026-09-30T10:00:00.000Z',
    });

    const { assigned, trackCount } = computeWeekTracks(sept28WeekDays, [eventShort, eventLong]);

    expect(trackCount).toBe(2);
    const assignedLong = assigned.find((a) => a.event.id === 'event-long');
    const assignedShort = assigned.find((a) => a.event.id === 'event-short');

    expect(assignedLong?.trackIdx).toBe(0);
    expect(assignedShort?.trackIdx).toBe(1);
  });

  it('maps UTC timestamps at timezone boundaries correctly into WIB calendar dates', () => {
    // 2026-09-27T17:00:00.000Z is 2026-09-28 00:00:00 WIB (Monday 00:00 WIB, col 0)
    // 2026-09-28T16:59:59.000Z is 2026-09-28 23:59:59 WIB (Monday 23:59 WIB, col 0)
    const eventMondayOnly = createMockEvent({
      id: 'monday-exact',
      startDate: '2026-09-27T17:00:00.000Z',
      endDate: '2026-09-28T16:59:59.000Z',
    });

    const { assigned } = computeWeekTracks(sept28WeekDays, [eventMondayOnly]);

    expect(assigned).toHaveLength(1);
    expect(assigned[0]).toMatchObject({
      startCol: 0,
      endCol: 0,
      span: 1,
      continuesPrior: false,
      continuesNext: false,
    });
  });

});

describe('getMonthWeekLayout', () => {
  const dailyEvents = Array.from({ length: 5 }, (_, index) => createMockEvent({
    id: `stage-${index}`,
    startDate: `2026-09-28T0${index}:00:00.000Z`,
    endDate: '2026-09-28T10:00:00.000Z',
  }));
  const model = (events: CalendarEvent[], dayCount = 7) =>
    getMonthWeekLayout(computeWeekTracks(sept28WeekDays, events).assigned, dayCount);
  const dayEntries = (result: { days: { events: MonthDayEvent[] }[] }) => result.days.map((day) =>
    day.events.map(({ event, continuesPrior, continuesNext }) => [event.id, continuesPrior, continuesNext]));

  it.each([0, 1, 2, 3, 4, 5])('keeps two lanes and counts actually hidden stages for %i stages', (count) => {
    const result = model(dailyEvents.slice(0, count));
    expect(result.visibleBars.map((bar) => bar.event.id)).toEqual(dailyEvents.slice(0, Math.min(count, 2)).map((event) => event.id));
    expect(result.days[0].hiddenCount).toBe(Math.max(0, count - 2));
    expect(dayEntries(result)[0]).toEqual(dailyEvents.slice(0, count).map((event) => [event.id, false, false]));
    expect(result.days.slice(1)).toEqual(Array.from({ length: 6 }, () => ({ events: [], hiddenCount: 0 })));
  });

  it('returns no bars for zero columns and preserves original spans when clipping supplied columns', () => {
    const assigned = computeWeekTracks(sept28WeekDays, [createMockEvent({})]).assigned;
    expect(getMonthWeekLayout(assigned, 0)).toEqual({ visibleBars: [], days: [] });
    const result = getMonthWeekLayout(assigned, 2);
    expect(result.visibleBars).toEqual(assigned);
    expect(dayEntries(result)).toEqual([
      ['stage-1', false, true], ['stage-1', true, true],
    ].map((entry) => [entry]));
    expect(getMonthWeekLayout([{ ...assigned[0], startCol: 4 }], 2).visibleBars).toEqual([]);
    expect(getMonthWeekLayout([{ ...assigned[0], startCol: -2, endCol: 0 }], 2).days[0].events[0].continuesPrior).toBe(true);
  });

  it('keeps one three-day bar with date-relative start, middle and end directions', () => {
    const result = model([createMockEvent({
      startDate: '2026-09-27T17:00:00.000Z',
      endDate: '2026-09-30T16:59:59.999Z',
    })]);
    expect(result.visibleBars).toMatchObject([{ startCol: 0, endCol: 2, span: 3, trackIdx: 0 }]);
    expect(dayEntries(result)).toEqual([
      [['stage-1', false, true]], [['stage-1', true, true]], [['stage-1', true, false]], [], [], [], [],
    ]);
  });

  it('retains true continuation at both clipped week boundaries', () => {
    const result = model([createMockEvent({
      startDate: '2026-09-20T00:00:00.000Z', endDate: '2026-10-10T00:00:00.000Z',
    })]);
    expect(dayEntries(result)).toEqual(Array.from({ length: 7 }, () => [['stage-1', true, true]]));
  });

  it('does not promote a hidden stage into a daily lane hole', () => {
    const result = model([
      createMockEvent({ id: 'A', startDate: '2026-09-27T17:00:00Z', endDate: '2026-09-28T16:59:59.999Z' }),
      createMockEvent({ id: 'B', startDate: '2026-09-27T18:00:00Z', endDate: '2026-09-30T16:59:59.999Z' }),
      createMockEvent({ id: 'C', startDate: '2026-09-27T19:00:00Z', endDate: '2026-09-29T16:59:59.999Z' }),
    ]);
    expect(result.visibleBars.map((bar) => [bar.event.id, bar.trackIdx])).toEqual([['A', 0], ['B', 1]]);
    expect(result.days[1].events.map((item) => item.event.id)).toEqual(['B', 'C']);
    expect(result.days[1].hiddenCount).toBe(1);
  });

  it('maps exact WIB boundaries to Monday without continuation and excludes invalid timestamps', () => {
    const result = model([
      createMockEvent({ id: 'wib', startDate: '2026-09-27T17:00:00.000Z', endDate: '2026-09-28T16:59:59.999Z' }),
      createMockEvent({ id: 'invalid', startDate: 'invalid' }),
      createMockEvent({ id: 'invalid-end', endDate: 'invalid' }),
    ]);
    expect(dayEntries(result)).toEqual([[['wib', false, false]], [], [], [], [], [], []]);
  });

  it('preserves stages of one competition and deterministic lanes, daily order, counts and flags', () => {
    const events = [
      createMockEvent({ id: 'z', competitionName: 'Alpha', stageName: 'Beta' }),
      createMockEvent({ id: 'a', competitionName: 'Alpha', stageName: 'Beta' }),
      createMockEvent({ id: 'stage', competitionName: 'Alpha', stageName: 'Alpha' }),
      createMockEvent({ id: 'name', competitionName: 'Beta' }),
      createMockEvent({ id: 'short', competitionName: 'Alpha', endDate: '2026-09-28T10:00:00.000Z' }),
    ];
    const expected = model(events);
    expect(expected.days[0].events.map((item) => item.event.id)).toEqual(['stage', 'a', 'z', 'name', 'short']);
    expect(expected.days[0].hiddenCount).toBe(3);
    for (const input of [[...events].reverse(), [events[2], events[4], events[0], events[3], events[1]]]) {
      expect(model(input)).toEqual(expected);
    }
  });
});
