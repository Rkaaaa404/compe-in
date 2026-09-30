import { createClient } from '@/lib/supabase/server';
import type {
  JoinedCompetition,
  Stage,
  UserCompetition,
  Competition,
} from '@/types';
import { computeStatus } from '@/lib/utils/status';

// ---------------------------------------------------------------------------
// getUserCompetitions — used by "My Competitions" and Chatbot
// ---------------------------------------------------------------------------

export async function getUserCompetitions(
  userId: string
): Promise<JoinedCompetition[]> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('user_competitions')
    .select(
      `
      *,
      competition:competitions(*, stages(*)),
      registered_stage:stages(*)
    `
    )
    .eq('user_id', userId)
    .order('joined_at', { ascending: false });

  if (error || !data) return [];

  return data.map((row) => {
    const comp = row.competition as unknown as Competition & { stages: Stage[] };
    const stages = (comp?.stages ?? []).sort(
      (a, b) => a.sort_order - b.sort_order
    );

    return {
      user_competition: {
        id: row.id,
        user_id: row.user_id,
        competition_id: row.competition_id,
        registered_stage_id: row.registered_stage_id,
        fee_paid_idr: row.fee_paid_idr,
        notes: row.notes,
        joined_at: row.joined_at,
      } as UserCompetition,
      competition: {
        ...comp,
        stages: undefined,
        status: computeStatus(stages),
      } as Competition,
      stages,
      registered_stage: (row.registered_stage as unknown as Stage) ?? null,
    };
  });
}

// ---------------------------------------------------------------------------
// joinCompetition
// ---------------------------------------------------------------------------

export async function joinCompetition(params: {
  userId: string;
  competitionId: string;
  registeredStageId?: string;
  feePaidIdr?: number;
  notes?: string;
}): Promise<UserCompetition> {
  const supabase = await createClient();

  // Check if already joined to update rather than duplicate key error
  const { data: existing } = await supabase
    .from('user_competitions')
    .select('id')
    .eq('user_id', params.userId)
    .eq('competition_id', params.competitionId)
    .maybeSingle();

  if (existing) {
    const { data, error } = await supabase
      .from('user_competitions')
      .update({
        registered_stage_id: params.registeredStageId ?? null,
        fee_paid_idr: params.feePaidIdr ?? null,
        notes: params.notes ?? null,
      })
      .eq('id', existing.id)
      .select()
      .single();

    if (error) throw error;
    return data as UserCompetition;
  }

  const { data, error } = await supabase
    .from('user_competitions')
    .insert({
      user_id: params.userId,
      competition_id: params.competitionId,
      registered_stage_id: params.registeredStageId ?? null,
      fee_paid_idr: params.feePaidIdr ?? null,
      notes: params.notes ?? null,
    })
    .select()
    .single();

  if (error) throw error;
  return data as UserCompetition;
}

// ---------------------------------------------------------------------------
// unjoinCompetition
// ---------------------------------------------------------------------------

export async function unjoinCompetition(
  userId: string,
  competitionId: string
): Promise<void> {
  const supabase = await createClient();

  const { error } = await supabase
    .from('user_competitions')
    .delete()
    .eq('user_id', userId)
    .eq('competition_id', competitionId);

  if (error) throw error;
}

// ---------------------------------------------------------------------------
// isJoined — quick check if user has joined a competition
// ---------------------------------------------------------------------------

export async function isJoined(
  userId: string,
  competitionId: string
): Promise<boolean> {
  const supabase = await createClient();

  const { data } = await supabase
    .from('user_competitions')
    .select('id')
    .eq('user_id', userId)
    .eq('competition_id', competitionId)
    .maybeSingle();

  return !!data;
}
