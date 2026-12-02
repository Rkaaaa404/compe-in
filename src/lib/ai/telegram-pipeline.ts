import { extractCompetitions, type MultiExtractionSource } from '@/lib/ai/extract';
import { enrichDrafts } from '@/lib/ai/enrich';
import { verifyExtractions, type VerificationSummary } from '@/lib/ai/verify-extraction';
import { extractionToImportItem, isInstagramUrl, type TelegramImportItem } from '@/lib/ai/telegram-import';
import { downloadInstagramImages, fetchInstagramPost } from '@/lib/ai/instagram';
import { fetchSourceText } from '@/lib/ai/fetch-source';
import { readQrUrls } from '@/lib/ai/qr';
import { ServiceError } from '@/lib/services/errors';
import type { TelegramExtractInput } from '@/lib/validators/ai';

export interface TelegramPipelineResult {
  items: TelegramImportItem[];
  verification: VerificationSummary;
  enrichment: { fetched: number; used: number; searched: number; qr: number };
  imageCount: number;
}

/**
 * extract -> enrich (links, QR, bio link, web search) -> crosscheck against
 * everything that was read -> card items. Shared by the sync and callback modes
 * of /api/internal/telegram-extract.
 */
export async function runTelegramPipeline(input: TelegramExtractInput, signal: AbortSignal): Promise<TelegramPipelineResult> {
  const source: MultiExtractionSource = {
    text: input.caption ?? '',
    images: (input.images ?? []).map((img) => ({ image: Buffer.from(img.data, 'base64'), mediaType: img.mediaType })),
  };
  const extraLinks: string[] = [];

  if (input.url && isInstagramUrl(input.url)) {
    const post = await fetchInstagramPost(input.url, signal);
    source.text = [post.owner ? `Akun: @${post.owner}` : '', post.caption, source.text].filter(Boolean).join('\n\n');
    source.images.push(...(await downloadInstagramImages(post.images, signal)));
    if (post.bioUrl) extraLinks.push(post.bioUrl);
  } else if (input.url) {
    source.text = [await fetchSourceText(input.url, signal), source.text].filter(Boolean).join('\n\n');
  }

  let qr = 0;
  for (const img of source.images) {
    if (typeof img.image === 'string') continue;
    const found = readQrUrls(img.image, img.mediaType);
    qr += found.length;
    extraLinks.push(...found);
  }

  if (!source.text?.trim() && source.images.length === 0) {
    throw new ServiceError(422, 'Sumber tidak memuat teks atau gambar yang bisa dibaca');
  }

  const extracted = await extractCompetitions(source, signal);
  const enriched = await enrichDrafts({
    drafts: extracted,
    sourceText: source.text ?? '',
    extraLinks,
    sourceUrl: input.url ?? null,
    signal,
  });

  const checkSource: MultiExtractionSource = {
    text: [source.text, enriched.extraText].filter(Boolean).join('\n\n'),
    images: source.images,
    files: enriched.files,
  };
  const { drafts, summary } = await verifyExtractions(checkSource, enriched.drafts, signal);

  const items = drafts.map((d, i) => {
    const item = extractionToImportItem(d, input.url ?? null);
    item.enrichedFrom = enriched.usedPages
      .filter((p) => p.index === i)
      .map((p) => ({ url: p.url, viaSearch: p.viaSearch }));
    return item;
  });

  return {
    items,
    verification: summary,
    enrichment: { fetched: enriched.fetched, used: enriched.usedPages.length, searched: enriched.searched, qr },
    imageCount: source.images.length,
  };
}
