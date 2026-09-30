import { createClient } from '@/lib/supabase/server';
import { computeStatus, getNearestDeadline } from '@/lib/utils/status';
import { daysUntil } from '@/lib/utils/dates';
import { generateSlug, uniqueSlug } from '@/lib/utils/slug';
import type { CompetitionWithStagesFormData } from '@/lib/validators/competition';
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
  try {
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

    if (error || !data) return [];

    // Compute status and nearest deadline on-read
    let results: CompetitionCard[] = data.map((row) => {
      const stages = (row.stages ?? []) as Stage[];
      const status = computeStatus(stages);
      const nearestStage = getNearestDeadline(stages);
      const regStages = stages.filter((s) => s.type === 'registration');
      const paidStages = stages.filter((s) => !s.is_free && s.price_idr && s.price_idr > 0);
      const isFreeComp = regStages.length > 0 ? regStages.some((s) => s.is_free) : true;
      const minPrice = paidStages.length > 0 ? Math.min(...paidStages.map((s) => s.price_idr || 0)) : null;

      return {
        ...row,
        stages: undefined, // Don't leak full stages in card view
        status,
        nearest_deadline: nearestStage?.end_date ?? null,
        nearest_stage_name: nearestStage?.name ?? null,
        days_remaining: nearestStage ? daysUntil(nearestStage.end_date) : null,
        is_joined: false, // Will be enriched per-user if needed
        is_free: isFreeComp,
        min_price_idr: minPrice,
        stages_count: stages.length,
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
  } catch (err) {
    console.warn('searchCompetitions query skipped (Supabase unconfigured or offline):', err);
    return [];
  }
}

// ---------------------------------------------------------------------------
// getAllCompetitionsWithStages — used by Calendar and Gantt Timeline
// ---------------------------------------------------------------------------

export async function getAllCompetitionsWithStages(): Promise<CompetitionWithStages[]> {
  try {
    const supabase = await createClient();

    const { data, error } = await supabase
      .from('competitions')
      .select('*, stages(*)')
      .order('created_at', { ascending: false });

    if (error || !data) return [];

    return data.map((row) => {
      const stages = ((row.stages ?? []) as Stage[]).sort(
        (a, b) => new Date(a.start_date).getTime() - new Date(b.start_date).getTime() || a.sort_order - b.sort_order
      );

      return {
        ...row,
        stages,
        status: computeStatus(stages),
      } as CompetitionWithStages;
    });
  } catch (err) {
    console.warn('getAllCompetitionsWithStages query skipped:', err);
    return [];
  }
}

// ---------------------------------------------------------------------------
// getCompetitionDetail — used by Detail page and Chatbot
// ---------------------------------------------------------------------------

export async function getCompetitionBySlug(
  slug: string
): Promise<CompetitionWithStages | null> {
  try {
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
  } catch (err) {
    console.warn('getCompetitionBySlug skipped (Supabase unconfigured or offline):', err);
    return null;
  }
}

export async function getCompetitionById(
  id: string
): Promise<CompetitionWithStages | null> {
  try {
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
  } catch (err) {
    console.warn('getCompetitionById skipped (Supabase unconfigured or offline):', err);
    return null;
  }
}

// ---------------------------------------------------------------------------
// getUpcomingDeadlines — used by Dashboard and Chatbot
// ---------------------------------------------------------------------------

export async function getUpcomingDeadlines(
  limit: number = 5
): Promise<{ competition: Competition; stage: Stage; days_remaining: number }[]> {
  try {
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
  } catch (err) {
    console.warn('getUpcomingDeadlines skipped (Supabase unconfigured or offline):', err);
    return [];
  }
}

// ---------------------------------------------------------------------------
// createCompetition — used by Add Competition page and API
// ---------------------------------------------------------------------------

export async function createCompetition(
  data: CompetitionWithStagesFormData,
  userId: string
): Promise<CompetitionWithStages> {
  const supabase = await createClient();

  // 1. Generate unique slug
  let slug = generateSlug(data.competition.name);
  if (!slug) slug = 'kompetisi';

  const { data: existing } = await supabase
    .from('competitions')
    .select('id')
    .eq('slug', slug)
    .maybeSingle();

  if (existing) {
    slug = uniqueSlug(data.competition.name);
  }

  // 2. Insert competition row
  const compInsertPayload = {
    created_by: userId,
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
    last_verified_at: new Date().toISOString(),
  };

  const { data: compRow, error: compErr } = await supabase
    .from('competitions')
    .insert(compInsertPayload)
    .select()
    .single();

  if (compErr || !compRow) {
    throw new Error(compErr?.message || 'Gagal menyimpan kompetisi');
  }

  // 3. Insert stages
  const stageRows = data.stages.map((s, idx) => ({
    competition_id: compRow.id,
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

  const { data: stagesData, error: stagesErr } = await supabase
    .from('stages')
    .insert(stageRows)
    .select();

  if (stagesErr) {
    // Attempt rollback of created competition if stage insertion fails
    await supabase.from('competitions').delete().eq('id', compRow.id);
    throw new Error(stagesErr.message || 'Gagal menyimpan tahapan kompetisi');
  }

  const stages = (stagesData ?? []).sort(
    (a: Stage, b: Stage) => a.sort_order - b.sort_order
  );

  return {
    ...compRow,
    stages,
    status: computeStatus(stages),
  } as CompetitionWithStages;
}

// ---------------------------------------------------------------------------
// updateCompetition — used by Edit Competition page and API
// ---------------------------------------------------------------------------

export async function updateCompetition(
  id: string,
  data: CompetitionWithStagesFormData,
  userId: string
): Promise<CompetitionWithStages> {
  const supabase = await createClient();

  // 1. Verify existence and permission
  const { data: existing, error: findErr } = await supabase
    .from('competitions')
    .select('id, created_by, slug')
    .eq('id', id)
    .single();

  if (findErr || !existing) {
    throw new Error('Kompetisi tidak ditemukan');
  }

  const { data: userProfile } = await supabase
    .from('users')
    .select('role, email')
    .eq('id', userId)
    .single();

  const isAdmin =
    userProfile?.role === 'admin' ||
    (!!process.env.ADMIN_EMAIL && userProfile?.email === process.env.ADMIN_EMAIL);

  if (existing.created_by !== userId && !isAdmin) {
    throw new Error('Anda tidak memiliki izin untuk mengubah kompetisi ini');
  }

  // 2. Update competition row
  const compUpdatePayload = {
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
    last_verified_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const { data: compRow, error: compErr } = await supabase
    .from('competitions')
    .update(compUpdatePayload)
    .eq('id', id)
    .select()
    .single();

  if (compErr || !compRow) {
    throw new Error(compErr?.message || 'Gagal memperbarui kompetisi');
  }

  // 3. Replace stages: delete existing and insert new stages
  const { error: delStagesErr } = await supabase
    .from('stages')
    .delete()
    .eq('competition_id', id);

  if (delStagesErr) {
    throw new Error(delStagesErr.message || 'Gagal mengatur ulang tahapan kompetisi');
  }

  const stageRows = data.stages.map((s, idx) => ({
    competition_id: id,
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

  const { data: stagesData, error: stagesErr } = await supabase
    .from('stages')
    .insert(stageRows)
    .select();

  if (stagesErr) {
    throw new Error(stagesErr.message || 'Gagal memperbarui tahapan kompetisi');
  }

  const stages = (stagesData ?? []).sort(
    (a: Stage, b: Stage) => a.sort_order - b.sort_order
  );

  return {
    ...compRow,
    stages,
    status: computeStatus(stages),
  } as CompetitionWithStages;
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
    .single();

  if (findErr || !existing) {
    throw new Error('Kompetisi tidak ditemukan');
  }

  const { data: userProfile } = await supabase
    .from('users')
    .select('role, email')
    .eq('id', userId)
    .single();

  const isAdmin =
    userProfile?.role === 'admin' ||
    (!!process.env.ADMIN_EMAIL && userProfile?.email === process.env.ADMIN_EMAIL);

  if (existing.created_by !== userId && !isAdmin) {
    throw new Error('Anda tidak memiliki izin untuk menghapus kompetisi ini');
  }

  const { error } = await supabase.from('competitions').delete().eq('id', id);
  if (error) {
    throw new Error(error.message || 'Gagal menghapus kompetisi');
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
    .select('role, email')
    .eq('id', userId)
    .single();

  const isAdmin =
    userProfile?.role === 'admin' ||
    (!!process.env.ADMIN_EMAIL && userProfile?.email === process.env.ADMIN_EMAIL);

  if (!isAdmin) {
    throw new Error('Hanya admin yang dapat memverifikasi ulang kompetisi');
  }

  const verifiedAt = new Date().toISOString();
  const { error } = await supabase
    .from('competitions')
    .update({ last_verified_at: verifiedAt })
    .eq('id', id);

  if (error) {
    throw new Error(error.message || 'Gagal memverifikasi kompetisi');
  }

  return verifiedAt;
}
