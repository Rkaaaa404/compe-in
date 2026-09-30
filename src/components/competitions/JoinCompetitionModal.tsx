'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
  X,
  BookmarkPlus,
  Check,
  AlertTriangle,
  Loader2,
  DollarSign,
  Calendar,
  LogIn,
  Trash2,
} from 'lucide-react';
import type { CompetitionWithStages, Stage, TimeConflict } from '@/types';
import { formatIDR, formatDate } from '@/lib/utils/dates';
import { createClient } from '@/lib/supabase/client';

interface JoinCompetitionModalProps {
  competition: CompetitionWithStages;
  isOpen: boolean;
  onClose: () => void;
  isAlreadyJoined?: boolean;
  currentRegisteredStageId?: string | null;
  currentFeePaid?: number | null;
  currentNotes?: string | null;
  onSuccess?: () => void;
}

export function JoinCompetitionModal({
  competition,
  isOpen,
  onClose,
  isAlreadyJoined = false,
  currentRegisteredStageId = null,
  currentFeePaid = null,
  currentNotes = '',
  onSuccess,
}: JoinCompetitionModalProps) {
  const router = useRouter();
  const [user, setUser] = useState<any>(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [selectedStageId, setSelectedStageId] = useState<string>(
    currentRegisteredStageId || ''
  );
  const [feePaid, setFeePaid] = useState<string>(
    currentFeePaid !== null ? String(currentFeePaid) : ''
  );
  const [notes, setNotes] = useState<string>(currentNotes || '');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUnjoining, setIsUnjoining] = useState(false);
  const [conflicts, setConflicts] = useState<TimeConflict[]>([]);
  const [isCheckingConflicts, setIsCheckingConflicts] = useState(false);

  // Check auth state
  useEffect(() => {
    if (!isOpen) return;
    const supabase = createClient();
    if (!supabase) {
      setIsCheckingAuth(false);
      return;
    }
    supabase.auth.getUser().then(({ data: { user } }) => {
      setUser(user);
      setIsCheckingAuth(false);
    });
  }, [isOpen]);

  // Check conflicts when modal opens
  useEffect(() => {
    if (!isOpen || !user) return;
    setIsCheckingConflicts(true);
    fetch(`/api/my/conflicts?newCompetitionId=${competition.id}`)
      .then((res) => res.json())
      .then((data) => {
        if (data.success && data.conflicts) {
          // Filter to conflicts involving this competition
          const relevant = data.conflicts.filter(
            (c: TimeConflict) =>
              c.competition_a.id === competition.id ||
              c.competition_b.id === competition.id
          );
          setConflicts(relevant);
        }
      })
      .catch((err) => console.warn('Could not check conflicts:', err))
      .finally(() => setIsCheckingConflicts(false));
  }, [isOpen, user, competition.id]);

  if (!isOpen) return null;

  const registrationStages = competition.stages.filter(
    (s) => s.type === 'registration'
  );

  const handleStageSelect = (stageId: string) => {
    setSelectedStageId(stageId);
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
    try {
      setIsSubmitting(true);
      const res = await fetch('/api/my/competitions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          competitionId: competition.id,
          registeredStageId: selectedStageId || null,
          feePaidIdr: feePaid !== '' ? Number(feePaid) : null,
          notes: notes.trim() || null,
        }),
      });

      const data = await res.json();
      if (!data.success) {
        throw new Error(data.error || 'Gagal mengikuti kompetisi');
      }

      onSuccess?.();
      onClose();
      router.refresh();
    } catch (err: any) {
      alert(err.message || 'Terjadi kesalahan saat mengikuti kompetisi');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUnjoin = async () => {
    if (!confirm(`Yakin ingin berhenti mengikuti kompetisi "${competition.name}"?`)) {
      return;
    }

    try {
      setIsUnjoining(true);
      const res = await fetch('/api/my/competitions', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ competitionId: competition.id }),
      });

      const data = await res.json();
      if (!data.success) {
        throw new Error(data.error || 'Gagal berhenti mengikuti kompetisi');
      }

      onSuccess?.();
      onClose();
      router.refresh();
    } catch (err: any) {
      alert(err.message || 'Terjadi kesalahan');
    } finally {
      setIsUnjoining(false);
    }
  };

  const handleLogin = async () => {
    const supabase = createClient();
    if (!supabase) return;
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-lg rounded-2xl border border-border bg-surface p-6 shadow-2xl transition-all animate-in zoom-in-95 duration-150 space-y-5"
      >
        {/* Header */}
        <div className="flex items-start justify-between">
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-accent/10 px-2.5 py-0.5 text-xs font-semibold text-accent mb-1.5">
              <BookmarkPlus size={13} />
              {isAlreadyJoined ? 'Kelola Pendaftaran' : 'Ikuti Kompetisi'}
            </span>
            <h3 className="text-xl font-bold text-foreground">
              {competition.name}
            </h3>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted hover:bg-surface-hover hover:text-foreground transition-colors"
          >
            <X size={18} />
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
              onClick={handleLogin}
              className="mt-2 inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-2.5 text-xs font-semibold text-accent-foreground hover:bg-accent-hover transition-colors shadow-sm"
            >
              <LogIn size={15} />
              Masuk dengan Google
            </button>
          </div>
        ) : (
          <form onSubmit={handleJoin} className="space-y-4">
            {/* Conflict Alert Banner if detected */}
            {conflicts.length > 0 && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-700 dark:text-amber-300 space-y-1.5">
                <div className="flex items-center gap-1.5 font-bold">
                  <AlertTriangle size={15} className="text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>Potensi Bentrok Jadwal Terdeteksi!</span>
                </div>
                <p className="text-[11px] opacity-90">
                  Tahapan wajib hadir pada kompetisi ini bersinggungan dengan kompetisi lain yang sudah Anda ikuti:
                </p>
                <div className="space-y-1 pt-1">
                  {conflicts.map((c, i) => (
                    <div
                      key={i}
                      className="rounded-md bg-amber-500/10 border border-amber-500/20 p-2 text-[11px]"
                    >
                      <span className="font-semibold">{c.stage_a.name}</span> bersinggungan dengan{' '}
                      <span className="font-semibold">{c.stage_b.name}</span> ({c.competition_b.name})
                    </div>
                  ))}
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

            {/* Fee actually paid */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <DollarSign size={14} className="text-accent" />
                Biaya yang Anda Bayarkan (IDR)
              </label>
              <input
                type="number"
                placeholder="Contoh: 150000 (kosongkan jika gratis)"
                value={feePaid}
                onChange={(e) => setFeePaid(e.target.value)}
                className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs text-foreground placeholder:text-muted focus:border-accent focus:outline-none"
              />
            </div>

            {/* Personal Notes */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">
                Catatan Pribadi
              </label>
              <textarea
                rows={2}
                placeholder="Contoh: Nama tim, kontak anggota, strategi pengerjaan..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs text-foreground placeholder:text-muted focus:border-accent focus:outline-none resize-none"
              />
            </div>

            {/* Actions */}
            <div className="flex items-center justify-between gap-3 pt-3 border-t border-border">
              {isAlreadyJoined ? (
                <button
                  type="button"
                  onClick={handleUnjoin}
                  disabled={isUnjoining || isSubmitting}
                  className="flex items-center gap-1.5 rounded-xl border border-rose-500/20 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-500 hover:bg-rose-500/20 transition-colors"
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
                  disabled={isSubmitting}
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
    </div>
  );
}
