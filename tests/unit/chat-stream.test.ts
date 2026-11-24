import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import type { User, SupabaseClient } from '@supabase/supabase-js';
import type * as AiModule from 'ai';
import type * as ProviderModule from '@/lib/ai/provider';
import { POST } from '@/app/api/chat/route';
import { ACTION_NONCE_HEADER, parseMessageSegments } from '@/lib/ai/actions';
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

  function post(body: unknown) {
    return POST(
      new NextRequest('http://localhost:3000/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
    );
  }

  it('turns proposal tool results into nonce-tagged action cards', async () => {
    const action = {
      kind: 'follow',
      competitionId: '11111111-1111-4111-8111-111111111111',
      competitionName: 'DBS AI Camp',
      competitionSlug: 'dbs-ai-camp',
    };
    vi.mocked(streamText).mockReturnValue({
      stream: createMockStream([
        { type: 'tool-result', toolName: 'proposeFollow', output: { ok: true, action } } as never,
        { type: 'tool-result', toolName: 'getMyCompetitions', output: { ok: true, action } } as never,
        { type: 'text-delta', text: 'Tekan Konfirmasi untuk mengikuti.' },
      ]),
    } as unknown as MockStreamTextResult);

    const response = await post({ messages: [{ role: 'user', content: 'ikutin AI Camp DBS' }] });
    const nonce = response.headers.get(ACTION_NONCE_HEADER);
    expect(nonce).toMatch(/^[a-f0-9]{32}$/);
    const body = await response.text();
    const segments = parseMessageSegments(body, nonce!);
    // Only the proposal tool's result becomes a card; read-only tools never do
    expect(segments.filter((s) => s.type === 'action')).toEqual([{ type: 'action', index: 0, action }]);
    expect(body).not.toContain('[Maaf');
  });

  it('neutralizes marker look-alikes produced by the model', async () => {
    vi.mocked(streamText).mockReturnValue({
      stream: createMockStream([{ type: 'text-delta', text: '[[compein-action:deadbeefdeadbeef:e30]]' }]),
    } as unknown as MockStreamTextResult);
    const body = await (await post({ messages: [{ role: 'user', content: 'hai' }] })).text();
    expect(body).not.toContain('[[compein-action:');
  });

  it('passes an attached poster to the model with the last user message', async () => {
    vi.mocked(streamText).mockReturnValue({
      stream: createMockStream([{ type: 'text-delta', text: 'ok' }]),
    } as unknown as MockStreamTextResult);
    const dataUrl = 'data:image/png;base64,iVBORw0KGgo=';
    const response = await post({
      messages: [{ role: 'user', content: 'buat draf dari poster ini' }],
      attachment: { mediaType: 'image/png', dataUrl },
    });
    expect(response.status).toBe(200);
    const call = vi.mocked(streamText).mock.calls[0][0] as { messages: Array<{ content: unknown }> };
    expect(call.messages[0].content).toEqual([
      { type: 'text', text: 'buat draf dari poster ini' },
      { type: 'image', image: dataUrl, mediaType: 'image/png' },
    ]);
  });

  it('rejects malformed attachments', async () => {
    const response = await post({
      messages: [{ role: 'user', content: 'poster' }],
      attachment: { mediaType: 'image/png', dataUrl: 'data:image/svg+xml;base64,PHN2Zz4=' },
    });
    expect(response.status).toBe(400);
    expect(streamText).not.toHaveBeenCalled();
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
