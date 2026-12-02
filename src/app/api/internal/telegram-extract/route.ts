import { NextRequest, NextResponse } from 'next/server';
import { extractCompetitions, type MultiExtractionSource } from '@/lib/ai/extract';
import { verifyExtractions } from '@/lib/ai/verify-extraction';
import { extractionToImportItem, isInstagramUrl } from '@/lib/ai/telegram-import';
import { downloadInstagramImages, fetchInstagramPost } from '@/lib/ai/instagram';
import { fetchSourceText } from '@/lib/ai/fetch-source';
import {
  parseBoundedJson,
  telegramExtractInputSchema,
  TELEGRAM_EXTRACT_MAX_BYTES,
} from '@/lib/validators/ai';
import { ServiceError, handleRouteError } from '@/lib/services/errors';
import { isAuthorizedInternal } from '@/lib/utils/internal-auth';

export const runtime = 'nodejs';
export const maxDuration = 120;

const NO_STORE = { 'Cache-Control': 'private, no-store' };

/**
 * Server-to-server: extracts and crosschecks every competition in one source
 * (Instagram post, web page, or photos) for the Telegram bot. Stateless: the
 * Edge Function stores the drafts and performs the save after confirmation.
 */
export async function POST(request: NextRequest) {
  try {
    if (!isAuthorizedInternal(request.headers.get('x-internal-secret'), process.env.TELEGRAM_IMPORT_SECRET)) {
      throw new ServiceError(401, 'Unauthorized');
    }

    const parsed = telegramExtractInputSchema.safeParse(
      await parseBoundedJson(request, TELEGRAM_EXTRACT_MAX_BYTES)
    );
    if (!parsed.success) throw new ServiceError(400, 'Input impor tidak valid', parsed.error.format());
    const input = parsed.data;

    const signal = AbortSignal.timeout(110000);
    const source: MultiExtractionSource = {
      text: input.caption ?? '',
      images: (input.images ?? []).map((img) => ({
        image: Buffer.from(img.data, 'base64'),
        mediaType: img.mediaType,
      })),
    };

    if (input.url && isInstagramUrl(input.url)) {
      const post = await fetchInstagramPost(input.url, signal);
      source.text = [post.owner ? `Akun: @${post.owner}` : '', post.caption, source.text].filter(Boolean).join('\n\n');
      source.images.push(...(await downloadInstagramImages(post.images, signal)));
    } else if (input.url) {
      source.text = [await fetchSourceText(input.url, signal), source.text].filter(Boolean).join('\n\n');
    }

    if (!source.text?.trim() && source.images.length === 0) {
      throw new ServiceError(422, 'Sumber tidak memuat teks atau gambar yang bisa dibaca');
    }

    const extracted = await extractCompetitions(source, signal);
    const { drafts, summary } = await verifyExtractions(source, extracted, signal);
    const items = drafts.map((d) => extractionToImportItem(d, input.url ?? null));

    return NextResponse.json(
      { success: true, items, verification: summary, imageCount: source.images.length },
      { headers: NO_STORE }
    );
  } catch (err: unknown) {
    const res = handleRouteError(err);
    return NextResponse.json(res.body, { status: res.status, headers: NO_STORE });
  }
}
