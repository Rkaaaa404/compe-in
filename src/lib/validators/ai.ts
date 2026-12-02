import { z } from 'zod/v4';
import { ServiceError } from '@/lib/services/errors';
import { CHAT_ATTACHMENT_MAX_CHARS } from '@/lib/ai/chat-constants';

// ---------------------------------------------------------------------------
// 1. Extraction Input Schema (strictly one nonblank source)
// ---------------------------------------------------------------------------

export const extractionInputSchema = z
  .object({
    url: z.string().max(2048, 'URL maksimal 2048 karakter').optional(),
    text: z.string().max(60000, 'Teks maksimal 60.000 karakter').optional(),
  })
  .strict()
  .refine(
    (data) => {
      const hasUrl = Boolean(data.url && data.url.trim().length > 0);
      const hasText = Boolean(data.text && data.text.trim().length > 0);
      return (hasUrl && !hasText) || (!hasUrl && hasText);
    },
    { message: 'Harus menyertakan tepat satu sumber non-kosong: URL atau teks' }
  );

export type ExtractionInput = z.infer<typeof extractionInputSchema>;

// ---------------------------------------------------------------------------
// 2. Refinement Input Schema
// ---------------------------------------------------------------------------

export const refinementInputSchema = z
  .object({
    caption: z
      .string()
      .min(1, 'Teks caption wajib diisi')
      .max(8000, 'Teks caption maksimal 8000 karakter'),
    competitionName: z
      .string()
      .max(200, 'Nama kompetisi maksimal 200 karakter')
      .optional(),
  })
  .strict();

export type RefinementInput = z.infer<typeof refinementInputSchema>;

// ---------------------------------------------------------------------------
// 3. Chat Input Schema (strict user/assistant roles, cap 20 msgs & 30k chars)
// ---------------------------------------------------------------------------

export const chatMessageSchema = z
  .object({
    role: z.enum(['user', 'assistant'], {
      message: 'Role hanya boleh "user" atau "assistant"',
    }),
    content: z
      .string()
      .min(1, 'Pesan tidak boleh kosong')
      .max(8000, 'Pesan maksimal 8000 karakter per giliran'),
  })
  .strict();

export { CHAT_ATTACHMENT_MAX_CHARS };
/** Body cap for /api/chat: text history plus one compressed image. */
export const CHAT_BODY_MAX_BYTES = 2_300_000;

export const chatAttachmentSchema = z
  .object({
    mediaType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
    dataUrl: z
      .string()
      .max(CHAT_ATTACHMENT_MAX_CHARS, 'Gambar terlalu besar (maksimal sekitar 1,5 MB)')
      .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/, 'Format gambar tidak valid'),
  })
  .strict()
  .refine((a) => a.dataUrl.startsWith(`data:${a.mediaType};`), {
    message: 'Tipe gambar tidak cocok',
  });

export const chatInputSchema = z
  .object({
    messages: z
      .array(chatMessageSchema)
      .min(1, 'Minimal satu pesan harus dikirim')
      .max(20, 'Riwayat percakapan maksimal 20 pesan'),
    /** Optional poster image attached to the last user message. */
    attachment: chatAttachmentSchema.optional(),
  })
  .strict()
  .refine(
    (data) => {
      const totalChars = data.messages.reduce(
        (sum, m) => sum + m.content.length,
        0
      );
      return totalChars <= 30000;
    },
    { message: 'Total karakter riwayat pesan melebihi batas 30.000 karakter' }
  );

export type ChatInput = z.infer<typeof chatInputSchema>;

// ---------------------------------------------------------------------------
// 4. Extraction Model Output Schema (Output.object)
// ---------------------------------------------------------------------------

