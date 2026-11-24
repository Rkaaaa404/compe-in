import { notFound } from 'next/navigation';
import { getCompetitionBySlug } from '@/lib/services/competitions';
import { requirePageUser } from '@/lib/supabase/auth';
import { EditCompetitionClient } from './EditCompetitionClient';

interface PageProps {
  params: Promise<{ slug: string }>;
}

export default async function EditCompetitionPage({ params }: PageProps) {
  const { slug } = await params;
  const { user, role } = await requirePageUser(`/competitions/${slug}/edit`);

  const competition = await getCompetitionBySlug(slug);

  if (!competition) {
    notFound();
  }

  const isAdmin = role === 'admin';
  const canManageAudience = isAdmin || competition.created_by === user.id;

  return (
    <EditCompetitionClient
      competition={competition}
      canManageAudience={canManageAudience}
      isAdmin={isAdmin}
    />
  );
}
