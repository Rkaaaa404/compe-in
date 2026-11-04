-- =============================================================================
-- Compe-In — Forward Migration 013: Restricted Catalog Access
-- Catalog access profiles, grants, authenticated-only catalog policies,
-- transactional identity binding, and public project source provenance
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Catalog Access Profiles & Grants
-- ---------------------------------------------------------------------------

create table public.catalog_access_profiles (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (
    char_length(btrim(email)) > 0
    and email = lower(btrim(email))
  ),
  user_id uuid unique references public.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.catalog_access_grants (
  profile_id uuid not null references public.catalog_access_profiles(id) on delete cascade,
  competition_id uuid not null references public.competitions(id) on delete cascade,
  granted_at timestamptz not null default now(),
  primary key (profile_id, competition_id)
);

create index idx_catalog_access_grants_competition_id
  on public.catalog_access_grants(competition_id);

alter table public.catalog_access_profiles enable row level security;
alter table public.catalog_access_grants enable row level security;

revoke all on table public.catalog_access_profiles from public, anon, authenticated;
revoke all on table public.catalog_access_grants from public, anon, authenticated;
grant all on table public.catalog_access_profiles to service_role;
grant all on table public.catalog_access_grants to service_role;

-- ---------------------------------------------------------------------------
-- 2. Catalog Restriction Predicates & Authority
-- ---------------------------------------------------------------------------

create or replace function public.is_catalog_restricted()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select true
    from public.catalog_access_profiles
    where user_id = (select auth.uid())
  ), false);
$$;

revoke all on function public.is_catalog_restricted() from public, anon, authenticated;
grant execute on function public.is_catalog_restricted() to authenticated, service_role;

create or replace function public.can_view_competition(p_competition_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.competitions c
    where c.id = p_competition_id
      and (select auth.uid()) is not null
      and (
        not public.is_catalog_restricted()
        or exists (
          select 1
          from public.catalog_access_profiles cap
          join public.catalog_access_grants cag on cag.profile_id = cap.id
          where cap.user_id = (select auth.uid())
            and cag.competition_id = c.id
        )
      )
      and (
        c.visibility = 'public'
        or public.is_admin()
        or exists (
          select 1
          from public.competition_audiences a
          where a.competition_id = c.id
            and public.is_workspace_member(a.workspace_id)
        )
      )
  );
$$;

revoke all on function public.can_view_competition(uuid) from public, anon, authenticated;
grant execute on function public.can_view_competition(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Close Anonymous Catalog Access & Scope Policies to Authenticated Only
-- ---------------------------------------------------------------------------

revoke select on table public.competitions from public, anon;
revoke select on table public.stages from public, anon;
revoke select on table public.competition_audiences from public, anon;

drop policy if exists "Visible competitions can be read" on public.competitions;
create policy "Visible competitions can be read"
  on public.competitions
  for select
  to authenticated
  using (public.can_view_competition(id));

drop policy if exists "Visible competition stages can be read" on public.stages;
create policy "Visible competition stages can be read"
  on public.stages
  for select
  to authenticated
  using (public.can_view_competition(competition_id));

drop policy if exists "Visible competition audiences can be read" on public.competition_audiences;
create policy "Visible competition audiences can be read"
  on public.competition_audiences
  for select
  to authenticated
  using (public.can_view_competition(competition_id));

-- ---------------------------------------------------------------------------
-- 4. User Competitions RLS Policy
-- ---------------------------------------------------------------------------

drop policy if exists "Users can view own joined competitions" on public.user_competitions;
create policy "Users can view own joined competitions"
  on public.user_competitions
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    and (not public.is_catalog_restricted() or public.can_view_competition(competition_id))
  );

-- ---------------------------------------------------------------------------
-- 5. Restrict Competition Creation for Catalog-Restricted Accounts
-- ---------------------------------------------------------------------------

