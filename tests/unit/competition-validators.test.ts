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
});
