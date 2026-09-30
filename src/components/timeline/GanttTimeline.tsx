'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import {
  format,
  differenceInDays,
  addDays,
  subDays,
  isWithinInterval,
  isToday,
  startOfMonth,
  endOfMonth,
  eachMonthOfInterval,
  eachWeekOfInterval,
} from 'date-fns';
import { id as idLocale } from 'date-fns/locale';
import {
  Calendar,
  AlertTriangle,
  Clock,
  Sparkles,
  ExternalLink,
  ChevronRight,
  Info,
  DollarSign,
  UserCheck,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  STAGE_TYPE_LABELS,
  STAGE_TYPE_COLORS,
  type JoinedCompetition,
  type Stage,
  type TimeConflict,
} from '@/types';
import { formatDate, formatDateTime, formatIDR, daysUntil } from '@/lib/utils/dates';
import { JoinCompetitionModal } from '@/components/competitions/JoinCompetitionModal';

interface GanttTimelineProps {
  competitions: JoinedCompetition[];
  conflicts: TimeConflict[];
}

export function GanttTimeline({ competitions, conflicts }: GanttTimelineProps) {
  const [selectedCompForEdit, setSelectedCompForEdit] = useState<JoinedCompetition | null>(null);
  const [hoveredStage, setHoveredStage] = useState<{
    stage: Stage;
    compName: string;
    hasConflict: boolean;
  } | null>(null);

  // Map of stage IDs involved in conflicts for instant lookup
  const conflictStageIds = useMemo(() => {
    const set = new Set<string>();
    for (const c of conflicts) {
      set.add(c.stage_a.id);
      set.add(c.stage_b.id);
    }
    return set;
  }, [conflicts]);

  // Compute timeline start and end dates
  const { timelineStart, timelineEnd, totalDays } = useMemo(() => {
    let minTime = Infinity;
    let maxTime = -Infinity;

    for (const j of competitions) {
      for (const s of j.stages) {
        const sTime = new Date(s.start_date).getTime();
        const eTime = new Date(s.end_date).getTime();
        if (sTime < minTime) minTime = sTime;
        if (eTime > maxTime) maxTime = eTime;
      }
    }

    const now = new Date();
    // Default to at least 14 days before now and 60 days after now
    const defaultStart = subDays(now, 7);
    const defaultEnd = addDays(now, 60);

    const start = minTime !== Infinity ? subDays(new Date(minTime), 3) : defaultStart;
    const end = maxTime !== -Infinity ? addDays(new Date(maxTime), 7) : defaultEnd;

    const days = Math.max(differenceInDays(end, start), 30);
    return {
      timelineStart: start,
      timelineEnd: end,
      totalDays: days,
    };
  }, [competitions]);

  // Generate month headers along the timeline
  const months = useMemo(() => {
    try {
      return eachMonthOfInterval({ start: timelineStart, end: timelineEnd });
    } catch {
      return [new Date()];
    }
  }, [timelineStart, timelineEnd]);

  // Calculate position % for a date
  const getPositionPercent = (dateStr: string) => {
    const d = new Date(dateStr);
    const diff = differenceInDays(d, timelineStart);
    const pct = (diff / totalDays) * 100;
    return Math.max(0, Math.min(100, pct));
  };

  // Today position %
  const todayPercent = useMemo(() => {
    const diff = differenceInDays(new Date(), timelineStart);
    const pct = (diff / totalDays) * 100;
    return Math.max(0, Math.min(100, pct));
  }, [timelineStart, totalDays]);

  if (competitions.length === 0) {
    return null;
  }

  return (
    <div className="space-y-4">
      {/* Timeline Card */}
      <div className="rounded-2xl border border-border bg-surface shadow-xs overflow-hidden">
        {/* Top header bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-border bg-surface-hover/40 px-6 py-4 gap-3">
          <div>
            <h3 className="text-base font-bold text-foreground flex items-center gap-2">
              <Calendar size={18} className="text-accent" />
              Gantt Timeline Tahapan
            </h3>
            <p className="text-xs text-muted mt-0.5">
              Visualisasi linier tahapan seluruh kompetisi yang Anda ikuti dengan batas waktu pengerjaan.
            </p>
          </div>

          <div className="flex items-center gap-3 text-xs">
            <span className="flex items-center gap-1.5 font-medium text-foreground">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-500 animate-pulse" />
              Garis Merah: Hari Ini
            </span>
            <span className="flex items-center gap-1.5 font-medium text-amber-600 dark:text-amber-400">
              <AlertTriangle size={13} />
              Bentrok Jadwal
            </span>
          </div>
        </div>

        {/* Scrollable Gantt Chart Container */}
        <div className="overflow-x-auto">
          <div className="min-w-[850px]">
            {/* Header: Months Axis */}
            <div className="flex border-b border-border bg-surface text-xs font-semibold text-muted">
              {/* Left sticky column spacer */}
              <div className="w-72 shrink-0 px-4 py-3 border-r border-border bg-surface">
                Kompetisi & Batch
              </div>

              {/* Time axis header */}
              <div className="flex-1 relative flex">
                {months.map((m) => {
                  const mStart = startOfMonth(m);
                  const mEnd = endOfMonth(m);
                  const left = getPositionPercent(mStart.toISOString());
                  const right = getPositionPercent(mEnd.toISOString());
                  const width = Math.max(right - left, 5);

                  return (
                    <div
                      key={m.toISOString()}
                      style={{ width: `${width}%` }}
                      className="px-2 py-3 border-r border-border/40 text-center uppercase tracking-wider text-[11px] truncate text-foreground font-bold"
                    >
                      {format(m, 'MMM yyyy', { locale: idLocale })}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Rows: Each Joined Competition */}
            <div className="divide-y divide-border/60 relative">
              {/* Vertical line for "Hari Ini" across all rows */}
              {todayPercent >= 0 && todayPercent <= 100 && (
                <div
                  style={{ left: `calc(18rem + ${todayPercent}% * (100% - 18rem) / 100)` }}
                  className="absolute top-0 bottom-0 w-0.5 bg-rose-500 z-10 pointer-events-none"
                  title="Hari Ini"
                >
                  <span className="absolute -top-1 -left-1.5 h-3 w-3 rounded-full bg-rose-500 ring-2 ring-background" />
                </div>
              )}

              {competitions.map((item) => {
                const comp = item.competition;
                const regStage = item.registered_stage;

                return (
                  <div key={comp.id} className="flex hover:bg-surface-hover/20 transition-colors group">
                    {/* Left Info Column */}
                    <div className="w-72 shrink-0 p-4 border-r border-border bg-surface/50 flex flex-col justify-between">
                      <div>
                        <div className="flex items-center gap-1.5 mb-1">
                          <span className="rounded-md bg-surface border border-border px-1.5 py-0.5 text-[10px] font-semibold text-muted">
                            {CATEGORY_LABELS[comp.category]}
                          </span>
                          {regStage && (
                            <span className="rounded-md bg-accent/10 px-1.5 py-0.5 text-[10px] font-bold text-accent truncate">
                              {regStage.name}
                            </span>
                          )}
                        </div>

                        <Link
                          href={`/competitions/${comp.slug}`}
                          className="font-bold text-xs text-foreground group-hover:text-accent transition-colors line-clamp-1"
                        >
                          {comp.name}
                        </Link>

                        {item.user_competition.fee_paid_idr !== null && (
                          <p className="text-[11px] text-muted mt-0.5 flex items-center gap-1">
                            <DollarSign size={11} className="text-accent" />
                            Biaya: {formatIDR(item.user_competition.fee_paid_idr)}
                          </p>
                        )}
                      </div>

                      <div className="mt-2 pt-2 border-t border-border/40 flex items-center justify-between text-[11px]">
                        <button
                          onClick={() => setSelectedCompForEdit(item)}
                          className="text-accent hover:underline font-medium"
                        >
                          Kelola / Edit
                        </button>
                        <Link
                          href={`/competitions/${comp.slug}`}
                          className="text-muted hover:text-foreground flex items-center gap-0.5"
                        >
                          Detail <ChevronRight size={11} />
                        </Link>
                      </div>
                    </div>

                    {/* Right Timeline Track */}
                    <div className="flex-1 relative p-3 flex flex-col justify-center min-h-[80px]">
                      {/* Grid background markers */}
                      <div className="absolute inset-0 grid grid-cols-6 divide-x divide-border/20 pointer-events-none" />

                      {/* Stage Bars */}
                      <div className="relative h-10 w-full flex items-center">
                        {item.stages.map((stage) => {
                          const startPct = getPositionPercent(stage.start_date);
                          const endPct = getPositionPercent(stage.end_date);
                          const widthPct = Math.max(endPct - startPct, 2.5);
                          const colors =
                            STAGE_TYPE_COLORS[stage.type] || STAGE_TYPE_COLORS.registration;
                          const hasConflict = conflictStageIds.has(stage.id);

                          return (
                            <div
                              key={stage.id}
                              style={{
                                left: `${startPct}%`,
                                width: `${widthPct}%`,
                              }}
                              onMouseEnter={() =>
                                setHoveredStage({
                                  stage,
                                  compName: comp.name,
                                  hasConflict,
                                })
                              }
                              onMouseLeave={() => setHoveredStage(null)}
                              className={`absolute h-7 rounded-lg px-2 flex items-center gap-1.5 cursor-pointer transition-all hover:scale-[1.03] hover:z-20 shadow-xs border ${
                                hasConflict
                                  ? 'bg-amber-500/25 border-amber-500 text-amber-900 dark:text-amber-200 ring-2 ring-amber-500/40 animate-pulse'
                                  : stage.is_attendance_required
                                  ? `${colors.bg} ${colors.border} ${colors.text} font-bold`
                                  : `${colors.bg} ${colors.border} ${colors.text} opacity-85`
                              }`}
                            >
                              <span
                                className={`h-2 w-2 rounded-full shrink-0 ${
                                  hasConflict ? 'bg-amber-500' : colors.dot
                                }`}
                              />
                              <span className="text-[11px] truncate font-medium">
                                {stage.name}
                              </span>
                              {hasConflict && (
                                <AlertTriangle
                                  size={13}
                                  className="text-amber-600 dark:text-amber-400 shrink-0 ml-auto"
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Hovered Stage Tooltip / Inspector */}
        <div className="border-t border-border bg-surface-hover/60 px-6 py-2.5 text-xs flex items-center justify-between text-muted">
          {hoveredStage ? (
            <div className="flex items-center gap-4 flex-wrap">
              <span className="font-bold text-foreground">
                {hoveredStage.compName}
              </span>
              <span>—</span>
              <span className="font-semibold text-accent">
                {hoveredStage.stage.name} ({STAGE_TYPE_LABELS[hoveredStage.stage.type]})
              </span>
              <span>·</span>
              <span>
                {formatDate(hoveredStage.stage.start_date)} - {formatDate(hoveredStage.stage.end_date)}
              </span>
              {hoveredStage.hasConflict && (
                <span className="font-bold text-amber-600 dark:text-amber-400 flex items-center gap-1 bg-amber-500/15 px-2 py-0.5 rounded-md">
                  <AlertTriangle size={12} />
                  Bentrok dengan tahapan kompetisi lain!
                </span>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-1.5 italic text-muted/80">
              <Info size={13} />
              Arahkan kursor pada baris tahapan untuk melihat rincian tanggal dan status.
            </div>
          )}
        </div>
      </div>

      {/* Edit Participation Modal */}
      {selectedCompForEdit && (
        <JoinCompetitionModal
          competition={{
            ...selectedCompForEdit.competition,
            stages: selectedCompForEdit.stages,
          }}
          isOpen={true}
          onClose={() => setSelectedCompForEdit(null)}
          isAlreadyJoined={true}
          currentRegisteredStageId={selectedCompForEdit.user_competition.registered_stage_id}
          currentFeePaid={selectedCompForEdit.user_competition.fee_paid_idr}
          currentNotes={selectedCompForEdit.user_competition.notes}
        />
      )}
    </div>
  );
}
