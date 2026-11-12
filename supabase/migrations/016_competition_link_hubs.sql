-- =============================================================================
-- Compe-In — Forward Migration 016: Competition Link Hubs
-- One link hub per (workspace, competition). Members of the workspace can
-- read; owners and editors can manage. Every access also requires that the
-- caller can still see the competition (audience + restricted catalog rules).
-- =============================================================================

create table public.link_hubs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  competition_id uuid not null references public.competitions(id) on delete cascade,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (workspace_id, competition_id)
);

create index idx_link_hubs_competition on public.link_hubs(competition_id);

create table public.link_hub_items (
  id uuid primary key default gen_random_uuid(),
  hub_id uuid not null references public.link_hubs(id) on delete cascade,
  label text not null check (char_length(trim(label)) between 1 and 80),
  url text not null check (char_length(url) <= 2048 and url ~* '^https?://[^\s/]+'),
  category text not null default 'other'
    check (category in ('drive', 'repo', 'design', 'doc', 'submission', 'communication', 'other')),
  sort_order integer not null default 0,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_link_hub_items_hub on public.link_hub_items(hub_id, sort_order);

-- ---------------------------------------------------------------------------
-- Access helpers (definer, so policies do not recurse through RLS)
-- ---------------------------------------------------------------------------

create or replace function public.can_view_link_hub(p_hub_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.link_hubs h
    where h.id = p_hub_id
      and public.is_workspace_member(h.workspace_id)
      and public.can_view_competition(h.competition_id)
  );
$$;

create or replace function public.can_edit_link_hub(p_hub_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.link_hubs h
    where h.id = p_hub_id
      and public.workspace_role(h.workspace_id) in ('owner', 'editor')
      and public.can_view_competition(h.competition_id)
  );
$$;

revoke all on function public.can_view_link_hub(uuid) from public, anon, authenticated;
revoke all on function public.can_edit_link_hub(uuid) from public, anon, authenticated;
grant execute on function public.can_view_link_hub(uuid) to authenticated;
grant execute on function public.can_edit_link_hub(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Integrity: hub_id and created_by are fixed; updated_at is maintained
-- ---------------------------------------------------------------------------

create or replace function public.touch_link_hub_item()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    new.hub_id := old.hub_id;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger trg_link_hub_items_touch
  before insert or update on public.link_hub_items
  for each row execute function public.touch_link_hub_item();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.link_hubs enable row level security;
alter table public.link_hub_items enable row level security;

revoke all on table public.link_hubs from public, anon, authenticated;
revoke all on table public.link_hub_items from public, anon, authenticated;

grant select, delete on table public.link_hubs to authenticated;
grant insert (workspace_id, competition_id, created_by) on table public.link_hubs to authenticated;
grant select, delete on table public.link_hub_items to authenticated;
grant insert (hub_id, label, url, category, sort_order, created_by) on table public.link_hub_items to authenticated;
grant update (label, url, category, sort_order) on table public.link_hub_items to authenticated;

create policy "Members can view link hubs"
  on public.link_hubs for select to authenticated
  using (public.is_workspace_member(workspace_id) and public.can_view_competition(competition_id));

create policy "Editors can create link hubs"
  on public.link_hubs for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and public.workspace_role(workspace_id) in ('owner', 'editor')
    and public.can_view_competition(competition_id)
  );

create policy "Editors can delete link hubs"
  on public.link_hubs for delete to authenticated
  using (public.workspace_role(workspace_id) in ('owner', 'editor'));

create policy "Members can view link hub items"
  on public.link_hub_items for select to authenticated
  using (public.can_view_link_hub(hub_id));

create policy "Editors can add link hub items"
  on public.link_hub_items for insert to authenticated
  with check (created_by = (select auth.uid()) and public.can_edit_link_hub(hub_id));

create policy "Editors can update link hub items"
  on public.link_hub_items for update to authenticated
  using (public.can_edit_link_hub(hub_id))
  with check (public.can_edit_link_hub(hub_id));

create policy "Editors can delete link hub items"
  on public.link_hub_items for delete to authenticated
  using (public.can_edit_link_hub(hub_id));

-- ---------------------------------------------------------------------------
-- Reorder: assigns sort_order by position in p_ordered_ids (all hub items).
-- ---------------------------------------------------------------------------

create or replace function public.reorder_link_hub_items(p_hub_id uuid, p_ordered_ids uuid[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not public.can_edit_link_hub(p_hub_id) then
    raise exception 'FORBIDDEN: Anda tidak dapat mengubah link hub ini';
  end if;
  if p_ordered_ids is null
    or cardinality(p_ordered_ids) <> (select count(*) from public.link_hub_items where hub_id = p_hub_id)
    or cardinality(p_ordered_ids) <> (select count(distinct x) from unnest(p_ordered_ids) x)
    or exists (
      select 1 from unnest(p_ordered_ids) x
      where not exists (select 1 from public.link_hub_items i where i.id = x and i.hub_id = p_hub_id)
    ) then
    raise exception 'INVALID_HIERARCHY: Urutan link tidak sesuai dengan isi hub';
  end if;

  update public.link_hub_items i
  set sort_order = o.pos
  from unnest(p_ordered_ids) with ordinality as o(id, pos)
  where i.id = o.id and i.hub_id = p_hub_id;
end;
$$;

revoke all on function public.reorder_link_hub_items(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.reorder_link_hub_items(uuid, uuid[]) to authenticated;
