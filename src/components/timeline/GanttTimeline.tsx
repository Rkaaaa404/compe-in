'use client';

import { useState, useMemo, useSyncExternalStore, useEffect, useRef } from 'react';
import Link from 'next/link';
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';
import { APP_TIME_ZONE, formatDate, formatDateTime, formatIDR, daysUntil } from '@/lib/utils/dates';
import { differenceInDays, addDays, subDays } from 'date-fns';
import { id as idLocale } from 'date-fns/locale';
import {
  Calendar,
  AlertTriangle,
  ChevronRight,
  Info,
  DollarSign,
  ListOrdered,
  Filter,
  CheckCircle2,
  Clock,
  ArrowUpRight,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  STAGE_TYPE_LABELS,
  STAGE_TYPE_COLORS,
  FOLLOW_STATUSES,
  FOLLOW_STATUS_LABELS,
  FOLLOW_STATUS_COLORS,
  FOLLOW_STATUS_GROUPS,
  type FollowStatus,
  type JoinedCompetition,
  type Stage,
  type TimeConflict,
} from '@/types';
import {
  computeGanttLanes,
  isMilestoneStage,
  getChronologicalAgenda,
  getTimelinePercent,
  getTimelineMonths,
  getTimelineWeekLines,
} from '@/lib/utils/gantt';

const MIN_BAR_PX = 8;
const MAX_OUTSIDE_LABEL_PX = 200;
const LANE_GAP_PX = 8;
import { JoinCompetitionModal } from '@/components/competitions/JoinCompetitionModal';

interface GanttTimelineProps {
  competitions: JoinedCompetition[];
  conflicts: TimeConflict[];
  statusOf?: (item: JoinedCompetition) => FollowStatus;
  onStatusChange?: (competitionId: string, next: FollowStatus) => void;
  stageOf?: (item: JoinedCompetition) => string | null;
  onStageChange?: (competitionId: string, nextStageId: string | null) => void;
  savingStatusId?: string | null;
}

const DONE_STATUS_SET = new Set<FollowStatus>(FOLLOW_STATUS_GROUPS.done);

