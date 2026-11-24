import { differenceInHours } from 'date-fns';
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';
import { APP_TIME_ZONE } from '@/lib/utils/dates';
import type { Stage, JoinedCompetition } from '@/types';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Midnight (WIB) of the WIB calendar day that contains `date`. */
export function wibDayStart(date: Date | string): Date {
  return fromZonedTime(formatInTimeZone(new Date(date), APP_TIME_ZONE, 'yyyy-MM-dd'), APP_TIME_ZONE);
}

/**
 * Horizontal position (0–100%) of a WIB calendar day on a timeline that starts at
 * `timelineStart` (a WIB midnight) and spans `totalDays`. `edge: 'end'` returns the
 * end of that day, so a stage ending on 16 Dec is drawn through 16 Dec (inclusive).
 * Every element of the Gantt chart (bars, month headers, gridlines, today line)
 * uses this one function so they share a single coordinate system.
 */
export function getTimelinePercent(
  date: Date | string,
  timelineStart: Date,
  totalDays: number,
  edge: 'start' | 'end' = 'start'
): number {
  const days =
    Math.round((wibDayStart(date).getTime() - timelineStart.getTime()) / DAY_MS) +
    (edge === 'end' ? 1 : 0);
  return Math.max(0, Math.min(100, (days / totalDays) * 100));
}

export interface TimelineSegment {
  /** WIB midnight at which the segment starts (or the timeline start if clipped). */
  start: Date;
  leftPct: number;
  widthPct: number;
}

/** Calendar months (in WIB) clipped to the timeline, positioned with getTimelinePercent. */
export function getTimelineMonths(timelineStart: Date, totalDays: number): TimelineSegment[] {
  const timelineEnd = new Date(timelineStart.getTime() + totalDays * DAY_MS);
  const months: TimelineSegment[] = [];
  let [year, month] = formatInTimeZone(timelineStart, APP_TIME_ZONE, 'yyyy-MM')
    .split('-')
    .map(Number);

  while (true) {
    const monthStart = fromZonedTime(`${year}-${String(month).padStart(2, '0')}-01`, APP_TIME_ZONE);
    if (monthStart >= timelineEnd) break;
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
    const nextStart = fromZonedTime(`${year}-${String(month).padStart(2, '0')}-01`, APP_TIME_ZONE);
    const leftPct = getTimelinePercent(monthStart, timelineStart, totalDays);
    const rightPct = getTimelinePercent(nextStart, timelineStart, totalDays);
    if (rightPct > leftPct) {
      months.push({
        start: monthStart < timelineStart ? timelineStart : monthStart,
        leftPct,
        widthPct: rightPct - leftPct,
      });
    }
  }
  return months;
}

/** Left positions (%) of every Monday (WIB) on the timeline, for weekly gridlines. */
export function getTimelineWeekLines(timelineStart: Date, totalDays: number): number[] {
  const isoWeekday = Number(formatInTimeZone(timelineStart, APP_TIME_ZONE, 'i')); // 1 = Monday
  const lines: number[] = [];
  for (let d = (8 - isoWeekday) % 7; d < totalDays; d += 7) {
    lines.push((d / totalDays) * 100);
  }
  return lines;
}

export interface GanttLaneItem<T> {
  item: T;
  laneIndex: number;
}

export interface GanttLaneResult<T> {
  stagedItems: (T & { laneIndex: number })[];
  laneCount: number;
}

/**
 * Determine if a stage is a milestone rather than a long span.
 * Milestones are announcements, evaluations, or short events <= 24 hours.
 */
export function isMilestoneStage(stage: Pick<Stage, 'type' | 'start_date' | 'end_date'>): boolean {
  if (stage.type === 'announcement' || stage.type === 'evaluation') {
    return true;
  }
  try {
    const sTime = new Date(stage.start_date).getTime();
    const eTime = new Date(stage.end_date).getTime();
    if (isNaN(sTime) || isNaN(eTime)) return false;
    const diffHours = differenceInHours(new Date(eTime), new Date(sTime));
    return diffHours <= 24;
  } catch {
    return false;
  }
}

/**
 * Check if two time ranges overlap, with optional buffer (in ms).
 */
