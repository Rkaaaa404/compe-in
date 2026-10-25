-- =============================================================================
-- Compe-In — Forward Migration 008: Workspace Collaboration, Invitations & Moves
-- Team workspace creation, administration, cryptographic bearer invitations,
-- and atomic personal-to-team project move
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Ensure pgcrypto extension is installed
-- ---------------------------------------------------------------------------

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- 2. Team Creation RPC: create_team_workspace
-- ---------------------------------------------------------------------------

create or replace function public.create_team_workspace(
  p_name text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid;
  v_name text;
  v_ws_id uuid;
  v_ws record;
begin
  v_caller_id := (select auth.uid());
  if v_caller_id is null then
    raise exception 'Not authenticated';
  end if;

  v_name := trim(p_name);
  if v_name is null or char_length(v_name) < 1 or char_length(v_name) > 120 then
    raise exception 'INVALID_HIERARCHY: Nama workspace harus antara 1 dan 120 karakter';
  end if;

  insert into public.workspaces (name, kind, owner_id)
  values (v_name, 'team', v_caller_id)
  returning * into v_ws;

  insert into public.workspace_members (workspace_id, user_id, role)
  values (v_ws.id, v_caller_id, 'editor');

  return jsonb_build_object(
    'id', v_ws.id,
    'name', v_ws.name,
    'kind', v_ws.kind,
    'owner_id', v_ws.owner_id,
    'role', 'owner',
    'revision', v_ws.revision,
    'created_at', v_ws.created_at
  );
end;
$$;

revoke all on function public.create_team_workspace(text) from public;
grant execute on function public.create_team_workspace(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Workspace Administration RPC: manage_workspace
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
  v_cleared_count integer := 0;
begin
  v_caller_id := (select auth.uid());
  if v_caller_id is null then
    raise exception 'Not authenticated';
  end if;

  -- Lock workspace row FOR UPDATE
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

  -- Special case: leave workspace (caller leaves team)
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

    -- Clear caller's assignments
    update public.work_items
    set assignee_id = null
    where workspace_id = p_workspace_id and assignee_id = v_caller_id;

    -- Remove member
    delete from public.workspace_members
    where workspace_id = p_workspace_id and user_id = v_caller_id;

    -- Bump revision
    update public.workspaces
    set revision = revision + 1
    where id = p_workspace_id;

    return jsonb_build_object('success', true);
  end if;

  -- Administrative commands require caller to be owner
  if v_ws.owner_id <> v_caller_id then
    raise exception 'FORBIDDEN: Hanya pemilik workspace yang dapat melakukan tindakan administrasi';
  end if;

  if v_ws.kind = 'personal' then
    raise exception 'FORBIDDEN: Operasi administrasi tidak diizinkan pada workspace personal';
  end if;

  -- Verify revision
  if p_expected_revision <> v_ws.revision then
    raise exception 'STALE_REVISION: Revisi workspace sudah berubah; silakan muat ulang';
  end if;

  if v_cmd_type = 'rename' then
    v_name := trim(p_command->>'name');
    if v_name is null or char_length(v_name) < 1 or char_length(v_name) > 120 then
      raise exception 'INVALID_HIERARCHY: Nama workspace harus antara 1 dan 120 karakter';
    end if;

    update public.workspaces
    set name = v_name, revision = revision + 1
    where id = p_workspace_id;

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

    if v_role = 'viewer' then
      -- Downgrade clears assignments
      select count(*) into v_cleared_count
      from public.work_items
      where workspace_id = p_workspace_id and assignee_id = v_target_user_id;

      update public.work_items
      set assignee_id = null
      where workspace_id = p_workspace_id and assignee_id = v_target_user_id;
    end if;

    update public.workspace_members
    set role = v_role
    where workspace_id = p_workspace_id and user_id = v_target_user_id;

    update public.workspaces
    set revision = revision + 1
    where id = p_workspace_id;

    return jsonb_build_object('success', true, 'cleared_assignments_count', v_cleared_count);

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

    select count(*) into v_cleared_count
    from public.work_items
    where workspace_id = p_workspace_id and assignee_id = v_target_user_id;

    update public.work_items
    set assignee_id = null
    where workspace_id = p_workspace_id and assignee_id = v_target_user_id;

    delete from public.workspace_members
    where workspace_id = p_workspace_id and user_id = v_target_user_id;

    update public.workspaces
    set revision = revision + 1
    where id = p_workspace_id;

    return jsonb_build_object('success', true, 'cleared_assignments_count', v_cleared_count);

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

    update public.workspaces
    set owner_id = v_target_user_id, revision = revision + 1
    where id = p_workspace_id;

    return jsonb_build_object('success', true, 'new_owner_id', v_target_user_id);

  elsif v_cmd_type = 'delete' then
    delete from public.workspaces
    where id = p_workspace_id;

    return jsonb_build_object('success', true);

  else
    raise exception 'INVALID_HIERARCHY: Tipe perintah tidak dikenal: %', v_cmd_type;
  end if;
end;
$$;

revoke all on function public.manage_workspace(uuid, bigint, jsonb) from public;
grant execute on function public.manage_workspace(uuid, bigint, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Invitation RPCs
-- ---------------------------------------------------------------------------

create or replace function public.create_workspace_invitation(
  p_workspace_id uuid,
  p_role text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid;
  v_ws record;
  v_raw_token text;
  v_token_hash text;
  v_expires_at timestamptz;
  v_inv_id uuid;
begin
  v_caller_id := (select auth.uid());
  if v_caller_id is null then
    raise exception 'Not authenticated';
  end if;

  select * into v_ws from public.workspaces where id = p_workspace_id;
  if not found then
    raise exception 'WORKSPACE_NOT_FOUND: Workspace tidak ditemukan';
  end if;

  if v_ws.owner_id <> v_caller_id then
    raise exception 'FORBIDDEN: Hanya pemilik workspace yang dapat membuat undangan';
  end if;

  if v_ws.kind <> 'team' then
    raise exception 'FORBIDDEN: Undangan hanya dapat dibuat untuk workspace tim';
  end if;

  if p_role not in ('editor', 'viewer') then
    raise exception 'INVALID_HIERARCHY: Peran undangan harus editor atau viewer';
  end if;

  -- Generate 32 cryptographically random bytes encoded as hex (64 chars)
  v_raw_token := encode(extensions.gen_random_bytes(32), 'hex');
  v_token_hash := encode(extensions.digest(v_raw_token, 'sha256'), 'hex');
  v_expires_at := now() + interval '7 days';

  insert into public.workspace_invitations (
    workspace_id, token_hash, role, created_by, expires_at
  ) values (
    p_workspace_id, v_token_hash, p_role, v_caller_id, v_expires_at
  ) returning id into v_inv_id;

  return jsonb_build_object(
    'id', v_inv_id,
    'token', v_raw_token,
    'role', p_role,
    'expires_at', v_expires_at
  );
end;
$$;

revoke all on function public.create_workspace_invitation(uuid, text) from public;
grant execute on function public.create_workspace_invitation(uuid, text) to authenticated;

create or replace function public.list_workspace_invitations(
  p_workspace_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid;
  v_ws record;
  v_result jsonb;
begin
  v_caller_id := (select auth.uid());
  if v_caller_id is null then
    raise exception 'Not authenticated';
  end if;

  select * into v_ws from public.workspaces where id = p_workspace_id;
  if not found or v_ws.owner_id <> v_caller_id then
    raise exception 'FORBIDDEN: Hanya pemilik workspace yang dapat melihat daftar undangan';
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', id,
      'role', role,
      'created_at', created_at,
      'expires_at', expires_at,
      'revoked_at', revoked_at,
      'accepted_at', accepted_at,
      'accepted_by', accepted_by
    )
    order by created_at desc
  ), '[]'::jsonb)
  into v_result
  from public.workspace_invitations
  where workspace_id = p_workspace_id;

  return v_result;
end;
$$;

revoke all on function public.list_workspace_invitations(uuid) from public;
grant execute on function public.list_workspace_invitations(uuid) to authenticated;

create or replace function public.revoke_workspace_invitation(
  p_invitation_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid;
  v_inv record;
begin
  v_caller_id := (select auth.uid());
  if v_caller_id is null then
    raise exception 'Not authenticated';
  end if;

  select i.*, w.owner_id
  into v_inv
  from public.workspace_invitations i
  join public.workspaces w on w.id = i.workspace_id
  where i.id = p_invitation_id;

  if not found or v_inv.owner_id <> v_caller_id then
    raise exception 'FORBIDDEN: Hanya pemilik workspace yang dapat mencabut undangan';
  end if;

  update public.workspace_invitations
  set revoked_at = now()
  where id = p_invitation_id and revoked_at is null;
end;
$$;

revoke all on function public.revoke_workspace_invitation(uuid) from public;
grant execute on function public.revoke_workspace_invitation(uuid) to authenticated;

create or replace function public.inspect_workspace_invitation(
  p_token text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid;
  v_token_hash text;
  v_inv record;
begin
  v_caller_id := (select auth.uid());
  if v_caller_id is null then
    raise exception 'Not authenticated';
  end if;

  v_token_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');

  select i.*, w.name as workspace_name
  into v_inv
  from public.workspace_invitations i
  join public.workspaces w on w.id = i.workspace_id
  where i.token_hash = v_token_hash;

  if not found or v_inv.revoked_at is not null or v_inv.accepted_at is not null or v_inv.expires_at <= now() then
    raise exception 'WORKSPACE_NOT_FOUND: Undangan tidak valid atau sudah kedaluwarsa';
  end if;

  return jsonb_build_object(
    'workspace_name', v_inv.workspace_name,
    'role', v_inv.role
  );
end;
$$;

revoke all on function public.inspect_workspace_invitation(text) from public;
grant execute on function public.inspect_workspace_invitation(text) to authenticated;

create or replace function public.accept_workspace_invitation(
  p_token text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid;
  v_token_hash text;
  v_inv record;
  v_ws record;
begin
  v_caller_id := (select auth.uid());
  if v_caller_id is null then
    raise exception 'Not authenticated';
  end if;

  v_token_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');

  -- Discover workspace ID first to lock workspace FOR UPDATE before invitation row
  select workspace_id into v_inv
  from public.workspace_invitations
  where token_hash = v_token_hash;

  if not found then
    raise exception 'WORKSPACE_NOT_FOUND: Undangan tidak valid atau sudah kedaluwarsa';
  end if;

  -- Lock workspace
  select * into v_ws
  from public.workspaces
  where id = v_inv.workspace_id
  for update;

  -- Lock invitation
  select * into v_inv
  from public.workspace_invitations
  where token_hash = v_token_hash
  for update;

  if not found then
    raise exception 'WORKSPACE_NOT_FOUND: Undangan tidak valid atau sudah kedaluwarsa';
  end if;

  -- Check if already consumed by someone else
  if v_inv.accepted_at is not null and v_inv.accepted_by <> v_caller_id then
    raise exception 'WORKSPACE_NOT_FOUND: Undangan tidak valid atau sudah kedaluwarsa';
  end if;

  -- Check if revoked or expired
  if v_inv.revoked_at is not null or v_inv.expires_at <= now() then
    raise exception 'WORKSPACE_NOT_FOUND: Undangan tidak valid atau sudah kedaluwarsa';
  end if;

  -- If caller is already a member, return current membership without consuming token
  if exists (
    select 1 from public.workspace_members
    where workspace_id = v_inv.workspace_id and user_id = v_caller_id
  ) then
    select role into v_inv.role
    from public.workspace_members
    where workspace_id = v_inv.workspace_id and user_id = v_caller_id;

    return jsonb_build_object(
      'success', true,
      'workspace_id', v_inv.workspace_id,
      'role', case when v_ws.owner_id = v_caller_id then 'owner' else v_inv.role end
    );
  end if;

  -- If caller accepted previously but was removed: consumed token cannot rejoin
  if v_inv.accepted_at is not null and v_inv.accepted_by = v_caller_id then
    raise exception 'WORKSPACE_NOT_FOUND: Undangan sudah pernah digunakan';
  end if;

  -- Add caller as member
  insert into public.workspace_members (workspace_id, user_id, role)
  values (v_inv.workspace_id, v_caller_id, v_inv.role);

  -- Mark invitation accepted
  update public.workspace_invitations
  set accepted_at = now(), accepted_by = v_caller_id
  where id = v_inv.id;

  -- Bump workspace revision
  update public.workspaces
  set revision = revision + 1
  where id = v_inv.workspace_id;

  return jsonb_build_object(
    'success', true,
    'workspace_id', v_inv.workspace_id,
    'role', v_inv.role
  );
end;
$$;

revoke all on function public.accept_workspace_invitation(text) from public;
grant execute on function public.accept_workspace_invitation(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Personal Project Move RPC: move_personal_project
-- ---------------------------------------------------------------------------

create or replace function public.move_personal_project(
  p_project_id uuid,
  p_target_workspace_id uuid,
  p_source_revision bigint,
  p_target_revision bigint,
  p_apply boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid;
  v_project record;
  v_source_ws record;
  v_target_ws record;
  v_source_id uuid;
  v_target_id uuid;
  v_first_lock uuid;
  v_second_lock uuid;

  v_task_count integer := 0;
  v_cleared_assignee_count integer := 0;
  v_has_external_deps boolean := false;
begin
  v_caller_id := (select auth.uid());
  if v_caller_id is null then
    raise exception 'Not authenticated';
  end if;

  -- Look up project root
  select * into v_project
  from public.work_items
  where id = p_project_id and kind = 'project';

  if not found then
    raise exception 'WORKSPACE_NOT_FOUND: Proyek tidak ditemukan';
  end if;

  v_source_id := v_project.workspace_id;
  v_target_id := p_target_workspace_id;

  if v_source_id = v_target_id then
    raise exception 'INVALID_HIERARCHY: Proyek sudah berada di workspace target';
  end if;

  -- Lock both workspaces in UUID order to prevent deadlocks
  if v_source_id < v_target_id then
    v_first_lock := v_source_id;
    v_second_lock := v_target_id;
  else
    v_first_lock := v_target_id;
    v_second_lock := v_source_id;
  end if;

  perform 1 from public.workspaces where id = v_first_lock for update;
  perform 1 from public.workspaces where id = v_second_lock for update;

  select * into v_source_ws from public.workspaces where id = v_source_id;
  select * into v_target_ws from public.workspaces where id = v_target_id;

  if not found then
    raise exception 'WORKSPACE_NOT_FOUND: Workspace target tidak ditemukan';
  end if;

  -- Source workspace must be caller's personal workspace
  if v_source_ws.kind <> 'personal' or v_source_ws.owner_id <> v_caller_id then
    raise exception 'FORBIDDEN: Pemindahan hanya dapat dilakukan dari workspace personal milik sendiri';
  end if;

  -- Target workspace must be a team workspace where caller is owner or editor
  if v_target_ws.kind <> 'team' then
    raise exception 'FORBIDDEN: Workspace tujuan harus berupa workspace tim';
  end if;

  if v_target_ws.owner_id <> v_caller_id and not exists (
    select 1 from public.workspace_members
    where workspace_id = v_target_id and user_id = v_caller_id and role = 'editor'
  ) then
    raise exception 'FORBIDDEN: Anda harus menjadi pemilik atau editor pada workspace tujuan';
  end if;

  -- Check revisions
  if v_source_ws.revision <> p_source_revision or v_target_ws.revision <> p_target_revision then
    raise exception 'STALE_REVISION: Revisi workspace sudah berubah; silakan muat ulang';
  end if;

  -- Check if destination already has a project for this competition
  if v_project.competition_id is not null and exists (
    select 1 from public.work_items
    where workspace_id = v_target_id
      and kind = 'project'
      and competition_id = v_project.competition_id
  ) then
    raise exception 'PROJECT_ALREADY_EXISTS: Target workspace sudah memiliki proyek untuk kompetisi ini';
  end if;

  -- Check external dependencies
  with recursive subtree as (
    select id from public.work_items where id = p_project_id
    union all
    select t.id from public.work_items t join subtree s on t.parent_id = s.id
  )
  select exists (
    select 1 from public.work_dependencies
    where workspace_id = v_source_id
      and (
        (predecessor_id in (select id from subtree) and successor_id not in (select id from subtree)) or
        (successor_id in (select id from subtree) and predecessor_id not in (select id from subtree))
      )
  ) into v_has_external_deps;

  if v_has_external_deps then
    raise exception 'EXTERNAL_DEPENDENCIES: Proyek memiliki dependensi dengan proyek lain di workspace asal';
  end if;

  -- Count tasks and assignees to be cleared
  with recursive subtree as (
    select id, assignee_id from public.work_items where id = p_project_id
    union all
    select t.id, t.assignee_id from public.work_items t join subtree s on t.parent_id = s.id
  )
  select
    count(*),
    count(*) filter (where assignee_id is not null and not exists (
      select 1 from public.workspace_members m
      where m.workspace_id = v_target_id and m.user_id = subtree.assignee_id and m.role = 'editor'
    ) and subtree.assignee_id <> v_target_ws.owner_id)
  into v_task_count, v_cleared_assignee_count
  from subtree;

  if p_apply = false then
    -- Preview mode
    return jsonb_build_object(
      'project_id', p_project_id,
      'task_count', v_task_count,
      'cleared_assignee_count', v_cleared_assignee_count,
      'target_workspace_name', v_target_ws.name
    );
  else
    -- Commit move: update workspace_id for subtree and internal dependencies
    with recursive subtree as (
      select id from public.work_items where id = p_project_id
      union all
      select t.id from public.work_items t join subtree s on t.parent_id = s.id
    )
    update public.work_dependencies
    set workspace_id = v_target_id
    where predecessor_id in (select id from subtree)
      and successor_id in (select id from subtree);

    with recursive subtree as (
      select id from public.work_items where id = p_project_id
      union all
      select t.id from public.work_items t join subtree s on t.parent_id = s.id
    )
    update public.work_items
    set
      workspace_id = v_target_id,
      assignee_id = case
        when assignee_id is not null and not exists (
          select 1 from public.workspace_members m
          where m.workspace_id = v_target_id and m.user_id = public.work_items.assignee_id and m.role = 'editor'
        ) and assignee_id <> v_target_ws.owner_id then null
        else assignee_id
      end,
      updated_at = now()
    where id in (select id from subtree);

    -- Bump revisions on both workspaces
    update public.workspaces set revision = revision + 1 where id = v_source_id;
    update public.workspaces set revision = revision + 1 where id = v_target_id;

    return jsonb_build_object(
      'success', true,
      'project_id', p_project_id,
      'task_count', v_task_count,
      'cleared_assignee_count', v_cleared_assignee_count
    );
  end if;
end;
$$;

revoke all on function public.move_personal_project(uuid, uuid, bigint, bigint, boolean) from public;
grant execute on function public.move_personal_project(uuid, uuid, bigint, bigint, boolean) to authenticated;
