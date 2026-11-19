import {
  FOLLOW_STATUS_GROUPS,
  type ConflictCheckResult,
  type TimeConflict,
  type Stage,
  type JoinedCompetition,
  type CompetitionWithStages,
} from '@/types';
import { getUserCompetitions } from './user-competitions';
import { getCompetitionById } from './competitions';
import { ServiceError } from './errors';

const DONE_STATUS_SET = new Set<string>(FOLLOW_STATUS_GROUPS.done);

// ---------------------------------------------------------------------------
// computeTimeConflicts — pure conflict computation (excludes finished comps)
// ---------------------------------------------------------------------------

export function computeTimeConflicts(
  joined: JoinedCompetition[],
  newCompetition?: CompetitionWithStages | null,
  now: Date = new Date()
): ConflictCheckResult {
  const nowMs = now.getTime();
  interface CompStages {
    id: string;
    name: string;
    slug: string;
    attendanceStages: Stage[];
  }

  // Exclude finished/eliminated/withdrawn competitions so they never pollute
  // active schedule conflict detection.
  const comps: CompStages[] = joined
    .filter((j) => !DONE_STATUS_SET.has(j.user_competition.progress_status))
    .map((j) => ({
      id: j.competition.id,
      name: j.competition.name,
      slug: j.competition.slug,
      attendanceStages: j.stages.filter((s) => s.is_attendance_required),
    }));

  if (newCompetition && !comps.some((c) => c.id === newCompetition.id)) {
    comps.push({
      id: newCompetition.id,
      name: newCompetition.name,
      slug: newCompetition.slug,
      attendanceStages: newCompetition.stages.filter(
        (s) => s.is_attendance_required
      ),
    });
  }

  const conflicts: TimeConflict[] = [];

  // Compare all distinct pairs
  for (let i = 0; i < comps.length; i++) {
    for (let j = i + 1; j < comps.length; j++) {
      const a = comps[i];
      const b = comps[j];

      if (a.id === b.id) continue;

      for (const sa of a.attendanceStages) {
        for (const sb of b.attendanceStages) {
          const aStartMs = new Date(sa.start_date).getTime();
          const aEndMs = new Date(sa.end_date).getTime();
          const bStartMs = new Date(sb.start_date).getTime();
          const bEndMs = new Date(sb.end_date).getTime();

          // Require both intervals to have positive duration (end > start)
          // Zero-duration instants and touching endpoints (A.end == B.start) are not conflicts
          if (aEndMs > aStartMs && bEndMs > bStartMs) {
            if (aStartMs < bEndMs && bStartMs < aEndMs) {
              const overlapStartMs = Math.max(aStartMs, bStartMs);
              const overlapEndMs = Math.min(aEndMs, bEndMs);

              if (overlapEndMs > overlapStartMs && overlapEndMs >= nowMs) {
                conflicts.push({
                  competition_a: { id: a.id, name: a.name, slug: a.slug },
                  competition_b: { id: b.id, name: b.name, slug: b.slug },
                  stage_a: {
                    id: sa.id,
                    name: sa.name,
                    type: sa.type,
                    start_date: sa.start_date,
                    end_date: sa.end_date,
                  },
                  stage_b: {
                    id: sb.id,
                    name: sb.name,
                    type: sb.type,
                    start_date: sb.start_date,
                    end_date: sb.end_date,
                  },
                  overlap_start: new Date(overlapStartMs).toISOString(),
                  overlap_end: new Date(overlapEndMs).toISOString(),
                });
              }
            }
          }
        }
      }
    }
  }

  // Sort conflicts chronologically by closest schedule to today:
  // 1. Earlier overlap_start (ongoing or nearest upcoming) comes first
  // 2. Tie-break by overlap_end ascending
  // 3. Deterministic tie-break by competition and stage names
  conflicts.sort((a, b) => {
    const startA = new Date(a.overlap_start).getTime();
    const startB = new Date(b.overlap_start).getTime();
    if (startA !== startB) {
      return startA - startB;
    }
    const endA = new Date(a.overlap_end).getTime();
    const endB = new Date(b.overlap_end).getTime();
    if (endA !== endB) {
      return endA - endB;
    }
    const compOrder = a.competition_a.name.localeCompare(b.competition_a.name);
    if (compOrder !== 0) return compOrder;
    return a.stage_a.name.localeCompare(b.stage_a.name);
  });

  return {
    has_conflicts: conflicts.length > 0,
    conflicts,
  };
}

// ---------------------------------------------------------------------------
// checkTimeConflicts — used by API routes and Chatbot
// ---------------------------------------------------------------------------

export async function checkTimeConflicts(
  userId: string,
  newCompetitionId?: string
): Promise<ConflictCheckResult> {
  const [joined, newComp] = await Promise.all([
    getUserCompetitions(userId),
    newCompetitionId ? getCompetitionById(newCompetitionId) : Promise.resolve(null),
  ]);

  if (newCompetitionId && !newComp) {
    throw new ServiceError(404, 'Kompetisi tidak ditemukan');
  }

  return computeTimeConflicts(joined, newComp);
}
