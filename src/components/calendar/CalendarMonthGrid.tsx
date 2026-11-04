import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { isSameMonth } from 'date-fns';
import { id as idLocale } from 'date-fns/locale';
import { formatInTimeZone } from 'date-fns-tz';
import { AlertCircle, X } from 'lucide-react';
import { STAGE_TYPE_COLORS, type CalendarEvent } from '@/types';
import { APP_TIME_ZONE, formatDateRange } from '@/lib/utils/dates';
import { computeWeekTracks, getDayEventOverflow } from '@/lib/utils/calendar';

interface CalendarMonthGridProps {
  weeks: Date[][];
  currentDate: Date;
  events: CalendarEvent[];
  todayWibStr: string;
  onSelectEvent: (event: CalendarEvent) => void;
}

function DayEventButton({ event, expanded = false, onSelect }: {
  event: CalendarEvent;
  expanded?: boolean;
  onSelect: (event: CalendarEvent) => void;
}) {
  const colors = STAGE_TYPE_COLORS[event.stageType] || STAGE_TYPE_COLORS.registration;
  const label = `${event.competitionName} — ${event.stageName} (${formatDateRange(event.startDate, event.endDate)})${event.isAttendanceRequired ? ', Wajib hadir' : ''}`;
  return (
    <button
      type="button"
      onClick={() => onSelect(event)}
      title={label}
      aria-label={label}
      className={`flex w-full min-w-0 shrink-0 items-center gap-1 rounded-md border px-1.5 text-left text-xs hover:brightness-95 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent ${expanded ? 'min-h-11 py-2' : 'h-11'} ${colors.bg} ${colors.text} ${colors.border}`}
    >
      <span className="min-w-0 flex-1">
        <span className={`block font-semibold ${expanded ? 'wrap-anywhere' : 'truncate'}`}>{event.competitionName}</span>
        <span className={`block ${expanded ? 'wrap-anywhere' : 'truncate'}`}>{event.stageName}</span>
      </span>
      {event.isAttendanceRequired && <AlertCircle size={12} aria-hidden="true" className="shrink-0" />}
    </button>
  );
}

export function CalendarMonthGrid({ weeks, currentDate, events, todayWibStr, onSelectEvent }: CalendarMonthGridProps) {
  const weekModels = useMemo(() => weeks.map((week) =>
    getDayEventOverflow(computeWeekTracks(week, events).assigned, week.length)
  ), [weeks, events]);
  const [openDayKey, setOpenDayKey] = useState<string | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const panelIdPrefix = useId();
  const activeDayKey = weeks.some((week, weekIndex) => week.some((day, dayIndex) =>
    formatInTimeZone(day, APP_TIME_ZONE, 'yyyy-MM-dd') === openDayKey &&
    weekModels[weekIndex][dayIndex].hiddenEvents.length > 0
  )) ? openDayKey : null;

  const closePanel = useCallback((restoreFocus: boolean) => {
    // Remove inert before restoring focus, including before the native detail dialog opens.
    flushSync(() => setOpenDayKey(null));
    if (restoreFocus) triggerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!activeDayKey) return;
    closeRef.current?.focus();
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node &&
        !panelRef.current?.contains(event.target) &&
        !triggerRef.current?.contains(event.target)) {
        closePanel(false);
      }
    };
    const onFocusOut = (event: FocusEvent) => {
      if (event.target instanceof Node && panelRef.current?.contains(event.target) &&
        (!(event.relatedTarget instanceof Node) ||
          (!panelRef.current.contains(event.relatedTarget) &&
            !triggerRef.current?.contains(event.relatedTarget)))) {
        closePanel(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closePanel(true);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('focusout', onFocusOut);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('focusout', onFocusOut);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [activeDayKey, closePanel]);

  return (
    <div className="min-w-0 overflow-hidden rounded-2xl border border-border bg-surface shadow-xs">
      <div className="overflow-x-auto">
        <div className="min-w-[640px] sm:min-w-0">
          <div className="grid grid-cols-7 border-b border-border bg-surface-hover/60 text-center text-xs font-semibold text-muted">
            {['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map((name, index) => (
              <div key={name} className={`py-2.5 ${index >= 5 ? 'font-bold text-accent' : ''}`}>{name}</div>
            ))}
          </div>
          <div className="divide-y divide-border/60">
            {weeks.map((week, weekIndex) => (
              <div key={week[0].toISOString()} className="grid grid-cols-7 divide-x divide-border/60">
                {week.map((day, dayIndex) => {
                  const dayKey = formatInTimeZone(day, APP_TIME_ZONE, 'yyyy-MM-dd');
                  const fullDate = formatInTimeZone(day, APP_TIME_ZONE, 'd MMMM yyyy', { locale: idLocale });
                  const today = dayKey === todayWibStr;
                  const inMonth = isSameMonth(day, currentDate);
                  const { visibleEvents, hiddenEvents } = weekModels[weekIndex][dayIndex];
                  const isOpen = activeDayKey === dayKey;
                  const panelId = `${panelIdPrefix}-${dayKey}`;
                  return (
                    <div key={dayKey} data-calendar-day={dayKey} className={`relative h-48 min-w-0 ${!inMonth ? 'bg-surface-hover/20' : today ? 'bg-accent/5' : 'bg-surface'}`}>
                      <div inert={isOpen} className="h-full space-y-1 p-1">
                        <span className={`inline-flex size-6 items-center justify-center rounded-full text-xs font-semibold ${today ? 'bg-accent text-accent-foreground' : inMonth ? 'text-foreground' : 'text-muted/40'}`}>
                          {formatInTimeZone(day, APP_TIME_ZONE, 'd')}
                        </span>
                        {visibleEvents.map((event) => <DayEventButton key={event.id} event={event} onSelect={onSelectEvent} />)}
                        {hiddenEvents.length > 0 && (
                          <button
                            type="button"
                            aria-expanded={isOpen}
                            aria-controls={panelId}
                            aria-label={`Tampilkan ${hiddenEvents.length} jadwal lainnya pada ${fullDate}`}
                            onClick={(event) => {
                              triggerRef.current = event.currentTarget;
                              setOpenDayKey(dayKey);
                            }}
                            className="h-11 w-full rounded-md px-1 text-left text-xs font-semibold text-accent hover:bg-surface-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                          >
                            +{hiddenEvents.length} lainnya
                          </button>
                        )}
                      </div>
                      {isOpen && (
                        <div
                          ref={panelRef}
                          id={panelId}
                          role="region"
                          aria-labelledby={`${panelId}-heading`}
                          className="absolute inset-0 z-20 flex min-w-0 flex-col rounded-lg border border-border bg-surface shadow-lg"
                        >
                          <div className="flex shrink-0 items-center justify-between gap-0.5 pl-1.5">
                            <h3 id={`${panelId}-heading`} aria-label={`Jadwal lainnya, ${fullDate}`} className="min-w-0 text-xs font-semibold text-foreground">
                              {formatInTimeZone(day, APP_TIME_ZONE, 'd MMM', { locale: idLocale })}
                            </h3>
                            <button
                              ref={closeRef}
                              type="button"
                              aria-label="Tutup daftar jadwal"
                              onClick={() => closePanel(true)}
                              className="flex size-11 shrink-0 items-center justify-center rounded-md text-muted hover:bg-surface-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                            >
                              <X size={16} aria-hidden="true" />
                            </button>
                          </div>
                          <div className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain p-1">
                            {hiddenEvents.map((event) => (
                              <DayEventButton key={event.id} event={event} expanded onSelect={(selected) => {
                                closePanel(true);
                                onSelectEvent(selected);
                              }} />
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
