import { tool } from 'ai';
import { z } from 'zod';
import {
  searchCompetitions,
  getCompetitionBySlug,
  getCompetitionById,
  getAllCompetitionsWithStages,
} from '@/lib/services/competitions';
import { getUserCompetitions } from '@/lib/services/user-competitions';
import { computeTimeConflicts } from '@/lib/services/conflicts';
import { getTelegramLinkStatus } from '@/lib/services/telegram';
import { listMyWorkspaces } from '@/lib/services/workspaces';
import { listHubsForWorkspace, getHub } from '@/lib/services/link-hubs';
import { fetchSourceText } from '@/lib/ai/fetch-source';
import { extractCompetition } from '@/lib/ai/extract';
import { answerFromGuidebook } from '@/lib/ai/guidebook';
import { chatActionSchema, type ChatAction } from '@/lib/ai/actions';
import { buildWeeklyPlan } from '@/lib/utils/weekly-plan';
import { recommendCompetitions } from '@/lib/utils/recommend';
import { linkUrlSchema } from '@/lib/validators/link-hubs';
import { LINK_HUB_CATEGORIES } from '@/types/link-hubs';
import {
  FOLLOW_STATUSES,
  FOLLOW_STATUS_LABELS,
  CATEGORY_LABELS,
  type CompetitionWithStages,
  type JoinedCompetition,
} from '@/types';
import { daysUntil } from '@/lib/utils/dates';

