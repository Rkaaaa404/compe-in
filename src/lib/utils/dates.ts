import { formatDistanceToNow, format, isAfter, isBefore, addDays } from 'date-fns';
import { id as idLocale } from 'date-fns/locale';

/**
 * Format a UTC ISO string to the user's local date display.
 * Uses Indonesian locale for display.
 */
export function formatDate(isoDate: string): string {
  return format(new Date(isoDate), 'd MMM yyyy', { locale: idLocale });
}

/**
 * Format a UTC ISO string to full date + time.
 */
export function formatDateTime(isoDate: string): string {
  return format(new Date(isoDate), 'd MMM yyyy, HH:mm', { locale: idLocale });
}

/**
 * Human-readable relative time: "3 hari lagi", "2 jam yang lalu"
 */
export function formatRelative(isoDate: string): string {
  return formatDistanceToNow(new Date(isoDate), {
    addSuffix: true,
    locale: idLocale,
  });
}

/**
 * Calculate days remaining until a deadline.
 * Returns negative if deadline has passed.
 */
export function daysUntil(isoDate: string): number {
  const now = new Date();
  const target = new Date(isoDate);
  const diffMs = target.getTime() - now.getTime();
  return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
}

/**
 * Check if a date is within N days from now.
 */
export function isWithinDays(isoDate: string, days: number): boolean {
  const target = new Date(isoDate);
  const now = new Date();
  return isAfter(target, now) && isBefore(target, addDays(now, days));
}

/**
 * Check if a date is in the past.
 */
export function isPast(isoDate: string): boolean {
  return isBefore(new Date(isoDate), new Date());
}

/**
 * Check if a date is in the future.
 */
export function isFuture(isoDate: string): boolean {
  return isAfter(new Date(isoDate), new Date());
}

/**
 * Format a date range: "12 Jan - 15 Feb 2026"
 */
export function formatDateRange(startIso: string, endIso: string): string {
  const start = new Date(startIso);
  const end = new Date(endIso);

  const startStr = format(start, 'd MMM', { locale: idLocale });
  const endStr = format(end, 'd MMM yyyy', { locale: idLocale });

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
