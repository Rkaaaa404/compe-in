import { describe, it, expect } from 'vitest';
import {
  toDateTimeInput,
  fromDateTimeInput,
  formatDate,
  formatDateTime,
  formatDateRange,
} from '@/lib/utils/dates';

describe('dates utility (Asia/Jakarta / WIB)', () => {
  it('converts WIB datetime-local input to UTC ISO string', () => {
    // 2026-11-15 23:59 WIB is UTC+7 -> 16:59:00.000Z
    const utcIso = fromDateTimeInput('2026-11-15T23:59');
    expect(utcIso).toBe('2026-11-15T16:59:00.000Z');
  });

  it('converts UTC ISO string to WIB datetime-local input', () => {
    const inputStr = toDateTimeInput('2026-11-15T16:59:00.000Z');
    expect(inputStr).toBe('2026-11-15T23:59');
  });

  it('rejects invalid calendar dates like Feb 30', () => {
    expect(() => fromDateTimeInput('2026-02-30T10:00')).toThrow(/tidak valid/);
    expect(() => fromDateTimeInput('2025-02-29T10:00')).toThrow(/tidak valid/);
    expect(() => fromDateTimeInput('2026-13-01T10:00')).toThrow();
  });

  it('formats date and datetime consistently in WIB regardless of environment', () => {
    const iso = '2026-11-15T16:59:00.000Z'; // 23:59 WIB
    expect(formatDate(iso)).toBe('15 Nov 2026');
    expect(formatDateTime(iso)).toBe('15 Nov 2026, 23:59 WIB');
  });

  it('formats date range in WIB', () => {
    const start = '2026-01-10T17:00:00.000Z'; // 11 Jan 00:00 WIB
    const end = '2026-02-15T16:59:00.000Z'; // 15 Feb 23:59 WIB
    expect(formatDateRange(start, end)).toBe('11 Jan - 15 Feb 2026');
  });
});
