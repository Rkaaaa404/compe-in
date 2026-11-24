'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Loader2, X, Zap, FileInput, AlertTriangle } from 'lucide-react';
import { describeAction, type ActionStatus, type ChatAction } from '@/lib/ai/actions';
import { CHAT_DRAFT_STORAGE_KEY } from '@/lib/ai/chat-constants';
import { formatDateTime } from '@/lib/utils/dates';
import { CATEGORY_LABELS, STAGE_TYPE_LABELS } from '@/types';
import { apiFetch } from '@/lib/utils/api-fetch';

async function request(url: string, method: string, body: unknown): Promise<Record<string, unknown>> {
  const res = await apiFetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || json.success === false) {
    throw new Error(typeof json.error === 'string' ? json.error : `Gagal (${res.status})`);
  }
  return json;
}

/** Runs a confirmed action through the same REST endpoints the regular UI uses. */
async function runAction(action: ChatAction): Promise<void> {
  switch (action.kind) {
    case 'follow':
      await request('/api/my/competitions', 'POST', { competitionId: action.competitionId });
      return;
    case 'unfollow':
      await request('/api/my/competitions', 'DELETE', { competitionId: action.competitionId });
      return;
    case 'set_status':
      await request('/api/my/competitions', 'POST', {
        competitionId: action.competitionId,
        progressStatus: action.to,
      });
      return;
    case 'set_stage':
      await request('/api/my/competitions', 'POST', {
        competitionId: action.competitionId,
        currentStageId: action.stageId,
      });
      return;
    case 'telegram_reminders':
      await request('/api/telegram/link', 'PATCH', { remindersEnabled: action.enabled });
      return;
    case 'add_hub_link': {
      let hubId = action.hubId;
      if (!hubId) {
        const created = await request(`/api/workspaces/${action.workspaceId}/link-hubs`, 'POST', {
          competitionId: action.competitionId,
        });
        hubId = (created.hub as { id: string }).id;
      }
      await request(`/api/link-hubs/${hubId}/items`, 'POST', {
        label: action.label,
        url: action.url,
        category: action.category,
      });
      return;
    }
    case 'import_draft':
      sessionStorage.setItem(CHAT_DRAFT_STORAGE_KEY, JSON.stringify(action.draft));
      return;
  }
}

const DONE_TEXT: Partial<Record<ChatAction['kind'], string>> = {
  import_draft: 'Draf dibuka di form',
};

interface ChatActionCardProps {
  action: ChatAction;
  status: ActionStatus;
  onStatusChange: (status: ActionStatus) => void;
}

export function ChatActionCard({ action, status, onStatusChange }: ChatActionCardProps) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isImport = action.kind === 'import_draft';

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await runAction(action);
      onStatusChange('done');
      // Other actions refresh pages via apiFetch -> ClientCacheSync
      if (isImport) router.push('/competitions/new?draft=chat');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Aksi gagal dijalankan');
      onStatusChange('error');
    } finally {
      setBusy(false);
    }
  };

  const settled = status === 'done' || status === 'dismissed';

  return (
    <div className="my-2 rounded-xl border border-accent/30 bg-surface p-3 space-y-2 not-prose">
      <div className="flex items-start gap-2">
        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent">
          {isImport ? <FileInput size={14} /> : <Zap size={14} />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
            {isImport ? 'Draf smart import' : 'Butuh konfirmasi'}
          </p>
          <p className="text-sm font-semibold text-foreground break-words">{describeAction(action)}</p>
        </div>
      </div>

      {action.kind === 'import_draft' && (
        <div className="text-xs text-muted space-y-1">
          <p>
            {CATEGORY_LABELS[action.draft.category]}
            {action.draft.organizer ? ` · ${action.draft.organizer}` : ''} · {action.draft.stages.length} tahap
          </p>
          {action.draft.stages.length > 0 && (
            <ul className="space-y-0.5">
              {action.draft.stages.slice(0, 6).map((s, i) => (
                <li key={i} className="truncate">
                  • {s.name} ({STAGE_TYPE_LABELS[s.type]})
                  {s.end_date ? ` — s.d. ${formatDateTime(s.end_date)}` : ''}
                </li>
              ))}
              {action.draft.stages.length > 6 && <li>• +{action.draft.stages.length - 6} tahap lain</li>}
            </ul>
          )}
        </div>
      )}

      {action.kind === 'add_hub_link' && (
        <p className="text-xs text-muted break-all">{action.url}</p>
      )}

      {status === 'done' ? (
        <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-600">
          <Check size={14} /> {DONE_TEXT[action.kind] ?? 'Berhasil'}
        </p>
      ) : status === 'dismissed' ? (
        <p className="text-xs text-muted">Dibatalkan</p>
      ) : null}

      {error && (
        <p className="flex items-start gap-1.5 text-xs text-rose-500">
          <AlertTriangle size={13} className="mt-0.5 shrink-0" /> {error}
        </p>
      )}

      {!settled && (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={confirm}
            disabled={busy}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-accent-foreground hover:bg-accent-hover disabled:opacity-50 transition-colors"
          >
            {busy ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
            {isImport ? 'Buka di form' : status === 'error' ? 'Coba lagi' : 'Konfirmasi'}
          </button>
          <button
            type="button"
            onClick={() => onStatusChange('dismissed')}
            disabled={busy}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-semibold text-muted hover:text-foreground hover:bg-surface-hover disabled:opacity-50 transition-colors"
          >
            <X size={13} /> Batal
          </button>
        </div>
      )}
    </div>
  );
}
