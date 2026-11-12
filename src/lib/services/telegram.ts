import { requireUser } from '@/lib/supabase/auth';
import { ServiceError } from '@/lib/services/errors';

export interface TelegramLinkStatus {
  linked: boolean;
  remindersEnabled: boolean;
  linkedAt: string | null;
}

const BOT_USERNAME_PATTERN = /^[A-Za-z][A-Za-z0-9_]{4,31}$/;

export function getTelegramBotUsername(): string | null {
  const name = process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME?.trim().replace(/^@/, '');
  return name && BOT_USERNAME_PATTERN.test(name) ? name : null;
}

export async function getTelegramLinkStatus(): Promise<TelegramLinkStatus> {
  const { user, supabase } = await requireUser();
  const { data, error } = await supabase
    .from('telegram_links')
    .select('reminders_enabled, linked_at')
    .eq('user_id', user.id)
    .maybeSingle();

  if (error) {
    throw new ServiceError(500, error.message || 'Gagal memuat status Telegram');
  }

  return {
    linked: !!data,
    remindersEnabled: data?.reminders_enabled ?? false,
    linkedAt: data?.linked_at ?? null,
  };
}

/** Creates a 15-minute one-time token and returns the bot deep link. */
export async function createTelegramDeepLink(): Promise<string> {
  const bot = getTelegramBotUsername();
  if (!bot) {
    throw new ServiceError(503, 'Bot Telegram belum dikonfigurasi');
  }

  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc('create_telegram_link_token');
  if (error || typeof data !== 'string') {
    throw new ServiceError(500, error?.message || 'Gagal membuat tautan Telegram');
  }

  return `https://t.me/${bot}?start=${data}`;
}

export async function setTelegramReminders(enabled: boolean): Promise<void> {
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc('set_telegram_reminders', { p_enabled: enabled });
  if (error) {
    const status = error.message.includes('belum terhubung') ? 409 : 500;
    throw new ServiceError(status, error.message || 'Gagal memperbarui pengingat');
  }
}

export async function unlinkTelegram(): Promise<void> {
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc('unlink_telegram');
  if (error) {
    throw new ServiceError(500, error.message || 'Gagal memutus Telegram');
  }
}
