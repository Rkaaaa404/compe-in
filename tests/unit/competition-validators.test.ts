import { describe, it, expect } from 'vitest';
import {
  competitionWithStagesSchema,
  draftToApiPayload,
  joinCompetitionSchema,
  type CompetitionDraft,
} from '@/lib/validators/competition';

describe('Competition & Stage Validators', () => {
  it('requires offset-aware ISO timestamps for the API', () => {
    const validData = {
      competition: {
        name: 'Hackathon Test 2026',
        category: 'hackathon',
        level: 'national',
      },
      stages: [
        {
          name: 'Registrasi',
          type: 'registration',
          is_attendance_required: false,
          start_date: '2026-11-15T16:59:00.000Z',
          end_date: '2026-11-16T16:59:00.000Z',
          is_free: true,
          price_idr: 0,
          sort_order: 0,
        },
      ],
    };

    const res = competitionWithStagesSchema.safeParse(validData);
    expect(res.success).toBe(true);

    // Naive datetime without offset should fail API validation
    const invalidData = {
      ...validData,
      stages: [
        {
          ...validData.stages[0],
          start_date: '2026-11-15T23:59',
        },
      ],
    };
    const invalidRes = competitionWithStagesSchema.safeParse(invalidData);
    expect(invalidRes.success).toBe(false);
  });

  it('normalizes free stages to 0 IDR and requires positive price for paid stages', () => {
    const freeWithPrice = {
      name: 'Registrasi Free',
      type: 'registration',
      is_attendance_required: false,
      start_date: '2026-11-15T16:59:00.000Z',
      end_date: '2026-11-16T16:59:00.000Z',
      is_free: true,
      price_idr: 50000, // should normalize to 0
      sort_order: 0,
    };

    const parsed = competitionWithStagesSchema.safeParse({
      competition: { name: 'Comp', category: 'hackathon' },
      stages: [freeWithPrice],
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.stages[0].price_idr).toBe(0);
    }

    const paidWithZero = {
      name: 'Registrasi Paid',
      type: 'registration',
      is_attendance_required: false,
      start_date: '2026-11-15T16:59:00.000Z',
      end_date: '2026-11-16T16:59:00.000Z',
      is_free: false,
      price_idr: 0, // invalid: must be > 0
      sort_order: 0,
    };
    const paidRes = competitionWithStagesSchema.safeParse({
      competition: { name: 'Comp', category: 'hackathon' },
      stages: [paidWithZero],
    });
    expect(paidRes.success).toBe(false);
  });
  it('accepts empty stages array but rejects null, missing, or non-array stages', () => {
    const validEmpty = {
      competition: { name: 'Comp Empty', category: 'hackathon' },
      stages: [],
    };
    const emptyRes = competitionWithStagesSchema.safeParse(validEmpty);
    expect(emptyRes.success).toBe(true);
    if (emptyRes.success) {
      expect(emptyRes.data.stages).toEqual([]);
    }

    // Null stages
    const nullRes = competitionWithStagesSchema.safeParse({
      competition: { name: 'Comp', category: 'hackathon' },
      stages: null,
    });
    expect(nullRes.success).toBe(false);

    // Missing stages
    const missingRes = competitionWithStagesSchema.safeParse({
      competition: { name: 'Comp', category: 'hackathon' },
    });
    expect(missingRes.success).toBe(false);

    // Non-array stages
    const nonArrayRes = competitionWithStagesSchema.safeParse({
      competition: { name: 'Comp', category: 'hackathon' },
      stages: 'not-an-array',
    });
    expect(nonArrayRes.success).toBe(false);
  });


  it('converts CompetitionDraft to API payload correctly', () => {
    const draft: CompetitionDraft = {
      competition: {
        name: 'Innovatech 2026',
        category: 'hackathon',
        level: null,
      },
      stages: [
        {
          id: 'b5e28a49-9df2-43bb-a5a8-c2feadcae484',
          name: 'Batch 1',
          type: 'registration',
          is_attendance_required: false,
          start_date: '2026-11-15T23:59',
          end_date: '2026-11-20T23:59',
          is_free: true,
          price_idr: 0,
          price_note: '',
          sort_order: 0,
        },
      ],
    };

    const payload = draftToApiPayload(draft);
    expect(payload.stages[0].id).toBe('b5e28a49-9df2-43bb-a5a8-c2feadcae484');
    expect(payload.stages[0].start_date).toBe('2026-11-15T16:59:00.000Z');
    expect(payload.stages[0].end_date).toBe('2026-11-20T16:59:00.000Z');
  });

  it('validates joinCompetitionSchema wire format', () => {
    const valid = joinCompetitionSchema.safeParse({
      competitionId: 'b5e28a49-9df2-43bb-a5a8-c2feadcae484',
      registeredStageId: 'c6e28a49-9df2-43bb-a5a8-c2feadcae485',
      feePaidIdr: 50000,
      notes: 'Team Alpha',
    });
    expect(valid.success).toBe(true);

    const withNulls = joinCompetitionSchema.safeParse({
      competitionId: 'b5e28a49-9df2-43bb-a5a8-c2feadcae484',
      registeredStageId: null,
      feePaidIdr: null,
      notes: null,
    });
    expect(withNulls.success).toBe(true);

    const negativeFee = joinCompetitionSchema.safeParse({
      competitionId: 'b5e28a49-9df2-43bb-a5a8-c2feadcae484',
      feePaidIdr: -100,
    });
    expect(negativeFee.success).toBe(false);
  });
  it('validates prize and team size metadata bounds, zero, and order', () => {
    const base = {
      name: 'Hackathon 2026',
      category: 'hackathon',
    };

    const cases = [
      { patch: { prize_pool_idr: 0, prize_details: 'Juara 1: Trofi', team_size_min: 1, team_size_max: 1 }, expected: true },
      { patch: { prize_pool_idr: 25000000, prize_details: null, team_size_min: 2, team_size_max: 4 }, expected: true },
      { patch: { prize_pool_idr: null, prize_details: null, team_size_min: null, team_size_max: 5 }, expected: true },
      { patch: { prize_pool_idr: null, team_size_min: null, team_size_max: null }, expected: true },
      { patch: { prize_pool_idr: 999999999999999, team_size_min: 2147483647 }, expected: true },
      { patch: { prize_pool_idr: 0.5 }, expected: false },
      { patch: { prize_details: 'x'.repeat(5001) }, expected: false },
      { patch: { team_size_min: 1.5 }, expected: false },
      { patch: { team_size_max: 2147483648 }, expected: false },
      { patch: { prize_pool_idr: -1 }, expected: false },
      { patch: { prize_pool_idr: 1000000000000000 }, expected: false },
      { patch: { team_size_min: 0 }, expected: false },
      { patch: { team_size_min: 5, team_size_max: 2 }, expected: false },
    ];

    for (const { patch, expected } of cases) {
      const parsed = competitionWithStagesSchema.safeParse({
        competition: { ...base, ...patch },
        stages: [
          {
            name: 'Pendaftaran',
            type: 'registration',
            is_attendance_required: false,
            start_date: '2026-11-15T16:59:00.000Z',
            end_date: '2026-11-16T16:59:00.000Z',
            is_free: true,
            price_idr: 0,
            sort_order: 0,
          },
        ],
      });
      expect(parsed.success).toBe(expected);
      if (parsed.success && 'prize_pool_idr' in patch) {
        expect(parsed.data.competition.prize_pool_idr).toBe(patch.prize_pool_idr);
      }
    }
  });

  it('validates audience pairing, public vs teams, duplicates, and private posters', () => {
    const base = {
      name: 'Audience Test',
      category: 'hackathon',
    };
    const teamId1 = 'a5e28a49-9df2-43bb-a5a8-c2feadcae481';
    const teamId2 = 'b5e28a49-9df2-43bb-a5a8-c2feadcae482';
    const validPoster = `${teamId1}/${teamId2}.png`;

    const cases = [
      { patch: {}, expected: true },
      { patch: { visibility: 'public', audience_workspace_ids: [] }, expected: true },
      { patch: { visibility: 'teams', audience_workspace_ids: [teamId1, teamId2] }, expected: true },
      { patch: { visibility: 'teams', audience_workspace_ids: [teamId1], image_path: validPoster }, expected: true },
      { patch: { visibility: 'teams' }, expected: false },
      { patch: { audience_workspace_ids: [teamId1] }, expected: false },
      { patch: { visibility: 'public', audience_workspace_ids: [teamId1] }, expected: false },
      { patch: { visibility: 'teams', audience_workspace_ids: [] }, expected: false },
      { patch: { visibility: 'teams', audience_workspace_ids: [teamId1, teamId1] }, expected: false },
      { patch: { visibility: 'teams', audience_workspace_ids: [teamId1], image_path: 'https://example.com/poster.jpg' }, expected: false },
    ];

    for (const { patch, expected } of cases) {
      const parsed = competitionWithStagesSchema.safeParse({
        competition: { ...base, ...patch },
        stages: [
          {
            name: 'Pendaftaran',
            type: 'registration',
            is_attendance_required: false,
            start_date: '2026-11-15T16:59:00.000Z',
            end_date: '2026-11-16T16:59:00.000Z',
            is_free: true,
            price_idr: 0,
            sort_order: 0,
          },
        ],
      });
      expect(parsed.success).toBe(expected);
    }
  });
});

describe('joinCompetitionSchema progressStatus & currentStageId', () => {
  it('accepts known follow statuses and optional currentStageId UUID or null', () => {
    const id = '11111111-1111-4111-8111-111111111111';
    const stageId = '22222222-2222-4222-8222-222222222222';
    expect(joinCompetitionSchema.safeParse({ competitionId: id, progressStatus: 'submitted', currentStageId: stageId }).success).toBe(true);
    expect(joinCompetitionSchema.safeParse({ competitionId: id, currentStageId: null }).success).toBe(true);
    expect(joinCompetitionSchema.safeParse({ competitionId: id }).success).toBe(true);
    expect(joinCompetitionSchema.safeParse({ competitionId: id, progressStatus: 'done' }).success).toBe(false);
    expect(joinCompetitionSchema.safeParse({ competitionId: id, currentStageId: 'not-a-uuid' }).success).toBe(false);
  });
});
