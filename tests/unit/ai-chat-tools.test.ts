import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import type { ToolExecutionOptions } from 'ai';
import { getSystemPrompt } from '@/lib/ai/provider';
import { searchCompetitions } from '@/lib/services/competitions';
import { createChatTools } from '@/lib/ai/tools';
import { ServiceError } from '@/lib/services/errors';
import type { Stage, Competition, JoinedCompetition } from '@/types';

// Fixture competitions
const baseStages = {
  created_at: '2026-10-01T00:00:00.000Z',
  price_note: null,
};

const mockCompetitions = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    created_by: 'user-1',
    name: 'Hackvidia 2026',
    slug: 'hackvidia-2026',
    description: 'Hackathon mahasiswa nasional inovasi digital',
    category: 'hackathon',
    level: 'national',
    organizer: 'Universitas Bina Nusantara',
    website_url: 'https://hackvidia.id',
    guidebook_url: 'https://hackvidia.id/guidebook.pdf',
    source_url: 'https://hackvidia.id/source',
    instagram_url: 'https://instagram.com/hackvidia',
    linkedin_url: 'https://linkedin.com/company/hackvidia',
    contact_url: null,
    image_path: null,
    prize_pool_idr: null,
    prize_details: null,
    team_size_min: null,
    team_size_max: null,
    visibility: 'public',
    competition_audiences: [],
    created_at: '2026-10-01T00:00:00.000Z',
    updated_at: '2026-10-01T00:00:00.000Z',
    last_verified_at: '2026-10-15T00:00:00.000Z',
    stages: [
      {
        id: 'stage-1',
        competition_id: '11111111-1111-4111-8111-111111111111',
        name: 'Pendaftaran Batch 1',
        type: 'registration',
        is_attendance_required: false,
        start_date: '2026-11-01T00:00:00.000Z',
        end_date: '2026-11-09T00:00:00.000Z', // 3.5 days away from 2026-11-05 12:00 -> closing_soon
        is_free: true,
        price_idr: 0,
        sort_order: 0,
        ...baseStages,
      },
      {
        id: 'stage-1-final',
        competition_id: '11111111-1111-4111-8111-111111111111',
        name: 'Babak Final & Presentasi',
        type: 'presentation',
        is_attendance_required: true,
        start_date: '2026-11-20T09:00:00.000Z',
        end_date: '2026-11-20T17:00:00.000Z',
        is_free: true,
        price_idr: 0,
        sort_order: 1,
        ...baseStages,
      },
    ],
  },
  {
    id: '22222222-2222-4222-8222-222222222222',
    created_by: 'user-1',
    name: 'STACK 2026',
    slug: 'stack-2026',
    description: 'Software and application engineering competition',
    category: 'hackathon',
    level: 'national',
    organizer: 'Telkom University',
    website_url: 'https://stack.id',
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
    competition_audiences: [],
    created_at: '2026-10-10T00:00:00.000Z',
    updated_at: '2026-10-10T00:00:00.000Z',
    last_verified_at: '2026-10-20T00:00:00.000Z',
    stages: [
      {
        id: 'stage-2',
        competition_id: '22222222-2222-4222-8222-222222222222',
        name: 'Registrasi Early Bird',
        type: 'registration',
        is_attendance_required: false,
        start_date: '2026-11-01T00:00:00.000Z',
        end_date: '2026-11-25T00:00:00.000Z', // 19.5 days away -> open
        is_free: false,
        price_idr: 50000,
        sort_order: 0,
        ...baseStages,
      },
      {
        id: 'stage-2-final',
        competition_id: '22222222-2222-4222-8222-222222222222',
        name: 'Awarding & Pitching',
        type: 'presentation',
        is_attendance_required: true,
        start_date: '2026-11-20T14:00:00.000Z',
        end_date: '2026-11-20T18:00:00.000Z', // Overlaps stage-1-final!
        is_free: true,
        price_idr: 0,
        sort_order: 1,
        ...baseStages,
      },
    ],
  },
  {
    id: '33333333-3333-4333-8333-333333333333',
    created_by: 'user-1',
    name: 'Find IT 2026',
    slug: 'find-it-2026',
    description: 'Hackathon dan Data Science',
    category: 'hackathon',
    level: 'national',
    organizer: 'UGM',
    website_url: 'https://find-it.id',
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
    competition_audiences: [],
    created_at: '2026-09-01T00:00:00.000Z',
    updated_at: '2026-09-01T00:00:00.000Z',
    last_verified_at: null,
    stages: [
      {
        id: 'stage-3',
        competition_id: '33333333-3333-4333-8333-333333333333',
        name: 'Pendaftaran',
        type: 'registration',
        is_attendance_required: false,
        start_date: '2026-09-10T00:00:00.000Z',
        end_date: '2026-10-01T00:00:00.000Z', // passed -> ended
        is_free: true,
        price_idr: 0,
        sort_order: 0,
        ...baseStages,
      },
    ],
  },
  {
    id: '44444444-4444-4444-8444-444444444444',
    created_by: 'user-1',
    name: 'Arkavidia CTF 2027',
    slug: 'arkavidia-ctf-2027',
    description: 'Capture the flag competition',
    category: 'ctf',
    level: 'national',
    organizer: 'ITB',
    website_url: 'https://arkavidia.id',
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
    competition_audiences: [],
    created_at: '2026-10-20T00:00:00.000Z',
    updated_at: '2026-10-20T00:00:00.000Z',
    last_verified_at: null,
    stages: [
      {
        id: 'stage-4',
        competition_id: '44444444-4444-4444-8444-444444444444',
        name: 'Pendaftaran',
        type: 'registration',
        is_attendance_required: false,
        start_date: '2026-12-01T00:00:00.000Z',
        end_date: '2026-12-25T00:00:00.000Z', // future -> upcoming
        is_free: true,
        price_idr: 0,
        sort_order: 0,
        ...baseStages,
      },
    ],
  },
  {
    id: '55555555-5555-4555-8555-555555555555',
    created_by: 'user-1',
    name: 'Qiskit Fall Fest ITS 2026',
    slug: 'qiskit-fall-fest-its-2026',
    description: 'Kompetisi riset dan algoritma quantum computing untuk mahasiswa se-Indonesia',
    category: 'other',
    level: 'national',
    organizer: 'Institut Teknologi Sepuluh Nopember',
    website_url: 'https://its.ac.id/qiskit',
    guidebook_url: 'https://its.ac.id/qiskit/guide.pdf',
    source_url: 'https://its.ac.id/qiskit/source',
    instagram_url: 'https://instagram.com/qiskit_its',
    linkedin_url: 'https://linkedin.com/company/qiskit-its',
    contact_url: null,
    image_path: null,
    prize_pool_idr: null,
    prize_details: null,
    team_size_min: null,
    team_size_max: null,
    visibility: 'public',
    competition_audiences: [],
    created_at: '2026-10-05T00:00:00.000Z',
    updated_at: '2026-10-05T00:00:00.000Z',
    last_verified_at: '2026-10-25T00:00:00.000Z',
    stages: [
      {
        id: 'stage-qiskit-reg',
        competition_id: '55555555-5555-4555-8555-555555555555',
        name: 'Pendaftaran Peserta',
        type: 'registration',
        is_attendance_required: false,
        start_date: '2026-10-01T00:00:00.000Z',
        end_date: '2026-10-25T00:00:00.000Z', // Ended before 2026-11-05 12:00
        is_free: true,
        price_idr: 0,
        sort_order: 0,
        ...baseStages,
      },
      {
        id: 'stage-qiskit-hack',
        competition_id: '55555555-5555-4555-8555-555555555555',
        name: 'Quantum Hackathon Phase',
        type: 'submission',
        is_attendance_required: false,
        start_date: '2026-11-01T00:00:00.000Z',
        end_date: '2026-11-15T00:00:00.000Z', // Active non-registration -> status is 'ongoing'!
        is_free: true,
        price_idr: 0,
        sort_order: 1,
        ...baseStages,
      },
    ],
  },
  // 16 data science competitions to verify pagination filtering precedes slicing
  ...Array.from({ length: 16 }, (_, i) => {
    const idx = i + 1;
    const pad = idx.toString().padStart(2, '0');
    return {
      id: `99999999-9999-4999-8999-9999999999${pad}`,
      created_by: 'user-1',
      name: `Data Science Challenge ${pad}`,
      slug: `data-science-challenge-${pad}`,
      description: `Kompetisi analisis data dan machine learning ${pad}`,
      category: 'data_science',
      level: 'national',
      organizer: `Penyelenggara Data ${pad}`,
      website_url: `https://data-${pad}.id`,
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
      competition_audiences: [],
      created_at: `2026-10-${pad.padStart(2, '0')}T00:00:00.000Z`,
      updated_at: `2026-10-${pad.padStart(2, '0')}T00:00:00.000Z`,
      last_verified_at: '2026-10-28T00:00:00.000Z',
      stages: [
        {
          id: `stage-ds-${pad}`,
          competition_id: `99999999-9999-4999-8999-9999999999${pad}`,
          name: 'Pendaftaran Terbuka',
          type: 'registration',
          is_attendance_required: false,
          start_date: '2026-11-01T00:00:00.000Z',
          end_date: '2026-11-30T00:00:00.000Z',
          is_free: true,
          price_idr: 0,
          sort_order: 0,
          ...baseStages,
        },
      ],
    };
  }),
];

