import { describe, it, expect } from 'vitest';
import { buildWeeklyPlan } from '@/lib/utils/weekly-plan';
import { recommendCompetitions } from '@/lib/utils/recommend';
import type { CompetitionWithStages, JoinedCompetition, Stage, TimeConflict } from '@/types';

const NOW = new Date('2026-12-10T05:00:00Z'); // Thu 10 Dec 12:00 WIB

let seq = 0;
const stage = (over: Partial<Stage>): Stage => ({
  id: `s${++seq}`,
  competition_id: 'c1',
  name: 'Tahap',
  type: 'submission',
  is_attendance_required: false,
  start_date: '2026-12-01T00:00:00+07:00',
  end_date: '2026-12-01T23:59:00+07:00',
  is_free: true,
  price_idr: 0,
  price_note: null,
  sort_order: 0,
  created_at: '2026-01-01T00:00:00Z',
  ...over,
});

const competition = (over: Partial<CompetitionWithStages>): CompetitionWithStages =>
  ({
    id: 'c1',
    created_by: 'u',
    name: 'Lomba',
    slug: 'lomba',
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
    status: 'open',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    last_verified_at: null,
    stages: [],
    ...over,
  }) as CompetitionWithStages;

const joined = (
  c: CompetitionWithStages,
  over: Partial<JoinedCompetition['user_competition']> = {}
): JoinedCompetition => ({
  user_competition: {
    id: `uc-${c.id}`,
    user_id: 'u1',
    competition_id: c.id,
    registered_stage_id: null,
    current_stage_id: null,
    fee_paid_idr: null,
    notes: null,
    progress_status: 'registered',
    status_updated_at: null,
    joined_at: '2026-11-01T00:00:00Z',
    ...over,
  } as JoinedCompetition['user_competition'],
  competition: c,
  stages: c.stages,
  registered_stage: null,
  current_stage: null,
});

describe('buildWeeklyPlan', () => {
  const submission = stage({ name: 'Submit Proposal', start_date: '2026-12-01T00:00:00+07:00', end_date: '2026-12-12T23:59:00+07:00' });
  const final = stage({ name: 'Final', type: 'event', is_attendance_required: true, start_date: '2026-12-16T09:00:00+07:00', end_date: '2026-12-17T17:00:00+07:00' });
  const longReg = stage({ name: 'Registrasi', type: 'registration', start_date: '2026-11-01T00:00:00+07:00', end_date: '2026-12-31T23:59:00+07:00' });
  const huawei = competition({ id: 'c1', name: 'Huawei ICT', slug: 'huawei', stages: [submission, final, longReg] });

  it('buckets deadlines and starts by WIB day across the next 7 days', () => {
    const plan = buildWeeklyPlan([joined(huawei, { current_stage_id: submission.id })], [], NOW);
    expect(plan.range_start).toBe('2026-12-10');
    expect(plan.range_end).toBe('2026-12-16');
    expect(plan.days[0].weekday).toBe('Kamis');

    const sat = plan.days.find((d) => d.date === '2026-12-12')!;
    expect(sat.items).toEqual([
      expect.objectContaining({ stage_name: 'Submit Proposal', kind: 'deadline', time_wib: '2026-12-12 23:59', is_my_current_stage: true }),
    ]);
    const wed = plan.days.find((d) => d.date === '2026-12-16')!;
    expect(wed.items[0]).toMatchObject({ stage_name: 'Final', kind: 'starts', is_attendance_required: true });
    expect(plan.ongoing).toEqual([expect.objectContaining({ stage_name: 'Registrasi' })]);
  });

  it('skips competitions the user is done with and supports next week', () => {
    const plan = buildWeeklyPlan([joined(huawei, { progress_status: 'withdrawn' })], [], NOW);
    expect(plan.days.every((d) => d.items.length === 0)).toBe(true);
    expect(plan.inactive_competitions_skipped).toBe(1);

    const next = buildWeeklyPlan([joined(huawei)], [], NOW, 1);
    expect(next.range_start).toBe('2026-12-17');
    expect(next.days[0].items[0]).toMatchObject({ stage_name: 'Final', kind: 'deadline' });
  });

  it('skips stages before the active round', () => {
    const early = stage({ name: 'Submit Awal', sort_order: 0, start_date: '2026-12-01T00:00:00+07:00', end_date: '2026-12-11T23:59:00+07:00' });
    const semi = stage({ name: 'Semifinal', type: 'event', sort_order: 1, start_date: '2026-12-13T09:00:00+07:00', end_date: '2026-12-13T17:00:00+07:00' });
    const comp = competition({ id: 'c9', name: 'Lomba Semi', slug: 'semi', stages: [early, semi] });
    const plan = buildWeeklyPlan([joined(comp, { current_stage_id: semi.id })], [], NOW);
    const names = plan.days.flatMap((d) => d.items.map((i) => i.stage_name));
    expect(names).toEqual(['Semifinal']);
  });

  it('keeps only conflicts overlapping the window', () => {
    const conflict = (start: string, end: string): TimeConflict => ({
      competition_a: { id: 'a', name: 'A', slug: 'a' },
      competition_b: { id: 'b', name: 'B', slug: 'b' },
      stage_a: { id: '1', name: 'Final A', type: 'event', start_date: start, end_date: end },
      stage_b: { id: '2', name: 'Final B', type: 'event', start_date: start, end_date: end },
      overlap_start: start,
      overlap_end: end,
    });
    const plan = buildWeeklyPlan([], [conflict('2026-12-14T02:00:00Z', '2026-12-14T05:00:00Z'), conflict('2027-01-20T02:00:00Z', '2027-01-20T05:00:00Z')], NOW);
    expect(plan.conflicts).toEqual([
      { a: 'A (Final A)', b: 'B (Final B)', overlap_start_wib: '2026-12-14 09:00', overlap_end_wib: '2026-12-14 12:00' },
    ]);
  });
});

