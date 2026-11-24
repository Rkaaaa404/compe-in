import { computeTimeConflicts } from '@/lib/services/conflicts';
import { getNearestDeadline } from '@/lib/utils/status';
import { daysUntil, formatIDR } from '@/lib/utils/dates';
import { CATEGORY_LABELS, type CompetitionWithStages, type JoinedCompetition } from '@/types';

export interface Recommendation {
  competition: CompetitionWithStages;
  score: number;
  reasons: string[];
  conflicts_with: string[];
}

/**
 * Deterministic, explainable ranking of competitions the user can still join.
 * Signals: category/level overlap with what they follow, registration window,
 * cost, prize, and attendance clashes with their schedule (a penalty, not a
 * filter, so the model can mention it). Every point awarded has a reason.
 */
export function recommendCompetitions(
  catalog: CompetitionWithStages[],
  joined: JoinedCompetition[],
  now: Date = new Date(),
  limit = 5
): Recommendation[] {
  const joinedIds = new Set(joined.map((j) => j.competition.id));
  const categoryCount = new Map<string, number>();
  const levelCount = new Map<string, number>();
  for (const j of joined) {
    categoryCount.set(j.competition.category, (categoryCount.get(j.competition.category) ?? 0) + 1);
    if (j.competition.level) levelCount.set(j.competition.level, (levelCount.get(j.competition.level) ?? 0) + 1);
  }
  const total = Math.max(joined.length, 1);

  const scored: Recommendation[] = [];
  for (const c of catalog) {
    if (joinedIds.has(c.id)) continue;
    if (!['open', 'closing_soon', 'upcoming'].includes(c.status)) continue;

    let score = 0;
    const reasons: string[] = [];

    const sameCategory = categoryCount.get(c.category) ?? 0;
    if (sameCategory > 0) {
      score += 3 * (sameCategory / total) + 1;
      reasons.push(`Sesuai minatmu: kategori ${CATEGORY_LABELS[c.category]} (${sameCategory} lomba serupa kamu ikuti)`);
    }
    if (c.level && (levelCount.get(c.level) ?? 0) > 0) {
      score += 0.5;
      reasons.push(`Tingkat ${c.level === 'national' ? 'nasional' : 'internasional'} seperti lomba yang kamu ikuti`);
    }

    const registration = getNearestDeadline(c.stages, now);
    if (c.status === 'closing_soon' && registration) {
      score += 2.5;
      reasons.push(`Pendaftaran segera ditutup: ${daysUntil(registration.end_date, now)} hari lagi`);
    } else if (c.status === 'open' && registration) {
      score += 2;
      reasons.push(`Pendaftaran masih buka (${daysUntil(registration.end_date, now)} hari lagi)`);
    } else if (c.status === 'upcoming') {
      score += 1;
      reasons.push('Pendaftaran akan segera dibuka');
    }

    if (registration?.is_free) {
      score += 1;
      reasons.push('Pendaftaran gratis');
    }
    if (c.prize_pool_idr && c.prize_pool_idr > 0) {
      score += 0.5;
      reasons.push(`Total hadiah ${formatIDR(c.prize_pool_idr)}`);
    }
    if (c.team_size_max === 1) reasons.push('Bisa ikut sendiri (individu)');
    else if (c.team_size_min && c.team_size_max) reasons.push(`Tim ${c.team_size_min}–${c.team_size_max} orang`);

    const { conflicts } = computeTimeConflicts(joined, c, now);
    const conflictsWith = [
      ...new Set(
        conflicts.map((k) => (k.competition_a.id === c.id ? k.competition_b.name : k.competition_a.name))
      ),
    ];
    if (conflictsWith.length > 0) score -= 3;

    scored.push({ competition: c, score: Math.round(score * 100) / 100, reasons, conflicts_with: conflictsWith });
  }

  return scored
    .sort(
      (a, b) =>
        b.score - a.score ||
        (getNearestDeadline(a.competition.stages, now)?.end_date ?? '9').localeCompare(
          getNearestDeadline(b.competition.stages, now)?.end_date ?? '9'
        )
    )
    .slice(0, limit);
}
