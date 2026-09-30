import { NextRequest } from 'next/server';
import { streamText, stepCountIs } from 'ai';
import { createClient } from '@/lib/supabase/server';
import { getLanguageModel, SYSTEM_PROMPT } from '@/lib/ai/provider';
import { createChatTools } from '@/lib/ai/tools';

export async function POST(request: NextRequest) {
  try {
    const { messages } = await request.json();

    if (!Array.isArray(messages) || messages.length === 0) {
      return new Response(JSON.stringify({ error: 'Daftar pesan tidak valid.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Get current authenticated user to scope tool data
    let userId: string | null = null;
    try {
      const supabase = await createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      userId = user?.id ?? null;
    } catch {
      // Unauthenticated session is normal
    }

    const model = getLanguageModel();
    const tools = createChatTools(userId);

    // Fallback if no valid API key is present
    if (!model) {
      const fallbackStream = new ReadableStream({
        start(controller) {
          const text =
            'Halo! Saya **Compe-In Assistant**. 🤖\n\n' +
            'Kunci API Gemini (`GOOGLE_GENERATIVE_AI_API_KEY`) belum terkonfigurasi aktif di sistem. ' +
            'Namun Anda tetap dapat menelusuri seluruh kompetisi langsung melalui:\n\n' +
            '- 🔍 **[Jelajahi Dashboard](/dashboard)** untuk mencari dan memfilter lomba.\n' +
            '- 📅 **[Buka Kalender](/calendar)** untuk melihat jadwal registrasi dan timeline kegiatan.\n' +
            '- ➕ **[Tambah Lomba](/competitions/new)** untuk memasukkan info kompetisi baru.\n\n' +
            'Ada yang bisa saya bantu terkait fitur platform Compe-In?';
          controller.enqueue(new TextEncoder().encode(text));
          controller.close();
        },
      });

      return new Response(fallbackStream, {
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-cache',
        },
      });
    }

    // Stream response using Vercel AI SDK with multi-turn tool calling
    const result = streamText({
      model,
      system: SYSTEM_PROMPT,
      messages,
      tools,
      stopWhen: stepCountIs(5),
    });

    return result.toTextStreamResponse();
  } catch (err: any) {
    console.error('Chatbot API error:', err);
    return new Response(
      'Maaf, terjadi kendala saat memproses permintaan Anda. Silakan coba kembali atau gunakan fitur pencarian di Dashboard.',
      {
        status: 500,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      }
    );
  }
}
