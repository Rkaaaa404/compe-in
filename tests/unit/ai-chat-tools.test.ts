import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import type { ToolExecutionOptions } from 'ai';
import { getSystemPrompt, SYSTEM_PROMPT } from '@/lib/ai/provider';
import { searchCompetitions } from '@/lib/services/competitions';
import { createChatTools } from '@/lib/ai/tools';

const mockCompetitions = [
  {
    id: 'comp-1',
    created_by: 'user-1',
    name: 'Hackvidia 2026',
    slug: 'hackvidia-2026',
    description: 'Hackathon mahasiswa nasional',
    category: 'hackathon',
    level: 'national',
    organizer: 'Universitas Bina Nusantara',
    website_url: 'https://hackvidia.id',
    guidebook_url: 'https://hackvidia.id/guidebook.pdf',
    source_url: null,
    instagram_url: 'https://instagram.com/hackvidia',
    linkedin_url: null,
    contact_url: null,
    image_path: null,
    created_at: '2026-10-01T00:00:00.000Z',
    updated_at: '2026-10-01T00:00:00.000Z',
    last_verified_at: '2026-10-15T00:00:00.000Z',
    stages: [
      {
        id: 'stage-1',
        competition_id: 'comp-1',
        name: 'Pendaftaran Batch 1',
        type: 'registration',
        is_attendance_required: false,
        start_date: '2026-11-01T00:00:00.000Z',
        end_date: '2026-11-09T00:00:00.000Z', // 3.5 days away from 2026-11-05 12:00 -> closing_soon
        is_free: true,
        price_idr: 0,
        price_note: null,
        sort_order: 0,
        created_at: '2026-10-01T00:00:00.000Z',
      },
    ],
  },
  {
    id: 'comp-2',
    created_by: 'user-1',
    name: 'STACK 2026',
    slug: 'stack-2026',
    description: 'Software and application competition',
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
    created_at: '2026-10-10T00:00:00.000Z',
    updated_at: '2026-10-10T00:00:00.000Z',
    last_verified_at: '2026-10-20T00:00:00.000Z',
    stages: [
      {
        id: 'stage-2',
        competition_id: 'comp-2',
        name: 'Registrasi Early Bird',
        type: 'registration',
        is_attendance_required: false,
        start_date: '2026-11-01T00:00:00.000Z',
        end_date: '2026-11-25T00:00:00.000Z', // 19.5 days away -> open
        is_free: false,
        price_idr: 50000,
        price_note: 'Early bird ticket',
        sort_order: 0,
        created_at: '2026-10-10T00:00:00.000Z',
      },
    ],
  },
  {
    id: 'comp-3',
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
    created_at: '2026-09-01T00:00:00.000Z',
    updated_at: '2026-09-01T00:00:00.000Z',
    last_verified_at: null,
    stages: [
      {
        id: 'stage-3',
        competition_id: 'comp-3',
        name: 'Pendaftaran',
        type: 'registration',
        is_attendance_required: false,
        start_date: '2026-09-10T00:00:00.000Z',
        end_date: '2026-10-01T00:00:00.000Z', // passed -> ended
        is_free: true,
        price_idr: 0,
        price_note: null,
        sort_order: 0,
        created_at: '2026-09-01T00:00:00.000Z',
      },
    ],
  },
  {
    id: 'comp-4',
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
    created_at: '2026-10-20T00:00:00.000Z',
    updated_at: '2026-10-20T00:00:00.000Z',
    last_verified_at: null,
    stages: [
      {
        id: 'stage-4',
        competition_id: 'comp-4',
        name: 'Pendaftaran',
        type: 'registration',
        is_attendance_required: false,
        start_date: '2026-12-01T00:00:00.000Z',
        end_date: '2026-12-25T00:00:00.000Z', // future -> upcoming
        is_free: true,
        price_idr: 0,
        price_note: null,
        sort_order: 0,
        created_at: '2026-10-20T00:00:00.000Z',
      },
    ],
  },
];

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    from: (_table: string) => {
      let filterField: string | null = null;
      let filterValue: unknown = null;

      const builder = {
        select: (_fields: string) => builder,
        order: (_field: string, _opts?: unknown) => builder,
        eq: (field: string, val: unknown) => {
          filterField = field;
          filterValue = val;
          return builder;
        },
        range: async (from: number, to: number) => {
          let list = mockCompetitions;
          if (filterField && filterValue !== null) {
            list = list.filter((c) => (c as Record<string, unknown>)[filterField!] === filterValue);
          }
          const sliced = list.slice(from, to + 1);
          return { data: sliced, error: null };
        },
        maybeSingle: async () => {
          let item = null;
          if (filterField && filterValue !== null) {
            item = mockCompetitions.find((c) => (c as Record<string, unknown>)[filterField!] === filterValue) ?? null;
          }
          return { data: item, error: null };
        },
      };

      return builder;
    },
  })),
}));

