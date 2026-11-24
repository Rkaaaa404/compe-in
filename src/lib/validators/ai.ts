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
