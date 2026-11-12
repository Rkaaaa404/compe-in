'use client';

import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Settings, User, Users } from 'lucide-react';
import type { Workspace, WorkspaceMember } from '@/types/workspaces';
import { WorkspaceSettingsDialog } from '@/components/workspaces/WorkspaceSettingsDialog';

const ROLE_LABELS = { owner: 'Pemilik', editor: 'Editor', viewer: 'Pengamat' } as const;

interface TeamWorkspaceClientProps {
  workspace: Workspace;
  members: WorkspaceMember[];
  currentUserId: string;
  children?: React.ReactNode;
}

export function TeamWorkspaceClient({ workspace, members, currentUserId, children }: TeamWorkspaceClientProps) {
  const router = useRouter();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const isTeam = workspace.kind === 'team';

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Link href="/workspaces" className="inline-flex items-center gap-1 text-xs font-medium text-muted hover:text-foreground">
          <ArrowLeft size={13} /> Semua tim
        </Link>
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              {isTeam ? <Users className="h-7 w-7 text-accent" /> : <User className="h-7 w-7 text-accent" />}
              {isTeam ? workspace.name : 'Workspace Personal'}
            </h1>
            <p className="mt-1 text-sm text-muted">
              Peran Anda: {ROLE_LABELS[workspace.role]}
            </p>
          </div>
          {isTeam && (
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-border px-4 text-sm font-semibold text-foreground transition-colors hover:bg-surface-hover"
            >
              <Settings size={16} />
              Kelola Tim
            </button>
          )}
        </div>
      </div>

      {isTeam && (
        <section className="space-y-3">
          <h2 className="text-sm font-bold uppercase tracking-wide text-muted">Anggota ({members.length})</h2>
          <div className="flex flex-wrap gap-2">
            {members.map((m) => (
              <div
                key={m.user_id}
                className="flex items-center gap-2 rounded-full border border-border bg-surface py-1 pl-1 pr-3 text-xs"
              >
                {m.avatar_url ? (
                  <Image src={m.avatar_url} alt="" width={24} height={24} className="h-6 w-6 rounded-full" />
                ) : (
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent/10 text-accent">
                    <User size={12} />
                  </span>
                )}
                <span className="font-medium text-foreground">
                  {m.full_name || 'Anggota'}
                  {m.user_id === currentUserId && ' (Anda)'}
                </span>
                <span className="text-muted">· {ROLE_LABELS[m.role]}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {children}

      {isTeam && (
        <WorkspaceSettingsDialog
          isOpen={settingsOpen}
          workspace={workspace}
          members={members}
          currentUserRole={workspace.role}
          onClose={() => setSettingsOpen(false)}
          onRefresh={() => router.refresh()}
          onRemoved={() => router.push('/workspaces')}
        />
      )}
    </div>
  );
}
