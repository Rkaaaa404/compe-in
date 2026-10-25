-- =============================================================================
-- Compe-In — Forward Migration 006: Workspace Domain & Personal Backfill
-- Workspaces, workspace_members, work_items, work_dependencies, workspace_invitations
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Create tables
-- ---------------------------------------------------------------------------

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 120),
  kind text not null check (kind in ('personal', 'team')),
  owner_id uuid not null references public.users(id) on delete restrict,
  revision bigint not null default 0 check (revision >= 0),
  created_at timestamptz not null default now()
);

create unique index uq_workspaces_personal_owner
  on public.workspaces(owner_id)
  where kind = 'personal';

create index idx_workspaces_owner_id
  on public.workspaces(owner_id);

create table public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  role text not null check (role in ('editor', 'viewer')),
  joined_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create index idx_workspace_members_user_id
  on public.workspace_members(user_id);

create table public.work_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  kind text not null check (kind in ('project', 'task')),
  project_id uuid,
  parent_id uuid,
  competition_id uuid references public.competitions(id) on delete set null,
  title text not null check (char_length(trim(title)) between 1 and 200),
  description text check (description is null or char_length(description) <= 10000),
  assignee_id uuid,
  start_date date,
  end_date date,
  target_deadline date,
  status text check (status is null or status in ('todo', 'in_progress', 'done')),
  progress integer check (progress is null or (progress >= 0 and progress <= 100)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_work_items_workspace_id unique (workspace_id, id),
  constraint work_items_dates_pair_check check (
    (start_date is null and end_date is null) or
    (start_date is not null and end_date is not null and end_date >= start_date)
  ),
  constraint work_items_kind_hierarchy_check check (
    (kind = 'project' and parent_id is null and project_id is null) or
    (kind = 'task' and parent_id is not null and project_id is not null and competition_id is null)
  ),
  foreign key (workspace_id, project_id)
    references public.work_items(workspace_id, id)
    on delete cascade deferrable initially deferred,
  foreign key (workspace_id, parent_id)
    references public.work_items(workspace_id, id)
    on delete cascade deferrable initially deferred,
  foreign key (workspace_id, assignee_id)
    references public.workspace_members(workspace_id, user_id)
    on delete set null (assignee_id)
);

create unique index uq_work_items_workspace_comp
  on public.work_items(workspace_id, competition_id)
  where kind = 'project' and competition_id is not null;

create index idx_work_items_hierarchy
  on public.work_items(workspace_id, project_id, parent_id);

create index idx_work_items_assignee
  on public.work_items(workspace_id, assignee_id);

create table public.work_dependencies (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  predecessor_id uuid not null,
  successor_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (predecessor_id, successor_id),
  constraint work_dependencies_no_self check (predecessor_id <> successor_id),
  foreign key (workspace_id, predecessor_id)
    references public.work_items(workspace_id, id)
    on delete cascade deferrable initially deferred,
  foreign key (workspace_id, successor_id)
    references public.work_items(workspace_id, id)
    on delete cascade deferrable initially deferred
);

create index idx_work_dependencies_successor
  on public.work_dependencies(workspace_id, successor_id);

create table public.workspace_invitations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  token_hash text not null unique,
  role text not null check (role in ('editor', 'viewer')),
  created_by uuid references public.users(id) on delete set null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  accepted_by uuid references public.users(id) on delete set null,
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);

create index idx_workspace_invitations_workspace_id
  on public.workspace_invitations(workspace_id);

-- ---------------------------------------------------------------------------
-- 2. Constraints & Integrity Triggers
-- ---------------------------------------------------------------------------

-- Personal workspaces cannot have other members
create or replace function public.check_workspace_member_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kind text;
  v_owner_id uuid;
begin
  select kind, owner_id into v_kind, v_owner_id
  from public.workspaces
  where id = new.workspace_id;

  if v_kind = 'personal' and new.user_id <> v_owner_id then
    raise exception 'Workspace personal tidak dapat memiliki anggota lain';
  end if;
  return new;
end;
$$;

revoke all on function public.check_workspace_member_insert() from public;

create trigger trg_check_workspace_member_personal
  before insert on public.workspace_members
  for each row execute function public.check_workspace_member_insert();

