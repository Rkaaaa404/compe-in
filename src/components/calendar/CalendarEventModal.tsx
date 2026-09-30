'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import {
  X,
  Calendar,
  Clock,
  MapPin,
  ExternalLink,
  BookOpen,
  DollarSign,
  AlertCircle,
  Building,
  ArrowRight,
  Sparkles,
} from 'lucide-react';
import { formatDateTime, daysUntil, formatIDR } from '@/lib/utils/dates';
import {
  CATEGORY_LABELS,
  STAGE_TYPE_LABELS,
  STAGE_TYPE_COLORS,
  LEVEL_LABELS,
  type CalendarEvent,
} from '@/types';

interface CalendarEventModalProps {
  event: CalendarEvent | null;
  onClose: () => void;
}

export function CalendarEventModal({ event, onClose }: CalendarEventModalProps) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  if (!event) return null;

  const stageColors = STAGE_TYPE_COLORS[event.stageType] || STAGE_TYPE_COLORS.registration;
  const remaining = daysUntil(event.endDate);

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-lg rounded-2xl border border-border bg-surface shadow-2xl overflow-hidden transition-all animate-in zoom-in-95 duration-150"
      >
        {/* Color stripe banner indicating stage type */}
        <div className={`h-2.5 w-full ${stageColors.dot}`} />

        <div className="p-6">
          {/* Top header: Badges & Close button */}
          <div className="flex items-start justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${stageColors.bg} ${stageColors.text} border ${stageColors.border}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${stageColors.dot}`} />
                {STAGE_TYPE_LABELS[event.stageType]}
              </span>

              <span className="rounded-full bg-surface-hover px-2.5 py-0.5 text-xs font-medium text-muted border border-border">
                {CATEGORY_LABELS[event.competitionCategory]}
              </span>

              {event.competitionLevel && (
                <span className="rounded-full bg-surface-hover px-2.5 py-0.5 text-xs font-medium text-muted border border-border">
                  {LEVEL_LABELS[event.competitionLevel]}
                </span>
              )}

              {event.isJoined && (
                <span className="rounded-full bg-accent/15 px-2.5 py-0.5 text-xs font-semibold text-accent border border-accent/30 flex items-center gap-1">
                  <Sparkles size={12} />
                  Diikuti
                </span>
              )}
            </div>

            <button
              onClick={onClose}
              className="rounded-lg p-1.5 text-muted hover:bg-surface-hover hover:text-foreground transition-colors"
              aria-label="Tutup modal"
            >
              <X size={18} />
            </button>
          </div>

          {/* Stage & Competition Title */}
          <div className="mt-3">
            <h3 className="text-xl font-bold text-foreground tracking-tight">
              {event.stageName}
            </h3>
            <Link
              href={`/competitions/${event.competitionSlug}`}
              className="mt-1 inline-flex items-center gap-1 text-sm font-semibold text-accent hover:underline"
            >
              {event.competitionName}
              <ArrowRight size={14} />
            </Link>
          </div>

          {/* Organizer */}
          {event.organizer && (
            <div className="mt-2 flex items-center gap-1.5 text-xs text-muted">
              <Building size={14} className="shrink-0" />
              <span>{event.organizer}</span>
            </div>
          )}

          {/* Details list */}
          <div className="mt-5 space-y-3 rounded-xl border border-border bg-surface-hover/40 p-4 text-sm">
            {/* Timeline date range */}
            <div className="flex items-start gap-3">
              <Calendar size={18} className="text-accent mt-0.5 shrink-0" />
              <div>
                <p className="font-medium text-foreground">Jadwal Tahapan</p>
                <p className="text-xs text-muted mt-0.5">
                  Mulai: {formatDateTime(event.startDate)} WIB
                </p>
                <p className="text-xs text-muted">
                  Selesai: {formatDateTime(event.endDate)} WIB
                </p>
              </div>
            </div>

            {/* Countdown / Remaining */}
            <div className="flex items-center gap-3">
              <Clock size={18} className="text-accent shrink-0" />
              <div className="flex items-center gap-2">
                <span className="font-medium text-foreground">Status Waktu:</span>
                {remaining > 0 ? (
                  <span
                    className={`rounded-md px-2 py-0.5 text-xs font-semibold ${
                      remaining <= 3
                        ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                        : remaining <= 7
                        ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                        : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {remaining} hari lagi
                  </span>
                ) : remaining === 0 ? (
                  <span className="rounded-md bg-rose-500/15 px-2 py-0.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
                    Hari terakhir!
                  </span>
                ) : (
                  <span className="rounded-md bg-surface px-2 py-0.5 text-xs font-medium text-muted">
                    Tahapan selesai
                  </span>
                )}
              </div>
            </div>

            {/* Fee information */}
            <div className="flex items-center gap-3">
              <DollarSign size={18} className="text-accent shrink-0" />
              <div>
                <span className="font-medium text-foreground">Biaya: </span>
                {event.isFree ? (
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                    Gratis
                  </span>
                ) : event.priceIdr ? (
                  <span className="font-semibold text-foreground">
                    {formatIDR(event.priceIdr)}
                    {event.priceNote ? ` (${event.priceNote})` : ''}
                  </span>
                ) : (
                  <span className="text-muted">Berbayar</span>
                )}
              </div>
            </div>

            {/* Attendance requirement warning / note */}
            {event.isAttendanceRequired ? (
              <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-700 dark:text-amber-300">
                <AlertCircle size={16} className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <div>
                  <p className="font-semibold">Wajib Hadir / Synchronous Event</p>
                  <p className="text-[11px] opacity-90 mt-0.5">
                    Tahapan ini memerlukan kehadiran Anda (live final, presentasi, atau seminar), sehingga masuk dalam radar pengecekan bentrok jadwal.
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-xs text-muted">
                <span className="h-1.5 w-1.5 rounded-full bg-muted/60" />
                <span>Asinkron (Pengumpulan online / non-blocking)</span>
              </div>
            )}
          </div>

          {/* Action buttons */}
          <div className="mt-6 flex flex-col sm:flex-row items-center gap-3">
            <Link
              href={`/competitions/${event.competitionSlug}`}
              className="w-full sm:flex-1 flex items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-accent-foreground hover:bg-accent-hover transition-colors shadow-sm"
            >
              Lihat Detail Kompetisi
              <ArrowRight size={16} />
            </Link>

            <button
              onClick={onClose}
              className="w-full sm:w-auto rounded-xl border border-border px-4 py-2.5 text-sm font-medium text-muted hover:bg-surface-hover hover:text-foreground transition-colors"
            >
              Tutup
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
