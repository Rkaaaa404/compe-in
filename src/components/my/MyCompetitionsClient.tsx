'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Trophy,
  Calendar,
  AlertTriangle,
  DollarSign,
  Clock,
  List,
  Search,
  ArrowRight,
  Edit,
  Link2,
  Download,
} from 'lucide-react';
import type { JoinedCompetition, TimeConflict, FollowStatus } from '@/types';
import dynamic from 'next/dynamic';
import { formatIDR, formatDate, daysUntil } from '@/lib/utils/dates';
import { getNextStageAfter } from '@/lib/utils/status';
import {
  CATEGORY_LABELS,
  FOLLOW_STATUSES,
  FOLLOW_STATUS_LABELS,
  FOLLOW_STATUS_COLORS,
  FOLLOW_STATUS_GROUPS,
} from '@/types';
import { JoinCompetitionModal } from '@/components/competitions/JoinCompetitionModal';
import { apiFetch } from '@/lib/utils/api-fetch';

const GanttTimeline = dynamic(() =>
  import('@/components/timeline/GanttTimeline').then((m) => m.GanttTimeline)
);

type StatusFilter = 'all' | keyof typeof FOLLOW_STATUS_GROUPS;

const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: 'active', label: 'Aktif' },
  { value: 'waiting', label: 'Menunggu' },
  { value: 'done', label: 'Selesai' },
  { value: 'all', label: 'Semua' },
];

const NEXT_STEP_STATUS: Partial<Record<FollowStatus, FollowStatus>> = {
  interested: 'registered',
  registered: 'submitted',
  advanced: 'submitted',
};

const DONE_SET = new Set<FollowStatus>(FOLLOW_STATUS_GROUPS.done);
const WAITING_SET = new Set<FollowStatus>(FOLLOW_STATUS_GROUPS.waiting);

function getConflictUrgency(overlapStart: string, overlapEnd: string) {
  const now = new Date();
  const start = new Date(overlapStart);
  const end = new Date(overlapEnd);
  if (start <= now && now <= end) {
    return {
      text: 'Sedang Berlangsung',
      badgeClass: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
    };
  }
  const days = daysUntil(overlapStart, now);
  if (days <= 0) {
    return {
      text: 'Hari ini',
      badgeClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
    };
  }
  if (days === 1) {
    return {
      text: 'Besok',
      badgeClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
    };
  }
  return {
    text: `${days} hari lagi`,
    badgeClass: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20',
  };
}

interface MyCompetitionsClientProps {
  initialCompetitions: JoinedCompetition[];
  initialConflicts: TimeConflict[];
  /** Rendered below the KPI cards (e.g. Telegram reminder settings). */
  sidePanel?: React.ReactNode;
}

