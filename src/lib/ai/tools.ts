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
import {
  STATUS_LABELS,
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
 * Creates the 6 AI tools available to the Chatbot.
 * User ID is passed from the server session to scope user-specific data.
 */
export function createChatTools(userId?: string | null) {
  return {
    // 1. Search Competitions Tool
    searchCompetitions: tool({
      description:
        'Mencari daftar kompetisi/lomba yang tersedia di database berdasarkan kata kunci pencarian, kategori (hackathon, ctf, business_case, ui_ux, data_science, other), tingkat (national/international), status, atau opsi gratis.',
      inputSchema: z.object({
        query: z.string().optional().describe('Kata kunci nama lomba, bidang, atau teknologi'),
        category: z
          .enum(['hackathon', 'ctf', 'business_case', 'ui_ux', 'data_science', 'other'])
          .optional()
          .describe('Kategori kompetisi'),
        level: z
          .enum(['national', 'international'])
          .optional()
          .describe('Tingkat kompetisi: national atau international'),
        status: z
          .enum(['upcoming', 'open', 'closing_soon', 'ongoing', 'ended', 'registration_open'])
          .optional()
          .describe(
            'Status kompetisi: gunakan "registration_open" untuk mencari semua lomba yang pendaftarannya masih aktif (gabungan open dan closing_soon). Atau gunakan status spesifik: upcoming (belum dibuka), open (dibuka > 7 hari), closing_soon (segera ditutup <= 7 hari tapi MASIH BISA DAFTAR), ongoing, atau ended'
          ),
        isFree: z.boolean().optional().describe('True jika hanya mencari yang pendaftarannya gratis'),
      }),
      execute: async ({ query, category, level, status, isFree }) => {
        const results = await searchCompetitions({
          query,
          category: category as CompetitionCategory,
          level: level as CompetitionLevel,
          status: status as CompetitionStatus | 'registration_open',
          isFree,
          limit: 15,
        });

        if (results.length === 0) {
          return {
            found: false as const,
            message: 'Tidak ada kompetisi yang cocok dengan kriteria pencarian tersebut.',
            results: [],
          };
        }

        return {
          found: true as const,
          count: results.length,
          results: results.map((c) => ({
            id: c.id,
            name: c.name,
            slug: c.slug,
            category: c.category,
            level: c.level,
            organizer: c.organizer,
            status: c.status,
            status_label: formatStatusLabel(c.status),
            is_registration_open: c.status === 'open' || c.status === 'closing_soon',
            nearest_stage_name: c.nearest_stage_name,
            nearest_deadline: c.nearest_deadline,
            days_remaining: c.days_remaining,
            is_free: c.is_free,
            min_price_idr: c.min_price_idr,
          })),
        };
      },
    }),

    // 2. Get Competition Detail Tool
    getCompetitionDetail: tool({
      description:
        'Mengambil informasi lengkap dan terperinci mengenai suatu kompetisi, termasuk seluruh tahapan (registrasi, pengumpulan berkas, webinar, babak final), rincian biaya tiap gelombang, tautan website resmi, dan buku panduan.',
      inputSchema: z.object({
        slug: z.string().optional().describe('Slug URL kompetisi (misal: gemastik-xix-2026)'),
        id: z.string().optional().describe('ID UUID kompetisi jika diketahui'),
      }),
      execute: async ({ slug, id }) => {
        let competition = null;
        if (slug) {
          competition = await getCompetitionBySlug(slug);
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
          instagram_url: competition.instagram_url,
          contact_url: competition.contact_url,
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
        'Melihat seluruh daftar kompetisi yang sedang diikuti oleh pengguna yang sedang aktif/login, beserta batch yang didaftarkan, biaya yang dibayar, dan catatan pribadinya.',
      inputSchema: z.object({}),
      execute: async () => {
        if (!userId) {
          return {
            authenticated: false,
            message:
              'Pengguna belum login. Arahkan pengguna untuk masuk dengan tombol login agar dapat melihat kompetisi yang diikutinya.',
            competitions: [],
          };
        }

        const joined = await getUserCompetitions(userId);
        if (joined.length === 0) {
          return {
            authenticated: true,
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
            category: j.competition.category,
            status: j.competition.status,
            registered_stage: j.registered_stage?.name || 'Umum',
            fee_paid_idr: j.user_competition.fee_paid_idr,
            notes: j.user_competition.notes,
            joined_at: j.user_competition.joined_at,
            stages_count: j.stages.length,
          })),
        };
      },
    }),

    // 4. Check Time Conflicts Tool
    checkTimeConflicts: tool({
      description:
        'Memeriksa apakah terdapat bentrok waktu (overlapping schedule) pada tahapan wajib hadir (attendance required seperti final, presentasi, seminar) antara kompetisi-kompetisi yang diikuti pengguna. Bisa juga mengecek apakah ada bentrok dengan kompetisi baru sebelum diikuti.',
      inputSchema: z.object({
        newCompetitionId: z
          .string()
          .optional()
          .describe('ID kompetisi baru yang ingin diuji sebelum pengguna memutuskan mendaftar'),
      }),
      execute: async ({ newCompetitionId }) => {
        if (!userId) {
          return {
            authenticated: false,
            message:
              'Pengguna belum login. Untuk memeriksa bentrok jadwal pribadi, pengguna harus login terlebih dahulu.',
          };
        }

        const result = await checkTimeConflicts(userId, newCompetitionId);
        return {
          authenticated: true,
          has_conflicts: result.has_conflicts,
          conflicts_count: result.conflicts.length,
          conflicts: result.conflicts.map((c) => ({
            competition_a: c.competition_a.name,
            stage_a: c.stage_a.name,
            competition_b: c.competition_b.name,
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
      inputSchema: z.object({
        limit: z
          .number()
          .optional()
          .describe('Jumlah batas waktu yang ingin ditampilkan, default 5'),
      }),
      execute: async ({ limit = 5 }) => {
        const deadlines = await getUpcomingDeadlines(limit);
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
            stage_name: d.stage.name,
            deadline: d.stage.end_date,
            days_remaining: d.days_remaining,
            is_free: d.stage.is_free,
            price_idr: d.stage.price_idr,
          })),
        };
      },
    }),

    // 6. Recommend Competitions Tool
    recommendCompetitions: tool({
      description:
        'Memberikan rekomendasi lomba/kompetisi yang paling cocok berdasarkan minat, latar belakang keahlian, atau preferensi pengguna.',
      inputSchema: z.object({
        interest: z
          .string()
          .describe('Topik minat (misal: "keamanan siber / CTF", "desain UI/UX", "AI machine learning", "pemula", "web dev")'),
        isFreeOnly: z
          .boolean()
          .optional()
          .describe('True jika pengguna hanya ingin lomba yang gratis pendaftarannya'),
        onlyOpenRegistration: z
          .boolean()
          .optional()
          .default(true)
          .describe(
            'True jika hanya merekomendasikan lomba yang pendaftarannya masih aktif (open / closing_soon). Default: true'
          ),
      }),
      execute: async ({ interest, isFreeOnly, onlyOpenRegistration = true }) => {
        // Map common keywords to category
        let category: CompetitionCategory | undefined;
        const lower = interest.toLowerCase();
        if (lower.includes('ctf') || lower.includes('security') || lower.includes('cyber')) {
          category = 'ctf';
        } else if (lower.includes('hackathon') || lower.includes('software') || lower.includes('coding')) {
          category = 'hackathon';
        } else if (lower.includes('ui') || lower.includes('ux') || lower.includes('design') || lower.includes('desain')) {
          category = 'ui_ux';
        } else if (lower.includes('business') || lower.includes('bisnis') || lower.includes('case')) {
          category = 'business_case';
        } else if (lower.includes('data') || lower.includes('ai') || lower.includes('machine learning')) {
          category = 'data_science';
        }

        const results = await searchCompetitions({
          category,
          status: onlyOpenRegistration ? 'registration_open' : undefined,
          isFree: isFreeOnly,
          limit: 10,
        });

        const activeResults = results.filter((c) => c.status !== 'ended');

        return {
          interest,
          categoryMatched: category || 'all',
          recommendations: activeResults.map((c) => ({
            name: c.name,
            slug: c.slug,
            category: c.category,
            level: c.level,
            organizer: c.organizer,
            status: c.status,
            status_label: formatStatusLabel(c.status),
            is_registration_open: c.status === 'open' || c.status === 'closing_soon',
            nearest_stage_name: c.nearest_stage_name,
            nearest_deadline: c.nearest_deadline,
            is_free: c.is_free,
            days_remaining: c.days_remaining,
          })),
        };
      },
    }),
  };
}
