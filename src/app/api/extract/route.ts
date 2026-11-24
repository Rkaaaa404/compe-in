import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/supabase/auth';
import { extractCompetition } from '@/lib/ai/extract';
import { fetchSourceText, cleanHtmlToText } from '@/lib/ai/fetch-source';
import {
  extractionInputSchema,
  parseBoundedJson,
} from '@/lib/validators/ai';
import { ServiceError, handleRouteError } from '@/lib/services/errors';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  try {
    // 1. Authenticate user before body parsing or external calls
    await requireUser();

    // 2. Bound payload to 128 KiB
    const rawBody = await parseBoundedJson(request, 131072);
    const parseResult = extractionInputSchema.safeParse(rawBody);

    if (!parseResult.success) {
      throw new ServiceError(400, 'Format input ekstraksi tidak valid', parseResult.error.format());
    }

    const input = parseResult.data;

    // 3. Setup timeout abort at 50s
    const timeoutSignal = AbortSignal.timeout(50000);

    // 4. Resolve source text (fetch safely with SSRF defense if URL)
    let sourceContent = '';
    let sourceUrl: string | null = null;

    if (input.url) {
      sourceUrl = input.url;
      sourceContent = await fetchSourceText(input.url, timeoutSignal);
    } else if (input.text) {
      sourceContent = cleanHtmlToText(input.text);
    }

    if (!sourceContent.trim()) {
      throw new ServiceError(400, 'Teks sumber kosong atau tidak memuat informasi teks yang dapat dianalisis');
    }

    // 5. Extract structured data (shared with the chat assistant)
    const extracted = await extractCompetition({ kind: 'text', text: sourceContent }, timeoutSignal);

    // Ensure source_url is populated from fetched URL if absent
    if (sourceUrl && !extracted.source_url) {
      extracted.source_url = sourceUrl;
    }

    return NextResponse.json({
      success: true,
      data: extracted,
    });
  } catch (err: unknown) {
    const errorResponse = handleRouteError(err);
    return NextResponse.json(errorResponse.body, { status: errorResponse.status });
  }
}
