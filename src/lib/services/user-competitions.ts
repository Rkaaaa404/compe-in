import { createClient } from '@/lib/supabase/server';
import type {
  JoinedCompetition,
  Stage,
  UserCompetition,
  Competition,
  FollowStatus,
} from '@/types';
import { computeStatus } from '@/lib/utils/status';
import { ServiceError } from '@/lib/services/errors';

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
      competition:competitions(*, stages(*), competition_audiences(workspace_id)),
      registered_stage:stages!fk_user_competitions_stage(*)
    `
    )
    .eq('user_id', userId)
    .order('joined_at', { ascending: false });

  if (error) {
    throw new ServiceError(500, error.message || 'Gagal memuat kompetisi yang diikuti');
  }

  if (!data) return [];

  return data
    .filter((row) => row.competition != null && typeof row.competition === 'object')
    .map((row) => {
      const comp = row.competition as unknown as Competition & {
        stages: Stage[];
        competition_audiences: { workspace_id: string }[];
      };
      const stages = (comp.stages ?? []).sort(
        (a, b) => a.sort_order - b.sort_order
      );

      return {
        user_competition: {
          id: row.id,
          user_id: row.user_id,
          competition_id: row.competition_id,
          registered_stage_id: row.registered_stage_id,
          current_stage_id: row.current_stage_id ?? null,
          fee_paid_idr: row.fee_paid_idr,
          notes: row.notes,
          progress_status: row.progress_status ?? 'interested',
          status_updated_at: row.status_updated_at ?? null,
          joined_at: row.joined_at,
        } as UserCompetition,
        competition: {
          ...comp,
          audience_workspace_ids: comp.competition_audiences.map((audience) => audience.workspace_id),
          status: computeStatus(stages),
        },
        stages,
        registered_stage: (row.registered_stage as unknown as Stage) ?? null,
        current_stage: row.current_stage_id
          ? (stages.find((s) => s.id === row.current_stage_id) ?? null)
          : null,
      };
    });
}

// ---------------------------------------------------------------------------
// joinCompetition
// ---------------------------------------------------------------------------

export async function joinCompetition(params: {
  userId: string;
  competitionId: string;
  registeredStageId?: string | null;
  currentStageId?: string | null;
  feePaidIdr?: number | null;
  notes?: string | null;
  progressStatus?: FollowStatus;
}): Promise<UserCompetition> {
  const supabase = await createClient();

  const patch: Record<string, unknown> = {};
  if ('registeredStageId' in params) {
    patch.registered_stage_id = params.registeredStageId ?? null;
  }
  if ('currentStageId' in params) {
    patch.current_stage_id = params.currentStageId ?? null;
  }
  if ('feePaidIdr' in params) {
    patch.fee_paid_idr = params.feePaidIdr ?? null;
  }
  if ('notes' in params) {
    patch.notes = params.notes ?? null;
  }
  if (params.progressStatus) {
    patch.progress_status = params.progressStatus;
  }

  const { data, error } = await supabase.rpc('upsert_user_competition', {
    p_competition_id: params.competitionId,
    p_patch: patch,
  });

  if (error) {
    if (error.message.includes('tidak ditemukan')) {
      throw new ServiceError(404, error.message);
    }
    if (error.message.includes('registrasi') || error.message.includes('tidak valid') || error.message.includes('Status')) {
      throw new ServiceError(400, error.message);
    }
    throw new ServiceError(500, error.message || 'Gagal menyimpan status keikutsertaan');
  }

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

  if (error) {
    throw new ServiceError(500, error.message || 'Gagal membatalkan keikutsertaan');
  }
}

// ---------------------------------------------------------------------------
// isJoined — quick check if user has joined a competition
// ---------------------------------------------------------------------------

export async function isJoined(
  userId: string,
  competitionId: string
): Promise<boolean> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('user_competitions')
    .select('id')
    .eq('user_id', userId)
    .eq('competition_id', competitionId)
    .maybeSingle();

  if (error) {
    throw new ServiceError(500, error.message || 'Gagal memeriksa status keikutsertaan');
  }

  return !!data;
}
