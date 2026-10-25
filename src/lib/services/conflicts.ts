import type { ConflictCheckResult, TimeConflict, Stage } from '@/types';
import { getUserCompetitions } from './user-competitions';
import { getCompetitionById } from './competitions';
import { ServiceError } from './errors';

// ---------------------------------------------------------------------------
// checkTimeConflicts — used by Timeline UI and Chatbot
// ---------------------------------------------------------------------------

export async function checkTimeConflicts(
  userId: string,
  newCompetitionId?: string
): Promise<ConflictCheckResult> {
  const joined = await getUserCompetitions(userId);

  // Collect all competitions with their attendance-required stages
  interface CompStages {
    id: string;
    name: string;
    slug: string;
    attendanceStages: Stage[];
  }

  const comps: CompStages[] = joined.map((j) => ({
    id: j.competition.id,
    name: j.competition.name,
    slug: j.competition.slug,
    attendanceStages: j.stages.filter((s) => s.is_attendance_required),
  }));

  // If checking against a new competition, verify existence and add only if absent
  if (newCompetitionId) {
    const newComp = await getCompetitionById(newCompetitionId);
    if (!newComp) {
      throw new ServiceError(404, 'Kompetisi tidak ditemukan');
    }

    if (!comps.some((c) => c.id === newComp.id)) {
      comps.push({
        id: newComp.id,
        name: newComp.name,
        slug: newComp.slug,
        attendanceStages: newComp.stages.filter(
          (s) => s.is_attendance_required
        ),
      });
    }
  }

  const conflicts: TimeConflict[] = [];

  // Compare all distinct pairs
  for (let i = 0; i < comps.length; i++) {
    for (let j = i + 1; j < comps.length; j++) {
      const a = comps[i];
      const b = comps[j];

      // Never compare a competition with itself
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

              if (overlapEndMs > overlapStartMs) {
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

  return {
    has_conflicts: conflicts.length > 0,
    conflicts,
  };
}
