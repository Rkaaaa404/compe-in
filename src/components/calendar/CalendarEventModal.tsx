'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import {
  X,
  Calendar,
  Clock,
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
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (!event) return;
    const returnFocus = document.activeElement;
    if (!dialog.open) dialog.showModal();
    return () => {
      dialog.close();
      if (returnFocus instanceof HTMLElement && returnFocus.isConnected) {
        returnFocus.focus();
      }
    };
  }, [event]);

  if (!event) return null;

  const stageColors = STAGE_TYPE_COLORS[event.stageType] || STAGE_TYPE_COLORS.registration;
  const remaining = daysUntil(event.endDate);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="calendar-modal-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 m-0 sm:m-auto p-0 sm:p-4 bg-transparent backdrop:bg-background/80 backdrop:backdrop-blur-sm max-w-lg w-full h-full sm:h-auto flex flex-col justify-end sm:justify-center outline-none"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-h-[88vh] overflow-y-auto touch-momentum rounded-t-3xl sm:rounded-2xl border-t border-x sm:border border-border bg-surface shadow-2xl transition-all space-y-0 overflow-hidden pb-safe sm:pb-0 animate-in slide-in-from-bottom sm:zoom-in-95 duration-200"
      >
        {/* Mobile Pull Handle */}
        <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-border sm:hidden shrink-0" />

        {/* Color stripe banner indicating stage type */}
        <div className={`h-2.5 w-full mt-2 sm:mt-0 ${stageColors.dot}`} />

        <div className="p-5 sm:p-6">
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
              type="button"
              onClick={onClose}
              className="flex h-11 w-11 items-center justify-center rounded-lg text-muted hover:bg-surface-hover hover:text-foreground transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-accent"
              aria-label="Tutup modal"
            >
              <X size={20} />
            </button>
          </div>

          {/* Stage & Competition Title */}
          <div className="mt-3">
            <h3 id="calendar-modal-title" className="text-xl font-bold text-foreground tracking-tight">
              {event.stageName}
            </h3>
            <Link
              href={`/competitions/${event.competitionSlug}`}
              className="mt-1 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-accent hover:underline focus-visible:outline-2 focus-visible:outline-accent"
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
              <Calendar size={16} className="text-muted shrink-0 mt-0.5" />
              <div>
                <p className="text-xs text-muted">Rentang Waktu (WIB)</p>
                <p className="font-medium text-foreground">
                  {formatDateTime(event.startDate)} s.d.
                </p>
                <p className="font-medium text-foreground">
                  {formatDateTime(event.endDate)}
                </p>
              </div>
            </div>

            {/* Attendance requirement */}
            <div className="flex items-start gap-3">
              <Clock size={16} className="text-muted shrink-0 mt-0.5" />
              <div>
                <p className="text-xs text-muted">Kehadiran</p>
                <p className="font-medium text-foreground">
                  {event.isAttendanceRequired ? (
                    <span className="text-rose-500 font-semibold">
                      Wajib Hadir (Waktu Nyata / Live)
                    </span>
                  ) : (
                    <span>Tidak wajib hadir realtime (daring / asinkron)</span>
                  )}
                </p>
              </div>
            </div>

            {/* Fee Info */}
            <div className="flex items-start gap-3">
              <DollarSign size={16} className="text-muted shrink-0 mt-0.5" />
              <div>
                <p className="text-xs text-muted">Biaya Tahap Ini</p>
                <p className="font-medium text-foreground">
                  {event.isFree ? (
                    <span className="text-emerald-500 font-semibold">Gratis (Free)</span>
                  ) : event.priceIdr ? (
                    <span>{formatIDR(event.priceIdr)}</span>
                  ) : (
                    <span>Berbayar</span>
                  )}
                  {event.priceNote && (
                    <span className="text-xs text-muted ml-1.5">({event.priceNote})</span>
                  )}
                </p>
              </div>
            </div>

            {/* Deadline urgency note */}
            {remaining >= 0 && remaining <= 7 && (
              <div className="flex items-start gap-2.5 rounded-lg bg-amber-500/10 border border-amber-500/20 p-2.5 text-xs text-amber-600 dark:text-amber-400">
                <AlertCircle size={15} className="shrink-0 mt-0.5" />
                <p>
                  Batas waktu tersisa <span className="font-bold">{remaining} hari</span> lagi.
                </p>
              </div>
            )}
          </div>

          {/* Action buttons */}
          <div className="mt-6 flex flex-col sm:flex-row items-center gap-2">
            <Link
              href={`/competitions/${event.competitionSlug}`}
              className="w-full min-h-11 sm:flex-1 flex items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-accent-foreground hover:bg-accent-hover transition-colors shadow-sm focus-visible:outline-2 focus-visible:outline-accent"
            >
              Lihat Detail Kompetisi
              <ArrowRight size={15} />
            </Link>

            {event.guidebookUrl && (
              <a
                href={event.guidebookUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-11 sm:w-auto flex items-center justify-center gap-1.5 rounded-xl border border-border bg-surface px-4 py-2.5 text-sm font-medium text-muted hover:text-foreground hover:bg-surface-hover transition-colors focus-visible:outline-2 focus-visible:outline-accent"
              >
                <BookOpen size={15} />
                Buku Panduan
              </a>
            )}
          </div>
        </div>
      </div>
    </dialog>
  );
}
