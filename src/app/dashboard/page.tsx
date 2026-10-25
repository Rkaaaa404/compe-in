import type { Metadata } from 'next';
import { Suspense } from 'react';
import { requirePageUser } from '@/lib/supabase/auth';
import { getAllCompetitionCards, getUpcomingDeadlines } from '@/lib/services/competitions';
import { DashboardClient } from '@/components/dashboard/DashboardClient';
import DashboardLoading from './loading';

export const metadata: Metadata = {
  title: 'Dashboard | Compe-In',
  description:
    'Temukan dan pantau hackathon, CTF, business case, UI/UX, dan kompetisi teknologi terbaik di Indonesia.',
};

export const dynamic = 'force-dynamic';

async function DashboardData() {
  await requirePageUser('/dashboard');

  const [competitions, upcomingDeadlines] = await Promise.all([
    getAllCompetitionCards(),
    getUpcomingDeadlines(5),
  ]);

  return (
    <DashboardClient
      initialCompetitions={competitions}
      upcomingDeadlines={upcomingDeadlines}
    />
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<DashboardLoading />}>
      <DashboardData />
    </Suspense>
  );
}
