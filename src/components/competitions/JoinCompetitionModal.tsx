'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  X,
  BookmarkPlus,
  Check,
  AlertTriangle,
  Loader2,
  DollarSign,
  LogIn,
  Trash2,
  AlertCircle,
} from 'lucide-react';
import {
  FOLLOW_STATUSES,
  FOLLOW_STATUS_LABELS,
  type CompetitionWithStages,
  type FollowStatus,
  type TimeConflict,
} from '@/types';
import type { User } from '@supabase/supabase-js';
import { formatIDR, formatDate } from '@/lib/utils/dates';
import { createClient } from '@/lib/supabase/client';
import { apiFetch } from '@/lib/utils/api-fetch';

export interface JoinedSyncData {
  isJoined: boolean;
  registeredStageId: string | null;
  currentStageId?: string | null;
  feePaidIdr: number | null;
  notes: string | null;
  progressStatus: FollowStatus;
}

interface JoinCompetitionModalProps {
  competition: CompetitionWithStages;
  isOpen: boolean;
  onClose: () => void;
  isAlreadyJoined?: boolean;
  currentRegisteredStageId?: string | null;
  currentStageId?: string | null;
  currentFeePaid?: number | null;
  currentNotes?: string | null;
  currentProgressStatus?: FollowStatus;
  onSuccess?: (syncData?: JoinedSyncData) => void;
}

export function JoinCompetitionModal(props: JoinCompetitionModalProps) {
  if (!props.isOpen) return null;
  return <JoinCompetitionDialog {...props} />;
}

