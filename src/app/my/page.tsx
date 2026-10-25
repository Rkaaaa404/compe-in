import type { Metadata } from 'next';
import { Suspense } from 'react';
import { requirePageUser } from '@/lib/supabase/auth';
import { getUserCompetitions } from '@/lib/services/user-competitions';
import { checkTimeConflicts } from '@/lib/services/conflicts';
import { MyCompetitionsClient } from '@/components/my/MyCompetitionsClient';
import MyCompetitionsLoading from './loading';

export const metadata: Metadata = {
  title: 'Timeline & Kompetisi Saya | Compe-In',
  description:
    'Kelola kompetisi yang Anda ikuti, pantau Gantt chart tahapan, dan deteksi bentrok jadwal secara otomatis.',
};

export const dynamic = 'force-dynamic';

async function MyCompetitionsData({ userId }: { userId: string }) {
  const [competitions, conflictsResult] = await Promise.all([
    getUserCompetitions(userId),
    checkTimeConflicts(userId),
  ]);

  return (
    <MyCompetitionsClient
      initialCompetitions={competitions}
      initialConflicts={conflictsResult.conflicts}
    />
  );
}

export default async function MyPage() {
  const { user } = await requirePageUser('/my');

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <Suspense fallback={<MyCompetitionsLoading />}>
        <MyCompetitionsData userId={user.id} />
      </Suspense>
    </div>
  );
}
