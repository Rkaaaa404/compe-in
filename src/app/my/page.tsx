import type { Metadata } from 'next';
import { Suspense } from 'react';
import { requirePageUser } from '@/lib/supabase/auth';
import { getUserCompetitions } from '@/lib/services/user-competitions';
import { checkTimeConflicts } from '@/lib/services/conflicts';
import { getProjectOverview } from '@/lib/services/project-management';
import { MyCompetitionsClient } from '@/components/my/MyCompetitionsClient';
import { ProjectOverviewClient } from '@/components/projects/ProjectOverviewClient';
import MyCompetitionsLoading from './loading';

export const metadata: Metadata = {
  title: 'Manajemen Proyek & Timeline | Compe-In',
  description:
    'Kelola proyek persiapan kompetisi, jadwal sub-tugas tim, dependensi, dan pantau linimasa kompetisi secara otomatis.',
};

export const dynamic = 'force-dynamic';

async function MyPageData({ userId }: { userId: string }) {
  const [competitions, conflictsResult, overview] = await Promise.all([
    getUserCompetitions(userId),
    checkTimeConflicts(userId),
    getProjectOverview(),
  ]);

  const registrationPanel = (
    <MyCompetitionsClient
      initialCompetitions={competitions}
      initialConflicts={conflictsResult.conflicts}
    />
  );

  return (
    <ProjectOverviewClient
      initialOverview={overview}
      registrationPanel={registrationPanel}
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
