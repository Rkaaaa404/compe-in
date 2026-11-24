import { addDays } from 'date-fns';
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';
import { id as idLocale } from 'date-fns/locale';
import { APP_TIME_ZONE } from '@/lib/utils/dates';
import type { FollowStatus, JoinedCompetition, StageType, TimeConflict } from '@/types';

/** Followed competitions the user is no longer working on. */
export const INACTIVE_STATUSES: readonly FollowStatus[] = ['won', 'not_selected', 'withdrawn'];

export interface WeeklyPlanItem {
  competition_name: string;
  competition_slug: string;
  url: string;
  stage_name: string;
  stage_type: StageType;
  /** deadline: the stage ends that day; starts: a stage starts that day. */
  kind: 'deadline' | 'starts';
  time_wib: string;
  is_attendance_required: boolean;
  is_my_current_stage: boolean;
}

export interface WeeklyPlanDay {
  date: string;
  weekday: string;
  items: WeeklyPlanItem[];
}

export interface WeeklyPlan {
  range_start: string;
  range_end: string;
  days: WeeklyPlanDay[];
  /** Stages that run through the whole window (started before, end after it). */
  ongoing: Array<{ competition_name: string; url: string; stage_name: string; ends_wib: string }>;
  conflicts: Array<{ a: string; b: string; overlap_start_wib: string; overlap_end_wib: string }>;
  inactive_competitions_skipped: number;
}

const wibDay = (d: Date | string) => formatInTimeZone(new Date(d), APP_TIME_ZONE, 'yyyy-MM-dd');
const wibTime = (d: string) => formatInTimeZone(new Date(d), APP_TIME_ZONE, 'yyyy-MM-dd HH:mm');

/**
 * Deterministic 7-day agenda (WIB) of the user's followed competitions, starting
 * today (weekOffset 0) or n weeks later. The chat model only narrates priorities
 * on top of this; it never computes dates itself.
 */
export function buildWeeklyPlan(
  joined: JoinedCompetition[],
  conflicts: TimeConflict[],
  now: Date = new Date(),
  weekOffset = 0
): WeeklyPlan {
  const startDay = fromZonedTime(`${wibDay(now)}T00:00:00`, APP_TIME_ZONE);
  const windowStart = addDays(startDay, weekOffset * 7);
  const windowEnd = addDays(windowStart, 7);
  const days: WeeklyPlanDay[] = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(windowStart, i);
    return {
      date: wibDay(d),
      weekday: formatInTimeZone(d, APP_TIME_ZONE, 'EEEE', { locale: idLocale }),
      items: [],
    };
  });
  const byDate = new Map(days.map((d) => [d.date, d]));
  const ongoing: WeeklyPlan['ongoing'] = [];
  const startMs = windowStart.getTime();
  const endMs = windowEnd.getTime();

  const active = joined.filter((j) => !INACTIVE_STATUSES.includes(j.user_competition.progress_status));

  for (const j of active) {
    const url = `/competitions/${encodeURIComponent(j.competition.slug)}`;
    // Stages before the user's active round are behind them (same rule as Telegram reminders)
    const current = j.stages.find((s) => s.id === j.user_competition.current_stage_id);
    const upcoming = current ? j.stages.filter((s) => s.sort_order >= current.sort_order) : j.stages;
    for (const s of upcoming) {
      const sStart = new Date(s.start_date).getTime();
      const sEnd = new Date(s.end_date).getTime();
      const base = {
        competition_name: j.competition.name,
        competition_slug: j.competition.slug,
        url,
        stage_name: s.name,
        stage_type: s.type,
        is_attendance_required: s.is_attendance_required,
        is_my_current_stage: j.user_competition.current_stage_id === s.id,
      };
      const endsInWindow = sEnd >= startMs && sEnd < endMs;
      const startsInWindow = sStart >= startMs && sStart < endMs;
      if (endsInWindow && sEnd >= now.getTime()) {
        byDate.get(wibDay(s.end_date))?.items.push({ ...base, kind: 'deadline', time_wib: wibTime(s.end_date) });
      }
      if (startsInWindow && wibDay(s.start_date) !== wibDay(s.end_date)) {
        byDate.get(wibDay(s.start_date))?.items.push({ ...base, kind: 'starts', time_wib: wibTime(s.start_date) });
      }
      if (sStart < startMs && sEnd >= endMs) {
        ongoing.push({ competition_name: j.competition.name, url, stage_name: s.name, ends_wib: wibTime(s.end_date) });
      }
    }
  }

  for (const day of days) day.items.sort((a, b) => a.time_wib.localeCompare(b.time_wib));

  return {
    range_start: days[0].date,
    range_end: days[6].date,
    days,
    ongoing,
    conflicts: conflicts
      .filter((c) => new Date(c.overlap_start).getTime() < endMs && new Date(c.overlap_end).getTime() >= startMs)
      .map((c) => ({
        a: `${c.competition_a.name} (${c.stage_a.name})`,
        b: `${c.competition_b.name} (${c.stage_b.name})`,
        overlap_start_wib: wibTime(c.overlap_start),
        overlap_end_wib: wibTime(c.overlap_end),
      })),
    inactive_competitions_skipped: joined.length - active.length,
  };
}
