import type { Metadata } from 'next';
import { Suspense } from 'react';
import { requirePageUser, getCatalogAccess } from '@/lib/supabase/auth';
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
  const { supabase } = await requirePageUser('/dashboard');

  const [competitions, upcomingDeadlines, { canCreateCompetition }] = await Promise.all([
    getAllCompetitionCards(),
    getUpcomingDeadlines(5),
    getCatalogAccess(supabase),
  ]);

  return (
    <DashboardClient
      initialCompetitions={competitions}
      upcomingDeadlines={upcomingDeadlines}
      canCreateCompetition={canCreateCompetition}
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
