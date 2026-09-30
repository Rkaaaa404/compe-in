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

  // If in production/configured mode and user is not logged in, redirect
  if (process.env.NEXT_PUBLIC_SUPABASE_URL && !process.env.NEXT_PUBLIC_SUPABASE_URL.includes('placeholder')) {
    if (!user) {
      redirect(`/login?redirectTo=/competitions/${slug}/edit`);
    }

    const { data: profile } = await supabase
      .from('users')
      .select('role, email')
      .eq('id', user.id)
      .single();

    const isAdmin =
      profile?.role === 'admin' ||
      (!!process.env.ADMIN_EMAIL &&
        (user.email === process.env.ADMIN_EMAIL || profile?.email === process.env.ADMIN_EMAIL));
    if (competition.created_by !== user.id && !isAdmin) {
      redirect(`/competitions/${slug}`);
    }
  }

  return <EditCompetitionClient competition={competition} />;
}