describe('AI Chatbot Context & Tools Refinement', () => {
  const frozenDate = new Date('2026-11-05T12:00:00.000Z');

  beforeAll(() => {
    vi.useFakeTimers();
    vi.setSystemTime(frozenDate);
  });

  afterAll(() => {
    vi.useRealTimers();
  });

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

    it('instructs that closing_soon competitions are actively open and must be recommended', () => {
      const prompt = getSystemPrompt(frozenDate);
      expect(prompt).toMatch(/closing_soon.*MASIH AKTIF DIBUKA/i);
      expect(prompt).toContain("status: 'registration_open'");
    });

    it('instructs not to apply status filters when querying by competition name', () => {
      const prompt = getSystemPrompt(frozenDate);
      expect(prompt).toContain('JANGAN PERNAH menyertakan filter status pada pemanggilan tool');
    });

    it('maintains backward compatibility with SYSTEM_PROMPT export', () => {
      expect(typeof SYSTEM_PROMPT).toBe('string');
      expect(SYSTEM_PROMPT.length).toBeGreaterThan(100);
    });
  });

  describe('Search Service composite status filtering', () => {
    it('returns both open and closing_soon competitions when status is registration_open', async () => {
      const results = await searchCompetitions({
        status: 'registration_open',
      });

      const slugs = results.map((r) => r.slug);
      expect(slugs).toContain('hackvidia-2026'); // closing_soon
      expect(slugs).toContain('stack-2026'); // open
      expect(slugs).not.toContain('find-it-2026'); // ended
      expect(slugs).not.toContain('arkavidia-ctf-2027'); // upcoming
    });

    it('sorts by deadline correctly when sortBy is deadline', async () => {
      const results = await searchCompetitions({
        status: 'registration_open',
        sortBy: 'deadline',
      });

      expect(results[0].slug).toBe('hackvidia-2026'); // deadline Nov 9
      expect(results[1].slug).toBe('stack-2026'); // deadline Nov 25
    });

    it('filters strictly by individual status when exact status is specified', async () => {
      const openOnly = await searchCompetitions({ status: 'open' });
      expect(openOnly.map((r) => r.slug)).toEqual(['stack-2026']);

      const closingOnly = await searchCompetitions({ status: 'closing_soon' });
      expect(closingOnly.map((r) => r.slug)).toEqual(['hackvidia-2026']);
    });
  });

  describe('AI Chat Tools Execution & Output Enrichment', () => {
    const tools = createChatTools('test-user-id');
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

    it('searchCompetitions tool returns enriched metadata (status_label, is_registration_open)', async () => {
      expect(tools.searchCompetitions.execute).toBeDefined();
      const raw = await tools.searchCompetitions.execute!(
        { status: 'registration_open' },
        dummyOptions
      );
      assertSyncResult(raw);

      expect(raw.found).toBe(true);
      if (!raw.found) return;

      expect(raw.count).toBe(2);

      const hackvidia = raw.results.find((c) => c.slug === 'hackvidia-2026');
      expect(hackvidia).toBeDefined();
      expect(hackvidia?.status).toBe('closing_soon');
      expect(hackvidia?.status_label).toBe('Segera Ditutup (Pendaftaran Masih Aktif)');
      expect(hackvidia?.is_registration_open).toBe(true);
      expect(hackvidia?.nearest_stage_name).toBe('Pendaftaran Batch 1');
      expect(hackvidia?.days_remaining).toBe(4);

      const stack = raw.results.find((c) => c.slug === 'stack-2026');
      expect(stack).toBeDefined();
      expect(stack?.status).toBe('open');
      expect(stack?.status_label).toBe('Dibuka');
      expect(stack?.is_registration_open).toBe(true);
      expect(stack?.nearest_stage_name).toBe('Registrasi Early Bird');
      expect(stack?.days_remaining).toBe(20);
    });

    it('searchCompetitions tool finds competition by query without status filter', async () => {
      expect(tools.searchCompetitions.execute).toBeDefined();
      const raw = await tools.searchCompetitions.execute!(
        { query: 'hackvidia' },
        dummyOptions
      );
      assertSyncResult(raw);

      expect(raw.found).toBe(true);
      if (!raw.found) return;

      expect(raw.results).toHaveLength(1);
      expect(raw.results[0].slug).toBe('hackvidia-2026');
      expect(raw.results[0].is_registration_open).toBe(true);
      expect(raw.results[0].status).toBe('closing_soon');
    });

    it('recommendCompetitions tool defaults to registration_open and excludes ended competitions', async () => {
      expect(tools.recommendCompetitions.execute).toBeDefined();
      const raw = await tools.recommendCompetitions.execute!(
        { interest: 'hackathon', onlyOpenRegistration: true },
        dummyOptions
      );
      assertSyncResult(raw);

      expect(raw.categoryMatched).toBe('hackathon');
      const recSlugs = raw.recommendations.map((r) => r.slug);
      expect(recSlugs).toContain('hackvidia-2026');
      expect(recSlugs).toContain('stack-2026');
      expect(recSlugs).not.toContain('find-it-2026');

      const hackvidia = raw.recommendations.find((r) => r.slug === 'hackvidia-2026');
      expect(hackvidia).toBeDefined();
      expect(hackvidia?.is_registration_open).toBe(true);
      expect(hackvidia?.status_label).toBe('Segera Ditutup (Pendaftaran Masih Aktif)');
      expect(hackvidia?.nearest_stage_name).toBe('Pendaftaran Batch 1');
      expect(hackvidia?.nearest_deadline).toBe('2026-11-09T00:00:00.000Z');
    });

    it('getCompetitionDetail tool returns status_label and is_registration_open alongside stages', async () => {
      expect(tools.getCompetitionDetail.execute).toBeDefined();
      const raw = await tools.getCompetitionDetail.execute!(
        { slug: 'hackvidia-2026' },
        dummyOptions
      );
      assertSyncResult(raw);

      expect(raw.found).toBe(true);
      if (!raw.found) return;

      expect(raw.status).toBe('closing_soon');
      expect(raw.status_label).toBe('Segera Ditutup (Pendaftaran Masih Aktif)');
      expect(raw.is_registration_open).toBe(true);
      expect(raw.stages).toHaveLength(1);
      expect(raw.stages[0].name).toBe('Pendaftaran Batch 1');
    });
  });
});
