import { createClient } from 'jsr:@supabase/supabase-js@2';
import { encodeBase64 } from 'jsr:@std/encoding@1/base64';

export function requireEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

/** Service-role client; SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are injected by the platform. */
export function serviceClient() {
  return createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export interface TelegramResult {
  ok: boolean;
  status: number;
  description?: string;
}

export type InlineKeyboard = { inline_keyboard: { text: string; callback_data?: string; url?: string }[][] };

async function callTelegram(method: string, payload: Record<string, unknown>): Promise<TelegramResult & { result?: unknown }> {
  const token = requireEnv('TELEGRAM_BOT_TOKEN');
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const body = await res.json().catch(() => ({}));
  return { ok: res.ok && body.ok === true, status: res.status, description: body.description, result: body.result };
}

export async function sendTelegramMessage(
  chatId: number,
  html: string,
  replyMarkup?: InlineKeyboard
): Promise<TelegramResult & { messageId?: number }> {
  const r = await callTelegram('sendMessage', {
    chat_id: chatId,
    text: html,
    parse_mode: 'HTML',
    link_preview_options: { is_disabled: true },
    ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
  });
  return { ...r, messageId: (r.result as { message_id?: number } | undefined)?.message_id };
}

/** Replaces a message's text; omitting replyMarkup removes its buttons. */
export function editTelegramMessage(chatId: number, messageId: number, html: string, replyMarkup?: InlineKeyboard) {
  return callTelegram('editMessageText', {
    chat_id: chatId,
    message_id: messageId,
    text: html,
    parse_mode: 'HTML',
    link_preview_options: { is_disabled: true },
    ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
  });
}

export function answerCallbackQuery(callbackQueryId: string, text?: string) {
  return callTelegram('answerCallbackQuery', { callback_query_id: callbackQueryId, ...(text ? { text } : {}) });
}

/** Downloads a Telegram file as base64. The bot token never leaves this function. */
export async function getTelegramFileBase64(fileId: string): Promise<{ data: string; bytes: number } | null> {
  const r = await callTelegram('getFile', { file_id: fileId });
  const path = (r.result as { file_path?: string } | undefined)?.file_path;
  if (!r.ok || !path) return null;
  const res = await fetch(`https://api.telegram.org/file/bot${requireEnv('TELEGRAM_BOT_TOKEN')}/${path}`);
  if (!res.ok) return null;
  const buf = new Uint8Array(await res.arrayBuffer());
  return { data: encodeBase64(buf), bytes: buf.byteLength };
}
