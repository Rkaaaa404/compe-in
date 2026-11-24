import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import type { User, SupabaseClient } from '@supabase/supabase-js';
import type * as AiModule from 'ai';
import type * as ProviderModule from '@/lib/ai/provider';
import { POST } from '@/app/api/chat/route';
// Mock auth
vi.mock('@/lib/supabase/auth', () => ({
  requireUser: vi.fn(),
}));

vi.mock('@/lib/ai/provider', async (importOriginal) => {
  const actual = await importOriginal<typeof ProviderModule>();
  return {
    ...actual,
    getLanguageModel: vi.fn().mockReturnValue({}),
  };
});

// Mock AI SDK streamText
vi.mock('ai', async (importOriginal) => {
  const actual = await importOriginal<typeof AiModule>();
  return {
    ...actual,
    streamText: vi.fn(),
  };
});

import { requireUser } from '@/lib/supabase/auth';
import { streamText } from 'ai';

type MockStreamTextResult = ReturnType<typeof streamText>;

describe('POST /api/chat stream transform & error notices', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireUser).mockResolvedValue({
      user: { id: 'usr-chat-1' } as unknown as User,
      supabase: {} as unknown as SupabaseClient,
      role: null,
    });
  });

  function createMockStream(chunks: Array<{ type: string; text?: string }>) {
    return new ReadableStream({
      start(controller) {
        for (const chunk of chunks) {
          controller.enqueue(chunk);
        }
        controller.close();
      },
    });
  }

  it('streams successful text deltas without limitation notice', async () => {
    vi.mocked(streamText).mockReturnValue({
      stream: createMockStream([
        { type: 'text-delta', text: 'Halo! ' },
        { type: 'text-delta', text: 'Ada lomba STACK 2026.' },
      ]),
    } as unknown as MockStreamTextResult);

    const request = new NextRequest('http://localhost:3000/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: [{ role: 'user', content: 'Info lomba hackathon' }],
      }),
    });

    const response = await POST(request);
    expect(response.status).toBe(200);
    const bodyText = await response.text();
    expect(bodyText).toBe('Halo! Ada lomba STACK 2026.');
    expect(bodyText).not.toContain('mengalami kendala');
  });

  it('appends limitation notice after partial text when tool-error occurs', async () => {
    vi.mocked(streamText).mockReturnValue({
      stream: createMockStream([
        { type: 'text-delta', text: 'Berikut beberapa lomba: STACK 2026.' },
        { type: 'tool-error', text: 'Failed to query database' },
      ]),
    } as unknown as MockStreamTextResult);

    const request = new NextRequest('http://localhost:3000/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: [{ role: 'user', content: 'Cek jadwal bentrok' }],
      }),
    });

    const response = await POST(request);
    expect(response.status).toBe(200);
    const bodyText = await response.text();
    expect(bodyText).toContain('Berikut beberapa lomba: STACK 2026.');
    expect(bodyText).toContain(
      'Sebagian jawaban mungkin belum lengkap karena pengambilan data atau layanan AI mengalami kendala. Silakan coba lagi.'
    );
    // Never leaks raw database or tool error string to the user
    expect(bodyText).not.toContain('Failed to query database');
  });

  it('appends limitation notice when provider error occurs without partial text', async () => {
    vi.mocked(streamText).mockReturnValue({
      stream: createMockStream([
        { type: 'error', text: 'Provider upstream 500 error' },
      ]),
    } as unknown as MockStreamTextResult);
    const request = new NextRequest('http://localhost:3000/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: [{ role: 'user', content: 'Lomba quantum' }],
      }),
    });

    const response = await POST(request);
    expect(response.status).toBe(200);
    const bodyText = await response.text();
    expect(bodyText).toContain(
      'Sebagian jawaban mungkin belum lengkap karena pengambilan data atau layanan AI mengalami kendala. Silakan coba lagi.'
    );
    expect(bodyText).not.toContain('Provider upstream 500 error');
  });

  it('appends no-answer message on genuinely textless completion without errors', async () => {
    vi.mocked(streamText).mockReturnValue({
      stream: createMockStream([]),
    } as unknown as MockStreamTextResult);
    const request = new NextRequest('http://localhost:3000/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: [{ role: 'user', content: 'Pertanyaan aneh' }],
      }),
    });

    const response = await POST(request);
    expect(response.status).toBe(200);
    const bodyText = await response.text();
    expect(bodyText).toContain(
      '[Maaf, asisten tidak menghasilkan jawaban untuk pertanyaan ini.]'
    );
  });
});
