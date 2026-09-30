import type { Metadata } from 'next';
import { Suspense } from 'react';
import { createClient } from '@/lib/supabase/server';
import { getUserCompetitions } from '@/lib/services/user-competitions';
import { checkTimeConflicts } from '@/lib/services/conflicts';
import { MyCompetitionsClient } from '@/components/my/MyCompetitionsClient';
import { MyLoginPrompt } from '@/components/my/MyLoginPrompt';

export const metadata: Metadata = {
  title: 'Timeline & Kompetisi Saya | Compe-In',
  description:
    'Kelola kompetisi yang Anda ikuti, pantau Gantt chart tahapan, dan deteksi bentrok jadwal secara otomatis.',
};

export const dynamic = 'force-dynamic';

export default async function MyPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <MyLoginPrompt />
      </div>
    );
  }

  const [competitions, conflictsResult] = await Promise.all([
    getUserCompetitions(user.id),
    checkTimeConflicts(user.id),
  ]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <Suspense
        fallback={
          <div className="space-y-6 animate-pulse">
            <div className="h-10 bg-surface rounded-2xl w-64" />
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="h-24 bg-surface rounded-2xl" />
              <div className="h-24 bg-surface rounded-2xl" />
              <div className="h-24 bg-surface rounded-2xl" />
              <div className="h-24 bg-surface rounded-2xl" />
            </div>
            <div className="h-96 bg-surface rounded-2xl" />
          </div>
        }
      >
        <MyCompetitionsClient
          initialCompetitions={competitions}
          initialConflicts={conflictsResult.conflicts}
        />
      </Suspense>
    </div>
  );
}
