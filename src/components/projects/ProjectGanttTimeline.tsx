'use client';

import { useState, useMemo, useRef, useEffect } from 'react';
import {
  ChevronRight,
  ChevronDown,
  Calendar,
  List,
  CheckCircle2,
  Clock,
  AlertTriangle,
  FolderTree,
  Plus,
  Edit2,
  Check,
  User as UserIcon,
  Flag,
  ArrowRight,
  Sparkles,
} from 'lucide-react';
import type {
  WorkItem,
  WorkDependency,
  WorkspaceMember,
} from '@/types/project-management';
import type { Stage } from '@/types';
import {
  calendarDayIndex,
  getTodayWibDate,
  computeTaskBarGeometry,
  calendarDateFromIndex,
  stageTimestampToWibDate,
} from '@/lib/utils/project-timeline';
import { computeGanttLanes, type GanttLaneItem } from '@/lib/utils/gantt';

interface ProjectGanttTimelineProps {
  items: WorkItem[];
  dependencies: WorkDependency[];
  members: WorkspaceMember[];
  officialStages: Stage[];
  canEdit: boolean;
  onEditItem: (item: WorkItem) => void;
  onCreateSubtask: (parentItem: WorkItem) => void;
}

interface FlattenedRow {
  item: WorkItem;
  depth: number;
  isProject: boolean;
  isSummary: boolean;
  hasChildren: boolean;
  isExpanded: boolean;
  childCount: number;
}

const DAY_WIDTH_PX = 32;
const ROW_HEIGHT_PX = 44;

