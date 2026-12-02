import { describe, expect, it, vi } from 'vitest';
import { toCreateRpcPayload } from '@/lib/utils/competition-payload';
import { extractionToImportItem, isInstagramUrl } from '@/lib/ai/telegram-import';
import { applyVerification, compactDrafts, verifyExtractions, MAX_VERIFY_ROUNDS } from '@/lib/ai/verify-extraction';
import { isAllowedInstagramImage } from '@/lib/ai/instagram';
import { isAuthorizedInternal } from '@/lib/utils/internal-auth';
import { telegramExtractInputSchema, type ExtractionOutput, type VerificationOutput } from '@/lib/validators/ai';
import {
  buildDraftCard,
  buildVerificationLine,
  parseImportCallback,
  pickPhoto,
  splitUrlMessage,
} from '../../supabase/functions/_shared/import';

const UUID = '0b6f1c1e-2a3b-4c5d-8e9f-0a1b2c3d4e5f';

function draft(overrides: Partial<ExtractionOutput> = {}): ExtractionOutput {
  return {
    name: 'Hackathon Contoh 2026',
    organizer: 'Panitia',
    category: 'hackathon',
    level: 'national',
    description: 'Deskripsi',
    prize_pool_idr: 10000000,
    prize_details: null,
    team_size_min: 1,
    team_size_max: 3,
    website_url: null,
    guidebook_url: null,
    source_url: null,
    instagram_url: null,
    contact_url: null,
    stages: [
      { name: 'Pendaftaran', type: 'registration', is_attendance_required: false, start_date: '2026-12-01T00:00:00+07:00', end_date: '2026-12-10T23:59:00+07:00', is_free: true, price_idr: 0, price_note: null },
      { name: 'Final', type: 'event', is_attendance_required: true, start_date: '2026-12-20T09:00:00+07:00', end_date: '2026-12-20T17:00:00+07:00', is_free: true, price_idr: 0, price_note: null },
    ],
    ...overrides,
  };
}

describe('toCreateRpcPayload', () => {
  it('matches the web form payload shape', () => {
    const args = toCreateRpcPayload({
      competition: { name: 'Lomba UI/UX Keren', category: 'ui_ux', visibility: 'public', audience_workspace_ids: [] },
      stages: [{ name: 'Daftar', type: 'registration', is_attendance_required: false, start_date: '2026-12-01T00:00:00+07:00', end_date: '2026-12-02T00:00:00+07:00', is_free: false, price_idr: 50000, price_note: '', sort_order: 0 }],
    });
    expect(args.p_competition).toMatchObject({ name: 'Lomba UI/UX Keren', slug: 'lomba-uiux-keren', category: 'ui_ux', website_url: null, visibility: 'public', audience_workspace_ids: [] });
    expect(args.p_stages[0]).toMatchObject({ price_idr: 50000, is_free: false, price_note: null, sort_order: 0 });
  });
});

describe('extractionToImportItem', () => {
  it('produces a saveable RPC payload with WIB summary lines', () => {
    const item = extractionToImportItem(draft(), 'https://www.instagram.com/p/ABCDE/');
    expect(item.saveable).toBe(true);
    expect(item.rpc!.p_competition.source_url).toBe('https://www.instagram.com/p/ABCDE/');
    expect(item.rpc!.p_competition.website_url).toBeNull(); // an IG post is not the website
    expect(item.rpc!.p_stages[0].start_date).toBe('2026-11-30T17:00:00.000Z');
    expect(item.summary.some((l) => l.includes('Pendaftaran: 1 Des – 10 Des 2026'))).toBe(true);
  });

  it('drops undated stages, fills single dates and warns about unknown fees', () => {
    const item = extractionToImportItem(
      draft({
        stages: [
          { name: 'Deadline', type: 'submission', is_attendance_required: false, start_date: null, end_date: '2026-12-05T23:59:00+07:00', is_free: null },
          { name: 'Final', type: 'event', is_attendance_required: true, start_date: null, end_date: null },
        ],
      }),
      'https://example.com/lomba'
    );
    expect(item.saveable).toBe(true);
    expect(item.rpc!.p_stages).toHaveLength(1);
    expect(item.rpc!.p_stages[0].start_date).toBe(item.rpc!.p_stages[0].end_date);
    expect(item.rpc!.p_competition.website_url).toBe('https://example.com/lomba');
    expect(item.warnings).toContain('1 tahap tanpa tanggal tidak disertakan');
    expect(item.warnings).toContain('Biaya tidak disebutkan, dianggap gratis');
  });

  it('is not saveable without any dated stage', () => {
    const item = extractionToImportItem(draft({ stages: [] }), null);
    expect(item.saveable).toBe(false);
    expect(item.rpc).toBeNull();
  });

  it('marks paid stages', () => {
    const item = extractionToImportItem(draft({ stages: [{ ...draft().stages[0], is_free: false, price_idr: 75000 }] }));
    expect(item.rpc!.p_stages[0]).toMatchObject({ is_free: false, price_idr: 75000 });
  });
});

