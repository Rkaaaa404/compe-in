'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Shield,
  Search,
  Trophy,
  AlertTriangle,
  CheckCircle2,
  Trash2,
  Edit,
  ExternalLink,
  Plus,
  RotateCcw,
  Loader2,
  Clock,
  Building,
  Users,
  UsersRound,
} from 'lucide-react';
import { AdminUsersTab } from './AdminUsersTab';
import { AdminTeamsTab } from './AdminTeamsTab';
import {
  CATEGORY_LABELS,
  STATUS_LABELS,
  LEVEL_LABELS,
  type CompetitionWithStages,

} from '@/types';
import { formatDate } from '@/lib/utils/dates';
import { isDataStale } from '@/lib/utils/status';
import { apiFetch } from '@/lib/utils/api-fetch';

const ADMIN_TABS = [
  { id: 'competitions', label: 'Kompetisi', icon: Trophy },
  { id: 'users', label: 'Pengguna', icon: Users },
  { id: 'teams', label: 'Tim', icon: UsersRound },
] as const;

type AdminTab = (typeof ADMIN_TABS)[number]['id'];

interface AdminClientProps {
  initialCompetitions: CompetitionWithStages[];
  currentUserEmail?: string | null;
  canCreateCompetition: boolean;
}

export function AdminClient({
  initialCompetitions,
  currentUserEmail,
  canCreateCompetition,
}: AdminClientProps) {
  const router = useRouter();
  const [tab, setTab] = useState<AdminTab>('competitions');
  const [competitions, setCompetitions] = useState<CompetitionWithStages[]>(initialCompetitions);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [onlyStale, setOnlyStale] = useState(false);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteComp, setConfirmDeleteComp] = useState<CompetitionWithStages | null>(null);

  // Stats
  const stats = useMemo(() => {
    const total = competitions.length;
    const upcoming = competitions.filter((c) => c.status === 'upcoming').length;
    const open = competitions.filter((c) => c.status === 'open').length;
    const closingSoon = competitions.filter((c) => c.status === 'closing_soon').length;
    const ongoing = competitions.filter((c) => c.status === 'ongoing').length;
    const ended = competitions.filter((c) => c.status === 'ended').length;
    const stale = competitions.filter((c) => isDataStale(c.last_verified_at)).length;
    const totalStages = competitions.reduce((sum, c) => sum + (c.stages?.length || 0), 0);

    return { total, upcoming, open, closingSoon, ongoing, ended, stale, totalStages };
  }, [competitions]);

  // Filtered competitions
  const filteredCompetitions = useMemo(() => {
    return competitions.filter((comp) => {
      // Category filter
      if (selectedCategory !== 'all' && comp.category !== selectedCategory) return false;

      // Status filter
      if (selectedStatus !== 'all' && comp.status !== selectedStatus) return false;

      // Stale filter
      if (onlyStale && !isDataStale(comp.last_verified_at)) return false;

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = comp.name.toLowerCase().includes(q);
        const matchOrg = comp.organizer?.toLowerCase().includes(q);
        const matchSlug = comp.slug.toLowerCase().includes(q);
        if (!matchName && !matchOrg && !matchSlug) return false;
      }

      return true;
    });
  }, [competitions, selectedCategory, selectedStatus, onlyStale, searchQuery]);

  const handleVerify = async (comp: CompetitionWithStages) => {
    try {
      setVerifyingId(comp.id);
      const res = await apiFetch(`/api/competitions/${comp.id}/verify`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error);

      // Update state
      setCompetitions((prev) =>
        prev.map((c) =>
          c.id === comp.id ? { ...c, last_verified_at: data.verifiedAt } : c
        )
      );
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Gagal memverifikasi';
      alert(message);
      setVerifyingId(null);
    }
  };

  const handleDelete = async () => {
    if (!confirmDeleteComp) return;

    try {
      setDeletingId(confirmDeleteComp.id);
      const res = await apiFetch(`/api/competitions/${confirmDeleteComp.id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error);

      setCompetitions((prev) => prev.filter((c) => c.id !== confirmDeleteComp.id));
      setConfirmDeleteComp(null);
      router.refresh();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Gagal menghapus kompetisi';
      alert(message);
      setDeletingId(null);
    }
  };

  const resetFilters = () => {
    setSearchQuery('');
    setSelectedCategory('all');
    setSelectedStatus('all');
    setOnlyStale(false);
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground flex items-center gap-2.5">
            <Shield className="text-accent h-7 w-7" />
            Panel Admin Compe-In
          </h1>
          <p className="text-sm text-muted mt-1">
            Kelola data seluruh kompetisi, verifikasi keakuratan informasi, dan pantau aktivitas platform.
          </p>
        </div>

        {canCreateCompetition && (
          <div className="flex items-center gap-2">
            <Link
              href="/competitions/new"
              className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-foreground hover:bg-accent-hover transition-colors shadow-xs"
            >
              <Plus size={15} />
              Tambah Kompetisi
            </Link>
          </div>
        )}
      </div>

      {/* Tabs */}
      <div role="tablist" aria-label="Bagian panel admin" className="flex gap-1 border-b border-border">
        {ADMIN_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-xs font-semibold transition-colors ${
              tab === t.id
                ? 'border-accent text-accent'
                : 'border-transparent text-muted hover:text-foreground'
            }`}
          >
            <t.icon size={14} />
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'users' && <AdminUsersTab currentUserEmail={currentUserEmail} />}
      {tab === 'teams' && <AdminTeamsTab />}

      {tab === 'competitions' && (<>
      {/* KPI Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Competitions */}
        <div className="rounded-2xl border border-border bg-surface p-4.5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-muted">Total Kompetisi</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-accent/10 text-accent">
              <Trophy size={16} />
            </span>
          </div>
          <p className="text-2xl font-bold text-foreground mt-2">{stats.total}</p>
          <p className="text-[11px] text-muted mt-0.5">{stats.totalStages} tahapan terdaftar</p>
        </div>

        {/* Dibuka & Segera Ditutup */}
        <div className="rounded-2xl border border-border bg-surface p-4.5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-muted">Status Aktif</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-500">
              <CheckCircle2 size={16} />
            </span>
          </div>
          <p className="text-2xl font-bold text-foreground mt-2">
            {stats.open + stats.closingSoon + stats.upcoming}
          </p>
          <p className="text-[11px] text-muted mt-0.5">
            {stats.open} buka, {stats.upcoming} belum buka, {stats.closingSoon} segera tutup
          </p>
        </div>

        {/* Berlangsung / Selesai */}
        <div className="rounded-2xl border border-border bg-surface p-4.5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-muted">Berjalan / Selesai</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary/12 text-primary">
              <Clock size={16} />
            </span>
          </div>
          <p className="text-2xl font-bold text-foreground mt-2">
            {stats.ongoing + stats.ended}
          </p>
          <p className="text-[11px] text-muted mt-0.5">
            {stats.ongoing} berjalan, {stats.ended} selesai
          </p>
        </div>

        {/* Data Perlu Verifikasi */}
        <div className="rounded-2xl border border-border bg-surface p-4.5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-muted">Data Perlu Verifikasi</span>
            <span
              className={`flex h-8 w-8 items-center justify-center rounded-xl ${
                stats.stale > 0 ? 'bg-amber-500/15 text-amber-500 animate-pulse' : 'bg-surface-hover text-muted'
              }`}
            >
              <AlertTriangle size={16} />
            </span>
          </div>
          <p
            className={`text-2xl font-bold mt-2 ${
              stats.stale > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-foreground'
            }`}
          >
            {stats.stale}
          </p>
          <p className="text-[11px] text-muted mt-0.5">
            {stats.stale > 0 ? '> 30 hari tanpa update' : 'Semua data segar'}
          </p>
        </div>
      </div>

      {/* Control bar */}
      <div className="rounded-2xl border border-border bg-surface p-4 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
          {/* Search bar */}
          <div className="relative w-full sm:w-80">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              type="text"
              placeholder="Cari nama, penyelenggara, slug..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-xl border border-border bg-surface-hover/50 pl-9 pr-3 py-2 text-xs text-foreground placeholder:text-muted focus:border-accent focus:outline-none"
            />
          </div>

          {/* Filter options */}
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            {/* Category */}
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="rounded-xl border border-border bg-surface px-3 py-2 text-xs text-foreground font-medium focus:border-accent focus:outline-none cursor-pointer"
            >
              <option value="all">Semua Kategori</option>
              {Object.entries(CATEGORY_LABELS).map(([cat, label]) => (
                <option key={cat} value={cat}>
                  {label}
                </option>
              ))}
            </select>

            {/* Status */}
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="rounded-xl border border-border bg-surface px-3 py-2 text-xs text-foreground font-medium focus:border-accent focus:outline-none cursor-pointer"
            >
              <option value="all">Semua Status</option>
              {Object.entries(STATUS_LABELS).map(([st, label]) => (
                <option key={st} value={st}>
                  {label}
                </option>
              ))}
            </select>

            {/* Stale toggle */}
            <button
              onClick={() => setOnlyStale(!onlyStale)}
              className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                onlyStale
                  ? 'bg-amber-500/15 border-amber-500 text-amber-700 dark:text-amber-300'
                  : 'border-border bg-surface text-muted hover:text-foreground'
              }`}
            >
              <AlertTriangle size={13} className={onlyStale ? 'text-amber-500' : ''} />
              <span>Data Usang ({stats.stale})</span>
            </button>

            {(searchQuery || selectedCategory !== 'all' || selectedStatus !== 'all' || onlyStale) && (
              <button
                onClick={resetFilters}
                className="flex items-center gap-1 rounded-xl p-2 text-xs text-muted hover:text-foreground hover:bg-surface-hover"
                title="Reset Filter"
              >
                <RotateCcw size={14} />
              </button>
            )}
          </div>
        </div>

        <div className="text-xs text-muted pt-2 border-t border-border/60 flex items-center justify-between">
          <span>
            Menampilkan <strong className="text-foreground">{filteredCompetitions.length}</strong> dari{' '}
            {competitions.length} kompetisi
          </span>
          {currentUserEmail && (
            <span className="text-[11px]">
              Login sebagai: <strong className="text-foreground">{currentUserEmail}</strong>
            </span>
          )}
        </div>
      </div>

      {/* Competitions Table */}
      <div className="rounded-2xl border border-border bg-surface shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-surface-hover/60 text-muted font-semibold">
              <tr>
                <th className="py-3.5 px-4">Kompetisi</th>
                <th className="py-3.5 px-4">Kategori & Tingkat</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4">Tahapan</th>
                <th className="py-3.5 px-4">Verifikasi</th>
                <th className="py-3.5 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {filteredCompetitions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-muted">
                    Tidak ada kompetisi yang cocok dengan filter yang dipilih.
                  </td>
                </tr>
              ) : (
                filteredCompetitions.map((comp) => {

                  const isVerifying = verifyingId === comp.id;

                  return (
                    <tr key={comp.id} className="hover:bg-surface-hover/30 transition-colors">
                      {/* Name & Slug */}
                      <td className="py-3.5 px-4">
                        <Link
                          href={`/competitions/${comp.slug}`}
                          className="font-bold text-sm text-foreground hover:text-accent transition-colors line-clamp-1"
                        >
                          {comp.name}
                        </Link>
                        {comp.organizer && (
                          <p className="text-[11px] text-muted flex items-center gap-1 mt-0.5">
                            <Building size={11} /> {comp.organizer}
                          </p>
                        )}
                        <p className="text-[10px] text-muted/60 font-mono mt-0.5">
                          /{comp.slug}
                        </p>
                      </td>

                      {/* Category & Level */}
                      <td className="py-3.5 px-4">
                        <div className="space-y-1">
                          <span className="inline-block rounded-md bg-surface border border-border px-2 py-0.5 text-[10px] font-semibold text-muted">
                            {CATEGORY_LABELS[comp.category]}
                          </span>
                          {comp.level && (
                            <p className="text-[11px] text-muted">
                              {LEVEL_LABELS[comp.level]}
                            </p>
                          )}
                        </div>
                      </td>

                      {/* Status */}
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${
                            comp.status === 'upcoming'
                              ? 'bg-indigo-500/15 text-indigo-500 border border-indigo-500/25'
                              : comp.status === 'open'
                              ? 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/25'
                              : comp.status === 'closing_soon'
                              ? 'bg-amber-500/15 text-amber-500 border border-amber-500/25'
                              : comp.status === 'ongoing'
                              ? 'bg-primary/15 text-primary border border-primary/25'
                              : comp.status === 'unscheduled'
                              ? 'bg-zinc-500/15 text-muted border border-border'
                              : 'bg-slate-500/15 text-slate-500 border border-slate-500/25'
                          }`}
                        >
                          ● {STATUS_LABELS[comp.status]}
                        </span>
                      </td>

                      {/* Stages */}
                      <td className="py-3.5 px-4">
                        <span className="font-semibold text-foreground">
                          {comp.stages?.length || 0}
                        </span>{' '}
                        <span className="text-muted text-[11px]">tahap</span>
                      </td>

                      {/* Verification Status */}
                      <td className="py-3.5 px-4">
                        <div className="space-y-1">
                          <p className="text-[11px] text-foreground font-medium">
                            {comp.last_verified_at
                              ? formatDate(comp.last_verified_at)
                              : 'Belum diverifikasi'}
                          </p>
                          {isDataStale(comp.last_verified_at) && (
                            <span className="inline-flex items-center gap-1 text-[10px] text-amber-500 font-semibold bg-amber-500/10 px-1.5 py-0.5 rounded">
                              <AlertTriangle size={10} />{' '}
                              {comp.last_verified_at ? 'Usang (>30 hari)' : 'Belum diverifikasi'}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Action buttons */}
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* Re-verify Button */}
                          <button
                            onClick={() => handleVerify(comp)}
                            disabled={isVerifying}
                            title="Tandai Terverifikasi Sekarang"
                            className="rounded-lg border border-border p-1.5 text-muted hover:border-accent hover:text-accent transition-colors"
                          >
                            {isVerifying ? (
                              <Loader2 size={13} className="animate-spin text-accent" />
                            ) : (
                              <CheckCircle2 size={13} />
                            )}
                          </button>

                          {/* Edit Button */}
                          <Link
                            href={`/competitions/${comp.slug}/edit`}
                            title="Edit Kompetisi"
                            className="rounded-lg border border-border p-1.5 text-muted hover:text-foreground hover:bg-surface-hover transition-colors"
                          >
                            <Edit size={13} />
                          </Link>

                          {/* Detail Button */}
                          <Link
                            href={`/competitions/${comp.slug}`}
                            title="Buka Halaman"
                            className="rounded-lg border border-border p-1.5 text-muted hover:text-foreground hover:bg-surface-hover transition-colors"
                          >
                            <ExternalLink size={13} />
                          </Link>

                          {/* Delete Button */}
                          <button
                            onClick={() => setConfirmDeleteComp(comp)}
                            title="Hapus Kompetisi"
                            className="rounded-lg border border-rose-500/20 bg-rose-500/5 p-1.5 text-rose-500 hover:bg-rose-500/15 transition-colors"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {confirmDeleteComp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="relative w-full max-w-sm rounded-2xl border border-border bg-surface p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-foreground">
              Konfirmasi Hapus Kompetisi
            </h3>
            <p className="text-xs text-muted leading-relaxed">
              Apakah Anda yakin ingin menghapus kompetisi{' '}
              <strong className="text-foreground">&quot;{confirmDeleteComp.name}&quot;</strong>? Semua tahapan dan pendaftaran terkait akan ikut terhapus.
            </p>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
              <button
                type="button"
                onClick={() => setConfirmDeleteComp(null)}
                disabled={!!deletingId}
                className="rounded-xl border border-border px-3.5 py-2 text-xs font-semibold text-muted hover:bg-surface-hover hover:text-foreground"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleDelete}
                disabled={!!deletingId}
                className="flex items-center gap-1.5 rounded-xl bg-rose-500 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-600 transition-colors shadow-xs"
              >
                {deletingId ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Trash2 size={14} />
                )}
                <span>Ya, Hapus</span>
              </button>
            </div>
          </div>
        </div>
      )}
      </>)}
    </div>
  );
}
