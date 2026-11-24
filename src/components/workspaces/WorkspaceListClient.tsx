'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Users, User, Plus, Loader2, ArrowRight } from 'lucide-react';
import type { Workspace, WorkspaceMember } from '@/types/workspaces';
import { apiFetch } from '@/lib/utils/api-fetch';

const ROLE_LABELS = { owner: 'Pemilik', editor: 'Editor', viewer: 'Pengamat' } as const;

interface WorkspaceListClientProps {
  workspaces: Workspace[];
  members: WorkspaceMember[];
}

export function WorkspaceListClient({ workspaces, members }: WorkspaceListClientProps) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setIsCreating(true);
    setError(null);
    try {
      const res = await apiFetch('/api/workspaces', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Gagal membuat tim');
      setName('');
      router.push(`/workspaces/${data.workspace.id}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan');
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          <Users className="h-7 w-7 text-accent" />
          Tim Saya
        </h1>
        <p className="mt-1 text-sm text-muted">
          Satu tempat untuk anggota tim dan link hub setiap kompetisi yang kalian ikuti.
        </p>
      </div>

      <form
        onSubmit={handleCreate}
        className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4 shadow-xs sm:flex-row sm:items-center"
      >
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={120}
          placeholder="Nama tim baru, contoh: Tim Garuda Hackathon"
          className="min-h-[40px] flex-1 rounded-xl border border-border bg-background px-3 text-sm text-foreground placeholder:text-muted focus:border-accent focus:outline-none"
        />
        <button
          type="submit"
          disabled={isCreating || !name.trim()}
          className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-foreground transition-colors hover:bg-accent-hover disabled:opacity-50"
        >
          {isCreating ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
          Buat Tim
        </button>
      </form>
      {error && <p className="text-sm text-red-500">{error}</p>}

      <div className="grid gap-4 sm:grid-cols-2">
        {workspaces.map((ws) => {
          const wsMembers = members.filter((m) => m.workspace_id === ws.id);
          const Icon = ws.kind === 'personal' ? User : Users;
          return (
            <Link
              key={ws.id}
              href={`/workspaces/${ws.id}`}
              className="group flex flex-col justify-between gap-4 rounded-2xl border border-border bg-surface p-5 shadow-xs transition-all hover:border-accent hover:shadow-md"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent/10 text-accent">
                    <Icon size={18} />
                  </span>
                  <div>
                    <p className="font-bold text-foreground">
                      {ws.kind === 'personal' ? 'Personal' : ws.name}
                    </p>
                    <p className="text-xs text-muted">
                      {ws.kind === 'personal' ? 'Untuk kompetisi solo' : `${wsMembers.length} anggota`}
                    </p>
                  </div>
                </div>
                <span className="rounded-md border border-border bg-surface-hover px-2 py-0.5 text-xs font-medium text-muted">
                  {ROLE_LABELS[ws.role]}
                </span>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-accent">
                Buka link hub <ArrowRight size={13} className="transition-transform group-hover:translate-x-0.5" />
              </span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
