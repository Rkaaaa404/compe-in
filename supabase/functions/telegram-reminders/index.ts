// Telegram reminder dispatcher, invoked by pg_cron at 00:00 WIB.
//   - default: daily H-3..H-0 deadline reminders (public.invoke_telegram_reminders)
//   - {"kind":"weekly"}: Monday agenda digest (public.invoke_telegram_weekly_digest);
//     add "only_user_id" to send a test digest to a single user.
// Deploy with verify_jwt = false; authenticated by the x-cron-secret header.
import { requireEnv, sendTelegramMessage, serviceClient } from '../_shared/telegram.ts';
import {
  buildReminderMessage,
  buildWeeklyDigestMessage,
  safeEqual,
  wibDate,
  type DueReminder,
  type WeeklyDigestItem,
} from '../_shared/reminders.ts';

type Db = ReturnType<typeof serviceClient>;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Sends one message; on 403 (bot blocked) disables reminders for that chat. */
async function deliver(db: Db, chatId: number, html: string): Promise<'sent' | 'blocked' | 'failed'> {
  const result = await sendTelegramMessage(chatId, html);
  // Stay well under Telegram's ~30 msg/s global limit.
  await new Promise((resolve) => setTimeout(resolve, 50));
  if (result.ok) return 'sent';
  if (result.status === 403) {
    await db.rpc('set_telegram_chat_reminders', { p_chat_id: chatId, p_enabled: false });
    return 'blocked';
  }
  console.error('sendMessage failed', result.status, result.description);
  return 'failed';
}

async function runDaily(db: Db, baseUrl: string): Promise<Response> {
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
    const outcome = await deliver(
      db,
      reminder.chat_id,
      buildReminderMessage({ ...reminder, days_remaining: daysRemaining }, baseUrl)
    );
    if (outcome === 'sent') {
      // Log per WIB day so reminders repeat daily (H-3..H-0) until status changes.
      const { error: logError } = await db.from('telegram_daily_reminder_log').insert({
        user_id: reminder.user_id,
        stage_id: reminder.stage_id,
        kind: reminder.kind,
        sent_on: today,
      });
      if (logError) console.error('reminder log insert failed', logError.message);
      sent++;
    } else {
      if (outcome === 'blocked') blockedChats.add(reminder.chat_id);
      failed++;
    }
  }

  return Response.json({ ok: true, kind: 'daily', date: today, due: due.length, sent, failed });
}

async function runWeekly(db: Db, baseUrl: string, onlyUserId: string | null): Promise<Response> {
  const weekStart = wibDate(new Date());
  const { data, error } = await db.rpc('weekly_digest_items', { p_week_start: weekStart });
  if (error) {
    console.error('weekly_digest_items failed', error.message);
    return Response.json({ ok: false, error: 'query_failed' }, { status: 500 });
  }

  const byUser = new Map<string, WeeklyDigestItem[]>();
  for (const item of (data ?? []) as WeeklyDigestItem[]) {
    if (onlyUserId && item.user_id !== onlyUserId) continue;
    byUser.set(item.user_id, [...(byUser.get(item.user_id) ?? []), item]);
  }

  let sent = 0;
  let failed = 0;
  for (const [userId, items] of byUser) {
    const outcome = await deliver(db, items[0].chat_id, buildWeeklyDigestMessage(items, weekStart, baseUrl));
    if (outcome === 'sent') {
      // Test sends (only_user_id) are not logged so the real Monday run still delivers.
      if (!onlyUserId) {
        const { error: logError } = await db
          .from('telegram_weekly_digest_log')
          .insert({ user_id: userId, week_start: weekStart });
        if (logError) console.error('digest log insert failed', logError.message);
      }
      sent++;
    } else {
      failed++;
    }
  }

  return Response.json({ ok: true, kind: 'weekly', week_start: weekStart, users: byUser.size, sent, failed });
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  if (!safeEqual(req.headers.get('x-cron-secret'), requireEnv('REMINDER_CRON_SECRET'))) {
    return new Response('Unauthorized', { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as { kind?: unknown; only_user_id?: unknown };
  const db = serviceClient();
  const baseUrl = requireEnv('APP_BASE_URL');

  if (body.kind === 'weekly') {
    const onlyUserId =
      typeof body.only_user_id === 'string' && UUID_RE.test(body.only_user_id) ? body.only_user_id : null;
    return runWeekly(db, baseUrl, onlyUserId);
  }
  return runDaily(db, baseUrl);
});
