import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requirePageUser } from '@/lib/supabase/auth';
import { getProjectOverview } from '@/lib/services/project-management';
import { ProjectOverviewClient } from '@/components/projects/ProjectOverviewClient';
import { ServiceError } from '@/lib/services/errors';

export const metadata: Metadata = {
  title: 'Workspace Tim | Compe-In',
  description: 'Kelola rencana kerja dan linimasa proyek kompetisi tim.',
};

export const dynamic = 'force-dynamic';

interface WorkspacePageProps {
  params: Promise<{ id: string }>;
}

export default async function WorkspacePage({ params }: WorkspacePageProps) {
  const { id } = await params;
  await requirePageUser(`/workspaces/${id}`);

  try {
    const overview = await getProjectOverview({ workspace_id: id });

    // Verify workspace exists and belongs to overview
    const currentWs = overview.workspaces.find((w) => w.id === id);
    if (!currentWs) {
      notFound();
    }

    return (
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <ProjectOverviewClient
          initialOverview={overview}
          initialWorkspaceId={id}
        />
      </div>
    );
  } catch (err: unknown) {
    if (err instanceof ServiceError && (err.status === 404 || err.status === 403)) {
      notFound();
    }
    throw err;
  }
}
