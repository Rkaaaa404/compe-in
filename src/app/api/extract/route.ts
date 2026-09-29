import { NextRequest, NextResponse } from 'next/server';
import { generateObject } from 'ai';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { z } from 'zod';

// Schema for LLM extraction
const extractionSchema = z.object({
  name: z.string().describe('Nama lengkap kompetisi atau lomba'),
  organizer: z.string().describe('Penyelenggara kompetisi (universitas, instansi, atau komunitas)'),
  category: z
    .enum(['hackathon', 'ctf', 'business_case', 'ui_ux', 'data_science', 'other'])
    .describe('Kategori kompetisi yang paling sesuai'),
  level: z.enum(['national', 'international']).describe('Tingkat kompetisi (nasional atau internasional)'),
  description: z.string().describe('Ringkasan deskripsi kompetisi, tema, dan tujuan'),
  website_url: z.string().optional().describe('URL situs web resmi kompetisi jika ada'),
  guidebook_url: z.string().optional().describe('URL buku panduan (guidebook) atau dokumen PDF jika ada'),
  instagram_url: z.string().optional().describe('URL akun Instagram resmi jika ada'),
  contact_url: z.string().optional().describe('Kontak panitia (WhatsApp/Line/Email) jika ada'),
  stages: z
    .array(
      z.object({
        name: z.string().describe('Nama tahap (misal: Registrasi Early Bird, Pengumpulan Karya, Final Pitching)'),
        type: z
          .enum([
            'registration',
            'submission',
            'evaluation',
            'event',
            'announcement',
            'workshop',
            'mentoring',
            'networking',
          ])
          .describe('Tipe tahap kompetisi'),
        is_attendance_required: z
          .boolean()
          .describe(
            'Apakah peserta wajib hadir (misal: acara offline/zoom, pitching, workshop = true; registrasi/submit berkas = false)'
          ),
        start_date: z
          .string()
          .describe('Tanggal & waktu mulai tahap dalam format YYYY-MM-DDTHH:mm:ss (konversi ke WIB/UTC+7 jika waktu lokal Indonesia)'),
        end_date: z
          .string()
          .describe('Tanggal & waktu selesai/deadline tahap dalam format YYYY-MM-DDTHH:mm:ss'),
        is_free: z.boolean().describe('Apakah tahap ini gratis?'),
        price_idr: z
          .number()
          .nullable()
          .describe('Biaya pendaftaran dalam Rupiah (IDR). Jika gratis isi 0 atau null'),
        price_note: z
          .string()
          .optional()
          .describe('Catatan biaya (misal: per tim, per orang, atau diskon khusus)'),
      })
    )
    .min(1)
    .describe('Daftar tahapan kompetisi secara berurutan'),
});

function cleanHtmlToText(html: string): string {
  return html
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 15000); // Limit context length to avoid overwhelming the model
}

