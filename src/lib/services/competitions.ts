import { createClient } from '@/lib/supabase/server';
import { computeStatus, getNearestDeadline } from '@/lib/utils/status';
import { daysUntil } from '@/lib/utils/dates';
import { generateSlug } from '@/lib/utils/slug';
import type { CompetitionWithStagesFormData } from '@/lib/validators/competition';
import { ServiceError } from '@/lib/services/errors';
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
  status?: CompetitionStatus | 'registration_open';
  isFree?: boolean;
  sortBy?: 'deadline' | 'newest' | 'name';
  limit?: number;
  offset?: number;
}

// ---------------------------------------------------------------------------
// searchCompetitions — used by Dashboard and Chatbot
// ---------------------------------------------------------------------------

function extractAudienceWorkspaceIds(row: Record<string, unknown>): string[] {
  if (Array.isArray(row.audience_workspace_ids)) {
    return (row.audience_workspace_ids as unknown[])
      .filter((id): id is string => typeof id === 'string');
  }
  if (Array.isArray(row.competition_audiences)) {
    return (row.competition_audiences as Array<{ workspace_id?: unknown }>)
      .map((entry) => entry?.workspace_id)
      .filter((id): id is string => typeof id === 'string');
  }
  return [];
}

function normalizeCompetition(row: Record<string, unknown>): Competition {
  const rawPrize = row.prize_pool_idr;
  const prizePoolIdr =
    typeof rawPrize === 'number'
      ? rawPrize
      : typeof rawPrize === 'string' && rawPrize.trim() !== ''
      ? Number(rawPrize)
      : null;

  return {
    id: row.id as string,
    created_by: row.created_by as string,
    name: row.name as string,
    slug: row.slug as string,
    description: (row.description as string) || null,
    category: row.category as CompetitionCategory,
    level: (row.level as CompetitionLevel) || null,
    organizer: (row.organizer as string) || null,
    website_url: (row.website_url as string) || null,
    guidebook_url: (row.guidebook_url as string) || null,
    source_url: (row.source_url as string) || null,
    instagram_url: (row.instagram_url as string) || null,
    linkedin_url: (row.linkedin_url as string) || null,
    contact_url: (row.contact_url as string) || null,
    image_path: (row.image_path as string) || null,
    prize_pool_idr: prizePoolIdr,
    prize_details: (row.prize_details as string) || null,
    team_size_min: typeof row.team_size_min === 'number' ? row.team_size_min : null,
    team_size_max: typeof row.team_size_max === 'number' ? row.team_size_max : null,
    visibility: (row.visibility as 'public' | 'teams') || 'public',
    audience_workspace_ids: extractAudienceWorkspaceIds(row),
    status: (row.status as CompetitionStatus) || 'upcoming',
    created_at: row.created_at as string,
    updated_at: row.updated_at as string,
    last_verified_at: (row.last_verified_at as string) || null,
  };
}

export async function getAllCompetitionCards(): Promise<CompetitionCard[]> {
  const supabase = await createClient();
  const allRows: Record<string, unknown>[] = [];
  const pageSize = 1000;
  let from = 0;

  while (true) {
    const { data, error } = await supabase
      .from('competitions')
      .select('*, stages(*), competition_audiences(workspace_id)')
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, from + pageSize - 1);

    if (error) {
      throw new ServiceError(500, error.message || 'Gagal memuat katalog kompetisi');
    }

    if (!data || data.length === 0) break;
    allRows.push(...data);
    if (data.length < pageSize) break;
    from += pageSize;
  }

  return allRows.map(rowToCompetitionCard);
}

function rowToCompetitionCard(row: Record<string, unknown>): CompetitionCard {
  const rawStages = Array.isArray(row.stages) ? row.stages : [];
  const stages = (rawStages as Stage[]).sort(
    (a, b) =>
      a.sort_order - b.sort_order ||
      new Date(a.start_date).getTime() - new Date(b.start_date).getTime()
  );
  const status = computeStatus(stages);
  const nearestStage = getNearestDeadline(stages);
  const regStages = stages.filter((s) => s.type === 'registration');
  const isFreeComp =
    regStages.length > 0
      ? regStages.some((s) => s.is_free)
      : stages.length > 0 && stages.every((s) => s.is_free)
      ? true
      : null;
  const paidRegStages = regStages.filter(
    (s) => !s.is_free && typeof s.price_idr === 'number' && s.price_idr > 0
  );
  const minPrice =
    paidRegStages.length > 0
      ? Math.min(...paidRegStages.map((s) => s.price_idr || 0))
      : null;

  const base = normalizeCompetition(row);
  return {
    ...base,
    status,
    nearest_deadline: nearestStage?.end_date ?? null,
    nearest_stage_name: nearestStage?.name ?? null,
    days_remaining: nearestStage ? daysUntil(nearestStage.end_date) : null,
    is_joined: false,
    is_free: isFreeComp,
    min_price_idr: minPrice,
    stages_count: stages.length,
  };
}