export function doStagesOverlap(
  a: { start_date: string; end_date: string },
  b: { start_date: string; end_date: string },
  bufferMs: number = 0
): boolean {
  const startA = new Date(a.start_date).getTime();
  const endA = new Date(a.end_date).getTime();
  const startB = new Date(b.start_date).getTime();
  const endB = new Date(b.end_date).getTime();

  return startA < endB + bufferMs && startB < endA + bufferMs;
}

/**
 * Greedy interval lane packing:
 * Allocates overlapping stages into vertical sub-lanes (0, 1, 2, ...) to prevent visual collisions.
 * Returns items with assigned laneIndex and the total lane count (minimum 1).
 */
export function computeGanttLanes<T extends { start_date: string; end_date: string }>(
  stages: T[],
  options?: {
    bufferMs?: number;
    getInterval?: (item: T) => { start: number; end: number };
  }
): GanttLaneResult<T> {
  if (!stages || stages.length === 0) {
    return { stagedItems: [], laneCount: 1 };
  }

  const bufferMs = options?.bufferMs ?? 0;
  const getInterval = options?.getInterval;

  // Sort chronologically by start_date, then end_date
  const sorted = [...stages].sort((a, b) => {
    const sA = new Date(a.start_date).getTime();
    const sB = new Date(b.start_date).getTime();
    if (sA !== sB) return sA - sB;
    return new Date(a.end_date).getTime() - new Date(b.end_date).getTime();
  });

  const intervalsOverlap = (a: T, b: T): boolean => {
    if (!getInterval) {
      return doStagesOverlap(a, b, bufferMs);
    }
    const ia = getInterval(a);
    const ib = getInterval(b);
    return ia.start < ib.end && ib.start < ia.end;
  };

  // Track the stages currently assigned to each lane
  const lanes: T[][] = [];
  const stagedItems: (T & { laneIndex: number })[] = [];

  for (const stage of sorted) {
    let placedLane = -1;

    for (let l = 0; l < lanes.length; l++) {
      const laneStages = lanes[l];
      const hasConflict = laneStages.some((existing) => intervalsOverlap(existing, stage));

      if (!hasConflict) {
        placedLane = l;
        laneStages.push(stage);
        break;
      }
    }

    if (placedLane === -1) {
      placedLane = lanes.length;
      lanes.push([stage]);
    }

    stagedItems.push({
      ...stage,
      laneIndex: placedLane,
    });
  }

  return {
    stagedItems,
    laneCount: Math.max(lanes.length, 1),
  };
}

export interface AgendaMilestoneItem {
  competition: JoinedCompetition['competition'];
  stage: Stage;
  userCompetition: JoinedCompetition['user_competition'];
  hasConflict: boolean;
  status: 'past' | 'active' | 'upcoming';
  startWib: string;
  endWib: string;
}

/**
 * Flatten all stages across joined competitions into a sorted chronological agenda list.
 */
export function getChronologicalAgenda(
  competitions: JoinedCompetition[],
  conflictStageIds: Set<string>,
  now: Date = new Date()
): AgendaMilestoneItem[] {
  const nowMs = now.getTime();
  const items: AgendaMilestoneItem[] = [];

  for (const comp of competitions) {
    for (const stage of comp.stages) {
      const sMs = new Date(stage.start_date).getTime();
      const eMs = new Date(stage.end_date).getTime();

      let status: 'past' | 'active' | 'upcoming';
      if (eMs < nowMs) {
        status = 'past';
      } else if (sMs <= nowMs && eMs >= nowMs) {
        status = 'active';
      } else {
        status = 'upcoming';
      }

      items.push({
        competition: comp.competition,
        stage,
        userCompetition: comp.user_competition,
        hasConflict: conflictStageIds.has(stage.id),
        status,
        startWib: formatInTimeZone(new Date(stage.start_date), APP_TIME_ZONE, 'yyyy-MM-dd HH:mm'),
        endWib: formatInTimeZone(new Date(stage.end_date), APP_TIME_ZONE, 'yyyy-MM-dd HH:mm'),
      });
    }
  }

  // Sort by stage end_date (deadline / conclusion) or start_date
  return items.sort((a, b) => {
    const endA = new Date(a.stage.end_date).getTime();
    const endB = new Date(b.stage.end_date).getTime();
    if (endA !== endB) return endA - endB;
    return new Date(a.stage.start_date).getTime() - new Date(b.stage.start_date).getTime();
  });
}
