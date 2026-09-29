import { NextRequest, NextResponse } from 'next/server';
import { generateText } from 'ai';
import { createGoogleGenerativeAI } from '@ai-sdk/google';

export async function POST(request: NextRequest) {
  try {
    const { caption, competitionName } = await request.json();

    if (!caption || typeof caption !== 'string' || caption.trim().length === 0) {
      return NextResponse.json(
        { success: false, error: 'Harap masukkan teks caption atau pengumuman lomba.' },
        { status: 400 }
      );
    }

    const apiKey =
      process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GEMINI_API_KEY;

    if (!apiKey || apiKey.includes('placeholder')) {
      return NextResponse.json({
        success: true,
        description: `### 📌 Tentang Kompetisi\nKompetisi inovatif untuk mahasiswa dan penggiat teknologi dalam menciptakan solusi digital yang berdampak.\n\n### 👥 Ketentuan Peserta\n- Terbuka untuk mahasiswa aktif D3/D4/S1 seluruh Indonesia.\n- Peserta dapat mendaftar secara tim (2-3 orang) atau individu.\n\n### 🏆 Hadiah & Benefit\n- Total hadiah puluhan juta rupiah dan piala penghargaan.\n- E-sertifikat nasional untuk seluruh peserta.\n- Kesempatan networking dan mentoring dengan pakar industri.`,
        isDemo: true,
      });
    }

    const google = createGoogleGenerativeAI({ apiKey });

    const prompt = `Anda adalah asisten cerdas untuk platform Compe-In.
Tugas Anda adalah merapikan dan menyusun teks caption promosi media sosial (Instagram/WhatsApp/LinkedIn) yang biasanya berantakan, penuh emoji berlebihan, dan dipenuhi hashtag menjadi deskripsi kompetisi yang bersih, profesional, terstruktur, dan enak dibaca dalam Bahasa Indonesia.

${competitionName ? `Nama Kompetisi: ${competitionName}\n` : ''}
Teks Caption Sumber:
"""
${caption.slice(0, 8000)}
"""

Petunjuk Penyusunan:
1. Buat struktur yang jelas menggunakan heading markdown dan bullet point:
   - **Tentang Kompetisi / Tema**: Jelaskan apa kompetisinya dan topik yang diangkat secara lugas.
   - **Syarat & Ketentuan Peserta**: Kriteria peserta (jenjang, tim/individu, asal institusi).
   - **Hadiah & Benefit**: Rincian hadiah tunai, trofi, sertifikat, atau fasilitas finalis.
   - **Ketentuan Pengumpulan**: Ringkasan format pengumpulan/submission jika disebutkan.
2. Buang semua hashtag media sosial yang tidak relevan (seperti #lomba #infolomba #mahasiswa #fyp dll).
3. Buang ajakan media sosial yang tidak perlu (seperti "tag 3 temanmu", "jangan lupa follow", "drop komen").
4. Jangan mengarang data yang tidak ada di teks sumber. Pertahankan istilah asli jika itu nama kategori lomba.
5. Gunakan bahasa Indonesia yang baik, lugas, dan menarik minat peserta lomba.`;

    const result = await generateText({
      model: google('gemini-3.8-flash'),
      prompt,
    });

    return NextResponse.json({
      success: true,
      description: result.text.trim(),
    });
  } catch (error: any) {
    console.error('Refine description error:', error);
    return NextResponse.json(
      {
        success: false,
        error: error.message || 'Gagal memproses deskripsi dengan AI.',
      },
      { status: 500 }
    );
  }
}
