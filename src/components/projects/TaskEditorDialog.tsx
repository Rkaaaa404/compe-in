'use client';

import { useState, useEffect, useRef } from 'react';
import {
  X,
  Check,
  AlertTriangle,
  Calendar,
  User as UserIcon,
  FolderTree,
  Link as LinkIcon,
  Trash2,
  PackagePlus,
  Loader2,
  Clock,
  ArrowRight,
} from 'lucide-react';
import type {
  WorkItem,
  WorkspaceMember,
  WorkDependency,
  WorkspaceCommand,
  WorkspaceChangeResult,
  WorkStatus,
} from '@/types/project-management';

interface TaskEditorDialogProps {
  isOpen: boolean;
  workspaceId: string;
  workspaceRevision: number;
  mode: 'create' | 'edit';
  item: WorkItem | null; // target item for edit, or parent item for create
  allItems: WorkItem[];
  allMembers: WorkspaceMember[];
  allDependencies: WorkDependency[];
  onClose: () => void;
  onPreviewRequested: (command: WorkspaceCommand, result: WorkspaceChangeResult) => void;
  onDirectCommit: (command: WorkspaceCommand) => Promise<void>;
}

export function TaskEditorDialog({
  isOpen,
  workspaceId,
  workspaceRevision,
  mode,
  item,
  allItems,
  allMembers,
  allDependencies,
  onClose,
  onPreviewRequested,
  onDirectCommit,
}: TaskEditorDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [parentId, setParentId] = useState<string>('');
  const [assigneeId, setAssigneeId] = useState<string>('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [targetDeadline, setTargetDeadline] = useState('');
  const [status, setStatus] = useState<WorkStatus>('todo');
  const [progress, setProgress] = useState<number>(0);

  // Wrap group state
  const [isWrapping, setIsWrapping] = useState(false);
  const [wrapTitle, setWrapTitle] = useState('');

  // Dependency add state
  const [selectedPredId, setSelectedPredId] = useState('');
  const [selectedSuccId, setSelectedSuccId] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Determine if item is summary task or project root
  const isSummary =
    mode === 'edit' &&
    item !== null &&
    (item.kind === 'project' || allItems.some((c) => c.parent_id === item.id));

  // Determine project ID of current item
  const currentProjectId =
    mode === 'create'
      ? item?.kind === 'project'
        ? item.id
        : item?.project_id || ''
      : item?.kind === 'project'
        ? item.id
        : item?.project_id || '';

  // Eligible parent options (within same project, not self or descendants)
  const eligibleParents = allItems.filter((cand) => {
    if (cand.workspace_id !== workspaceId) return false;
    if (cand.id !== currentProjectId && cand.project_id !== currentProjectId) return false;
    if (mode === 'edit' && item) {
      if (cand.id === item.id) return false;
      // Cannot be descendant
      let p: WorkItem | undefined = cand;
      while (p) {
        if (p.parent_id === item.id) return false;
        p = allItems.find((x) => x.id === p?.parent_id);
      }
    }
    return true;
  });

  // Eligible assignees (editors/owners in this workspace)
  const eligibleAssignees = allMembers.filter(
    (m) => m.workspace_id === workspaceId && (m.role === 'editor' || m.role === 'owner')
  );

  // Existing dependencies for this item
  const currentPredecessors =
    mode === 'edit' && item
      ? allDependencies
          .filter((d) => d.successor_id === item.id)
          .map((d) => allItems.find((i) => i.id === d.predecessor_id))
          .filter((i): i is WorkItem => !!i)
      : [];

  const currentSuccessors =
    mode === 'edit' && item
      ? allDependencies
          .filter((d) => d.predecessor_id === item.id)
          .map((d) => allItems.find((i) => i.id === d.successor_id))
          .filter((i): i is WorkItem => !!i)
      : [];

  // Reset form when item changes or modal opens
  useEffect(() => {
    if (isOpen) {
      setErrorMsg(null);
      setIsWrapping(false);
      setWrapTitle('');
      setSelectedPredId('');
      setSelectedSuccId('');

      if (mode === 'edit' && item) {
        setTitle(item.title);
        setDescription(item.description || '');
        setParentId(item.parent_id || '');
        setAssigneeId(item.assignee_id || '');
        setStartDate(item.start_date || '');
        setEndDate(item.end_date || '');
        setTargetDeadline(item.target_deadline || '');
        setStatus(item.status || 'todo');
        setProgress(item.progress || 0);
      } else if (mode === 'create') {
        setTitle('');
        setDescription('');
        setParentId(item ? item.id : '');
        setAssigneeId('');
        setStartDate('');
        setEndDate('');
        setTargetDeadline('');
        setStatus('todo');
        setProgress(0);
      }
    }
  }, [isOpen, mode, item]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  // Status & Progress synchronization handlers
  const handleStatusChange = (newStatus: WorkStatus) => {
    setStatus(newStatus);
    if (newStatus === 'todo') {
      setProgress(0);
    } else if (newStatus === 'done') {
      setProgress(100);
    } else if (newStatus === 'in_progress' && progress === 100) {
      setProgress(50);
    }
  };

  const handleProgressChange = (newProgress: number) => {
    setProgress(newProgress);
    if (newProgress === 0) {
      setStatus('todo');
    } else if (newProgress === 100) {
      setStatus('done');
    } else {
      setStatus('in_progress');
    }
  };

  // Main save action
  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setErrorMsg('Judul tugas wajib diisi');
      return;
    }

    if ((startDate && !endDate) || (!startDate && endDate)) {
      setErrorMsg('Tanggal mulai dan selesai harus keduanya diisi atau keduanya kosong');
      return;
    }

    if (startDate && endDate && endDate < startDate) {
      setErrorMsg('Tanggal selesai tidak boleh sebelum tanggal mulai');
      return;
    }

    setIsSubmitting(true);

    try {
      let command: WorkspaceCommand;

      if (mode === 'create') {
        const newItemId = crypto.randomUUID();
        command = {
          type: 'create_task',
          item_id: newItemId,
          parent_id: parentId,
          title: trimmedTitle,
          description: description.trim() || null,
          assignee_id: assigneeId || null,
          start_date: startDate || null,
          end_date: endDate || null,
          target_deadline: targetDeadline || null,
        };
      } else {
        if (!item) return;

        // If parent changed, handle reparent
        if (item.kind === 'task' && parentId !== (item.parent_id || '')) {
          const reparentCmd: WorkspaceCommand = {
            type: 'reparent_task',
            item_id: item.id,
            parent_id: parentId,
          };
          await onDirectCommit(reparentCmd);
        }

        command = {
          type: 'update_item',
          item_id: item.id,
          patch: isSummary
            ? {
                title: trimmedTitle,
                description: description.trim() || null,
                assignee_id: assigneeId || null,
                target_deadline: targetDeadline || null,
              }
            : {
                title: trimmedTitle,
                description: description.trim() || null,
                assignee_id: assigneeId || null,
                start_date: startDate || null,
                end_date: endDate || null,
                target_deadline: targetDeadline || null,
                status,
                progress,
              },
        };
      }

      // Execute preview via API to inspect shifted dates
      const res = await fetch(`/api/workspaces/${workspaceId}/changes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          expected_revision: workspaceRevision,
          command,
          preview: true,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Gagal memvalidasi perubahan');
      }

      const previewResult: WorkspaceChangeResult = data.result;

      // If changes shift other tasks or have warnings, trigger confirmation dialog
      if (
        previewResult.changes.shifted.length > 0 ||
        previewResult.warnings.length > 0 ||
        previewResult.changes.converted_summary_ids.length > 0
      ) {
        onPreviewRequested(command, previewResult);
      } else {
        // Direct commit if no side-effects
        await onDirectCommit(command);
        onClose();
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Terjadi kesalahan');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Wrap in group action
  const handleWrapTask = async () => {
    if (!item) return;
    const trimmed = wrapTitle.trim();
    if (!trimmed) {
      setErrorMsg('Judul kelompok pembungkus wajib diisi');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const groupId = crypto.randomUUID();
      const command: WorkspaceCommand = {
        type: 'wrap_task',
        item_id: item.id,
        group_id: groupId,
        title: trimmed,
      };

      await onDirectCommit(command);
      onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membungkus tugas');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Add dependency action
  const handleAddDependency = async (type: 'pred' | 'succ') => {
    if (!item) return;
    const otherId = type === 'pred' ? selectedPredId : selectedSuccId;
    if (!otherId) return;

    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const command: WorkspaceCommand = {
        type: 'add_dependency',
        predecessor_id: type === 'pred' ? otherId : item.id,
        successor_id: type === 'pred' ? item.id : otherId,
      };

      // Preview first
      const res = await fetch(`/api/workspaces/${workspaceId}/changes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          expected_revision: workspaceRevision,
          command,
          preview: true,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Gagal menambahkan dependensi');
      }

      const previewResult: WorkspaceChangeResult = data.result;
      if (previewResult.changes.shifted.length > 0 || previewResult.warnings.length > 0) {
        onPreviewRequested(command, previewResult);
      } else {
        await onDirectCommit(command);
        if (type === 'pred') setSelectedPredId('');
        else setSelectedSuccId('');
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menambahkan dependensi');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Remove dependency action
  const handleRemoveDependency = async (predecessorId: string, successorId: string) => {
    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const command: WorkspaceCommand = {
        type: 'remove_dependency',
        predecessor_id: predecessorId,
        successor_id: successorId,
      };

      await onDirectCommit(command);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus dependensi');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Delete item action
  const handleDeleteItem = async () => {
    if (!item) return;
    const confirmed = window.confirm(
      `Hapus "${item.title}"? Semua sub-tugas dan link dependensi terkait akan ikut dihapus.`
    );
    if (!confirmed) return;

    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const command: WorkspaceCommand = {
        type: 'delete_item',
        item_id: item.id,
      };

      await onDirectCommit(command);
      onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus item');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      onCancel={(e) => {
        e.preventDefault();
        if (!isSubmitting) onClose();
      }}
      className="fixed inset-0 z-50 m-auto w-full max-w-xl rounded-2xl border border-border bg-surface p-0 text-foreground shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-sm"
    >
      <form onSubmit={handleSave} className="flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-foreground">
              {mode === 'create'
                ? 'Tambah Sub-Tugas Baru'
                : isSummary
                  ? item?.kind === 'project'
                    ? 'Edit Proyek Kompetisi'
                    : 'Edit Kelompok Tugas'
                  : 'Edit Tugas'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="rounded-lg p-1 text-muted hover:bg-surface-hover hover:text-foreground transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Error message */}
        {errorMsg && (
          <div className="mx-6 mt-4 flex items-center gap-2 rounded-xl border border-rose-500/20 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-500">
            <AlertTriangle size={15} className="shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Body Form */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4 text-xs">
          {/* Title */}
          <div className="space-y-1">
            <label className="font-semibold text-foreground">Judul *</label>
            <input
              type="text"
              required
              maxLength={200}
              placeholder="Contoh: Riset arsitektur dan dataset"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted focus:border-accent focus:outline-none"
            />
          </div>

          {/* Parent selection (for tasks only) */}
          {mode === 'create' || (item && item.kind === 'task') ? (
            <div className="space-y-1">
              <label className="font-semibold text-foreground flex items-center gap-1.5">
                <FolderTree size={13} className="text-accent" />
                <span>Induk Tugas / Proyek</span>
              </label>
              <select
                value={parentId}
                onChange={(e) => setParentId(e.target.value)}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-accent focus:outline-none"
              >
                {eligibleParents.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.kind === 'project' ? `📁 [Proyek] ${p.title}` : `📂 ${p.title}`}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          {/* Description */}
          <div className="space-y-1">
            <label className="font-semibold text-foreground">Deskripsi / Rincian</label>
            <textarea
              rows={2}
              maxLength={10000}
              placeholder="Rincian checklist, kriteria selesai, tautan repo..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted focus:border-accent focus:outline-none resize-none"
            />
          </div>

          {/* Assignee & Target Deadline Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="font-semibold text-foreground flex items-center gap-1.5">
                <UserIcon size={13} className="text-accent" />
                <span>Penerima Tugas</span>
              </label>
              <select
                value={assigneeId}
                onChange={(e) => setAssigneeId(e.target.value)}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-accent focus:outline-none"
              >
                <option value="">Belum Ditugaskan</option>
                {eligibleAssignees.map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {m.full_name || m.user_id} ({m.role})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-foreground flex items-center gap-1.5">
                <Clock size={13} className="text-accent" />
                <span>Target Selesai (Deadline Tetap)</span>
              </label>
              <input
                type="date"
                value={targetDeadline}
                onChange={(e) => setTargetDeadline(e.target.value)}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-accent focus:outline-none"
              />
            </div>
          </div>

          {/* Dates, Status & Progress */}
          {isSummary ? (
            <div className="rounded-xl border border-border/80 bg-background/60 p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-foreground">Jadwal & Progres Teragregasi</span>
                <span className="rounded-md bg-accent/10 px-2 py-0.5 text-[10px] font-medium text-accent">
                  {item?.leaf_count || 0} sub-tugas leaf
                </span>
              </div>
              <p className="text-[11px] text-muted">
                Tanggal, status, dan progres pada kelompok/proyek ini diturunkan langsung dari seluruh sub-tugas leaf di bawahnya.
              </p>
              <div className="grid grid-cols-3 gap-2 pt-1 font-mono text-[11px]">
                <div>
                  <span className="text-muted block text-[10px]">Rentang:</span>
                  <span className="font-semibold text-foreground">
                    {item?.start_date && item?.end_date
                      ? `${item.start_date} s/d ${item.end_date}`
                      : 'Belum dijadwalkan'}
                  </span>
                </div>
                <div>
                  <span className="text-muted block text-[10px]">Status:</span>
                  <span className="font-semibold text-foreground capitalize">
                    {item?.status || 'todo'}
                  </span>
                </div>
                <div>
                  <span className="text-muted block text-[10px]">Progres:</span>
                  <span className="font-semibold text-accent">{item?.progress || 0}%</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3 rounded-xl border border-border p-3.5 bg-background/40">
              <span className="font-semibold text-foreground block">
                Jadwal Kerja Kalender (Inklusif)
              </span>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] text-muted">Tanggal Mulai</label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-accent focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-muted">Tanggal Selesai</label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-accent focus:outline-none"
                  />
                </div>
              </div>

              {/* Status and Progress Slider */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="space-y-1">
                  <label className="text-[11px] text-muted font-medium">Status Tugas</label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['todo', 'in_progress', 'done'] as WorkStatus[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => handleStatusChange(st)}
                        className={`rounded-lg py-1.5 text-center text-[11px] font-semibold transition-colors ${
                          status === st
                            ? 'bg-accent text-accent-foreground shadow-sm'
                            : 'border border-border bg-background text-muted hover:text-foreground'
                        }`}
                      >
                        {st === 'todo' ? 'Todo' : st === 'in_progress' ? 'Proses' : 'Selesai'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-muted font-medium">Persentase Progres</span>
                    <span className="font-bold text-accent">{progress}%</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={progress}
                    onChange={(e) => handleProgressChange(Number(e.target.value))}
                    className="w-full accent-accent cursor-pointer"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Dependencies Section (Edit mode only) */}
          {mode === 'edit' && item && (
            <div className="space-y-3 pt-2 border-t border-border">
              <h3 className="font-semibold text-foreground flex items-center gap-1.5">
                <LinkIcon size={14} className="text-accent" />
                <span>Dependensi (Finish-to-Start)</span>
              </h3>

              {/* Predecessors list */}
              <div className="space-y-1.5">
                <span className="text-[11px] text-muted font-medium block">
                  Tugas Pendahulu (Tugas ini menunggu):
                </span>
                {currentPredecessors.length === 0 ? (
                  <div className="text-[11px] text-muted italic">Tidak ada pendahulu</div>
                ) : (
                  <div className="space-y-1">
                    {currentPredecessors.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px]"
                      >
                        <span className="font-medium text-foreground">{p.title}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveDependency(p.id, item.id)}
                          className="text-rose-500 hover:text-rose-600 transition-colors"
                        >
                          Hapus Link
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* Add predecessor select */}
                <div className="flex items-center gap-2 pt-1">
                  <select
                    value={selectedPredId}
                    onChange={(e) => setSelectedPredId(e.target.value)}
                    className="flex-1 rounded-xl border border-border bg-background px-2.5 py-1.5 text-[11px] text-foreground focus:border-accent focus:outline-none"
                  >
                    <option value="">Pilih tugas pendahulu...</option>
                    {allItems
                      .filter(
                        (i) =>
                          i.workspace_id === workspaceId &&
                          i.id !== item.id &&
                          !currentPredecessors.some((p) => p.id === i.id)
                      )
                      .map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.title}
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => handleAddDependency('pred')}
                    disabled={!selectedPredId || isSubmitting}
                    className="rounded-xl border border-accent/40 bg-accent/10 px-3 py-1.5 text-[11px] font-semibold text-accent hover:bg-accent/20 transition-colors disabled:opacity-40"
                  >
                    Tambah
                  </button>
                </div>
              </div>

              {/* Successors list */}
              <div className="space-y-1.5 pt-2">
                <span className="text-[11px] text-muted font-medium block">
                  Tugas Penerus (Menunggu tugas ini selesai):
                </span>
                {currentSuccessors.length === 0 ? (
                  <div className="text-[11px] text-muted italic">Tidak ada penerus</div>
                ) : (
                  <div className="space-y-1">
                    {currentSuccessors.map((s) => (
                      <div
                        key={s.id}
                        className="flex items-center justify-between rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px]"
                      >
                        <span className="font-medium text-foreground">{s.title}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveDependency(item.id, s.id)}
                          className="text-rose-500 hover:text-rose-600 transition-colors"
                        >
                          Hapus Link
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* Add successor select */}
                <div className="flex items-center gap-2 pt-1">
                  <select
                    value={selectedSuccId}
                    onChange={(e) => setSelectedSuccId(e.target.value)}
                    className="flex-1 rounded-xl border border-border bg-background px-2.5 py-1.5 text-[11px] text-foreground focus:border-accent focus:outline-none"
                  >
                    <option value="">Pilih tugas penerus...</option>
                    {allItems
                      .filter(
                        (i) =>
                          i.workspace_id === workspaceId &&
                          i.id !== item.id &&
                          !currentSuccessors.some((s) => s.id === i.id)
                      )
                      .map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.title}
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => handleAddDependency('succ')}
                    disabled={!selectedSuccId || isSubmitting}
                    className="rounded-xl border border-accent/40 bg-accent/10 px-3 py-1.5 text-[11px] font-semibold text-accent hover:bg-accent/20 transition-colors disabled:opacity-40"
                  >
                    Tambah
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Wrap task in group (Edit leaf task only) */}
          {mode === 'edit' && item && item.kind === 'task' && !isSummary && (
            <div className="pt-2 border-t border-border">
              {!isWrapping ? (
                <button
                  type="button"
                  onClick={() => setIsWrapping(true)}
                  className="flex items-center gap-1.5 text-xs font-semibold text-accent hover:underline"
                >
                  <PackagePlus size={14} />
                  <span>Bungkus tugas ini dalam kelompok (wrap task)</span>
                </button>
              ) : (
                <div className="rounded-xl border border-border bg-surface-hover/30 p-3 space-y-2">
                  <span className="font-semibold text-foreground block">
                    Bungkus dalam Kelompok Baru
                  </span>
                  <p className="text-[11px] text-muted">
                    Membuat kelompok baru di posisi tugas ini dan memindahkan tugas ini menjadi sub-tugas di dalamnya. Jadwal dan dependensi tugas tetap dipertahankan.
                  </p>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder="Nama kelompok baru..."
                      value={wrapTitle}
                      onChange={(e) => setWrapTitle(e.target.value)}
                      className="flex-1 rounded-xl border border-border bg-background px-3 py-1.5 text-xs text-foreground focus:border-accent focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleWrapTask}
                      disabled={isSubmitting || !wrapTitle.trim()}
                      className="rounded-xl bg-accent px-3 py-1.5 text-xs font-semibold text-accent-foreground hover:bg-accent-hover transition-colors disabled:opacity-50"
                    >
                      Bungkus
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsWrapping(false)}
                      className="rounded-xl border border-border px-3 py-1.5 text-xs font-medium text-muted hover:bg-surface-hover transition-colors"
                    >
                      Batal
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between border-t border-border px-6 py-3.5 bg-surface-hover/20">
          <div>
            {mode === 'edit' && item && (
              <button
                type="button"
                onClick={handleDeleteItem}
                disabled={isSubmitting}
                className="flex items-center gap-1.5 rounded-xl border border-rose-500/20 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-500 hover:bg-rose-500/20 transition-colors disabled:opacity-50"
              >
                <Trash2 size={13} />
                <span>Hapus Item</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="rounded-xl border border-border px-4 py-2 text-xs font-medium text-muted hover:bg-surface-hover hover:text-foreground transition-colors disabled:opacity-50"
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
              <span>{mode === 'create' ? 'Tambah Tugas' : 'Simpan Perubahan'}</span>
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
