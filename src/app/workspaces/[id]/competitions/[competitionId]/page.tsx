import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requirePageUser } from '@/lib/supabase/auth';
import { listMyWorkspaces } from '@/lib/services/workspaces';
import { getHub } from '@/lib/services/link-hubs';
import { getCompetitionById } from '@/lib/services/competitions';
import { ServiceError } from '@/lib/services/errors';
import { LinkHubClient } from '@/components/link-hubs/LinkHubClient';

export const metadata: Metadata = {
  title: 'Link Hub | Compe-In',
  description: 'Semua tautan tim untuk satu kompetisi dalam satu tempat.',
};

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface LinkHubPageProps {
  params: Promise<{ id: string; competitionId: string }>;
}

export default async function LinkHubPage({ params }: LinkHubPageProps) {
  const { id, competitionId } = await params;
  if (!UUID.test(id) || !UUID.test(competitionId)) notFound();
  await requirePageUser(`/workspaces/${id}/competitions/${competitionId}`);

  let workspace;
  try {
    workspace = (await listMyWorkspaces(id)).workspaces.find((w) => w.id === id);
  } catch (err: unknown) {
    if (err instanceof ServiceError && err.status < 500) notFound();
    throw err;
  }
  if (!workspace) notFound();

  const hub = await getHub(id, competitionId);
  const canEdit = workspace.role === 'owner' || workspace.role === 'editor';

  if (!hub) {
    // No hub yet: editors may create one for a competition they can see.
    const competition = canEdit ? await getCompetitionById(competitionId) : null;
    if (!competition) notFound();
    return (
      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <LinkHubClient
          workspace={workspace}
          competition={{
            id: competition.id,
            name: competition.name,
            slug: competition.slug,
            organizer: competition.organizer,
            website_url: competition.website_url,
            guidebook_url: competition.guidebook_url,
            instagram_url: competition.instagram_url,
          }}
          hub={null}
          canEdit={canEdit}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <LinkHubClient workspace={workspace} competition={hub.competition} hub={hub} canEdit={canEdit} />
    </div>
  );
}
