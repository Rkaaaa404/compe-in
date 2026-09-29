import type { Stage, CompetitionStatus } from '@/types';

/**
 * Compute competition status from its stages.
 * This runs on the server (API routes / RSC) — not in the DB.
 *
 * Rules:
 * - `open`:         has a future registration stage (end_date > now)
 * - `closing_soon`: nearest registration end_date is within 7 days
 * - `ongoing`:      has active non-registration stages (start_date <= now <= end_date)
 * - `ended`:        all stages have end_date < now
 */
export function computeStatus(stages: Stage[]): CompetitionStatus {
  if (stages.length === 0) return 'ended';

  const now = new Date();

  // Find registration stages with future end dates
  const openRegistrations = stages.filter(
    (s) => s.type === 'registration' && new Date(s.end_date) > now
  );

  if (openRegistrations.length > 0) {
    // Check if the nearest registration deadline is within 7 days
    const nearestDeadline = openRegistrations.reduce((nearest, s) => {
      const endDate = new Date(s.end_date);
      return endDate < nearest ? endDate : nearest;
    }, new Date(openRegistrations[0].end_date));

    const daysUntil = Math.ceil(
      (nearestDeadline.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)
    );

    return daysUntil <= 7 ? 'closing_soon' : 'open';
  }

  // Check for ongoing non-registration stages
  const hasOngoing = stages.some(
    (s) =>
      s.type !== 'registration' &&
      new Date(s.start_date) <= now &&
      new Date(s.end_date) >= now
  );

  if (hasOngoing) return 'ongoing';

  // Check if there are any future stages at all
  const hasFuture = stages.some((s) => new Date(s.start_date) > now);
  if (hasFuture) return 'ongoing';

  return 'ended';
}

/**
 * Find the nearest registration deadline from a list of stages.
 * Returns null if no future registration stage exists.
 */
export function getNearestDeadline(stages: Stage[]): Stage | null {
  const now = new Date();

  const futureRegs = stages
    .filter((s) => s.type === 'registration' && new Date(s.end_date) > now)
    .sort(
      (a, b) =>
        new Date(a.end_date).getTime() - new Date(b.end_date).getTime()
    );

  return futureRegs[0] ?? null;
}
