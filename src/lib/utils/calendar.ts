import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';
import { APP_TIME_ZONE } from '@/lib/utils/dates';
import type { CalendarEvent } from '@/types';

export interface AssignedWeekEvent {
  event: CalendarEvent;
  startCol: number; // 0 to 6, 0 = Monday, 6 = Sunday
  endCol: number; // 0 to 6
  span: number; // 1 to 7
  continuesPrior: boolean; // started before Monday 00:00 WIB of this week
  continuesNext: boolean; // ends after Sunday 23:59:59.999 WIB of this week
  trackIdx: number; // 0-indexed vertical slot within the week row
}

/**
 * Computes multi-day column spans, continuation flags, and collision-free track assignments
 * for a 7-day week row in WIB timezone.
 */
export function computeWeekTracks(
  weekDays: Date[],
  events: CalendarEvent[]
): { assigned: AssignedWeekEvent[]; trackCount: number } {
  if (!weekDays || weekDays.length === 0 || !events || events.length === 0) {
    return { assigned: [], trackCount: 0 };
  }

  const dayStartTimes = weekDays.map((d) => {
    const dStr = formatInTimeZone(d, APP_TIME_ZONE, 'yyyy-MM-dd');
    return {
      start: fromZonedTime(`${dStr}T00:00:00.000`, APP_TIME_ZONE).getTime(),
      end: fromZonedTime(`${dStr}T23:59:59.999`, APP_TIME_ZONE).getTime(),
    };
  });

  const weekStartTime = dayStartTimes[0].start;
  const weekEndTime = dayStartTimes[dayStartTimes.length - 1].end;

  // Filter and compute column bounds for active events in this week
  const activeEvents: Array<{
    event: CalendarEvent;
    eStart: number;
    eEnd: number;
    startCol: number;
    endCol: number;
    span: number;
    continuesPrior: boolean;
    continuesNext: boolean;
  }> = [];

  for (const event of events) {
    const eStart = new Date(event.startDate).getTime();
    const eEnd = new Date(event.endDate).getTime();

    if (isNaN(eStart) || isNaN(eEnd)) continue;
    if (eStart > weekEndTime || eEnd < weekStartTime) continue;

    const continuesPrior = eStart < weekStartTime;
    const continuesNext = eEnd > weekEndTime;

    let startCol = 0;
    if (!continuesPrior) {
      const idx = dayStartTimes.findIndex((day) => eStart <= day.end);
      startCol = idx !== -1 ? idx : 0;
    }

    let endCol = dayStartTimes.length - 1;
    if (!continuesNext) {
      for (let j = dayStartTimes.length - 1; j >= 0; j--) {
        if (eEnd >= dayStartTimes[j].start) {
          endCol = j;
          break;
        }
      }
    }

    if (endCol < startCol) {
      endCol = startCol;
    }

    const span = Math.max(1, endCol - startCol + 1);

    activeEvents.push({
      event,
      eStart,
      eEnd,
      startCol,
      endCol,
      span,
      continuesPrior,
      continuesNext,
    });
  }

  // Deterministic sort:
  // 1. eStart ascending
  // 2. span descending (wider blocks placed in lower track indices)
  // 3. competitionName locale compare
  // 4. stageName locale compare
  // 5. id locale compare
  activeEvents.sort((a, b) => {
    if (a.eStart !== b.eStart) {
      return a.eStart - b.eStart;
    }
    if (b.span !== a.span) {
      return b.span - a.span;
    }
    const nameCmp = a.event.competitionName.localeCompare(b.event.competitionName);
    if (nameCmp !== 0) return nameCmp;
    const stageCmp = a.event.stageName.localeCompare(b.event.stageName);
    if (stageCmp !== 0) return stageCmp;
    return a.event.id.localeCompare(b.event.id);
  });

  // Greedy interval track assignment
  const trackOccupied: Array<Array<{ startCol: number; endCol: number }>> = [];
  const assigned: AssignedWeekEvent[] = [];

  for (const item of activeEvents) {
    let assignedTrack = -1;

    for (let t = 0; t < trackOccupied.length; t++) {
      const hasOverlap = trackOccupied[t].some(
        (occ) => !(item.endCol < occ.startCol || item.startCol > occ.endCol)
      );
      if (!hasOverlap) {
        assignedTrack = t;
        trackOccupied[t].push({ startCol: item.startCol, endCol: item.endCol });
        break;
      }
    }

    if (assignedTrack === -1) {
      assignedTrack = trackOccupied.length;
      trackOccupied.push([{ startCol: item.startCol, endCol: item.endCol }]);
    }

    assigned.push({
      event: item.event,
      startCol: item.startCol,
      endCol: item.endCol,
      span: item.span,
      continuesPrior: item.continuesPrior,
      continuesNext: item.continuesNext,
      trackIdx: assignedTrack,
    });
  }

  return {
    assigned,
    trackCount: trackOccupied.length,
  };
}

export interface MonthDayEvent {
  event: CalendarEvent;
  continuesPrior: boolean;
  continuesNext: boolean;
}

/** Keeps weekly lanes fixed while exposing every stage on each covered WIB date. */
export function getMonthWeekLayout(
  assigned: AssignedWeekEvent[],
  dayCount: number,
): {
  visibleBars: AssignedWeekEvent[];
  days: { events: MonthDayEvent[]; hiddenCount: number }[];
} {
  const visibleBars: AssignedWeekEvent[] = [];
  const days = Array.from({ length: dayCount }, () => ({
    events: [] as MonthDayEvent[],
    hiddenCount: 0,
  }));
  for (const item of assigned) {
    const first = Math.max(0, item.startCol);
    const last = Math.min(dayCount - 1, item.endCol);
    if (first > last) continue;
    if (item.trackIdx < 2) visibleBars.push(item);
    for (let col = first; col <= last; col++) {
      days[col].events.push({
        event: item.event,
        continuesPrior: item.continuesPrior || col > item.startCol,
        continuesNext: item.continuesNext || col < item.endCol,
      });
      if (item.trackIdx >= 2) days[col].hiddenCount++;
    }
  }
  return { visibleBars, days };
}