describe('recommendCompetitions', () => {
  const reg = (end: string, isFree = true) =>
    stage({ type: 'registration', start_date: '2026-11-01T00:00:00+07:00', end_date: end, is_free: isFree });
  const followed = competition({
    id: 'f1',
    name: 'Followed Hackathon',
    category: 'hackathon',
    stages: [stage({ competition_id: 'f1', type: 'event', is_attendance_required: true, start_date: '2026-12-20T09:00:00+07:00', end_date: '2026-12-20T17:00:00+07:00' })],
  });

  it('ranks by interest overlap with reasons, excluding followed and closed competitions', () => {
    const catalog = [
      followed,
      competition({ id: 'h2', name: 'Hackathon Baru', category: 'hackathon', status: 'open', prize_pool_idr: 10_000_000, stages: [reg('2026-12-30T23:59:00+07:00')] }),
      competition({ id: 'u1', name: 'UI UX Contest', category: 'ui_ux', status: 'open', stages: [reg('2026-12-30T23:59:00+07:00', false)] }),
      competition({ id: 'e1', name: 'Selesai', category: 'hackathon', status: 'ended', stages: [] }),
    ];
    const recs = recommendCompetitions(catalog, [joined(followed)], NOW, 5);
    expect(recs.map((r) => r.competition.name)).toEqual(['Hackathon Baru', 'UI UX Contest']);
    expect(recs[0].reasons).toEqual(
      expect.arrayContaining([
        expect.stringContaining('Sesuai minatmu: kategori Hackathon'),
        expect.stringContaining('Pendaftaran masih buka'),
        'Pendaftaran gratis',
        expect.stringContaining('Total hadiah'),
      ])
    );
  });

  it('penalizes attendance clashes with the followed schedule and names them', () => {
    const clash = competition({
      id: 'x1',
      name: 'Bentrok Hackathon',
      category: 'hackathon',
      status: 'open',
      stages: [
        reg('2026-12-15T23:59:00+07:00'),
        stage({ competition_id: 'x1', type: 'event', is_attendance_required: true, start_date: '2026-12-20T10:00:00+07:00', end_date: '2026-12-20T12:00:00+07:00' }),
      ],
    });
    const free = competition({ id: 'x2', name: 'Aman Hackathon', category: 'hackathon', status: 'open', stages: [reg('2026-12-15T23:59:00+07:00')] });
    const recs = recommendCompetitions([clash, free], [joined(followed)], NOW, 5);
    expect(recs[0].competition.name).toBe('Aman Hackathon');
    expect(recs[1].conflicts_with).toEqual(['Followed Hackathon']);
  });
});
