import { formatInTimeZone } from 'date-fns-tz';
import { APP_TIME_ZONE } from '@/lib/utils/dates';
import {
  CATEGORY_LABELS,
  FOLLOW_STATUS_LABELS,
  STAGE_TYPE_LABELS,
  type JoinedCompetition,
  type TimeConflict,
} from '@/types';

const wib = (iso: string) => formatInTimeZone(new Date(iso), APP_TIME_ZONE, 'yyyy-MM-dd HH:mm');

/** Table cells must not break the Markdown table. */
const cell = (value: string) => value.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();

function stageStatus(startIso: string, endIso: string, nowMs: number): string {
  if (new Date(endIso).getTime() < nowMs) return 'selesai';
  if (new Date(startIso).getTime() <= nowMs) return 'berjalan';
  return 'akan datang';
}

/**
 * Builds a Markdown snapshot of the user's followed competitions, designed to be
 * pasted into another AI assistant: plain structure, explicit WIB timestamps, and
 * one table of stages per competition sorted by date.
 */
export function buildScheduleMarkdown(
  competitions: JoinedCompetition[],
  conflicts: TimeConflict[],
  now: Date = new Date()
): string {
  const nowMs = now.getTime();
  const lines: string[] = [
    '# Jadwal Kompetisi Saya (Compe-In)',
    '',
    `Dibuat: ${wib(now.toISOString())} WIB. Semua waktu dalam WIB (UTC+7), format YYYY-MM-DD HH:mm.`,
    `Jumlah kompetisi diikuti: ${competitions.length}.`,
  ];

  const sorted = [...competitions].sort((a, b) => {
    const firstStart = (j: JoinedCompetition) =>
      Math.min(...j.stages.map((s) => new Date(s.start_date).getTime()), Infinity);
    return firstStart(a) - firstStart(b);
  });

  for (const item of sorted) {
    const c = item.competition;
    lines.push('', `## ${c.name}`, '');
    lines.push(`- Kategori: ${CATEGORY_LABELS[c.category] ?? c.category}`);
    if (c.organizer) lines.push(`- Penyelenggara: ${c.organizer}`);
    lines.push(`- Status saya: ${FOLLOW_STATUS_LABELS[item.user_competition.progress_status]}`);
    if (item.current_stage) lines.push(`- Babak aktif saya: ${item.current_stage.name}`);
    if (item.registered_stage) lines.push(`- Terdaftar di: ${item.registered_stage.name}`);
    if (item.user_competition.notes) lines.push(`- Catatan: ${cell(item.user_competition.notes)}`);
    for (const [label, url] of [
      ['Website', c.website_url],
      ['Guidebook', c.guidebook_url],
      ['Sumber', c.source_url],
    ] as const) {
      if (url) lines.push(`- ${label}: ${url}`);
    }

    const stages = [...item.stages].sort(
      (a, b) =>
        new Date(a.start_date).getTime() - new Date(b.start_date).getTime() ||
        a.sort_order - b.sort_order
    );
    lines.push('');
    if (stages.length === 0) {
      lines.push('_Belum ada jadwal tahapan._');
      continue;
    }
    lines.push('| Tahap | Tipe | Mulai | Selesai | Status | Wajib hadir |');
    lines.push('|---|---|---|---|---|---|');
    for (const s of stages) {
      lines.push(
        `| ${cell(s.name)} | ${STAGE_TYPE_LABELS[s.type] ?? s.type} | ${wib(s.start_date)} | ${wib(
          s.end_date
        )} | ${stageStatus(s.start_date, s.end_date, nowMs)} | ${s.is_attendance_required ? 'ya' : 'tidak'} |`
      );
    }
  }

  lines.push('', '## Bentrok jadwal', '');
  if (conflicts.length === 0) {
    lines.push('Tidak ada bentrok antar tahapan wajib hadir.');
  } else {
    for (const k of conflicts) {
      lines.push(
        `- ${k.competition_a.name} (${k.stage_a.name}) bentrok dengan ${k.competition_b.name} (${k.stage_b.name}): ${wib(
          k.overlap_start
        )} – ${wib(k.overlap_end)} WIB`
      );
    }
  }

  return lines.join('\n') + '\n';
}
