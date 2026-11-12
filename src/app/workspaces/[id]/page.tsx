import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requirePageUser } from '@/lib/supabase/auth';
import { listMyWorkspaces } from '@/lib/services/workspaces';
import { ServiceError } from '@/lib/services/errors';
import { TeamWorkspaceClient } from '@/components/workspaces/TeamWorkspaceClient';

export const metadata: Metadata = {
  title: 'Workspace Tim | Compe-In',
  description: 'Anggota tim dan link hub setiap kompetisi dalam satu tempat.',
};

export const dynamic = 'force-dynamic';

interface WorkspacePageProps {
  params: Promise<{ id: string }>;
}

export default async function WorkspacePage({ params }: WorkspacePageProps) {
  const { id } = await params;
  const { user } = await requirePageUser(`/workspaces/${id}`);

  let listing;
  try {
    listing = await listMyWorkspaces(id);
  } catch (err: unknown) {
    if (err instanceof ServiceError && (err.status === 404 || err.status === 403 || err.status === 400)) {
      notFound();
    }
    throw err;
  }

  const workspace = listing.workspaces.find((w) => w.id === id);
  if (!workspace) notFound();

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <TeamWorkspaceClient
        workspace={workspace}
        members={listing.members}
        currentUserId={user.id}
      />
    </div>
  );
}