export async function searchCompetitions(
  params: SearchParams
): Promise<CompetitionCard[]> {
  const { query, category, level, status, isFree, sortBy, limit = 50, offset = 0 } = params;
  const catalog = await getAllCompetitionCards();

  let filtered = catalog;

  if (query) {
    const tokens = query
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length > 0);

    if (tokens.length > 0) {
      filtered = filtered.filter((c) => {
        const combined = `${c.name} ${c.organizer ?? ''} ${c.description ?? ''}`.toLowerCase();
        return tokens.every((token) => combined.includes(token));
      });
    }
  }

  if (category) {
    filtered = filtered.filter((c) => c.category === category);
  }

  if (level) {
    filtered = filtered.filter((c) => c.level === level);
  }

  if (status) {
    if (status === 'registration_open') {
      filtered = filtered.filter((c) => c.status === 'open' || c.status === 'closing_soon');
    } else {
      filtered = filtered.filter((c) => c.status === status);
    }
  }

  if (isFree !== undefined) {
    filtered = filtered.filter((c) => c.is_free === isFree);
  }

  if (sortBy) {
    filtered = [...filtered].sort((a, b) => {
      if (sortBy === 'deadline') {
        if (!a.nearest_deadline && !b.nearest_deadline) return 0;
        if (!a.nearest_deadline) return 1;
        if (!b.nearest_deadline) return -1;
        return (
          new Date(a.nearest_deadline).getTime() -
          new Date(b.nearest_deadline).getTime()
        );
      }
      if (sortBy === 'newest') {
        return (
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        );
      }
      if (sortBy === 'name') {
        return a.name.localeCompare(b.name);
      }
      return 0;
    });
  }

  return filtered.slice(offset, offset + limit);
}

// ---------------------------------------------------------------------------
// getAllCompetitionsWithStages — used by Calendar and Gantt Timeline
// ---------------------------------------------------------------------------

