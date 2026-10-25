import type { Metadata } from 'next';
import { requirePageUser } from '@/lib/supabase/auth';
import { NewCompetitionClient } from '@/components/competitions/NewCompetitionClient';

export const metadata: Metadata = {
  title: 'Tambah Kompetisi Baru | Compe-In',
  description:
    'Daftarkan kompetisi baru agar terorganisir di kalender dan dapat dilacak jadwalnya.',
};

export const dynamic = 'force-dynamic';

export default async function NewCompetitionPage() {
  await requirePageUser('/competitions/new');
  return <NewCompetitionClient />;
}