export async function POST(request: NextRequest) {
  try {
    const { url, text } = await request.json();

    if (!url && !text) {
      return NextResponse.json(
        { success: false, error: 'Harap masukkan URL atau teks panduan kompetisi.' },
        { status: 400 }
      );
    }

    let rawContent = text || '';
    let fetchedUrl = url || '';

    // If URL is provided and text is empty, try fetching the web page
    if (url && !text) {
      try {
        const response = await fetch(url, {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          },
          signal: AbortSignal.timeout(10000), // 10s timeout
        });

        if (!response.ok) {
          throw new Error(`Status ${response.status}`);
        }

        const html = await response.text();
        rawContent = cleanHtmlToText(html);
      } catch (fetchErr: any) {
        return NextResponse.json(
          {
            success: false,
            error: `Gagal memuat URL (${fetchErr.message || 'Koneksi timeout'}). Silakan salin dan tempel teks panduan/pengumuman ke tab "Tempel Teks".`,
          },
          { status: 400 }
        );
      }
    }

    // Check if API key is configured
    const apiKey =
      process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GEMINI_API_KEY;

    if (!apiKey || apiKey.includes('placeholder')) {
      // Return a realistic mock example for testing and development
      const now = new Date();
      const nextMonth = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
      const nextTwoMonths = new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000);

      const demoData = {
        name: 'Gemastik XIX 2026 - UX Design & Software Development',
        organizer: 'Puspresnas Kemendikbudristek & Universitas Indonesia',
        category: 'hackathon',
        level: 'national',
        description:
          'Pagelaran Mahasiswa Nasional Bidang Teknologi Informasi dan Komunikasi (GEMASTIK) merupakan program Balai Pengembangan Talenta Indonesia untuk meningkatkan kompetensi mahasiswa Indonesia di bidang TIK.',
        website_url: 'https://gemastik.kemdikbud.go.id',
        guidebook_url: 'https://gemastik.kemdikbud.go.id/guidebook-2026.pdf',
        source_url: fetchedUrl || 'https://gemastik.kemdikbud.go.id',
        instagram_url: 'https://instagram.com/gemastik_dikti',
        contact_url: '081234567890 (Panitia Helpdesk Gemastik)',
        stages: [
          {
            name: 'Pendaftaran & Unggah Berkas',
            type: 'registration',
            is_attendance_required: false,
            start_date: new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000)
              .toISOString()
              .slice(0, 16),
            end_date: new Date(now.getTime() + 20 * 24 * 60 * 60 * 1000)
              .toISOString()
              .slice(0, 16),
            is_free: true,
            price_idr: 0,
            price_note: 'Gratis untuk seluruh mahasiswa aktif',
          },
          {
            name: 'Pengumpulan Karya Babak Penyisihan',
            type: 'submission',
            is_attendance_required: false,
            start_date: new Date(now.getTime() + 21 * 24 * 60 * 60 * 1000)
              .toISOString()
              .slice(0, 16),
            end_date: new Date(now.getTime() + 28 * 24 * 60 * 60 * 1000)
              .toISOString()
              .slice(0, 16),
            is_free: true,
            price_idr: 0,
            price_note: '',
          },
          {
            name: 'Pengumuman Finalis',
            type: 'announcement',
            is_attendance_required: false,
            start_date: new Date(now.getTime() + 35 * 24 * 60 * 60 * 1000)
              .toISOString()
              .slice(0, 16),
            end_date: new Date(now.getTime() + 35 * 24 * 60 * 60 * 1000)
              .toISOString()
              .slice(0, 16),
            is_free: true,
            price_idr: 0,
            price_note: '',
          },
          {
            name: 'Babak Final & Presentasi Karya',
            type: 'event',
            is_attendance_required: true,
            start_date: nextTwoMonths.toISOString().slice(0, 16),
            end_date: new Date(nextTwoMonths.getTime() + 3 * 24 * 60 * 60 * 1000)
              .toISOString()
              .slice(0, 16),
            is_free: true,
            price_idr: 0,
            price_note: 'Akomodasi finalis ditanggung panitia',
          },
        ],
      };

      return NextResponse.json({
        success: true,
        data: demoData,
        isDemo: true,
        message:
          'Mode Demo: Menampilkan data simulasi karena GOOGLE_GENERATIVE_AI_API_KEY belum diisi di .env.local. Anda dapat mengedit semua data ini.',
      });
    }

    // Call Gemini with Vercel AI SDK
    const google = createGoogleGenerativeAI({ apiKey });

    const prompt = `Anda adalah asisten cerdas Compe-In. Tugas Anda adalah mengekstrak informasi lomba/kompetisi dari teks/halaman berikut secara akurat.

Teks sumber:
"""
${rawContent}
"""

Instruksi:
1. Identifikasi nama lomba, penyelenggara, kategori (hackathon/ctf/business_case/ui_ux/data_science/other), tingkat (national/international), dan ringkasan deskripsi dalam Bahasa Indonesia.
2. Identifikasi setiap tahapan (stages) secara kronologis:
   - Tipe: 'registration' | 'submission' | 'evaluation' | 'event' | 'announcement' | 'workshop' | 'mentoring' | 'networking'
   - is_attendance_required: true jika event/evaluation/workshop/networking (perlu hadir fisik/online meeting), false jika registrasi/pengumpulan berkas.
   - start_date dan end_date: format YYYY-MM-DDTHH:mm. Jika waktu tidak disebut, gunakan 00:00 untuk mulai dan 23:59 untuk deadline.
   - is_free & price_idr: jika ada biaya dalam Rupiah, masukkan nominal angka bulat. Jika gratis, is_free: true dan price_idr: 0.
   - Jika ada beberapa batch pendaftaran (Early bird, wave 1, reguler), pisahkan menjadi tahapan registrasi berbeda.
3. Cantumkan tautan website, panduan, instagram, dan kontak panitia jika ditemukan.
`;

    const result = await generateObject({
      model: google('gemini-3.8-flash'),
      schema: extractionSchema,
      prompt,
    });

    const extracted = result.object;

    // Attach source_url if given
    const finalData = {
      ...extracted,
      source_url: fetchedUrl || extracted.website_url || null,
    };

    return NextResponse.json({
      success: true,
      data: finalData,
      isDemo: false,
    });
  } catch (error: any) {
    console.error('LLM extraction error:', error);
    return NextResponse.json(
      {
        success: false,
        error:
          error.message ||
          'Terjadi kesalahan saat memproses data dengan AI. Silakan coba lagi atau gunakan input manual.',
      },
      { status: 500 }
    );
  }
}
