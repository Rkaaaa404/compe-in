import { formatInTimeZone } from 'date-fns-tz';
import { id as idLocale } from 'date-fns/locale';
import { APP_TIME_ZONE } from '@/lib/utils/dates';
import { competitionWithStagesSchema } from '@/lib/validators/competition';
import { toCreateRpcPayload, type CreateCompetitionRpcArgs } from '@/lib/utils/competition-payload';
import type { ExtractionOutput } from '@/lib/validators/ai';

/** One extracted competition, ready for the bot's confirmation card. */
export interface TelegramImportItem {
  rpc: CreateCompetitionRpcArgs | null;
  name: string;
  summary: string[];
  warnings: string[];
  saveable: boolean;
  /** Linked/searched pages that matched this competition during enrichment. */
  enrichedFrom?: { url: string; viaSearch: boolean }[];
}

const CATEGORY_LABEL: Record<string, string> = {
  hackathon: 'Hackathon',
  ctf: 'CTF',
  business_case: 'Business Case',
  ui_ux: 'UI/UX',
  data_science: 'Data Science',
  bootcamp: 'Bootcamp',
  other: 'Lainnya',
};

const ISO_WITH_OFFSET = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

function validIso(value: string | null | undefined): string | null {
  if (!value || !ISO_WITH_OFFSET.test(value.trim())) return null;
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

function httpUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const u = new URL(value.trim());
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}

function wib(iso: string, pattern: string): string {
  return formatInTimeZone(iso, APP_TIME_ZONE, pattern, { locale: idLocale });
}

function formatRange(start: string, end: string): string {
  const sameDay = wib(start, 'yyyy-MM-dd') === wib(end, 'yyyy-MM-dd');
  if (sameDay) return wib(end, 'd MMM yyyy');
  return `${wib(start, 'd MMM')} – ${wib(end, 'd MMM yyyy')}`;
}

export function isInstagramUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    return /(^|\.)instagram\.com$/i.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

/**
 * Maps one extraction to create_competition_with_stages arguments.
 * Stages need both dates in the database: a stage with one date uses it for
 * both, a stage with none is dropped. Unknown fees default to free, with a warning.
 */
export function extractionToImportItem(ex: ExtractionOutput, sourceUrl?: string | null): TelegramImportItem {
  const warnings: string[] = [];
  const stages: Record<string, unknown>[] = [];
  let dropped = 0;
  let unknownFee = false;

  ex.stages.forEach((s) => {
    let start = validIso(s.start_date);
    let end = validIso(s.end_date);
    if (!start && !end) {
      dropped++;
      return;
    }
    start ??= end;
    end ??= start;
    if (new Date(end!).getTime() < new Date(start!).getTime()) [start, end] = [end, start];
    const paid = typeof s.price_idr === 'number' && s.price_idr > 0 && s.is_free !== true;
    if (s.is_free == null && !paid) unknownFee = true;
    stages.push({
      name: (s.name || `Tahap ${stages.length + 1}`).slice(0, 100),
      type: s.type,
      is_attendance_required: Boolean(s.is_attendance_required),
      start_date: start,
      end_date: end,
      is_free: !paid,
      price_idr: paid ? s.price_idr : 0,
      price_note: s.price_note ? s.price_note.slice(0, 255) : null,
      sort_order: stages.length,
    });
  });
  if (dropped > 0) warnings.push(`${dropped} tahap tanpa tanggal tidak disertakan`);
  if (unknownFee) warnings.push('Biaya tidak disebutkan, dianggap gratis');

  const source = httpUrl(sourceUrl);
  const fromInstagram = isInstagramUrl(source);
  const candidate = {
    competition: {
      name: (ex.name || '').trim().slice(0, 200),
      description: ex.description || null,
      category: ex.category,
      level: ex.level ?? null,
      organizer: ex.organizer ? ex.organizer.slice(0, 200) : null,
      website_url: httpUrl(ex.website_url) ?? (source && !fromInstagram ? source : null),
      guidebook_url: httpUrl(ex.guidebook_url),
      source_url: source ?? httpUrl(ex.source_url),
      instagram_url: httpUrl(ex.instagram_url),
      linkedin_url: null,
      contact_url: ex.contact_url ? ex.contact_url.slice(0, 500) : null,
      image_path: null,
      prize_pool_idr: ex.prize_pool_idr ?? null,
      prize_details: ex.prize_details?.trim() || null,
      team_size_min: ex.team_size_min ?? null,
      team_size_max: ex.team_size_max ?? null,
      visibility: 'public' as const,
      audience_workspace_ids: [],
    },
    stages,
  };

  const summary = buildSummary(candidate.competition, stages);
  if (stages.length === 0) {
    return {
      rpc: null,
      name: candidate.competition.name || 'Tanpa nama',
      summary,
      warnings: [...warnings, 'Tidak ada tahap bertanggal; lengkapi lewat web'],
      saveable: false,
    };
  }

  const parsed = competitionWithStagesSchema.safeParse(candidate);
  if (!parsed.success) {
    const issues = parsed.error.issues.slice(0, 3).map((i) => `${i.path.join('.')}: ${i.message}`);
    return {
      rpc: null,
      name: candidate.competition.name || 'Tanpa nama',
      summary,
      warnings: [...warnings, ...issues],
      saveable: false,
    };
  }
  return { rpc: toCreateRpcPayload(parsed.data), name: parsed.data.competition.name, summary, warnings, saveable: true };
}

function buildSummary(
  c: { name: string; organizer: string | null; category: string; level: string | null; prize_pool_idr: number | null; prize_details: string | null; team_size_min: number | null; team_size_max: number | null },
  stages: Record<string, unknown>[]
): string[] {
  const lines: string[] = [];
  const meta = [
    c.organizer,
    CATEGORY_LABEL[c.category] ?? c.category,
    c.level === 'international' ? 'Internasional' : c.level === 'national' ? 'Nasional' : null,
  ].filter(Boolean);
  lines.push(meta.join(' · '));
  if (c.prize_pool_idr) lines.push(`Hadiah: Rp${c.prize_pool_idr.toLocaleString('id-ID')}`);
  else if (c.prize_details) lines.push(`Hadiah: ${c.prize_details.split('\n')[0].slice(0, 120)}`);
  const { team_size_min: min, team_size_max: max } = c;
  if (min && max) lines.push(`Tim: ${min === max ? min : `${min}–${max}`} orang`);
  else if (min) lines.push(`Tim: min. ${min} orang`);
  else if (max) lines.push(`Tim: maks. ${max} orang`);
  for (const s of stages) {
    const fee = s.is_free ? '' : ` (Rp${Number(s.price_idr).toLocaleString('id-ID')})`;
    lines.push(`• ${s.name}: ${formatRange(String(s.start_date), String(s.end_date))}${fee}`);
  }
  return lines;
}
