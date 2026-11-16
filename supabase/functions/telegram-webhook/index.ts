// Telegram bot webhook: links accounts via /start <token> and handles
// /stop, /resume and /status. Deploy with verify_jwt = false; requests are
// authenticated with Telegram's X-Telegram-Bot-Api-Secret-Token header.
import { requireEnv, sendTelegramMessage, serviceClient } from '../_shared/telegram.ts';
import { competitionUrl, escapeHtml, formatWib, parseStartToken, safeEqual } from '../_shared/reminders.ts';

const HELP = [
  '<b>Compe-In Reminder Bot</b>',
  '',
  'Hubungkan akun dari halaman <i>Kompetisi Saya</i> di Compe-In, lalu tekan Start.',
  '',
  '/status — 5 deadline terdekat',
  '/stop — matikan pengingat',
  '/resume — nyalakan kembali pengingat',
].join('\n');

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  if (!safeEqual(req.headers.get('x-telegram-bot-api-secret-token'), requireEnv('TELEGRAM_WEBHOOK_SECRET'))) {
    return new Response('Unauthorized', { status: 401 });
  }

  let update: { message?: { chat?: { id?: number; type?: string }; text?: string } };
  try {
    update = await req.json();
  } catch {
    return new Response('ok');
  }

  const chatId = update.message?.chat?.id;
  const text = update.message?.text?.trim() ?? '';
  // Only private chats can link an account.
  if (typeof chatId !== 'number' || update.message?.chat?.type !== 'private') return new Response('ok');

  const db = serviceClient();
  const command = text.split(/\s+/)[0].replace(/@\w+$/, '').toLowerCase();

  try {
    if (command === '/start') {
      const token = parseStartToken(text);
      if (!token) {
        await sendTelegramMessage(chatId, HELP);
      } else {
        const { data: name, error } = await db.rpc('consume_telegram_link_token', { p_token: token, p_chat_id: chatId });
        if (error) throw error;
        await sendTelegramMessage(
          chatId,
          name
            ? `✅ Terhubung sebagai <b>${escapeHtml(String(name))}</b>.\nAnda akan menerima pengingat H-3 sebelum deadline submisi/pendaftaran serta H-0 pada hari pengumuman.`
            : '⚠️ Tautan tidak valid atau sudah kedaluwarsa. Buat tautan baru dari halaman Kompetisi Saya.'
        );
      }
    } else if (command === '/stop' || command === '/resume') {
      const enabled = command === '/resume';
      const { data: found, error } = await db.rpc('set_telegram_chat_reminders', { p_chat_id: chatId, p_enabled: enabled });
      if (error) throw error;
      await sendTelegramMessage(
        chatId,
        !found
          ? 'Akun belum terhubung. Hubungkan dari halaman Kompetisi Saya di Compe-In.'
          : enabled
            ? '🔔 Pengingat dinyalakan kembali.'
            : '🔕 Pengingat dimatikan. Kirim /resume untuk menyalakan lagi.'
      );
    } else if (command === '/status') {
      const { data, error } = await db.rpc('telegram_upcoming_deadlines', { p_chat_id: chatId, p_limit: 5 });
      if (error) throw error;
      const rows = (data ?? []) as { stage_name: string; stage_end: string; competition_name: string; competition_slug: string }[];
      const baseUrl = requireEnv('APP_BASE_URL');
      await sendTelegramMessage(
        chatId,
        rows.length === 0
          ? 'Tidak ada deadline mendatang (atau akun belum terhubung).'
          : ['<b>Deadline terdekat</b>', '', ...rows.map((r) =>
              `• <a href="${escapeHtml(competitionUrl(baseUrl, r.competition_slug))}">${escapeHtml(r.competition_name)}</a> — ${escapeHtml(r.stage_name)}\n  ${escapeHtml(formatWib(r.stage_end))}`
            )].join('\n')
      );
    } else {
      await sendTelegramMessage(chatId, HELP);
    }
  } catch (err) {
    console.error('telegram-webhook error', err instanceof Error ? err.message : err);
  }

  // Always 200 so Telegram does not retry the update.
  return new Response('ok');
});