-- Personal workspaces cannot change kind or owner
create or replace function public.check_workspace_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.kind = 'personal' and (new.kind <> 'personal' or new.owner_id <> old.owner_id) then
    raise exception 'Workspace personal tidak dapat diubah jenis atau pemiliknya';
  end if;
  return new;
end;
$$;

revoke all on function public.check_workspace_update() from public;

create trigger trg_check_workspace_update
  before update on public.workspaces
  for each row execute function public.check_workspace_update();

-- Deferred constraint trigger: ensure workspace owner is always a member with role 'editor'
create or replace function public.enforce_workspace_owner_membership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws record;
  v_has_owner_member boolean;
  v_ws_id uuid;
begin
  if tg_table_name = 'workspace_members' then
    v_ws_id := coalesce(new.workspace_id, old.workspace_id);
  else
    v_ws_id := coalesce(new.id, old.id);
  end if;

  if v_ws_id is not null then
    for v_ws in
      select w.id, w.owner_id
      from public.workspaces w
      where w.id = v_ws_id
    loop
      select exists (
        select 1 from public.workspace_members
        where workspace_id = v_ws.id
          and user_id = v_ws.owner_id
          and role = 'editor'
      ) into v_has_owner_member;

      if not v_has_owner_member then
        raise exception 'Pemilik workspace harus terdaftar sebagai anggota dengan peran editor';
      end if;
    end loop;
  end if;

  return null;
end;
$$;

revoke all on function public.enforce_workspace_owner_membership() from public;

create constraint trigger trg_enforce_owner_membership_ws
  after insert or update on public.workspaces
  deferrable initially deferred
  for each row execute function public.enforce_workspace_owner_membership();

create constraint trigger trg_enforce_owner_membership_mem
  after update or delete on public.workspace_members
  deferrable initially deferred
  for each row execute function public.enforce_workspace_owner_membership();

-- ---------------------------------------------------------------------------
-- 3. Membership helper functions
-- ---------------------------------------------------------------------------

create or replace function public.workspace_role(p_workspace_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when w.owner_id = (select auth.uid()) then 'owner'
    else m.role
  end
  from public.workspaces w
  left join public.workspace_members m
    on m.workspace_id = w.id and m.user_id = (select auth.uid())
  where w.id = p_workspace_id
    and (w.owner_id = (select auth.uid()) or m.user_id is not null);
$$;

revoke all on function public.workspace_role(uuid) from public;
grant execute on function public.workspace_role(uuid) to authenticated;

create or replace function public.is_workspace_member(p_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.workspace_role(p_workspace_id) is not null;
$$;

revoke all on function public.is_workspace_member(uuid) from public;
grant execute on function public.is_workspace_member(uuid) to authenticated;

create or replace function public.get_workspace_members(p_workspace_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid;
  v_is_member boolean;
  v_result jsonb;
begin
  v_caller_id := (select auth.uid());
  if v_caller_id is null then
    raise exception 'Not authenticated';
  end if;

  select public.is_workspace_member(p_workspace_id) into v_is_member;
  if not v_is_member then
    raise exception 'Workspace tidak ditemukan atau akses ditolak';
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'user_id', u.id,
      'full_name', u.full_name,
      'avatar_url', u.avatar_url,
      'role', case when w.owner_id = u.id then 'owner' else m.role end
    )
    order by (case when w.owner_id = u.id then 0 when m.role = 'editor' then 1 else 2 end), u.full_name
  ), '[]'::jsonb)
  into v_result
  from public.workspace_members m
  join public.workspaces w on w.id = m.workspace_id
  join public.users u on u.id = m.user_id
  where m.workspace_id = p_workspace_id;

  return v_result;
end;
$$;

