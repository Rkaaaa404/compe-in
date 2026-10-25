import { NextRequest } from 'next/server';
import { streamText, isStepCount, createTextStreamResponse } from 'ai';
import { requireUser } from '@/lib/supabase/auth';
import { getLanguageModel, getSystemPrompt } from '@/lib/ai/provider';
import { createChatTools } from '@/lib/ai/tools';
import { chatInputSchema, parseBoundedJson } from '@/lib/validators/ai';
import { ServiceError } from '@/lib/services/errors';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  try {
    // 1. Authenticate user before body parsing or model execution
    const { user } = await requireUser();

    // 2. Bound raw JSON body to 128 KiB
    const rawBody = await parseBoundedJson(request, 131072);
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

    const { messages } = parseResult.data;

    // 3. Obtain model and read-only user-scoped tools
    const model = getLanguageModel('gemini-2.5-flash');
    const tools = createChatTools(user.id);

    // 4. Combined abort signal: abort when client disconnects or timeout hits at 50s
    const timeoutSignal = AbortSignal.timeout(50000);
    const combinedSignal = AbortSignal.any([request.signal, timeoutSignal]);

    // 5. Stream text with multi-turn tool calling
    const result = streamText({
      model,
      system: getSystemPrompt(),
      messages,
      tools,
      stopWhen: isStepCount(5),
      prepareStep: ({ stepNumber }) => {
        if (stepNumber === 4) {
          return { toolChoice: 'none' };
        }
      },
      maxOutputTokens: 2048,
      abortSignal: combinedSignal,
    });
    // 6. TransformStream: filter and forward only text-delta.text
    let hasEmittedText = false;
    let hasEncounteredError = false;

    type TextPart = {
      type: string;
      text?: string;
    };

    const textTransformStream = new TransformStream<TextPart, string>({
      transform(chunk, controller) {
        if (chunk.type === 'text-delta' && typeof chunk.text === 'string') {
          hasEmittedText = true;
          controller.enqueue(chunk.text);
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
    return createTextStreamResponse({ stream: outputStream });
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
