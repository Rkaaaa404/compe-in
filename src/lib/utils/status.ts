import type { Stage, CompetitionStatus } from '@/types';

/**
 * Compute competition status from its stages with strict precedence:
 * 1. Active registration (start <= now < end):
 *    - 'closing_soon' if nearest active end is within 7 * 24 hours
 *    - 'open' otherwise
 * 2. Active non-registration (start <= now < end, or start == end == now for zero-duration instant):
 *    - 'ongoing'
 * 3. Future registration with no active stage:
 *    - 'upcoming'
 * 4. Future non-registration:
 *    - 'upcoming' if no stage has started
 *    - 'ongoing' if at least one stage has started (ongoing between phases)
 * 5. No remaining stages (or empty):
 *    - 'ended'
 */
export function computeStatus(
  stages: Stage[],
  now: Date = new Date()
): CompetitionStatus {
  if (!stages || stages.length === 0) return 'ended';

  const nowMs = now.getTime();

  // 1. Check for active registration (start <= now < end)
  const activeRegistrations = stages.filter((s) => {
    if (s.type !== 'registration') return false;
    const startMs = new Date(s.start_date).getTime();
    const endMs = new Date(s.end_date).getTime();
    return startMs <= nowMs && nowMs < endMs;
  });

  if (activeRegistrations.length > 0) {
    const nearestEndMs = Math.min(
      ...activeRegistrations.map((s) => new Date(s.end_date).getTime())
    );
    const msUntilEnd = nearestEndMs - nowMs;
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    return msUntilEnd <= sevenDaysMs ? 'closing_soon' : 'open';
  }

  // 2. Check for active non-registration
  // Positive duration: start <= now < end
  // Zero-duration instant at now: start == end == now
  const activeNonRegistrations = stages.filter((s) => {
    if (s.type === 'registration') return false;
    const startMs = new Date(s.start_date).getTime();
    const endMs = new Date(s.end_date).getTime();
    return (
      (startMs <= nowMs && nowMs < endMs) ||
      (startMs === endMs && nowMs === startMs)
    );
  });

  if (activeNonRegistrations.length > 0) {
    return 'ongoing';
  }

  // 3. Check for future registration (start > now) with no active stage
  const hasFutureRegistration = stages.some((s) => {
    if (s.type !== 'registration') return false;
    return new Date(s.start_date).getTime() > nowMs;
  });

  if (hasFutureRegistration) {
    return 'upcoming';
  }

  // 4. Future non-registration
  const hasFutureNonRegistration = stages.some((s) => {
    if (s.type === 'registration') return false;
    return new Date(s.start_date).getTime() > nowMs;
  });

  if (hasFutureNonRegistration) {
    const hasAnyStageStarted = stages.some(
      (s) => new Date(s.start_date).getTime() <= nowMs
    );
    return hasAnyStageStarted ? 'ongoing' : 'upcoming';
  }

  // 5. No remaining stages
  return 'ended';
}

/**
 * Find the nearest not-yet-ended registration deadline (including scheduled/upcoming ones).
 * Returns null if no future or open registration stage exists.
 */
export function getNearestDeadline(
  stages: Stage[],
  now: Date = new Date()
): Stage | null {
  const nowMs = now.getTime();

  const notEndedRegs = stages
    .filter((s) => s.type === 'registration' && new Date(s.end_date).getTime() > nowMs)
    .sort(
      (a, b) =>
        new Date(a.end_date).getTime() - new Date(b.end_date).getTime()
    );

  return notEndedRegs[0] ?? null;
}

/**
 * Check if competition data is stale:
 * Null or age strictly greater than 30 days is stale.
 */
export function isDataStale(
  lastVerifiedAt: string | null | undefined,
  now: Date = new Date()
): boolean {
  if (!lastVerifiedAt) return true;
  const verifiedMs = new Date(lastVerifiedAt).getTime();
  if (isNaN(verifiedMs)) return true;
  const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
  return now.getTime() - verifiedMs > thirtyDaysMs;
}
