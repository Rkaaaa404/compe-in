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
 * 5. No remaining stages:
 *    - 'ended'
 * 6. Empty stages:
 *    - 'unscheduled'
 */
export function computeStatus(
  stages: Stage[],
  now: Date = new Date()
): CompetitionStatus {
  if (!stages || stages.length === 0) return 'unscheduled';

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
 * Find the nearest not-yet-ended registration deadline.
 * Chooses earliest-ending active registration (start <= now < end) first;
 * only when none is active chooses earliest-ending future registration (start > now).
 * Returns null when neither exists.
 */
export function getNearestDeadline(
  stages: Stage[],
  now: Date = new Date()
): Stage | null {
  if (!stages || stages.length === 0) return null;
  const nowMs = now.getTime();

  let earliestActive: Stage | null = null;
  let earliestActiveEnd = Infinity;
  let earliestFuture: Stage | null = null;
  let earliestFutureEnd = Infinity;

  for (const s of stages) {
    if (s.type !== 'registration') continue;
    const startMs = new Date(s.start_date).getTime();
    const endMs = new Date(s.end_date).getTime();

    if (startMs <= nowMs && nowMs < endMs) {
      if (endMs < earliestActiveEnd) {
        earliestActiveEnd = endMs;
        earliestActive = s;
      }
    } else if (startMs > nowMs && endMs > nowMs) {
      if (endMs < earliestFutureEnd) {
        earliestFutureEnd = endMs;
        earliestFuture = s;
      }
    }
  }

  return earliestActive ?? earliestFuture ?? null;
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

/**
 * Determine the next active round/stage when a participant advances from their
 * current stage (skips pure `announcement` milestones to land on the actual
 * qualifying round, e.g. Top 60 training, Semifinal, or Final).
 */
export function getNextStageAfter(
  stages: Stage[],
  currentStageId: string | null
): Stage | null {
  if (!stages || stages.length === 0) return null;

  const sorted = [...stages].sort((a, b) => a.sort_order - b.sort_order);

  if (currentStageId) {
    const cur = sorted.find((s) => s.id === currentStageId);
    if (cur) {
      const after = sorted.filter((s) => s.sort_order > cur.sort_order);
      if (after.length === 0) return null;
      return after.find((s) => s.type !== 'announcement') ?? after[0];
    }
  }

  // No current stage recorded yet: advance past the initial submission (or
  // registration if no submission stage exists) and any announcement milestone.
  const firstSubIdx = sorted.findIndex((s) => s.type === 'submission');
  const firstRegIdx = sorted.findIndex((s) => s.type === 'registration');
  const baseIdx = firstSubIdx >= 0 ? firstSubIdx : firstRegIdx;
  const candidates = baseIdx >= 0 ? sorted.slice(baseIdx + 1) : sorted;
  return (
    candidates.find((s) => s.type !== 'announcement' && s.type !== 'registration') ??
    candidates.find((s) => s.type !== 'announcement') ??
    candidates[0] ??
    null
  );
}