describe('applyVerification', () => {
  const result = (r: Partial<VerificationOutput>): VerificationOutput => ({ corrections: [], unsupported: [], confidence: 'high', ...r });

  it('applies valid corrections and ignores invalid ones', () => {
    const out = applyVerification([draft()], result({
      corrections: [
        { index: 0, field: 'prize_pool_idr', value: '15.000.000', quote: 'Total Rp15.000.000' },
        { index: 0, field: 'stages.0.end_date', value: '2026-12-12T23:59:00+07:00', quote: 'diperpanjang 12 Des' },
        { index: 0, field: 'category', value: 'not-a-category', quote: 'x' },
        { index: 0, field: 'created_by', value: 'evil', quote: 'x' },
        { index: 5, field: 'name', value: 'Out of range', quote: 'x' },
      ],
    }));
    expect(out.corrected).toBe(2);
    expect(out.drafts[0].prize_pool_idr).toBe(15000000);
    expect(out.drafts[0].stages[0].end_date).toBe('2026-12-12T23:59:00+07:00');
    expect(out.drafts[0].category).toBe('hackathon');
  });

  it('clears unsupported claims and removes unsupported stages, but never the name', () => {
    const out = applyVerification([draft()], result({
      unsupported: [
        { index: 0, field: 'description' },
        { index: 0, field: 'stages.0' },
        { index: 0, field: 'name' },
      ],
    }));
    expect(out.removed).toBe(2);
    expect(out.drafts[0].description).toBeNull();
    expect(out.drafts[0].stages.map((s) => s.name)).toEqual(['Final']);
    expect(out.drafts[0].name).toBe('Hackathon Contoh 2026');
  });

  it('compacts drafts to non-empty fields and stage tuples', () => {
    const json = JSON.parse(compactDrafts([draft()]));
    expect(json[0]).not.toHaveProperty('website_url');
    expect(json[0].stages[0]).toEqual(['Pendaftaran', 'registration', '2026-12-01T00:00:00+07:00', '2026-12-10T23:59:00+07:00', 'gratis']);
  });
});

describe('verifyExtractions', () => {
  const lowConfidence: VerificationOutput = {
    corrections: [0, 1, 2, 3].map(() => ({ index: 0, field: 'organizer', value: 'Panitia Baru', quote: 'q' })),
    unsupported: [],
    confidence: 'low',
  };

  it('runs a second, full-resolution round only for unsure image checks', async () => {
    const verify = vi.fn().mockResolvedValue(lowConfidence);
    const { summary } = await verifyExtractions({ text: 't', images: [{ image: 'x', mediaType: 'image/jpeg' }] }, [draft()], undefined, verify);
    expect(verify).toHaveBeenCalledTimes(MAX_VERIFY_ROUNDS);
    expect(verify.mock.calls.map((c) => c[2])).toEqual([true, false]);
    expect(summary.rounds).toBe(2);
  });

  it('stops after one round for text sources or confident results', async () => {
    const verify = vi.fn().mockResolvedValue(lowConfidence);
    await verifyExtractions({ text: 't', images: [] }, [draft()], undefined, verify);
    expect(verify).toHaveBeenCalledTimes(1);
  });

  it('keeps drafts unchanged when the verifier fails', async () => {
    const verify = vi.fn().mockRejectedValue(new Error('quota'));
    const { drafts, summary } = await verifyExtractions({ text: 't', images: [] }, [draft()], undefined, verify);
    expect(drafts[0]).toEqual(draft());
    expect(summary.rounds).toBe(0);
    expect(buildVerificationLine(summary)).toContain('tidak berjalan');
  });

  it('skips the call entirely when nothing was extracted', async () => {
    const verify = vi.fn();
    await verifyExtractions({ text: 't', images: [] }, [], undefined, verify);
    expect(verify).not.toHaveBeenCalled();
  });
});

