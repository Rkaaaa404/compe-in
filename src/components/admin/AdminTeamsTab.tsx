'use client';

import { useEffect, useState } from 'react';
import { Loader2, Plus, Search, Users } from 'lucide-react';
import type { AdminTeam, AdminUser } from '@/types/admin';
import { adminFetch, fetchAdminTeams, fetchAdminUsers } from './admin-api';

const inputClass =
  'w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent/40';

export function AdminTeamsTab() {
  const [filter, setFilter] = useState('');
  const [reloadToken, setReloadToken] = useState(0);
  const [result, setResult] = useState<{ token: number; teams: AdminTeam[] | null; error: string | null }>({
    token: -1,
    teams: null,
    error: null,
  });
  const loading = result.token !== reloadToken;

  useEffect(() => {
    const ctrl = new AbortController();
    fetchAdminTeams('', ctrl.signal)
      .then((teams) => setResult({ token: reloadToken, teams, error: null }))
      .catch((err: unknown) => {
        if (err instanceof Error && err.name === 'AbortError') return;
        setResult({ token: reloadToken, teams: null, error: err instanceof Error ? err.message : 'Gagal memuat tim' });
      });
    return () => ctrl.abort();
  }, [reloadToken]);

  const q = filter.trim().toLowerCase();
  const teams = (result.teams ?? []).filter(
    (t) => !q || t.name.toLowerCase().includes(q) || t.owner_name.toLowerCase().includes(q)
  );

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="relative w-full sm:max-w-sm">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              type="search"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Cari tim atau owner..."
              aria-label="Cari tim"
              className={`${inputClass} pl-8`}
            />
          </div>
          <p className="shrink-0 text-[11px] text-muted">
            {result.teams ? `${result.teams.length} tim` : ' '}
            {loading && <Loader2 size={12} className="ml-1.5 inline animate-spin" />}
          </p>
        </div>

        {result.error && <p role="alert" className="text-xs text-rose-500">{result.error}</p>}

        <div className="rounded-2xl border border-border bg-surface shadow-xs divide-y divide-border">
          {result.teams && teams.length === 0 && (
            <p className="px-4 py-10 text-center text-xs text-muted">Belum ada tim.</p>
          )}
          {teams.map((t) => (
            <div key={t.id} className="flex items-center justify-between gap-3 px-4 py-3 text-xs">
              <div className="min-w-0">
                <p className="truncate font-semibold text-foreground">{t.name}</p>
                <p className="text-muted">
                  Owner: {t.owner_name} · <Users size={11} className="inline -mt-0.5" /> {t.member_count} anggota
                </p>
              </div>
            </div>
          ))}
        </div>
        <p className="text-[11px] text-muted">
          Atur anggota dan perannya dari tab <strong>Pengguna</strong> (tombol &quot;Tambah ke Tim&quot;).
        </p>
      </div>

      <CreateTeamForm onCreated={() => setReloadToken((t) => t + 1)} />
    </div>
  );
}

function CreateTeamForm({ onCreated }: { onCreated: () => void }) {
  const [name, setName] = useState('');
  const [ownerQuery, setOwnerQuery] = useState('');
  const [owner, setOwner] = useState<AdminUser | null>(null);
  const [matches, setMatches] = useState<{ q: string; users: AdminUser[] }>({ q: '', users: [] });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const trimmed = ownerQuery.trim();
  useEffect(() => {
    if (owner || trimmed.length < 2) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      fetchAdminUsers(trimmed, 1, ctrl.signal)
        .then((d) => setMatches({ q: trimmed, users: d.users.slice(0, 8) }))
        .catch(() => undefined);
    }, 300);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [trimmed, owner]);

  const suggestions = !owner && trimmed.length >= 2 && matches.q === trimmed ? matches.users : [];

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!owner || !name.trim()) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await adminFetch('/api/admin/teams', { method: 'POST', body: { name: name.trim(), ownerId: owner.id } });
      setSuccess(`Tim "${name.trim()}" dibuat untuk ${owner.full_name || owner.email}.`);
      setName('');
      setOwner(null);
      setOwnerQuery('');
      onCreated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal membuat tim');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="h-fit rounded-2xl border border-border bg-surface p-5 shadow-xs space-y-3">
      <h3 className="text-sm font-bold text-foreground">Buat Tim Baru</h3>
      <label className="block space-y-1 text-xs">
        <span className="font-semibold text-foreground">Nama tim</span>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required className={inputClass} />
      </label>

      <div className="space-y-1 text-xs">
        <label htmlFor="admin-team-owner" className="font-semibold text-foreground">
          Owner
        </label>
        {owner ? (
          <div className="flex items-center justify-between rounded-xl border border-border bg-background px-3 py-2">
            <span>
              <span className="font-semibold text-foreground">{owner.full_name || owner.email}</span>
              <span className="block text-[11px] text-muted">{owner.email}</span>
            </span>
            <button type="button" onClick={() => setOwner(null)} className="text-[11px] font-semibold text-accent">
              Ganti
            </button>
          </div>
        ) : (
          <>
            <input
              id="admin-team-owner"
              type="search"
              value={ownerQuery}
              onChange={(e) => setOwnerQuery(e.target.value)}
              placeholder="Ketik nama atau email (min. 2 huruf)"
              className={inputClass}
              autoComplete="off"
            />
            {suggestions.length > 0 && (
              <ul className="max-h-48 overflow-y-auto rounded-xl border border-border divide-y divide-border">
                {suggestions.map((u) => (
                  <li key={u.id}>
                    <button
                      type="button"
                      onClick={() => setOwner(u)}
                      className="w-full px-3 py-2 text-left hover:bg-surface-hover"
                    >
                      <span className="font-semibold text-foreground">{u.full_name || u.email}</span>
                      <span className="block text-[11px] text-muted">{u.email}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>

      {error && <p role="alert" className="text-xs text-rose-500">{error}</p>}
      {success && <p role="status" className="text-xs text-emerald-600 dark:text-emerald-400">{success}</p>}

      <button
        type="submit"
        disabled={saving || !owner || !name.trim()}
        className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-foreground hover:bg-accent-hover disabled:opacity-50"
      >
        {saving ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
        Buat Tim
      </button>
    </form>
  );
}
