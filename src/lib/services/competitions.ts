import { createClient } from '@/lib/supabase/server';
import { computeStatus, getNearestDeadline } from '@/lib/utils/status';
import { daysUntil } from '@/lib/utils/dates';
import type {
  Competition,
  CompetitionCard,
  CompetitionCategory,
  CompetitionLevel,
  CompetitionStatus,
  CompetitionWithStages,
  Stage,
} from '@/types';

// ---------------------------------------------------------------------------
// Search / Filter parameters
// ---------------------------------------------------------------------------

export interface SearchParams {
  query?: string;
  category?: CompetitionCategory;
  level?: CompetitionLevel;
  status?: CompetitionStatus;
  isFree?: boolean;
  limit?: number;
  offset?: number;
}

// ---------------------------------------------------------------------------
// searchCompetitions — used by Dashboard and Chatbot
// ---------------------------------------------------------------------------

export async function searchCompetitions(
  params: SearchParams
): Promise<CompetitionCard[]> {
  const supabase = await createClient();
  const { query, category, level, isFree, limit = 50, offset = 0 } = params;

  // Build the query
  let q = supabase
    .from('competitions')
    .select('*, stages(*)')
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (query) {
    q = q.ilike('name', `%${query}%`);
  }
  if (category) {
    q = q.eq('category', category);
  }
  if (level) {
    q = q.eq('level', level);
  }

  const { data, error } = await q;

  if (error) throw error;
  if (!data) return [];

  // Compute status and nearest deadline on-read
  let results: CompetitionCard[] = data.map((row) => {
    const stages = (row.stages ?? []) as Stage[];
    const status = computeStatus(stages);
    const nearestStage = getNearestDeadline(stages);

    return {
      ...row,
      stages: undefined, // Don't leak full stages in card view
      status,
      nearest_deadline: nearestStage?.end_date ?? null,
      days_remaining: nearestStage ? daysUntil(nearestStage.end_date) : null,
      is_joined: false, // Will be enriched per-user if needed
    } as CompetitionCard;
  });

  // Post-filter by computed status
  if (params.status) {
    results = results.filter((c) => c.status === params.status);
  }

  // Post-filter by free/paid (requires checking stages)
  if (isFree !== undefined) {
    results = results.filter((c) => {
      const stages = (data.find((d) => d.id === c.id)?.stages ?? []) as Stage[];
      const regStages = stages.filter((s) => s.type === 'registration');
      if (regStages.length === 0) return isFree;
      return isFree
        ? regStages.some((s) => s.is_free)
        : regStages.some((s) => !s.is_free);
    });
  }

  return results;
}

// ---------------------------------------------------------------------------
// getCompetitionDetail — used by Detail page and Chatbot
// ---------------------------------------------------------------------------

export async function getCompetitionBySlug(
  slug: string
): Promise<CompetitionWithStages | null> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('competitions')
    .select('*, stages(*)')
    .eq('slug', slug)
    .single();

  if (error || !data) return null;

  const stages = ((data.stages ?? []) as Stage[]).sort(
    (a, b) => a.sort_order - b.sort_order
  );

  return {
    ...data,
    stages,
    status: computeStatus(stages),
  } as CompetitionWithStages;
}

export async function getCompetitionById(
  id: string
): Promise<CompetitionWithStages | null> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('competitions')
    .select('*, stages(*)')
    .eq('id', id)
    .single();

  if (error || !data) return null;

  const stages = ((data.stages ?? []) as Stage[]).sort(
    (a, b) => a.sort_order - b.sort_order
  );

  return {
    ...data,
    stages,
    status: computeStatus(stages),
  } as CompetitionWithStages;
}

// ---------------------------------------------------------------------------
// getUpcomingDeadlines — used by Dashboard and Chatbot
// ---------------------------------------------------------------------------

export async function getUpcomingDeadlines(
  limit: number = 5
): Promise<{ competition: Competition; stage: Stage; days_remaining: number }[]> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('stages')
    .select('*, competition:competitions(*)')
    .eq('type', 'registration')
    .gt('end_date', new Date().toISOString())
    .order('end_date', { ascending: true })
    .limit(limit);

  if (error || !data) return [];

  return data.map((row) => ({
    competition: row.competition as unknown as Competition,
    stage: row as unknown as Stage,
    days_remaining: daysUntil(row.end_date),
  }));
}