export function ProjectGanttTimeline({
  items,
  dependencies,
  members,
  officialStages,
  canEdit,
  onEditItem,
  onCreateSubtask,
}: ProjectGanttTimelineProps) {
  const [viewMode, setViewMode] = useState<'gantt' | 'list'>('gantt');
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(new Set());
  const [showOfficialStages, setShowOfficialStages] = useState<boolean>(true);

  const chartScrollRef = useRef<HTMLDivElement>(null);

  const memberMap = useMemo(() => {
    const map = new Map<string, WorkspaceMember>();
    for (const m of members) {
      map.set(m.user_id, m);
    }
    return map;
  }, [members]);

  // Flatten items in hierarchy preorder
  const flattenedRows = useMemo(() => {
    const childrenMap = new Map<string, WorkItem[]>();
    const rootProjects: WorkItem[] = [];

    for (const item of items) {
      if (item.kind === 'project') {
        rootProjects.push(item);
      } else if (item.parent_id) {
        const list = childrenMap.get(item.parent_id) || [];
        list.push(item);
        childrenMap.set(item.parent_id, list);
      }
    }

    const rows: FlattenedRow[] = [];

    function traverse(item: WorkItem, depth: number) {
      const children = childrenMap.get(item.id) || [];
      const hasChildren = children.length > 0;
      const isProject = item.kind === 'project';
      const isSummary = isProject || hasChildren;
      const isExpanded = !collapsedIds.has(item.id);

      rows.push({
        item,
        depth,
        isProject,
        isSummary,
        hasChildren,
        isExpanded,
        childCount: children.length,
      });

      if (hasChildren && isExpanded) {
        for (const child of children) {
          traverse(child, depth + 1);
        }
      }
    }

    for (const proj of rootProjects) {
      traverse(proj, 0);
    }

    return rows;
  }, [items, collapsedIds]);

  // Compute timeline date bounds across all items with dates
  const { timelineStartDayIndex, timelineEndDayIndex, totalDays, todayDayIndex } =
    useMemo(() => {
      const todayStr = getTodayWibDate();
      const todayIdx = calendarDayIndex(todayStr);

      let minDay = todayIdx - 7;
      let maxDay = todayIdx + 21;

      for (const item of items) {
        if (item.start_date) {
          try {
            const idx = calendarDayIndex(item.start_date);
            if (idx < minDay) minDay = idx;
          } catch {
            // ignore
          }
        }
        if (item.end_date) {
          try {
            const idx = calendarDayIndex(item.end_date);
            if (idx > maxDay) maxDay = idx;
          } catch {
            // ignore
          }
        }
        if (item.target_deadline) {
          try {
            const idx = calendarDayIndex(item.target_deadline);
            if (idx > maxDay) maxDay = idx;
          } catch {
            // ignore
          }
        }
      }

      // Add 7 days padding at both ends
      minDay -= 7;
      maxDay += 14;

      return {
        timelineStartDayIndex: minDay,
        timelineEndDayIndex: maxDay,
        totalDays: Math.max(30, maxDay - minDay + 1),
        todayDayIndex: todayIdx,
      };
    }, [items]);

  // Build calendar days array for horizontal header
  const calendarDays = useMemo(() => {
    const days: Array<{
      dayIndex: number;
      dateStr: string;
      dayNumber: number;
      monthName: string;
      isWeekend: boolean;
      isToday: boolean;
      isFirstOfMonth: boolean;
    }> = [];

    const monthNames = [
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'Mei',
      'Jun',
      'Jul',
      'Agu',
      'Sep',
      'Okt',
      'Nov',
      'Des',
    ];

    for (let i = 0; i < totalDays; i++) {
      const dIndex = timelineStartDayIndex + i;
      const dateStr = calendarDateFromIndex(dIndex);
      const [y, m, d] = dateStr.split('-').map(Number);
      const utcDate = new Date(Date.UTC(y, m - 1, d));
      const dayOfWeek = utcDate.getUTCDay();

      days.push({
        dayIndex: dIndex,
        dateStr,
        dayNumber: d,
        monthName: monthNames[m - 1],
        isWeekend: dayOfWeek === 0 || dayOfWeek === 6,
        isToday: dIndex === todayDayIndex,
        isFirstOfMonth: d === 1,
      });
    }

    return days;
  }, [totalDays, timelineStartDayIndex, todayDayIndex]);

  // Scroll to today marker on mount
  useEffect(() => {
    if (chartScrollRef.current) {
      const todayOffsetDays = todayDayIndex - timelineStartDayIndex;
      const targetScroll = Math.max(0, todayOffsetDays * DAY_WIDTH_PX - 200);
      chartScrollRef.current.scrollLeft = targetScroll;
    }
  }, [todayDayIndex, timelineStartDayIndex]);

  const toggleCollapse = (id: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Map item positions to calculate SVG dependency curves
  const itemRowIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    flattenedRows.forEach((row, index) => {
      map.set(row.item.id, index);
    });
    return map;
  }, [flattenedRows]);

  // Generate SVG paths for visible dependencies
  const dependencyLines = useMemo(() => {
    const lines: Array<{
      id: string;
      d: string;
    }> = [];

    for (const dep of dependencies) {
      const predRowIdx = itemRowIndexMap.get(dep.predecessor_id);
      const succRowIdx = itemRowIndexMap.get(dep.successor_id);

      if (predRowIdx === undefined || succRowIdx === undefined) continue;

      const predItem = items.find((i) => i.id === dep.predecessor_id);
      const succItem = items.find((i) => i.id === dep.successor_id);

      if (
        !predItem ||
        !succItem ||
        !predItem.start_date ||
        !predItem.end_date ||
        !succItem.start_date ||
        !succItem.end_date
      ) {
        continue;
      }

      try {
        const predGeom = computeTaskBarGeometry(
          predItem.start_date,
          predItem.end_date,
          timelineStartDayIndex,
          DAY_WIDTH_PX
        );
        const succGeom = computeTaskBarGeometry(
          succItem.start_date,
          succItem.end_date,
          timelineStartDayIndex,
          DAY_WIDTH_PX
        );

        const x1 = predGeom.leftPx + predGeom.widthPx;
        const y1 = predRowIdx * ROW_HEIGHT_PX + ROW_HEIGHT_PX / 2;

        const x2 = succGeom.leftPx;
        const y2 = succRowIdx * ROW_HEIGHT_PX + ROW_HEIGHT_PX / 2;

        const dx = Math.max(16, (x2 - x1) / 2);
        const d = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;

        lines.push({
          id: `${dep.predecessor_id}-${dep.successor_id}`,
          d,
        });
      } catch {
        // ignore date parse errors
      }
    }

    return lines;
  }, [dependencies, itemRowIndexMap, items, timelineStartDayIndex]);

  return (
    <div className="flex flex-col rounded-2xl border border-border bg-surface shadow-sm overflow-hidden">
      {/* Top Controls Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface-hover/30 px-5 py-3 text-xs">
        <div className="flex items-center gap-2">
          <div className="flex rounded-xl border border-border bg-background p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('gantt')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition-colors ${
                viewMode === 'gantt'
                  ? 'bg-accent text-accent-foreground shadow-sm'
                  : 'text-muted hover:text-foreground'
              }`}
            >
              <Calendar size={13} />
              <span>Gantt Chart</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition-colors ${
                viewMode === 'list'
                  ? 'bg-accent text-accent-foreground shadow-sm'
                  : 'text-muted hover:text-foreground'
              }`}
            >
              <List size={13} />
              <span>Daftar Hierarki</span>
            </button>
          </div>

          <label className="hidden sm:flex items-center gap-1.5 text-muted cursor-pointer ml-3">
            <input
              type="checkbox"
              checked={showOfficialStages}
              onChange={(e) => setShowOfficialStages(e.target.checked)}
              className="rounded accent-accent"
            />
            <span>Tampilkan Tahap Resmi Katalog</span>
          </label>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-muted">
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-emerald-500"></span> Selesai
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-accent"></span> Proses
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-slate-400"></span> Todo
          </span>
          <span className="flex items-center gap-1">
            <Flag size={11} className="text-amber-500" /> Deadline
          </span>
        </div>
      </div>

      {/* Main Content Area */}
      {items.length === 0 ? (
        <div className="py-16 text-center text-xs text-muted space-y-2">
          <FolderTree className="h-8 w-8 mx-auto text-muted/50" />
          <div className="font-semibold text-foreground text-sm">Belum Ada Proyek Kerja</div>
          <p>
            Pilih atau tambahkan kompetisi ke workspace ini untuk memulai penjadwalan dan pembagian tugas tim.
          </p>
        </div>
      ) : viewMode === 'list' ? (
        /* Accessible List View */
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border bg-surface-hover/50 text-[11px] font-semibold text-muted">
                <th className="p-3">Item & Hierarki</th>
                <th className="p-3">Penerima Tugas</th>
                <th className="p-3">Jadwal Mulai - Selesai</th>
                <th className="p-3">Target Selesai</th>
                <th className="p-3">Status & Progres</th>
                {canEdit && <th className="p-3 text-right">Aksi</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border bg-background">
              {flattenedRows.map(({ item, depth, isProject, isSummary, hasChildren, isExpanded }) => {
                const assignee = item.assignee_id ? memberMap.get(item.assignee_id) : null;

                return (
                  <tr key={item.id} className="hover:bg-surface-hover/30 group">
                    <td className="p-3">
                      <div
                        className="flex items-center gap-2"
                        style={{ paddingLeft: `${depth * 20}px` }}
                      >
                        {hasChildren ? (
                          <button
                            type="button"
                            onClick={() => toggleCollapse(item.id)}
                            className="rounded p-0.5 text-muted hover:text-foreground hover:bg-surface-hover"
                          >
                            {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                          </button>
                        ) : (
                          <span className="w-4" />
                        )}

                        <span
                          className={`font-semibold ${
                            isProject
                              ? 'text-foreground text-sm'
                              : isSummary
                                ? 'text-foreground font-medium'
                                : 'text-foreground/90 font-normal'
                          }`}
                        >
                          {isProject ? `📁 ${item.title}` : isSummary ? `📂 ${item.title}` : `• ${item.title}`}
                        </span>

                        {item.waiting_on_predecessor && (
                          <span
                            title="Menunggu tugas pendahulu selesai"
                            className="flex items-center gap-0.5 rounded bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-500"
                          >
                            <Clock size={10} />
                            <span>Menunggu</span>
                          </span>
                        )}
                        {item.deadline_exceeded && (
                          <span
                            title="Target deadline terlewati!"
                            className="flex items-center gap-0.5 rounded bg-rose-500/10 px-1.5 py-0.5 text-[10px] text-rose-500"
                          >
                            <AlertTriangle size={10} />
                            <span>Terlewat</span>
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="p-3 text-muted">
                      {assignee ? (
                        <div className="flex items-center gap-1.5">
                          {assignee.avatar_url ? (
                            <img
                              src={assignee.avatar_url}
                              alt=""
                              className="h-5 w-5 rounded-full object-cover"
                            />
                          ) : (
                            <div className="h-5 w-5 rounded-full bg-accent/20 flex items-center justify-center font-bold text-accent text-[9px]">
                              {(assignee.full_name || 'U')[0].toUpperCase()}
                            </div>
                          )}
                          <span className="text-foreground">{assignee.full_name}</span>
                        </div>
                      ) : (
                        <span className="text-muted/60 italic">Belum ditugaskan</span>
                      )}
                    </td>

                    <td className="p-3 font-mono text-[11px] text-foreground">
                      {item.start_date && item.end_date ? (
                        <span>
                          {item.start_date} s/d {item.end_date}
                        </span>
                      ) : (
                        <span className="text-muted/60 font-sans italic">Belum dijadwalkan</span>
                      )}
                    </td>

                    <td className="p-3 font-mono text-[11px] text-muted">
                      {item.target_deadline || '-'}
                    </td>

                    <td className="p-3">
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10px] font-semibold capitalize ${
                            item.status === 'done'
                              ? 'bg-emerald-500/10 text-emerald-500'
                              : item.status === 'in_progress'
                                ? 'bg-accent/10 text-accent'
                                : 'bg-surface-hover text-muted'
                          }`}
                        >
                          {item.status}
                        </span>
                        <span className="font-mono text-[11px] font-bold text-foreground">
                          {item.progress}%
                        </span>
                      </div>
                    </td>

                    {canEdit && (
                      <td className="p-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onCreateSubtask(item)}
                            title="Tambah Sub-Tugas"
                            className="rounded-lg p-1 text-muted hover:bg-surface-hover hover:text-accent transition-colors"
                          >
                            <Plus size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditItem(item)}
                            title="Edit"
                            className="rounded-lg p-1 text-muted hover:bg-surface-hover hover:text-foreground transition-colors"
                          >
                            <Edit2 size={13} />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        /* Gantt Chart View */
        <div className="flex flex-1 min-h-[450px] relative">
          {/* Left Column: Fixed Hierarchy Tree Table */}
          <div className="w-80 shrink-0 border-r border-border bg-surface z-20 shadow-[2px_0_8px_rgba(0,0,0,0.03)] flex flex-col">
            {/* Header */}
            <div className="h-12 border-b border-border bg-surface-hover/50 px-4 flex items-center font-semibold text-xs text-muted">
              Daftar Tugas & Proyek
            </div>

            {/* Rows */}
            <div className="divide-y divide-border/60">
              {flattenedRows.map(({ item, depth, isProject, isSummary, hasChildren, isExpanded }) => {
                const assignee = item.assignee_id ? memberMap.get(item.assignee_id) : null;

                return (
                  <div
                    key={item.id}
                    style={{ height: `${ROW_HEIGHT_PX}px` }}
                    className="flex items-center justify-between px-3 text-xs hover:bg-surface-hover/40 transition-colors group"
                  >
                    <div
                      className="flex items-center gap-1.5 min-w-0"
                      style={{ paddingLeft: `${depth * 14}px` }}
                    >
                      {hasChildren ? (
                        <button
                          type="button"
                          onClick={() => toggleCollapse(item.id)}
                          className="rounded p-0.5 text-muted hover:text-foreground"
                        >
                          {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                        </button>
                      ) : (
                        <span className="w-3" />
                      )}

                      <span
                        title={item.title}
                        className={`truncate ${
                          isProject
                            ? 'font-bold text-foreground text-xs'
                            : isSummary
                              ? 'font-semibold text-foreground'
                              : 'text-foreground/90 font-normal'
                        }`}
                      >
                        {item.title}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 ml-2">
                      <span className="text-[10px] font-mono font-bold text-muted">
                        {item.progress}%
                      </span>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => onEditItem(item)}
                          className="opacity-0 group-hover:opacity-100 rounded p-1 text-muted hover:text-foreground hover:bg-surface-hover transition-opacity"
                        >
                          <Edit2 size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Column: Horizontally Scrollable Timeline Grid */}
          <div
            ref={chartScrollRef}
            className="flex-1 overflow-x-auto overflow-y-hidden bg-background relative"
          >
            <div
              style={{ width: `${totalDays * DAY_WIDTH_PX}px` }}
              className="relative min-h-full"
            >
              {/* Day Header */}
              <div className="h-12 border-b border-border bg-surface-hover/30 flex sticky top-0 z-10">
                {calendarDays.map((d) => (
                  <div
                    key={d.dayIndex}
                    style={{ width: `${DAY_WIDTH_PX}px` }}
                    className={`shrink-0 flex flex-col items-center justify-center border-r border-border/50 text-[10px] ${
                      d.isToday
                        ? 'bg-accent/15 font-bold text-accent'
                        : d.isWeekend
                          ? 'bg-surface-hover/40 text-muted/60'
                          : 'text-muted'
                    }`}
                  >
                    <span className="text-[9px] uppercase leading-none">{d.monthName}</span>
                    <span className="leading-tight mt-0.5 font-mono">{d.dayNumber}</span>
                  </div>
                ))}
              </div>

              {/* Vertical Day Grid Lines & Today Marker */}
              <div className="absolute inset-0 top-12 pointer-events-none flex">
                {calendarDays.map((d) => (
                  <div
                    key={d.dayIndex}
                    style={{ width: `${DAY_WIDTH_PX}px` }}
                    className={`shrink-0 border-r border-border/30 h-full ${
                      d.isToday ? 'bg-accent/5' : d.isWeekend ? 'bg-surface-hover/20' : ''
                    }`}
                  />
                ))}

                {/* Today Red Line Marker */}
                <div
                  style={{
                    left: `${(todayDayIndex - timelineStartDayIndex) * DAY_WIDTH_PX + DAY_WIDTH_PX / 2}px`,
                  }}
                  className="absolute top-0 bottom-0 w-0.5 bg-rose-500 z-10 pointer-events-none"
                >
                  <div className="absolute -top-1.5 -left-1.5 h-3 w-3 rounded-full bg-rose-500 ring-2 ring-background" />
                </div>
              </div>

              {/* SVG Dependency Lines */}
              <svg
                className="absolute inset-0 top-12 pointer-events-none z-10"
                style={{ width: `${totalDays * DAY_WIDTH_PX}px`, height: `${flattenedRows.length * ROW_HEIGHT_PX}px` }}
              >
                <defs>
                  <marker
                    id="arrowhead"
                    markerWidth="6"
                    markerHeight="6"
                    refX="5"
                    refY="3"
                    orient="auto"
                  >
                    <polygon points="0 0, 6 3, 0 6" fill="var(--color-accent, #6366f1)" />
                  </marker>
                </defs>
                {dependencyLines.map((line) => (
                  <path
                    key={line.id}
                    d={line.d}
                    fill="none"
                    stroke="var(--color-accent, #6366f1)"
                    strokeWidth="1.5"
                    strokeDasharray="3 3"
                    markerEnd="url(#arrowhead)"
                  />
                ))}
              </svg>

              {/* Timeline Rows */}
              <div className="relative z-0">
                {flattenedRows.map(({ item, isProject, isSummary }) => {
                  let barGeom: { leftPx: number; widthPx: number } | null = null;
                  let deadlineLeftPx: number | null = null;

                  if (item.start_date && item.end_date) {
                    try {
                      barGeom = computeTaskBarGeometry(
                        item.start_date,
                        item.end_date,
                        timelineStartDayIndex,
                        DAY_WIDTH_PX
                      );
                    } catch {
                      // ignore
                    }
                  }

                  if (item.target_deadline) {
                    try {
                      const deadIdx = calendarDayIndex(item.target_deadline);
                      deadlineLeftPx = (deadIdx - timelineStartDayIndex) * DAY_WIDTH_PX;
                    } catch {
                      // ignore
                    }
                  }

                  return (
                    <div
                      key={item.id}
                      style={{ height: `${ROW_HEIGHT_PX}px` }}
                      className="relative border-b border-border/30 flex items-center group hover:bg-surface-hover/10"
                    >
                      {/* Gantt Bar */}
                      {barGeom ? (
                        <div
                          style={{
                            left: `${barGeom.leftPx}px`,
                            width: `${barGeom.widthPx}px`,
                          }}
                          onClick={() => canEdit && onEditItem(item)}
                          className={`absolute h-6 rounded-lg cursor-pointer transition-transform hover:scale-[1.01] shadow-sm flex items-center px-2 overflow-hidden ${
                            isProject
                              ? 'bg-foreground/80 text-background font-bold text-[11px]'
                              : isSummary
                                ? 'bg-surface-hover border border-foreground/30 text-foreground font-semibold text-[11px]'
                                : item.status === 'done'
                                  ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-600 dark:text-emerald-400 font-medium text-[11px]'
                                  : item.status === 'in_progress'
                                    ? 'bg-accent/20 border border-accent/40 text-accent font-medium text-[11px]'
                                    : 'bg-slate-400/20 border border-slate-400/40 text-slate-600 dark:text-slate-400 font-medium text-[11px]'
                          }`}
                        >
                          {/* Inner Progress Fill Bar */}
                          {!isSummary && (
                            <div
                              style={{ width: `${item.progress}%` }}
                              className={`absolute inset-y-0 left-0 -z-10 opacity-30 ${
                                item.status === 'done'
                                  ? 'bg-emerald-500'
                                  : item.status === 'in_progress'
                                    ? 'bg-accent'
                                    : 'bg-slate-400'
                              }`}
                            />
                          )}

                          <span className="truncate drop-shadow-sm">
                            {item.title} ({item.progress}%)
                          </span>
                        </div>
                      ) : (
                        <div className="absolute left-4 text-[10px] text-muted/60 italic">
                          Belum dijadwalkan
                        </div>
                      )}

                      {/* Target Deadline Marker */}
                      {deadlineLeftPx !== null && (
                        <div
                          style={{ left: `${deadlineLeftPx + DAY_WIDTH_PX / 2}px` }}
                          title={`Target Deadline: ${item.target_deadline}`}
                          className="absolute -top-1 flex flex-col items-center z-10 cursor-pointer pointer-events-auto"
                        >
                          <Flag
                            size={14}
                            className={`${
                              item.deadline_exceeded ? 'text-rose-500 animate-pulse' : 'text-amber-500'
                            }`}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