export interface ChatAttachment {
  dataUrl: string;
  mediaType: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const competitionRefSchema = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .describe('Slug, ID, atau nama kompetisi');

const CARD_NOTE =
  'Kartu konfirmasi sudah ditampilkan ke pengguna. Data BELUM berubah sampai pengguna menekan Konfirmasi. Jangan mengaku aksi sudah dijalankan.';

function proposal(action: ChatAction, extra: Record<string, unknown> = {}) {
  return { ok: true as const, action: chatActionSchema.parse(action), note: CARD_NOTE, ...extra };
}

function fail(message: string, extra: Record<string, unknown> = {}) {
  return { ok: false as const, message, ...extra };
}

const norm = (s: string) => s.trim().toLowerCase();

/** Resolves a slug, id or name to one catalog competition the user can see. */
async function resolveCompetition(
  ref: string
): Promise<{ competition: CompetitionWithStages } | { error: string; candidates?: unknown[] }> {
  const direct = UUID_RE.test(ref) ? await getCompetitionById(ref) : await getCompetitionBySlug(ref);
  if (direct) return { competition: direct };

  const matches = await searchCompetitions({ query: ref, limit: 6 });
  const exact = matches.find((c) => norm(c.name) === norm(ref));
  const pick = exact ?? (matches.length === 1 ? matches[0] : null);
  if (pick) {
    const full = await getCompetitionById(pick.id);
    if (full) return { competition: full };
  }
  if (matches.length === 0) return { error: `Kompetisi "${ref}" tidak ditemukan di katalog.` };
  return {
    error: 'Nama kompetisi ambigu. Tanyakan pengguna yang mana, lalu panggil ulang dengan slug.',
    candidates: matches.map((c) => ({ name: c.name, slug: c.slug })),
  };
}

/** Finds a competition among the ones the user follows. */
function findJoined(joined: JoinedCompetition[], ref: string): JoinedCompetition[] {
  const r = norm(ref);
  const exact = joined.filter(
    (j) => j.competition.id === ref || norm(j.competition.slug) === r || norm(j.competition.name) === r
  );
  if (exact.length > 0) return exact;
  return joined.filter((j) => norm(j.competition.name).includes(r) || norm(j.competition.slug).includes(r));
}

function competitionRef(c: { id: string; name: string; slug: string }) {
  return { competitionId: c.id, competitionName: c.name, competitionSlug: c.slug };
}

/**
 * Agentic tools: write proposals (rendered as confirmation cards), smart import,
 * weekly planning, recommendations, guidebook Q&A and team overview. All data
 * access uses the signed-in user's session (RLS); no tool writes to the database.
 */
export function createAgentTools(userId: string, attachment?: ChatAttachment | null) {
  const joinedOnce = (() => {
    let p: Promise<JoinedCompetition[]> | null = null;
    return () => (p ??= getUserCompetitions(userId));
  })();

  const resolveJoined = async (ref: string) => {
    const matches = findJoined(await joinedOnce(), ref);
    if (matches.length === 1) return { joined: matches[0] };
    if (matches.length === 0) return { error: `Pengguna tidak mengikuti kompetisi "${ref}".` };
    return {
      error: 'Ada beberapa kompetisi yang cocok. Tanyakan pengguna yang mana.',
      candidates: matches.map((j) => ({ name: j.competition.name, slug: j.competition.slug })),
    };
  };

  const tools = {
    proposeFollow: tool({
      description:
        'Mengusulkan agar pengguna MENGIKUTI (follow) sebuah kompetisi. Menampilkan kartu konfirmasi; tidak mengubah data sebelum pengguna menekan Konfirmasi.',
      inputSchema: z.object({ competition: competitionRefSchema }).strict(),
      execute: async ({ competition }) => {
        const res = await resolveCompetition(competition);
        if ('error' in res) return fail(res.error, { candidates: res.candidates });
        const c = res.competition;
        if ((await joinedOnce()).some((j) => j.competition.id === c.id)) {
          return fail(`Pengguna sudah mengikuti ${c.name}.`);
        }
        return proposal({ kind: 'follow', ...competitionRef(c) }, { status: c.status });
      },
    }),

    proposeUnfollow: tool({
      description: 'Mengusulkan agar pengguna BERHENTI mengikuti kompetisi yang sedang diikuti (kartu konfirmasi).',
      inputSchema: z.object({ competition: competitionRefSchema }).strict(),
      execute: async ({ competition }) => {
        const res = await resolveJoined(competition);
        if ('error' in res) return fail(res.error!, { candidates: res.candidates });
        return proposal({ kind: 'unfollow', ...competitionRef(res.joined.competition) });
      },
    }),

    proposeStatusChange: tool({
      description: `Mengusulkan perubahan status progres pribadi untuk kompetisi yang diikuti (kartu konfirmasi). Status: ${FOLLOW_STATUSES.map(
        (s) => `${s}=${FOLLOW_STATUS_LABELS[s]}`
      ).join(', ')}.`,
      inputSchema: z
        .object({ competition: competitionRefSchema, status: z.enum(FOLLOW_STATUSES) })
        .strict(),
      execute: async ({ competition, status }) => {
        const res = await resolveJoined(competition);
        if ('error' in res) return fail(res.error!, { candidates: res.candidates });
        const from = res.joined.user_competition.progress_status;
        if (from === status) return fail(`Status ${res.joined.competition.name} sudah ${FOLLOW_STATUS_LABELS[status]}.`);
        return proposal({ kind: 'set_status', ...competitionRef(res.joined.competition), from, to: status });
      },
    }),

    proposeStageChange: tool({
      description:
        'Mengusulkan perubahan babak/tahap aktif pengguna pada kompetisi yang diikuti (misal lolos ke Final). Isi stage dengan nama atau ID tahap, atau null untuk mengosongkan.',
      inputSchema: z
        .object({
          competition: competitionRefSchema,
          stage: z.string().trim().min(1).max(200).nullable().describe('Nama atau ID tahap, null untuk mengosongkan'),
        })
        .strict(),
      execute: async ({ competition, stage }) => {
        const res = await resolveJoined(competition);
        if ('error' in res) return fail(res.error!, { candidates: res.candidates });
        const j = res.joined;
        let target = null;
        if (stage !== null) {
          const r = norm(stage);
          target =
            j.stages.find((s) => s.id === stage || norm(s.name) === r) ??
            j.stages.find((s) => norm(s.name).includes(r)) ??
            null;
          if (!target) {
            return fail(`Tahap "${stage}" tidak ada di ${j.competition.name}.`, {
              available_stages: j.stages.map((s) => s.name),
            });
          }
        }
        return proposal({
          kind: 'set_stage',
          ...competitionRef(j.competition),
          stageId: target?.id ?? null,
          stageName: target?.name ?? null,
          fromStageName: j.current_stage?.name ?? null,
        });
      },
    }),

    proposeTelegramReminders: tool({
      description: 'Mengusulkan menyalakan atau mematikan pengingat deadline via Telegram (kartu konfirmasi).',
      inputSchema: z.object({ enabled: z.boolean() }).strict(),
      execute: async ({ enabled }) => {
        const status = await getTelegramLinkStatus();
        if (!status.linked) {
          return fail('Akun Telegram belum terhubung. Arahkan pengguna ke halaman [Kompetisi Saya](/my) untuk menghubungkan bot Telegram terlebih dahulu.');
        }
        if (status.remindersEnabled === enabled) {
          return fail(`Pengingat Telegram sudah ${enabled ? 'menyala' : 'mati'}.`);
        }
        return proposal({ kind: 'telegram_reminders', enabled });
      },
    }),

    draftCompetitionFromUrl: tool({
      description:
        'Smart import: membaca halaman lomba dari URL publik dan menyusun draf kompetisi (nama, kategori, tahapan, biaya). Hasilnya kartu "Buka di form" untuk ditinjau pengguna sebelum disimpan.',
      inputSchema: z.object({ url: z.string().trim().url().max(2048) }).strict(),
      execute: async ({ url }, { abortSignal }) => {
        const text = await fetchSourceText(url, abortSignal);
        if (!text.trim()) return fail('Halaman tidak memuat teks yang bisa dibaca.');
        const draft = await extractCompetition({ kind: 'text', text }, abortSignal);
        if (!draft.source_url) draft.source_url = url;
        return proposal({ kind: 'import_draft', draft }, { stages_found: draft.stages.length });
      },
    }),

    ...(attachment
      ? {
          draftCompetitionFromAttachment: tool({
            description:
              'Smart import dari gambar poster yang dilampirkan pengguna pada pesan terakhir. Menyusun draf kompetisi dan menampilkan kartu "Buka di form".',
            inputSchema: z.object({}).strict(),
            execute: async (_input, { abortSignal }) => {
              const draft = await extractCompetition(
                { kind: 'image', image: attachment.dataUrl, mediaType: attachment.mediaType },
                abortSignal
              );
              return proposal({ kind: 'import_draft', draft }, { stages_found: draft.stages.length });
            },
          }),
        }
      : {}),

    getWeeklyPlan: tool({
      description:
        'Agenda 7 hari (WIB) dari kompetisi yang diikuti: deadline dan tahapan yang dimulai per hari, tahap yang sedang berjalan, dan bentrok. weekOffset 0 = mulai hari ini, 1 = minggu depan. Gunakan untuk "minggu ini aku ngapain?" lalu susun prioritas.',
      inputSchema: z.object({ weekOffset: z.number().int().min(0).max(4).default(0).optional() }).strict(),
      execute: async ({ weekOffset = 0 }) => {
        const joined = await joinedOnce();
        const now = new Date();
        const { conflicts } = computeTimeConflicts(joined, null, now);
        return buildWeeklyPlan(joined, conflicts, now, weekOffset ?? 0);
      },
    }),

    recommendCompetitions: tool({
      description:
        'Rekomendasi personal: lomba yang masih bisa diikuti, diurutkan dari riwayat minat pengguna, jendela pendaftaran, biaya, hadiah, dan bentrok jadwal, lengkap dengan alasan. Jelaskan alasannya ke pengguna.',
      inputSchema: z
        .object({
          limit: z.number().int().min(1).max(8).default(5).optional(),
          category: z
            .enum(['hackathon', 'ctf', 'business_case', 'ui_ux', 'data_science', 'bootcamp', 'other'])
            .optional()
            .describe('Batasi ke satu kategori jika pengguna memintanya'),
        })
        .strict(),
      execute: async ({ limit = 5, category }) => {
        const [catalog, joined] = await Promise.all([getAllCompetitionsWithStages(), joinedOnce()]);
        const now = new Date();
        const pool = category ? catalog.filter((c) => c.category === category) : catalog;
        const recs = recommendCompetitions(pool, joined, now, limit ?? 5);
        return {
          based_on_followed: joined.length,
          note:
            joined.length === 0
              ? 'Pengguna belum mengikuti lomba apa pun; rekomendasi berdasarkan pendaftaran yang buka, biaya, dan hadiah.'
              : undefined,
          recommendations: recs.map((r) => ({
            name: r.competition.name,
            slug: r.competition.slug,
            url: `/competitions/${encodeURIComponent(r.competition.slug)}`,
            category: CATEGORY_LABELS[r.competition.category],
            status: r.competition.status,
            score: r.score,
            reasons: r.reasons,
            conflicts_with: r.conflicts_with,
          })),
        };
      },
    }),

    askGuidebook: tool({
      description:
        'Menjawab pertanyaan tentang aturan/syarat lomba dari guidebook resminya (PDF atau halaman web), dengan kutipan. Gunakan untuk pertanyaan seperti "boleh lintas kampus?", "maksimal anggota?", "format proposal?".',
      inputSchema: z
        .object({
          competition: competitionRefSchema,
          question: z.string().trim().min(3).max(500),
        })
        .strict(),
      execute: async ({ competition, question }, { abortSignal }) => {
        const res = await resolveCompetition(competition);
        if ('error' in res) return fail(res.error, { candidates: res.candidates });
        const c = res.competition;
        const url = c.guidebook_url || c.website_url;
        if (!url) return fail(`${c.name} belum punya tautan guidebook atau website di katalog.`);
        const answer = await answerFromGuidebook(url, question, c.name, abortSignal);
        return {
          ok: true as const,
          competition: c.name,
          url: `/competitions/${encodeURIComponent(c.slug)}`,
          used_guidebook: Boolean(c.guidebook_url),
          ...answer,
        };
      },
    }),

    getTeamOverview: tool({
      description:
        'Ringkasan tim (workspace) pengguna: anggota dan perannya, link hub per lomba beserta jumlah link, dan deadline terdekat lomba tim. Tanpa argumen = semua tim; isi workspace (nama) untuk detail satu tim termasuk daftar link.',
      inputSchema: z.object({ workspace: z.string().trim().min(1).max(200).optional() }).strict(),
      execute: async ({ workspace }) => {
        const { workspaces, members } = await listMyWorkspaces();
        const teams = workspaces.filter((w) => w.kind === 'team');
        const selected = workspace ? teams.filter((w) => norm(w.name).includes(norm(workspace))) : teams;
        if (selected.length === 0) {
          return fail(workspace ? `Tim "${workspace}" tidak ditemukan.` : 'Pengguna belum tergabung di tim mana pun.', {
            teams: teams.map((t) => t.name),
          });
        }
        const detailed = workspace && selected.length === 1;
        const now = new Date();
        const result = await Promise.all(
          selected.map(async (w) => {
            const hubs = await listHubsForWorkspace(w.id);
            const hubDetails = await Promise.all(
              hubs.map(async (h) => {
                const detail = detailed ? await getHub(w.id, h.competition.id) : null;
                const comp = await getCompetitionById(h.competition.id);
                const next = comp?.stages.find((s) => new Date(s.end_date) > now) ?? null;
                return {
                  competition: h.competition.name,
                  url: `/competitions/${encodeURIComponent(h.competition.slug)}`,
                  link_count: h.item_count,
                  next_deadline: next
                    ? { stage: next.name, end_date: next.end_date, days_remaining: daysUntil(next.end_date, now) }
                    : null,
                  links: detail?.items.map((i) => ({ label: i.label, url: i.url, category: i.category })),
                };
              })
            );
            return {
              team: w.name,
              my_role: w.role,
              team_page: `/workspaces/${w.id}`,
              members: members
                .filter((m) => m.workspace_id === w.id)
                .map((m) => ({ name: m.full_name ?? 'Tanpa nama', role: m.role })),
              hubs: hubDetails,
            };
          })
        );
        return { ok: true as const, teams: result };
      },
    }),

    proposeAddHubLink: tool({
      description:
        'Mengusulkan penambahan link hasil kerja (repo, desain, dokumen, dsb.) ke link hub tim untuk sebuah lomba (kartu konfirmasi). Hanya owner/editor tim yang bisa menambah.',
      inputSchema: z
        .object({
          workspace: z.string().trim().min(1).max(200).describe('Nama tim'),
          competition: competitionRefSchema,
          label: z.string().trim().min(1).max(80),
          url: z.string().trim().min(1).max(2048),
          category: z.enum(LINK_HUB_CATEGORIES).default('other').optional(),
        })
        .strict(),
      execute: async ({ workspace, competition, label, url, category = 'other' }) => {
        const safeUrl = linkUrlSchema.safeParse(url);
        if (!safeUrl.success) return fail('URL link tidak valid (harus http/https).');
        const { workspaces } = await listMyWorkspaces();
        const teams = workspaces.filter((w) => w.kind === 'team' && norm(w.name).includes(norm(workspace)));
        if (teams.length !== 1) {
          return fail(teams.length === 0 ? `Tim "${workspace}" tidak ditemukan.` : 'Nama tim ambigu.', {
            teams: workspaces.filter((w) => w.kind === 'team').map((w) => w.name),
          });
        }
        const team = teams[0];
        if (team.role === 'viewer') return fail(`Pengguna hanya viewer di tim ${team.name}, tidak bisa menambah link.`);
        const res = await resolveCompetition(competition);
        if ('error' in res) return fail(res.error, { candidates: res.candidates });
        const hubs = await listHubsForWorkspace(team.id);
        const hub = hubs.find((h) => h.competition.id === res.competition.id) ?? null;
        return proposal({
          kind: 'add_hub_link',
          workspaceId: team.id,
          workspaceName: team.name,
          ...competitionRef(res.competition),
          hubId: hub?.id ?? null,
          label,
          url: safeUrl.data,
          category: category ?? 'other',
        });
      },
    }),
  };

  return tools;
}

/** Names of tools whose successful output carries an action card. */
export const ACTION_TOOL_NAMES = new Set([
  'proposeFollow',
  'proposeUnfollow',
  'proposeStatusChange',
  'proposeStageChange',
  'proposeTelegramReminders',
  'draftCompetitionFromUrl',
  'draftCompetitionFromAttachment',
  'proposeAddHubLink',
]);
