import type { Metadata } from 'next';
import { requirePageUser } from '@/lib/supabase/auth';
import { listMyWorkspaces } from '@/lib/services/workspaces';
import { WorkspaceListClient } from '@/components/workspaces/WorkspaceListClient';

export const metadata: Metadata = {
  title: 'Tim Saya | Compe-In',
  description: 'Kelola tim kompetisi, anggota, undangan, dan link hub per kompetisi.',
};

export const dynamic = 'force-dynamic';

export default async function WorkspacesPage() {
  await requirePageUser('/workspaces');
  const { workspaces, members } = await listMyWorkspaces();

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <WorkspaceListClient workspaces={workspaces} members={members} />
    </div>
  );
}
