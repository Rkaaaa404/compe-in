import { formatDistanceToNow } from 'date-fns';
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';
import { id as idLocale } from 'date-fns/locale';

export const APP_TIME_ZONE = 'Asia/Jakarta';

/**
 * Format a UTC ISO string to WIB date display.
 * Uses Indonesian locale for display.
 */
export function formatDate(isoDate: string): string {
  const d = new Date(isoDate);
  if (isNaN(d.getTime())) return '-';
  return formatInTimeZone(d, APP_TIME_ZONE, 'd MMM yyyy', { locale: idLocale });
}

/**
 * Format a UTC ISO string to full WIB date + time.
 */
export function formatDateTime(isoDate: string): string {
  const d = new Date(isoDate);
  if (isNaN(d.getTime())) return '-';
  return `${formatInTimeZone(d, APP_TIME_ZONE, 'd MMM yyyy, HH:mm', { locale: idLocale })} WIB`;
}

/**
 * Convert UTC ISO timestamp to datetime-local input string in WIB (yyyy-MM-ddTHH:mm).
 */
export function toDateTimeInput(isoDate: string | null | undefined): string {
  if (!isoDate) return '';
  const d = new Date(isoDate);
  if (isNaN(d.getTime())) return '';
  return formatInTimeZone(d, APP_TIME_ZONE, "yyyy-MM-dd'T'HH:mm");
}

/**
 * Convert datetime-local input string in WIB (yyyy-MM-ddTHH:mm) to UTC ISO string.
 * Strictly validates calendar date and rejects normalized/rollover dates (e.g. Feb 30).
 */
export function fromDateTimeInput(value: string): string {
  if (!value || typeof value !== 'string') {
    throw new Error('Tanggal wajib diisi');
  }

  const trimmed = value.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(trimmed);
  if (!match) {
    throw new Error('Format tanggal tidak valid (harus yyyy-MM-ddTHH:mm)');
  }

  const [, yearStr, monthStr, dayStr, hourStr, minStr, secStr = '00'] = match;
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10);
  const day = parseInt(dayStr, 10);
  const hour = parseInt(hourStr, 10);
  const min = parseInt(minStr, 10);
  const sec = parseInt(secStr, 10);

  if (isNaN(year) || year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1 || day > 31 || hour < 0 || hour > 23 || min < 0 || min > 59 || sec < 0 || sec > 59) {
    throw new Error('Komponen tanggal atau waktu di luar rentang valid');
  }

  const zoned = fromZonedTime(trimmed, APP_TIME_ZONE);
  if (isNaN(zoned.getTime())) {
    throw new Error('Tanggal tidak valid');
  }

  // Verify no calendar rollover occurred (e.g. Feb 30 -> Mar 2)
  const roundtrip = formatInTimeZone(zoned, APP_TIME_ZONE, "yyyy-MM-dd'T'HH:mm");
  if (!roundtrip.startsWith(trimmed.slice(0, 16))) {
    throw new Error('Tanggal kalender tidak valid');
  }

  return zoned.toISOString();
}

/**
 * Human-readable relative time: "3 hari lagi", "2 jam yang lalu"
 */
export function formatRelative(isoDate: string): string {
  const d = new Date(isoDate);
  if (isNaN(d.getTime())) return '-';
  return formatDistanceToNow(d, {
    addSuffix: true,
    locale: idLocale,
  });
}

/**
 * Calculate days remaining until a deadline.
 * Returns negative if deadline has passed.
 */
export function daysUntil(isoDate: string, now: Date = new Date()): number {
  const target = new Date(isoDate);
  if (isNaN(target.getTime())) return 0;
  const diffMs = target.getTime() - now.getTime();
  return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
}

/**
 * Check if a date is within N days from now.
 */
export function isWithinDays(isoDate: string, days: number, now: Date = new Date()): boolean {
  const target = new Date(isoDate);
  if (isNaN(target.getTime())) return false;
  const maxTime = now.getTime() + days * 24 * 60 * 60 * 1000;
  return target.getTime() > now.getTime() && target.getTime() <= maxTime;
}

/**
 * Check if a date is in the past.
 */
export function isPast(isoDate: string, now: Date = new Date()): boolean {
  const d = new Date(isoDate);
  return d.getTime() < now.getTime();
}

/**
 * Check if a date is in the future.
 */
export function isFuture(isoDate: string, now: Date = new Date()): boolean {
  const d = new Date(isoDate);
  return d.getTime() > now.getTime();
}

/**
 * Format a date range in WIB: "12 Jan - 15 Feb 2026"
 */
export function formatDateRange(startIso: string, endIso: string): string {
  const start = new Date(startIso);
  const end = new Date(endIso);

  if (isNaN(start.getTime()) || isNaN(end.getTime())) return '-';

  const startStr = formatInTimeZone(start, APP_TIME_ZONE, 'd MMM', { locale: idLocale });
  const endStr = formatInTimeZone(end, APP_TIME_ZONE, 'd MMM yyyy', { locale: idLocale });

  return `${startStr} - ${endStr}`;
}

/**
 * Format IDR currency: 150000 → "Rp 150.000"
 */
export function formatIDR(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}
