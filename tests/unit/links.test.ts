import { describe, it, expect } from 'vitest';
import { safeLinkHref, safeContactHref } from '@/lib/utils/links';

describe('safeLinkHref & safeContactHref', () => {
  it('allows valid HTTP and HTTPS URLs', () => {
    expect(safeLinkHref('https://example.com/guidebook.pdf')).toBe(
      'https://example.com/guidebook.pdf'
    );
    expect(safeLinkHref('http://gemastik.id')).toBe('http://gemastik.id/');
  });

  it('allows safe internal root-relative paths', () => {
    expect(safeLinkHref('/competitions/gemastik-2026')).toBe(
      '/competitions/gemastik-2026'
    );
  });

  it('rejects protocol-relative, javascript:, data:, and file: URLs', () => {
    expect(safeLinkHref('//evil.example')).toBe(null);
    expect(safeLinkHref('javascript:alert(1)')).toBe(null);
    expect(safeLinkHref('data:text/html,<h1>XSS</h1>')).toBe(null);
    expect(safeLinkHref('file:///etc/passwd')).toBe(null);
  });

  it('rejects embedded credentials and control characters', () => {
    expect(safeLinkHref('https://user:pass@evil.example')).toBe(null);
    expect(safeLinkHref('https://example.com\n/path')).toBe(null);
    expect(safeLinkHref('https://example.com/path\\evil')).toBe(null);
  });

  it('validates contact URLs (tel, mailto, web)', () => {
    expect(safeContactHref('mailto:panitia@gemastik.id')).toBe(
      'mailto:panitia@gemastik.id'
    );
    expect(safeContactHref('tel:081298765432')).toBe('tel:081298765432');
    expect(safeContactHref('https://wa.me/62812345678')).toBe(
      'https://wa.me/62812345678'
    );
    // Invalid schemes or plain text
    expect(safeContactHref('081298765432 (Kak Sarah)')).toBe(null);
    expect(safeContactHref('mailto:bad\nemail@example.com')).toBe(null);
  });
});
