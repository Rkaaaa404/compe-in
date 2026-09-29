import type { ConflictCheckResult, TimeConflict, Stage } from '@/types';
import { getUserCompetitions } from './user-competitions';
import { getCompetitionById } from './competitions';

// ---------------------------------------------------------------------------
// checkTimeConflicts — used by Timeline UI and Chatbot
//
// Algorithm:
// For each pair of joined competitions, check if any attendance-required
// stages overlap. Overlap = S_a.start < S_b.end AND S_b.start < S_a.end
//
// Optional: pass newCompetitionId to check a prospective join against
// existing competitions before the user commits.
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

  // If checking against a new competition, add it to the list
  if (newCompetitionId) {
    const newComp = await getCompetitionById(newCompetitionId);
    if (newComp) {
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

  // Compare all pairs
  for (let i = 0; i < comps.length; i++) {
    for (let j = i + 1; j < comps.length; j++) {
      const a = comps[i];
      const b = comps[j];

      for (const sa of a.attendanceStages) {
        for (const sb of b.attendanceStages) {
          const aStart = new Date(sa.start_date);
          const aEnd = new Date(sa.end_date);
          const bStart = new Date(sb.start_date);
          const bEnd = new Date(sb.end_date);

          // Check overlap: A.start < B.end AND B.start < A.end
          if (aStart < bEnd && bStart < aEnd) {
            const overlapStart = aStart > bStart ? aStart : bStart;
            const overlapEnd = aEnd < bEnd ? aEnd : bEnd;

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
              overlap_start: overlapStart.toISOString(),
              overlap_end: overlapEnd.toISOString(),
            });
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
