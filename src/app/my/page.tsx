import type { Metadata } from 'next';
import { Suspense } from 'react';
import { requirePageUser } from '@/lib/supabase/auth';
import { getUserCompetitions } from '@/lib/services/user-competitions';
import { checkTimeConflicts } from '@/lib/services/conflicts';
import { MyCompetitionsClient } from '@/components/my/MyCompetitionsClient';
import MyCompetitionsLoading from './loading';

export const metadata: Metadata = {
  title: 'Kompetisi Saya | Compe-In',
  description:
    'Pantau status keikutsertaan, linimasa tahapan, bentrok jadwal, dan pengingat deadline kompetisi yang Anda ikuti.',
};

export const dynamic = 'force-dynamic';

async function MyPageData({ userId }: { userId: string }) {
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
        <MyPageData userId={user.id} />
      </Suspense>
    </div>
  );
}