create or replace function public.create_competition_with_stages(p_competition jsonb, p_stages jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_comp public.competitions%rowtype;
  v_ids uuid[];
  v_slug text;
  v_attempt integer;
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  if public.is_catalog_restricted() then
    raise exception 'Akun ini hanya dapat mengakses kompetisi yang ditetapkan'
      using errcode = '42501';
  end if;

  perform public.validate_competition_metadata(p_competition);
  v_ids := public.resolve_competition_audience(p_competition, 'public', array[]::uuid[], true);
  v_slug := coalesce(nullif(btrim(p_competition->>'slug'), ''), 'kompetisi');

  for v_attempt in 1..2 loop
    begin
      insert into public.competitions (
        created_by, name, slug, description, category, level, organizer,
        website_url, guidebook_url, source_url, instagram_url, linkedin_url,
        contact_url, image_path, prize_pool_idr, prize_details, team_size_min, team_size_max, visibility
      ) values (
        v_user_id, p_competition->>'name', v_slug, p_competition->>'description',
        p_competition->>'category', nullif(p_competition->>'level', ''), p_competition->>'organizer',
        p_competition->>'website_url', p_competition->>'guidebook_url', p_competition->>'source_url',
        p_competition->>'instagram_url', p_competition->>'linkedin_url', p_competition->>'contact_url',
        nullif(btrim(p_competition->>'image_path'), ''), (p_competition->>'prize_pool_idr')::numeric,
        nullif(regexp_replace(p_competition->>'prize_details', '^[[:space:]]+|[[:space:]]+$', '', 'g'), ''),
        (p_competition->>'team_size_min')::numeric::integer,
        (p_competition->>'team_size_max')::numeric::integer, coalesce(p_competition->>'visibility', 'public')
      ) returning * into v_comp;
      exit;
    exception when unique_violation then
      if v_attempt = 2 then raise; end if;
      v_slug := substring(v_slug from 1 for 40) || '-' || substr(gen_random_uuid()::text, 1, 8);
    end;
  end loop;

  insert into public.competition_audiences (competition_id, workspace_id)
    select v_comp.id, id from unnest(v_ids) x(id);

  perform public.write_competition_stages(v_comp.id, p_stages, true);
  select * into v_comp from public.competitions where id = v_comp.id;

  return jsonb_build_object(
    'competition', to_jsonb(v_comp) || jsonb_build_object('audience_workspace_ids', to_jsonb(v_ids)),
    'stages', (select coalesce(jsonb_agg(to_jsonb(s) order by s.sort_order, s.created_at), '[]'::jsonb)
      from public.stages s where s.competition_id = v_comp.id)
  );
end;
$$;

revoke all on function public.create_competition_with_stages(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.create_competition_with_stages(jsonb, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Transactional Identity Binding on Signup
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_normalized_email text;
  v_profile_id uuid;
  v_bound_user_id uuid;
begin
  insert into public.users (id, email, full_name, avatar_url, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'),
    coalesce(new.raw_user_meta_data ->> 'avatar_url', new.raw_user_meta_data ->> 'picture'),
    'user'
  );

  v_normalized_email := nullif(lower(btrim(new.email)), '');
  if v_normalized_email is not null then
    select id, user_id into v_profile_id, v_bound_user_id
    from public.catalog_access_profiles
    where email = v_normalized_email
    for update;

    if v_profile_id is not null then
      if v_bound_user_id is not null and v_bound_user_id <> new.id then
        raise exception 'Catalog access identity conflict'
          using errcode = '23505';
      end if;

      update public.catalog_access_profiles
      set user_id = new.id
      where id = v_profile_id;
    end if;
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Work Items Public Provenance & Visibility
-- ---------------------------------------------------------------------------

alter table public.work_items add column source_competition_id uuid;
alter table public.work_items add constraint work_items_source_root_check
  check (kind = 'project' or source_competition_id is null);

update public.work_items
set source_competition_id = coalesce(competition_id, restricted_competition_id)
where kind = 'project';

create or replace function public.sync_work_item_competition_access()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_visibility text;
begin
  if new.kind <> 'project' then
    new.restricted_competition_id := null;
    new.source_competition_id := null;
  elsif new.competition_id is not null then
    select visibility into v_visibility
    from public.competitions where id = new.competition_id
    for share;
    new.restricted_competition_id := case when v_visibility = 'teams' then new.competition_id else null end;
    new.source_competition_id := new.competition_id;
  elsif tg_op = 'UPDATE' then
    -- Preserve historical restrictions and source when ON DELETE SET NULL detaches the root.
    new.restricted_competition_id := old.restricted_competition_id;
    new.source_competition_id := old.source_competition_id;
  else
    new.restricted_competition_id := null;
    new.source_competition_id := null;
  end if;
  return new;
end;
$$;

revoke all on function public.sync_work_item_competition_access() from public, anon, authenticated;

create or replace function public.can_view_work_item(p_item_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.work_items i
    join public.work_items root
      on root.id = case when i.kind = 'project' then i.id else i.project_id end
      and root.kind = 'project' and root.workspace_id = i.workspace_id
    where i.id = p_item_id
      and (select auth.uid()) is not null
      and public.is_workspace_member(i.workspace_id)
      and (root.restricted_competition_id is null or exists (
        select 1 from public.competitions c
        where c.id = root.restricted_competition_id and public.can_view_competition(c.id)
      ))
      and (root.competition_id is null or public.can_view_competition(root.competition_id))
      and (
        not public.is_catalog_restricted()
        or root.source_competition_id is null
        or public.can_view_competition(root.source_competition_id)
      )
  );
$$;

revoke all on function public.can_view_work_item(uuid) from public, anon, authenticated;
grant execute on function public.can_view_work_item(uuid) to authenticated;
