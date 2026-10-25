import { describe, it, expect } from 'vitest';
import { safeReturnPath } from '@/lib/utils/navigation';

describe('safeReturnPath', () => {
  it('allows safe root-relative paths', () => {
    expect(safeReturnPath('/dashboard')).toBe('/dashboard');
    expect(safeReturnPath('/competitions/new')).toBe('/competitions/new');
    expect(safeReturnPath('/competitions/gemastik-2026?tab=stages')).toBe(
      '/competitions/gemastik-2026?tab=stages'
    );
  });

  it('defaults to /dashboard for empty, null, or undefined', () => {
    expect(safeReturnPath(null)).toBe('/dashboard');
    expect(safeReturnPath(undefined)).toBe('/dashboard');
    expect(safeReturnPath('')).toBe('/dashboard');
    expect(safeReturnPath('   ')).toBe('/dashboard');
  });

  it('rejects protocol-relative URLs (//evil.example)', () => {
    expect(safeReturnPath('//evil.example')).toBe('/dashboard');
    expect(safeReturnPath('//evil.example/path')).toBe('/dashboard');
  });

  it('rejects backslashes and Windows-style paths', () => {
    expect(safeReturnPath('/\\evil.example')).toBe('/dashboard');
    expect(safeReturnPath('\\evil.example')).toBe('/dashboard');
    expect(safeReturnPath('/path\\evil')).toBe('/dashboard');
  });

  it('rejects external absolute URLs', () => {
    expect(safeReturnPath('https://evil.example')).toBe('/dashboard');
    expect(safeReturnPath('http://evil.example/dashboard')).toBe('/dashboard');
    expect(safeReturnPath('javascript:alert(1)')).toBe('/dashboard');
  });

  it('rejects control characters', () => {
    expect(safeReturnPath('/dashboard\n/evil')).toBe('/dashboard');
    expect(safeReturnPath('/dashboard\r')).toBe('/dashboard');
    expect(safeReturnPath('/dashboard\0')).toBe('/dashboard');
  });

  it('normalizes root, login, auth, and api paths to /dashboard', () => {
    expect(safeReturnPath('/')).toBe('/dashboard');
    expect(safeReturnPath('/login')).toBe('/dashboard');
    expect(safeReturnPath('/login?next=/calendar')).toBe('/dashboard');
    expect(safeReturnPath('/login/callback')).toBe('/dashboard');
    expect(safeReturnPath('/auth')).toBe('/dashboard');
    expect(safeReturnPath('/auth/callback?code=test')).toBe('/dashboard');
    expect(safeReturnPath('/api')).toBe('/dashboard');
    expect(safeReturnPath('/api/competitions')).toBe('/dashboard');
    expect(safeReturnPath('/api/chat')).toBe('/dashboard');
  });
});