export function GanttTimeline({
  competitions,
  conflicts,
  statusOf,
  onStatusChange,
  stageOf,
  onStageChange,
  savingStatusId,
}: GanttTimelineProps) {
  const [selectedCompForEdit, setSelectedCompForEdit] = useState<JoinedCompetition | null>(null);
  const [selectedViewMode, setSelectedViewMode] = useState<'gantt' | 'agenda' | null>(null);
  const isMobile = useSyncExternalStore(
    (onStoreChange) => {
      window.addEventListener('resize', onStoreChange);
      return () => window.removeEventListener('resize', onStoreChange);
    },
    () => window.innerWidth < 640,
    () => false
  );
  const viewMode = selectedViewMode ?? (isMobile ? 'agenda' : 'gantt');
  const [filterActiveOnly, setFilterActiveOnly] = useState<boolean>(false);
  const [hoveredStage, setHoveredStage] = useState<{
    stage: Stage;
    compName: string;
    hasConflict: boolean;
    rect: { top: number; bottom: number; left: number; width: number };
  } | null>(null);
  const trackHeaderRef = useRef<HTMLDivElement>(null);
  const [trackWidthPx, setTrackWidthPx] = useState<number>(720);

  useEffect(() => {
    const el = trackHeaderRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const updateWidth = () => {
      if (el.clientWidth > 0) setTrackWidthPx(el.clientWidth);
    };
    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, [viewMode]);

  // Map of stage IDs involved in conflicts for instant lookup
  const conflictStageIds = useMemo(() => {
    const set = new Set<string>();
    for (const c of conflicts) {
      set.add(c.stage_a.id);
      set.add(c.stage_b.id);
    }
    return set;
  }, [conflicts]);

  // Compute timeline start and end dates in WIB
  const { timelineStart, totalDays } = useMemo(() => {
    let minTime = Infinity;
    let maxTime = -Infinity;
    const now = new Date();

    for (const j of competitions) {
      for (const s of j.stages) {
        if (filterActiveOnly && new Date(s.end_date) < now) {
          continue;
        }
        const sTime = new Date(s.start_date).getTime();
        const eTime = new Date(s.end_date).getTime();
        if (sTime < minTime) minTime = sTime;
        if (eTime > maxTime) maxTime = eTime;
      }
    }

    const nowWibStr = formatInTimeZone(now, APP_TIME_ZONE, 'yyyy-MM-dd');
    const nowWib = fromZonedTime(`${nowWibStr}T00:00:00`, APP_TIME_ZONE);

    const startWib =
      minTime !== Infinity
        ? subDays(
            fromZonedTime(
              formatInTimeZone(new Date(minTime), APP_TIME_ZONE, 'yyyy-MM-dd'),
              APP_TIME_ZONE
            ),
            3
          )
        : subDays(nowWib, 7);

    const rawEndWib =
      maxTime !== -Infinity
        ? addDays(
            fromZonedTime(
              formatInTimeZone(new Date(maxTime), APP_TIME_ZONE, 'yyyy-MM-dd'),
              APP_TIME_ZONE
            ),
            7
          )
        : addDays(nowWib, 60);

    const actualDaySpan = differenceInDays(rawEndWib, startWib);
    const days = Math.max(actualDaySpan, 30);
    const endWib = addDays(startWib, days);

    return {
      timelineStart: startWib,
      timelineEnd: endWib,
      totalDays: days,
    };
  }, [competitions, filterActiveOnly]);

  // Month headers and weekly gridlines share the bars' coordinate system (getTimelinePercent)
  const months = useMemo(() => getTimelineMonths(timelineStart, totalDays), [timelineStart, totalDays]);
  const weekLines = useMemo(
    () => getTimelineWeekLines(timelineStart, totalDays),
    [timelineStart, totalDays]
  );

  // Today position % in WIB
  const todayPercent = useMemo(
    () => getTimelinePercent(new Date(), timelineStart, totalDays),
    [timelineStart, totalDays]
  );

  /**
   * Bar geometry from real dates (end date inclusive). Bars are never stretched past
   * their dates; when the name doesn't fit inside, the label is drawn to the right of
   * the bar and the lane reserves that space so overlapping stages sit in parallel.
   */
  const layoutStage = (stage: Stage) => {
    const startPct = getTimelinePercent(stage.start_date, timelineStart, totalDays);
    const endPct = getTimelinePercent(stage.end_date, timelineStart, totalDays, 'end');
    const widthPct = Math.max(endPct - startPct, 0);
    const barPx = Math.max((widthPct / 100) * trackWidthPx, MIN_BAR_PX);
    const labelPx = Math.min(stage.name.length * 6 + 28, MAX_OUTSIDE_LABEL_PX);
    const labelOutside = barPx < labelPx;
    const reservedPx = labelOutside ? barPx + 4 + labelPx : barPx;
    return {
      startPct,
      widthPct,
      labelOutside,
      reservedEndPct: startPct + ((reservedPx + LANE_GAP_PX) / trackWidthPx) * 100,
    };
  };

  // Agenda view items
  const agendaItems = useMemo(() => {
    const all = getChronologicalAgenda(competitions, conflictStageIds);
    if (!filterActiveOnly) return all;
    return all.filter((item) => item.status !== 'past');
  }, [competitions, conflictStageIds, filterActiveOnly]);

  if (competitions.length === 0) {
    return null;
  }

  return (
    <div className="space-y-4">
      {/* Timeline Card */}
      <div className="celestial-card rounded-2xl overflow-hidden [--gantt-label-w:10rem] sm:[--gantt-label-w:18rem]">
        {/* Top header bar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between border-b border-border bg-parchment/50 dark:bg-surface-hover/40 px-4 py-3.5 sm:px-6 sm:py-4 gap-3 sm:gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-base font-semibold text-foreground flex items-center gap-2">
                <Calendar size={17} className="text-primary shrink-0" />
                Linimasa &amp; Agenda Tahapan
              </h3>
              {conflicts.length > 0 && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/35 flex items-center gap-1">
                  <AlertTriangle size={12} />
                  {conflicts.length} Bentrok Jadwal
                </span>
              )}
            </div>
            <p className="text-xs text-muted mt-0.5">
              Visualisasi jadwal bebas tabrakan (zero-overlap lanes) dan urutan agenda seluruh kompetisi yang Anda ikuti.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-xs">
            {/* View Mode Toggle */}
            <div className="flex w-full sm:w-auto items-center bg-parchment/70 dark:bg-background border border-gold-soft/45 rounded-full p-1 shadow-2xs">
              <button
                type="button"
                onClick={() => setSelectedViewMode('gantt')}
                className={`flex flex-1 sm:flex-none items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-full font-semibold transition-all ${
                  viewMode === 'gantt'
                    ? 'bg-cta text-cta-foreground shadow-xs'
                    : 'text-muted hover:text-foreground'
                }`}
              >
                <Calendar size={13} />
                <span>Linimasa Gantt</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedViewMode('agenda')}
                className={`flex flex-1 sm:flex-none items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-full font-semibold transition-all ${
                  viewMode === 'agenda'
                    ? 'bg-cta text-cta-foreground shadow-xs'
                    : 'text-muted hover:text-foreground'
                }`}
              >
                <ListOrdered size={13} />
                <span>Agenda Milestones</span>
              </button>
            </div>

            {/* Filter Toggle */}
            <button
              type="button"
              onClick={() => setFilterActiveOnly(!filterActiveOnly)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl border font-semibold transition-all ${
                filterActiveOnly
                  ? 'bg-accent/15 border-accent text-accent'
                  : 'bg-background border-border text-muted hover:text-foreground'
              }`}
              title="Sembunyikan tahapan masa lalu yang sudah selesai"
            >
              <Filter size={13} />
              <span>{filterActiveOnly ? 'Aktif & Mendatang' : 'Semua Tahap'}</span>
            </button>

            {/* Legend */}
            <div className="hidden sm:flex items-center gap-3 pl-2 border-l border-border/70 text-[11px]">
              <span className="flex items-center gap-1 font-medium text-foreground">
                <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse" />
                Hari Ini
              </span>
              <span className="flex items-center gap-1 font-medium text-muted">
                <span className="h-2 w-2 rotate-45 bg-accent rounded-[1px]" />
                Milestone
              </span>
            </div>
          </div>
        </div>

        {/* View Mode 1: Gantt Chart */}
        {viewMode === 'gantt' && (
          <div className="overflow-x-auto touch-momentum">
            <div className="min-w-[850px]">
              {/* Header: Months Axis */}
              <div className="flex border-b border-border bg-surface text-xs font-semibold text-muted">
                {/* Left sticky column spacer */}
                <div className="sticky left-0 z-20 w-[var(--gantt-label-w)] shrink-0 px-3 sm:px-4 py-3 border-r border-border bg-surface text-xs font-semibold text-muted shadow-sm">
                  Kompetisi & Batch
                </div>

                {/* Time axis header */}
                <div ref={trackHeaderRef} className="flex-1 relative">
                  {months.map((m) => (
                    <div
                      key={m.start.toISOString()}
                      style={{ left: `${m.leftPct}%`, width: `${m.widthPct}%` }}
                      className="absolute inset-y-0 px-2 flex items-center justify-center border-l border-border/40 uppercase tracking-wider text-[11px] truncate text-foreground font-bold"
                    >
                      {formatInTimeZone(m.start, APP_TIME_ZONE, 'MMM yyyy', { locale: idLocale })}
                    </div>
                  ))}
                </div>
              </div>

              {/* Rows: Each Joined Competition */}
              <div className="divide-y divide-border/60 relative">
                {/* Vertical line for "Hari Ini" across all rows */}
                {todayPercent >= 0 && todayPercent <= 100 && (
                  <div
                    style={{
                      left: `calc(var(--gantt-label-w) + (${todayPercent}% * (100% - var(--gantt-label-w)) / 100))`,
                    }}
                    className="absolute top-0 bottom-0 w-0.5 bg-rose-500 z-10 pointer-events-none"
                    title="Hari Ini (WIB)"
                  >
                    <span className="absolute -top-1 -left-1.5 h-3 w-3 rounded-full bg-rose-500 ring-2 ring-background" />
                  </div>
                )}

                {competitions.map((item) => {
                  const comp = item.competition;
                  const regStage = item.registered_stage;
                  const currentStatus = statusOf
                    ? statusOf(item)
                    : item.user_competition.progress_status;
                  const isDone = DONE_STATUS_SET.has(currentStatus);
                  const now = new Date();

                  const currentStageId = stageOf
                    ? stageOf(item)
                    : (item.user_competition.current_stage_id ?? null);
                  const currentStageOrder = currentStageId
                    ? (item.stages.find((s) => s.id === currentStageId)?.sort_order ?? -1)
                    : -1;

                  // Filter stages if active-only filter is on
                  const displayStages = filterActiveOnly
                    ? item.stages.filter((s) => new Date(s.end_date) >= now)
                    : item.stages;

                  // Overlapping stages (incl. outside labels) go to parallel lanes at their real dates
                  const { stagedItems, laneCount } = computeGanttLanes(displayStages, {
                    getInterval: (stage) => {
                      const geo = layoutStage(stage);
                      return { start: geo.startPct, end: geo.reservedEndPct };
                    },
                  });
                  const trackHeight = Math.max(laneCount * 36 + 16, 68);

                  return (
                    <div
                      key={comp.id}
                      className={`flex hover:bg-surface-hover/20 transition-colors group ${
                        isDone ? 'opacity-65' : ''
                      }`}
                    >
                      {/* Left Info Column */}
                      <div
                        style={{ minHeight: `${trackHeight}px` }}
                        className="sticky left-0 z-20 w-[var(--gantt-label-w)] shrink-0 p-3 sm:p-4 border-r border-border bg-surface flex flex-col justify-between shadow-sm"
                      >
                        <div>
                          <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                            <span className="rounded-md bg-surface border border-border px-1.5 py-0.5 text-[10px] font-semibold text-muted">
                              {CATEGORY_LABELS[comp.category]}
                            </span>
                            {regStage && (
                              <span className="rounded-md bg-accent/10 px-1.5 py-0.5 text-[10px] font-bold text-accent truncate max-w-[140px]">
                                {regStage.name}
                              </span>
                            )}
                          </div>

                          <Link
                            href={`/competitions/${comp.slug}`}
                            className="font-bold text-xs text-foreground group-hover:text-accent transition-colors line-clamp-2 leading-snug"
                          >
                            {comp.name}
                          </Link>

                          {item.user_competition.fee_paid_idr !== null && (
                            <p className="text-[11px] text-muted mt-1 flex items-center gap-1">
                              <DollarSign size={11} className="text-accent" />
                              Biaya: {formatIDR(item.user_competition.fee_paid_idr)}
                            </p>
                          )}

                          {onStatusChange ? (
                            <label className="mt-1.5 block">
                              <span className="sr-only">Status keikutsertaan</span>
                              <select
                                value={currentStatus}
                                disabled={savingStatusId === comp.id}
                                onChange={(e) =>
                                  onStatusChange(comp.id, e.target.value as FollowStatus)
                                }
                                className={`w-full rounded-md border px-1.5 py-0.5 text-[10px] font-semibold focus:outline-none focus:ring-1 focus:ring-accent/40 disabled:opacity-60 ${FOLLOW_STATUS_COLORS[currentStatus]}`}
                              >
                                {FOLLOW_STATUSES.map((st) => (
                                  <option key={st} value={st} className="bg-surface text-foreground">
                                    {FOLLOW_STATUS_LABELS[st]}
                                  </option>
                                ))}
                              </select>
                            </label>
                          ) : (
                            <span
                              className={`mt-1.5 inline-block rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${FOLLOW_STATUS_COLORS[currentStatus]}`}
                            >
                              {FOLLOW_STATUS_LABELS[currentStatus]}
                            </span>
                          )}

                          {onStageChange && item.stages.length > 1 && (
                            <label className="mt-1 block">
                              <span className="sr-only">Babak aktif saat ini</span>
                              <select
                                aria-label="Babak atau tahap aktif saat ini"
                                value={currentStageId ?? ''}
                                disabled={savingStatusId === comp.id}
                                onChange={(e) =>
                                  onStageChange(comp.id, e.target.value ? e.target.value : null)
                                }
                                className="w-full rounded-md border border-border bg-surface px-1.5 py-0.5 text-[10px] font-medium text-muted focus:outline-none focus:ring-1 focus:ring-accent/40 disabled:opacity-60"
                              >
                                <option value="">Babak Aktif: Belum dipilih</option>
                                {item.stages.map((st) => (
                                  <option key={st.id} value={st.id}>
                                    {st.name}
                                  </option>
                                ))}
                              </select>
                            </label>
                          )}
                        </div>

                        <div className="mt-2 pt-2 border-t border-border/40 flex items-center justify-between text-[11px]">
                          <button
                            type="button"
                            onClick={() => setSelectedCompForEdit(item)}
                            className="text-accent hover:underline font-semibold"
                          >
                            Kelola
                          </button>
                          <Link
                            href={`/competitions/${comp.slug}`}
                            className="text-muted hover:text-foreground flex items-center gap-0.5 font-medium"
                          >
                            Detail <ChevronRight size={11} />
                          </Link>
                        </div>
                      </div>

                      {/* Right Timeline Track */}
                      <div
                        style={{ minHeight: `${trackHeight}px`, height: `${trackHeight}px` }}
                        className="flex-1 relative py-2"
                      >
                        {/* Weekly and month gridlines, aligned with the header */}
                        <div className="absolute inset-0 pointer-events-none" aria-hidden>
                          {weekLines.map((pct) => (
                            <div
                              key={`w${pct}`}
                              style={{ left: `${pct}%` }}
                              className="absolute inset-y-0 border-l border-border/15"
                            />
                          ))}
                          {months.map((m) => (
                            <div
                              key={`m${m.start.toISOString()}`}
                              style={{ left: `${m.leftPct}%` }}
                              className="absolute inset-y-0 border-l border-border/40"
                            />
                          ))}
                        </div>

                        {/* Stage Bars / Milestones */}
                        <div className="relative w-full h-full">
                          {stagedItems.length === 0 ? (
                            <div className="h-full flex items-center justify-center text-xs text-muted/70 italic">
                              Semua tahapan kompetisi ini telah selesai
                            </div>
                          ) : (
                            stagedItems.map((stage) => {
                              const { startPct, widthPct, labelOutside } = layoutStage(stage);
                              const colors =
                                STAGE_TYPE_COLORS[stage.type] || STAGE_TYPE_COLORS.registration;
                              const hasConflict = conflictStageIds.has(stage.id);
                              const isMilestone = isMilestoneStage(stage);
                              const isStagePassed =
                                currentStageOrder !== -1 && stage.sort_order < currentStageOrder;
                              const topPos = stage.laneIndex * 36 + 8;

                              return (
                                <div
                                  key={stage.id}
                                  style={{
                                    left: `${startPct}%`,
                                    width: `${widthPct}%`,
                                    minWidth: `${MIN_BAR_PX}px`,
                                    top: `${topPos}px`,
                                  }}
                                  onMouseEnter={(e) => {
                                    const r = e.currentTarget.getBoundingClientRect();
                                    setHoveredStage({
                                      stage,
                                      compName: comp.name,
                                      hasConflict,
                                      rect: {
                                        top: r.top,
                                        bottom: r.bottom,
                                        left: r.left,
                                        width: r.width,
                                      },
                                    });
                                  }}
                                  onMouseLeave={() => setHoveredStage(null)}
                                  className={`group/bar absolute h-7 rounded-lg flex items-center gap-1.5 cursor-pointer ${
                                    labelOutside ? 'px-0 justify-center' : 'px-2'
                                  } transition-all hover:scale-[1.02] hover:z-30 shadow-xs border select-none ${
                                    isStagePassed ? 'opacity-50' : ''
                                  } ${
                                    hasConflict
                                      ? 'bg-amber-500/20 border-amber-500/70 text-amber-900 dark:text-amber-200 ring-1 ring-amber-500/30'
                                      : isMilestone
                                      ? 'bg-surface border-border text-foreground font-semibold hover:border-accent hover:shadow-sm'
                                      : stage.is_attendance_required
                                      ? `${colors.bg} ${colors.border} ${colors.text} font-bold ring-1 ring-rose-500/30`
                                      : `${colors.bg} ${colors.border} ${colors.text}`
                                  }`}
                                >
                                  {/* Marker icon */}
                                  {isMilestone ? (
                                    <span className="h-2 w-2 rotate-45 bg-accent rounded-[1px] shrink-0" />
                                  ) : (
                                    !labelOutside && (
                                      <span
                                        className={`h-2 w-2 rounded-full shrink-0 ${
                                          hasConflict ? 'bg-amber-500' : colors.dot
                                        }`}
                                      />
                                    )
                                  )}

                                  {/* Name inside the bar, or to its right when the bar is shorter than the name */}
                                  <span
                                    style={
                                      labelOutside ? { maxWidth: `${MAX_OUTSIDE_LABEL_PX}px` } : undefined
                                    }
                                    className={`text-[11px] truncate font-medium ${
                                      labelOutside
                                        ? 'absolute left-full ml-1 whitespace-nowrap text-foreground'
                                        : ''
                                    }`}
                                  >
                                    {stage.name}
                                  </span>

                                  {!labelOutside && hasConflict && (
                                    <AlertTriangle
                                      size={12}
                                      className="text-amber-600 dark:text-amber-400 shrink-0 ml-auto"
                                    />
                                  )}
                                </div>
                              );
                            })
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* View Mode 2: Agenda Milestones (Chronological Feed) */}
        {viewMode === 'agenda' && (
          <div className="p-4 sm:p-6 divide-y divide-border/60">
            {agendaItems.length === 0 ? (
              <div className="text-center py-10 text-muted text-xs">
                Tidak ada agenda yang sesuai dengan filter yang dipilih.
              </div>
            ) : (
              agendaItems.map((item) => {
                const colors = STAGE_TYPE_COLORS[item.stage.type] || STAGE_TYPE_COLORS.registration;
                const days = daysUntil(item.stage.end_date);
                const isMilestone = isMilestoneStage(item.stage);

                return (
                  <div
                    key={`${item.competition.id}-${item.stage.id}`}
                    className="py-4 first:pt-0 last:pb-0 flex flex-col md:flex-row md:items-center justify-between gap-3 group hover:bg-surface-hover/20 px-3 rounded-xl transition-colors"
                  >
                    <div className="flex items-start gap-3 flex-1 min-w-0">
                      {/* Status / Countdown Indicator */}
                      <div className="shrink-0 w-24 pt-0.5">
                        {item.status === 'active' ? (
                          <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                            Aktif Sekarang
                          </span>
                        ) : item.status === 'upcoming' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-bold bg-accent/15 text-accent border border-accent/25">
                            <Clock size={11} />
                            {days === 0 ? 'Hari Ini' : days === 1 ? 'Besok' : `${days} hari lagi`}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-medium bg-surface border border-border text-muted">
                            <CheckCircle2 size={11} />
                            Selesai
                          </span>
                        )}
                      </div>

                      {/* Stage & Competition Details */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                          <h4 className="font-bold text-sm text-foreground group-hover:text-accent transition-colors">
                            {item.stage.name}
                          </h4>
                          <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-surface border border-border text-muted">
                            {STAGE_TYPE_LABELS[item.stage.type]}
                          </span>
                          {isMilestone && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-accent/10 text-accent border border-accent/20">
                              Milestone
                            </span>
                          )}
                          {item.stage.is_attendance_required && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-rose-500/15 text-rose-500 border border-rose-500/25">
                              Wajib Hadir
                            </span>
                          )}
                          {item.hasConflict && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 flex items-center gap-1">
                              <AlertTriangle size={11} />
                              Bentrok
                            </span>
                          )}
                        </div>

                        {/* Competition origin */}
                        <div className="flex items-center gap-2 text-xs text-muted mb-2">
                          <Link
                            href={`/competitions/${item.competition.slug}`}
                            className="font-medium text-muted hover:text-foreground hover:underline flex items-center gap-1"
                          >
                            <span>{item.competition.name}</span>
                            <ArrowUpRight size={11} />
                          </Link>
                          <span>•</span>
                          <span>{CATEGORY_LABELS[item.competition.category]}</span>
                        </div>

                        {/* Schedule & Notes */}
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
                          <div className="flex items-center gap-1">
                            <span className="text-muted/70">Mulai:</span>
                            <span className="font-medium text-foreground">{formatDateTime(item.stage.start_date)}</span>
                          </div>
                          <span>—</span>
                          <div className="flex items-center gap-1">
                            <span className="text-muted/70">Deadline:</span>
                            <span className="font-medium text-foreground">{formatDateTime(item.stage.end_date)}</span>
                          </div>
                          {item.stage.price_note && (
                            <p className="text-[11px] text-accent/90 italic basis-full mt-0.5">
                              Catatan: {item.stage.price_note}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Action buttons */}
                    <div className="flex items-center gap-2 self-end md:self-center shrink-0">
                      <Link
                        href={`/competitions/${item.competition.slug}`}
                        className="px-3 py-1.5 rounded-lg border border-border text-xs font-medium text-muted hover:text-foreground hover:bg-surface transition-colors"
                      >
                        Buka Lomba
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          const full = competitions.find((c) => c.competition.id === item.competition.id);
                          if (full) setSelectedCompForEdit(full);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-surface-hover hover:bg-surface-hover/80 text-xs font-semibold text-accent transition-colors"
                      >
                        Kelola
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* Hovered Stage Inspector Footer */}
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
              Arahkan kursor pada balok tahapan untuk melihat rincian tanggal, status kehadiran, dan bentrok.
            </div>
          )}
        </div>
      </div>

      {/* Floating Fixed Tooltip (never clipped by overflow-x-auto or top row) */}
      {hoveredStage && typeof window !== 'undefined' && (() => {
        const tooltipWidth = 264;
        const centerX = hoveredStage.rect.left + hoveredStage.rect.width / 2;
        const clampedLeft = Math.max(
          12,
          Math.min(centerX - tooltipWidth / 2, window.innerWidth - tooltipWidth - 12)
        );
        const showBelow = hoveredStage.rect.top < 200;

        return (
          <div
            style={{
              left: `${clampedLeft}px`,
              width: `${tooltipWidth}px`,
              ...(showBelow
                ? { top: `${hoveredStage.rect.bottom + 8}px` }
                : { bottom: `${window.innerHeight - hoveredStage.rect.top + 8}px` }),
            }}
            className="celestial-popover animate-scale-in fixed z-50 pointer-events-none flex flex-col rounded-xl border-gold-soft/55 p-3 text-xs text-left"
          >
            <div className="flex items-center justify-between gap-1.5 mb-1">
              <span className="font-bold text-foreground text-xs truncate">
                {hoveredStage.stage.name}
              </span>
              <span className="text-[10px] px-1.5 py-0.5 rounded font-semibold bg-surface-hover border border-border text-muted shrink-0">
                {STAGE_TYPE_LABELS[hoveredStage.stage.type]}
              </span>
            </div>
            <p className="text-[11px] text-muted mb-1.5 truncate">
              {hoveredStage.compName}
            </p>
            <div className="space-y-0.5 text-[11px] text-muted border-t border-border/60 pt-1.5">
              <div>
                <span className="text-foreground font-medium">Mulai:</span>{' '}
                {formatDateTime(hoveredStage.stage.start_date)}
              </div>
              <div>
                <span className="text-foreground font-medium">Batas:</span>{' '}
                {formatDateTime(hoveredStage.stage.end_date)}
              </div>
              {hoveredStage.stage.is_attendance_required && (
                <div className="text-rose-500 font-semibold mt-1">⚠️ Wajib Hadir</div>
              )}
              {hoveredStage.stage.price_note && (
                <div className="text-[10px] text-accent mt-1 italic leading-tight">
                  {hoveredStage.stage.price_note}
                </div>
              )}
              {hoveredStage.hasConflict && (
                <div className="text-amber-500 font-bold mt-1">
                  ⚠️ Bentrok dengan jadwal kompetisi lain!
                </div>
              )}
            </div>
          </div>
        );
      })()}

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
          currentProgressStatus={
            statusOf
              ? statusOf(selectedCompForEdit)
              : selectedCompForEdit.user_competition.progress_status
          }
          currentStageId={
            stageOf
              ? stageOf(selectedCompForEdit)
              : (selectedCompForEdit.user_competition.current_stage_id ?? null)
          }
        />
      )}
    </div>
  );
}
