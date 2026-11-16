'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bell, BellOff, Send, Loader2, Unlink, RefreshCw, ExternalLink } from 'lucide-react';
import type { TelegramLinkStatus } from '@/lib/services/telegram';

interface TelegramReminderCardProps {
  status: TelegramLinkStatus;
  botConfigured: boolean;
}

export function TelegramReminderCard({ status, botConfigured }: TelegramReminderCardProps) {
  const router = useRouter();
  const [deepLink, setDeepLink] = useState<string | null>(null);
  const [busy, setBusy] = useState<'link' | 'toggle' | 'unlink' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const call = async (method: 'POST' | 'PATCH' | 'DELETE', body?: unknown) => {
    const res = await fetch('/api/telegram/link', {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.error || 'Permintaan gagal');
    return data;
  };

  const run = async (kind: 'link' | 'toggle' | 'unlink', fn: () => Promise<void>) => {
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

  const handleToggle = () =>
    run('toggle', async () => {
      await call('PATCH', { remindersEnabled: !status.remindersEnabled });
      router.refresh();
    });

  const handleUnlink = () =>
    run('unlink', async () => {
      await call('DELETE');
      setDeepLink(null);
      router.refresh();
    });

  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between sm:p-5">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-500/10 text-sky-500">
          <Send size={18} />
        </span>
        <div>
          <h2 className="text-sm font-bold text-foreground">Pengingat Telegram</h2>
          <p className="mt-0.5 text-xs text-muted">
            {status.linked
              ? status.remindersEnabled
                ? 'Aktif. Anda akan menerima pesan setiap hari mulai H-3 hingga hari-H deadline submisi/pendaftaran (sampai status diperbarui) dan H-0 di hari pengumuman.'
                : 'Terhubung, tetapi pengingat sedang dimatikan.'
              : 'Dapatkan pesan harian mulai H-3 hingga hari-H deadline submisi/pendaftaran (sampai status diperbarui) dan H-0 di hari pengumuman.'}
          </p>
          {error && <p className="mt-1 text-xs text-red-500">{error}</p>}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {!status.linked && !botConfigured && (
          <span className="text-xs text-muted">Bot belum dikonfigurasi oleh admin.</span>
        )}

        {!status.linked && botConfigured && !deepLink && (
          <button
            type="button"
            onClick={handleConnect}
            disabled={busy !== null}
            className="inline-flex min-h-[38px] items-center gap-2 rounded-xl bg-sky-500 px-4 text-xs font-semibold text-white transition-colors hover:bg-sky-600 disabled:opacity-60"
          >
            {busy === 'link' ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
            Hubungkan Telegram
          </button>
        )}

        {!status.linked && deepLink && (
          <>
            <a
              href={deepLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[38px] items-center gap-2 rounded-xl bg-sky-500 px-4 text-xs font-semibold text-white transition-colors hover:bg-sky-600"
            >
              <ExternalLink size={14} />
              Buka bot &amp; tekan Start
            </a>
            <button
              type="button"
              onClick={() => router.refresh()}
              className="inline-flex min-h-[38px] items-center gap-2 rounded-xl border border-border px-3 text-xs font-semibold text-foreground transition-colors hover:bg-surface-hover"
            >
              <RefreshCw size={14} />
              Sudah, cek status
            </button>
          </>
        )}

        {status.linked && (
          <>
            <button
              type="button"
              onClick={handleToggle}
              disabled={busy !== null}
              aria-pressed={status.remindersEnabled}
              className="inline-flex min-h-[38px] items-center gap-2 rounded-xl border border-border px-3 text-xs font-semibold text-foreground transition-colors hover:bg-surface-hover disabled:opacity-60"
            >
              {busy === 'toggle' ? (
                <Loader2 size={14} className="animate-spin" />
              ) : status.remindersEnabled ? (
                <BellOff size={14} />
              ) : (
                <Bell size={14} />
              )}
              {status.remindersEnabled ? 'Matikan pengingat' : 'Nyalakan pengingat'}
            </button>
            <button
              type="button"
              onClick={handleUnlink}
              disabled={busy !== null}
              className="inline-flex min-h-[38px] items-center gap-2 rounded-xl border border-border px-3 text-xs font-semibold text-muted transition-colors hover:bg-surface-hover hover:text-foreground disabled:opacity-60"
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
