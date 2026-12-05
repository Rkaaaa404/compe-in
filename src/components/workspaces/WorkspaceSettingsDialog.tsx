'use client';

import { useState, useEffect, useRef } from 'react';
import {
  X,
  Settings,
  Users,
  Mail,
  Copy,
  Check,
  AlertTriangle,
  Trash2,
  LogOut,
  Shield,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import type {
  Workspace,
  WorkspaceMember,
  WorkspaceInvitation,
  CreatedInvitation,
  WorkspaceRole,
} from '@/types/workspaces';
import { apiFetch } from '@/lib/utils/api-fetch';

async function requestInvitations(wsId: string): Promise<WorkspaceInvitation[] | null> {
  try {
    const res = await apiFetch(`/api/workspaces/${wsId}/invitations`);
    const data = await res.json();
    return res.ok && data.success ? data.invitations || [] : null;
  } catch {
    return null;
  }
}

interface WorkspaceSettingsDialogProps {
  isOpen: boolean;
  workspace: Workspace | null;
  members: WorkspaceMember[];
  currentUserRole: WorkspaceRole;
  onClose: () => void;
  onRefresh: () => void;
  /** Called after the caller leaves or deletes the workspace. Defaults to onRefresh. */
  onRemoved?: () => void;
}

export function WorkspaceSettingsDialog({
  isOpen,
  workspace,
  members,
  currentUserRole,
  onClose,
  onRefresh,
  onRemoved,
}: WorkspaceSettingsDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [activeTab, setActiveTab] = useState<'general' | 'invitations'>('general');
  const [name, setName] = useState('');
  const [transferTargetId, setTransferTargetId] = useState('');

  // Invitations state
  const [invitations, setInvitations] = useState<WorkspaceInvitation[]>([]);
  const [isLoadingInvites, setIsLoadingInvites] = useState(false);
  const [inviteRole, setInviteRole] = useState<'editor' | 'viewer'>('editor');
  const [latestCreatedInvite, setLatestCreatedInvite] = useState<CreatedInvitation | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const isOwner = currentUserRole === 'owner';
  const isTeam = workspace?.kind === 'team';

  // Reset the form whenever the dialog opens or its workspace changes
  const [prevDeps, setPrevDeps] = useState({
    isOpen: false,
    workspace: null as Workspace | null,
    isOwner,
    isTeam,
  });
  if (
    prevDeps.isOpen !== isOpen ||
    prevDeps.workspace !== workspace ||
    prevDeps.isOwner !== isOwner ||
    prevDeps.isTeam !== isTeam
  ) {
    setPrevDeps({ isOpen, workspace, isOwner, isTeam });
    if (isOpen && workspace) {
      setName(workspace.name);
      setErrorMsg(null);
      setSuccessMsg(null);
      setLatestCreatedInvite(null);
      setTransferTargetId('');
      if (isTeam && isOwner) {
        setIsLoadingInvites(true);
      }
    }
  }

  const loadInvitations = async (wsId: string) => {
    setIsLoadingInvites(true);
    const list = await requestInvitations(wsId);
    if (list) setInvitations(list);
    setIsLoadingInvites(false);
  };

  useEffect(() => {
    if (!isOpen || !workspace || !isTeam || !isOwner) return;
    let cancelled = false;
    requestInvitations(workspace.id).then((list) => {
      if (cancelled) return;
      if (list) setInvitations(list);
      setIsLoadingInvites(false);
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen, workspace, isOwner, isTeam]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  if (!isOpen || !workspace) return null;

  const currentMembers = members.filter((m) => m.workspace_id === workspace.id);
  const eligibleEditors = currentMembers.filter(
    (m) => m.role === 'editor' && m.user_id !== workspace.owner_id
  );

  // Rename team action
  const handleRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    setIsSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await apiFetch(`/api/workspaces/${workspace.id}/manage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          expected_revision: workspace.revision,
          command: { type: 'rename', name: name.trim() },
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Gagal mengubah nama workspace');
      }

      setSuccessMsg('Nama workspace berhasil diperbarui');
      onRefresh();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Terjadi kesalahan');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Change member role
  const handleChangeRole = async (userId: string, newRole: 'editor' | 'viewer') => {
    const confirmChange = window.confirm(
      newRole === 'viewer'
        ? 'Menurunkan peran ke Viewer membuat anggota ini hanya dapat melihat link hub tim. Lanjutkan?'
        : 'Ubah peran anggota menjadi Editor?'
    );
    if (!confirmChange) return;

    setIsSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await apiFetch(`/api/workspaces/${workspace.id}/manage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          expected_revision: workspace.revision,
          command: { type: 'set_member_role', user_id: userId, role: newRole },
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Gagal mengubah peran');
      }

      setSuccessMsg('Peran anggota berhasil diperbarui');
      onRefresh();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Terjadi kesalahan');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Remove member
  const handleRemoveMember = async (userId: string, memberName: string | null) => {
    const confirmRemove = window.confirm(
      `Keluarkan "${memberName || userId}" dari workspace? Mereka akan kehilangan akses ke link hub dan kompetisi khusus tim ini.`
    );
    if (!confirmRemove) return;

    setIsSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await apiFetch(`/api/workspaces/${workspace.id}/manage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          expected_revision: workspace.revision,
          command: { type: 'remove_member', user_id: userId },
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Gagal mengeluarkan anggota');
      }

      setSuccessMsg('Anggota berhasil dikeluarkan');
      onRefresh();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Terjadi kesalahan');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Leave workspace
  const handleLeave = async () => {
    const confirmLeave = window.confirm(
      'Apakah Anda yakin ingin keluar dari workspace tim ini? Penugasan Anda akan dikosongkan.'
    );
    if (!confirmLeave) return;

    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      const res = await apiFetch(`/api/workspaces/${workspace.id}/manage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          expected_revision: workspace.revision,
          command: { type: 'leave' },
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Gagal keluar dari workspace');
      }

      onClose();
      (onRemoved ?? onRefresh)();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Terjadi kesalahan');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Transfer ownership
  const handleTransfer = async () => {
    if (!transferTargetId) return;
    const confirmTransfer = window.confirm(
      'Apakah Anda yakin ingin mengalihkan kepemilikan tim? Anda akan tetap menjadi anggota dengan peran Editor.'
    );
    if (!confirmTransfer) return;

    setIsSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await apiFetch(`/api/workspaces/${workspace.id}/manage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          expected_revision: workspace.revision,
          command: { type: 'transfer_ownership', user_id: transferTargetId },
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Gagal mentransfer kepemilikan');
      }

      setSuccessMsg('Kepemilikan tim berhasil dialihkan');
      onRefresh();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Terjadi kesalahan');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Delete team workspace
  const handleDeleteWorkspace = async () => {
    const confirmDelete = window.confirm(
      `Hapus tim "${workspace.name}" beserta seluruh link hub di dalamnya secara permanen? Tindakan ini tidak dapat dibatalkan.`
    );
    if (!confirmDelete) return;

    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      const res = await apiFetch(`/api/workspaces/${workspace.id}/manage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          expected_revision: workspace.revision,
          command: { type: 'delete' },
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Gagal menghapus workspace');
      }

      onClose();
      (onRemoved ?? onRefresh)();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Terjadi kesalahan');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Create invitation
  const handleCreateInvitation = async () => {
    setIsSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await apiFetch(`/api/workspaces/${workspace.id}/invitations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: inviteRole }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Gagal membuat undangan');
      }

      setLatestCreatedInvite(data.invitation);
      loadInvitations(workspace.id);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Terjadi kesalahan');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Revoke invitation
  const handleRevokeInvitation = async (invitationId: string) => {
    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch(`/api/workspaces/${workspace.id}/invitations/${invitationId}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Gagal mencabut undangan');
      }
      loadInvitations(workspace.id);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Terjadi kesalahan');
    } finally {
      setIsSubmitting(false);
    }
  };

  const copyToClipboard = (text: string, type: 'link' | 'code') => {
    navigator.clipboard.writeText(text);
    if (type === 'link') {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } else {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      onCancel={(e) => {
        e.preventDefault();
        if (!isSubmitting) onClose();
      }}
      className="fixed inset-0 z-50 m-auto w-full max-w-2xl rounded-2xl border border-border bg-surface p-0 text-foreground shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-sm"
    >
      <div className="flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Settings className="h-5 w-5 text-accent" />
            <h2 className="text-base font-semibold text-foreground">
              Pengaturan Workspace: {workspace.name}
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

        {/* Tab selection */}
        {isTeam && (
          <div className="flex border-b border-border px-6 pt-2">
            <button
              type="button"
              onClick={() => setActiveTab('general')}
              className={`flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-xs font-semibold transition-colors ${
                activeTab === 'general'
                  ? 'border-accent text-accent'
                  : 'border-transparent text-muted hover:text-foreground'
              }`}
            >
              <Users size={14} />
              <span>Anggota & Tim</span>
            </button>
            {isOwner && (
              <button
                type="button"
                onClick={() => setActiveTab('invitations')}
                className={`flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-xs font-semibold transition-colors ${
                  activeTab === 'invitations'
                    ? 'border-accent text-accent'
                    : 'border-transparent text-muted hover:text-foreground'
                }`}
              >
                <Mail size={14} />
                <span>Undangan ({invitations.length})</span>
              </button>
            )}
          </div>
        )}

        {/* Messages */}
        {errorMsg && (
          <div className="mx-6 mt-4 flex items-center gap-2 rounded-xl border border-rose-500/20 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-500">
            <AlertTriangle size={15} className="shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
        {successMsg && (
          <div className="mx-6 mt-4 flex items-center gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-500">
            <Check size={15} className="shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-6 text-xs">
          {activeTab === 'general' ? (
            <>
              {/* Rename team (Owner only) */}
              {isOwner && isTeam && (
                <form onSubmit={handleRename} className="space-y-2">
                  <label className="font-semibold text-foreground block">
                    Nama Workspace Tim
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      maxLength={120}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="flex-1 rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-accent focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={isSubmitting || !name.trim() || name.trim() === workspace.name}
                      className="rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-foreground hover:bg-accent-hover transition-colors disabled:opacity-40"
                    >
                      Simpan
                    </button>
                  </div>
                </form>
              )}

              {/* Members List */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-foreground">
                    Daftar Anggota ({currentMembers.length})
                  </h3>
                  <span className="text-[11px] text-muted">
                    {isOwner ? 'Kelola peran dan keanggotaan tim' : 'Hanya pemilik yang dapat mengelola peran'}
                  </span>
                </div>

                <div className="overflow-hidden rounded-xl border border-border">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-border bg-surface-hover/50 text-[11px] font-semibold text-muted">
                        <th className="p-2.5">Anggota</th>
                        <th className="p-2.5">Peran</th>
                        {isOwner && <th className="p-2.5 text-right">Aksi</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border bg-background">
                      {currentMembers.map((m) => {
                        const isMemberOwner = m.user_id === workspace.owner_id;
                        return (
                          <tr key={m.user_id} className="hover:bg-surface-hover/30">
                            <td className="p-2.5 flex items-center gap-2">
                              {m.avatar_url ? (
                                <img
                                  src={m.avatar_url}
                                  alt=""
                                  className="h-6 w-6 rounded-full object-cover"
                                />
                              ) : (
                                <div className="h-6 w-6 rounded-full bg-accent/20 flex items-center justify-center font-bold text-accent text-[10px]">
                                  {(m.full_name || 'U')[0].toUpperCase()}
                                </div>
                              )}
                              <div>
                                <div className="font-medium text-foreground">
                                  {m.full_name || 'Pengguna'}
                                </div>
                              </div>
                            </td>

                            <td className="p-2.5">
                              {isOwner && !isMemberOwner ? (
                                <select
                                  value={m.role}
                                  onChange={(e) =>
                                    handleChangeRole(
                                      m.user_id,
                                      e.target.value as 'editor' | 'viewer'
                                    )
                                  }
                                  disabled={isSubmitting}
                                  className="rounded-lg border border-border bg-surface px-2 py-1 text-[11px] text-foreground focus:border-accent focus:outline-none"
                                >
                                  <option value="editor">Editor</option>
                                  <option value="viewer">Viewer</option>
                                </select>
                              ) : (
                                <span
                                  className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                                    isMemberOwner
                                      ? 'bg-amber-500/10 text-amber-500'
                                      : m.role === 'editor'
                                        ? 'bg-accent/10 text-accent'
                                        : 'bg-surface-hover text-muted'
                                  }`}
                                >
                                  {isMemberOwner ? 'Owner' : m.role === 'editor' ? 'Editor' : 'Viewer'}
                                </span>
                              )}
                            </td>

                            {isOwner && (
                              <td className="p-2.5 text-right">
                                {!isMemberOwner && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveMember(m.user_id, m.full_name)}
                                    disabled={isSubmitting}
                                    className="text-rose-500 hover:text-rose-600 transition-colors text-[11px] font-medium"
                                  >
                                    Keluarkan
                                  </button>
                                )}
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Transfer ownership (Owner only) */}
              {isOwner && isTeam && eligibleEditors.length > 0 && (
                <div className="rounded-xl border border-border bg-surface/50 p-4 space-y-2.5">
                  <h4 className="font-semibold text-foreground flex items-center gap-1.5">
                    <Shield size={14} className="text-amber-500" />
                    <span>Transfer Kepemilikan Tim</span>
                  </h4>
                  <p className="text-[11px] text-muted">
                    Alihkan status pemilik tim ke anggota editor lain. Anda akan otomatis menjadi anggota editor.
                  </p>
                  <div className="flex items-center gap-2">
                    <select
                      value={transferTargetId}
                      onChange={(e) => setTransferTargetId(e.target.value)}
                      className="flex-1 rounded-xl border border-border bg-background px-3 py-1.5 text-xs text-foreground focus:border-accent focus:outline-none"
                    >
                      <option value="">Pilih anggota editor...</option>
                      {eligibleEditors.map((e) => (
                        <option key={e.user_id} value={e.user_id}>
                          {e.full_name || e.user_id}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleTransfer}
                      disabled={isSubmitting || !transferTargetId}
                      className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-500 hover:bg-amber-500/20 transition-colors disabled:opacity-40"
                    >
                      Transfer
                    </button>
                  </div>
                </div>
              )}

              {/* Danger Zone: Leave / Delete */}
              <div className="pt-4 border-t border-border space-y-3">
                <span className="font-semibold text-foreground block">Tindakan Lanjutan</span>
                {isTeam && !isOwner && (
                  <div className="flex items-center justify-between rounded-xl border border-border p-3.5 bg-background/50">
                    <div>
                      <div className="font-medium text-foreground">Keluar dari Workspace</div>
                      <div className="text-[11px] text-muted">
                        Hentikan keanggotaan Anda di tim ini. Penugasan Anda akan dikosongkan.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleLeave}
                      disabled={isSubmitting}
                      className="flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-500 hover:bg-rose-500/20 transition-colors disabled:opacity-50"
                    >
                      <LogOut size={13} />
                      <span>Keluar</span>
                    </button>
                  </div>
                )}

                {isTeam && isOwner && (
                  <div className="flex items-center justify-between rounded-xl border border-rose-500/20 bg-rose-500/5 p-3.5">
                    <div>
                      <div className="font-medium text-rose-500">Hapus Workspace Tim</div>
                      <div className="text-[11px] text-muted">
                        Menghapus workspace tim, seluruh anggota, dan link hub di dalamnya secara permanen.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleDeleteWorkspace}
                      disabled={isSubmitting}
                      className="flex items-center gap-1.5 rounded-xl bg-rose-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-600 transition-colors shadow-sm disabled:opacity-50"
                    >
                      <Trash2 size={13} />
                      <span>Hapus Tim</span>
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            /* Invitations Tab */
            <div className="space-y-4">
              <div className="rounded-xl border border-border bg-surface/50 p-4 space-y-3">
                <span className="font-semibold text-foreground block">
                  Buat Undangan Tautan / Kode
                </span>
                <p className="text-[11px] text-muted">
                  Undangan berupa tautan/kode sekali pakai (single-use) yang berlaku selama 7 hari. Siapa pun yang memiliki tautan dapat bergabung dengan peran yang Anda pilih.
                </p>

                <div className="flex items-center gap-3">
                  <label className="text-xs text-muted font-medium">Peran:</label>
                  <select
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value as 'editor' | 'viewer')}
                    className="rounded-xl border border-border bg-background px-3 py-1.5 text-xs text-foreground focus:border-accent focus:outline-none"
                  >
                    <option value="editor">Editor (Bisa mengedit rencana kerja)</option>
                    <option value="viewer">Viewer (Hanya melihat jadwal)</option>
                  </select>
                  <button
                    type="button"
                    onClick={handleCreateInvitation}
                    disabled={isSubmitting}
                    className="flex items-center gap-1.5 rounded-xl bg-accent px-4 py-1.5 text-xs font-semibold text-accent-foreground hover:bg-accent-hover transition-colors shadow-sm disabled:opacity-50"
                  >
                    {isSubmitting ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Mail size={13} />
                    )}
                    <span>Buat Undangan</span>
                  </button>
                </div>

                {latestCreatedInvite && (
                  <div className="rounded-xl border border-accent/30 bg-accent/5 p-3.5 space-y-2 mt-3">
                    <div className="font-semibold text-accent flex items-center justify-between">
                      <span>Undangan Berhasil Dibuat ({latestCreatedInvite.role})</span>
                      <span className="text-[11px] font-normal text-muted">
                        Berlaku 7 hari
                      </span>
                    </div>

                    <div className="space-y-1">
                      <span className="text-[10px] text-muted uppercase font-mono tracking-wider">
                        Tautan Undangan:
                      </span>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          readOnly
                          value={`${typeof window !== 'undefined' ? window.location.origin : ''}/invite#code=${latestCreatedInvite.token}`}
                          className="flex-1 rounded-lg border border-border bg-background px-2.5 py-1 text-[11px] font-mono text-foreground focus:outline-none select-all"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            copyToClipboard(
                              `${window.location.origin}/invite#code=${latestCreatedInvite.token}`,
                              'link'
                            )
                          }
                          className="rounded-lg border border-border px-2.5 py-1 text-[11px] font-medium text-muted hover:bg-surface-hover hover:text-foreground transition-colors flex items-center gap-1"
                        >
                          {copiedLink ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
                          <span>{copiedLink ? 'Tersalin' : 'Salin'}</span>
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1 pt-1">
                      <span className="text-[10px] text-muted uppercase font-mono tracking-wider">
                        Kode Undangan (untuk ditempel di /invite):
                      </span>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          readOnly
                          value={latestCreatedInvite.token}
                          className="flex-1 rounded-lg border border-border bg-background px-2.5 py-1 text-[11px] font-mono text-foreground focus:outline-none select-all"
                        />
                        <button
                          type="button"
                          onClick={() => copyToClipboard(latestCreatedInvite.token, 'code')}
                          className="rounded-lg border border-border px-2.5 py-1 text-[11px] font-medium text-muted hover:bg-surface-hover hover:text-foreground transition-colors flex items-center gap-1"
                        >
                          {copiedCode ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
                          <span>{copiedCode ? 'Tersalin' : 'Salin'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Invitations History Table */}
              <div className="space-y-2">
                <h4 className="font-semibold text-foreground">Riwayat Undangan</h4>
                {isLoadingInvites ? (
                  <div className="text-center py-4 text-muted">Memuat undangan...</div>
                ) : invitations.length === 0 ? (
                  <div className="rounded-xl border border-border bg-background p-4 text-center text-muted">
                    Belum ada undangan yang dibuat.
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-xl border border-border">
                    <table className="w-full border-collapse text-left text-[11px]">
                      <thead>
                        <tr className="border-b border-border bg-surface-hover/50 font-semibold text-muted">
                          <th className="p-2.5">Peran</th>
                          <th className="p-2.5">Status</th>
                          <th className="p-2.5">Kedaluwarsa</th>
                          <th className="p-2.5 text-right">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border bg-background">
                        {invitations.map((inv) => {
                          const isRevoked = !!inv.revoked_at;
                          const isAccepted = !!inv.accepted_at;
                          const isExpired = new Date(inv.expires_at) <= new Date();

                          const statusLabel = isRevoked
                            ? 'Dicabut'
                            : isAccepted
                              ? 'Diterima'
                              : isExpired
                                ? 'Kedaluwarsa'
                                : 'Aktif';

                          const statusBadgeClass = isRevoked
                            ? 'bg-rose-500/10 text-rose-500'
                            : isAccepted
                              ? 'bg-emerald-500/10 text-emerald-500'
                              : isExpired
                                ? 'bg-surface-hover text-muted'
                                : 'bg-accent/10 text-accent';

                          return (
                            <tr key={inv.id} className="hover:bg-surface-hover/30">
                              <td className="p-2.5 font-medium capitalize text-foreground">
                                {inv.role}
                              </td>
                              <td className="p-2.5">
                                <span className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${statusBadgeClass}`}>
                                  {statusLabel}
                                </span>
                              </td>
                              <td className="p-2.5 text-muted font-mono whitespace-nowrap">
                                {new Date(inv.expires_at).toLocaleDateString('id-ID')}
                              </td>
                              <td className="p-2.5 text-right">
                                {!isRevoked && !isAccepted && !isExpired && (
                                  <button
                                    type="button"
                                    onClick={() => handleRevokeInvitation(inv.id)}
                                    disabled={isSubmitting}
                                    className="text-rose-500 hover:text-rose-600 transition-colors font-medium"
                                  >
                                    Cabut
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end border-t border-border px-6 py-3.5 bg-surface-hover/20">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-border px-4 py-2 text-xs font-medium text-muted hover:bg-surface-hover hover:text-foreground transition-colors"
          >
            Tutup
          </button>
        </div>
      </div>
    </dialog>
  );
}