export function MyCompetitionsClient({
  initialCompetitions,
  initialConflicts,
  sidePanel,
}: MyCompetitionsClientProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<'timeline' | 'list'>('timeline');
  const [selectedCompForEdit, setSelectedCompForEdit] =
    useState<JoinedCompetition | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(() => {
    const hasActive = initialCompetitions.some((item) =>
      FOLLOW_STATUS_GROUPS.active.includes(item.user_competition.progress_status)
    );
    if (hasActive) return 'active';
    const hasWaiting = initialCompetitions.some((item) =>
      FOLLOW_STATUS_GROUPS.waiting.includes(item.user_competition.progress_status)
    );
    return hasWaiting ? 'waiting' : 'all';
  });
  const [statusOverrides, setStatusOverrides] = useState<Record<string, FollowStatus>>({});
  const [stageOverrides, setStageOverrides] = useState<Record<string, string | null>>({});
  const [savingStatusId, setSavingStatusId] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  const statusOf = (item: JoinedCompetition): FollowStatus =>
    statusOverrides[item.competition.id] ?? item.user_competition.progress_status;

  const stageOf = (item: JoinedCompetition): string | null =>
    item.competition.id in stageOverrides
      ? stageOverrides[item.competition.id]
      : (item.user_competition.current_stage_id ?? null);

  const visibleCompetitions = useMemo(
    () =>
      statusFilter === 'all'
        ? initialCompetitions
        : initialCompetitions.filter((item) =>
            FOLLOW_STATUS_GROUPS[statusFilter].includes(
              statusOverrides[item.competition.id] ?? item.user_competition.progress_status
            )
          ),
    [initialCompetitions, statusFilter, statusOverrides]
  );

  const handleStatusChange = async (competitionId: string, next: FollowStatus) => {
    const previous = statusOverrides[competitionId];
    setStatusOverrides((cur) => ({ ...cur, [competitionId]: next }));
    setSavingStatusId(competitionId);
    setStatusError(null);
    try {
      const res = await apiFetch('/api/my/competitions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ competitionId, progressStatus: next }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Gagal memperbarui status');
      router.refresh();
    } catch (err: unknown) {
      setStatusOverrides((cur) => {
        const copy = { ...cur };
        if (previous) copy[competitionId] = previous;
        else delete copy[competitionId];
        return copy;
      });
      setStatusError(err instanceof Error ? err.message : 'Gagal memperbarui status');
    } finally {
      setSavingStatusId(null);
    }
  };

  const handleStageChange = async (competitionId: string, nextStageId: string | null) => {
    const hadOverride = competitionId in stageOverrides;
    const previous = stageOverrides[competitionId];
    setStageOverrides((cur) => ({ ...cur, [competitionId]: nextStageId }));
    setSavingStatusId(competitionId);
    setStatusError(null);
    try {
      const res = await apiFetch('/api/my/competitions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ competitionId, currentStageId: nextStageId }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Gagal memperbarui tahap');
      router.refresh();
    } catch (err: unknown) {
      setStageOverrides((cur) => {
        const copy = { ...cur };
        if (hadOverride) copy[competitionId] = previous ?? null;
        else delete copy[competitionId];
        return copy;
      });
      setStatusError(err instanceof Error ? err.message : 'Gagal memperbarui tahap');
    } finally {
      setSavingStatusId(null);
    }
  };

  const handleAdvanceStage = async (item: JoinedCompetition) => {
    const compId = item.competition.id;
    const curStageId = stageOf(item);
    const nextStage = getNextStageAfter(item.stages, curStageId);
    const prevStatus = statusOverrides[compId];
    const hadStageOverride = compId in stageOverrides;
    const prevStage = stageOverrides[compId];

    setStatusOverrides((cur) => ({ ...cur, [compId]: 'advanced' }));
    if (nextStage) {
      setStageOverrides((cur) => ({ ...cur, [compId]: nextStage.id }));
    }
    setSavingStatusId(compId);
    setStatusError(null);
    try {
      const res = await apiFetch('/api/my/competitions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          competitionId: compId,
          progressStatus: 'advanced',
          ...(nextStage ? { currentStageId: nextStage.id } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Gagal memperbarui progres');
      router.refresh();
    } catch (err: unknown) {
      setStatusOverrides((cur) => {
        const copy = { ...cur };
        if (prevStatus) copy[compId] = prevStatus;
        else delete copy[compId];
        return copy;
      });
      if (nextStage) {
        setStageOverrides((cur) => {
          const copy = { ...cur };
          if (hadStageOverride) copy[compId] = prevStage ?? null;
          else delete copy[compId];
          return copy;
        });
      }
      setStatusError(err instanceof Error ? err.message : 'Gagal memperbarui progres');
    } finally {
      setSavingStatusId(null);
    }
  };

  // Compute summary stats
  const totalCompetitions = initialCompetitions.length;
  const totalFees = initialCompetitions.reduce(
    (sum, item) => sum + (item.user_competition.fee_paid_idr || 0),
    0
  );

  // Memoize sorted conflicts defensively to guarantee closest-schedule-first order
  const sortedConflicts = useMemo(() => {
    return [...initialConflicts].sort((a, b) => {
      const startA = new Date(a.overlap_start).getTime();
      const startB = new Date(b.overlap_start).getTime();
      if (startA !== startB) return startA - startB;
      const endA = new Date(a.overlap_end).getTime();
      const endB = new Date(b.overlap_end).getTime();
      if (endA !== endB) return endA - endB;
      const compOrder = a.competition_a.name.localeCompare(b.competition_a.name);
      if (compOrder !== 0) return compOrder;
      return a.stage_a.name.localeCompare(b.stage_a.name);
    });
  }, [initialConflicts]);

  const totalConflicts = sortedConflicts.length;

  // Find nearest upcoming deadline across active/waiting competitions
  const nearestDeadline = useMemo(() => {
    let best: {
      compName: string;
      stageName: string;
      daysRemaining: number;
    } | null = null;
    let nearestDeadlineMs = Infinity;
    const nowMs = new Date().getTime();

    for (const item of initialCompetitions) {
      const currentStatus =
        statusOverrides[item.competition.id] ?? item.user_competition.progress_status;
      if (DONE_SET.has(currentStatus)) continue;

      for (const s of item.stages) {
        if (
          WAITING_SET.has(currentStatus) &&
          (s.type === 'registration' || s.type === 'submission')
        ) {
          continue;
        }
        const endMs = new Date(s.end_date).getTime();
        if (endMs > nowMs && endMs < nearestDeadlineMs) {
          nearestDeadlineMs = endMs;
          best = {
            compName: item.competition.name,
            stageName: s.name,
            daysRemaining: daysUntil(s.end_date),
          };
        }
      }
    }
    return best;
  }, [initialCompetitions, statusOverrides]);

  return (
    <div className="space-y-8 animate-fade-up">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-foreground flex items-center gap-2.5">
            <Trophy className="text-gold h-7 w-7 shrink-0" />
            Kompetisi Saya
          </h1>
          <p className="text-sm text-muted">
            Pantau status keikutsertaan, linimasa tahapan, dan bentrok jadwal kompetisi yang Anda ikuti.
          </p>
        </div>

        <div className="flex w-full sm:w-auto flex-col sm:flex-row sm:items-center gap-2">
          {totalCompetitions > 0 && (
            <a
              href="/api/my/competitions/export"
              download
              className="interactive-press inline-flex items-center justify-center gap-1.5 rounded-full border border-border bg-surface px-3.5 py-2 sm:py-1.5 min-h-[40px] sm:min-h-0 text-xs font-semibold text-foreground hover:bg-surface-hover"
              title="Unduh jadwal sebagai Markdown, siap ditempel ke AI lain"
            >
              <Download size={14} />
              Unduh Jadwal (.md)
            </a>
          )}

          {/* Tab switcher */}
          <div className="flex w-full sm:w-auto items-center rounded-full border border-gold-soft/50 bg-parchment/70 dark:bg-surface p-1 text-xs font-semibold">
            <button
              onClick={() => setActiveTab('timeline')}
              className={`interactive-press flex flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-full px-3.5 py-2 sm:py-1.5 min-h-[40px] sm:min-h-0 ${
                activeTab === 'timeline'
                  ? 'bg-cta text-cta-foreground shadow-xs'
                  : 'text-muted hover:text-foreground'
              }`}
            >
              <Calendar size={14} />
              Gantt Timeline
            </button>
            <button
              onClick={() => setActiveTab('list')}
              className={`interactive-press flex flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-full px-3.5 py-2 sm:py-1.5 min-h-[40px] sm:min-h-0 ${
                activeTab === 'list'
                  ? 'bg-cta text-cta-foreground shadow-xs'
                  : 'text-muted hover:text-foreground'
              }`}
            >
              <List size={14} />
              Daftar ({totalCompetitions})
            </button>
          </div>
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* Total Diikuti */}
        <div className="celestial-card-ornate rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-muted">Kompetisi Diikuti</span>
            <span className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-full bg-parchment dark:bg-primary/15 border border-gold-soft/50 text-gold">
              <Trophy size={15} />
            </span>
          </div>
          <p className="text-xl sm:text-2xl font-bold text-foreground mt-2 tabular-nums">{totalCompetitions}</p>
          <p className="text-[10px] sm:text-[11px] text-muted mt-0.5 truncate">Program aktif tersimpan</p>
        </div>

        {/* Total Biaya Pendaftaran */}
        <div className="celestial-card-ornate rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-muted">Total Biaya Masuk</span>
            <span className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-full bg-emerald-500/12 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300">
              <DollarSign size={15} />
            </span>
          </div>
          <p className="text-xl sm:text-2xl font-bold text-foreground mt-2 truncate tabular-nums">
            {totalFees > 0 ? formatIDR(totalFees) : 'Rp 0'}
          </p>
          <p className="text-[10px] sm:text-[11px] text-muted mt-0.5 truncate">Akumulasi registrasi</p>
        </div>

        {/* Bentrok Jadwal Terdeteksi */}
        <div className="celestial-card-ornate rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-muted">Bentrok Jadwal</span>
            <span
              className={`flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-full ${
                totalConflicts > 0
                  ? 'bg-amber-500/15 border border-amber-500/35 text-amber-700 dark:text-amber-300'
                  : 'bg-parchment dark:bg-surface-hover border border-border text-muted'
              }`}
            >
              <AlertTriangle size={15} />
            </span>
          </div>
          <p
            className={`text-xl sm:text-2xl font-bold mt-2 tabular-nums ${
              totalConflicts > 0 ? 'text-amber-700 dark:text-amber-300' : 'text-foreground'
            }`}
          >
            {totalConflicts}
          </p>
          <p className="text-[10px] sm:text-[11px] text-muted mt-0.5 truncate">
            {totalConflicts > 0 ? 'Perlu penyesuaian' : 'Jadwal aman terkendali'}
          </p>
        </div>

        {/* Deadline Terdekat */}
        <div className="celestial-card-ornate rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-muted">Batas Terdekat</span>
            <span className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-full bg-primary/12 border border-primary/25 text-primary">
              <Clock size={15} />
            </span>
          </div>
          <p className="text-xl sm:text-2xl font-bold text-foreground mt-2 truncate tabular-nums">
            {nearestDeadline
              ? nearestDeadline.daysRemaining === 0
                ? 'Hari Ini!'
                : `${nearestDeadline.daysRemaining} hari lagi`
              : '-'}
          </p>
          <p className="text-[10px] sm:text-[11px] text-muted mt-0.5 truncate">
            {nearestDeadline ? nearestDeadline.stageName : 'Belum ada jadwal'}
          </p>
        </div>
      </div>

      {/* Prominent Conflict Alert Banner (if any) */}
      {totalConflicts > 0 && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-5 text-amber-800 dark:text-amber-200 shadow-xs space-y-3">
          <div className="flex items-center gap-2 font-bold text-sm text-amber-900 dark:text-amber-100">
            <AlertTriangle className="text-amber-600 dark:text-amber-400 h-5 w-5" />
            <span>Peringatan: Ditemukan {totalConflicts} Bentrok Jadwal Tahapan Wajib Hadir</span>
          </div>
          <p className="text-xs opacity-90 max-w-3xl">
            Tahapan berikut membutuhkan kehadiran aktif (final, presentasi, atau seminar) dan berlangsung pada rentang tanggal yang saling tumpang tindih:
          </p>

          <div className="grid gap-2 sm:grid-cols-2">
            {sortedConflicts.map((c, i) => {
              const urgency = getConflictUrgency(c.overlap_start, c.overlap_end);
              return (
                <div
                  key={`${c.competition_a.id}-${c.competition_b.id}-${c.stage_a.id}-${c.stage_b.id}`}
                  className="rounded-xl border border-amber-500/30 bg-surface/70 p-3 text-xs space-y-1.5 shadow-xs"
                >
                  <div className="flex items-center justify-between font-semibold text-foreground gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-amber-600 dark:text-amber-400 font-bold shrink-0">Bentrok #{i + 1}</span>
                      <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold border shrink-0 ${urgency.badgeClass}`}>
                        {urgency.text}
                      </span>
                    </div>
                    <span className="text-[10px] text-muted shrink-0">
                      {formatDate(c.overlap_start)} - {formatDate(c.overlap_end)}
                    </span>
                  </div>
                  <div className="text-[11px] text-muted space-y-0.5">
                    <p className="truncate">
                      • <strong className="text-foreground">{c.stage_a.name}</strong> ({c.competition_a.name})
                    </p>
                    <p className="truncate">
                      • <strong className="text-foreground">{c.stage_b.name}</strong> ({c.competition_b.name})
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {sidePanel}

      {totalCompetitions > 0 && (
        <div
          className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0 -mx-4 px-4 sm:mx-0 sm:px-0 sm:flex-wrap scrollbar-none touch-momentum"
          role="group"
          aria-label="Filter status keikutsertaan"
        >
          {STATUS_FILTERS.map((f) => {
            const count =
              f.value === 'all'
                ? totalCompetitions
                : initialCompetitions.filter((item) =>
                    FOLLOW_STATUS_GROUPS[f.value as keyof typeof FOLLOW_STATUS_GROUPS].includes(statusOf(item))
                  ).length;
            return (
              <button
                key={f.value}
                type="button"
                aria-pressed={statusFilter === f.value}
                onClick={() => setStatusFilter(f.value)}
                className={`shrink-0 min-h-[40px] sm:min-h-[36px] rounded-full border px-3.5 text-xs font-semibold transition-colors ${
                  statusFilter === f.value
                    ? 'border-accent bg-accent text-accent-foreground'
                    : 'border-border bg-surface text-muted hover:text-foreground'
                }`}
              >
                {f.label} ({count})
              </button>
            );
          })}
          {statusError && <span className="shrink-0 text-xs text-red-500">{statusError}</span>}
        </div>
      )}

      {/* Main Content Area */}
      {totalCompetitions === 0 ? (
        /* Empty State */
        <div className="rounded-3xl border border-dashed border-border bg-surface p-12 text-center space-y-4">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-accent/10 text-accent">
            <Trophy size={32} />
          </div>
          <div>
            <h3 className="text-lg font-bold text-foreground">
              Belum Ada Kompetisi yang Diikuti
            </h3>
            <p className="text-xs text-muted max-w-md mx-auto mt-1">
              Tambahkan kompetisi yang Anda ikuti dari Dashboard atau Kalender untuk mengaktifkan Gantt timeline dan deteksi bentrok jadwal otomatis.
            </p>
          </div>

          <div className="flex items-center justify-center gap-3 pt-2">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-xs font-semibold text-accent-foreground hover:bg-accent-hover transition-colors shadow-sm"
            >
              <Search size={14} />
              Jelajahi Dashboard
            </Link>
            <Link
              href="/calendar"
              className="inline-flex items-center gap-2 rounded-xl border border-border px-4 py-2.5 text-xs font-semibold text-foreground hover:bg-surface-hover transition-colors"
            >
              <Calendar size={14} />
              Buka Kalender
            </Link>
          </div>
        </div>
      ) : activeTab === 'timeline' ? (
        /* Gantt Timeline View */
        <GanttTimeline
          competitions={visibleCompetitions}
          conflicts={sortedConflicts}
          statusOf={statusOf}
          onStatusChange={handleStatusChange}
          stageOf={stageOf}
          onStageChange={handleStageChange}
          savingStatusId={savingStatusId}
        />
      ) : (
        /* List / Card View */
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visibleCompetitions.map((item) => {
              const comp = item.competition;
              const regStage = item.registered_stage;
              const fee = item.user_competition.fee_paid_idr;

              return (
                <div
                  key={comp.id}
                  className="rounded-2xl border border-border bg-surface p-5 shadow-xs flex flex-col justify-between space-y-4 transition-all hover:border-accent hover:shadow-md"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-md bg-surface-hover px-2 py-0.5 text-xs font-medium text-muted border border-border">
                        {CATEGORY_LABELS[comp.category]}
                      </span>

                      {regStage && (
                        <span className="rounded-md bg-accent/10 px-2 py-0.5 text-xs font-bold text-accent border border-accent/20">
                          {regStage.name}
                        </span>
                      )}
                    </div>

                    <Link
                      href={`/competitions/${comp.slug}`}
                      className="font-bold text-base text-foreground hover:text-accent transition-colors line-clamp-2"
                    >
                      {comp.name}
                    </Link>

                    {comp.organizer && (
                      <p className="text-xs text-muted truncate">
                        Penyelenggara: {comp.organizer}
                      </p>
                    )}

                    {/* Follow status */}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <label className="flex items-center text-xs">
                        <span className="sr-only">Status keikutsertaan</span>
                        <select
                          value={statusOf(item)}
                          disabled={savingStatusId === comp.id}
                          onChange={(e) => handleStatusChange(comp.id, e.target.value as FollowStatus)}
                          className={`min-h-[32px] rounded-lg border px-2 font-semibold focus:outline-none focus:ring-2 focus:ring-accent/40 disabled:opacity-60 ${FOLLOW_STATUS_COLORS[statusOf(item)]}`}
                        >
                          {FOLLOW_STATUSES.map((st) => (
                            <option key={st} value={st} className="bg-surface text-foreground">
                              {FOLLOW_STATUS_LABELS[st]}
                            </option>
                          ))}
                        </select>
                      </label>

                      {NEXT_STEP_STATUS[statusOf(item)] && (
                        <button
                          type="button"
                          disabled={savingStatusId === comp.id}
                          onClick={() =>
                            handleStatusChange(comp.id, NEXT_STEP_STATUS[statusOf(item)]!)
                          }
                          className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-border bg-surface-hover/50 px-2 text-[11px] font-medium text-muted transition-colors hover:border-accent hover:text-accent disabled:opacity-60"
                          title={`Lanjut ke ${FOLLOW_STATUS_LABELS[NEXT_STEP_STATUS[statusOf(item)]!]}`}
                        >
                          <span>→ {FOLLOW_STATUS_LABELS[NEXT_STEP_STATUS[statusOf(item)]!]}</span>
                        </button>
                      )}

                      {statusOf(item) === 'submitted' && (
                        <>
                          <button
                            type="button"
                            disabled={savingStatusId === comp.id}
                            onClick={() => handleAdvanceStage(item)}
                            className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 transition-colors hover:bg-emerald-500/20 disabled:opacity-60"
                            title="Konfirmasi lolos dan lanjut ke babak berikutnya"
                          >
                            <span>✓ Lolos</span>
                          </button>
                          <button
                            type="button"
                            disabled={savingStatusId === comp.id}
                            onClick={() => handleStatusChange(comp.id, 'not_selected')}
                            className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-border bg-surface-hover/50 px-2 text-[11px] font-medium text-muted transition-colors hover:border-rose-500/40 hover:text-rose-500 disabled:opacity-60"
                            title="Tandai belum lolos"
                          >
                            <span>✗ Belum Lolos</span>
                          </button>
                        </>
                      )}
                    </div>

                    {item.stages.length > 1 && (
                      <div className="pt-0.5 space-y-1">
                        <label className="flex items-center gap-2 text-xs">
                          <span className="text-[11px] text-muted shrink-0">Babak Aktif:</span>
                          <select
                            aria-label="Babak atau tahap aktif saat ini"
                            value={stageOf(item) ?? ''}
                            disabled={savingStatusId === comp.id}
                            onChange={(e) =>
                              handleStageChange(comp.id, e.target.value ? e.target.value : null)
                            }
                            className="min-h-[30px] flex-1 min-w-0 rounded-lg border border-border bg-surface px-2 text-[11px] font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-accent/40 disabled:opacity-60"
                          >
                            <option value="">Pilih babak saat ini</option>
                            {item.stages.map((st) => (
                              <option key={st.id} value={st.id}>
                                {st.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        {statusOf(item) === 'advanced' && (
                          <p className="text-[10px] text-muted leading-tight">
                            Pilih babak tujuan yang berhasil dimasuki (mis. Top 60 / Semifinal / Final).
                          </p>
                        )}
                      </div>
                    )}

                    {WAITING_SET.has(statusOf(item)) &&
                      (() => {
                        const curId = stageOf(item);
                        const curOrder = curId
                          ? (item.stages.find((s) => s.id === curId)?.sort_order ?? -1)
                          : -1;
                        return item.stages.some(
                          (s) =>
                            s.type === 'announcement' &&
                            new Date(s.end_date).getTime() < Date.now() &&
                            s.sort_order >= curOrder
                        );
                      })() && (
                        <p className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                          Jadwal pengumuman sudah lewat — perbarui hasil (Lolos / Juara / Belum Lolos).
                        </p>
                      )}

                    {/* Fee paid */}
                    <div className="pt-2 text-xs">
                      <span className="text-muted">Biaya Pendaftaran: </span>
                      <span className="font-semibold text-foreground">
                        {fee !== null ? formatIDR(fee) : 'Gratis / Belum Dicatat'}
                      </span>
                    </div>

                    {/* Personal Notes */}
                    {item.user_competition.notes && (
                      <div className="rounded-xl border border-border/70 bg-surface-hover/30 p-2.5 text-xs text-muted italic">
                        &quot;{item.user_competition.notes}&quot;
                      </div>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="pt-3 border-t border-border flex items-center justify-between text-xs">
                    <button
                      onClick={() => setSelectedCompForEdit(item)}
                      className="inline-flex items-center gap-1 font-semibold text-accent hover:underline"
                    >
                      <Edit size={13} />
                      Ubah Data
                    </button>

                    <Link
                      href={`/competitions/${comp.slug}#link-hub`}
                      className="inline-flex items-center gap-1 text-muted hover:text-foreground font-medium"
                    >
                      <Link2 size={13} /> Link Hub
                    </Link>

                    <Link
                      href={`/competitions/${comp.slug}`}
                      className="inline-flex items-center gap-1 text-muted hover:text-foreground font-medium"
                    >
                      Detail <ArrowRight size={13} />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Edit modal */}
      {selectedCompForEdit && (
        <JoinCompetitionModal
          competition={{
            ...selectedCompForEdit.competition,
            stages: selectedCompForEdit.stages,
          }}
          isOpen={true}
          onClose={() => setSelectedCompForEdit(null)}
          isAlreadyJoined={true}
          currentRegisteredStageId={
            selectedCompForEdit.user_competition.registered_stage_id
          }
          currentFeePaid={selectedCompForEdit.user_competition.fee_paid_idr}
          currentNotes={selectedCompForEdit.user_competition.notes}
          currentProgressStatus={statusOf(selectedCompForEdit)}
          currentStageId={stageOf(selectedCompForEdit)}
          onSuccess={() => {
            setSelectedCompForEdit(null);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