export async function getAllCompetitionsWithStages(): Promise<CompetitionWithStages[]> {
  const supabase = await createClient();
  const allRows: Record<string, unknown>[] = [];
  const pageSize = 1000;
  let from = 0;

  while (true) {
    const { data, error } = await supabase
      .from('competitions')
      .select('*, stages(*), competition_audiences(workspace_id)')
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, from + pageSize - 1);

    if (error) {
      throw new ServiceError(500, error.message || 'Gagal memuat kompetisi dari database');
    }

    if (!data || data.length === 0) break;
    allRows.push(...data);
    if (data.length < pageSize) break;
    from += pageSize;
  }

  return allRows.map((row) => {
    const rawStages = Array.isArray(row.stages) ? row.stages : [];
    const stages = (rawStages as Stage[]).sort(
      (a, b) =>
        new Date(a.start_date).getTime() - new Date(b.start_date).getTime() ||
        a.sort_order - b.sort_order
    );

    const base = normalizeCompetition(row);
    return {
      ...base,
      stages,
      status: computeStatus(stages),
    } as CompetitionWithStages;
  });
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
    .select('*, stages(*), competition_audiences(workspace_id)')
    .eq('slug', slug)
    .maybeSingle();

  if (error) {
    throw new ServiceError(500, error.message || 'Gagal memuat detail kompetisi');
  }

  if (!data) return null;

  const rawStages = Array.isArray(data.stages) ? data.stages : [];
  const stages = (rawStages as Stage[]).sort(
    (a, b) => a.sort_order - b.sort_order
  );

  const base = normalizeCompetition(data as Record<string, unknown>);
  return {
    ...base,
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
    .select('*, stages(*), competition_audiences(workspace_id)')
    .eq('id', id)
    .maybeSingle();

  if (error) {
    throw new ServiceError(500, error.message || 'Gagal memuat detail kompetisi');
  }

  if (!data) return null;

  const rawStages = Array.isArray(data.stages) ? data.stages : [];
  const stages = (rawStages as Stage[]).sort(
    (a, b) => a.sort_order - b.sort_order
  );

  const base = normalizeCompetition(data as Record<string, unknown>);
  return {
    ...base,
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
  const now = new Date();
  const nowIso = now.toISOString();

  const { data, error } = await supabase
    .from('stages')
    .select('*, competition:competitions(*, competition_audiences(workspace_id))')
    .eq('type', 'registration')
    .lte('start_date', nowIso)
    .gt('end_date', nowIso)
    .order('end_date', { ascending: true })
    .limit(limit);

  if (error) {
    throw new ServiceError(500, error.message || 'Gagal memuat batas waktu terdekat');
  }

  if (!data) return [];

  return data
    .filter((row) => row.competition != null && typeof row.competition === 'object')
    .map((row) => ({
      competition: normalizeCompetition(row.competition as Record<string, unknown>),
      stage: row as unknown as Stage,
      days_remaining: daysUntil(row.end_date, now),
    }));
}

// ---------------------------------------------------------------------------
// createCompetition — used by Add Competition page and API
// ---------------------------------------------------------------------------

export async function createCompetition(
  data: CompetitionWithStagesFormData,
  _userId?: string
): Promise<CompetitionWithStages> {
  void _userId;
  const supabase = await createClient();

  let slug = generateSlug(data.competition.name);
  if (!slug) slug = 'kompetisi';

  const compPayload: Record<string, unknown> = {
    name: data.competition.name,
    slug,
    description: data.competition.description || null,
    category: data.competition.category,
    level: data.competition.level || null,
    organizer: data.competition.organizer || null,
    website_url: data.competition.website_url || null,
    guidebook_url: data.competition.guidebook_url || null,
    source_url: data.competition.source_url || null,
    instagram_url: data.competition.instagram_url || null,
    linkedin_url: data.competition.linkedin_url || null,
    contact_url: data.competition.contact_url || null,
    image_path: data.competition.image_path || null,
    prize_pool_idr: data.competition.prize_pool_idr ?? null,
    prize_details: data.competition.prize_details || null,
    team_size_min: data.competition.team_size_min ?? null,
    team_size_max: data.competition.team_size_max ?? null,
    visibility: data.competition.visibility ?? 'public',
    audience_workspace_ids: data.competition.audience_workspace_ids ?? [],
  };

  const stagesPayload = data.stages.map((s, idx) => ({
    name: s.name,
    type: s.type,
    is_attendance_required: s.is_attendance_required,
    start_date: s.start_date,
    end_date: s.end_date,
    is_free: s.is_free,
    price_idr: s.is_free ? 0 : s.price_idr,
    price_note: s.price_note || null,
    sort_order: s.sort_order ?? idx,
  }));

  const { data: rpcResult, error } = await supabase.rpc(
    'create_competition_with_stages',
    {
      p_competition: compPayload,
      p_stages: stagesPayload,
    }
  );

  if (error) {
    if (error.code === '42501') {
      throw new ServiceError(403, error.message || 'Akun ini hanya dapat mengakses kompetisi yang ditetapkan');
    }
    throw new ServiceError(400, error.message || 'Gagal menyimpan kompetisi');
  }

  const resultObj = rpcResult as { competition: Record<string, unknown>; stages: Stage[] };
  const stages = resultObj.stages || [];
  const base = normalizeCompetition(resultObj.competition);
  return {
    ...base,
    stages,
    status: computeStatus(stages),
  };
}

// ---------------------------------------------------------------------------
// updateCompetition — used by Edit Competition page and API
// ---------------------------------------------------------------------------

export async function updateCompetition(
  id: string,
  data: CompetitionWithStagesFormData,
  _userId?: string
): Promise<CompetitionWithStages> {
  void _userId;
  const supabase = await createClient();

  const compPayload: Record<string, unknown> = {
    name: data.competition.name,
    description: data.competition.description || null,
    category: data.competition.category,
    level: data.competition.level || null,
    organizer: data.competition.organizer || null,
    website_url: data.competition.website_url || null,
    guidebook_url: data.competition.guidebook_url || null,
    source_url: data.competition.source_url || null,
    instagram_url: data.competition.instagram_url || null,
    linkedin_url: data.competition.linkedin_url || null,
    contact_url: data.competition.contact_url || null,
    image_path: data.competition.image_path || null,
    prize_pool_idr: data.competition.prize_pool_idr,
    prize_details: data.competition.prize_details,
    team_size_min: data.competition.team_size_min,
    team_size_max: data.competition.team_size_max,
  };

  if (data.competition.visibility !== undefined) {
    compPayload.visibility = data.competition.visibility;
    compPayload.audience_workspace_ids = data.competition.audience_workspace_ids ?? [];
  }

  const stagesPayload = data.stages.map((s, idx) => ({
    id: s.id,
    name: s.name,
    type: s.type,
    is_attendance_required: s.is_attendance_required,
    start_date: s.start_date,
    end_date: s.end_date,
    is_free: s.is_free,
    price_idr: s.is_free ? 0 : s.price_idr,
    price_note: s.price_note || null,
    sort_order: s.sort_order ?? idx,
  }));

  const { data: rpcResult, error } = await supabase.rpc(
    'update_competition_with_stages',
    {
      p_competition_id: id,
      p_competition: compPayload,
      p_stages: stagesPayload,
    }
  );

  if (error) {
    if (error.message === 'Kompetisi tidak ditemukan') {
      throw new ServiceError(404, error.message);
    }
    if (error.message.includes('izin')) {
      throw new ServiceError(403, error.message);
    }
    throw new ServiceError(400, error.message || 'Gagal memperbarui kompetisi');
  }

  const resultObj = rpcResult as { competition: Record<string, unknown>; stages: Stage[] };
  const stages = resultObj.stages || [];
  const base = normalizeCompetition(resultObj.competition);
  return {
    ...base,
    stages,
    status: computeStatus(stages),
  };
}

// ---------------------------------------------------------------------------
// deleteCompetition — used by Detail/Admin and API
// ---------------------------------------------------------------------------

export async function deleteCompetition(
  id: string,
  userId: string
): Promise<boolean> {
  const supabase = await createClient();

  const { data: existing, error: findErr } = await supabase
    .from('competitions')
    .select('id, created_by')
    .eq('id', id)
    .maybeSingle();

  if (findErr) {
    throw new ServiceError(500, findErr.message || 'Gagal memuat kompetisi');
  }
  if (!existing) throw new ServiceError(404, 'Kompetisi tidak ditemukan');

  const { data: userProfile } = await supabase
    .from('users')
    .select('role')
    .eq('id', userId)
    .single();

  const isAdmin = userProfile?.role === 'admin';

  if (existing.created_by !== userId && !isAdmin) {
    throw new ServiceError(403, 'Anda tidak memiliki izin untuk menghapus kompetisi ini');
  }

  const { data: deleted, error } = await supabase
    .from('competitions')
    .delete()
    .eq('id', id)
    .select('id');

  if (error) {
    throw new ServiceError(500, error.message || 'Gagal menghapus kompetisi');
  }

  if (!deleted || deleted.length === 0) {
    throw new ServiceError(404, 'Kompetisi tidak ditemukan');
  }

  return true;
}

// ---------------------------------------------------------------------------
// verifyCompetition — updates last_verified_at to combat data staleness
// ---------------------------------------------------------------------------

export async function verifyCompetition(
  id: string,
  userId: string
): Promise<string> {
  const supabase = await createClient();

  const { data: userProfile } = await supabase
    .from('users')
    .select('role')
    .eq('id', userId)
    .single();

  const isAdmin = userProfile?.role === 'admin';

  if (!isAdmin) {
    throw new ServiceError(403, 'Hanya admin yang dapat memverifikasi ulang kompetisi');
  }

  const verifiedAt = new Date().toISOString();
  const { data: updated, error } = await supabase
    .from('competitions')
    .update({ last_verified_at: verifiedAt })
    .eq('id', id)
    .select('id, last_verified_at')
    .maybeSingle();

  if (error) {
    throw new Error(error.message || 'Gagal memverifikasi kompetisi');
  }

  if (!updated) {
    throw new ServiceError(404, 'Kompetisi tidak ditemukan');
  }

  return verifiedAt;
}
