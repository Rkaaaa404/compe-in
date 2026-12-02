import type { CompetitionWithStagesFormData } from '@/lib/validators/competition';
import { generateSlug } from '@/lib/utils/slug';

export interface CreateCompetitionRpcArgs {
  p_competition: Record<string, unknown>;
  p_stages: Record<string, unknown>[];
}

/**
 * Builds the create_competition_with_stages RPC arguments from validated form data.
 * Shared by the web form (createCompetition) and the Telegram import.
 */
export function toCreateRpcPayload(data: CompetitionWithStagesFormData): CreateCompetitionRpcArgs {
  const c = data.competition;
  return {
    p_competition: {
      name: c.name,
      slug: generateSlug(c.name) || 'kompetisi',
      description: c.description || null,
      category: c.category,
      level: c.level || null,
      organizer: c.organizer || null,
      website_url: c.website_url || null,
      guidebook_url: c.guidebook_url || null,
      source_url: c.source_url || null,
      instagram_url: c.instagram_url || null,
      linkedin_url: c.linkedin_url || null,
      contact_url: c.contact_url || null,
      image_path: c.image_path || null,
      prize_pool_idr: c.prize_pool_idr ?? null,
      prize_details: c.prize_details || null,
      team_size_min: c.team_size_min ?? null,
      team_size_max: c.team_size_max ?? null,
      visibility: c.visibility ?? 'public',
      audience_workspace_ids: c.audience_workspace_ids ?? [],
    },
    p_stages: data.stages.map((s, idx) => ({
      name: s.name,
      type: s.type,
      is_attendance_required: s.is_attendance_required,
      start_date: s.start_date,
      end_date: s.end_date,
      is_free: s.is_free,
      price_idr: s.is_free ? 0 : s.price_idr,
      price_note: s.price_note || null,
      sort_order: s.sort_order ?? idx,
    })),
  };
}