export const extractionOutputSchema = z.object({
  name: z.string().describe('Nama lengkap kompetisi atau lomba'),
  organizer: z
    .string()
    .nullable()
    .optional()
    .describe('Penyelenggara kompetisi jika diketahui'),
  category: z
    .enum([
      'hackathon',
      'ctf',
      'business_case',
      'ui_ux',
      'data_science',
      'bootcamp',
      'other',
    ])
    .describe(
      'Kategori kompetisi yang paling sesuai (gunakan other jika tidak pasti)'
    ),
  level: z
    .enum(['national', 'international'])
    .nullable()
    .optional()
    .describe('Tingkat kompetisi nasional atau internasional jika diketahui'),
  description: z
    .string()
    .nullable()
    .optional()
    .describe('Deskripsi singkat atau tema kompetisi jika ada'),
  prize_pool_idr: z
    .number()
    .int()
    .min(0)
    .max(999999999999999)
    .nullable()
    .optional()
    .describe('Total hadiah eksplisit dalam IDR sebagai angka rupiah utuh tanpa pemisah ribuan: Rp12.345.678 berarti 12345678, bukan 1234567 atau 12.345678. Jangan membulatkan atau mengubah digit. Null jika total tidak disebutkan atau dalam mata uang asing.'),
  prize_details: z
    .string()
    .max(5000)
    .nullable()
    .optional()
    .describe('Rincian hadiah (juara 1, 2, 3, fasilitas, sertifikat, atau nominal mata uang asing) sesuai teks sumber.'),
  team_size_min: z
    .number()
    .int()
    .min(1)
    .max(2147483647)
    .nullable()
    .optional()
    .describe('Minimal jumlah anggota per tim. Isi 1 jika individu. Biarkan null jika tidak disebutkan.'),
  team_size_max: z
    .number()
    .int()
    .min(1)
    .max(2147483647)
    .nullable()
    .optional()
    .describe('Maksimal jumlah anggota per tim. Isi 1 jika individu. Biarkan null jika tidak disebutkan.'),
  website_url: z
    .string()
    .nullable()
    .optional()
    .describe('URL situs web resmi jika ada'),
  guidebook_url: z
    .string()
    .nullable()
    .optional()
    .describe('URL buku panduan (guidebook) jika ada'),
  source_url: z.string().nullable().optional().describe('URL sumber info lomba'),
  instagram_url: z
    .string()
    .nullable()
    .optional()
    .describe('Tautan akun Instagram jika ada'),
  contact_url: z
    .string()
    .nullable()
    .optional()
    .describe('Kontak panitia jika ada'),
  stages: z
    .array(
      z.object({
        name: z
          .string()
          .describe('Nama tahap (misal: Pendaftaran, Submission, Final)'),
        type: z.enum([
          'registration',
          'submission',
          'evaluation',
          'event',
          'announcement',
          'workshop',
          'mentoring',
          'networking',
        ]),
        is_attendance_required: z
          .boolean()
          .describe(
            'Apakah tahap ini butuh kehadiran peserta secara waktu nyata (live/offline/zoom)'
          ),
        start_date: z
          .string()
          .nullable()
          .optional()
          .describe(
            'Waktu mulai tahap dalam format ISO timestamp dengan offset WIB (UTC+7), misal: 2026-11-15T00:00:00+07:00. Jika tidak diketahui biarkan kosong/null.'
          ),
        end_date: z
          .string()
          .nullable()
          .optional()
          .describe(
            'Batas waktu/selesai tahap dalam format ISO timestamp dengan offset WIB (UTC+7), misal: 2026-11-20T23:59:00+07:00. Jika tidak diketahui biarkan kosong/null.'
          ),
        is_free: z
          .boolean()
          .nullable()
          .optional()
          .describe('Apakah gratis? Null jika tidak disebutkan'),
        price_idr: z
          .number()
          .int()
          .min(0)
          .nullable()
          .optional()
          .describe(
            'Biaya pendaftaran dalam Rupiah (IDR). 0 jika gratis, null jika tidak diketahui'
          ),
        price_note: z
          .string()
          .nullable()
          .optional()
          .describe('Catatan biaya pendaftaran jika ada'),
      })
    )
    .default([]),
});

export type ExtractionOutput = z.infer<typeof extractionOutputSchema>;

// ---------------------------------------------------------------------------
// 5. Bounded JSON parser (128 KiB limit before parsing)
// ---------------------------------------------------------------------------

