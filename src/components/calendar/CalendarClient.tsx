'use client';

import { useState, useMemo, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';
import { APP_TIME_ZONE } from '@/lib/utils/dates';
import {
  format,
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  eachDayOfInterval,
  isSameMonth,
  addMonths,
  subMonths,
  addWeeks,
  subWeeks,
} from 'date-fns';
import { id as idLocale } from 'date-fns/locale';
import { getPosterUrl } from '@/lib/utils/posters';
import {
  ChevronLeft,
  ChevronRight,
  Calendar as CalendarIcon,
  Search,
  Filter,
  List,
  Grid3X3,
  CalendarRange,
  Sparkles,
  AlertCircle,
  Plus,
  RotateCcw,
  Building,
  Tag,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  STAGE_TYPE_LABELS,
  STAGE_TYPE_COLORS,
  type CompetitionWithStages,
  type CalendarEvent,
} from '@/types';
import { CalendarEventModal } from './CalendarEventModal';
import { CalendarLegend } from './CalendarLegend';
import { formatDateRange, daysUntil } from '@/lib/utils/dates';
import { computeWeekTracks } from '@/lib/utils/calendar';

interface CalendarClientProps {
  initialCompetitions: CompetitionWithStages[];
  userJoinedCompetitionIds?: string[];
}

type ViewMode = 'month' | 'week' | 'agenda';

export function CalendarClient({
  initialCompetitions,
  userJoinedCompetitionIds = [],
}: CalendarClientProps) {
  const [currentDate, setCurrentDate] = useState<Date>(() => new Date());
  const [selectedViewMode, setSelectedViewMode] = useState<ViewMode | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedStageType, setSelectedStageType] = useState<string>('all');
  const [showMyOnly, setShowMyOnly] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedEvent, setSelectedEvent] = useState<CalendarEvent | null>(null);

  const isMobile = useSyncExternalStore(
    (onStoreChange) => {
      window.addEventListener('resize', onStoreChange);
      return () => window.removeEventListener('resize', onStoreChange);
    },
    () => window.innerWidth < 640,
    () => false
  );

  const viewMode: ViewMode = selectedViewMode ?? (isMobile ? 'agenda' : 'month');

  const joinedSet = useMemo(
    () => new Set(userJoinedCompetitionIds),
    [userJoinedCompetitionIds]
  );

  // 1. Transform competitions & stages into unified CalendarEvents
  const allEvents: CalendarEvent[] = useMemo(() => {
    const list: CalendarEvent[] = [];
    for (const comp of initialCompetitions) {
      const isJoined = joinedSet.has(comp.id);
      for (const stage of comp.stages || []) {
        list.push({
          id: stage.id,
          competitionId: comp.id,
          competitionName: comp.name,
          competitionSlug: comp.slug,
          competitionCategory: comp.category,
          competitionLevel: comp.level,
          organizer: comp.organizer,
          imagePath: getPosterUrl(comp.image_path),
          guidebookUrl: comp.guidebook_url || null,
          stageName: stage.name,
          stageType: stage.type,
          isAttendanceRequired: stage.is_attendance_required,
          startDate: stage.start_date,
          endDate: stage.end_date,
          isFree: stage.is_free,
          priceIdr: stage.price_idr,
          priceNote: stage.price_note,
          isJoined,
        });
      }
    }
    return list;
  }, [initialCompetitions, joinedSet]);

  // 2. Filter events based on user input
  const filteredEvents = useMemo(() => {
    return allEvents.filter((event) => {
      // Joined only filter
      if (showMyOnly && !event.isJoined) return false;

      // Category filter
      if (selectedCategory !== 'all' && event.competitionCategory !== selectedCategory) {
        return false;
      }

      // Stage type filter
      if (selectedStageType !== 'all' && event.stageType !== selectedStageType) {
        return false;
      }

      // Search query filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = event.competitionName.toLowerCase().includes(q);
        const matchStage = event.stageName.toLowerCase().includes(q);
        const matchOrg = event.organizer?.toLowerCase().includes(q);
        if (!matchName && !matchStage && !matchOrg) return false;
      }

      return true;
    });
  }, [allEvents, showMyOnly, selectedCategory, selectedStageType, searchQuery]);

  // 3. Navigation handlers
  const handlePrev = () => {
    if (viewMode === 'month') setCurrentDate((d) => subMonths(d, 1));
    else if (viewMode === 'week') setCurrentDate((d) => subWeeks(d, 1));
    else setCurrentDate((d) => subMonths(d, 1));
  };

  const handleNext = () => {
    if (viewMode === 'month') setCurrentDate((d) => addMonths(d, 1));
    else if (viewMode === 'week') setCurrentDate((d) => addWeeks(d, 1));
    else setCurrentDate((d) => addMonths(d, 1));
  };

  const handleToday = () => {
    setCurrentDate(new Date());
  };

  const resetFilters = () => {
    setSelectedCategory('all');
    setSelectedStageType('all');
    setShowMyOnly(false);
    setSearchQuery('');
  };

  // 4. Generate calendar grid days for Month view
  const monthDays = useMemo(() => {
    const monthStart = startOfMonth(currentDate);
    const monthEnd = endOfMonth(monthStart);
    const startDate = startOfWeek(monthStart, { weekStartsOn: 1 }); // Monday start
    const endDate = endOfWeek(monthEnd, { weekStartsOn: 1 });
    return eachDayOfInterval({ start: startDate, end: endDate });
  }, [currentDate]);

  // 5. Generate days for Week view
  const weekDays = useMemo(() => {
    const weekStart = startOfWeek(currentDate, { weekStartsOn: 1 });
    const weekEnd = endOfWeek(weekStart, { weekStartsOn: 1 });
    return eachDayOfInterval({ start: weekStart, end: weekEnd });
  }, [currentDate]);

  // Helper: check if event falls on a specific WIB calendar date
  const todayWibStr = formatInTimeZone(new Date(), APP_TIME_ZONE, 'yyyy-MM-dd');
  const isTodayWib = (day: Date) => {
    return formatInTimeZone(day, APP_TIME_ZONE, 'yyyy-MM-dd') === todayWibStr;
  };

  // Group monthDays into 7-day week chunks
  const monthWeeks = useMemo(() => {
    const weeks: Date[][] = [];
    for (let i = 0; i < monthDays.length; i += 7) {
      weeks.push(monthDays.slice(i, i + 7));
    }
    return weeks;
  }, [monthDays]);

  // Compute collision-free tracks for each week row in Month view
  const monthWeekTracks = useMemo(() => {
    return monthWeeks.map((week) => computeWeekTracks(week, filteredEvents));
  }, [monthWeeks, filteredEvents]);

  // Split events for Week view: multi-day vs single-day
  const { weekMultiDayEvents, weekSingleDayEvents } = useMemo(() => {
    if (weekDays.length === 0) {
      return { weekMultiDayEvents: [], weekSingleDayEvents: [] };
    }
    const dStart0Str = formatInTimeZone(weekDays[0], APP_TIME_ZONE, 'yyyy-MM-dd');
    const dEnd6Str = formatInTimeZone(weekDays[weekDays.length - 1], APP_TIME_ZONE, 'yyyy-MM-dd');
    const weekStartTime = fromZonedTime(`${dStart0Str}T00:00:00.000`, APP_TIME_ZONE).getTime();
    const weekEndTime = fromZonedTime(`${dEnd6Str}T23:59:59.999`, APP_TIME_ZONE).getTime();

    const multi: CalendarEvent[] = [];
    const single: CalendarEvent[] = [];

    for (const event of filteredEvents) {
      const eStart = new Date(event.startDate).getTime();
      const eEnd = new Date(event.endDate).getTime();
      if (isNaN(eStart) || isNaN(eEnd)) continue;
      if (eStart > weekEndTime || eEnd < weekStartTime) continue;

      const startDayStr = formatInTimeZone(new Date(eStart), APP_TIME_ZONE, 'yyyy-MM-dd');
      const endDayStr = formatInTimeZone(new Date(eEnd), APP_TIME_ZONE, 'yyyy-MM-dd');

      if (eStart < weekStartTime || eEnd > weekEndTime || startDayStr !== endDayStr) {
        multi.push(event);
      } else {
        single.push(event);
      }
    }

    return { weekMultiDayEvents: multi, weekSingleDayEvents: single };
  }, [weekDays, filteredEvents]);

  const weekMultiDayTracks = useMemo(() => {
    return computeWeekTracks(weekDays, weekMultiDayEvents);
  }, [weekDays, weekMultiDayEvents]);

  const getSingleDayEventsForDay = (day: Date) => {
    const dayStr = formatInTimeZone(day, APP_TIME_ZONE, 'yyyy-MM-dd');
    const dayStart = fromZonedTime(`${dayStr}T00:00:00.000`, APP_TIME_ZONE).getTime();
    const dayEnd = fromZonedTime(`${dayStr}T23:59:59.999`, APP_TIME_ZONE).getTime();

    return weekSingleDayEvents.filter((event) => {
      const eStart = new Date(event.startDate).getTime();
      const eEnd = new Date(event.endDate).getTime();
      return eStart <= dayEnd && eEnd >= dayStart;
    });
  };

  const weekDayNames = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
  const fullMonthTitle = format(currentDate, 'MMMM yyyy', { locale: idLocale });

  return (
    <div className="space-y-6">
      {/* Top Header & Search Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground flex items-center gap-2.5">
            <CalendarIcon className="text-accent h-7 w-7" />
            Kalender Kompetisi
          </h1>
          <p className="text-sm text-muted mt-1">
            Pantau seluruh jadwal registrasi, pengumpulan karya, webinar, hingga babak final.
          </p>
        </div>

        {/* View Switcher & Action buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {/* View Mode Toggle */}
          <div className="flex items-center rounded-xl border border-border bg-surface p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => setSelectedViewMode('month')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors ${
                viewMode === 'month'
                  ? 'bg-accent text-accent-foreground font-semibold shadow-xs'
                  : 'text-muted hover:text-foreground'
              }`}
            >
              <Grid3X3 size={14} />
              Bulan
            </button>
            <button
              type="button"
              onClick={() => setSelectedViewMode('week')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors ${
                viewMode === 'week'
                  ? 'bg-accent text-accent-foreground font-semibold shadow-xs'
                  : 'text-muted hover:text-foreground'
              }`}
            >
              <CalendarRange size={14} />
              Minggu
            </button>
            <button
              type="button"
              onClick={() => setSelectedViewMode('agenda')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors ${
                viewMode === 'agenda'
                  ? 'bg-accent text-accent-foreground font-semibold shadow-xs'
                  : 'text-muted hover:text-foreground'
              }`}
            >
              <List size={14} />
              Agenda
            </button>
          </div>

          <Link
            href="/competitions/new"
            className="flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary-hover transition-colors shadow-xs"
          >
            <Plus size={15} />
            <span className="hidden sm:inline">Tambah Kompetisi</span>
          </Link>
        </div>
      </div>

      {/* Control Bar: Month Navigation & Filter Pills */}
      <div className="rounded-2xl border border-border bg-surface p-4 shadow-xs space-y-4">
        {/* Navigation row */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2 w-full sm:w-auto justify-between sm:justify-start">
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                onClick={handlePrev}
                className="rounded-lg border border-border p-2 min-h-[38px] min-w-[38px] flex items-center justify-center text-muted hover:bg-surface-hover hover:text-foreground transition-colors"
                aria-label="Sebelumnya"
              >
                <ChevronLeft size={18} />
              </button>

              <button
                onClick={handleToday}
                className="rounded-lg border border-border px-3 py-1.5 min-h-[38px] text-xs font-semibold text-foreground hover:bg-surface-hover transition-colors"
              >
                Hari Ini
              </button>

              <button
                onClick={handleNext}
                className="rounded-lg border border-border p-2 min-h-[38px] min-w-[38px] flex items-center justify-center text-muted hover:bg-surface-hover hover:text-foreground transition-colors"
                aria-label="Selanjutnya"
              >
                <ChevronRight size={18} />
              </button>
            </div>

            <span className="text-base sm:text-lg font-bold text-foreground capitalize ml-2 truncate">
              {fullMonthTitle}
            </span>
          </div>

          {/* Quick search input */}
          <div className="relative w-full sm:w-64">
            <Search
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-muted"
            />
            <input
              type="text"
              placeholder="Cari kompetisi / tahap..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-xl border border-border bg-surface-hover/50 pl-9 pr-3 py-2 sm:py-1.5 min-h-[40px] sm:min-h-0 text-sm sm:text-xs text-foreground placeholder:text-muted focus:border-accent focus:outline-none"
            />
          </div>
        </div>

        {/* Filter selection row (Horizontal scroll on mobile) */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-3 border-t border-border/60">
          <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0 flex items-center gap-2 pb-1.5 sm:pb-0 scrollbar-none touch-momentum">
            {/* Joined Only Toggle */}
            <button
              onClick={() => setShowMyOnly(!showMyOnly)}
              className={`shrink-0 flex items-center gap-1.5 rounded-lg px-3 py-2 sm:py-1.5 min-h-[38px] sm:min-h-0 text-xs font-medium border transition-colors ${
                showMyOnly
                  ? 'bg-accent/15 border-accent text-accent font-semibold'
                  : 'bg-surface border-border text-muted hover:text-foreground'
              }`}
            >
              <Sparkles size={13} className={showMyOnly ? 'text-accent' : ''} />
              <span>Kompetisi Saya</span>
              {userJoinedCompetitionIds.length > 0 && (
                <span className="rounded-full bg-accent/20 px-1.5 py-0.2 text-[10px] font-bold text-accent">
                  {userJoinedCompetitionIds.length}
                </span>
              )}
            </button>

            {/* Category Dropdown */}
            <div className="relative shrink-0">
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="rounded-lg border border-border bg-surface px-3 py-2 sm:py-1.5 min-h-[38px] sm:min-h-0 text-xs text-foreground font-medium focus:border-accent focus:outline-none cursor-pointer pr-7 appearance-none"
              >
                <option value="all">Semua Kategori</option>
                {Object.entries(CATEGORY_LABELS).map(([cat, label]) => (
                  <option key={cat} value={cat}>
                    {label}
                  </option>
                ))}
              </select>
              <Filter
                size={12}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted pointer-events-none"
              />
            </div>
            {/* Stage Type Dropdown */}
            <div className="relative shrink-0">
              <select
                value={selectedStageType}
                onChange={(e) => setSelectedStageType(e.target.value)}
                className="rounded-lg border border-border bg-surface px-3 py-2 sm:py-1.5 min-h-[38px] sm:min-h-0 text-xs text-foreground font-medium focus:border-accent focus:outline-none cursor-pointer pr-7 appearance-none"
              >
                <option value="all">Semua Tahap</option>
                {Object.entries(STAGE_TYPE_LABELS).map(([type, label]) => (
                  <option key={type} value={type}>
                    {label}
                  </option>
                ))}
              </select>
              <Tag
                size={12}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted pointer-events-none"
              />
            </div>

            {/* Reset Filter Button */}
            {(selectedCategory !== 'all' ||
              selectedStageType !== 'all' ||
              showMyOnly ||
              searchQuery) && (
              <button
                onClick={resetFilters}
                className="shrink-0 flex items-center gap-1 rounded-lg px-2.5 py-2 sm:py-1.5 min-h-[38px] sm:min-h-0 text-xs text-muted hover:text-foreground hover:bg-surface-hover transition-colors"
                title="Reset Filter"
              >
                <RotateCcw size={12} />
                <span>Reset</span>
              </button>
            )}
          </div>

          <div className="text-xs text-muted">
            Menampilkan <span className="font-semibold text-foreground">{filteredEvents.length}</span> tahapan
          </div>
        </div>
      </div>

      {/* Legend for quick reference */}
      <CalendarLegend />

      {/* ========================================================================= */}
      {/* VIEW: MONTH GRID (CTFtime style) */}
      {/* ========================================================================= */}
      {/* VIEW: MONTH GRID (Continuous Spanning Multi-Day Bars) */}
      {/* ========================================================================= */}
      {viewMode === 'month' && (
        <div className="rounded-2xl border border-border bg-surface shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <div className="min-w-[640px] sm:min-w-0">
              {/* Weekday headers */}
              <div className="grid grid-cols-7 border-b border-border bg-surface-hover/60 text-center text-xs font-semibold text-muted">
                {weekDayNames.map((name, i) => (
                  <div
                    key={name}
                    className={`py-2.5 ${i >= 5 ? 'text-accent dark:text-accent font-bold' : ''}`}
                  >
                    {name}
                  </div>
                ))}
              </div>

              {/* Week rows */}
              <div className="divide-y divide-border/60">
                {monthWeeks.map((week, weekIdx) => {
                  const { assigned, trackCount } = monthWeekTracks[weekIdx];

                  return (
                    <div
                      key={`week-row-${week[0].toISOString()}`}
                      className="relative border-b border-border/60 last:border-b-0 min-h-[96px] sm:min-h-[110px]"
                    >
                      {/* Background column cells and borders */}
                      <div className="absolute inset-0 grid grid-cols-7 divide-x divide-border/60 pointer-events-none">
                        {week.map((day) => {
                          const inCurrentMonth = isSameMonth(day, currentDate);
                          const isCurrentDay = isTodayWib(day);
                          return (
                            <div
                              key={day.toISOString()}
                              className={`h-full ${
                                !inCurrentMonth
                                  ? 'bg-surface-hover/20'
                                  : isCurrentDay
                                  ? 'bg-accent/5 dark:bg-accent/10'
                                  : 'bg-surface'
                              }`}
                            />
                          );
                        })}
                      </div>

                      {/* Day numbers row */}
                      <div className="relative grid grid-cols-7 pointer-events-none px-1 pt-1.5 pb-1">
                        {week.map((day) => {
                          const inCurrentMonth = isSameMonth(day, currentDate);
                          const isCurrentDay = isTodayWib(day);

                          return (
                            <div
                              key={day.toISOString()}
                              className="flex items-center justify-between px-1"
                            >
                              <span
                                className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                                  isCurrentDay
                                    ? 'bg-accent text-accent-foreground font-bold shadow-xs'
                                    : inCurrentMonth
                                    ? 'text-foreground'
                                    : 'text-muted/40'
                                }`}
                              >
                                {format(day, 'd')}
                              </span>
                            </div>
                          );
                        })}
                      </div>

                      {/* Multi-day and single-day event bars grid */}
                      <div
                        className="relative grid grid-cols-7 gap-y-1 px-0.5 pb-2"
                        style={{
                          gridTemplateRows: `repeat(${Math.max(1, trackCount)}, minmax(24px, auto))`,
                        }}
                      >
                        {assigned.map((item) => {
                          const colors =
                            STAGE_TYPE_COLORS[item.event.stageType] ||
                            STAGE_TYPE_COLORS.registration;

                          return (
                            <button
                              key={`${item.event.id}-${weekIdx}-${item.trackIdx}`}
                              type="button"
                              onClick={() => setSelectedEvent(item.event)}
                              title={`${item.event.competitionName} — ${item.event.stageName} (${formatDateRange(item.event.startDate, item.event.endDate)})`}
                              style={{
                                gridColumn: `${item.startCol + 1} / ${item.endCol + 2}`,
                                 gridRow: item.trackIdx + 1,
                              }}
                              className={`group flex items-center gap-1.5 h-6 text-xs text-left transition-all hover:brightness-95 dark:hover:brightness-110 border shadow-2xs z-10 select-none overflow-hidden ${colors.bg} ${colors.text} ${colors.border} ${
                                item.continuesPrior
                                  ? 'rounded-l-none border-l-0 ml-0 pl-1'
                                  : 'rounded-l-md ml-1 pl-2'
                              } ${
                                item.continuesNext
                                  ? 'rounded-r-none border-r-0 mr-0 pr-1'
                                  : 'rounded-r-md mr-1 pr-2'
                              }`}
                            >
                              {item.continuesPrior ? (
                                <ChevronLeft
                                  size={10}
                                  className="shrink-0 -ml-0.5 opacity-70 group-hover:opacity-100"
                                />
                              ) : (
                                <span
                                  className={`h-1.5 w-1.5 rounded-full shrink-0 ${colors.dot}`}
                                />
                              )}

                              <span className="truncate font-semibold leading-tight text-[11px] sm:text-xs">
                                {item.event.competitionName}
                              </span>

                              {item.span >= 2 && (
                                <span className="truncate opacity-80 text-[10px] sm:text-[11px] font-normal hidden sm:inline">
                                  — {item.event.stageName}
                                </span>
                              )}

                              {item.event.isAttendanceRequired && (
                                <AlertCircle
                                  size={11}
                                  className="text-amber-500 shrink-0 ml-auto"
                                />
                              )}

                              {item.continuesNext && (
                                <ChevronRight
                                  size={10}
                                  className={`shrink-0 -mr-0.5 opacity-70 group-hover:opacity-100 ${
                                    item.event.isAttendanceRequired ? '' : 'ml-auto'
                                  }`}
                                />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* VIEW: WEEK GRID */}
      {/* ========================================================================= */}
      {viewMode === 'week' && (
        <div className="rounded-2xl border border-border bg-surface shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <div className="min-w-[640px] sm:min-w-0">
              {/* Header */}
              <div className="grid grid-cols-7 border-b border-border bg-surface-hover/60 text-center divide-x divide-border/60">
                {weekDays.map((day) => {
                  const isCurrent = isTodayWib(day);
                  return (
                    <div
                      key={day.toISOString()}
                      className={`py-3 px-1 ${
                        isCurrent ? 'bg-accent/10 text-accent font-bold' : 'text-foreground'
                      }`}
                    >
                      <p className="text-xs uppercase text-muted font-semibold">
                        {format(day, 'EEE', { locale: idLocale })}
                      </p>
                      <p
                        className={`mt-1 text-base font-bold inline-flex h-7 w-7 items-center justify-center rounded-full ${
                          isCurrent ? 'bg-accent text-accent-foreground' : ''
                        }`}
                      >
                        {format(day, 'd')}
                      </p>
                    </div>
                  );
                })}
              </div>

              {/* Top Multi-Day Banner Section */}
              {weekMultiDayTracks.assigned.length > 0 && (
                <div className="border-b border-border/60 bg-surface-hover/10 p-2">
                  <div className="text-[10px] font-bold text-muted uppercase tracking-wider mb-1.5 px-1 flex items-center justify-between">
                    <span>Tahap Berlangsung (Multi-Hari)</span>
                    <span className="font-medium lowercase">
                      {weekMultiDayTracks.assigned.length} tahap
                    </span>
                  </div>
                  <div
                    className="grid grid-cols-7 gap-y-1 relative"
                    style={{
                      gridTemplateRows: `repeat(${Math.max(1, weekMultiDayTracks.trackCount)}, minmax(24px, auto))`,
                    }}
                  >
                    {weekMultiDayTracks.assigned.map((item) => {
                      const colors =
                        STAGE_TYPE_COLORS[item.event.stageType] ||
                        STAGE_TYPE_COLORS.registration;

                      return (
                        <button
                          key={`week-bar-${item.event.id}-${item.trackIdx}`}
                          type="button"
                          onClick={() => setSelectedEvent(item.event)}
                          title={`${item.event.competitionName} — ${item.event.stageName} (${formatDateRange(item.event.startDate, item.event.endDate)})`}
                          style={{
                            gridColumn: `${item.startCol + 1} / ${item.endCol + 2}`,
                            gridRow: item.trackIdx + 1,
                          }}
                          className={`group flex items-center gap-1.5 h-6 text-xs text-left transition-all hover:brightness-95 dark:hover:brightness-110 border shadow-2xs z-10 select-none overflow-hidden ${colors.bg} ${colors.text} ${colors.border} ${
                            item.continuesPrior
                              ? 'rounded-l-none border-l-0 ml-0 pl-1'
                              : 'rounded-l-md ml-1 pl-2'
                          } ${
                            item.continuesNext
                              ? 'rounded-r-none border-r-0 mr-0 pr-1'
                              : 'rounded-r-md mr-1 pr-2'
                          }`}
                        >
                          {item.continuesPrior ? (
                            <ChevronLeft
                              size={10}
                              className="shrink-0 -ml-0.5 opacity-70 group-hover:opacity-100"
                            />
                          ) : (
                            <span
                              className={`h-1.5 w-1.5 rounded-full shrink-0 ${colors.dot}`}
                            />
                          )}

                          <span className="truncate font-semibold leading-tight text-[11px] sm:text-xs">
                            {item.event.competitionName}
                          </span>

                          <span className="truncate opacity-80 text-[10px] sm:text-[11px] font-normal hidden sm:inline">
                            — {item.event.stageName}
                          </span>

                          {item.event.isAttendanceRequired && (
                            <AlertCircle
                              size={11}
                              className="text-amber-500 shrink-0 ml-auto"
                            />
                          )}

                          {item.continuesNext && (
                            <ChevronRight
                              size={10}
                              className={`shrink-0 -mr-0.5 opacity-70 group-hover:opacity-100 ${
                                item.event.isAttendanceRequired ? '' : 'ml-auto'
                              }`}
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Bottom Daily Schedule Columns */}
              <div className="grid grid-cols-7 divide-x divide-border/60 min-h-[360px]">
                {weekDays.map((day) => {
                  const singleEvents = getSingleDayEventsForDay(day);
                  const isCurrent = isTodayWib(day);

                  return (
                    <div
                      key={day.toISOString()}
                      className={`p-2 space-y-2 ${
                        isCurrent ? 'bg-accent/5 dark:bg-accent/10' : 'bg-surface'
                      }`}
                    >
                      {singleEvents.length === 0 ? (
                        <div className="h-full min-h-[100px] flex items-center justify-center text-muted/30 text-[11px] italic text-center p-1">
                          Tidak ada agenda harian
                        </div>
                      ) : (
                        singleEvents.map((event) => {
                          const colors =
                            STAGE_TYPE_COLORS[event.stageType] ||
                            STAGE_TYPE_COLORS.registration;

                          return (
                            <button
                              key={event.id}
                              type="button"
                              onClick={() => setSelectedEvent(event)}
                              className={`w-full text-left rounded-xl p-2.5 text-xs transition-all hover:shadow-md border ${colors.bg} ${colors.border}`}
                            >
                              <div className="flex items-center justify-between gap-1 mb-1">
                                <span
                                  className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold ${colors.pill}`}
                                >
                                  {STAGE_TYPE_LABELS[event.stageType]}
                                </span>
                                {event.isAttendanceRequired && (
                                  <span title="Wajib hadir">
                                    <AlertCircle size={12} className="text-amber-500" />
                                  </span>
                                )}
                              </div>

                              <h4 className="font-bold text-foreground text-xs leading-snug line-clamp-2">
                                {event.competitionName}
                              </h4>
                              <p className="text-muted text-[11px] mt-1 line-clamp-1">
                                {event.stageName}
                              </p>
                            </button>
                          );
                        })
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* VIEW: AGENDA / LIST */}
      {/* ========================================================================= */}
      {viewMode === 'agenda' && (
        <div className="space-y-4">
          {filteredEvents.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-surface p-12 text-center">
              <CalendarIcon size={36} className="mx-auto text-muted/50 mb-3" />
              <h3 className="text-base font-semibold text-foreground">
                Tidak ada agenda yang cocok
              </h3>
              <p className="text-xs text-muted mt-1 max-w-sm mx-auto">
                Coba sesuaikan kata kunci pencarian, kategori, atau matikan filter &quot;Kompetisi Saya&quot;.
              </p>
              <button
                onClick={resetFilters}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-border px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-surface-hover"
              >
                <RotateCcw size={12} />
                Reset Semua Filter
              </button>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {filteredEvents.map((event) => {
                const colors =
                  STAGE_TYPE_COLORS[event.stageType] || STAGE_TYPE_COLORS.registration;
                const remaining = daysUntil(event.endDate);

                return (
                  <div
                    key={event.id}
                    onClick={() => setSelectedEvent(event)}
                    className="group cursor-pointer rounded-2xl border border-border bg-surface p-4 shadow-xs transition-all hover:border-accent hover:shadow-md flex flex-col justify-between"
                  >
                    <div>
                      {/* Card Header badges */}
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold ${colors.bg} ${colors.text} border ${colors.border}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${colors.dot}`} />
                          {STAGE_TYPE_LABELS[event.stageType]}
                        </span>

                        <span className="text-[11px] font-medium text-muted">
                          {CATEGORY_LABELS[event.competitionCategory]}
                        </span>
                      </div>

                      <h3 className="font-bold text-foreground group-hover:text-accent transition-colors line-clamp-2">
                        {event.competitionName}
                      </h3>

                      <p className="text-xs font-medium text-foreground/80 mt-1">
                        {event.stageName}
                      </p>

                      {event.organizer && (
                        <p className="text-xs text-muted mt-1 flex items-center gap-1">
                          <Building size={12} />
                          <span className="truncate">{event.organizer}</span>
                        </p>
                      )}
                    </div>

                    <div className="mt-4 pt-3 border-t border-border/60 flex items-center justify-between text-xs">
                      <div className="text-muted text-[11px]">
                        {formatDateRange(event.startDate, event.endDate)}
                      </div>

                      <div>
                        {remaining > 0 ? (
                          <span
                            className={`rounded-md px-2 py-0.5 font-semibold text-[11px] ${
                              remaining <= 3
                                ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                : 'bg-surface-hover text-muted'
                            }`}
                          >
                            {remaining} hari lagi
                          </span>
                        ) : remaining === 0 ? (
                          <span className="rounded-md bg-rose-500/15 px-2 py-0.5 font-bold text-[11px] text-rose-600 dark:text-rose-400">
                            Hari ini!
                          </span>
                        ) : (
                          <span className="text-muted text-[11px]">Selesai</span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Detail popover modal on click */}
      <CalendarEventModal
        event={selectedEvent}
        onClose={() => setSelectedEvent(null)}
      />
    </div>
  );
}
