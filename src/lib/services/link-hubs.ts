import { requireUser } from '@/lib/supabase/auth';
import { ServiceError } from '@/lib/services/errors';
import { listMyWorkspaces, mapDatabaseError } from '@/lib/services/workspaces';
import type {
  CompetitionHubEntry,
  LinkHub,
  LinkHubDetail,
  LinkHubItem,
  LinkHubSummary,
} from '@/types/link-hubs';
import type { LinkHubItemInput, LinkHubItemPatch } from '@/lib/validators/link-hubs';

const MAX_ITEMS_PER_HUB = 100;
const ITEM_COLUMNS = 'id, hub_id, label, url, category, sort_order, created_by, created_at, updated_at';

function mapWriteError(error: { code?: string; message: string }, fallback: string): ServiceError {
  // RLS denials surface as 42501 or as "new row violates row-level security".
  if (error.code === '42501' || error.message.includes('row-level security')) {
    return new ServiceError(403, 'Anda tidak memiliki akses untuk mengubah link hub ini');
  }
  if (error.code === '23514') {
    return new ServiceError(400, 'Data link tidak valid');
  }
  const mapped = mapDatabaseError(error);
  return mapped.status === 500 ? new ServiceError(500, error.message || fallback) : mapped;
}

/** Hubs of one workspace, newest first, with item counts. */
export async function listHubsForWorkspace(workspaceId: string): Promise<LinkHubSummary[]> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from('link_hubs')
    .select('id, workspace_id, competition_id, created_at, competition:competitions(id, name, slug), link_hub_items(count)')
    .eq('workspace_id', workspaceId)
    .order('created_at', { ascending: false });

  if (error) throw new ServiceError(500, error.message || 'Gagal memuat link hub');

  return (data ?? [])
    .filter((row) => row.competition)
    .map((row) => {
      const counts = row.link_hub_items as unknown as { count: number }[] | null;
      return {
        id: row.id,
        workspace_id: row.workspace_id,
        competition_id: row.competition_id,
        created_at: row.created_at,
        competition: row.competition as unknown as LinkHubSummary['competition'],
        item_count: counts?.[0]?.count ?? 0,
      };
    });
}

/** Hub for (workspace, competition) with items, or null if none exists yet. */
export async function getHub(workspaceId: string, competitionId: string): Promise<LinkHubDetail | null> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from('link_hubs')
    .select(
      `id, workspace_id, competition_id, created_at,
       competition:competitions(id, name, slug, organizer, website_url, guidebook_url, instagram_url),
       items:link_hub_items(${ITEM_COLUMNS})`
    )
    .eq('workspace_id', workspaceId)
    .eq('competition_id', competitionId)
    .maybeSingle();

  if (error) throw new ServiceError(500, error.message || 'Gagal memuat link hub');
  if (!data || !data.competition) return null;

  const items = ((data.items ?? []) as LinkHubItem[]).sort(
    (a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at)
  );

  return {
    id: data.id,
    workspace_id: data.workspace_id,
    competition_id: data.competition_id,
    created_at: data.created_at,
    competition: data.competition as unknown as LinkHubDetail['competition'],
    items,
  };
}

/** For a competition: every workspace of the caller and whether it has a hub. */
export async function listHubsForCompetition(competitionId: string): Promise<CompetitionHubEntry[]> {
  const { supabase } = await requireUser();
  const [{ workspaces }, hubsResult] = await Promise.all([
    listMyWorkspaces(),
    supabase
      .from('link_hubs')
      .select('id, workspace_id, link_hub_items(count)')
      .eq('competition_id', competitionId),
  ]);

  if (hubsResult.error) throw new ServiceError(500, hubsResult.error.message || 'Gagal memuat link hub');

  const hubByWorkspace = new Map(
    (hubsResult.data ?? []).map((h) => [
      h.workspace_id,
      { id: h.id, count: (h.link_hub_items as unknown as { count: number }[] | null)?.[0]?.count ?? 0 },
    ])
  );

  return workspaces.map((ws) => ({
    workspace_id: ws.id,
    workspace_name: ws.kind === 'personal' ? 'Personal' : ws.name,
    workspace_kind: ws.kind,
    role: ws.role,
    hub_id: hubByWorkspace.get(ws.id)?.id ?? null,
    item_count: hubByWorkspace.get(ws.id)?.count ?? 0,
  }));
}

