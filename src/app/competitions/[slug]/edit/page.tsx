import { notFound, redirect } from 'next/navigation';
import { getCompetitionBySlug } from '@/lib/services/competitions';
import { requirePageUser } from '@/lib/supabase/auth';
import { EditCompetitionClient } from './EditCompetitionClient';

interface PageProps {
  params: Promise<{ slug: string }>;
}

export default async function EditCompetitionPage({ params }: PageProps) {
  const { slug } = await params;
  const { user, supabase } = await requirePageUser(`/competitions/${slug}/edit`);

  const competition = await getCompetitionBySlug(slug);

  if (!competition) {
    notFound();
  }

  const { data: profile } = await supabase
    .from('users')
    .select('role')
    .eq('id', user.id)
    .single();

  const isAdmin = profile?.role === 'admin';
  if (competition.created_by !== user.id && !isAdmin) {
    redirect(`/competitions/${slug}`);
  }

  return <EditCompetitionClient competition={competition} />;
}