function JoinCompetitionDialog({
  competition,
  onClose,
  isAlreadyJoined = false,
  currentRegisteredStageId = null,
  currentStageId = null,
  currentFeePaid = null,
  currentNotes = '',
  currentProgressStatus,
  onSuccess,
}: JoinCompetitionModalProps) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [user, setUser] = useState<User | null>(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState(() => Boolean(createClient()));
  const [selectedStageId, setSelectedStageId] = useState<string>(
    currentRegisteredStageId || ''
  );
  const [activeStageId, setActiveStageId] = useState<string>(
    currentStageId || ''
  );
  const [progressStatus, setProgressStatus] = useState<FollowStatus>(
    currentProgressStatus ?? (currentRegisteredStageId ? 'registered' : 'interested')
  );
  const [statusTouched, setStatusTouched] = useState(false);
  const [feePaid, setFeePaid] = useState<string>(
    currentFeePaid !== null && currentFeePaid !== undefined ? String(currentFeePaid) : ''
  );
  const [notes, setNotes] = useState<string>(currentNotes || '');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUnjoining, setIsUnjoining] = useState(false);
  const [conflicts, setConflicts] = useState<TimeConflict[]>([]);
  const [conflictError, setConflictError] = useState<string | null>(null);

  // Native dialog showModal on mount
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
  }, []);

  // Check auth state asynchronously
  useEffect(() => {
    const supabase = createClient();
    if (!supabase) return;
    supabase.auth.getUser().then(({ data: { user } }) => {
      setUser(user);
      setIsCheckingAuth(false);
    });
  }, []);

  // Check conflicts asynchronously with cancelable request
  useEffect(() => {
    if (!user) return;
    const abortCtrl = new AbortController();

    apiFetch(`/api/my/conflicts?newCompetitionId=${encodeURIComponent(competition.id)}`, {
      signal: abortCtrl.signal,
    })
      .then((res) => res.json())
      .then((data) => {
        if (data.success && data.conflicts) {
          const relevant = data.conflicts
            .filter(
              (c: TimeConflict) =>
                c.competition_a.id === competition.id ||
                c.competition_b.id === competition.id
            )
            .sort((a: TimeConflict, b: TimeConflict) => {
              const startA = new Date(a.overlap_start).getTime();
              const startB = new Date(b.overlap_start).getTime();
              if (startA !== startB) return startA - startB;
              return new Date(a.overlap_end).getTime() - new Date(b.overlap_end).getTime();
            });
          setConflicts(relevant);
        } else {
          setConflictError(data.error || 'Pemeriksaan bentrok tidak dapat diselesaikan');
        }
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.name === 'AbortError') return;
        setConflictError('Layanan pemeriksaan bentrok jadwal tidak tersedia');
      });

    return () => abortCtrl.abort();
  }, [user, competition.id]);

  const registrationStages = competition.stages.filter(
    (s) => s.type === 'registration'
  );

  const handleStageSelect = (stageId: string) => {
    setSelectedStageId(stageId);
    if (!statusTouched && !isAlreadyJoined && progressStatus === 'interested') {
      setProgressStatus('registered');
    }
    const stage = competition.stages.find((s) => s.id === stageId);
    if (stage) {
      if (stage.is_free) {
        setFeePaid('0');
      } else if (stage.price_idr) {
        setFeePaid(String(stage.price_idr));
      }
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || isUnjoining) return;

    try {
      setIsSubmitting(true);
      const feeNumber = feePaid !== '' ? parseInt(feePaid, 10) : null;
      const res = await apiFetch('/api/my/competitions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          competitionId: competition.id,
          registeredStageId: selectedStageId || null,
          currentStageId: activeStageId || null,
          feePaidIdr: isNaN(Number(feeNumber)) ? null : feeNumber,
          notes: notes.trim() || null,
          progressStatus,
        }),
      });

      const data = await res.json();
      if (!data.success) {
        throw new Error(data.error || 'Gagal mengikuti kompetisi');
      }

      onSuccess?.({
        isJoined: true,
        registeredStageId: selectedStageId || null,
        currentStageId: activeStageId || null,
        feePaidIdr: isNaN(Number(feeNumber)) ? null : feeNumber,
        notes: notes.trim() || null,
        progressStatus,
      });
      onClose();
      router.refresh();
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Terjadi kesalahan saat mengikuti kompetisi';
      alert(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUnjoin = async () => {
    if (isSubmitting || isUnjoining) return;

    if (!confirm(`Yakin ingin berhenti mengikuti kompetisi "${competition.name}"?`)) {
      return;
    }

    try {
      setIsUnjoining(true);
      const res = await apiFetch('/api/my/competitions', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ competitionId: competition.id }),
      });

      const data = await res.json();
      if (!data.success) {
        throw new Error(data.error || 'Gagal berhenti mengikuti kompetisi');
      }

      onSuccess?.({
        isJoined: false,
        registeredStageId: null,
        feePaidIdr: null,
        notes: null,
        progressStatus: 'interested',
      });
      onClose();
      router.refresh();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Terjadi kesalahan';
      alert(message);
    } finally {
      setIsUnjoining(false);
    }
  };

  const handleLogin = async () => {
    const supabase = createClient();
    if (!supabase) return;
    const currentPath =
      window.location.pathname + window.location.search + window.location.hash;
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(currentPath)}`,
      },
    });
    if (error) {
      alert(`Gagal masuk dengan Google: ${error.message}`);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="join-modal-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 m-auto bg-transparent p-4 backdrop:bg-background/80 backdrop:backdrop-blur-sm max-w-lg w-full outline-none"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="celestial-card-ornate animate-scale-in relative w-full max-h-[90vh] overflow-y-auto rounded-2xl !bg-popover p-6 shadow-2xl space-y-5"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-parchment dark:bg-primary/15 border border-gold-soft/50 px-2.5 py-0.5 text-[11px] font-semibold text-primary mb-1.5">
              <BookmarkPlus size={12} className="text-gold" />
              {isAlreadyJoined ? 'Kelola Pendaftaran' : 'Ikuti Kompetisi'}
            </span>
            <h3 id="join-modal-title" className="font-display text-2xl font-semibold text-foreground leading-snug">
              {competition.name}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal"
            className="genshin-close-btn shrink-0"
          >
            <X size={16} />
          </button>
        </div>

        {/* Auth Check Prompt */}
        {!isCheckingAuth && !user ? (
          <div className="rounded-xl border border-border bg-surface-hover/50 p-6 text-center space-y-3">
            <LogIn size={32} className="mx-auto text-accent" />
            <h4 className="text-sm font-bold text-foreground">
              Masuk untuk Mengikuti Kompetisi
            </h4>
            <p className="text-xs text-muted max-w-xs mx-auto">
              Simpan kompetisi ini ke kalender dan timeline Gantt pribadimu untuk mendeteksi bentrok jadwal.
            </p>
            <button
              type="button"
              onClick={handleLogin}
              className="mt-2 inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-2.5 text-xs font-semibold text-accent-foreground hover:bg-accent-hover transition-colors shadow-sm"
            >
              <LogIn size={15} />
              Masuk dengan Google
            </button>
          </div>
        ) : (
          <form onSubmit={handleJoin} className="space-y-4">
            {/* Conflict Warning or Status */}
            {conflictError && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300 flex items-start gap-2">
                <AlertCircle size={15} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <p>{conflictError}</p>
              </div>
            )}

            {conflicts.length > 0 && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-700 dark:text-amber-300 space-y-1.5">
                <div className="flex items-center gap-1.5 font-bold">
                  <AlertTriangle size={15} className="text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>Potensi Bentrok Jadwal Terdeteksi!</span>
                </div>
                <p className="text-[11px] opacity-90">
                  Tahapan wajib hadir pada kompetisi ini bersinggungan dengan kompetisi lain yang sudah Anda ikuti:
                </p>
                <div className="space-y-1.5 pt-1">
                  {conflicts.map((c) => {
                    // The API orders pairs arbitrarily; show this competition's stage first.
                    const isA = c.competition_a.id === competition.id;
                    const ownStage = isA ? c.stage_a : c.stage_b;
                    const otherStage = isA ? c.stage_b : c.stage_a;
                    const otherCompetition = isA ? c.competition_b : c.competition_a;
                    return (
                      <div
                        key={`${ownStage.id}-${otherStage.id}`}
                        className="rounded-lg bg-amber-500/10 border border-amber-500/20 p-2.5 text-[11px] space-y-1"
                      >
                        <div className="flex items-center justify-between text-muted gap-2">
                          <span className="font-semibold text-foreground truncate">{ownStage.name}</span>
                          <span className="text-[10px] shrink-0 font-medium">
                            {formatDate(c.overlap_start)} - {formatDate(c.overlap_end)}
                          </span>
                        </div>
                        <div className="text-muted truncate">
                          Bersinggungan dengan <strong className="text-foreground">{otherStage.name}</strong> ({otherCompetition.name})
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Registration batch selector */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground flex items-center justify-between">
                <span>Pilih Gelombang / Batch Pendaftaran</span>
                <span className="text-[11px] text-muted font-normal">Opsional</span>
              </label>

              {registrationStages.length > 0 ? (
                <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                  {registrationStages.map((stage) => {
                    const isSelected = selectedStageId === stage.id;
                    return (
                      <div
                        key={stage.id}
                        onClick={() => handleStageSelect(stage.id)}
                        className={`cursor-pointer rounded-xl border p-2.5 text-xs transition-colors flex items-center justify-between ${
                          isSelected
                            ? 'border-accent bg-accent/10 text-foreground font-semibold shadow-xs'
                            : 'border-border bg-surface-hover/30 text-muted hover:border-border/80'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="stage"
                            checked={isSelected}
                            onChange={() => handleStageSelect(stage.id)}
                            className="text-accent"
                          />
                          <div>
                            <p className="font-medium text-foreground">{stage.name}</p>
                            <p className="text-[10px] text-muted">
                              {formatDate(stage.start_date)} - {formatDate(stage.end_date)}
                            </p>
                          </div>
                        </div>
                        <div className="text-right">
                          <span
                            className={`font-semibold ${
                              stage.is_free ? 'text-emerald-500' : 'text-foreground'
                            }`}
                          >
                            {stage.is_free
                              ? 'Gratis'
                              : stage.price_idr
                              ? formatIDR(stage.price_idr)
                              : 'Berbayar'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-muted italic">
                  Tidak ada data gelombang registrasi terpisah.
                </p>
              )}
            </div>

            {/* Follow Status */}
            <div className="space-y-1">
              <label htmlFor="join-progress-status" className="text-xs font-semibold text-foreground">
                Status Keikutsertaan
              </label>
              <select
                id="join-progress-status"
                value={progressStatus}
                onChange={(e) => {
                  setProgressStatus(e.target.value as FollowStatus);
                  setStatusTouched(true);
                }}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs font-medium text-foreground focus:border-accent focus:outline-none"
              >
                {FOLLOW_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {FOLLOW_STATUS_LABELS[st]}
                  </option>
                ))}
              </select>
            </div>

            {/* Current Stage / Round (for multi-stage competitions) */}
            {competition.stages.length > 1 && (
              <div className="space-y-1">
                <label htmlFor="join-current-stage" className="text-xs font-semibold text-foreground flex items-center justify-between">
                  <span>Babak Aktif Saat Ini</span>
                  <span className="text-[11px] text-muted font-normal">Opsional</span>
                </label>
                <select
                  id="join-current-stage"
                  value={activeStageId}
                  onChange={(e) => setActiveStageId(e.target.value)}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs font-medium text-foreground focus:border-accent focus:outline-none"
                >
                  <option value="">Pilih babak saat ini</option>
                  {[...competition.stages]
                    .sort((a, b) => a.sort_order - b.sort_order)
                    .map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name}
                      </option>
                    ))}
                </select>
                {progressStatus === 'advanced' && (
                  <p className="text-[11px] text-muted">
                    Pilih babak tujuan yang berhasil dimasuki (mis. Top 60, Semifinal, Final).
                  </p>
                )}
              </div>
            )}

            {/* Fee actually paid */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <DollarSign size={14} className="text-accent" />
                Biaya yang Anda Bayarkan (IDR)
              </label>
              <input
                type="number"
                min="0"
                step="any"
                placeholder="Contoh: 150000 (kosongkan jika gratis)"
                value={feePaid}
                onChange={(e) => setFeePaid(e.target.value)}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted focus:border-accent focus:outline-none"
              />
            </div>

            {/* Personal Notes */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">
                Catatan Pribadi
              </label>
              <textarea
                rows={2}
                maxLength={5000}
                placeholder="Contoh: Nama tim, kontak anggota, strategi pengerjaan..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted focus:border-accent focus:outline-none resize-none"
              />
            </div>
            <div className="flex items-center justify-between gap-3 pt-3 border-t border-border">
              {isAlreadyJoined ? (
                <button
                  type="button"
                  onClick={handleUnjoin}
                  disabled={isUnjoining || isSubmitting}
                  className="flex items-center gap-1.5 rounded-xl border border-rose-500/20 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-500 hover:bg-rose-500/20 transition-colors disabled:opacity-50"
                >
                  {isUnjoining ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Trash2 size={14} />
                  )}
                  <span>Batal Ikuti</span>
                </button>
              ) : (
                <div />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-border px-3.5 py-2 text-xs font-medium text-muted hover:bg-surface-hover hover:text-foreground transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || isUnjoining}
                  className="flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-foreground hover:bg-accent-hover transition-colors shadow-sm disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Check size={14} />
                  )}
                  <span>{isAlreadyJoined ? 'Simpan Perubahan' : 'Ikuti Sekarang'}</span>
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </dialog>
  );
}
