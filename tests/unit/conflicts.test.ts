import { describe, it, expect } from 'vitest';
import { computeTimeConflicts } from '@/lib/services/conflicts';
import type { FollowStatus, JoinedCompetition, Stage } from '@/types';

function makeStage(overrides: Partial<Stage> = {}): Stage {
  return {
    id: 's1',
    competition_id: 'c1',
    name: 'Final',
    type: 'event',
    is_attendance_required: true,
    start_date: '2026-11-15T10:00:00.000Z',
    end_date: '2026-11-15T11:00:00.000Z',
    is_free: true,
    price_idr: 0,
    price_note: null,
    sort_order: 0,
    created_at: '2026-11-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeJoined(
  id: string,
  progressStatus: FollowStatus,
  stages: Stage[]
): JoinedCompetition {
  return {
    user_competition: {
      id: `uc-${id}`,
      user_id: 'u1',
      competition_id: id,
      registered_stage_id: null,
      current_stage_id: null,
      fee_paid_idr: null,
      notes: null,
      progress_status: progressStatus,
      status_updated_at: null,
      joined_at: '2026-11-01T00:00:00.000Z',
    },
    competition: {
      id,
      created_by: 'u1',
      name: `Comp ${id}`,
      slug: `comp-${id}`,
      description: null,
      category: 'hackathon',
      level: 'national',
      organizer: null,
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
      created_at: '2026-11-01T00:00:00.000Z',
      updated_at: '2026-11-01T00:00:00.000Z',
      last_verified_at: null,
    },
    stages,
    registered_stage: null,
  };
}

describe('Time Conflict Detection Rules', () => {
  it('detects genuine overlap between attendance stages of active competitions', () => {
    const a = makeJoined('a', 'registered', [
      makeStage({
        id: 's1',
        competition_id: 'a',
        start_date: '2026-11-15T10:00:00.000Z',
        end_date: '2026-11-15T11:00:00.000Z',
      }),
    ]);
    const b = makeJoined('b', 'advanced', [
      makeStage({
        id: 's2',
        competition_id: 'b',
        start_date: '2026-11-15T10:30:00.000Z',
        end_date: '2026-11-15T11:30:00.000Z',
      }),
    ]);

    const result = computeTimeConflicts([a, b], null, new Date('2026-11-15T00:00:00.000Z'));
    expect(result.has_conflicts).toBe(true);
    expect(result.conflicts).toHaveLength(1);
    expect(result.conflicts[0].overlap_start).toBe('2026-11-15T10:30:00.000Z');
    expect(result.conflicts[0].overlap_end).toBe('2026-11-15T11:00:00.000Z');
  });

  it('excludes past overlaps and keeps ongoing or upcoming overlaps', () => {
    const now = new Date('2026-11-19T05:00:00.000Z');
    const a = makeJoined('a', 'registered', [
      makeStage({
        id: 'past-a',
        competition_id: 'a',
        start_date: '2026-11-14T10:00:00.000Z',
        end_date: '2026-11-14T12:00:00.000Z',
      }),
      makeStage({
        id: 'ongoing-a',
        competition_id: 'a',
        start_date: '2026-11-19T04:00:00.000Z',
        end_date: '2026-11-19T06:00:00.000Z',
      }),
      makeStage({
        id: 'future-a',
        competition_id: 'a',
        start_date: '2026-12-04T09:00:00.000Z',
        end_date: '2026-12-06T17:00:00.000Z',
      }),
    ]);
    const b = makeJoined('b', 'advanced', [
      makeStage({
        id: 'past-b',
        competition_id: 'b',
        start_date: '2026-11-14T11:00:00.000Z',
        end_date: '2026-11-14T13:00:00.000Z',
      }),
      makeStage({
        id: 'ongoing-b',
        competition_id: 'b',
        start_date: '2026-11-19T04:30:00.000Z',
        end_date: '2026-11-19T07:00:00.000Z',
      }),
      makeStage({
        id: 'future-b',
        competition_id: 'b',
        start_date: '2026-12-05T09:00:00.000Z',
        end_date: '2026-12-05T17:00:00.000Z',
      }),
    ]);

    const result = computeTimeConflicts([a, b], null, now);
    expect(result.has_conflicts).toBe(true);
    expect(result.conflicts).toHaveLength(2);
    expect(result.conflicts.map((c) => c.stage_a.id)).toEqual(['ongoing-a', 'future-a']);
  });

  it('excludes done competitions (not_selected, won, withdrawn) from conflicts', () => {
    const active = makeJoined('a', 'registered', [makeStage({ id: 's1', competition_id: 'a' })]);
    const lost = makeJoined('b', 'not_selected', [makeStage({ id: 's2', competition_id: 'b' })]);
    const won = makeJoined('c', 'won', [makeStage({ id: 's3', competition_id: 'c' })]);
    const withdrawn = makeJoined('d', 'withdrawn', [makeStage({ id: 's4', competition_id: 'd' })]);

    const result = computeTimeConflicts([active, lost, won, withdrawn], null, new Date('2026-11-15T00:00:00.000Z'));
    expect(result.has_conflicts).toBe(false);
    expect(result.conflicts).toHaveLength(0);
  });

  it('does NOT count touching endpoints, zero-duration instants, or non-attendance stages as conflicts', () => {
    const a = makeJoined('a', 'registered', [
      makeStage({
        id: 's1',
        competition_id: 'a',
        start_date: '2026-11-15T10:00:00.000Z',
        end_date: '2026-11-15T11:00:00.000Z',
      }),
    ]);
    const b = makeJoined('b', 'submitted', [
      makeStage({
        id: 's2',
        competition_id: 'b',
        start_date: '2026-11-15T11:00:00.000Z',
        end_date: '2026-11-15T12:00:00.000Z', // touching endpoint
      }),
      makeStage({
        id: 's3',
        competition_id: 'b',
        start_date: '2026-11-15T10:30:00.000Z',
        end_date: '2026-11-15T10:30:00.000Z', // zero-duration instant
      }),
      makeStage({
        id: 's4',
        competition_id: 'b',
        is_attendance_required: false, // non-attendance
        start_date: '2026-11-15T10:15:00.000Z',
        end_date: '2026-11-15T10:45:00.000Z',
      }),
    ]);

    const result = computeTimeConflicts([a, b], null, new Date('2026-11-15T00:00:00.000Z'));
    expect(result.has_conflicts).toBe(false);
    expect(result.conflicts).toHaveLength(0);
  });
});
