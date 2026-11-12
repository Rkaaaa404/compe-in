-- =============================================================================
-- Compe-In — Forward Migration 017: Admin User & Team Management
-- Admin-only RPCs to list users, change the global role, create teams for a
-- chosen owner, and add/update/remove team members without invitations.
-- Every function re-checks public.is_admin(); app roles get no table grants.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- admin_list_users: paginated user directory with team memberships
-- ---------------------------------------------------------------------------

create or replace function public.admin_list_users(
  p_search text default null,
  p_limit integer default 50,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_search text := nullif(trim(coalesce(p_search, '')), '');
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_users jsonb;
  v_total integer;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN: Hanya administrator yang dapat mengelola pengguna';
  end if;

  select count(*) into v_total
  from public.users u
  where v_search is null
    or u.email ilike '%' || v_search || '%'
    or u.full_name ilike '%' || v_search || '%';

  select coalesce(jsonb_agg(row_data order by sort_name, sort_id), '[]'::jsonb)
  into v_users
  from (
    select
      lower(coalesce(nullif(trim(u.full_name), ''), u.email)) as sort_name,
      u.id as sort_id,
      jsonb_build_object(
        'id', u.id,
        'email', u.email,
        'full_name', u.full_name,
        'avatar_url', u.avatar_url,
        'role', u.role,
        'created_at', u.created_at,
        'teams', coalesce((
          select jsonb_agg(jsonb_build_object(
            'workspace_id', w.id,
            'name', w.name,
            'role', case when w.owner_id = u.id then 'owner' else m.role end
          ) order by w.name)
          from public.workspace_members m
          join public.workspaces w on w.id = m.workspace_id and w.kind = 'team'
          where m.user_id = u.id
        ), '[]'::jsonb)
      ) as row_data
    from public.users u
    where v_search is null
      or u.email ilike '%' || v_search || '%'
      or u.full_name ilike '%' || v_search || '%'
    order by lower(coalesce(nullif(trim(u.full_name), ''), u.email)), u.id
    limit v_limit offset v_offset
  ) page;

  return jsonb_build_object('users', v_users, 'total', v_total);
end;
$$;

-- ---------------------------------------------------------------------------
-- admin_set_user_role: promote/demote with self and last-admin guards
-- ---------------------------------------------------------------------------

create or replace function public.admin_set_user_role(p_user_id uuid, p_role text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current text;
  v_admin_count integer;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN: Hanya administrator yang dapat mengubah peran pengguna';
  end if;
  if p_role is null or p_role not in ('user', 'admin') then
    raise exception 'INVALID_HIERARCHY: Peran pengguna tidak valid';
  end if;

  -- Serialize role changes so two admins cannot demote each other concurrently.
  perform 1 from public.users where role = 'admin' for update;

  select role into v_current from public.users where id = p_user_id for update;
  if not found then
    raise exception 'WORKSPACE_NOT_FOUND: Pengguna tidak ditemukan';
  end if;

  if v_current = p_role then
    return jsonb_build_object('success', true, 'role', p_role);
  end if;

  if p_role = 'user' then
    if p_user_id = (select auth.uid()) then
      raise exception 'FORBIDDEN: Anda tidak dapat mencabut peran admin Anda sendiri';
    end if;
    select count(*) into v_admin_count from public.users where role = 'admin';
    if v_admin_count <= 1 then
      raise exception 'FORBIDDEN: Minimal harus ada satu administrator';
    end if;
  end if;

  update public.users set role = p_role where id = p_user_id;
  return jsonb_build_object('success', true, 'role', p_role);
end;
$$;

-- ---------------------------------------------------------------------------
-- admin_list_teams: every team workspace with owner and member count
-- ---------------------------------------------------------------------------

create or replace function public.admin_list_teams(p_search text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_search text := nullif(trim(coalesce(p_search, '')), '');
  v_teams jsonb;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN: Hanya administrator yang dapat melihat semua tim';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', w.id,
    'name', w.name,
    'owner_id', w.owner_id,
    'owner_name', coalesce(nullif(trim(o.full_name), ''), o.email),
    'member_count', (select count(*) from public.workspace_members m where m.workspace_id = w.id),
    'revision', w.revision,
    'created_at', w.created_at
  ) order by lower(w.name), w.id), '[]'::jsonb)
  into v_teams
  from public.workspaces w
  join public.users o on o.id = w.owner_id
  where w.kind = 'team'
    and (v_search is null or w.name ilike '%' || v_search || '%');

  return v_teams;
end;
$$;

