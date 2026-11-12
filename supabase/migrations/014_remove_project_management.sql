-- =============================================================================
-- Compe-In — Forward Migration 014: Remove Project Management
-- Drops work items, dependencies, Gantt planning RPCs and enrollment project
-- roots. Team workspaces, membership, invitations and audiences are retained.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Triggers that create or sync work items
-- ---------------------------------------------------------------------------

drop trigger if exists trg_user_competitions_create_project on public.user_competitions;
drop trigger if exists trg_competition_project_access on public.competitions;
drop trigger if exists trg_work_item_competition_access on public.work_items;

-- ---------------------------------------------------------------------------
-- 2. Tables (first: their RLS policies depend on can_view_work_item)
-- ---------------------------------------------------------------------------

drop table if exists public.work_dependencies;
drop table if exists public.work_items;

-- ---------------------------------------------------------------------------
-- 3. Project-management functions
-- ---------------------------------------------------------------------------

drop function if exists public.get_project_overview(uuid);
drop function if exists public.plan_workspace_change(uuid, bigint, jsonb, boolean);
drop function if exists public.compute_workspace_plan(uuid, jsonb);
drop function if exists public.move_personal_project(uuid, uuid, bigint, bigint, boolean);
drop function if exists public.can_view_work_item(uuid);
drop function if exists public.sync_work_item_competition_access();
drop function if exists public.sync_competition_project_access();
drop function if exists public.create_personal_project_for_enrollment();

-- ---------------------------------------------------------------------------
-- 4. manage_workspace without task-assignment cleanup
-- ---------------------------------------------------------------------------

