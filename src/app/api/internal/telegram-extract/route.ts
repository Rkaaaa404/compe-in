import { after, NextRequest, NextResponse } from 'next/server';
import { runTelegramPipeline } from '@/lib/ai/telegram-pipeline';
import {
  parseBoundedJson,
  telegramExtractInputSchema,
  TELEGRAM_EXTRACT_MAX_BYTES,
} from '@/lib/validators/ai';
import { ServiceError, handleRouteError } from '@/lib/services/errors';
import { isAuthorizedInternal } from '@/lib/utils/internal-auth';

export const runtime = 'nodejs';
export const maxDuration = 300;

const NO_STORE = { 'Cache-Control': 'private, no-store' };

function callbackUrl(): string | null {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  return base ? `${base.replace(/\/$/, '')}/functions/v1/telegram-webhook` : null;
}

/**
 * Server-to-server: extracts, enriches (links, QR codes, bio link, web search)
 * and crosschecks every competition in one source for the Telegram bot.
 * With `callback`, answers 202 and posts the result to telegram-webhook later;
 * without it, answers synchronously (used for probes). Stateless: the Edge
 * Function stores drafts and saves only after the admin confirms.
 */
export async function POST(request: NextRequest) {
  try {
    const secret = process.env.TELEGRAM_IMPORT_SECRET;
    if (!isAuthorizedInternal(request.headers.get('x-internal-secret'), secret)) {
      throw new ServiceError(401, 'Unauthorized');
    }

    const parsed = telegramExtractInputSchema.safeParse(
      await parseBoundedJson(request, TELEGRAM_EXTRACT_MAX_BYTES)
    );
    if (!parsed.success) throw new ServiceError(400, 'Input impor tidak valid', parsed.error.format());
    const { callback, ...input } = parsed.data;

    if (!callback) {
      const result = await runTelegramPipeline(input, AbortSignal.timeout(280000));
      return NextResponse.json({ success: true, ...result }, { headers: NO_STORE });
    }

    const target = callbackUrl();
    if (!target) throw new ServiceError(503, 'NEXT_PUBLIC_SUPABASE_URL belum disetel');

    after(async () => {
      let result: Record<string, unknown>;
      try {
        result = { success: true, ...(await runTelegramPipeline(input, AbortSignal.timeout(280000))) };
      } catch (err: unknown) {
        result = handleRouteError(err).body;
      }
      try {
        const res = await fetch(target, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-internal-secret': secret! },
          body: JSON.stringify({ type: 'import_result', callback, result }),
          signal: AbortSignal.timeout(15000),
        });
        if (!res.ok) console.error('telegram import callback failed', res.status);
      } catch (err) {
        console.error('telegram import callback error', err instanceof Error ? err.message : err);
      }
    });

    return NextResponse.json({ success: true, accepted: true }, { status: 202, headers: NO_STORE });
  } catch (err: unknown) {
    const res = handleRouteError(err);
    return NextResponse.json(res.body, { status: res.status, headers: NO_STORE });
  }
}