describe('internal route guards', () => {
  it('checks the shared secret in constant time', () => {
    const secret = 's'.repeat(32);
    expect(isAuthorizedInternal(secret, secret)).toBe(true);
    expect(isAuthorizedInternal('wrong', secret)).toBe(false);
    expect(isAuthorizedInternal(null, secret)).toBe(false);
    expect(isAuthorizedInternal('short', 'short')).toBe(false); // too-short secrets disable the route
  });

  it('only downloads images from Instagram CDN hosts over https', () => {
    expect(isAllowedInstagramImage('https://scontent-sin6-3.cdninstagram.com/v/x.jpg')).toBe(true);
    expect(isAllowedInstagramImage('https://scontent.xx.fbcdn.net/v/x.jpg')).toBe(true);
    expect(isAllowedInstagramImage('http://scontent.cdninstagram.com/x.jpg')).toBe(false);
    expect(isAllowedInstagramImage('https://cdninstagram.com.evil.example/x.jpg')).toBe(false);
    expect(isAllowedInstagramImage('https://169.254.169.254/latest')).toBe(false);
  });

  it('recognizes Instagram links', () => {
    expect(isInstagramUrl('https://www.instagram.com/p/ABC/')).toBe(true);
    expect(isInstagramUrl('https://instagram.com.evil.example/p/ABC/')).toBe(false);
  });

  it('requires at least one source in the input', () => {
    expect(telegramExtractInputSchema.safeParse({}).success).toBe(false);
    expect(telegramExtractInputSchema.safeParse({ url: 'ftp://x' }).success).toBe(false);
    expect(telegramExtractInputSchema.safeParse({ images: [{ mediaType: 'image/jpeg', data: 'QUJD' }] }).success).toBe(true);
  });
});

describe('bot helpers', () => {
  it('parses import callback data', () => {
    expect(parseImportCallback(`imp:s:${UUID}`)).toEqual({ kind: 'save', draftId: UUID });
    expect(parseImportCallback(`imp:xa:${UUID}`)).toEqual({ kind: 'skip_all', batchId: UUID });
    expect(parseImportCallback('imp:p')).toEqual({ kind: 'process_media' });
    expect(parseImportCallback('imp:s:not-a-uuid')).toBeNull();
    expect(parseImportCallback('other:s')).toBeNull();
    expect(`imp:sa:${UUID}`.length).toBeLessThanOrEqual(64);
  });

  it('splits the first URL from a message', () => {
    expect(splitUrlMessage('cek ini https://www.instagram.com/p/ABC/?igsh=x, makasih')).toEqual({
      url: 'https://www.instagram.com/p/ABC/?igsh=x',
      rest: 'cek ini makasih',
    });
    expect(splitUrlMessage('tidak ada link')).toBeNull();
  });

  it('picks the largest photo size up to 1280 px', () => {
    const sizes = [
      { file_id: 's', width: 90, height: 90 },
      { file_id: 'm', width: 1280, height: 1280 },
      { file_id: 'l', width: 2560, height: 2560 },
    ];
    expect(pickPhoto(sizes)?.file_id).toBe('m');
    expect(pickPhoto([{ file_id: 'l', width: 2560, height: 1440 }])?.file_id).toBe('l');
    expect(pickPhoto([])).toBeNull();
  });

  it('escapes card content and flags duplicates', () => {
    const card = buildDraftCard(
      { rpc: null, name: '<b>X</b>', summary: ['A & B'], warnings: ['w'], saveable: false },
      1,
      [{ name: 'Lama', slug: 'lama' }],
      'https://app.example'
    );
    expect(card).toContain('&lt;b&gt;X&lt;/b&gt;');
    expect(card).toContain('A &amp; B');
    expect(card).toContain('https://app.example/competitions/lama');
    expect(card).toContain('Tidak bisa disimpan otomatis');
  });
});
