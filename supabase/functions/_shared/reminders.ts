// Pure helpers shared by the Telegram Edge Functions. No Deno or Node APIs,
// so they are unit-tested from vitest (tests/unit/telegram-reminders.test.ts).

export const WIB_TIME_ZONE = 'Asia/Jakarta';

export interface DueReminder {
  user_id: string;
  chat_id: number;
  stage_id: string;
  kind: 'submission' | 'registration' | 'announcement';
  stage_name: string;
  stage_end: string;
  competition_name: string;
  competition_slug: string;
  days_remaining?: number;
}

/** Calendar date (YYYY-MM-DD) in WIB for the given instant. */
export function wibDate(now: Date): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: WIB_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function formatWib(iso: string): string {
  const formatted = new Intl.DateTimeFormat('id-ID', {
    timeZone: WIB_TIME_ZONE,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(iso));
  return `${formatted} WIB`;
}

/** Escapes text for Telegram HTML parse mode. */
export function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function competitionUrl(baseUrl: string, slug: string): string {
  return `${baseUrl.replace(/\/+$/, '')}/competitions/${encodeURIComponent(slug)}`;
}

export function buildReminderMessage(r: DueReminder, baseUrl: string): string {
  const days = typeof r.days_remaining === 'number' ? r.days_remaining : 3;
  const countdown = days <= 0 ? 'H-0 (Hari Ini!)' : `H-${days}`;
  const headline =
    r.kind === 'submission'
      ? `⏰ <b>${countdown} Deadline Submisi</b>`
      : r.kind === 'registration'
        ? `📝 <b>${countdown} Pendaftaran Ditutup</b>`
        : '📢 <b>Hari Ini Pengumuman (H-0)</b>';
  const hint =
    r.kind === 'submission'
      ? 'Pastikan berkas submisi tim sudah siap. Setelah submit, ubah status di Compe-In menjadi "Sudah Submit" agar pengingat berhenti.'
      : r.kind === 'registration'
        ? 'Anda masih berstatus "Tertarik". Daftar sebelum pendaftaran ditutup, lalu perbarui status di Compe-In.'
        : 'Hari ini jadwal pengumuman kompetisi. Jangan lupa perbarui status keikutsertaan Anda di Compe-In (Lolos / Juara / Belum Lolos).';
  const timeLabel = r.kind === 'announcement' ? 'Jadwal' : 'Batas';
  return [
    headline,
    '',
    `<b>${escapeHtml(r.competition_name)}</b>`,
    `Tahap: ${escapeHtml(r.stage_name)}`,
    `${timeLabel}: ${escapeHtml(formatWib(r.stage_end))}`,
    '',
    escapeHtml(hint),
    '',
    `<a href="${escapeHtml(competitionUrl(baseUrl, r.competition_slug))}">Buka detail kompetisi</a>`,
  ].join('\n');
}

/** Extracts the deep-link token from "/start <token>" (with optional @bot suffix). */
export function parseStartToken(text: string | undefined): string | null {
  if (!text) return null;
  const match = text.trim().match(/^\/start(?:@\w+)?\s+([0-9a-f]{48})$/);
  return match ? match[1] : null;
}

/** Constant-time string comparison for shared secrets. */
export function safeEqual(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export interface WeeklyDigestItem {
  user_id: string;
  chat_id: number;
  competition_name: string;
  competition_slug: string;
  stage_name: string;
  /** 'deadline' = the stage ends this week; 'starts' = it begins this week. */
  event: 'deadline' | 'starts';
  event_at: string;
  is_attendance_required: boolean;
}

/** Adds whole days to a YYYY-MM-DD date string. */
export function addDaysToDate(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function formatWibDay(date: string): string {
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date(`${date}T00:00:00Z`));
}

function formatWibClock(iso: string): string {
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: WIB_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(iso));
}

/**
 * Monday digest: one user's deadlines and stage starts for the 7 WIB days from
 * weekStart, grouped by day. Items must belong to a single user.
 */
export function buildWeeklyDigestMessage(items: WeeklyDigestItem[], weekStart: string, baseUrl: string): string {
  const weekEnd = addDaysToDate(weekStart, 6);
  const byDay = new Map<string, WeeklyDigestItem[]>();
  for (const item of [...items].sort((a, b) => a.event_at.localeCompare(b.event_at))) {
    const day = wibDate(new Date(item.event_at));
    byDay.set(day, [...(byDay.get(day) ?? []), item]);
  }

  const lines = [
    '🗓️ <b>Agenda Lomba Minggu Ini</b>',
    `${escapeHtml(formatWibDay(weekStart))} – ${escapeHtml(formatWibDay(weekEnd))}`,
  ];
  for (const [day, dayItems] of byDay) {
    lines.push('', `<b>${escapeHtml(formatWibDay(day))}</b>`);
    for (const item of dayItems) {
      const icon = item.event === 'deadline' ? '⏰' : item.is_attendance_required ? '📍' : '▶️';
      const what = item.event === 'deadline' ? 'batas' : 'mulai';
      const attendance = item.is_attendance_required ? ' (wajib hadir)' : '';
      lines.push(
        `${icon} ${formatWibClock(item.event_at)} — <a href="${escapeHtml(competitionUrl(baseUrl, item.competition_slug))}">${escapeHtml(item.competition_name)}</a>: ${escapeHtml(item.stage_name)} ${what}${attendance}`
      );
    }
  }
  lines.push('', 'Tanya asisten AI di Compe-In: "minggu ini aku ngapain?" untuk saran prioritas.');
  return lines.join('\n');
}
