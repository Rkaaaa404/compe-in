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
} from 'lucide-react';
import type { JoinedCompetition, TimeConflict } from '@/types';
import { GanttTimeline } from '@/components/timeline/GanttTimeline';
import { formatIDR, formatDate, daysUntil } from '@/lib/utils/dates';
import { CATEGORY_LABELS } from '@/types';
import { JoinCompetitionModal } from '@/components/competitions/JoinCompetitionModal';

interface MyCompetitionsClientProps {
  initialCompetitions: JoinedCompetition[];
  initialConflicts: TimeConflict[];
}

export function MyCompetitionsClient({
  initialCompetitions,
  initialConflicts,
}: MyCompetitionsClientProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<'timeline' | 'list'>('timeline');
  const [selectedCompForEdit, setSelectedCompForEdit] =
    useState<JoinedCompetition | null>(null);

  // Compute summary stats
  const totalCompetitions = initialCompetitions.length;
  const totalFees = initialCompetitions.reduce(
    (sum, item) => sum + (item.user_competition.fee_paid_idr || 0),
    0
  );
  const totalConflicts = initialConflicts.length;

  // Find nearest upcoming deadline across all stage types by actual end_date > now
  const nearestDeadline = useMemo(() => {
    let best: {
      compName: string;
      stageName: string;
      daysRemaining: number;
    } | null = null;
    let nearestDeadlineMs = Infinity;
    const nowMs = new Date().getTime();

    for (const item of initialCompetitions) {
      for (const s of item.stages) {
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
  }, [initialCompetitions]);

  return (
    <div className="space-y-8">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground flex items-center gap-2.5">
            <Trophy className="text-accent h-7 w-7" />
            Timeline & Kompetisi Saya
          </h1>
          <p className="text-sm text-muted mt-1">
            Pantau linimasa persiapan, jadwal registrasi, dan bentrok tahapan kompetisi yang Anda ikuti.
          </p>
        </div>

        {/* Tab switcher */}
        <div className="flex items-center rounded-xl border border-border bg-surface p-1 text-xs font-semibold">
          <button
            onClick={() => setActiveTab('timeline')}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-3 sm:px-3.5 py-2 sm:py-1.5 min-h-[38px] sm:min-h-0 transition-colors ${
              activeTab === 'timeline'
                ? 'bg-accent text-accent-foreground shadow-xs'
                : 'text-muted hover:text-foreground'
            }`}
          >
            <Calendar size={14} />
            Gantt Timeline
          </button>
          <button
            onClick={() => setActiveTab('list')}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-3 sm:px-3.5 py-2 sm:py-1.5 min-h-[38px] sm:min-h-0 transition-colors ${
              activeTab === 'list'
                ? 'bg-accent text-accent-foreground shadow-xs'
                : 'text-muted hover:text-foreground'
            }`}
          >
            <List size={14} />
            Daftar ({totalCompetitions})
          </button>
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* Total Diikuti */}
        <div className="rounded-2xl border border-border bg-surface p-3.5 sm:p-4.5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-muted">Kompetisi Diikuti</span>
            <span className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-xl bg-accent/10 text-accent">
              <Trophy size={15} />
            </span>
          </div>
          <p className="text-xl sm:text-2xl font-bold text-foreground mt-1.5 sm:mt-2">{totalCompetitions}</p>
          <p className="text-[10px] sm:text-[11px] text-muted mt-0.5 truncate">Program aktif tersimpan</p>
        </div>

        {/* Total Biaya Pendaftaran */}
        <div className="rounded-2xl border border-border bg-surface p-3.5 sm:p-4.5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-muted">Total Biaya Masuk</span>
            <span className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-500">
              <DollarSign size={15} />
            </span>
          </div>
          <p className="text-xl sm:text-2xl font-bold text-foreground mt-1.5 sm:mt-2 truncate">
            {totalFees > 0 ? formatIDR(totalFees) : 'Rp 0'}
          </p>
          <p className="text-[10px] sm:text-[11px] text-muted mt-0.5 truncate">Akumulasi registrasi</p>
        </div>

        {/* Bentrok Jadwal Terdeteksi */}
        <div className="rounded-2xl border border-border bg-surface p-3.5 sm:p-4.5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-muted">Bentrok Jadwal</span>
            <span
              className={`flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-xl ${
                totalConflicts > 0
                  ? 'bg-amber-500/20 text-amber-500 animate-pulse'
                  : 'bg-surface-hover text-muted'
              }`}
            >
              <AlertTriangle size={15} />
            </span>
          </div>
          <p
            className={`text-xl sm:text-2xl font-bold mt-1.5 sm:mt-2 ${
              totalConflicts > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-foreground'
            }`}
          >
            {totalConflicts}
          </p>
          <p className="text-[10px] sm:text-[11px] text-muted mt-0.5 truncate">
            {totalConflicts > 0 ? 'Perlu penyesuaian' : 'Jadwal aman terkendali'}
          </p>
        </div>

        {/* Deadline Terdekat */}
        <div className="rounded-2xl border border-border bg-surface p-3.5 sm:p-4.5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-muted">Batas Terdekat</span>
            <span className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-xl bg-blue-500/10 text-blue-500">
              <Clock size={15} />
            </span>
          </div>
          <p className="text-xl sm:text-2xl font-bold text-foreground mt-1.5 sm:mt-2 truncate">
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
            {initialConflicts.map((c, i) => (
              <div
                key={i}
                className="rounded-xl border border-amber-500/30 bg-surface/70 p-3 text-xs space-y-1 shadow-xs"
              >
                <div className="flex items-center justify-between font-semibold text-foreground">
                  <span className="text-amber-600 dark:text-amber-400 font-bold">Bentrok #{i + 1}</span>
                  <span className="text-[10px] text-muted">
                    {formatDate(c.overlap_start)} - {formatDate(c.overlap_end)}
                  </span>
                </div>
                <div className="text-[11px] text-muted">
                  <p>
                    • <strong className="text-foreground">{c.stage_a.name}</strong> ({c.competition_a.name})
                  </p>
                  <p>
                    • <strong className="text-foreground">{c.stage_b.name}</strong> ({c.competition_b.name})
                  </p>
                </div>
              </div>
            ))}
          </div>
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
          competitions={initialCompetitions}
          conflicts={initialConflicts}
        />
      ) : (
        /* List / Card View */
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {initialCompetitions.map((item) => {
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
                      href={`/competitions/${comp.slug}`}
                      className="inline-flex items-center gap-1 text-muted hover:text-foreground font-medium"
                    >
                      Lihat Halaman <ArrowRight size={13} />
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
          onSuccess={() => {
            setSelectedCompForEdit(null);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
