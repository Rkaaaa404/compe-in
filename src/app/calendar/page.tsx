import type { Metadata } from 'next';
import { Suspense } from 'react';
import { createClient } from '@/lib/supabase/server';
import { getAllCompetitionsWithStages } from '@/lib/services/competitions';
import { CalendarClient } from '@/components/calendar/CalendarClient';

export const metadata: Metadata = {
  title: 'Kalender Jadwal & Tahapan Kompetisi | Compe-In',
  description:
    'Kalender interaktif untuk memantau batas waktu pendaftaran, pengumpulan karya, webinar, dan jadwal babak final seluruh kompetisi.',
};

export const dynamic = 'force-dynamic';

export default async function CalendarPage() {
  const [competitions, supabase] = await Promise.all([
    getAllCompetitionsWithStages(),
    createClient(),
  ]);

  let userJoinedIds: string[] = [];
  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      const { data: joined } = await supabase
        .from('user_competitions')
        .select('competition_id')
        .eq('user_id', user.id);

      if (joined) {
        userJoinedIds = joined.map((j) => j.competition_id);
      }
    }
  } catch (err) {
    console.warn('Could not fetch user joined competitions for calendar:', err);
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <Suspense
        fallback={
          <div className="space-y-6 animate-pulse">
            <div className="h-10 bg-surface rounded-2xl w-72" />
            <div className="h-14 bg-surface rounded-2xl" />
            <div className="h-[520px] bg-surface rounded-2xl" />
          </div>
        }
      >
        <CalendarClient
          initialCompetitions={competitions}
          userJoinedCompetitionIds={userJoinedIds}
        />
      </Suspense>
    </div>
  );
}
