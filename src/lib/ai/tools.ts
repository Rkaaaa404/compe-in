import { tool } from 'ai';
import { z } from 'zod';
import {
  searchCompetitions,
  getCompetitionBySlug,
  getCompetitionById,
  getUpcomingDeadlines,
} from '@/lib/services/competitions';
import { getUserCompetitions } from '@/lib/services/user-competitions';
import { checkTimeConflicts } from '@/lib/services/conflicts';
import { createAgentTools, type ChatAttachment } from '@/lib/ai/agent-tools';
import { INACTIVE_STATUSES } from '@/lib/utils/weekly-plan';
import {
  STATUS_LABELS,
  FOLLOW_STATUS_LABELS,
  type CompetitionCategory,
  type CompetitionLevel,
  type CompetitionStatus,
} from '@/types';

function formatStatusLabel(status: CompetitionStatus): string {
  if (status === 'closing_soon') {
    return 'Segera Ditutup (Pendaftaran Masih Aktif)';
  }
  return STATUS_LABELS[status] ?? status;
}

/**
 * Creates the chat assistant's tools: 5 read-only catalog/schedule tools plus the
 * agentic tools (action proposals, smart import, planner, recommendations,
 * guidebook Q&A, team overview). User ID comes strictly from the server session.
 */
export function createChatTools(userId: string, attachment?: ChatAttachment | null) {
  return {
    ...createAgentTools(userId, attachment),
    // 1. Search Competitions Tool
    searchCompetitions: tool({
      description:
        'Mencari daftar kompetisi/lomba yang tersedia di database berdasarkan kata kunci pencarian/topik, kategori (hackathon, ctf, business_case, ui_ux, data_science, bootcamp, other), tingkat (national/international), status, opsi gratis, atau paginasi.',
      inputSchema: z
        .object({
          query: z
            .string()
            .trim()
            .min(1)
            .max(200)
            .optional()
            .describe('Kata kunci nama lomba, topik spesifik (misal: quantum, AI, IoT), atau penyelenggara'),
          category: z
            .enum(['hackathon', 'ctf', 'business_case', 'ui_ux', 'data_science', 'bootcamp', 'other'])
            .optional()
            .describe('Kategori kompetisi'),
          level: z
            .enum(['national', 'international'])
            .optional()
            .describe('Tingkat kompetisi: national atau international'),
          status: z
            .enum(['upcoming', 'open', 'closing_soon', 'ongoing', 'ended', 'unscheduled', 'registration_open'])
            .optional()
            .describe(
              'Status kompetisi: gunakan "registration_open" untuk mencari semua lomba yang pendaftarannya masih aktif (gabungan open dan closing_soon). Atau gunakan status spesifik: upcoming (belum dibuka), open (dibuka > 7 hari), closing_soon (segera ditutup <= 7 hari tapi MASIH BISA DAFTAR), ongoing, ended, atau unscheduled (jadwal belum lengkap)'
            ),
          isFree: z
            .boolean()
            .optional()
            .describe('True jika hanya mencari yang pendaftarannya gratis'),
          offset: z
            .number()
            .int()
            .min(0)
            .default(0)
            .optional()
            .describe('Offset paginasi data (default 0)'),
        })
        .strict(),
      execute: async ({ query, category, level, status, isFree, offset = 0 }) => {
        const effectiveOffset = offset ?? 0;
        const isRegistrationOpenQuery = status === 'registration_open';
        // Fetch 16 items to determine has_more for page size 15
        const fetched = await searchCompetitions({
          query,
          category: category as CompetitionCategory,
          level: level as CompetitionLevel,
          status: status as CompetitionStatus | 'registration_open',
          isFree,
          sortBy: isRegistrationOpenQuery ? 'deadline' : undefined,
          limit: 16,
          offset: effectiveOffset,
        });

        const hasMore = fetched.length > 15;
        const pageItems = fetched.slice(0, 15);
        const nextOffset = hasMore ? effectiveOffset + 15 : null;

        return {
          found: pageItems.length > 0,
          count: pageItems.length,
          has_more: hasMore,
          next_offset: nextOffset,
          results: pageItems.map((c) => ({
            id: c.id,
            name: c.name,
            slug: c.slug,
            url: `/competitions/${encodeURIComponent(c.slug)}`,
            category: c.category,
            level: c.level,
            organizer: c.organizer,
            description: c.description ? c.description.slice(0, 1200) : null,
            status: c.status,
            status_label: formatStatusLabel(c.status),
            is_registration_open: c.status === 'open' || c.status === 'closing_soon',
            nearest_stage_name: c.nearest_stage_name,
            nearest_deadline: c.nearest_deadline,
            days_remaining: c.days_remaining,
            is_free: c.is_free,
            min_price_idr: c.min_price_idr,
            prize_pool_idr: c.prize_pool_idr,
            prize_details: c.prize_details,
            team_size_min: c.team_size_min,
            team_size_max: c.team_size_max,
            visibility: c.visibility,
            last_verified_at: c.last_verified_at,
          })),
        };
      },
    }),

    // 2. Get Competition Detail Tool
    getCompetitionDetail: tool({
      description:
        'Mengambil informasi lengkap dan terperinci mengenai suatu kompetisi, termasuk seluruh tahapan (registrasi, pengumpulan berkas, webinar, babak final), rincian biaya tiap gelombang, tautan website resmi, dan buku panduan.',
      inputSchema: z
        .object({
          slug: z
            .string()
            .trim()
            .min(1)
            .max(200)
            .optional()
            .describe('Slug URL kompetisi (misal: gemastik-xix-2026)'),
          id: z
            .string()
            .uuid()
            .optional()
            .describe('ID UUID kompetisi jika diketahui'),
        })
        .strict()
        .refine(
          (data) => (data.slug !== undefined) !== (data.id !== undefined),
          { message: 'Harus menyertakan tepat satu dari slug atau id (bukan keduanya atau tidak ada).' }
        ),
      execute: async ({ slug, id }) => {
        let competition = null;
        if (slug) {
          competition = await getCompetitionBySlug(slug.trim());
        } else if (id) {
          competition = await getCompetitionById(id);
        }

        if (!competition) {
          return { found: false as const, message: 'Kompetisi tidak ditemukan.' };
        }

        return {
          found: true as const,
          id: competition.id,
          name: competition.name,
          slug: competition.slug,
          url: `/competitions/${encodeURIComponent(competition.slug)}`,
          organizer: competition.organizer,
          category: competition.category,
          level: competition.level,
          description: competition.description,
          status: competition.status,
          status_label: formatStatusLabel(competition.status),
          is_registration_open:
            competition.status === 'open' || competition.status === 'closing_soon',
          website_url: competition.website_url,
          guidebook_url: competition.guidebook_url,
          source_url: competition.source_url,
          instagram_url: competition.instagram_url,
          linkedin_url: competition.linkedin_url,
          contact_url: competition.contact_url,
          last_verified_at: competition.last_verified_at,
          prize_pool_idr: competition.prize_pool_idr,
          prize_details: competition.prize_details,
          team_size_min: competition.team_size_min,
          team_size_max: competition.team_size_max,
          visibility: competition.visibility,
          stages: competition.stages.map((s) => ({
            id: s.id,
            name: s.name,
            type: s.type,
            is_attendance_required: s.is_attendance_required,
            start_date: s.start_date,
            end_date: s.end_date,
            is_free: s.is_free,
            price_idr: s.price_idr,
            price_note: s.price_note,
          })),
        };
      },
    }),

    // 3. Get My Competitions Tool
    getMyCompetitions: tool({
      description:
        'Melihat seluruh daftar kompetisi yang diikuti pengguna beserta status progres pribadi, babak aktif, tahapan, biaya, dan catatan. Lomba dengan is_active=false (juara, tidak lolos, mundur) sudah selesai bagi pengguna: jangan dijadikan tugas atau agenda. JANGAN gunakan tool ini untuk pertanyaan jadwal/agenda/prioritas minggu ini; gunakan getWeeklyPlan.',
      inputSchema: z.object({}).strict(),
      execute: async () => {
        const joined = await getUserCompetitions(userId);
        if (joined.length === 0) {
          return {
            authenticated: true,
            count: 0,
            message: 'Pengguna belum mengikuti kompetisi apa pun.',
            competitions: [],
          };
        }

        return {
          authenticated: true,
          count: joined.length,
          competitions: joined.map((j) => ({
            id: j.competition.id,
            name: j.competition.name,
            slug: j.competition.slug,
            url: `/competitions/${encodeURIComponent(j.competition.slug)}`,
            category: j.competition.category,
            status: j.competition.status,
            registered_stage: j.registered_stage?.name || 'Umum',
            progress_status: FOLLOW_STATUS_LABELS[j.user_competition.progress_status] ?? j.user_competition.progress_status,
            progress_status_code: j.user_competition.progress_status,
            is_active: !INACTIVE_STATUSES.includes(j.user_competition.progress_status),
            current_stage: j.current_stage?.name ?? null,
            fee_paid_idr: j.user_competition.fee_paid_idr,
            notes: j.user_competition.notes,
            joined_at: j.user_competition.joined_at,
            stages_count: j.stages.length,
            stages: j.stages.map((s) => ({
              id: s.id,
              name: s.name,
              type: s.type,
              start_date: s.start_date,
              end_date: s.end_date,
              is_attendance_required: s.is_attendance_required,
              is_free: s.is_free,
              price_idr: s.price_idr,
              price_note: s.price_note,
            })),
          })),
        };
      },
    }),

    // 4. Check Time Conflicts Tool
    checkTimeConflicts: tool({
      description:
        'Memeriksa apakah terdapat bentrok waktu (overlapping schedule) pada tahapan wajib hadir (attendance required seperti final, presentasi, seminar) antara kompetisi-kompetisi yang diikuti pengguna. Bisa juga mengecek apakah ada bentrok dengan kompetisi baru sebelum diikuti.',
      inputSchema: z
        .object({
          newCompetitionId: z
            .string()
            .uuid()
            .optional()
            .describe('ID UUID kompetisi baru yang ingin diuji sebelum pengguna memutuskan mendaftar'),
        })
        .strict(),
      execute: async ({ newCompetitionId }) => {
        const result = await checkTimeConflicts(userId, newCompetitionId);
        return {
          authenticated: true,
          has_conflicts: result.has_conflicts,
          conflicts_count: result.conflicts.length,
          conflicts: result.conflicts.map((c) => ({
            competition_a: {
              id: c.competition_a.id,
              name: c.competition_a.name,
              slug: c.competition_a.slug,
              url: `/competitions/${encodeURIComponent(c.competition_a.slug)}`,
            },
            stage_a: c.stage_a.name,
            competition_b: {
              id: c.competition_b.id,
              name: c.competition_b.name,
              slug: c.competition_b.slug,
              url: `/competitions/${encodeURIComponent(c.competition_b.slug)}`,
            },
            stage_b: c.stage_b.name,
            overlap_start: c.overlap_start,
            overlap_end: c.overlap_end,
          })),
        };
      },
    }),

    // 5. Get Upcoming Deadlines Tool
    getUpcomingDeadlines: tool({
      description:
        'Mengambil daftar batas waktu pendaftaran (deadlines) kompetisi terdekat yang masih dibuka saat ini di platform Compe-In.',
      inputSchema: z
        .object({
          limit: z
            .number()
            .int()
            .min(1)
            .max(20)
            .default(5)
            .optional()
            .describe('Jumlah batas waktu yang ingin ditampilkan (integer 1-20, default 5)'),
        })
        .strict(),
      execute: async ({ limit = 5 }) => {
        const deadlines = await getUpcomingDeadlines(limit ?? 5);
        if (deadlines.length === 0) {
          return {
            found: false as const,
            message: 'Saat ini belum ada batas waktu pendaftaran dalam waktu dekat.',
            deadlines: [],
          };
        }

        return {
          found: true as const,
          deadlines: deadlines.map((d) => ({
            competition_name: d.competition.name,
            competition_slug: d.competition.slug,
            competition_url: `/competitions/${encodeURIComponent(d.competition.slug)}`,
            stage_name: d.stage.name,
            deadline: d.stage.end_date,
            days_remaining: d.days_remaining,
            is_free: d.stage.is_free,
            price_idr: d.stage.price_idr,
          })),
        };
      },
    }),
  };
}
