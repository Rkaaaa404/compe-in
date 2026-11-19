-- =============================================================================
-- Compe-In — Forward Migration 023: Admin User Ban & Account Deletion
-- Adds banned_at / ban_reason on public.users, syncs bans to auth.users
-- (banned_until + session revocation), and adds admin_set_user_ban /
-- admin_delete_user RPCs with self, last-admin, and team-owner guards.
-- =============================================================================

alter table public.users
  add column if not exists banned_at timestamptz,
  add column if not exists ban_reason text;

create index if not exists idx_users_banned_at
  on public.users (banned_at)
  where banned_at is not null;

-- ---------------------------------------------------------------------------
-- is_admin: ensure banned admins cannot invoke admin privileges
-- ---------------------------------------------------------------------------

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.users
    where id = (select auth.uid())
      and role = 'admin'
      and banned_at is null
  );
$$;

-- ---------------------------------------------------------------------------
-- admin_list_users: include banned_at and ban_reason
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
        'banned_at', u.banned_at,
        'ban_reason', u.ban_reason,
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
-- admin_set_user_ban: ban or unban a user and revoke active auth sessions
-- ---------------------------------------------------------------------------

create or replace function public.admin_set_user_ban(
  p_user_id uuid,
  p_banned boolean,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user public.users%rowtype;
  v_active_admins integer;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_banned_at timestamptz;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN: Hanya administrator yang dapat memblokir pengguna';
  end if;
  if p_banned is null then
    raise exception 'INVALID_HIERARCHY: Status blokir tidak valid';
  end if;
  if v_reason is not null and char_length(v_reason) > 300 then
    raise exception 'INVALID_HIERARCHY: Alasan blokir maksimal 300 karakter';
  end if;

  -- Serialize admin mutations to protect last-admin invariant.
  perform 1 from public.users where role = 'admin' for update;

  select * into v_user from public.users where id = p_user_id for update;
  if not found then
    raise exception 'WORKSPACE_NOT_FOUND: Pengguna tidak ditemukan';
  end if;

  if p_banned then
    if p_user_id = (select auth.uid()) then
      raise exception 'FORBIDDEN: Anda tidak dapat memblokir akun Anda sendiri';
    end if;
    if v_user.role = 'admin' and v_user.banned_at is null then
      select count(*) into v_active_admins
      from public.users
      where role = 'admin' and banned_at is null;
      if v_active_admins <= 1 then
        raise exception 'FORBIDDEN: Minimal harus ada satu administrator aktif';
      end if;
    end if;

    v_banned_at := coalesce(v_user.banned_at, now());

    update public.users
    set banned_at = v_banned_at,
        ban_reason = v_reason
    where id = p_user_id;

    update auth.users
    set banned_until = 'infinity'::timestamptz
    where id = p_user_id;

    delete from auth.sessions where user_id = p_user_id;
  else
    v_banned_at := null;
    v_reason := null;

    update public.users
    set banned_at = null,
        ban_reason = null
    where id = p_user_id;

    update auth.users
    set banned_until = null
    where id = p_user_id;
  end if;

  return jsonb_build_object(
    'success', true,
    'banned', p_banned,
    'banned_at', v_banned_at,
    'ban_reason', v_reason
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- admin_delete_user: permanently delete a user account and personal data
-- ---------------------------------------------------------------------------

create or replace function public.admin_delete_user(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user public.users%rowtype;
  v_active_admins integer;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN: Hanya administrator yang dapat menghapus akun pengguna';
  end if;

  perform 1 from public.users where role = 'admin' for update;

  select * into v_user from public.users where id = p_user_id for update;
  if not found then
    raise exception 'WORKSPACE_NOT_FOUND: Pengguna tidak ditemukan';
  end if;

  if p_user_id = (select auth.uid()) then
    raise exception 'FORBIDDEN: Anda tidak dapat menghapus akun Anda sendiri';
  end if;

  if v_user.role = 'admin' and v_user.banned_at is null then
    select count(*) into v_active_admins
    from public.users
    where role = 'admin' and banned_at is null;
    if v_active_admins <= 1 then
      raise exception 'FORBIDDEN: Minimal harus ada satu administrator aktif';
    end if;
  end if;

  if exists (
    select 1 from public.workspaces
    where owner_id = p_user_id and kind = 'team'
  ) then
    raise exception 'FORBIDDEN: Pengguna masih menjadi pemilik tim. Hapus atau pindahkan kepemilikan tim terlebih dahulu.';
  end if;

  -- Remove personal workspace (workspaces.owner_id has ON DELETE RESTRICT)
  delete from public.workspaces
  where owner_id = p_user_id and kind = 'personal';

  -- Delete auth user (cascades to public.users, sessions, memberships, etc.)
  delete from auth.users where id = p_user_id;

  -- Defensive cleanup if public.users row was not cascaded
  delete from public.users where id = p_user_id;

  return jsonb_build_object('success', true);
end;
$$;

revoke all on function public.admin_set_user_ban(uuid, boolean, text) from public;
grant execute on function public.admin_set_user_ban(uuid, boolean, text) to authenticated;

revoke all on function public.admin_delete_user(uuid) from public;
grant execute on function public.admin_delete_user(uuid) to authenticated;
