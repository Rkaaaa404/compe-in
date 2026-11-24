'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bell, BellOff, Send, Loader2, Unlink, RefreshCw, ExternalLink } from 'lucide-react';
import type { TelegramLinkStatus } from '@/lib/services/telegram';
import { apiFetch } from '@/lib/utils/api-fetch';

interface TelegramReminderCardProps {
  status: TelegramLinkStatus;
  botConfigured: boolean;
}

export function TelegramReminderCard({ status, botConfigured }: TelegramReminderCardProps) {
  const router = useRouter();
  const [statusOverride, setStatusOverride] = useState<TelegramLinkStatus | null>(null);
  const [deepLink, setDeepLink] = useState<string | null>(null);
  const [busy, setBusy] = useState<'link' | 'check' | 'toggle' | 'unlink' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const currentStatus = statusOverride ?? status;

  const call = async (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', body?: unknown) => {
    const res = await apiFetch('/api/telegram/link', {
      method,
      cache: 'no-store',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.error || 'Permintaan gagal');
    return data;
  };

  const run = async (kind: 'link' | 'check' | 'toggle' | 'unlink', fn: () => Promise<void>) => {
    setBusy(kind);
    setError(null);
    try {
      await fn();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan');
    } finally {
      setBusy(null);
    }
  };

  const handleConnect = () =>
    run('link', async () => {
      const data = await call('POST');
      setDeepLink(data.url);
    });

  const handleCheckStatus = () =>
    run('check', async () => {
      const data = (await call('GET')) as { status: TelegramLinkStatus };
      if (data.status.linked) {
        setStatusOverride(data.status);
        setDeepLink(null);
        router.refresh();
      } else {
        setError('Belum terhubung. Pastikan Anda sudah menekan tombol Start di bot Telegram, lalu coba lagi.');
      }
    });

  const handleToggle = () =>
    run('toggle', async () => {
      const nextEnabled = !currentStatus.remindersEnabled;
      await call('PATCH', { remindersEnabled: nextEnabled });
      setStatusOverride({
        ...currentStatus,
        remindersEnabled: nextEnabled,
      });
      router.refresh();
    });

  const handleUnlink = () =>
    run('unlink', async () => {
      await call('DELETE');
      setStatusOverride({ linked: false, remindersEnabled: false, linkedAt: null });
      setDeepLink(null);
      router.refresh();
    });

  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between sm:p-5">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-500/10 text-sky-500">
          <Send size={18} />
        </span>
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-foreground">Pengingat Telegram</h2>
          <p className="mt-0.5 text-xs text-muted">
            {currentStatus.linked
              ? currentStatus.remindersEnabled
                ? 'Aktif. Anda akan menerima pesan setiap hari mulai H-3 hingga hari-H deadline submisi/pendaftaran (sampai status diperbarui) dan H-0 di hari pengumuman.'
                : 'Terhubung, tetapi pengingat sedang dimatikan.'
              : 'Dapatkan pesan harian mulai H-3 hingga hari-H deadline submisi/pendaftaran (sampai status diperbarui) dan H-0 di hari pengumuman.'}
          </p>
          {error && <p className="mt-1.5 text-xs text-amber-600 dark:text-amber-400">{error}</p>}
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2">
        {!currentStatus.linked && !botConfigured && (
          <span className="text-xs text-muted">Bot belum dikonfigurasi oleh admin.</span>
        )}

        {!currentStatus.linked && botConfigured && !deepLink && (
          <button
            type="button"
            onClick={handleConnect}
            disabled={busy !== null}
            className="inline-flex min-h-[42px] sm:min-h-[38px] items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 text-xs font-semibold text-white transition-colors hover:bg-sky-600 disabled:opacity-60"
          >
            {busy === 'link' ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
            Hubungkan Telegram
          </button>
        )}

        {!currentStatus.linked && deepLink && (
          <>
            <a
              href={deepLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[42px] sm:min-h-[38px] items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 text-xs font-semibold text-white transition-colors hover:bg-sky-600"
            >
              <ExternalLink size={14} />
              Buka bot &amp; tekan Start
            </a>
            <button
              type="button"
              onClick={handleCheckStatus}
              disabled={busy !== null}
              className="inline-flex min-h-[42px] sm:min-h-[38px] items-center justify-center gap-2 rounded-xl border border-border px-3 text-xs font-semibold text-foreground transition-colors hover:bg-surface-hover disabled:opacity-60"
            >
              {busy === 'check' ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
              Sudah, cek status
            </button>
          </>
        )}

        {currentStatus.linked && (
          <>
            <button
              type="button"
              onClick={handleToggle}
              disabled={busy !== null}
              aria-pressed={currentStatus.remindersEnabled}
              className="inline-flex min-h-[42px] sm:min-h-[38px] items-center justify-center gap-2 rounded-xl border border-border px-3 text-xs font-semibold text-foreground transition-colors hover:bg-surface-hover disabled:opacity-60"
            >
              {busy === 'toggle' ? (
                <Loader2 size={14} className="animate-spin" />
              ) : currentStatus.remindersEnabled ? (
                <BellOff size={14} />
              ) : (
                <Bell size={14} />
              )}
              {currentStatus.remindersEnabled ? 'Matikan pengingat' : 'Nyalakan pengingat'}
            </button>
            <button
              type="button"
              onClick={handleUnlink}
              disabled={busy !== null}
              className="inline-flex min-h-[42px] sm:min-h-[38px] items-center justify-center gap-2 rounded-xl border border-border px-3 text-xs font-semibold text-muted transition-colors hover:bg-surface-hover hover:text-foreground disabled:opacity-60"
            >
              {busy === 'unlink' ? <Loader2 size={14} className="animate-spin" /> : <Unlink size={14} />}
              Putuskan
            </button>
          </>
        )}
      </div>
    </section>
  );
}
