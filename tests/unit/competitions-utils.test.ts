import { describe, it, expect } from 'vitest';
import { formatPreLineText, formatTeamSize } from '@/lib/utils/competitions';

describe('formatPreLineText', () => {
  it('translates escaped \\n to actual newlines', () => {
    const input = 'Paragraf 1\\n\\nParagraf 2\\nPoin 1';
    expect(formatPreLineText(input)).toBe('Paragraf 1\n\nParagraf 2\nPoin 1');
  });

  it('removes carriage return characters \\r', () => {
    const input = 'Line 1\\r\\nLine 2\r\nLine 3';
    expect(formatPreLineText(input)).toBe('Line 1\nLine 2\nLine 3');
  });

  it('passes through regular strings with actual newlines untouched', () => {
    const input = 'Line 1\n\nLine 2\nLine 3';
    expect(formatPreLineText(input)).toBe('Line 1\n\nLine 2\nLine 3');
  });

  it('handles null, undefined, and empty string safely', () => {
    expect(formatPreLineText(null)).toBe('');
    expect(formatPreLineText(undefined)).toBe('');
    expect(formatPreLineText('')).toBe('');
  });
});

describe('formatTeamSize', () => {
  it('formats individual competition', () => {
    expect(formatTeamSize(1, 1)).toBe('Individu');
  });

  it('formats fixed team size', () => {
    expect(formatTeamSize(3, 3)).toBe('3 orang/tim');
  });

  it('formats range team size', () => {
    expect(formatTeamSize(3, 5)).toBe('3–5 orang/tim');
  });

  it('formats min only or max only', () => {
    expect(formatTeamSize(2, null)).toBe('Minimal 2 orang/tim');
    expect(formatTeamSize(null, 4)).toBe('Maksimal 4 orang/tim');
  });

  it('returns null when no constraints provided', () => {
    expect(formatTeamSize(null, null)).toBe(null);
  });
});