function formatLimit(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`;
}

export async function parseBoundedJson(
  request: Request,
  maxBytes: number = 131072
): Promise<unknown> {
  const contentLength = request.headers.get('content-length');
  if (contentLength && parseInt(contentLength, 10) > maxBytes) {
    throw new ServiceError(413, `Ukuran payload melebihi batas ${formatLimit(maxBytes)}`);
  }

  const body = request.body;
  if (!body) {
    throw new ServiceError(400, 'Payload tidak boleh kosong');
  }

  const reader = body.getReader();
  let totalBytes = 0;
  const chunks: Uint8Array[] = [];

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      totalBytes += value.length;
      if (totalBytes > maxBytes) {
        reader.cancel();
        throw new ServiceError(413, `Ukuran payload melebihi batas ${formatLimit(maxBytes)}`);
      }
      chunks.push(value);
    }
  }

  const totalBuffer = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    totalBuffer.set(chunk, offset);
    offset += chunk.length;
  }

  const text = new TextDecoder('utf-8').decode(totalBuffer);
  if (!text.trim()) {
    throw new ServiceError(400, 'Payload tidak boleh kosong');
  }

  try {
    return JSON.parse(text);
  } catch {
    throw new ServiceError(400, 'Format JSON tidak valid');
  }
}

// ---------------------------------------------------------------------------
// 6. Telegram import: multi-competition extraction, verification, route input
// ---------------------------------------------------------------------------

// Gemini rejects deeply bounded schemas inside arrays ("too many states"), so the
// model-facing schemas below carry no min/max bounds; results are re-validated
// against extractionOutputSchema / verificationOutputSchema afterwards.
const STAGE_TYPES = ['registration', 'submission', 'evaluation', 'event', 'announcement', 'workshop', 'mentoring', 'networking'] as const;
const CATEGORIES = ['hackathon', 'ctf', 'business_case', 'ui_ux', 'data_science', 'bootcamp', 'other'] as const;
const nullableText = z.string().nullable().optional();
const nullableInt = z.number().int().nullable().optional();

export const multiExtractionModelSchema = z.object({
  competitions: z.array(
    z.object({
      name: z.string(),
      organizer: nullableText,
      category: z.enum(CATEGORIES),
      level: z.enum(['national', 'international']).nullable().optional(),
      description: nullableText,
      prize_pool_idr: nullableInt.describe('Total hadiah IDR eksplisit, angka utuh (Rp12.345.678 = 12345678)'),
      prize_details: nullableText,
      team_size_min: nullableInt,
      team_size_max: nullableInt,
      website_url: nullableText,
      guidebook_url: nullableText,
      source_url: nullableText,
      instagram_url: nullableText,
      contact_url: nullableText,
      stages: z.array(
        z.object({
          name: z.string(),
          type: z.enum(STAGE_TYPES),
          is_attendance_required: z.boolean(),
          start_date: nullableText.describe('ISO +07:00'),
          end_date: nullableText.describe('ISO +07:00'),
          is_free: z.boolean().nullable().optional(),
          price_idr: nullableInt,
          price_note: nullableText,
        })
      ),
    })
  ),
});

export type MultiExtractionModelOutput = z.infer<typeof multiExtractionModelSchema>;

/** Field paths the verifier may correct: top-level fields or stages.<i>.<key>. */
export const VERIFIABLE_FIELDS = [
  'name', 'organizer', 'category', 'level', 'description', 'prize_pool_idr', 'prize_details',
  'team_size_min', 'team_size_max', 'website_url', 'guidebook_url', 'instagram_url', 'contact_url',
] as const;
export const VERIFIABLE_STAGE_KEYS = [
  'name', 'type', 'is_attendance_required', 'start_date', 'end_date', 'is_free', 'price_idr', 'price_note',
] as const;

export const verificationOutputSchema = z.object({
  corrections: z
    .array(
      z.object({
        index: z.number().int().min(0),
        field: z.string().max(40),
        value: z.string().max(5000).nullable(),
        quote: z.string().max(300),
      })
    )
    .max(40),
  unsupported: z.array(z.object({ index: z.number().int().min(0), field: z.string().max(40) })).max(40),
  confidence: z.enum(['high', 'low']),
});

/** Unbounded twin of verificationOutputSchema for the model (see note above). */
export const verificationModelSchema = z.object({
  corrections: z.array(
    z.object({
      index: z.number().int().describe('Indeks lomba pada daftar draf'),
      field: z.string().describe('Nama field, atau stages.<i>.<key> untuk tahap'),
      value: z.string().nullable().describe('Nilai benar sesuai sumber (angka/boolean sebagai teks)'),
      quote: z.string().describe('Kutipan singkat dari sumber'),
    })
  ),
  unsupported: z.array(
    z.object({
      index: z.number().int(),
      field: z.string().describe('Field tanpa dasar di sumber; stages.<i> untuk satu tahap'),
    })
  ),
  confidence: z.enum(['high', 'low']),
});

export type VerificationOutput = z.infer<typeof verificationOutputSchema>;

/** Total JSON body cap for /api/internal/telegram-extract (below Vercel's 4.5 MB). */
export const TELEGRAM_EXTRACT_MAX_BYTES = 4_400_000;

export const telegramExtractInputSchema = z
  .object({
    url: z.string().max(2048).regex(/^https?:\/\//i, 'URL harus http(s)').optional(),
    caption: z.string().max(4096).optional(),
    images: z
      .array(
        z
          .object({
            mediaType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
            data: z.string().max(1_500_000).regex(/^[A-Za-z0-9+/]+=*$/, 'Base64 tidak valid'),
          })
          .strict()
      )
      .max(10)
      .optional(),
    /**
     * When present the route answers 202 at once and posts the result to the
     * telegram-webhook function afterwards (long runs stay off the Edge wall clock).
     */
    callback: z
      .object({
        chatId: z.number().int(),
        userId: z.string().uuid(),
        statusMessageId: z.number().int().nullable().optional(),
        sourceUrl: z.string().max(2048).nullable().optional(),
      })
      .strict()
      .optional(),
  })
  .strict()
  .refine((d) => Boolean(d.url) || (d.images?.length ?? 0) > 0 || Boolean(d.caption?.trim()), {
    message: 'Sertakan URL, gambar, atau caption',
  });

export type TelegramExtractInput = z.infer<typeof telegramExtractInputSchema>;