// User-joined records fixture
const mockUserCompetitions = [
  {
    id: 'uc-1',
    user_id: 'user-alice',
    competition_id: '11111111-1111-4111-8111-111111111111',
    registered_stage_id: 'stage-1',
    fee_paid_idr: 0,
    notes: 'Catatan rahasia Alice untuk Hackvidia',
    joined_at: '2026-11-02T10:00:00.000Z',
  },
  {
    id: 'uc-2',
    user_id: 'user-alice',
    competition_id: '22222222-2222-4222-8222-222222222222',
    registered_stage_id: 'stage-2',
    fee_paid_idr: 50000,
    notes: 'Catatan persiapan tim STACK',
    joined_at: '2026-11-03T10:00:00.000Z',
  },
  {
    id: 'uc-3',
    user_id: 'user-bob',
    competition_id: '44444444-4444-4444-8444-444444444444',
    registered_stage_id: 'stage-4',
    fee_paid_idr: 0,
    notes: 'Catatan pribadi Bob untuk CTF',
    joined_at: '2026-11-04T10:00:00.000Z',
  },
];

let forceDbFailure = false;

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => {
    if (forceDbFailure) {
      throw new ServiceError(500, 'Database query failed');
    }

    return {
      from: (table: string) => {
        let filterField: string | null = null;
        let filterValue: unknown = null;
        const filters: Array<{ field: string; op: string; val: unknown }> = [];

        const builder = {
          select: (_fields: string) => builder,
          order: (_field: string, _opts?: unknown) => builder,
          eq: (field: string, val: unknown) => {
            filterField = field;
            filterValue = val;
            filters.push({ field, op: 'eq', val });
            return builder;
          },
          lte: (field: string, val: unknown) => {
            filters.push({ field, op: 'lte', val });
            return builder;
          },
          gt: (field: string, val: unknown) => {
            filters.push({ field, op: 'gt', val });
            return builder;
          },
          limit: (_n: number) => builder,
          range: async (from: number, to: number) => {
            if (forceDbFailure) {
              return { data: null, error: { message: 'Database query failed' } };
            }
            if (table === 'competitions') {
              let list = [...mockCompetitions];
              if (filterField && filterValue !== null) {
                list = list.filter(
                  (c) => (c as Record<string, unknown>)[filterField!] === filterValue
                );
              }
              const sliced = list.slice(from, to + 1);
              return { data: sliced, error: null };
            }
            return { data: [], error: null };
          },
          maybeSingle: async () => {
            if (forceDbFailure) {
              return { data: null, error: { message: 'Database query failed' } };
            }
            if (table === 'competitions') {
              let item = null;
              if (filterField && filterValue !== null) {
                item =
                  mockCompetitions.find(
                    (c) => (c as Record<string, unknown>)[filterField!] === filterValue
                  ) ?? null;
              }
              return { data: item, error: null };
            }
            return { data: null, error: null };
          },
          then: (resolve: (val: unknown) => void) => {
            if (forceDbFailure) {
              resolve({ data: null, error: { message: 'Database query failed' } });
              return;
            }
            if (table === 'user_competitions') {
              const userIdFilter = filters.find((f) => f.field === 'user_id');
              const userRows = userIdFilter
                ? mockUserCompetitions.filter((uc) => uc.user_id === userIdFilter.val)
                : mockUserCompetitions;

              const data = userRows.map((uc) => {
                const comp = mockCompetitions.find((c) => c.id === uc.competition_id);
                const regStage = comp?.stages.find((s) => s.id === uc.registered_stage_id);
                return {
                  ...uc,
                  competition: comp,
                  registered_stage: regStage,
                };
              });
              resolve({ data, error: null });
              return;
            }

            if (table === 'stages') {
              let allStages = mockCompetitions.flatMap((c) =>
                c.stages.map((s) => ({
                  ...s,
                  competition: {
                    id: c.id,
                    name: c.name,
                    slug: c.slug,
                    category: c.category,
                    level: c.level,
                    organizer: c.organizer,
                  },
                }))
              );

              for (const f of filters) {
                if (f.op === 'eq') {
                  allStages = allStages.filter(
                    (s) => (s as Record<string, unknown>)[f.field] === f.val
                  );
                } else if (f.op === 'lte') {
                  allStages = allStages.filter(
                    (s) =>
                      new Date((s as Record<string, unknown>)[f.field] as string).getTime() <=
                      new Date(f.val as string).getTime()
                  );
                } else if (f.op === 'gt') {
                  allStages = allStages.filter(
                    (s) =>
                      new Date((s as Record<string, unknown>)[f.field] as string).getTime() >
                      new Date(f.val as string).getTime()
                  );
                }
              }

              allStages.sort(
                (a, b) => new Date(a.end_date).getTime() - new Date(b.end_date).getTime()
              );
              resolve({ data: allStages, error: null });
              return;
            }

            resolve({ data: [], error: null });
          },
        };

        return builder;
      },
    };
  }),
}));