/** Creates the hub for (workspace, competition); returns the existing one if present. */
export async function createHub(workspaceId: string, competitionId: string): Promise<LinkHub> {
  const { user, supabase } = await requireUser();
  const columns = 'id, workspace_id, competition_id, created_at';

  const { data, error } = await supabase
    .from('link_hubs')
    .insert({ workspace_id: workspaceId, competition_id: competitionId, created_by: user.id })
    .select(columns)
    .single();

  if (!error) return data as LinkHub;

  if (error.code === '23505') {
    const existing = await supabase
      .from('link_hubs')
      .select(columns)
      .eq('workspace_id', workspaceId)
      .eq('competition_id', competitionId)
      .single();
    if (!existing.error) return existing.data as LinkHub;
  }
  if (error.code === '23503') {
    throw new ServiceError(404, 'Kompetisi atau workspace tidak ditemukan');
  }
  throw mapWriteError(error, 'Gagal membuat link hub');
}

export async function addHubItem(hubId: string, input: LinkHubItemInput): Promise<LinkHubItem> {
  const { user, supabase } = await requireUser();

  const { data: existing, error: readError } = await supabase
    .from('link_hub_items')
    .select('sort_order')
    .eq('hub_id', hubId)
    .order('sort_order', { ascending: false });
  if (readError) throw new ServiceError(500, readError.message);
  if ((existing?.length ?? 0) >= MAX_ITEMS_PER_HUB) {
    throw new ServiceError(400, `Satu link hub maksimal berisi ${MAX_ITEMS_PER_HUB} link`);
  }

  const { data, error } = await supabase
    .from('link_hub_items')
    .insert({
      hub_id: hubId,
      label: input.label,
      url: input.url,
      category: input.category,
      sort_order: (existing?.[0]?.sort_order ?? 0) + 1,
      created_by: user.id,
    })
    .select(ITEM_COLUMNS)
    .single();

  if (error) throw mapWriteError(error, 'Gagal menambahkan link');
  return data as LinkHubItem;
}

export async function updateHubItem(hubId: string, itemId: string, patch: LinkHubItemPatch): Promise<LinkHubItem> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from('link_hub_items')
    .update(patch)
    .eq('id', itemId)
    .eq('hub_id', hubId)
    .select(ITEM_COLUMNS)
    .maybeSingle();

  if (error) throw mapWriteError(error, 'Gagal memperbarui link');
  // RLS hides rows the caller cannot edit, so "no row" covers both cases.
  if (!data) throw new ServiceError(404, 'Link tidak ditemukan atau tidak dapat diubah');
  return data as LinkHubItem;
}

export async function deleteHubItem(hubId: string, itemId: string): Promise<void> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from('link_hub_items')
    .delete()
    .eq('id', itemId)
    .eq('hub_id', hubId)
    .select('id');

  if (error) throw mapWriteError(error, 'Gagal menghapus link');
  if (!data || data.length === 0) throw new ServiceError(404, 'Link tidak ditemukan atau tidak dapat dihapus');
}

export async function reorderHubItems(hubId: string, orderedIds: string[]): Promise<void> {
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc('reorder_link_hub_items', {
    p_hub_id: hubId,
    p_ordered_ids: orderedIds,
  });
  if (error) throw mapWriteError(error, 'Gagal mengurutkan link');
}

export async function deleteHub(hubId: string): Promise<void> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.from('link_hubs').delete().eq('id', hubId).select('id');
  if (error) throw mapWriteError(error, 'Gagal menghapus link hub');
  if (!data || data.length === 0) throw new ServiceError(404, 'Link hub tidak ditemukan atau tidak dapat dihapus');
}
