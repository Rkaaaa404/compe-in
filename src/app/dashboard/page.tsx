import type { Metadata } from 'next';
import { Suspense } from 'react';
import { searchCompetitions, getUpcomingDeadlines } from '@/lib/services/competitions';
import { DashboardClient } from '@/components/dashboard/DashboardClient';

export const metadata: Metadata = {
  title: 'Dashboard | Compe-In',
  description:
    'Temukan dan pantau hackathon, CTF, business case, UI/UX, dan kompetisi teknologi terbaik di Indonesia.',
};

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const [competitions, upcomingDeadlines] = await Promise.all([
    searchCompetitions({ limit: 100 }),
    getUpcomingDeadlines(5),
  ]);

  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 text-center text-muted">
          <div className="animate-pulse space-y-4">
            <div className="h-8 bg-surface rounded-xl w-64 mx-auto" />
            <div className="h-4 bg-surface rounded-lg w-96 mx-auto" />
          </div>
        </div>
      }
    >
      <DashboardClient
        initialCompetitions={competitions}
        upcomingDeadlines={upcomingDeadlines}
      />
    </Suspense>
  );
}
