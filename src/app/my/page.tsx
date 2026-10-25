import type { Metadata } from 'next';
import { Suspense } from 'react';
import { createClient } from '@/lib/supabase/server';
import { getUserCompetitions } from '@/lib/services/user-competitions';
import { checkTimeConflicts } from '@/lib/services/conflicts';
import { MyCompetitionsClient } from '@/components/my/MyCompetitionsClient';
import { MyLoginPrompt } from '@/components/my/MyLoginPrompt';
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

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <Suspense fallback={<MyCompetitionsLoading />}>
        <MyCompetitionsData userId={user.id} />
      </Suspense>
    </div>
  );
}