-- ---------------------------------------------------------------------------
-- admin_create_team: create a team owned by any user
-- ---------------------------------------------------------------------------

create or replace function public.admin_create_team(p_name text, p_owner_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := trim(coalesce(p_name, ''));
  v_ws public.workspaces%rowtype;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN: Hanya administrator yang dapat membuat tim untuk pengguna lain';
  end if;
  if char_length(v_name) < 1 or char_length(v_name) > 120 then
    raise exception 'INVALID_HIERARCHY: Nama tim harus antara 1 dan 120 karakter';
  end if;
  if p_owner_id is null or not exists (select 1 from public.users where id = p_owner_id) then
    raise exception 'WORKSPACE_NOT_FOUND: Pemilik tim tidak ditemukan';
  end if;

  insert into public.workspaces (name, kind, owner_id)
  values (v_name, 'team', p_owner_id)
  returning * into v_ws;

  insert into public.workspace_members (workspace_id, user_id, role)
  values (v_ws.id, p_owner_id, 'editor');

  return jsonb_build_object('id', v_ws.id, 'name', v_ws.name, 'owner_id', v_ws.owner_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- admin_set_team_member: add a user to a team or change their role
-- ---------------------------------------------------------------------------

create or replace function public.admin_set_team_member(
  p_workspace_id uuid,
  p_user_id uuid,
  p_role text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws public.workspaces%rowtype;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN: Hanya administrator yang dapat mengatur anggota tim';
  end if;
  if p_role is null or p_role not in ('editor', 'viewer') then
    raise exception 'INVALID_HIERARCHY: Peran anggota tidak valid';
  end if;

  select * into v_ws from public.workspaces where id = p_workspace_id for update;
  if not found or v_ws.kind <> 'team' then
    raise exception 'WORKSPACE_NOT_FOUND: Tim tidak ditemukan';
  end if;
  if not exists (select 1 from public.users where id = p_user_id) then
    raise exception 'WORKSPACE_NOT_FOUND: Pengguna tidak ditemukan';
  end if;
  if p_user_id = v_ws.owner_id then
    raise exception 'FORBIDDEN: Peran pemilik tim tidak dapat diubah';
  end if;

  insert into public.workspace_members (workspace_id, user_id, role)
  values (p_workspace_id, p_user_id, p_role)
  on conflict (workspace_id, user_id) do update set role = excluded.role;

  update public.workspaces set revision = revision + 1 where id = p_workspace_id;
  return jsonb_build_object('success', true, 'role', p_role);
end;
$$;

-- ---------------------------------------------------------------------------
-- admin_remove_team_member: remove a non-owner from a team
-- ---------------------------------------------------------------------------

create or replace function public.admin_remove_team_member(p_workspace_id uuid, p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws public.workspaces%rowtype;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN: Hanya administrator yang dapat mengatur anggota tim';
  end if;

  select * into v_ws from public.workspaces where id = p_workspace_id for update;
  if not found or v_ws.kind <> 'team' then
    raise exception 'WORKSPACE_NOT_FOUND: Tim tidak ditemukan';
  end if;
  if p_user_id = v_ws.owner_id then
    raise exception 'FORBIDDEN: Pemilik tim tidak dapat dikeluarkan; transfer kepemilikan terlebih dahulu';
  end if;

  delete from public.workspace_members
  where workspace_id = p_workspace_id and user_id = p_user_id;
  if not found then
    raise exception 'WORKSPACE_NOT_FOUND: Anggota tidak ditemukan di tim ini';
  end if;

  update public.workspaces set revision = revision + 1 where id = p_workspace_id;
  return jsonb_build_object('success', true);
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants: authenticated only (functions enforce is_admin internally)
-- ---------------------------------------------------------------------------

revoke all on function public.admin_list_users(text, integer, integer) from public, anon, authenticated;
revoke all on function public.admin_set_user_role(uuid, text) from public, anon, authenticated;
revoke all on function public.admin_list_teams(text) from public, anon, authenticated;
revoke all on function public.admin_create_team(text, uuid) from public, anon, authenticated;
revoke all on function public.admin_set_team_member(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.admin_remove_team_member(uuid, uuid) from public, anon, authenticated;

grant execute on function public.admin_list_users(text, integer, integer) to authenticated;
grant execute on function public.admin_set_user_role(uuid, text) to authenticated;
grant execute on function public.admin_list_teams(text) to authenticated;
grant execute on function public.admin_create_team(text, uuid) to authenticated;
grant execute on function public.admin_set_team_member(uuid, uuid, text) to authenticated;
grant execute on function public.admin_remove_team_member(uuid, uuid) to authenticated;
