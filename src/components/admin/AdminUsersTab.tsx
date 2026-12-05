'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Lock,
  LockOpen,
  MailPlus,
  Search,
  ShieldCheck,
  ShieldOff,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  AdminAccessSettings,
  AdminTeam,
  AdminUser,
  AdminUserTeam,
  GlobalRole,
  TeamMemberRole,
} from '@/types/admin';
import {
  adminFetch,
  fetchAdminAccessSettings,
  fetchAdminTeams,
  fetchAdminUsers,
  type UsersResponse,
} from './admin-api';

const inputClass =
  'w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent/40';

function useDebounced<T>(value: T, ms = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

export function AdminUsersTab({ currentUserEmail }: { currentUserEmail?: string | null }) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const search = useDebounced(query.trim());
  const [reloadToken, setReloadToken] = useState(0);
  const requestKey = `${search}|${page}|${reloadToken}`;

  const [result, setResult] = useState<{ key: string; data: UsersResponse | null; error: string | null }>({
    key: '',
    data: null,
    error: null,
  });
  const loading = result.key !== requestKey;

  useEffect(() => {
    const ctrl = new AbortController();
    fetchAdminUsers(search, page, ctrl.signal)
      .then((data) => setResult({ key: requestKey, data, error: null }))
      .catch((err: unknown) => {
        if (err instanceof Error && err.name === 'AbortError') return;
        setResult({ key: requestKey, data: null, error: err instanceof Error ? err.message : 'Gagal memuat pengguna' });
      });
    return () => ctrl.abort();
  }, [search, page, requestKey]);

  const [actionError, setActionError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmRole, setConfirmRole] = useState<{ user: AdminUser; role: GlobalRole } | null>(null);
  const [confirmBan, setConfirmBan] = useState<{ user: AdminUser; banned: boolean } | null>(null);
  const [banReason, setBanReason] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<AdminUser | null>(null);
  const [addTarget, setAddTarget] = useState<AdminUser | null>(null);

  const reload = () => setReloadToken((t) => t + 1);

  async function run(key: string, action: () => Promise<unknown>) {
    setBusyKey(key);
    setActionError(null);
    try {
      await action();
      reload();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Aksi gagal');
    } finally {
      setBusyKey(null);
    }
  }

  const changeGlobalRole = () => {
    if (!confirmRole) return;
    const { user, role } = confirmRole;
    setConfirmRole(null);
    void run(`role-${user.id}`, () => adminFetch(`/api/admin/users/${user.id}`, { method: 'PATCH', body: { role } }));
  };

  const toggleBanUser = () => {
    if (!confirmBan) return;
    const { user, banned } = confirmBan;
    const reason = banned ? banReason.trim() || null : null;
    setConfirmBan(null);
    setBanReason('');
    void run(`ban-${user.id}`, () =>
      adminFetch(`/api/admin/users/${user.id}`, {
        method: 'PATCH',
        body: { banned, reason },
      })
    );
  };

  const deleteUserAccount = () => {
    if (!confirmDelete) return;
    const target = confirmDelete;
    setConfirmDelete(null);
    void run(`delete-${target.id}`, () =>
      adminFetch(`/api/admin/users/${target.id}`, { method: 'DELETE' })
    );
  };

  const setTeamRole = (user: AdminUser, team: AdminUserTeam, role: TeamMemberRole) =>
    run(`team-${user.id}-${team.workspace_id}`, () =>
      adminFetch(`/api/admin/teams/${team.workspace_id}/members/${user.id}`, { method: 'PUT', body: { role } })
    );

  const removeFromTeam = (user: AdminUser, team: AdminUserTeam) =>
    run(`team-${user.id}-${team.workspace_id}`, () =>
      adminFetch(`/api/admin/teams/${team.workspace_id}/members/${user.id}`, { method: 'DELETE' })
    );

  // Keep showing the previous page while the next one loads.
  const data = result.data;
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div className="space-y-6">
      <AccessAllowlistCard currentUserEmail={currentUserEmail} />

      <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Cari nama atau email..."
            aria-label="Cari pengguna"
            className={`${inputClass} pl-8`}
          />
        </div>
        <p className="text-[11px] text-muted">
          {data ? `${data.total} pengguna` : ' '}
          {loading && <Loader2 size={12} className="ml-1.5 inline animate-spin" />}
        </p>
      </div>

      {(result.error || actionError) && (
        <p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-300">
          {actionError || result.error}
        </p>
      )}

      <div className="celestial-card rounded-2xl overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-border bg-parchment/50 dark:bg-background/50 text-muted">
            <tr>
              <th className="px-4 py-3 font-semibold">Pengguna</th>
              <th className="px-4 py-3 font-semibold">Peran Global</th>
              <th className="px-4 py-3 font-semibold">Tim</th>
              <th className="px-4 py-3 font-semibold text-right">Status &amp; Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {data?.users.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-10 text-center text-muted">
                  Tidak ada pengguna yang cocok.
                </td>
              </tr>
            )}
            {data?.users.map((u) => {
              const isSelf = !!currentUserEmail && u.email === currentUserEmail;
              const isBanned = Boolean(u.banned_at);
              const roleBusy = busyKey === `role-${u.id}`;
              const banBusy = busyKey === `ban-${u.id}`;
              const deleteBusy = busyKey === `delete-${u.id}`;
              return (
                <tr key={u.id} className={`align-top ${isBanned ? 'bg-rose-500/[0.04]' : ''}`}>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <p className="font-semibold text-foreground">{u.full_name || '—'}</p>
                      {isBanned && (
                        <span className="rounded-full bg-rose-500/15 border border-rose-500/30 px-2 py-0.5 text-[10px] font-bold uppercase text-rose-700 dark:text-rose-300">
                          Diblokir
                        </span>
                      )}
                    </div>
                    <p className="text-muted">{u.email}</p>
                    {isBanned && u.ban_reason && (
                      <p className="mt-1 text-[11px] text-rose-700 dark:text-rose-300">
                        Alasan: {u.ban_reason}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          u.role === 'admin' ? 'bg-accent/15 text-accent' : 'bg-border/60 text-muted'
                        }`}
                      >
                        {u.role}
                      </span>
                      {u.role === 'admin' ? (
                        <button
                          type="button"
                          disabled={isSelf || roleBusy}
                          title={isSelf ? 'Anda tidak dapat mencabut peran admin sendiri' : undefined}
                          onClick={() => setConfirmRole({ user: u, role: 'user' })}
                          className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[11px] font-semibold text-muted hover:text-rose-500 disabled:opacity-40"
                        >
                          {roleBusy ? <Loader2 size={12} className="animate-spin" /> : <ShieldOff size={12} />}
                          Cabut Admin
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={roleBusy}
                          onClick={() => setConfirmRole({ user: u, role: 'admin' })}
                          className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[11px] font-semibold text-muted hover:text-accent disabled:opacity-40"
                        >
                          {roleBusy ? <Loader2 size={12} className="animate-spin" /> : <ShieldCheck size={12} />}
                          Jadikan Admin
                        </button>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {u.teams.map((t) => {
                        const teamBusy = busyKey === `team-${u.id}-${t.workspace_id}`;
                        return (
                          <span
                            key={t.workspace_id}
                            className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2 py-1"
                          >
                            <span className="font-semibold text-foreground">{t.name}</span>
                            {t.role === 'owner' ? (
                              <span className="text-[10px] font-bold uppercase text-amber-600 dark:text-amber-400">owner</span>
                            ) : (
                              <>
                                <select
                                  aria-label={`Peran ${u.full_name || u.email} di ${t.name}`}
                                  value={t.role}
                                  disabled={teamBusy}
                                  onChange={(e) => void setTeamRole(u, t, e.target.value as TeamMemberRole)}
                                  className="rounded bg-transparent text-[11px] text-muted focus:outline-none"
                                >
                                  <option value="editor">editor</option>
                                  <option value="viewer">viewer</option>
                                </select>
                                <button
                                  type="button"
                                  aria-label={`Keluarkan dari ${t.name}`}
                                  disabled={teamBusy}
                                  onClick={() => void removeFromTeam(u, t)}
                                  className="text-muted hover:text-rose-500 disabled:opacity-40"
                                >
                                  {teamBusy ? <Loader2 size={12} className="animate-spin" /> : <X size={12} />}
                                </button>
                              </>
                            )}
                          </span>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => setAddTarget(u)}
                        className="inline-flex items-center gap-1 rounded-lg border border-dashed border-border px-2 py-1 text-[11px] font-semibold text-muted hover:text-accent hover:border-accent"
                      >
                        <UserPlus size={12} />
                        Tambah ke Tim
                      </button>
                    </div>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-right">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      {isBanned ? (
                        <button
                          type="button"
                          disabled={isSelf || banBusy || deleteBusy}
                          onClick={() => setConfirmBan({ user: u, banned: false })}
                          className="interactive-press inline-flex items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-40"
                        >
                          {banBusy ? <Loader2 size={12} className="animate-spin" /> : <CheckCircle2 size={12} />}
                          Buka Blokir
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isSelf || banBusy || deleteBusy}
                          title={isSelf ? 'Anda tidak dapat memblokir akun sendiri' : 'Blokir akun pengguna'}
                          onClick={() => {
                            setBanReason('');
                            setConfirmBan({ user: u, banned: true });
                          }}
                          className="interactive-press inline-flex items-center gap-1 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-500/20 disabled:opacity-40"
                        >
                          {banBusy ? <Loader2 size={12} className="animate-spin" /> : <Ban size={12} />}
                          Blokir
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isSelf || deleteBusy || banBusy}
                        title={isSelf ? 'Anda tidak dapat menghapus akun sendiri' : 'Hapus akun permanen'}
                        onClick={() => setConfirmDelete(u)}
                        className="interactive-press inline-flex items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 py-1 text-[11px] font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 disabled:opacity-40"
                      >
                        {deleteBusy ? <Loader2 size={12} className="animate-spin" /> : <Trash2 size={12} />}
                        Hapus
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {data && totalPages > 1 && (
        <div className="flex items-center justify-end gap-2 text-xs">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
            className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 disabled:opacity-40"
          >
            <ChevronLeft size={13} /> Sebelumnya
          </button>
          <span className="text-muted">
            {page} / {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 disabled:opacity-40"
          >
            Berikutnya <ChevronRight size={13} />
          </button>
        </div>
      )}

      {confirmRole && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm">
          <div role="dialog" aria-modal="true" className="w-full max-w-sm rounded-2xl border border-border bg-surface p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-foreground">
              {confirmRole.role === 'admin' ? 'Jadikan Administrator?' : 'Cabut Peran Admin?'}
            </h3>
            <p className="text-xs text-muted leading-relaxed">
              <strong className="text-foreground">{confirmRole.user.full_name || confirmRole.user.email}</strong>{' '}
              {confirmRole.role === 'admin'
                ? 'akan dapat mengelola seluruh kompetisi, pengguna, dan tim.'
                : 'akan kembali menjadi pengguna biasa.'}
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-border">
              <button
                type="button"
                onClick={() => setConfirmRole(null)}
                className="rounded-xl border border-border px-3.5 py-2 text-xs font-semibold text-muted hover:bg-surface-hover hover:text-foreground"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={changeGlobalRole}
                className="rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-foreground hover:bg-accent-hover"
              >
                Ya, Lanjutkan
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmBan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm">
          <div role="dialog" aria-modal="true" className="celestial-card-ornate animate-scale-in w-full max-w-sm rounded-2xl !bg-popover p-6 shadow-2xl space-y-4">
            <h3 className="font-display text-lg font-bold text-foreground">
              {confirmBan.banned ? 'Blokir Akun Pengguna?' : 'Buka Blokir Akun?'}
            </h3>
            <p className="text-xs text-muted leading-relaxed">
              <strong className="text-foreground">{confirmBan.user.full_name || confirmBan.user.email}</strong>{' '}
              {confirmBan.banned
                ? 'akan langsung dikeluarkan dari semua sesi aktif dan tidak dapat masuk lagi dengan Google hingga blokir dibuka.'
                : 'akan diizinkan masuk kembali ke Compe-In.'}
            </p>
            {confirmBan.banned && (
              <div className="space-y-1.5">
                <label htmlFor="admin-ban-reason" className="block text-[11px] font-semibold text-foreground">
                  Alasan blokir (opsional)
                </label>
                <input
                  id="admin-ban-reason"
                  type="text"
                  maxLength={300}
                  value={banReason}
                  onChange={(e) => setBanReason(e.target.value)}
                  placeholder="Misal: Akun tidak dikenal / akses tidak diizinkan"
                  className={inputClass}
                />
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2 border-t border-border">
              <button
                type="button"
                onClick={() => setConfirmBan(null)}
                className="interactive-press rounded-xl border border-border px-3.5 py-2 text-xs font-semibold text-muted hover:bg-surface-hover hover:text-foreground"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={toggleBanUser}
                className={`interactive-press rounded-xl px-4 py-2 text-xs font-semibold ${
                  confirmBan.banned
                    ? 'bg-amber-600 text-white hover:bg-amber-700'
                    : 'bg-accent text-accent-foreground hover:bg-accent-hover'
                }`}
              >
                {confirmBan.banned ? 'Ya, Blokir' : 'Buka Blokir'}
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm">
          <div role="dialog" aria-modal="true" className="celestial-card-ornate animate-scale-in w-full max-w-sm rounded-2xl !bg-popover p-6 shadow-2xl space-y-4">
            <h3 className="font-display text-lg font-bold text-rose-700 dark:text-rose-300">
              Hapus Akun Permanen?
            </h3>
            <p className="text-xs text-muted leading-relaxed">
              Akun <strong className="text-foreground">{confirmDelete.full_name || confirmDelete.email}</strong> beserta sesi login, daftar kompetisi pribadinya, dan keanggotaan tim akan dihapus permanen. Tindakan ini tidak dapat dibatalkan.
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-border">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="interactive-press rounded-xl border border-border px-3.5 py-2 text-xs font-semibold text-muted hover:bg-surface-hover hover:text-foreground"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={deleteUserAccount}
                className="interactive-press rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
              >
                Hapus Permanen
              </button>
            </div>
          </div>
        </div>
      )}

      {addTarget && (
        <AddToTeamDialog
          user={addTarget}
          onClose={() => setAddTarget(null)}
          onDone={() => {
            setAddTarget(null);
            reload();
          }}
        />
      )}
      </div>
    </div>
  );
}

function AccessAllowlistCard({ currentUserEmail }: { currentUserEmail?: string | null }) {
  const [settings, setSettings] = useState<AdminAccessSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toggling, setToggling] = useState(false);
  const [emailInput, setEmailInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [adding, setAdding] = useState(false);
  const [removingEmail, setRemovingEmail] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [loadedToken, setLoadedToken] = useState<number | null>(null);
  const loading = loadedToken !== reloadToken;

  useEffect(() => {
    const ctrl = new AbortController();
    fetchAdminAccessSettings(ctrl.signal)
      .then((res) => {
        setSettings(res);
        setError(null);
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.name === 'AbortError') return;
        setError(err instanceof Error ? err.message : 'Gagal memuat pengaturan akses');
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoadedToken(reloadToken);
      });
    return () => ctrl.abort();
  }, [reloadToken]);

  const handleToggleInviteOnly = async () => {
    if (!settings || toggling) return;
    setToggling(true);
    setError(null);
    try {
      const next = !settings.invite_only;
      await adminFetch('/api/admin/access', { method: 'PATCH', body: { inviteOnly: next } });
      setReloadToken((t) => t + 1);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah mode invite-only');
    } finally {
      setToggling(false);
    }
  };

  const handleAddEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = emailInput.trim();
    if (!trimmed || adding) return;
    setAdding(true);
    setError(null);
    try {
      await adminFetch('/api/admin/access', {
        method: 'POST',
        body: { email: trimmed, note: noteInput.trim() || null },
      });
      setEmailInput('');
      setNoteInput('');
      setReloadToken((t) => t + 1);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal menambahkan email ke allowlist');
    } finally {
      setAdding(false);
    }
  };

  const handleRemoveEmail = async (email: string) => {
    setRemovingEmail(email);
    setError(null);
    try {
      await adminFetch('/api/admin/access', { method: 'DELETE', body: { email } });
      setReloadToken((t) => t + 1);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus email dari allowlist');
    } finally {
      setRemovingEmail(null);
    }
  };

  const inviteOnly = settings?.invite_only ?? false;
  const normalizedSelf = currentUserEmail?.trim().toLowerCase() ?? null;

  return (
    <div className="celestial-card-ornate rounded-2xl p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            {inviteOnly ? (
              <Lock size={16} className="text-primary shrink-0" />
            ) : (
              <LockOpen size={16} className="text-amber-600 dark:text-amber-300 shrink-0" />
            )}
            <h2 className="font-display text-sm sm:text-base font-bold text-foreground">
              Akses Pendaftaran (Invite-Only &amp; Email Allowlist)
            </h2>
            {settings && (
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase border ${
                  inviteOnly
                    ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                    : 'bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/30'
                }`}
              >
                {inviteOnly ? 'Invite-Only Aktif' : 'Terbuka'}
              </span>
            )}
          </div>
          <p className="text-xs text-muted">
            Saat aktif, hanya akun Google yang email-nya terdaftar di bawah ini yang dapat membuat akun baru di Compe-In.
          </p>
        </div>

        <button
          type="button"
          disabled={!settings || toggling}
          onClick={handleToggleInviteOnly}
          className={`interactive-press shrink-0 inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold border disabled:opacity-50 ${
            inviteOnly
              ? 'bg-parchment/80 dark:bg-surface border-gold-soft/60 text-foreground hover:border-gold'
              : 'bg-cta text-cta-foreground border-gold-soft'
          }`}
        >
          {toggling && <Loader2 size={13} className="animate-spin" />}
          {inviteOnly ? 'Nonaktifkan Invite-Only' : 'Aktifkan Invite-Only'}
        </button>
      </div>

      {error && (
        <p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </p>
      )}

      {/* Add Email Form */}
      <form onSubmit={handleAddEmail} className="flex flex-col sm:flex-row gap-2">
        <input
          type="email"
          required
          value={emailInput}
          onChange={(e) => setEmailInput(e.target.value)}
          placeholder="email-teman@gmail.com"
          aria-label="Email Google yang diizinkan"
          className={`${inputClass} sm:flex-1`}
        />
        <input
          type="text"
          maxLength={200}
          value={noteInput}
          onChange={(e) => setNoteInput(e.target.value)}
          placeholder="Catatan opsional (misal: Tim CTF)"
          aria-label="Catatan email undangan"
          className={`${inputClass} sm:w-56`}
        />
        <button
          type="submit"
          disabled={adding || !emailInput.trim()}
          className="interactive-press inline-flex items-center justify-center gap-1.5 rounded-xl bg-cta px-4 py-2 text-xs font-semibold text-cta-foreground border border-gold-soft/60 hover:shadow-[var(--glow-gold)] disabled:opacity-50 shrink-0"
        >
          {adding ? <Loader2 size={13} className="animate-spin" /> : <MailPlus size={13} />}
          Tambah Email
        </button>
      </form>

      {/* Allowed Emails List */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-[11px] text-muted">
          <span>
            Daftar email diizinkan ({settings?.allowed_emails.length ?? 0})
          </span>
          {loading && <Loader2 size={12} className="animate-spin" />}
        </div>

        {settings && settings.allowed_emails.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border px-3 py-4 text-center text-xs text-muted">
            Belum ada email di daftar undangan.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2 max-h-44 overflow-y-auto pr-1">
            {settings?.allowed_emails.map((entry) => {
              const isSelf = normalizedSelf === entry.email.toLowerCase();
              const isRemoving = removingEmail === entry.email;
              return (
                <span
                  key={entry.email}
                  className="inline-flex items-center gap-2 rounded-full border border-border bg-parchment/70 dark:bg-background/60 px-3 py-1.5 text-xs"
                >
                  <span className="font-medium text-foreground">{entry.email}</span>
                  {entry.note && (
                    <span className="text-[10px] text-muted hidden sm:inline">· {entry.note}</span>
                  )}
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                      entry.has_account
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-primary/12 text-primary'
                    }`}
                  >
                    {entry.has_account ? 'Terdaftar' : 'Menunggu'}
                  </span>
                  {!isSelf && (
                    <button
                      type="button"
                      disabled={isRemoving}
                      onClick={() => void handleRemoveEmail(entry.email)}
                      aria-label={`Hapus ${entry.email} dari daftar undangan`}
                      className="text-muted hover:text-rose-600 dark:hover:text-rose-300 disabled:opacity-40"
                    >
                      {isRemoving ? <Loader2 size={12} className="animate-spin" /> : <X size={12} />}
                    </button>
                  )}
                </span>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function AddToTeamDialog({ user, onClose, onDone }: { user: AdminUser; onClose: () => void; onDone: () => void }) {
  const [teams, setTeams] = useState<AdminTeam[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [teamId, setTeamId] = useState('');
  const [role, setRole] = useState<TeamMemberRole>('viewer');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    fetchAdminTeams('', ctrl.signal)
      .then(setTeams)
      .catch((err: unknown) => {
        if (err instanceof Error && err.name === 'AbortError') return;
        setLoadError(err instanceof Error ? err.message : 'Gagal memuat tim');
      });
    return () => ctrl.abort();
  }, []);

  const memberOf = useMemo(() => new Set(user.teams.map((t) => t.workspace_id)), [user.teams]);
  const visibleTeams = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return (teams ?? []).filter((t) => !memberOf.has(t.id) && (!q || t.name.toLowerCase().includes(q)));
  }, [teams, filter, memberOf]);

  const submit = async () => {
    if (!teamId) return;
    setSaving(true);
    setError(null);
    try {
      await adminFetch(`/api/admin/teams/${teamId}/members/${user.id}`, { method: 'PUT', body: { role } });
      onDone();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal menambahkan ke tim');
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm">
      <div role="dialog" aria-modal="true" aria-labelledby="add-team-title" className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-2xl space-y-4">
        <h3 id="add-team-title" className="text-base font-bold text-foreground">
          Tambahkan {user.full_name || user.email} ke Tim
        </h3>

        <input
          type="search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Cari tim..."
          aria-label="Cari tim"
          className={inputClass}
        />

        <div className="max-h-56 overflow-y-auto rounded-xl border border-border divide-y divide-border">
          {!teams && !loadError && (
            <p className="p-3 text-xs text-muted flex items-center gap-1.5">
              <Loader2 size={12} className="animate-spin" /> Memuat tim...
            </p>
          )}
          {loadError && <p className="p-3 text-xs text-rose-500">{loadError}</p>}
          {teams && visibleTeams.length === 0 && (
            <p className="p-3 text-xs text-muted">Tidak ada tim yang tersedia. Buat tim baru di tab Tim.</p>
          )}
          {visibleTeams.map((t) => (
            <label key={t.id} className="flex cursor-pointer items-center gap-2.5 px-3 py-2 text-xs hover:bg-surface-hover">
              <input type="radio" name="admin-add-team" checked={teamId === t.id} onChange={() => setTeamId(t.id)} />
              <span className="flex-1">
                <span className="font-semibold text-foreground">{t.name}</span>
                <span className="block text-[11px] text-muted">
                  Owner: {t.owner_name} · {t.member_count} anggota
                </span>
              </span>
            </label>
          ))}
        </div>

        <fieldset className="flex items-center gap-4 text-xs">
          <legend className="sr-only">Peran di tim</legend>
          {(['viewer', 'editor'] as const).map((r) => (
            <label key={r} className="flex items-center gap-1.5">
              <input type="radio" name="admin-add-role" checked={role === r} onChange={() => setRole(r)} />
              <span className="font-semibold text-foreground">{r === 'editor' ? 'Editor' : 'Viewer'}</span>
              <span className="text-muted">{r === 'editor' ? '(bisa mengelola link hub)' : '(hanya melihat)'}</span>
            </label>
          ))}
        </fieldset>

        {error && <p role="alert" className="text-xs text-rose-500">{error}</p>}

        <div className="flex justify-end gap-2 pt-2 border-t border-border">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-xl border border-border px-3.5 py-2 text-xs font-semibold text-muted hover:bg-surface-hover hover:text-foreground"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={!teamId || saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-foreground hover:bg-accent-hover disabled:opacity-50"
          >
            {saving && <Loader2 size={13} className="animate-spin" />}
            Tambahkan
          </button>
        </div>
      </div>
    </div>
  );
}
