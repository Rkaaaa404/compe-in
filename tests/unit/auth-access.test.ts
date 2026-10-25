import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { requirePageUser, requireUser } from '@/lib/supabase/auth';
import { updateSession } from '@/lib/supabase/proxy';
import { safeReturnPath } from '@/lib/utils/navigation';
import { ServiceError } from '@/lib/services/errors';
import { GET as competitionsGet } from '@/app/api/competitions/route';
import { GET as competitionDetailGet } from '@/app/api/competitions/[id]/route';

// Mock server auth and client
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
}));

import { createClient } from '@/lib/supabase/server';

describe('Auth Access Controls', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('safeReturnPath', () => {
    it('normalizes internal auth/api paths and root to /dashboard', () => {
      expect(safeReturnPath('/')).toBe('/dashboard');
      expect(safeReturnPath('/login')).toBe('/dashboard');
      expect(safeReturnPath('/login?next=/calendar')).toBe('/dashboard');
      expect(safeReturnPath('/auth')).toBe('/dashboard');
      expect(safeReturnPath('/auth/callback?code=abc')).toBe('/dashboard');
      expect(safeReturnPath('/api')).toBe('/dashboard');
      expect(safeReturnPath('/api/competitions')).toBe('/dashboard');
    });

    it('preserves valid application paths with query and hash', () => {
      expect(safeReturnPath('/dashboard?category=hackathon')).toBe(
        '/dashboard?category=hackathon'
      );
      expect(safeReturnPath('/competitions/stack-2026?tab=stages#rules')).toBe(
        '/competitions/stack-2026?tab=stages#rules'
      );
      expect(safeReturnPath('/calendar')).toBe('/calendar');
    });

    it('rejects external origins and protocol relative paths', () => {
      expect(safeReturnPath('https://evil.com/phishing')).toBe('/dashboard');
      expect(safeReturnPath('//evil.com')).toBe('/dashboard');
      expect(safeReturnPath('/\\evil.com')).toBe('/dashboard');
    });
  });

  describe('requirePageUser adapter', () => {
    it('redirects 401 to /login?next=...', async () => {
      vi.mocked(createClient).mockResolvedValue({
        auth: {
          getUser: vi.fn().mockResolvedValue({
            data: { user: null },
            error: { message: 'No session' },
          }),
        },
      } as unknown as SupabaseClient);

      await expect(
        requirePageUser('/competitions/stack-2026?tab=stages')
      ).rejects.toThrow();
    });

    it('rethrows 503 outage errors without redirecting to login', async () => {
      vi.mocked(createClient).mockResolvedValue({
        auth: {
          getUser: vi.fn().mockResolvedValue({
            data: { user: null },
            error: { status: 503, message: 'Backend unreachable' },
          }),
        },
      } as unknown as SupabaseClient);

      await expect(requirePageUser('/dashboard')).rejects.toThrowError(
        ServiceError
      );
      try {
        await requirePageUser('/dashboard');
      } catch (err: unknown) {
        expect(err instanceof ServiceError && err.status === 503).toBe(true);
      }
    });

    it('returns session for valid authenticated user', async () => {
      const mockUser = { id: 'usr-123', email: 'test@example.com' };
      const mockSupabase = {
        auth: {
          getUser: vi.fn().mockResolvedValue({
            data: { user: mockUser },
            error: null,
          }),
        },
      };
      vi.mocked(createClient).mockResolvedValue(mockSupabase as unknown as SupabaseClient);

      const session = await requirePageUser('/dashboard');
      expect(session.user).toEqual(mockUser);
      expect(session.supabase).toBe(mockSupabase);
    });
  });

  describe('API route GET protection', () => {
    it('GET /api/competitions returns 401 when unauthenticated', async () => {
      vi.mocked(createClient).mockResolvedValue({
        auth: {
          getUser: vi.fn().mockResolvedValue({
            data: { user: null },
            error: { message: 'Unauthorized' },
          }),
        },
      } as unknown as SupabaseClient);

      const request = new NextRequest('http://localhost:3000/api/competitions');
      const response = await competitionsGet(request);
      expect(response.status).toBe(401);
      const body = await response.json();
      expect(body.success).toBe(false);
    });

    it('GET /api/competitions/[id] returns 401 when unauthenticated', async () => {
      vi.mocked(createClient).mockResolvedValue({
        auth: {
          getUser: vi.fn().mockResolvedValue({
            data: { user: null },
            error: { message: 'Unauthorized' },
          }),
        },
      } as unknown as SupabaseClient);

      const request = new NextRequest(
        'http://localhost:3000/api/competitions/stack-2026'
      );
      const response = await competitionDetailGet(request, {
        params: Promise.resolve({ id: 'stack-2026' }),
      });
      expect(response.status).toBe(401);
    });

    it('GET /api/competitions returns 503 during auth outage', async () => {
      vi.mocked(createClient).mockRejectedValue(new Error('Connection failure'));

      const request = new NextRequest('http://localhost:3000/api/competitions');
      const response = await competitionsGet(request);
      expect(response.status).toBe(503);
    });
  });

  describe('updateSession proxy gate', () => {
    const originalEnv = { ...process.env };

    beforeEach(() => {
      process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://valid-supabase.co';
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'valid-anon-key';
    });

    it('redirects anonymous page visits to /login?next=...', async () => {
      const request = new NextRequest(
        'http://localhost:3000/calendar?view=month'
      );
      const response = await updateSession(request);
      expect(response.status).toBe(307);
      expect(response.headers.get('location')).toBe(
        'http://localhost:3000/login?next=%2Fcalendar%3Fview%3Dmonth'
      );
    });

    it('redirects anonymous root / visit to /login?next=%2Fdashboard', async () => {
      const request = new NextRequest('http://localhost:3000/');
      const response = await updateSession(request);
      expect(response.status).toBe(307);
      expect(response.headers.get('location')).toBe(
        'http://localhost:3000/login?next=%2Fdashboard'
      );
    });

    it('lets API requests pass without redirect', async () => {
      const request = new NextRequest('http://localhost:3000/api/competitions');
      const response = await updateSession(request);
      expect(response.status).toBe(200);
      expect(response.headers.get('location')).toBeNull();
    });

    it('lets /login and /auth/callback pass for anonymous users', async () => {
      const loginReq = new NextRequest('http://localhost:3000/login');
      const loginRes = await updateSession(loginReq);
      expect(loginRes.status).toBe(200);

      const callbackReq = new NextRequest(
        'http://localhost:3000/auth/callback?code=test-code'
      );
      const callbackRes = await updateSession(callbackReq);
      expect(callbackRes.status).toBe(200);
    });
  });
});
