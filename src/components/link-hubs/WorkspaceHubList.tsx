'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Link2, Loader2, Plus } from 'lucide-react';
import type { LinkHubSummary } from '@/types/link-hubs';
import { apiFetch } from '@/lib/utils/api-fetch';

interface WorkspaceHubListProps {
  workspaceId: string;
  hubs: LinkHubSummary[];
  canEdit: boolean;
  /** Competitions the viewer follows that do not have a hub here yet. */
  candidateCompetitions: { id: string; name: string }[];
}

export function WorkspaceHubList({ workspaceId, hubs, canEdit, candidateCompetitions }: WorkspaceHubListProps) {
  const router = useRouter();
  const [competitionId, setCompetitionId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!competitionId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/workspaces/${workspaceId}/link-hubs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ competitionId }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Gagal membuat link hub');
      router.push(`/workspaces/${workspaceId}/competitions/${competitionId}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan');
      setBusy(false);
    }
  };

  return (
    <section className="space-y-3">
      <h2 className="text-sm font-bold uppercase tracking-wide text-muted">Link Hub Kompetisi ({hubs.length})</h2>

      {canEdit && (
        <form
          onSubmit={handleCreate}
          className="flex flex-col gap-2 rounded-2xl border border-border bg-surface p-4 shadow-xs sm:flex-row sm:items-center"
        >
          <select
            aria-label="Pilih kompetisi"
            value={competitionId}
            onChange={(e) => setCompetitionId(e.target.value)}
            disabled={candidateCompetitions.length === 0}
            className="min-h-[40px] flex-1 rounded-xl border border-border bg-background px-3 text-sm text-foreground focus:border-accent focus:outline-none disabled:opacity-60"
          >
            <option value="">
              {candidateCompetitions.length === 0
                ? 'Ikuti kompetisi dulu, atau buat hub dari halaman detail kompetisi'
                : 'Pilih kompetisi yang Anda ikuti…'}
            </option>
            {candidateCompetitions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={busy || !competitionId}
            className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-foreground transition-colors hover:bg-accent-hover disabled:opacity-50"
          >
            {busy ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
            Buat Link Hub
          </button>
        </form>
      )}
      {error && <p className="text-sm text-red-500">{error}</p>}

      {hubs.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted">
          Belum ada link hub. {canEdit ? 'Pilih kompetisi di atas untuk memulai.' : 'Minta editor tim untuk membuatnya.'}
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {hubs.map((hub) => (
            <li key={hub.id}>
              <Link
                href={`/workspaces/${workspaceId}/competitions/${hub.competition_id}`}
                className="group flex min-h-[64px] items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4 shadow-xs transition-all hover:border-accent hover:shadow-md"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent">
                    <Link2 size={18} />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-foreground">{hub.competition.name}</span>
                    <span className="block text-xs text-muted">{hub.item_count} link</span>
                  </span>
                </span>
                <ArrowRight size={15} className="shrink-0 text-muted transition-transform group-hover:translate-x-0.5" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
