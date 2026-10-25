import { notFound, redirect } from 'next/navigation';
import { getCompetitionBySlug } from '@/lib/services/competitions';
import { createClient } from '@/lib/supabase/server';
import { EditCompetitionClient } from './EditCompetitionClient';

interface PageProps {
  params: Promise<{ slug: string }>;
}

export default async function EditCompetitionPage({ params }: PageProps) {
  const { slug } = await params;
  const competition = await getCompetitionBySlug(slug);

  if (!competition) {
    notFound();
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(`/login?next=/competitions/${slug}/edit`);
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
