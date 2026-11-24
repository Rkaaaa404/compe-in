import type { Metadata } from 'next';
import { Suspense } from 'react';
import { requirePageUser, getCatalogAccess } from '@/lib/supabase/auth';
import { getAllCompetitionsWithStages } from '@/lib/services/competitions';
import { CalendarClient } from '@/components/calendar/CalendarClient';
import { FOLLOW_STATUS_GROUPS } from '@/types';
import CalendarLoading from './loading';

export const metadata: Metadata = {
  title: 'Kalender Jadwal & Tahapan Kompetisi | Compe-In',
  description:
    'Kalender interaktif untuk memantau batas waktu pendaftaran, pengumpulan karya, webinar, dan jadwal babak final seluruh kompetisi.',
};

export const dynamic = 'force-dynamic';

async function CalendarData() {
  const { user, supabase } = await requirePageUser('/calendar');

  const [competitions, { canCreateCompetition }, { data: joined, error }] = await Promise.all([
    getAllCompetitionsWithStages(),
    getCatalogAccess(supabase),
    supabase
      .from('user_competitions')
      .select('competition_id, progress_status')
      .eq('user_id', user.id),
  ]);
  let userJoinedIds: string[] = [];

  if (error) {
    console.warn('Could not fetch user joined competitions for calendar:', error);
  } else if (joined) {
    const doneSet = new Set<string>(FOLLOW_STATUS_GROUPS.done);
    userJoinedIds = joined
      .filter((j) => !doneSet.has(j.progress_status))
      .map((j) => j.competition_id);
  }

  return (
    <CalendarClient
      initialCompetitions={competitions}
      userJoinedCompetitionIds={userJoinedIds}
      canCreateCompetition={canCreateCompetition}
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
