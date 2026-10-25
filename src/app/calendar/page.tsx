import type { Metadata } from 'next';
import { Suspense } from 'react';
import { createClient } from '@/lib/supabase/server';
import { getAllCompetitionsWithStages } from '@/lib/services/competitions';
import { CalendarClient } from '@/components/calendar/CalendarClient';
import CalendarLoading from './loading';

export const metadata: Metadata = {
  title: 'Kalender Jadwal & Tahapan Kompetisi | Compe-In',
  description:
    'Kalender interaktif untuk memantau batas waktu pendaftaran, pengumpulan karya, webinar, dan jadwal babak final seluruh kompetisi.',
};

export const dynamic = 'force-dynamic';

async function CalendarData() {
  const [competitions, supabase] = await Promise.all([
    getAllCompetitionsWithStages(),
    createClient(),
  ]);

  let userJoinedIds: string[] = [];
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    const { data: joined, error } = await supabase
      .from('user_competitions')
      .select('competition_id')
      .eq('user_id', user.id);

    if (error) {
      console.warn('Could not fetch user joined competitions for calendar:', error);
    } else if (joined) {
      userJoinedIds = joined.map((j) => j.competition_id);
    }
  }

  return (
    <CalendarClient
      initialCompetitions={competitions}
      userJoinedCompetitionIds={userJoinedIds}
    />
  );
}

export default function CalendarPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <Suspense fallback={<CalendarLoading />}>
        <CalendarData />
      </Suspense>
    </div>
  );
}