revoke all on function public.get_workspace_members(uuid) from public;
grant execute on function public.get_workspace_members(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. RLS & Revocation of direct mutation
-- ---------------------------------------------------------------------------

revoke all on table public.workspaces from public, anon, authenticated;
revoke all on table public.workspace_members from public, anon, authenticated;
revoke all on table public.work_items from public, anon, authenticated;
revoke all on table public.work_dependencies from public, anon, authenticated;
revoke all on table public.workspace_invitations from public, anon, authenticated;

alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.work_items enable row level security;
alter table public.work_dependencies enable row level security;
alter table public.workspace_invitations enable row level security;

grant select on table public.workspaces to authenticated;
grant select on table public.workspace_members to authenticated;
grant select on table public.work_items to authenticated;
grant select on table public.work_dependencies to authenticated;
-- No select on workspace_invitations to authenticated/anon

create policy "Workspace members can view workspaces"
  on public.workspaces for select to authenticated
  using (public.is_workspace_member(id));

create policy "Workspace members can view members"
  on public.workspace_members for select to authenticated
  using (public.is_workspace_member(workspace_id));

create policy "Workspace members can view work items"
  on public.work_items for select to authenticated
  using (public.is_workspace_member(workspace_id));

create policy "Workspace members can view dependencies"
  on public.work_dependencies for select to authenticated
  using (public.is_workspace_member(workspace_id));

-- ---------------------------------------------------------------------------
-- 5. User Triggers & Enrollment Triggers
-- ---------------------------------------------------------------------------

-- Create personal workspace on new user creation
create or replace function public.handle_user_personal_workspace()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws_id uuid;
begin
  insert into public.workspaces (name, kind, owner_id)
  values ('Personal', 'personal', new.id)
  returning id into v_ws_id;

  insert into public.workspace_members (workspace_id, user_id, role)
  values (v_ws_id, new.id, 'editor');

  return new;
end;
$$;

revoke all on function public.handle_user_personal_workspace() from public;

drop trigger if exists trg_users_personal_workspace on public.users;
create trigger trg_users_personal_workspace
  after insert on public.users
  for each row execute function public.handle_user_personal_workspace();

-- Internal root-creation helper for enrollments
create or replace function public.create_personal_project_for_enrollment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws_id uuid;
  v_comp_name text;
begin
  -- Find and lock personal workspace
  select id into v_ws_id
  from public.workspaces
  where owner_id = new.user_id and kind = 'personal'
  for update;

  if v_ws_id is not null then
    if not exists (
      select 1 from public.work_items
      where workspace_id = v_ws_id
        and kind = 'project'
        and competition_id = new.competition_id
    ) then
      select name into v_comp_name
      from public.competitions
      where id = new.competition_id;

      insert into public.work_items (
        workspace_id,
        kind,
        competition_id,
        title,
        status,
        progress
      )
      values (
        v_ws_id,
        'project',
        new.competition_id,
        coalesce(v_comp_name, 'Kompetisi'),
        null,
        null
      );

      update public.workspaces
      set revision = revision + 1
      where id = v_ws_id;
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.create_personal_project_for_enrollment() from public;

drop trigger if exists trg_user_competitions_create_project on public.user_competitions;
create trigger trg_user_competitions_create_project
  after insert on public.user_competitions
  for each row execute function public.create_personal_project_for_enrollment();

-- ---------------------------------------------------------------------------
-- 6. Forward Migration Backfill
-- ---------------------------------------------------------------------------

do $$
declare
  v_user record;
  v_ws_id uuid;
  v_uc record;
  v_comp_name text;
begin
  -- Lock users and user_competitions against concurrent inserts during backfill
  lock table public.users in share mode;
  lock table public.user_competitions in share mode;

  -- Backfill personal workspaces for existing users
  for v_user in select id from public.users loop
    if not exists (
      select 1 from public.workspaces where owner_id = v_user.id and kind = 'personal'
    ) then
      insert into public.workspaces (name, kind, owner_id)
      values ('Personal', 'personal', v_user.id)
      returning id into v_ws_id;

      insert into public.workspace_members (workspace_id, user_id, role)
      values (v_ws_id, v_user.id, 'editor');
    end if;
  end loop;

  -- Backfill project roots for existing user_competitions
  for v_uc in select user_id, competition_id from public.user_competitions loop
    select id into v_ws_id
    from public.workspaces
    where owner_id = v_uc.user_id and kind = 'personal';

    if v_ws_id is not null then
      if not exists (
        select 1 from public.work_items
        where workspace_id = v_ws_id
          and kind = 'project'
          and competition_id = v_uc.competition_id
      ) then
        select name into v_comp_name
        from public.competitions
        where id = v_uc.competition_id;

        insert into public.work_items (
          workspace_id,
          kind,
          competition_id,
          title
        )
        values (
          v_ws_id,
          'project',
          v_uc.competition_id,
          coalesce(v_comp_name, 'Kompetisi')
        );
      end if;
    end if;
  end loop;
end;
$$;
