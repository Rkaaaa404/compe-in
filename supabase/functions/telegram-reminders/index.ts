// Daily H-3 reminder dispatcher, invoked by pg_cron (public.invoke_telegram_reminders).
// Deploy with verify_jwt = false; authenticated by the x-cron-secret header.
import { requireEnv, sendTelegramMessage, serviceClient } from '../_shared/telegram.ts';
import { buildReminderMessage, safeEqual, wibDate, type DueReminder } from '../_shared/reminders.ts';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  if (!safeEqual(req.headers.get('x-cron-secret'), requireEnv('REMINDER_CRON_SECRET'))) {
    return new Response('Unauthorized', { status: 401 });
  }

  const db = serviceClient();
  const baseUrl = requireEnv('APP_BASE_URL');
  const today = wibDate(new Date());

  const { data, error } = await db.rpc('due_telegram_reminders', { p_today: today });
  if (error) {
    console.error('due_telegram_reminders failed', error.message);
    return Response.json({ ok: false, error: 'query_failed' }, { status: 500 });
  }

  const due = (data ?? []) as DueReminder[];
  let sent = 0;
  let failed = 0;
  const blockedChats = new Set<number>();

  for (const reminder of due) {
    if (blockedChats.has(reminder.chat_id)) continue;

    const stageWib = wibDate(new Date(reminder.stage_end));
    const daysRemaining = Math.max(
      0,
      Math.round((Date.parse(`${stageWib}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000)
    );
    const result = await sendTelegramMessage(
      reminder.chat_id,
      buildReminderMessage({ ...reminder, days_remaining: daysRemaining }, baseUrl)
    );
    if (result.ok) {
      // Log per WIB day so reminders repeat daily (H-3..H-0) until status changes.
      const { error: logError } = await db.from('telegram_daily_reminder_log').insert({
        user_id: reminder.user_id,
        stage_id: reminder.stage_id,
        kind: reminder.kind,
        sent_on: today,
      });
      if (logError) console.error('reminder log insert failed', logError.message);
      sent++;
    } else if (result.status === 403) {
      // User blocked the bot or deleted the chat: stop trying.
      blockedChats.add(reminder.chat_id);
      await db.rpc('set_telegram_chat_reminders', { p_chat_id: reminder.chat_id, p_enabled: false });
      failed++;
    } else {
      console.error('sendMessage failed', result.status, result.description);
      failed++;
    }

    // Stay well under Telegram's ~30 msg/s global limit.
    await new Promise((resolve) => setTimeout(resolve, 50));
  }

  return Response.json({ ok: true, date: today, due: due.length, sent, failed });
});