describe('AI Chatbot Grounded Context & Retrieval Repair', () => {
  const frozenDate = new Date('2026-11-05T12:00:00.000Z');

  beforeAll(() => {
    vi.useFakeTimers();
    vi.setSystemTime(frozenDate);
  });

  afterAll(() => {
    vi.useRealTimers();
  });

  const dummyOptions: ToolExecutionOptions<Record<string, unknown>> = {
    toolCallId: 'test-call',
    messages: [],
    context: {},
  };

  function assertSyncResult<T>(value: T | AsyncIterable<T>): asserts value is T {
    if (value && typeof value === 'object' && Symbol.asyncIterator in value) {
      throw new Error('Expected plain sync result, got AsyncIterable');
    }
  }

  describe('Dynamic System Prompt (getSystemPrompt)', () => {
    it('embeds real-time WIB date and time accurately', () => {
      const prompt = getSystemPrompt(frozenDate);
      expect(prompt).toContain('Kamis, 5 November 2026, 19:00 WIB');
      expect(prompt).toContain('Waktu Indonesia Barat (WIB / UTC+7)');
    });

    it('contains explicit semantic definitions for all 5 competition statuses', () => {
      const prompt = getSystemPrompt(frozenDate);
      expect(prompt).toContain("'open' (Dibuka)");
      expect(prompt).toContain("'closing_soon' (Segera Ditutup)");
      expect(prompt).toContain("'ongoing' (Sedang Berlangsung)");
      expect(prompt).toContain("'upcoming' (Belum Dibuka)");
      expect(prompt).toContain("'ended' (Selesai)");
    });
  });

  describe('Retrieval & Topic Grounding (Hackathons vs Quantum vs Qiskit)', () => {
    const tools = createChatTools('user-alice');

    it('open hackathon search returns STACK and Hackvidia', async () => {
      const raw = await tools.searchCompetitions.execute!(
        { category: 'hackathon', status: 'registration_open' },
        dummyOptions
      );
      assertSyncResult(raw);

      expect(raw.found).toBe(true);
      const slugs = raw.results.map((r) => r.slug);
      expect(slugs).toContain('hackvidia-2026');
      expect(slugs).toContain('stack-2026');
      expect(slugs).not.toContain('find-it-2026'); // ended
      expect(slugs).not.toContain('qiskit-fall-fest-its-2026'); // other category
    });

    it('quantum + registration_open returns empty', async () => {
      const raw = await tools.searchCompetitions.execute!(
        { query: 'quantum', status: 'registration_open' },
        dummyOptions
      );
      assertSyncResult(raw);

      expect(raw.found).toBe(false);
      expect(raw.count).toBe(0);
      expect(raw.results).toEqual([]);
    });

    it('quantum without status returns Qiskit with ongoing status and no unrelated hackathon', async () => {
      const raw = await tools.searchCompetitions.execute!(
        { query: 'quantum' },
        dummyOptions
      );
      assertSyncResult(raw);

      expect(raw.found).toBe(true);
      expect(raw.results).toHaveLength(1);
      const qiskit = raw.results[0];
      expect(qiskit.slug).toBe('qiskit-fall-fest-its-2026');
      expect(qiskit.status).toBe('ongoing');
      expect(qiskit.is_registration_open).toBe(false);
      expect(qiskit.description).toContain('quantum computing');
      expect(qiskit.url).toBe('/competitions/qiskit-fall-fest-its-2026');
    });

    it('query "quantum ITS" matches across description and name', async () => {
      const raw = await tools.searchCompetitions.execute!(
        { query: 'quantum ITS' },
        dummyOptions
      );
      assertSyncResult(raw);

      expect(raw.found).toBe(true);
      expect(raw.results).toHaveLength(1);
      expect(raw.results[0].slug).toBe('qiskit-fall-fest-its-2026');
    });

    it('returns honest empty result when no match found', async () => {
      const raw = await tools.searchCompetitions.execute!(
        { query: 'astronomi galaksi' },
        dummyOptions
      );
      assertSyncResult(raw);

      expect(raw.found).toBe(false);
      expect(raw.count).toBe(0);
      expect(raw.results).toHaveLength(0);
    });
  });

  describe('Pagination & Filtering Order', () => {
    const tools = createChatTools('user-alice');

    it('paginates 16 matches: page 1 returns 15 with next_offset 15; page 2 returns 1 with next_offset null', async () => {
      // Page 1
      const page1 = await tools.searchCompetitions.execute!(
        { category: 'data_science', offset: 0 },
        dummyOptions
      );
      assertSyncResult(page1);

      expect(page1.found).toBe(true);
      expect(page1.count).toBe(15);
      expect(page1.has_more).toBe(true);
      expect(page1.next_offset).toBe(15);
      expect(page1.results).toHaveLength(15);

      // Page 2
      const page2 = await tools.searchCompetitions.execute!(
        { category: 'data_science', offset: 15 },
        dummyOptions
      );
      assertSyncResult(page2);

      expect(page2.found).toBe(true);
      expect(page2.count).toBe(1);
      expect(page2.has_more).toBe(false);
      expect(page2.next_offset).toBeNull();
      expect(page2.results).toHaveLength(1);

      // Verify no duplicate slugs between page 1 and page 2
      const page1Slugs = new Set(page1.results.map((r) => r.slug));
      const page2Slug = page2.results[0].slug;
      expect(page1Slugs.has(page2Slug)).toBe(false);
    });
  });

  describe('Rich Context & Canonical URLs in Tool Outputs', () => {
    const tools = createChatTools('user-alice');

    it('searchCompetitions includes url, description (truncated 1200), and last_verified_at', async () => {
      const raw = await tools.searchCompetitions.execute!(
        { query: 'hackvidia' },
        dummyOptions
      );
      assertSyncResult(raw);

      expect(raw.results[0].url).toBe('/competitions/hackvidia-2026');
      expect(raw.results[0].description).toBeDefined();
      expect(raw.results[0].last_verified_at).toBe('2026-10-15T00:00:00.000Z');
    });

    it('getCompetitionDetail includes canonical url, source_url, linkedin_url, and last_verified_at', async () => {
      const raw = await tools.getCompetitionDetail.execute!(
        { slug: 'hackvidia-2026' },
        dummyOptions
      );
      assertSyncResult(raw);

      expect(raw.found).toBe(true);
      if (!raw.found) return;

      expect(raw.url).toBe('/competitions/hackvidia-2026');
      expect(raw.source_url).toBe('https://hackvidia.id/source');
      expect(raw.linkedin_url).toBe('https://linkedin.com/company/hackvidia');
      expect(raw.last_verified_at).toBe('2026-10-15T00:00:00.000Z');
    });

    it('getUpcomingDeadlines includes competition_url', async () => {
      const raw = await tools.getUpcomingDeadlines.execute!({ limit: 5 }, dummyOptions);
      assertSyncResult(raw);

      expect(raw.found).toBe(true);
      if (!raw.found) return;

      expect(raw.deadlines.length).toBeGreaterThan(0);
      expect(raw.deadlines[0].competition_url).toBe(
        `/competitions/${encodeURIComponent(raw.deadlines[0].competition_slug)}`
      );
    });
  });

  describe('User Isolation and Conflict Retained Identifiers', () => {
    it('isolates user competitions and includes stages in getMyCompetitions', async () => {
      const aliceTools = createChatTools('user-alice');
      const bobTools = createChatTools('user-bob');
      const emptyTools = createChatTools('user-empty');

      const aliceRes = await aliceTools.getMyCompetitions.execute!({}, dummyOptions);
      assertSyncResult(aliceRes);
      expect(aliceRes.count).toBe(2);
      expect(aliceRes.competitions[0].notes).toContain('Alice');
      expect(aliceRes.competitions[0].stages).toBeDefined();
      expect(aliceRes.competitions[0].stages.length).toBeGreaterThan(0);

      const bobRes = await bobTools.getMyCompetitions.execute!({}, dummyOptions);
      assertSyncResult(bobRes);
      expect(bobRes.count).toBe(1);
      expect(bobRes.competitions[0].notes).toContain('Bob');

      const emptyRes = await emptyTools.getMyCompetitions.execute!({}, dummyOptions);
      assertSyncResult(emptyRes);
      expect(emptyRes.count).toBe(0);
      expect(emptyRes.competitions).toEqual([]);
    });

    it('checkTimeConflicts retains full competition_a and competition_b objects with url', async () => {
      const aliceTools = createChatTools('user-alice');
      const conflictRes = await aliceTools.checkTimeConflicts.execute!({}, dummyOptions);
      assertSyncResult(conflictRes);

      expect(conflictRes.has_conflicts).toBe(true);
      expect(conflictRes.conflicts.length).toBeGreaterThan(0);

      const firstConflict = conflictRes.conflicts[0];
      expect(firstConflict.competition_a).toEqual({
        id: '11111111-1111-4111-8111-111111111111',
        name: 'Hackvidia 2026',
        slug: 'hackvidia-2026',
        url: '/competitions/hackvidia-2026',
      });
      expect(firstConflict.competition_b).toEqual({
        id: '22222222-2222-4222-8222-222222222222',
        name: 'STACK 2026',
        slug: 'stack-2026',
        url: '/competitions/stack-2026',
      });
      expect(firstConflict.stage_a).toBe('Babak Final & Presentasi');
      expect(firstConflict.stage_b).toBe('Awarding & Pitching');
    });
  });

  describe('Schema Input Validation & Rejection', () => {
    const tools = createChatTools('user-alice');

    interface SchemaOwner {
      inputSchema: {
        safeParse: (val: unknown) => { success: boolean };
      };
    }
    const parseSchema = (toolObj: unknown, val: unknown) =>
      (toolObj as SchemaOwner).inputSchema.safeParse(val);

    it('rejects getCompetitionDetail when neither slug nor id provided', () => {
      const parse = parseSchema(tools.getCompetitionDetail, {});
      expect(parse.success).toBe(false);
    });

    it('rejects getCompetitionDetail when both slug and id provided', () => {
      const parse = parseSchema(tools.getCompetitionDetail, {
        slug: 'hackvidia-2026',
        id: '11111111-1111-4111-8111-111111111111',
      });
      expect(parse.success).toBe(false);
    });

    it('rejects getCompetitionDetail with malformed id', () => {
      const parse = parseSchema(tools.getCompetitionDetail, {
        id: 'not-a-uuid',
      });
      expect(parse.success).toBe(false);
    });

    it('rejects getCompetitionDetail with whitespace or empty slug', () => {
      const parse = parseSchema(tools.getCompetitionDetail, {
        slug: '   ',
      });
      expect(parse.success).toBe(false);
    });

    it('rejects searchCompetitions with oversized query', () => {
      const parse = parseSchema(tools.searchCompetitions, {
        query: 'a'.repeat(201),
      });
      expect(parse.success).toBe(false);
    });

    it('rejects getUpcomingDeadlines with non-integer or out-of-range limit', () => {
      const parseZero = parseSchema(tools.getUpcomingDeadlines, {
        limit: 0,
      });
      expect(parseZero.success).toBe(false);

      const parseLarge = parseSchema(tools.getUpcomingDeadlines, {
        limit: 25,
      });
      expect(parseLarge.success).toBe(false);

      const parseFrac = parseSchema(tools.getUpcomingDeadlines, {
        limit: 3.5,
      });
      expect(parseFrac.success).toBe(false);
    });

    it('rejects injected userId in tools schema (strict schema)', () => {
      const parse = parseSchema(tools.getMyCompetitions, {
        userId: 'injected-user',
      });
      expect(parse.success).toBe(false);
    });
  });

  describe('Service Failure Propagation', () => {
    const tools = createChatTools('user-alice');

    it('never reports service error as empty catalog', async () => {
      forceDbFailure = true;
      try {
        await expect(
          tools.searchCompetitions.execute!({ query: 'hackathon' }, dummyOptions)
        ).rejects.toThrow();
      } finally {
        forceDbFailure = false;
      }
    });
  });
});