create or replace function public.manage_workspace(
  p_workspace_id uuid,
  p_expected_revision bigint,
  p_command jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid;
  v_ws record;
  v_cmd_type text;
  v_target_user_id uuid;
  v_role text;
  v_name text;
begin
  v_caller_id := (select auth.uid());
  if v_caller_id is null then
    raise exception 'Not authenticated';
  end if;

  select * into v_ws
  from public.workspaces
  where id = p_workspace_id
  for update;

  if not found then
    raise exception 'WORKSPACE_NOT_FOUND: Workspace tidak ditemukan';
  end if;

  v_cmd_type := p_command->>'type';
  if v_cmd_type is null then
    raise exception 'INVALID_HIERARCHY: Tipe perintah tidak valid';
  end if;

  if v_cmd_type = 'leave' then
    if v_ws.kind = 'personal' then
      raise exception 'FORBIDDEN: Tidak dapat keluar dari workspace personal';
    end if;
    if v_ws.owner_id = v_caller_id then
      raise exception 'FORBIDDEN: Pemilik tim harus mentransfer kepemilikan terlebih dahulu sebelum keluar';
    end if;
    if not exists (
      select 1 from public.workspace_members
      where workspace_id = p_workspace_id and user_id = v_caller_id
    ) then
      raise exception 'FORBIDDEN: Anda bukan anggota workspace ini';
    end if;

    delete from public.workspace_members
    where workspace_id = p_workspace_id and user_id = v_caller_id;

    update public.workspaces set revision = revision + 1 where id = p_workspace_id;
    return jsonb_build_object('success', true);
  end if;

  if v_ws.owner_id <> v_caller_id then
    raise exception 'FORBIDDEN: Hanya pemilik workspace yang dapat melakukan tindakan administrasi';
  end if;
  if v_ws.kind = 'personal' then
    raise exception 'FORBIDDEN: Operasi administrasi tidak diizinkan pada workspace personal';
  end if;
  if p_expected_revision <> v_ws.revision then
    raise exception 'STALE_REVISION: Revisi workspace sudah berubah; silakan muat ulang';
  end if;

  if v_cmd_type = 'rename' then
    v_name := trim(p_command->>'name');
    if v_name is null or char_length(v_name) < 1 or char_length(v_name) > 120 then
      raise exception 'INVALID_HIERARCHY: Nama workspace harus antara 1 dan 120 karakter';
    end if;
    update public.workspaces set name = v_name, revision = revision + 1 where id = p_workspace_id;
    return jsonb_build_object('success', true, 'name', v_name);

  elsif v_cmd_type = 'set_member_role' then
    v_target_user_id := (p_command->>'user_id')::uuid;
    v_role := p_command->>'role';
    if v_target_user_id is null or v_role not in ('editor', 'viewer') then
      raise exception 'INVALID_HIERARCHY: Parameter peran anggota tidak valid';
    end if;
    if v_target_user_id = v_ws.owner_id then
      raise exception 'FORBIDDEN: Peran pemilik workspace tidak dapat diubah';
    end if;
    if not exists (
      select 1 from public.workspace_members
      where workspace_id = p_workspace_id and user_id = v_target_user_id
    ) then
      raise exception 'WORKSPACE_NOT_FOUND: Anggota tidak ditemukan di workspace ini';
    end if;
    update public.workspace_members set role = v_role
    where workspace_id = p_workspace_id and user_id = v_target_user_id;
    update public.workspaces set revision = revision + 1 where id = p_workspace_id;
    return jsonb_build_object('success', true);

  elsif v_cmd_type = 'remove_member' then
    v_target_user_id := (p_command->>'user_id')::uuid;
    if v_target_user_id is null then
      raise exception 'INVALID_HIERARCHY: ID anggota wajib diisi';
    end if;
    if v_target_user_id = v_ws.owner_id then
      raise exception 'FORBIDDEN: Pemilik workspace tidak dapat dikeluarkan';
    end if;
    if not exists (
      select 1 from public.workspace_members
      where workspace_id = p_workspace_id and user_id = v_target_user_id
    ) then
      raise exception 'WORKSPACE_NOT_FOUND: Anggota tidak ditemukan di workspace ini';
    end if;
    delete from public.workspace_members
    where workspace_id = p_workspace_id and user_id = v_target_user_id;
    update public.workspaces set revision = revision + 1 where id = p_workspace_id;
    return jsonb_build_object('success', true);

  elsif v_cmd_type = 'transfer_ownership' then
    v_target_user_id := (p_command->>'user_id')::uuid;
    if v_target_user_id is null then
      raise exception 'INVALID_HIERARCHY: ID anggota target wajib diisi';
    end if;
    if not exists (
      select 1 from public.workspace_members
      where workspace_id = p_workspace_id and user_id = v_target_user_id and role = 'editor'
    ) then
      raise exception 'FORBIDDEN: Transfer kepemilikan hanya dapat dilakukan ke anggota dengan peran editor';
    end if;
    update public.workspaces set owner_id = v_target_user_id, revision = revision + 1
    where id = p_workspace_id;
    return jsonb_build_object('success', true, 'new_owner_id', v_target_user_id);

  elsif v_cmd_type = 'delete' then
    delete from public.workspaces where id = p_workspace_id;
    return jsonb_build_object('success', true);

  else
    raise exception 'INVALID_HIERARCHY: Tipe perintah tidak dikenal: %', v_cmd_type;
  end if;
end;
$$;

revoke all on function public.manage_workspace(uuid, bigint, jsonb) from public, anon, authenticated;
grant execute on function public.manage_workspace(uuid, bigint, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. list_my_workspaces — workspace + member listing (replaces overview RPC)
-- ---------------------------------------------------------------------------

create or replace function public.list_my_workspaces(p_workspace_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid := (select auth.uid());
  v_workspaces jsonb;
  v_members jsonb;
begin
  if v_caller_id is null then
    raise exception 'Not authenticated';
  end if;

  if p_workspace_id is not null and not public.is_workspace_member(p_workspace_id) then
    raise exception 'WORKSPACE_NOT_FOUND: Workspace tidak ditemukan';
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', w.id,
      'name', w.name,
      'kind', w.kind,
      'owner_id', w.owner_id,
      'role', case when w.owner_id = v_caller_id then 'owner' else m.role end,
      'revision', w.revision,
      'created_at', w.created_at
    )
    order by (case when w.kind = 'personal' then 0 else 1 end), w.name
  ), '[]'::jsonb)
  into v_workspaces
  from public.workspaces w
  left join public.workspace_members m on m.workspace_id = w.id and m.user_id = v_caller_id
  where (w.owner_id = v_caller_id or m.user_id is not null)
    and (p_workspace_id is null or w.id = p_workspace_id);

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'workspace_id', m.workspace_id,
      'user_id', u.id,
      'full_name', u.full_name,
      'avatar_url', u.avatar_url,
      'role', case when w.owner_id = u.id then 'owner' else m.role end
    )
    order by (case when w.owner_id = u.id then 0 when m.role = 'editor' then 1 else 2 end), u.full_name
  ), '[]'::jsonb)
  into v_members
  from public.workspace_members m
  join public.workspaces w on w.id = m.workspace_id
  join public.users u on u.id = m.user_id
  where public.is_workspace_member(w.id)
    and (p_workspace_id is null or w.id = p_workspace_id);

  return jsonb_build_object('workspaces', v_workspaces, 'members', v_members);
end;
$$;

revoke all on function public.list_my_workspaces(uuid) from public, anon, authenticated;
grant execute on function public.list_my_workspaces(uuid) to authenticated;
