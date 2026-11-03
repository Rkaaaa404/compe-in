import { describe, it, expect } from 'vitest';
import { computeWeekTracks } from '@/lib/utils/calendar';
import type { CalendarEvent, CompetitionWithStages } from '@/types';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { CalendarClient } from '@/components/calendar/CalendarClient';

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

  it('renders Hackathon JOINTS UGM 2026 spanning 28 Sept - 4 Oct as one single continuous bar (grid-column: 1 / 8)', () => {
    const jointsEvent = createMockEvent({
      id: 'joints-submission',
      competitionName: 'Hackathon JOINTS UGM 2026',
      stageName: 'Batas Pengumpulan Karya',
      stageType: 'submission',
      startDate: '2026-09-28T00:00:00.000Z',
      endDate: '2026-10-04T23:59:59.000Z',
    });

    const { assigned, trackCount } = computeWeekTracks(sept28WeekDays, [jointsEvent]);

    expect(trackCount).toBe(1);
    expect(assigned).toHaveLength(1);
    expect(assigned[0]).toMatchObject({
      startCol: 0,
      endCol: 6,
      span: 7,
      trackIdx: 0,
    });

    // Expected CSS Grid column span
    const gridColumn = `${assigned[0].startCol + 1} / ${assigned[0].endCol + 2}`;
    expect(gridColumn).toBe('1 / 8');
  });

  it('renders CalendarClient component with continuous bar in month view', () => {
    const competition: CompetitionWithStages = {
      id: 'comp-joints',
      created_by: 'user-1',
      name: 'Hackathon JOINTS UGM 2026',
      slug: 'hackathon-joints-ugm-2026',
      description: 'Kompetisi tahunan UGM',
      category: 'hackathon',
      level: 'national',
      organizer: 'UGM',
      website_url: null,
      guidebook_url: null,
      source_url: null,
      instagram_url: null,
      linkedin_url: null,
      contact_url: null,
      image_path: null,
      prize_pool_idr: null,
      prize_details: null,
      team_size_min: null,
      team_size_max: null,
      visibility: 'public',
      audience_workspace_ids: [],
      status: 'ongoing',
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
      last_verified_at: '2026-01-01T00:00:00.000Z',
      stages: [
        {
          id: 'stage-joints-sub',
          competition_id: 'comp-joints',
          name: 'Batas Pengumpulan Karya',
          type: 'submission',
          is_attendance_required: false,
          start_date: new Date().toISOString(),
          end_date: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
          is_free: true,
          price_idr: null,
          price_note: null,
          sort_order: 1,
          created_at: '2026-01-01T00:00:00.000Z',
        },
      ],
    };

    const html = renderToString(
      React.createElement(CalendarClient, { initialCompetitions: [competition] })
    );

    expect(html).toContain('Hackathon JOINTS UGM 2026');
    expect(html).toContain('Batas Pengumpulan Karya');
    expect(html).toContain('grid-column:');
  });
});
