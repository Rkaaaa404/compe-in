-- Competition metadata and audiences. All catalog content writes use checked,
-- atomic RPCs; membership is evaluated on each read, not copied into enrollments.

alter table public.competitions
  add column prize_pool_idr numeric(15,0),
  add column prize_details text,
  add column team_size_min integer,
  add column team_size_max integer,
  add column visibility text not null default 'public',
  add constraint competitions_prize_pool_bounds check (
    prize_pool_idr is null or prize_pool_idr between 0 and 999999999999999
  ),
  add constraint competitions_prize_details_valid check (
    prize_details is null or (
      prize_details = regexp_replace(prize_details, '^[[:space:]]+|[[:space:]]+$', '', 'g')
      and char_length(prize_details) between 1 and 5000
    )
  ),
  add constraint competitions_team_size_bounds check (
    (team_size_min is null or team_size_min >= 1)
    and (team_size_max is null or team_size_max >= 1)
    and (team_size_min is null or team_size_max is null or team_size_min <= team_size_max)
  ),
  add constraint competitions_visibility_valid check (visibility in ('public', 'teams'));

create table public.competition_audiences (
  competition_id uuid not null references public.competitions(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  primary key (competition_id, workspace_id)
);
create index competition_audiences_workspace_idx on public.competition_audiences(workspace_id);
alter table public.competition_audiences enable row level security;
revoke all on table public.competition_audiences from public, anon, authenticated;
grant select on table public.competition_audiences to anon, authenticated;
grant all on table public.competition_audiences to service_role;

create or replace function public.can_view_competition(p_competition_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.competitions c
    where c.id = p_competition_id and (
      c.visibility = 'public'
      or ((select auth.uid()) is not null and (
        public.is_admin() or exists (
          select 1 from public.competition_audiences a
          where a.competition_id = c.id and public.is_workspace_member(a.workspace_id)
        )
      ))
    )
  );
$$;
revoke all on function public.can_view_competition(uuid) from public, anon, authenticated;
grant execute on function public.can_view_competition(uuid) to anon, authenticated;

create or replace function public.can_manage_competition(p_competition_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select (select auth.uid()) is not null and exists (
    select 1 from public.competitions c
    where c.id = p_competition_id
      and (c.created_by = (select auth.uid()) or public.is_admin())
  );
$$;
revoke all on function public.can_manage_competition(uuid) from public, anon, authenticated;
grant execute on function public.can_manage_competition(uuid) to authenticated;

-- A cascade deleting the final team intentionally leaves a restricted, empty
-- audience. It never publishes the post. Only an administrator can recover it.
create or replace function public.check_competition_audience_integrity()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  if tg_table_name = 'workspaces' then
    if new.kind <> 'team' and exists (
      select 1 from public.competition_audiences where workspace_id = new.id
    ) then
      raise exception 'Audiens kompetisi harus berupa workspace tim';
    end if;
    return new;
  end if;
  if tg_table_name = 'competitions' then
    v_id := new.id;
  elsif tg_op = 'DELETE' then
    v_id := old.competition_id;
  else
    v_id := new.competition_id;
  end if;
  if exists (
    select 1 from public.competition_audiences a
    join public.workspaces w on w.id = a.workspace_id
    join public.competitions c on c.id = a.competition_id
    where a.competition_id = v_id and (w.kind <> 'team' or c.visibility <> 'teams')
  ) then
    raise exception 'Audiens hanya boleh berupa tim pada kompetisi khusus tim';
  end if;
  return null;
end;
$$;
revoke all on function public.check_competition_audience_integrity() from public, anon, authenticated;
create constraint trigger trg_competition_audience_integrity
  after insert or update on public.competition_audiences
  deferrable initially deferred for each row
  execute function public.check_competition_audience_integrity();
create constraint trigger trg_competition_visibility_integrity
  after insert or update on public.competitions
  deferrable initially deferred for each row
  execute function public.check_competition_audience_integrity();
create trigger trg_audience_workspace_kind
  before update of kind on public.workspaces for each row
  execute function public.check_competition_audience_integrity();

-- Table-level revocation alone does not revoke the column grants from 002.
revoke insert, update on public.competitions from public, anon, authenticated;
revoke insert (
  id, created_by, name, slug, description, category, level, organizer,
  website_url, guidebook_url, source_url, instagram_url, linkedin_url,
  contact_url, image_path, created_at, updated_at, last_verified_at
) on public.competitions from public, anon, authenticated;
revoke update (
  name, description, category, level, organizer, website_url, guidebook_url,
  source_url, instagram_url, linkedin_url, contact_url, image_path, last_verified_at
) on public.competitions from public, anon, authenticated;
grant update (last_verified_at) on public.competitions to authenticated;
revoke insert, update, delete on public.stages from public, anon, authenticated;
revoke insert (
  id, competition_id, name, type, is_attendance_required, start_date, end_date,
  is_free, price_idr, price_note, sort_order, created_at
) on public.stages from public, anon, authenticated;
revoke update (
  name, type, is_attendance_required, start_date, end_date, is_free, price_idr, price_note, sort_order
) on public.stages from public, anon, authenticated;

drop policy "Competitions are viewable by everyone" on public.competitions;
drop policy "Authenticated users can create competitions" on public.competitions;
drop policy "Owners and admins can update competitions" on public.competitions;
drop policy "Owners and admins can delete competitions" on public.competitions;
create policy "Visible competitions can be read" on public.competitions
  for select to anon, authenticated using (public.can_view_competition(id));
create policy "Admins can verify competitions" on public.competitions
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "Visible competition managers can delete" on public.competitions
  for delete to authenticated
  using (public.can_view_competition(id) and public.can_manage_competition(id));
drop policy "Stages are viewable by everyone" on public.stages;
drop policy "Competition owners and admins can create stages" on public.stages;
drop policy "Competition owners and admins can update stages" on public.stages;
drop policy "Competition owners and admins can delete stages" on public.stages;
create policy "Visible competition stages can be read" on public.stages
  for select to anon, authenticated using (public.can_view_competition(competition_id));
create policy "Visible competition audiences can be read" on public.competition_audiences
  for select to anon, authenticated using (public.can_view_competition(competition_id));

-- SECURITY DEFINER callers run as postgres, so current_user is not evidence of
-- an administrator. Sessionless maintenance must also have no JWT or SET ROLE.
create or replace function public.handle_competition_verification()
returns trigger
language plpgsql security invoker set search_path = ''
as $$
declare
  v_privileged boolean;
  v_content_changed boolean;
begin
  v_privileged := coalesce(
    (select auth.role()) = 'service_role'
    or ((select auth.uid()) is not null and public.is_admin())
    or ((select auth.uid()) is null and nullif((select auth.role()), '') is null
      and session_user in ('postgres', 'supabase_admin')
      and current_setting('role', true) in ('none', 'postgres', 'supabase_admin')),
    false
  );
  if tg_op = 'INSERT' then
    if new.last_verified_at is not null and not v_privileged then
      raise exception 'Only administrators can verify competitions';
    end if;
    return new;
  end if;
  v_content_changed := (
    row(new.name, new.description, new.category, new.level, new.organizer,
      new.website_url, new.guidebook_url, new.source_url, new.instagram_url,
      new.linkedin_url, new.contact_url, new.image_path, new.prize_pool_idr,
      new.prize_details, new.team_size_min, new.team_size_max, new.visibility)
    is distinct from
    row(old.name, old.description, old.category, old.level, old.organizer,
      old.website_url, old.guidebook_url, old.source_url, old.instagram_url,
      old.linkedin_url, old.contact_url, old.image_path, old.prize_pool_idr,
      old.prize_details, old.team_size_min, old.team_size_max, old.visibility)
  );
  if new.last_verified_at is distinct from old.last_verified_at then
    if new.last_verified_at is not null and not v_privileged then
      raise exception 'Only administrators can verify competitions';
    end if;
  elsif v_content_changed then
    new.last_verified_at := null;
  end if;
  return new;
end;
$$;
revoke all on function public.handle_competition_verification() from public, anon, authenticated;

create or replace function public.invalidate_competition_audience_verification()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new is not distinct from old then return null; end if;
  if tg_op in ('DELETE', 'UPDATE') then
    update public.competitions set last_verified_at = null
    where id = old.competition_id and last_verified_at is not null;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    update public.competitions set last_verified_at = null
    where id = new.competition_id and last_verified_at is not null;
  end if;
  return null;
end;
$$;
revoke all on function public.invalidate_competition_audience_verification() from public, anon, authenticated;
create trigger trg_audience_verification_invalidation
  after insert or update or delete on public.competition_audiences
  for each row execute function public.invalidate_competition_audience_verification();

-- JSON numbers are checked before numeric(15,0)/integer coercion can round them.
-- SQL column checks also cover privileged direct inserts' bounds and ordering.
create or replace function public.validate_competition_metadata(p_competition jsonb)
returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  v_key text;
  v_value numeric;
begin
  if p_competition is null or jsonb_typeof(p_competition) <> 'object' then
    raise exception 'Data kompetisi tidak valid';
  end if;
  foreach v_key in array array['prize_pool_idr', 'team_size_min', 'team_size_max'] loop
    if p_competition ? v_key and jsonb_typeof(p_competition->v_key) <> 'null' then
      if jsonb_typeof(p_competition->v_key) <> 'number' then
        raise exception 'Nilai % harus berupa bilangan bulat', v_key;
      end if;
      v_value := (p_competition->>v_key)::numeric;
      if v_value <> trunc(v_value)
        or (v_key = 'prize_pool_idr' and (v_value < 0 or v_value > 999999999999999))
        or (v_key <> 'prize_pool_idr' and (v_value < 1 or v_value > 2147483647)) then
        raise exception 'Nilai % harus berupa bilangan bulat dalam rentang yang diizinkan', v_key;
      end if;
    end if;
  end loop;
  if p_competition ? 'prize_details' and jsonb_typeof(p_competition->'prize_details') <> 'null' then
    if jsonb_typeof(p_competition->'prize_details') <> 'string'
      or char_length(regexp_replace(p_competition->>'prize_details', '^[[:space:]]+|[[:space:]]+$', '', 'g')) > 5000 then
      raise exception 'Rincian hadiah harus berupa teks maksimal 5000 karakter';
    end if;
  end if;
  if (p_competition->>'team_size_min')::numeric > (p_competition->>'team_size_max')::numeric then
    raise exception 'Minimal anggota tidak boleh melebihi maksimal anggota';
  end if;
end;
$$;
revoke all on function public.validate_competition_metadata(jsonb) from public, anon, authenticated;

-- Resolve a complete audience before any write. Existing selections need not
-- still be memberships; only additions require membership (except for admins).
create or replace function public.resolve_competition_audience(
  p_competition jsonb, p_visibility text, p_existing uuid[], p_can_manage boolean
)
returns uuid[]
language plpgsql security invoker set search_path = ''
as $$
declare
  v_ids uuid[];
  v_visibility text;
begin
  if (p_competition ? 'visibility') <> (p_competition ? 'audience_workspace_ids') then
    raise exception 'Visibilitas dan audiens harus diberikan bersama';
  end if;
  if not (p_competition ? 'visibility') then return p_existing; end if;
  v_visibility := p_competition->>'visibility';
  if v_visibility is null or v_visibility not in ('public', 'teams')
    or jsonb_typeof(p_competition->'audience_workspace_ids') <> 'array' then
    raise exception 'Visibilitas atau audiens kompetisi tidak valid';
  end if;
  if exists (select 1 from jsonb_array_elements(p_competition->'audience_workspace_ids') e
    where jsonb_typeof(e) <> 'string' or (e #>> '{}') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
    raise exception 'ID tim audiens tidak valid';
  end if;
  select coalesce(array_agg(distinct value::uuid order by value::uuid), array[]::uuid[])
  into v_ids from jsonb_array_elements_text(p_competition->'audience_workspace_ids');
  if v_visibility = p_visibility and v_ids = p_existing then return v_ids; end if;
  if not p_can_manage then
    raise exception 'Anda tidak memiliki izin untuk mengubah audiens kompetisi ini' using errcode = '42501';
  end if;
  if (v_visibility = 'public' and cardinality(v_ids) <> 0)
    or (v_visibility = 'teams' and cardinality(v_ids) = 0) then
    raise exception 'Kompetisi publik harus tanpa audiens; kompetisi khusus tim memerlukan minimal satu tim';
  end if;
  -- Keep selected workspaces alive through the FK insertion and validate ALL IDs.
  perform id from public.workspaces where id = any(v_ids) for key share;
  if exists (select 1 from unnest(v_ids) x(id)
    where not exists (select 1 from public.workspaces w where w.id = x.id and w.kind = 'team')) then
    raise exception 'Audiens kompetisi harus berupa tim yang valid';
  end if;
  if not public.is_admin() and exists (
    select 1 from unnest(v_ids) x(id)
    where not (x.id = any(p_existing)) and not public.is_workspace_member(x.id)
  ) then
    raise exception 'Anda hanya dapat menambahkan tim yang Anda ikuti';
  end if;
  return v_ids;
end;
$$;
revoke all on function public.resolve_competition_audience(jsonb, text, uuid[], boolean) from public, anon, authenticated;

-- Internal shared stage writer, intentionally not callable by app roles.
-- Retained IDs remain in place, preserving enrollments; any invalid stage rolls
-- back the parent, audience, stages and registration changes together.
create or replace function public.write_competition_stages(
  p_competition_id uuid, p_stages jsonb, p_is_new boolean
)
returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  v_stage jsonb;
  v_stage_id uuid;
  v_retained_ids uuid[] := array[]::uuid[];
  v_is_free boolean;
  v_price integer;
  v_start timestamptz;
  v_end timestamptz;
  v_sort integer;
  v_idx integer := 0;
begin
  if p_stages is null or jsonb_typeof(p_stages) <> 'array' or jsonb_array_length(p_stages) = 0 then
    raise exception 'Minimal satu tahap harus ditambahkan';
  end if;
  perform id from public.stages where competition_id = p_competition_id for update;
  for v_stage in select * from jsonb_array_elements(p_stages) loop
    if jsonb_typeof(v_stage) <> 'object' then raise exception 'Data tahap tidak valid'; end if;
    v_stage_id := nullif(btrim(v_stage->>'id'), '')::uuid;
    if p_is_new and v_stage_id is not null then
      raise exception 'Tahap baru tidak boleh menyertakan ID yang sudah ada';
    end if;
    if v_stage_id is not null then
      if not exists (select 1 from public.stages where id = v_stage_id and competition_id = p_competition_id) then
        raise exception 'Tahap dengan ID % tidak ditemukan pada kompetisi ini', v_stage_id;
      end if;
      if v_stage_id = any(v_retained_ids) then raise exception 'Duplikasi tahap ID %', v_stage_id; end if;
    end if;
    v_is_free := coalesce((v_stage->>'is_free')::boolean, true);
    v_price := case when v_is_free then 0 else (v_stage->>'price_idr')::integer end;
    if not v_is_free and (v_price is null or v_price <= 0) then
      raise exception 'Tahap berbayar harus memiliki harga lebih dari 0';
    end if;
    v_start := (v_stage->>'start_date')::timestamptz;
    v_end := (v_stage->>'end_date')::timestamptz;
    if v_end < v_start then raise exception 'Tanggal selesai harus setelah tanggal mulai'; end if;
    v_sort := coalesce((v_stage->>'sort_order')::integer, v_idx);
    v_idx := v_idx + 1;
    if v_stage_id is null then
      insert into public.stages (
        competition_id, name, type, is_attendance_required, start_date, end_date,
        is_free, price_idr, price_note, sort_order
      ) values (
        p_competition_id, v_stage->>'name', v_stage->>'type',
        coalesce((v_stage->>'is_attendance_required')::boolean, false), v_start, v_end,
        v_is_free, v_price, v_stage->>'price_note', v_sort
      ) returning id into v_stage_id;
    else
      update public.stages
      set name = v_stage->>'name', type = v_stage->>'type',
          is_attendance_required = coalesce((v_stage->>'is_attendance_required')::boolean, false),
          start_date = v_start, end_date = v_end, is_free = v_is_free,
          price_idr = v_price, price_note = v_stage->>'price_note', sort_order = v_sort
      where id = v_stage_id and competition_id = p_competition_id
        and row(name, type, is_attendance_required, start_date, end_date, is_free, price_idr, price_note, sort_order)
          is distinct from row(v_stage->>'name', v_stage->>'type',
            coalesce((v_stage->>'is_attendance_required')::boolean, false),
            v_start, v_end, v_is_free, v_price, v_stage->>'price_note', v_sort);
    end if;
    v_retained_ids := array_append(v_retained_ids, v_stage_id);
  end loop;
  delete from public.stages where competition_id = p_competition_id and id <> all(v_retained_ids);
end;
$$;
revoke all on function public.write_competition_stages(uuid, jsonb, boolean) from public, anon, authenticated;

create or replace function public.create_competition_with_stages(p_competition jsonb, p_stages jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_comp public.competitions%rowtype;
  v_ids uuid[];
  v_slug text;
  v_attempt integer;
begin
  if v_user_id is null then raise exception 'Not authenticated'; end if;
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

create or replace function public.update_competition_with_stages(
  p_competition_id uuid, p_competition jsonb, p_stages jsonb
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_comp public.competitions%rowtype;
  v_old_ids uuid[];
  v_ids uuid[];
begin
  if (select auth.uid()) is null then raise exception 'Not authenticated'; end if;
  select * into v_comp from public.competitions where id = p_competition_id for update;
  if not found or not public.can_view_competition(p_competition_id) then
    raise exception 'Kompetisi tidak ditemukan';
  end if;
  perform public.validate_competition_metadata(p_competition);
  select coalesce(array_agg(workspace_id order by workspace_id), array[]::uuid[]) into v_old_ids
    from public.competition_audiences where competition_id = p_competition_id;
  v_ids := public.resolve_competition_audience(
    p_competition, v_comp.visibility, v_old_ids, public.can_manage_competition(p_competition_id)
  );
  -- Immutable author/slug are never writable, even when supplied in JSON.
  update public.competitions
  set name = p_competition->>'name', description = p_competition->>'description',
      category = p_competition->>'category', level = nullif(p_competition->>'level', ''),
      organizer = p_competition->>'organizer', website_url = p_competition->>'website_url',
      guidebook_url = p_competition->>'guidebook_url', source_url = p_competition->>'source_url',
      instagram_url = p_competition->>'instagram_url', linkedin_url = p_competition->>'linkedin_url',
      contact_url = p_competition->>'contact_url', image_path = nullif(btrim(p_competition->>'image_path'), ''),
      prize_pool_idr = case when p_competition ? 'prize_pool_idr' then (p_competition->>'prize_pool_idr')::numeric else prize_pool_idr end,
      prize_details = case when p_competition ? 'prize_details'
        then nullif(regexp_replace(p_competition->>'prize_details', '^[[:space:]]+|[[:space:]]+$', '', 'g'), '')
        else prize_details end,
      team_size_min = case when p_competition ? 'team_size_min' then (p_competition->>'team_size_min')::numeric::integer else team_size_min end,
      team_size_max = case when p_competition ? 'team_size_max' then (p_competition->>'team_size_max')::numeric::integer else team_size_max end,
      visibility = case when p_competition ? 'visibility' then p_competition->>'visibility' else visibility end
  where id = p_competition_id;
  delete from public.competition_audiences
    where competition_id = p_competition_id and not (workspace_id = any(v_ids));
  insert into public.competition_audiences (competition_id, workspace_id)
    select p_competition_id, id from unnest(v_ids) x(id) where not (id = any(v_old_ids));
  perform public.write_competition_stages(p_competition_id, p_stages, false);
  -- Re-read after stage/audience invalidation; never return stale verification.
  select * into v_comp from public.competitions where id = p_competition_id;
  return jsonb_build_object(
    'competition', to_jsonb(v_comp) || jsonb_build_object('audience_workspace_ids', to_jsonb(v_ids)),
    'stages', (select coalesce(jsonb_agg(to_jsonb(s) order by s.sort_order, s.created_at), '[]'::jsonb)
      from public.stages s where s.competition_id = p_competition_id)
  );
end;
$$;
revoke all on function public.update_competition_with_stages(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.update_competition_with_stages(uuid, jsonb, jsonb) to authenticated;

-- An enrollment is still owned/deletable by its user after access loss, but new
-- joins and edits require current visibility, including joins with no stage.
drop policy "Users can join competitions" on public.user_competitions;
drop policy "Users can update own joins" on public.user_competitions;
create policy "Users can join visible competitions" on public.user_competitions
  for insert to authenticated
  with check (user_id = (select auth.uid()) and public.can_view_competition(competition_id));
create policy "Users can update visible joins" on public.user_competitions
  for update to authenticated
  using (user_id = (select auth.uid()) and public.can_view_competition(competition_id))
  with check (user_id = (select auth.uid()) and public.can_view_competition(competition_id));

create or replace function public.upsert_user_competition(p_competition_id uuid, p_patch jsonb)
returns public.user_competitions
language plpgsql security invoker set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_result public.user_competitions%rowtype;
  v_key text;
begin
  if v_user_id is null then raise exception 'Not authenticated'; end if;
  if not public.can_view_competition(p_competition_id) then raise exception 'Kompetisi tidak ditemukan'; end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then raise exception 'Patch tidak valid'; end if;
  for v_key in select jsonb_object_keys(p_patch) loop
    if v_key not in ('registered_stage_id', 'fee_paid_idr', 'notes') then
      raise exception 'Kunci patch tidak valid: %', v_key;
    end if;
  end loop;
  insert into public.user_competitions as uc (
    user_id, competition_id, registered_stage_id, fee_paid_idr, notes, joined_at
  ) values (
    v_user_id, p_competition_id, (p_patch->>'registered_stage_id')::uuid,
    (p_patch->>'fee_paid_idr')::integer, p_patch->>'notes', now()
  ) on conflict (user_id, competition_id) do update set
    registered_stage_id = case when p_patch ? 'registered_stage_id' then (p_patch->>'registered_stage_id')::uuid else uc.registered_stage_id end,
    fee_paid_idr = case when p_patch ? 'fee_paid_idr' then (p_patch->>'fee_paid_idr')::integer else uc.fee_paid_idr end,
    notes = case when p_patch ? 'notes' then p_patch->>'notes' else uc.notes end
  returning * into v_result;
  return v_result;
end;
$$;
revoke all on function public.upsert_user_competition(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.upsert_user_competition(uuid, jsonb) to authenticated;

create or replace function public.create_personal_project_for_enrollment()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_ws_id uuid;
  v_comp_name text;
begin
  -- Check before any definer catalog read, including the idempotent shortcut.
  -- Trusted service/sessionless maintenance retains fixture/migration access.
  if not public.can_view_competition(new.competition_id)
    and not coalesce((select auth.role()) = 'service_role'
      or ((select auth.uid()) is null and nullif((select auth.role()), '') is null
        and session_user in ('postgres', 'supabase_admin')
        and current_setting('role', true) in ('none', 'postgres', 'supabase_admin')), false) then
    raise exception 'Kompetisi tidak ditemukan';
  end if;
  select id into v_ws_id from public.workspaces
    where owner_id = new.user_id and kind = 'personal' for update;
  if v_ws_id is not null and not exists (
    select 1 from public.work_items where workspace_id = v_ws_id
      and kind = 'project' and competition_id = new.competition_id
  ) then
    select name into v_comp_name from public.competitions where id = new.competition_id;
    insert into public.work_items (workspace_id, kind, competition_id, title, status, progress)
      values (v_ws_id, 'project', new.competition_id, v_comp_name, null, null);
    update public.workspaces set revision = revision + 1 where id = v_ws_id;
  end if;
  return new;
end;
$$;
revoke all on function public.create_personal_project_for_enrollment() from public, anon, authenticated;

-- FOR SHARE needs row-lock privileges that app roles no longer have on stages.
-- Keep that consistency lock in a non-callable definer, with the visibility
-- check before reading a stage. Nested FK/type-change cleanup must remain able
-- to clear old registrations, even for users who have since lost access.
create or replace function public.check_user_competition_stage()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_stage_type text;
begin
  if pg_trigger_depth() = 1 and not public.can_view_competition(new.competition_id)
    and not coalesce((select auth.role()) = 'service_role'
      or ((select auth.uid()) is null and nullif((select auth.role()), '') is null
        and session_user in ('postgres', 'supabase_admin')
        and current_setting('role', true) in ('none', 'postgres', 'supabase_admin')), false) then
    raise exception 'Kompetisi tidak ditemukan';
  end if;
  if new.registered_stage_id is not null then
    select type into v_stage_type from public.stages
      where id = new.registered_stage_id and competition_id = new.competition_id for share;
    if not found then raise exception 'Tahap registrasi tidak valid untuk kompetisi ini'; end if;
    if v_stage_type <> 'registration' then raise exception 'Tahap yang dipilih harus bertipe registrasi'; end if;
  end if;
  return new;
end;
$$;
revoke all on function public.check_user_competition_stage() from public, anon, authenticated;
