'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  FolderKanban,
  Trophy,
  Plus,
  Settings,
  Users,
  Search,
  RefreshCw,
  FolderTree,
  Share2,
  Calendar,
  AlertTriangle,
  Loader2,
  ArrowRight,
  Sparkles,
} from 'lucide-react';
import type {
  ProjectOverview,
  Workspace,
  WorkItem,
  WorkspaceCommand,
  WorkspaceChangeResult,
  WorkStatus,
} from '@/types/project-management';
import { ProjectGanttTimeline } from './ProjectGanttTimeline';
import { TaskEditorDialog } from './TaskEditorDialog';
import { SchedulePreviewDialog } from './SchedulePreviewDialog';
import { WorkspaceSettingsDialog } from '@/components/workspaces/WorkspaceSettingsDialog';

interface ProjectOverviewClientProps {
  initialOverview: ProjectOverview;
  registrationPanel?: React.ReactNode;
  initialWorkspaceId?: string;
}

export function ProjectOverviewClient({
  initialOverview,
  registrationPanel,
  initialWorkspaceId,
}: ProjectOverviewClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  // Top-level tab: 'projects' | 'registrations'
  const [activeTab, setActiveTab] = useState<'projects' | 'registrations'>('projects');

  // Overview data state
  const [overview, setOverview] = useState<ProjectOverview>(initialOverview);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Filters from URL searchParams
  const filterWorkspaceId = searchParams.get('workspace_id') || initialWorkspaceId || '';
  const filterProjectId = searchParams.get('project_id') || '';
  const filterAssignee = searchParams.get('assignee') || '';
  const filterStatus = (searchParams.get('status') as WorkStatus) || '';

  // Dialog states
  const [isTaskEditorOpen, setIsTaskEditorOpen] = useState(false);
  const [taskEditorMode, setTaskEditorMode] = useState<'create' | 'edit'>('create');
  const [targetItem, setTargetItem] = useState<WorkItem | null>(null);

  const [previewResult, setPreviewResult] = useState<WorkspaceChangeResult | null>(null);
  const [pendingCommand, setPendingCommand] = useState<WorkspaceCommand | null>(null);
  const [isSchedulePreviewOpen, setIsSchedulePreviewOpen] = useState(false);
  const [isApplyingChange, setIsApplyingChange] = useState(false);

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isCreateTeamOpen, setIsCreateTeamOpen] = useState(false);
  const [newTeamName, setNewTeamName] = useState('');
  const [isCreatingTeam, setIsCreatingTeam] = useState(false);

  // Add competition project dialog
  const [isAddProjectOpen, setIsAddProjectOpen] = useState(false);
  const [compSearchQuery, setCompSearchQuery] = useState('');
  const [compSearchResults, setCompSearchResults] = useState<Array<{ id: string; name: string }>>([]);
  const [isSearchingComp, setIsSearchingComp] = useState(false);
  const [selectedCompId, setSelectedCompId] = useState('');
  const [targetWorkspaceForNewProj, setTargetWorkspaceForNewProj] = useState('');

  // Move project dialog
  const [isMoveProjectOpen, setIsMoveProjectOpen] = useState(false);
  const [projectToMove, setProjectToMove] = useState<WorkItem | null>(null);
  const [moveTargetWorkspaceId, setMoveTargetWorkspaceId] = useState('');
  const [movePreview, setMovePreview] = useState<{
    task_count: number;
    cleared_assignee_count: number;
    target_workspace_name?: string;
  } | null>(null);
  const [isMoving, setIsMoving] = useState(false);
  const [moveError, setMoveError] = useState<string | null>(null);

  // Active workspace object
  const activeWorkspace = useMemo(() => {
    if (!filterWorkspaceId) return null;
    return overview.workspaces.find((w) => w.id === filterWorkspaceId) || null;
  }, [overview.workspaces, filterWorkspaceId]);

  // Writable workspaces (where user is owner or editor)
  const writableWorkspaces = useMemo(() => {
    return overview.workspaces.filter((w) => w.role === 'owner' || w.role === 'editor');
  }, [overview.workspaces]);

  const canEditActiveWorkspace = useMemo(() => {
    if (!activeWorkspace) {
      // In unified mode, editing is allowed per item based on its workspace role
      return writableWorkspaces.length > 0;
    }
    return activeWorkspace.role === 'owner' || activeWorkspace.role === 'editor';
  }, [activeWorkspace, writableWorkspaces]);

  // Update URL search parameters
  const updateFilters = useCallback(
    (updates: Record<string, string | null>) => {
      const current = new URLSearchParams(searchParams.toString());
      for (const [key, val] of Object.entries(updates)) {
        if (val) {
          current.set(key, val);
        } else {
          current.delete(key);
        }
      }
      router.replace(`?${current.toString()}`);
    },
    [router, searchParams]
  );

  // Refresh overview from API
  const refreshOverview = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const params = new URLSearchParams();
      if (filterWorkspaceId) params.set('workspace_id', filterWorkspaceId);
      if (filterProjectId) params.set('project_id', filterProjectId);
      if (filterAssignee) params.set('assignee', filterAssignee);
      if (filterStatus) params.set('status', filterStatus);

      const res = await fetch(`/api/projects?${params.toString()}`);
      const data = await res.json();
      if (res.ok && data.success) {
        setOverview(data.overview);
      }
    } catch {
      // ignore
    } finally {
      setIsRefreshing(false);
    }
  }, [filterWorkspaceId, filterProjectId, filterAssignee, filterStatus]);

  // Refresh on window focus
  useEffect(() => {
    const onFocus = () => {
      refreshOverview();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refreshOverview]);

  // Synchronize search params changes with overview data
  useEffect(() => {
    refreshOverview();
  }, [filterWorkspaceId, filterProjectId, filterAssignee, filterStatus, refreshOverview]);

  // Direct commit helper
  const handleDirectCommit = async (command: WorkspaceCommand) => {
    // Find workspace for this command
    let wsId = filterWorkspaceId;
    let wsRevision = activeWorkspace?.revision || 0;

    if (!wsId) {
      // Find workspace from targetItem or allItems
      if (targetItem) {
        wsId = targetItem.workspace_id;
        const w = overview.workspaces.find((x) => x.id === wsId);
        wsRevision = w?.revision || 0;
      }
    }

    if (!wsId) {
      throw new Error('Workspace tidak teridentifikasi');
    }

    const res = await fetch(`/api/workspaces/${wsId}/changes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        expected_revision: wsRevision,
        command,
        preview: false,
      }),
    });

    const data = await res.json();
    if (!res.ok || !data.success) {
      if (res.status === 409) {
        await refreshOverview();
        throw new Error('Terjadi konflik perubahan atau revisi lama. Halaman telah dimuat ulang.');
      }
      throw new Error(data.error || 'Gagal menyimpan perubahan');
    }

    await refreshOverview();
  };

  // Preview confirmation commit
  const handleConfirmPreview = async () => {
    if (!pendingCommand) return;
    setIsApplyingChange(true);
    try {
      await handleDirectCommit(pendingCommand);
      setIsSchedulePreviewOpen(false);
      setIsTaskEditorOpen(false);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal menyimpan jadwal');
    } finally {
      setIsApplyingChange(false);
    }
  };

  // Create team action
  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTeamName.trim()) return;

    setIsCreatingTeam(true);
    try {
      const res = await fetch('/api/workspaces', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newTeamName.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Gagal membuat workspace');
      }

      setIsCreateTeamOpen(false);
      setNewTeamName('');
      updateFilters({ workspace_id: data.workspace.id });
      await refreshOverview();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal membuat workspace');
    } finally {
      setIsCreatingTeam(false);
    }
  };

  // Search catalog competitions for adding a project
  const searchCompetitions = async (query: string) => {
    setIsSearchingComp(true);
    try {
      const res = await fetch(`/api/competitions?q=${encodeURIComponent(query)}&limit=20`);
      const data = await res.json();
      if (res.ok && data.success) {
        setCompSearchResults(
          (data.data || []).map((c: { id: string; name: string }) => ({
            id: c.id,
            name: c.name,
          }))
        );
      }
    } catch {
      // ignore
    } finally {
      setIsSearchingComp(false);
    }
  };

  const handleAddProject = async () => {
    if (!selectedCompId || !targetWorkspaceForNewProj) return;

    try {
      const targetWs = overview.workspaces.find((w) => w.id === targetWorkspaceForNewProj);
      if (!targetWs) return;

      const command: WorkspaceCommand = {
        type: 'create_project',
        item_id: crypto.randomUUID(),
        competition_id: selectedCompId,
      };

      const res = await fetch(`/api/workspaces/${targetWorkspaceForNewProj}/changes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          expected_revision: targetWs.revision,
          command,
          preview: false,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Gagal menambahkan proyek kompetisi');
      }

      setIsAddProjectOpen(false);
      setSelectedCompId('');
      await refreshOverview();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal menambahkan proyek');
    }
  };

  // Move project flow
  const handleOpenMoveDialog = (proj: WorkItem) => {
    setProjectToMove(proj);
    setMoveTargetWorkspaceId('');
    setMovePreview(null);
    setMoveError(null);
    setIsMoveProjectOpen(true);
  };

  const handlePreviewMove = async (targetWsId: string) => {
    if (!projectToMove || !targetWsId) return;
    setMoveError(null);
    setIsMoving(true);

    try {
      const sourceWs = overview.workspaces.find((w) => w.id === projectToMove.workspace_id);
      const targetWs = overview.workspaces.find((w) => w.id === targetWsId);
      if (!sourceWs || !targetWs) return;

      const res = await fetch(`/api/projects/${projectToMove.id}/move`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          target_workspace_id: targetWsId,
          source_revision: sourceWs.revision,
          target_revision: targetWs.revision,
          preview: true,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Gagal memeriksa pemindahan proyek');
      }

      setMovePreview(data.result);
    } catch (err: unknown) {
      setMoveError(err instanceof Error ? err.message : 'Gagal memeriksa pemindahan');
    } finally {
      setIsMoving(false);
    }
  };

  const handleConfirmMove = async () => {
    if (!projectToMove || !moveTargetWorkspaceId) return;
    setIsMoving(true);
    setMoveError(null);

    try {
      const sourceWs = overview.workspaces.find((w) => w.id === projectToMove.workspace_id);
      const targetWs = overview.workspaces.find((w) => w.id === moveTargetWorkspaceId);
      if (!sourceWs || !targetWs) return;

      const res = await fetch(`/api/projects/${projectToMove.id}/move`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          target_workspace_id: moveTargetWorkspaceId,
          source_revision: sourceWs.revision,
          target_revision: targetWs.revision,
          preview: false,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Gagal memindahkan proyek');
      }

      setIsMoveProjectOpen(false);
      setProjectToMove(null);
      await refreshOverview();
    } catch (err: unknown) {
      setMoveError(err instanceof Error ? err.message : 'Gagal memindahkan proyek');
    } finally {
      setIsMoving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header & Mode Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground flex items-center gap-2.5">
            <FolderKanban className="text-accent h-7 w-7" />
            <span>Manajemen Proyek & Timeline</span>
          </h1>
          <p className="text-xs sm:text-sm text-muted mt-1">
            Rencanakan jadwal sub-tugas tim, pantau dependensi, dan kelola linimasa kompetisi secara kolaboratif.
          </p>
        </div>

        {/* Top-level Tabs */}
        {registrationPanel && (
          <div className="flex rounded-xl border border-border bg-surface p-1 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setActiveTab('projects')}
              className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                activeTab === 'projects'
                  ? 'bg-accent text-accent-foreground shadow-sm'
                  : 'text-muted hover:text-foreground'
              }`}
            >
              <FolderKanban size={14} />
              <span>Rencana Proyek Kerja</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('registrations')}
              className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                activeTab === 'registrations'
                  ? 'bg-accent text-accent-foreground shadow-sm'
                  : 'text-muted hover:text-foreground'
              }`}
            >
              <Trophy size={14} />
              <span>Registrasi Pribadi</span>
            </button>
          </div>
        )}
      </div>

      {activeTab === 'registrations' && registrationPanel ? (
        registrationPanel
      ) : (
        /* Projects View */
        <div className="space-y-5">
          {/* Workspace Picker & Actions Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4 shadow-sm">
            <div className="flex flex-wrap items-center gap-3">
              {/* Workspace selector */}
              <div className="space-y-1">
                <span className="text-[10px] uppercase font-semibold text-muted block">
                  Workspace
                </span>
                <select
                  value={filterWorkspaceId}
                  onChange={(e) => {
                    updateFilters({
                      workspace_id: e.target.value || null,
                      project_id: null,
                      assignee: null,
                    });
                  }}
                  className="rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground focus:border-accent focus:outline-none"
                >
                  <option value="">Semua Workspace (Ringkasan)</option>
                  {overview.workspaces.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.kind === 'personal' ? '👤 Personal' : `👥 ${w.name}`} ({w.role})
                    </option>
                  ))}
                </select>
              </div>

              {/* Workspace Settings Button */}
              {activeWorkspace?.kind === 'team' && (
                <button
                  type="button"
                  onClick={() => setIsSettingsOpen(true)}
                  className="mt-4 flex items-center gap-1.5 rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-surface-hover transition-colors"
                >
                  <Settings size={13} className="text-muted" />
                  <span>Pengaturan Tim</span>
                </button>
              )}

              {/* Create Team Workspace Button */}
              <button
                type="button"
                onClick={() => setIsCreateTeamOpen(true)}
                className="mt-4 flex items-center gap-1.5 rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-surface-hover transition-colors"
              >
                <Plus size={13} className="text-accent" />
                <span>Buat Workspace Tim</span>
              </button>
            </div>

            {/* Right actions: Add Competition Project & Refresh */}
            <div className="flex items-center gap-2 mt-2 sm:mt-0">
              <button
                type="button"
                onClick={refreshOverview}
                disabled={isRefreshing}
                title="Segarkan data"
                className="rounded-xl border border-border bg-background p-2 text-muted hover:text-foreground hover:bg-surface-hover transition-colors"
              >
                <RefreshCw size={14} className={isRefreshing ? 'animate-spin' : ''} />
              </button>

              <button
                type="button"
                onClick={() => {
                  setTargetWorkspaceForNewProj(filterWorkspaceId || (writableWorkspaces[0]?.id || ''));
                  setIsAddProjectOpen(true);
                  searchCompetitions('');
                }}
                disabled={writableWorkspaces.length === 0}
                className="flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-foreground hover:bg-accent-hover transition-colors shadow-sm disabled:opacity-50"
              >
                <Plus size={14} />
                <span>Tambah Proyek Kompetisi</span>
              </button>
            </div>
          </div>

          {/* Filters Bar */}
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-surface/50 p-3.5 text-xs">
            {/* Project picker */}
            <div className="flex items-center gap-2">
              <span className="text-muted font-medium">Proyek:</span>
              <select
                value={filterProjectId}
                onChange={(e) => updateFilters({ project_id: e.target.value || null })}
                className="rounded-xl border border-border bg-background px-2.5 py-1 text-xs text-foreground focus:border-accent focus:outline-none max-w-[200px] truncate"
              >
                <option value="">Semua Proyek</option>
                {overview.items
                  .filter((i) => i.kind === 'project')
                  .map((p) => {
                    const ws = overview.workspaces.find((w) => w.id === p.workspace_id);
                    return (
                      <option key={p.id} value={p.id}>
                        {p.title} ({ws?.kind === 'personal' ? 'Personal' : ws?.name || 'Tim'})
                      </option>
                    );
                  })}
              </select>
            </div>

            {/* Assignee filter */}
            <div className="flex items-center gap-2">
              <span className="text-muted font-medium">Penugasan:</span>
              <select
                value={filterAssignee}
                onChange={(e) => updateFilters({ assignee: e.target.value || null })}
                className="rounded-xl border border-border bg-background px-2.5 py-1 text-xs text-foreground focus:border-accent focus:outline-none"
              >
                <option value="">Semua</option>
                <option value="me">Ditugaskan ke Saya</option>
                <option value="unassigned">Belum Ditugaskan</option>
                {overview.members.map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {m.full_name || m.user_id}
                  </option>
                ))}
              </select>
            </div>

            {/* Status filter */}
            <div className="flex items-center gap-2">
              <span className="text-muted font-medium">Status:</span>
              <select
                value={filterStatus}
                onChange={(e) => updateFilters({ status: e.target.value || null })}
                className="rounded-xl border border-border bg-background px-2.5 py-1 text-xs text-foreground focus:border-accent focus:outline-none"
              >
                <option value="">Semua Status</option>
                <option value="todo">Todo</option>
                <option value="in_progress">In Progress</option>
                <option value="done">Done</option>
              </select>
            </div>

            {/* Reset filters */}
            {(filterProjectId || filterAssignee || filterStatus) && (
              <button
                type="button"
                onClick={() =>
                  updateFilters({
                    project_id: null,
                    assignee: null,
                    status: null,
                  })
                }
                className="text-muted hover:text-foreground font-semibold text-[11px] underline ml-auto"
              >
                Reset Filter
              </button>
            )}
          </div>

          {/* Personal Project Move Prompt (when viewing a personal project root) */}
          {overview.items
            .filter((i) => {
              if (i.kind !== 'project') return false;
              const ws = overview.workspaces.find((w) => w.id === i.workspace_id);
              return ws?.kind === 'personal';
            })
            .map((personalProj) => (
              <div
                key={personalProj.id}
                className="flex items-center justify-between rounded-xl border border-accent/20 bg-accent/5 p-3 text-xs"
              >
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-foreground">
                    📁 {personalProj.title} (Personal):
                  </span>
                  <span className="text-muted">
                    Ingin berkolaborasi bersama tim untuk kompetisi ini?
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleOpenMoveDialog(personalProj)}
                  className="flex items-center gap-1.5 rounded-xl border border-accent/40 bg-accent/10 px-3 py-1 font-semibold text-accent hover:bg-accent/20 transition-colors"
                >
                  <Share2 size={13} />
                  <span>Pindahkan ke Workspace Tim</span>
                </button>
              </div>
            ))}

          {/* Gantt / Hierarchy Timeline Chart */}
          <ProjectGanttTimeline
            items={overview.items}
            dependencies={overview.dependencies}
            members={overview.members}
            officialStages={overview.official_stages}
            canEdit={canEditActiveWorkspace}
            onEditItem={(it) => {
              setTargetItem(it);
              setTaskEditorMode('edit');
              setIsTaskEditorOpen(true);
            }}
            onCreateSubtask={(parent) => {
              setTargetItem(parent);
              setTaskEditorMode('create');
              setIsTaskEditorOpen(true);
            }}
          />
        </div>
      )}

      {/* Task Editor Dialog */}
      <TaskEditorDialog
        isOpen={isTaskEditorOpen}
        workspaceId={targetItem?.workspace_id || filterWorkspaceId || overview.workspaces[0]?.id || ''}
        workspaceRevision={
          overview.workspaces.find(
            (w) => w.id === (targetItem?.workspace_id || filterWorkspaceId)
          )?.revision || 0
        }
        mode={taskEditorMode}
        item={targetItem}
        allItems={overview.items}
        allMembers={overview.members}
        allDependencies={overview.dependencies}
        onClose={() => setIsTaskEditorOpen(false)}
        onPreviewRequested={(command, result) => {
          setPendingCommand(command);
          setPreviewResult(result);
          setIsSchedulePreviewOpen(true);
        }}
        onDirectCommit={handleDirectCommit}
      />

      {/* Schedule Preview Dialog */}
      <SchedulePreviewDialog
        isOpen={isSchedulePreviewOpen}
        result={previewResult}
        allItems={overview.items}
        isApplying={isApplyingChange}
        onConfirm={handleConfirmPreview}
        onClose={() => setIsSchedulePreviewOpen(false)}
      />

      {/* Workspace Settings Dialog */}
      <WorkspaceSettingsDialog
        isOpen={isSettingsOpen}
        workspace={activeWorkspace}
        members={overview.members}
        currentUserRole={activeWorkspace?.role || 'viewer'}
        onClose={() => setIsSettingsOpen(false)}
        onRefresh={refreshOverview}
      />

      {/* Create Team Dialog */}
      {isCreateTeamOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-2xl">
            <h3 className="text-base font-bold text-foreground mb-2">Buat Workspace Tim Baru</h3>
            <p className="text-xs text-muted mb-4">
              Buat workspace kolaborasi bersama rekan tim Anda. Anda akan otomatis menjadi pemilik (owner) tim.
            </p>
            <form onSubmit={handleCreateTeam} className="space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">Nama Tim *</label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  placeholder="Contoh: Tim Hackathon Ganesha"
                  value={newTeamName}
                  onChange={(e) => setNewTeamName(e.target.value)}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-accent focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCreateTeamOpen(false)}
                  disabled={isCreatingTeam}
                  className="rounded-xl border border-border px-3.5 py-1.5 text-xs font-medium text-muted hover:bg-surface-hover"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isCreatingTeam || !newTeamName.trim()}
                  className="flex items-center gap-1.5 rounded-xl bg-accent px-4 py-1.5 text-xs font-semibold text-accent-foreground hover:bg-accent-hover disabled:opacity-50"
                >
                  {isCreatingTeam && <Loader2 size={13} className="animate-spin" />}
                  <span>Buat Workspace</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Competition Project Dialog */}
      {isAddProjectOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl border border-border bg-surface p-6 shadow-2xl flex flex-col max-h-[85vh]">
            <h3 className="text-base font-bold text-foreground mb-1">
              Tambah Proyek Kompetisi
            </h3>
            <p className="text-xs text-muted mb-4">
              Pilih kompetisi dari katalog resmi untuk membuat rencana kerja di workspace.
            </p>

            <div className="space-y-4 flex-1 overflow-y-auto">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">Target Workspace</label>
                <select
                  value={targetWorkspaceForNewProj}
                  onChange={(e) => setTargetWorkspaceForNewProj(e.target.value)}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-accent focus:outline-none"
                >
                  {writableWorkspaces.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.kind === 'personal' ? '👤 Personal' : `👥 ${w.name}`} ({w.role})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">Cari Kompetisi</label>
                <div className="relative">
                  <Search size={14} className="absolute left-3 top-2.5 text-muted" />
                  <input
                    type="text"
                    placeholder="Ketik nama kompetisi katalog..."
                    value={compSearchQuery}
                    onChange={(e) => {
                      setCompSearchQuery(e.target.value);
                      searchCompetitions(e.target.value);
                    }}
                    className="w-full rounded-xl border border-border bg-background pl-8 pr-3 py-2 text-xs text-foreground focus:border-accent focus:outline-none"
                  />
                </div>
              </div>

              {/* Competition results list */}
              <div className="space-y-1 max-h-48 overflow-y-auto rounded-xl border border-border p-1 bg-background/50">
                {isSearchingComp ? (
                  <div className="py-4 text-center text-xs text-muted">Mencari katalog...</div>
                ) : compSearchResults.length === 0 ? (
                  <div className="py-4 text-center text-xs text-muted">
                    Tidak ada kompetisi yang cocok.
                  </div>
                ) : (
                  compSearchResults.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelectedCompId(c.id)}
                      className={`w-full text-left rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                        selectedCompId === c.id
                          ? 'bg-accent text-accent-foreground'
                          : 'text-foreground hover:bg-surface-hover'
                      }`}
                    >
                      {c.name}
                    </button>
                  ))
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-4 border-t border-border mt-4">
              <button
                type="button"
                onClick={() => setIsAddProjectOpen(false)}
                className="rounded-xl border border-border px-3.5 py-1.5 text-xs font-medium text-muted hover:bg-surface-hover"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleAddProject}
                disabled={!selectedCompId || !targetWorkspaceForNewProj}
                className="rounded-xl bg-accent px-4 py-1.5 text-xs font-semibold text-accent-foreground hover:bg-accent-hover disabled:opacity-50"
              >
                Buat Proyek
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Move Personal Project Dialog */}
      {isMoveProjectOpen && projectToMove && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-2xl">
            <h3 className="text-base font-bold text-foreground mb-1">
              Pindahkan ke Workspace Tim
            </h3>
            <p className="text-xs text-muted mb-4">
              Pindahkan seluruh rencana kerja "{projectToMove.title}" dari workspace personal ke workspace tim Anda. Catatan dan biaya pendaftaran pribadi Anda tetap aman dan tidak ikut dipindahkan.
            </p>

            {moveError && (
              <div className="mb-4 flex items-center gap-2 rounded-xl border border-rose-500/20 bg-rose-500/10 p-2.5 text-xs text-rose-500">
                <AlertTriangle size={14} className="shrink-0" />
                <span>{moveError}</span>
              </div>
            )}

            <div className="space-y-4 text-xs">
              <div className="space-y-1">
                <label className="font-semibold text-foreground">Pilih Tim Tujuan</label>
                <select
                  value={moveTargetWorkspaceId}
                  onChange={(e) => {
                    setMoveTargetWorkspaceId(e.target.value);
                    if (e.target.value) handlePreviewMove(e.target.value);
                  }}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-accent focus:outline-none"
                >
                  <option value="">Pilih tim tujuan...</option>
                  {overview.workspaces
                    .filter((w) => w.kind === 'team' && (w.role === 'owner' || w.role === 'editor'))
                    .map((w) => (
                      <option key={w.id} value={w.id}>
                        👥 {w.name}
                      </option>
                    ))}
                </select>
              </div>

              {movePreview && (
                <div className="rounded-xl border border-border bg-background/50 p-3 space-y-1.5 text-[11px]">
                  <div className="font-semibold text-foreground">Pratinjau Dampak Pemindahan:</div>
                  <div className="text-muted">
                    Total tugas yang dipindahkan: <strong className="text-foreground">{movePreview.task_count} tugas</strong>
                  </div>
                  {movePreview.cleared_assignee_count > 0 && (
                    <div className="text-amber-500 font-medium">
                      Perhatian: {movePreview.cleared_assignee_count} penugasan tugas akan dikosongkan karena penerima tugas bukan anggota tim tujuan.
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
                <button
                  type="button"
                  onClick={() => setIsMoveProjectOpen(false)}
                  disabled={isMoving}
                  className="rounded-xl border border-border px-3.5 py-1.5 text-xs font-medium text-muted hover:bg-surface-hover"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleConfirmMove}
                  disabled={isMoving || !moveTargetWorkspaceId}
                  className="flex items-center gap-1.5 rounded-xl bg-accent px-4 py-1.5 text-xs font-semibold text-accent-foreground hover:bg-accent-hover disabled:opacity-50"
                >
                  {isMoving && <Loader2 size={13} className="animate-spin" />}
                  <span>Konfirmasi Pindahkan</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
