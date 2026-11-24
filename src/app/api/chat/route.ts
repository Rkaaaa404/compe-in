import { NextRequest } from 'next/server';
import { streamText, isStepCount, createTextStreamResponse, type ModelMessage } from 'ai';
import { requireUser } from '@/lib/supabase/auth';
import { getLanguageModel, getSystemPrompt } from '@/lib/ai/provider';
import { createChatTools } from '@/lib/ai/tools';
import { ACTION_TOOL_NAMES } from '@/lib/ai/agent-tools';
import {
  ACTION_NONCE_HEADER,
  chatActionSchema,
  createActionNonce,
  encodeActionMarker,
  neutralizeMarkers,
} from '@/lib/ai/actions';
import { CHAT_BODY_MAX_BYTES, chatInputSchema, parseBoundedJson } from '@/lib/validators/ai';
import { ServiceError } from '@/lib/services/errors';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  try {
    // 1. Authenticate user before body parsing or model execution
    const { user } = await requireUser();

    // 2. Bound raw JSON body (text history plus at most one compressed image)
    const rawBody = await parseBoundedJson(request, CHAT_BODY_MAX_BYTES);
    const parseResult = chatInputSchema.safeParse(rawBody);

    if (!parseResult.success) {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'Format percakapan tidak valid',
          details: parseResult.error.format(),
        }),
        {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }

    const { messages: history, attachment } = parseResult.data;
    if (attachment && history[history.length - 1].role !== 'user') {
      return new Response(
        JSON.stringify({ success: false, error: 'Lampiran harus menyertai pesan pengguna terakhir' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // The poster (if any) is shown to the model with the last user message
    const messages: ModelMessage[] = history.map((m, i) =>
      attachment && i === history.length - 1
        ? {
            role: 'user',
            content: [
              { type: 'text', text: m.content },
              { type: 'image', image: attachment.dataUrl, mediaType: attachment.mediaType },
            ],
          }
        : m
    );

    // 3. Obtain model and user-scoped tools (writes only ever become proposal cards)
    const model = getLanguageModel('gemini-2.5-flash');
    const tools = createChatTools(user.id, attachment ?? null);
    const actionNonce = createActionNonce();

    // 4. Combined abort signal: abort when client disconnects or timeout hits at 50s
    const timeoutSignal = AbortSignal.timeout(50000);
    const combinedSignal = AbortSignal.any([request.signal, timeoutSignal]);

    // 5. Stream text with multi-turn tool calling
    const result = streamText({
      model,
      system: getSystemPrompt(),
      messages,
      tools,
      stopWhen: isStepCount(8),
      prepareStep: ({ stepNumber }) => {
        if (stepNumber === 7) {
          return { toolChoice: 'none' };
        }
      },
      maxOutputTokens: 2048,
      abortSignal: combinedSignal,
    });
    // 6. TransformStream: forward text deltas, and turn proposal tool results into
    //    nonce-tagged action-card markers (the only way a card can appear)
    let hasEmittedText = false;
    let hasEncounteredError = false;

    type TextPart = {
      type: string;
      text?: string;
      toolName?: string;
      output?: unknown;
    };

    const textTransformStream = new TransformStream<TextPart, string>({
      transform(chunk, controller) {
        if (chunk.type === 'text-delta' && typeof chunk.text === 'string') {
          hasEmittedText = true;
          controller.enqueue(neutralizeMarkers(chunk.text));
        } else if (chunk.type === 'tool-result' && chunk.toolName && ACTION_TOOL_NAMES.has(chunk.toolName)) {
          const output = chunk.output as { ok?: boolean; action?: unknown } | undefined;
          const action = output?.ok ? chatActionSchema.safeParse(output.action) : null;
          if (action?.success) {
            hasEmittedText = true;
            controller.enqueue(encodeActionMarker(action.data, actionNonce));
          }
        } else if (
          chunk.type === 'error' ||
          chunk.type === 'tool-error' ||
          chunk.type === 'abort'
        ) {
          hasEncounteredError = true;
        }
      },
      flush(controller) {
        if (request.signal.aborted) {
          return;
        }

        if (hasEncounteredError) {
          controller.enqueue(
            '\n\nSebagian jawaban mungkin belum lengkap karena pengambilan data atau layanan AI mengalami kendala. Silakan coba lagi.'
          );
        } else if (!hasEmittedText) {
          controller.enqueue(
            '\n\n[Maaf, asisten tidak menghasilkan jawaban untuk pertanyaan ini.]'
          );
        }
      },
    });

    const outputStream = result.stream.pipeThrough(textTransformStream);
    return createTextStreamResponse({
      stream: outputStream,
      headers: { [ACTION_NONCE_HEADER]: actionNonce, 'Cache-Control': 'private, no-store' },
    });
  } catch (err: unknown) {
    if (err instanceof ServiceError) {
      return new Response(
        JSON.stringify({ success: false, error: err.message }),
        {
          status: err.status,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }

    const errStr = err instanceof Error ? err.message : String(err);

    // Check for quota/rate limit error
    if (
      errStr.includes('429') ||
      errStr.includes('quota') ||
      errStr.includes('RESOURCE_EXHAUSTED')
    ) {
      return new Response(
        JSON.stringify({
          success: false,
          error:
            'Batas kuota API Gemini telah tercapai. Silakan coba beberapa saat lagi.',
        }),
        {
          status: 429,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }

    // Check for timeout
    if (errStr.includes('timeout') || (err instanceof Error && err.name === 'TimeoutError')) {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'Waktu tunggu permintaan habis (timeout 50 detik)',
        }),
        {
          status: 504,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }

    console.error('[Chat API Error]:', err);

    return new Response(
      JSON.stringify({
        success: false,
        error: 'Terjadi kendala saat memproses percakapan dengan AI.',
      }),
      {
        status: 502,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }
}
