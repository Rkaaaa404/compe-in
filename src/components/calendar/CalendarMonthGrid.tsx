import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { isSameMonth } from 'date-fns';
import { id as idLocale } from 'date-fns/locale';
import { formatInTimeZone } from 'date-fns-tz';
import { AlertCircle, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { STAGE_TYPE_COLORS, type CalendarEvent } from '@/types';
import { APP_TIME_ZONE, formatDateRange } from '@/lib/utils/dates';
import { computeWeekTracks, getMonthWeekLayout, type MonthDayEvent } from '@/lib/utils/calendar';

interface CalendarMonthGridProps {
  weeks: Date[][];
  currentDate: Date;
  events: CalendarEvent[];
  todayWibStr: string;
  onSelectEvent: (event: CalendarEvent) => void;
}

function eventLabel(event: CalendarEvent) {
  return `${event.competitionName} — ${event.stageName} (${formatDateRange(event.startDate, event.endDate)})${event.isAttendanceRequired ? ', Wajib hadir' : ''}`;
}

function MonthPopupEvent({ item, onSelect }: {
  item: MonthDayEvent;
  onSelect: (event: CalendarEvent) => void;
}) {
  const { event, continuesPrior, continuesNext } = item;
  const colors = STAGE_TYPE_COLORS[event.stageType] || STAGE_TYPE_COLORS.registration;
  const multiDay = continuesPrior || continuesNext;
  const label = `${eventLabel(event)}${continuesPrior ? ', Berlanjut dari hari sebelumnya' : ''}${continuesNext ? ', Berlanjut ke hari berikutnya' : ''}`;
  const left = continuesPrior ? '22px 0, 0 50%, 22px 100%' : '0 0, 0 100%';
  const right = continuesNext ? 'calc(100% - 22px) 100%, 100% 50%, calc(100% - 22px) 0' : '100% 100%, 100% 0';
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={() => onSelect(event)}
      className={`relative flex h-11 w-full shrink-0 items-center gap-2 rounded-md text-left text-xs hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${multiDay ? colors.text : 'text-foreground'}`}
      style={{ paddingLeft: continuesPrior ? 28 : 8, paddingRight: continuesNext ? 28 : 8 }}
    >
      {multiDay ? (
        <span aria-hidden="true" className={`pointer-events-none absolute inset-0 ${colors.bg}`} style={{ clipPath: `polygon(${left}, ${right})` }} />
      ) : <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${colors.dot}`} />}
      <span className="relative min-w-0 flex-1">
        <span className="block truncate font-semibold">{event.competitionName}</span>
        <span className="block truncate">{event.stageName}</span>
      </span>
      {event.isAttendanceRequired && <AlertCircle size={12} aria-hidden="true" className="relative shrink-0" />}
    </button>
  );
}

export function CalendarMonthGrid({ weeks, currentDate, events, todayWibStr, onSelectEvent }: CalendarMonthGridProps) {
  const weekModels = useMemo(() => weeks.map((week) =>
    getMonthWeekLayout(computeWeekTracks(week, events).assigned, week.length)
  ), [weeks, events]);
  const [openDayKey, setOpenDayKey] = useState<string | null>(null);
  const dateCellsRef = useRef(new Map<string, HTMLDivElement>());
  const anchorRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const panelIdPrefix = useId();
  const activeDayKey = weeks.some((week, weekIndex) => week.some((day, dayIndex) =>
    formatInTimeZone(day, APP_TIME_ZONE, 'yyyy-MM-dd') === openDayKey &&
    weekModels[weekIndex].days[dayIndex].hiddenCount > 0
  )) ? openDayKey : null;

  const closePanel = useCallback((restoreFocus: boolean) => {
    // Unmount the top-layer card before handing focus to the native detail dialog.
    flushSync(() => setOpenDayKey(null));
    if (restoreFocus) triggerRef.current?.focus();
  }, []);

  useLayoutEffect(() => {
    if (!activeDayKey) return;
    const panel = panelRef.current;
    const anchor = anchorRef.current;
    if (!panel || !anchor) return;
    panel.showPopover();
    const viewport = window.visualViewport;
    const position = () => {
      const x = viewport?.offsetLeft ?? 0;
      const y = viewport?.offsetTop ?? 0;
      const width = viewport?.width ?? window.innerWidth;
      const height = viewport?.height ?? window.innerHeight;
      const rect = anchor.getBoundingClientRect();
      if (!anchor.isConnected || rect.right <= x || rect.left >= x + width || rect.bottom <= y || rect.top >= y + height) {
        setOpenDayKey(null);
        return;
      }
      const cardWidth = `${Math.min(336, Math.max(0, width - 32))}px`;
      const maxHeight = `${Math.min(480, Math.max(0, height - 32))}px`;
      if (panel.style.width !== cardWidth) panel.style.width = cardWidth;
      if (panel.style.maxHeight !== maxHeight) panel.style.maxHeight = maxHeight;
      const card = panel.getBoundingClientRect();
      panel.style.left = `${Math.max(x + 16, Math.min(rect.left + rect.width / 2 - card.width / 2, x + width - card.width - 16))}px`;
      panel.style.top = `${Math.max(y + 16, Math.min(rect.top + rect.height / 2 - card.height / 2, y + height - card.height - 16))}px`;
    };
    const onScroll = (event: Event) => {
      if (event.target instanceof Node && panel.contains(event.target)) return;
      position();
    };
    position();
    closeRef.current?.focus({ preventScroll: true });
    const observer = new ResizeObserver(position);
    observer.observe(panel);
    observer.observe(anchor);
    window.addEventListener('resize', position);
    viewport?.addEventListener('resize', position);
    viewport?.addEventListener('scroll', position);
    document.addEventListener('scroll', onScroll, true);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', position);
      viewport?.removeEventListener('resize', position);
      viewport?.removeEventListener('scroll', position);
      document.removeEventListener('scroll', onScroll, true);
      panel.hidePopover();
    };
  }, [activeDayKey]);

  useEffect(() => {
    if (!activeDayKey) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node &&
        !panelRef.current?.contains(event.target) &&
        !triggerRef.current?.contains(event.target)) {
        closePanel(false);
      }
    };
    const onFocusOut = (event: FocusEvent) => {
      if (event.target instanceof Node &&
        (panelRef.current?.contains(event.target) || triggerRef.current?.contains(event.target)) &&
        (!(event.relatedTarget instanceof Node) ||
          (!panelRef.current?.contains(event.relatedTarget) &&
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
              <div key={week[0].toISOString()} className="relative h-48">
                <div className="absolute inset-0 grid grid-cols-7 divide-x divide-border/60">
                  {week.map((day) => {
                    const dayKey = formatInTimeZone(day, APP_TIME_ZONE, 'yyyy-MM-dd');
                    const today = dayKey === todayWibStr;
                    const inMonth = isSameMonth(day, currentDate);
                    return (
                      <div key={dayKey} data-calendar-day={dayKey}
                        ref={(node) => { if (node) dateCellsRef.current.set(dayKey, node); else dateCellsRef.current.delete(dayKey); }}
                        className={`min-w-0 ${!inMonth ? 'bg-surface-hover/20' : today ? 'bg-accent/5' : 'bg-surface'}`}
                      >
                        <div className="flex h-7 items-center px-1">
                          <span className={`inline-flex size-6 items-center justify-center rounded-full text-xs font-semibold ${today ? 'bg-accent text-accent-foreground' : inMonth ? 'text-foreground' : 'text-muted/40'}`}>
                            {formatInTimeZone(day, APP_TIME_ZONE, 'd')}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="absolute inset-x-0 top-7 grid grid-cols-7 grid-rows-[44px_44px] gap-y-1">
                  {weekModels[weekIndex].visibleBars.map((item) => {
                    const colors = STAGE_TYPE_COLORS[item.event.stageType] || STAGE_TYPE_COLORS.registration;
                    const label = eventLabel(item.event);
                    return (
                      <button key={item.event.id} type="button" onClick={() => onSelectEvent(item.event)} title={label} aria-label={label}
                        style={{ gridColumn: `${item.startCol + 1} / ${item.endCol + 2}`, gridRow: item.trackIdx + 1 }}
                        className={`relative flex h-11 min-w-0 items-center gap-1 border text-left text-xs hover:brightness-95 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent ${colors.bg} ${colors.text} ${colors.border} ${item.continuesPrior ? 'ml-0 rounded-l-none border-l-0 pl-1' : 'ml-1 rounded-l-md pl-2'} ${item.continuesNext ? 'mr-0 rounded-r-none border-r-0 pr-1' : 'mr-1 rounded-r-md pr-2'}`}
                      >
                        {item.continuesPrior && <ChevronLeft size={10} aria-hidden="true" className="shrink-0" />}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold">{item.event.competitionName}</span>
                          <span className="block truncate">{item.event.stageName}</span>
                        </span>
                        {item.event.isAttendanceRequired && <AlertCircle size={12} aria-hidden="true" className="shrink-0" />}
                        {item.continuesNext && <ChevronRight size={10} aria-hidden="true" className="shrink-0" />}
                      </button>
                    );
                  })}
                </div>
                <div className="absolute inset-x-0 top-32 grid grid-cols-7">
                  {week.map((day, dayIndex) => {
                    const dayKey = formatInTimeZone(day, APP_TIME_ZONE, 'yyyy-MM-dd');
                    const fullDate = formatInTimeZone(day, APP_TIME_ZONE, 'd MMMM yyyy', { locale: idLocale });
                    const { events: dayEvents, hiddenCount } = weekModels[weekIndex].days[dayIndex];
                    const isOpen = activeDayKey === dayKey;
                    const panelId = `${panelIdPrefix}-${dayKey}`;
                    return (
                      <div key={dayKey} className="min-w-0 px-1">
                        {hiddenCount > 0 && (
                          <button type="button" aria-expanded={isOpen} aria-controls={panelId}
                            aria-label={`Tampilkan semua ${dayEvents.length} jadwal pada ${fullDate}, ${hiddenCount} lainnya`}
                            onClick={(event) => {
                              triggerRef.current = event.currentTarget;
                              anchorRef.current = dateCellsRef.current.get(dayKey) ?? null;
                              setOpenDayKey(dayKey);
                            }}
                            className="h-11 w-full rounded-md px-1 text-left text-xs font-semibold text-accent hover:bg-surface-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                          >+{hiddenCount} lainnya</button>
                        )}
                        {isOpen && (
                          <div ref={panelRef} id={panelId} popover="manual" role="region" aria-labelledby={`${panelId}-heading`}
                            className="fixed inset-auto m-0 flex w-[min(336px,calc(100vw-32px))] max-h-[min(480px,calc(100dvh-32px))] flex-col rounded-3xl border border-border bg-surface p-3 text-foreground shadow-2xl not-[:popover-open]:hidden"
                          >
                            <div className="relative shrink-0 pb-3 text-center">
                              <h3 id={`${panelId}-heading`} aria-label={`Jadwal pada ${fullDate}`}>
                                <span className="block text-xs font-semibold text-muted">{formatInTimeZone(day, APP_TIME_ZONE, 'EEE', { locale: idLocale })}</span>
                                <span className="block text-4xl font-bold leading-tight">{formatInTimeZone(day, APP_TIME_ZONE, 'd')}</span>
                                <span className="block text-xs text-muted">{formatInTimeZone(day, APP_TIME_ZONE, 'MMMM yyyy', { locale: idLocale })}</span>
                              </h3>
                              <button ref={closeRef} type="button" aria-label="Tutup daftar jadwal" onClick={() => closePanel(true)}
                                className="absolute right-0 top-0 flex size-11 items-center justify-center rounded-xl text-muted hover:bg-surface-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                              ><X size={18} aria-hidden="true" /></button>
                            </div>
                            <div className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain px-1 pb-3 pt-1">
                              {dayEvents.map((item) => <MonthPopupEvent key={item.event.id} item={item} onSelect={(selected) => {
                                closePanel(true);
                                onSelectEvent(selected);
                              }} />)}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
