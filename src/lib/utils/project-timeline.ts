import { formatInTimeZone } from 'date-fns-tz';
import { APP_TIME_ZONE } from './dates';

/**
 * Returns a stable integer day index for a 'YYYY-MM-DD' calendar date.
 * Validates ISO calendar date format, parses strictly as UTC midnight,
 * and divides epoch milliseconds by 86,400,000 (ms per calendar day).
 */
export function calendarDayIndex(value: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(`Invalid calendar date format (expected YYYY-MM-DD): "${value}"`);
  }

  const [y, m, d] = value.split('-').map(Number);
  const dateUtc = new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0));

  // Verify valid calendar date (e.g. rejects 2026-02-30)
  if (
    dateUtc.getUTCFullYear() !== y ||
    dateUtc.getUTCMonth() !== m - 1 ||
    dateUtc.getUTCDate() !== d
  ) {
    throw new Error(`Invalid calendar date value: "${value}"`);
  }

  return Math.floor(dateUtc.getTime() / 86_400_000);
}

/**
 * Converts a calendar day index back to 'YYYY-MM-DD'.
 */
export function calendarDateFromIndex(dayIndex: number): string {
  const d = new Date(dayIndex * 86_400_000);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Returns today's calendar date in WIB (APP_TIME_ZONE) as 'YYYY-MM-DD'.
 */
export function getTodayWibDate(now: Date = new Date()): string {
  return formatInTimeZone(now, APP_TIME_ZONE, 'yyyy-MM-dd');
}

/**
 * Converts an official stage timestamp (ISO string) to WIB calendar date 'YYYY-MM-DD'.
 */
export function stageTimestampToWibDate(timestamp: string): string {
  return formatInTimeZone(new Date(timestamp), APP_TIME_ZONE, 'yyyy-MM-dd');
}

/**
 * Computes inclusive bar geometry for a date-only task item.
 * Both start and end dates are inclusive:
 * durationDays = endIndex - startIndex + 1.
 */
export function computeTaskBarGeometry(
  startDateStr: string,
  endDateStr: string,
  timelineStartDayIndex: number,
  dayWidthPx: number = 28
): { leftPx: number; widthPx: number; startDayIndex: number; endDayIndex: number } {
  const startDayIndex = calendarDayIndex(startDateStr);
  const endDayIndex = calendarDayIndex(endDateStr);
  const offsetDays = startDayIndex - timelineStartDayIndex;
  const durationDays = Math.max(1, endDayIndex - startDayIndex + 1);

  return {
    leftPx: offsetDays * dayWidthPx,
    widthPx: durationDays * dayWidthPx,
    startDayIndex,
    endDayIndex,
  };
}
