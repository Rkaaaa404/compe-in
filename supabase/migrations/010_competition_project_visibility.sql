-- Competition visibility follows project snapshots, including catalog deletion.
-- Provenance intentionally has no FK: deleting a private competition must fail closed.
alter table public.work_items add column restricted_competition_id uuid;
alter table public.work_items add constraint work_items_restricted_root_check
  check (kind = 'project' or restricted_competition_id is null);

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
  elsif new.competition_id is not null then
    select visibility into v_visibility
    from public.competitions where id = new.competition_id
    for share;
    new.restricted_competition_id := case when v_visibility = 'teams' then new.competition_id else null end;
  elsif tg_op = 'UPDATE' then
    -- Preserve historical restrictions when ON DELETE SET NULL detaches the root.
    new.restricted_competition_id := old.restricted_competition_id;
  else
    new.restricted_competition_id := null;
  end if;
  return new;
end;
$$;
revoke all on function public.sync_work_item_competition_access() from public, anon, authenticated;

create trigger trg_work_item_competition_access
  before insert or update of competition_id on public.work_items
  for each row execute function public.sync_work_item_competition_access();

create or replace function public.sync_competition_project_access()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.work_items
  set restricted_competition_id = case when new.visibility = 'teams' then new.id else null end
  where kind = 'project' and competition_id = new.id;
  return new;
end;
$$;
revoke all on function public.sync_competition_project_access() from public, anon, authenticated;

create trigger trg_competition_project_access
  after update of visibility on public.competitions
  for each row when (old.visibility is distinct from new.visibility)
  execute function public.sync_competition_project_access();

update public.work_items i
set restricted_competition_id = c.id
from public.competitions c
where i.kind = 'project' and i.competition_id = c.id and c.visibility = 'teams';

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
  );
$$;
revoke all on function public.can_view_work_item(uuid) from public, anon, authenticated;
grant execute on function public.can_view_work_item(uuid) to authenticated;

drop policy "Workspace members can view work items" on public.work_items;
create policy "Workspace members can view work items"
  on public.work_items for select to authenticated
  using (public.can_view_work_item(id));

drop policy "Workspace members can view dependencies" on public.work_dependencies;
create policy "Workspace members can view dependencies"
  on public.work_dependencies for select to authenticated
  using (public.is_workspace_member(workspace_id)
    and public.can_view_work_item(predecessor_id)
    and public.can_view_work_item(successor_id));

-- Keep the complete simulation graph. Visibility and mutation reachability are
-- separate sets; neither RLS nor output filtering may truncate scheduling edges.
create or replace function public.compute_workspace_plan(
  p_workspace_id uuid,
  p_command jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cmd_type text;
  v_item_id uuid;
  v_parent_id uuid;
  v_project_id uuid;
  v_comp_id uuid;
  v_title text;
  v_desc text;
  v_assignee_id uuid;
  v_start date;
  v_end date;
  v_deadline date;
  v_status text;
  v_progress integer;
  v_patch jsonb;
  v_group_id uuid;
  v_pred_id uuid;
  v_succ_id uuid;

  v_target_item record;
  v_target_parent record;
  v_temp_record record;

  -- Change tracking
  v_shifted jsonb := '[]'::jsonb;
  v_deleted_item_ids jsonb := '[]'::jsonb;
  v_removed_dependencies jsonb := '[]'::jsonb;
  v_converted_summary_ids jsonb := '[]'::jsonb;
  v_warnings jsonb := '[]'::jsonb;

  -- Temporary tables for graph processing
  v_nodes_count integer;
  v_processed_count integer;
  v_curr_node uuid;
  v_succ_node uuid;
  v_req_start date;
  v_shift_delta integer;
  v_is_direct boolean;
  v_succ_status text;
  v_succ_title text;
  v_succ_old_start date;
  v_succ_old_end date;

  v_result_items jsonb;
  v_result_deps jsonb;
  v_reference uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'Not authenticated';
  end if;
  if coalesce(public.workspace_role(p_workspace_id), '') not in ('owner', 'editor') then
    raise exception 'FORBIDDEN: Tidak memiliki hak akses untuk mengubah workspace ini';
  end if;

  v_cmd_type := p_command->>'type';
  if v_cmd_type is null then
    raise exception 'INVALID_HIERARCHY: Tipe perintah tidak valid';
  end if;

  -- Create temporary tables to simulate mutations
  drop table if exists temp_work_items;
  create temporary table temp_work_items (
    id uuid primary key,
    workspace_id uuid not null,
    kind text not null,
    project_id uuid,
    parent_id uuid,
    competition_id uuid,
    title text not null,
    description text,
    assignee_id uuid,
    start_date date,
    end_date date,
    target_deadline date,
    status text,
    progress integer,
    created_at timestamptz,
    updated_at timestamptz,
    is_direct_edit boolean default false
  ) on commit drop;

  drop table if exists temp_work_dependencies;
  create temporary table temp_work_dependencies (
    workspace_id uuid not null,
    predecessor_id uuid not null,
    successor_id uuid not null,
    created_at timestamptz,
    primary key (predecessor_id, successor_id)
  ) on commit drop;

  -- Copy current workspace state into temp tables
  insert into temp_work_items (
    id, workspace_id, kind, project_id, parent_id, competition_id,
    title, description, assignee_id, start_date, end_date,
    target_deadline, status, progress, created_at, updated_at
  )
  select
    id, workspace_id, kind, project_id, parent_id, competition_id,
    title, description, assignee_id, start_date, end_date,
    target_deadline, status, progress, created_at, updated_at
  from public.work_items
  where workspace_id = p_workspace_id;

  insert into temp_work_dependencies (workspace_id, predecessor_id, successor_id, created_at)
  select workspace_id, predecessor_id, successor_id, created_at
  from public.work_dependencies
  where workspace_id = p_workspace_id;

  -- Validate every supplied item reference before any existence shortcuts or
  -- title-bearing diagnostics, including IDs outside this workspace.
  for v_reference in
    select value::uuid from jsonb_each_text(p_command)
    where key in ('item_id', 'parent_id', 'project_id', 'predecessor_id', 'successor_id', 'group_id')
      and value is not null
  loop
    if exists (select 1 from public.work_items where id = v_reference)
      and not exists (
        select 1 from public.work_items
        where id = v_reference and workspace_id = p_workspace_id
          and public.can_view_work_item(id)
      ) then
      raise exception 'FORBIDDEN: Item kerja tidak dapat diakses';
    end if;
  end loop;

  if v_cmd_type = 'create_project' then
    v_comp_id := (p_command->>'competition_id')::uuid;
    if not public.can_view_competition(v_comp_id) then
      raise exception 'FORBIDDEN: Kompetisi tidak dapat diakses';
    end if;
    if exists (select 1 from public.competitions where id = v_comp_id and visibility = 'teams')
      and exists (select 1 from public.workspaces where id = p_workspace_id and kind = 'team')
      and not exists (
        select 1 from public.competition_audiences
        where competition_id = v_comp_id and workspace_id = p_workspace_id
      ) then
      raise exception 'FORBIDDEN: Workspace tujuan bukan audiens kompetisi';
    end if;
  end if;

  drop table if exists temp_visible_work_items;
  create temporary table temp_visible_work_items (id uuid primary key) on commit drop;
  insert into temp_visible_work_items
  select id from temp_work_items where public.can_view_work_item(id);

  drop table if exists temp_affected_work_items;
  create temporary table temp_affected_work_items (id uuid primary key) on commit drop;
  -- Hierarchy edges include ancestors and full subtrees, so summary dependencies
  -- and cross-project dependencies participate before simulation changes them.
  with recursive edges(a, b) as (
    select id, parent_id from temp_work_items where parent_id is not null
    union
    select predecessor_id, successor_id from temp_work_dependencies
  ), seeds(id) as (
    select value::uuid from jsonb_each_text(p_command)
    where key in ('item_id', 'parent_id', 'project_id', 'predecessor_id', 'successor_id', 'group_id')
      and value is not null
    union
    select id from temp_work_items
    where v_cmd_type = 'create_project' and kind = 'project' and competition_id = v_comp_id
  ), component(id) as (
    select i.id from temp_work_items i join seeds s on s.id = i.id
    union
    select case when e.a = c.id then e.b else e.a end
    from component c join edges e on e.a = c.id or e.b = c.id
  )
  insert into temp_affected_work_items select id from component;

  if exists (
    select 1 from temp_affected_work_items a
    where not exists (select 1 from temp_visible_work_items v where v.id = a.id)
  ) then
    raise exception 'FORBIDDEN: Perubahan melibatkan proyek yang tidak dapat diakses';
  end if;

  -- -------------------------------------------------------------------------
  -- Execute command on temporary state
  -- -------------------------------------------------------------------------

  if v_cmd_type = 'create_project' then
    v_item_id := (p_command->>'item_id')::uuid;
    v_comp_id := (p_command->>'competition_id')::uuid;

    if v_comp_id is null or v_item_id is null then
      raise exception 'INVALID_HIERARCHY: ID proyek dan ID kompetisi wajib diisi';
    end if;

    -- Check if root already exists for this competition
    select id into v_temp_record from temp_work_items
    where kind = 'project' and competition_id = v_comp_id;
    if found then
      -- Idempotent outcome: return current state without creating duplicate
      null;
    else
      -- Verify competition exists in catalog
      select name into v_title from public.competitions where id = v_comp_id;
      if not found then
        raise exception 'WORKSPACE_NOT_FOUND: Kompetisi katalog tidak ditemukan';
      end if;

      insert into temp_work_items (
        id, workspace_id, kind, project_id, parent_id, competition_id,
        title, description, assignee_id, start_date, end_date, target_deadline,
        status, progress, created_at, updated_at
      ) values (
        v_item_id, p_workspace_id, 'project', null, null, v_comp_id,
        coalesce(v_title, 'Kompetisi'), null, null, null, null, null,
        null, null, now(), now()
      );
    end if;

  elsif v_cmd_type = 'create_task' then
    v_item_id := (p_command->>'item_id')::uuid;
    v_parent_id := (p_command->>'parent_id')::uuid;
    v_title := trim(p_command->>'title');
    v_desc := p_command->>'description';
    if p_command ? 'assignee_id' and jsonb_typeof(p_command->'assignee_id') <> 'null' then
      v_assignee_id := (p_command->>'assignee_id')::uuid;
    else
      v_assignee_id := null;
    end if;

    if p_command ? 'start_date' and jsonb_typeof(p_command->'start_date') <> 'null' then
      v_start := (p_command->>'start_date')::date;
    else
      v_start := null;
    end if;

    if p_command ? 'end_date' and jsonb_typeof(p_command->'end_date') <> 'null' then
      v_end := (p_command->>'end_date')::date;
    else
      v_end := null;
    end if;

    if p_command ? 'target_deadline' and jsonb_typeof(p_command->'target_deadline') <> 'null' then
      v_deadline := (p_command->>'target_deadline')::date;
    else
      v_deadline := null;
    end if;

    if v_title is null or char_length(v_title) < 1 or char_length(v_title) > 200 then
      raise exception 'INVALID_HIERARCHY: Judul tugas harus antara 1 dan 200 karakter';
    end if;

    if (v_start is null and v_end is not null) or (v_start is not null and v_end is null) or (v_start is not null and v_end < v_start) then
      raise exception 'INVALID_HIERARCHY: Tanggal mulai dan selesai harus keduanya diisi atau kosong, dan selesai >= mulai';
    end if;

    -- Verify parent exists in workspace
    select * into v_target_parent from temp_work_items where id = v_parent_id;
    if not found then
      raise exception 'INVALID_HIERARCHY: Induk tugas tidak ditemukan di workspace ini';
    end if;

    if v_target_parent.kind = 'project' then
      v_project_id := v_target_parent.id;
    else
      v_project_id := v_target_parent.project_id;
    end if;

    -- Check if parent was a leaf task (kind = 'task' and had no children)
    if v_target_parent.kind = 'task' then
      select exists (
        select 1 from temp_work_items where parent_id = v_target_parent.id
      ) into v_is_direct;

      if not v_is_direct then
        -- Parent was a leaf. Adding a child converts it to summary task.
        -- Allowed only if it is todo / 0 and has no direct dependencies.
        if coalesce(v_target_parent.status, 'todo') <> 'todo' or coalesce(v_target_parent.progress, 0) <> 0 then
          raise exception 'INVALID_HIERARCHY: Tugas dengan progres/status aktif tidak dapat langsung dijadikan kelompok; gunakan bungkus kelompok (wrap_task)';
        end if;

        if exists (
          select 1 from temp_work_dependencies
          where predecessor_id = v_target_parent.id or successor_id = v_target_parent.id
        ) then
          raise exception 'INVALID_HIERARCHY: Tugas dengan dependensi langsung tidak dapat dijadikan kelompok anak; gunakan bungkus kelompok (wrap_task)';
        end if;

        -- Convert parent to summary
        update temp_work_items
        set start_date = null, end_date = null, status = null, progress = null
        where id = v_target_parent.id;

        v_converted_summary_ids := v_converted_summary_ids || jsonb_build_array(v_target_parent.id::text);
      end if;
    end if;

    -- Verify assignee membership if provided
    if v_assignee_id is not null then
      if not exists (
        select 1 from public.workspace_members
        where workspace_id = p_workspace_id
          and user_id = v_assignee_id
          and role = 'editor'
      ) and not exists (
        select 1 from public.workspaces
        where id = p_workspace_id
          and owner_id = v_assignee_id
      ) then
        raise exception 'FORBIDDEN: Penerima tugas harus anggota editor pada workspace';
      end if;
    end if;

    -- Insert new leaf task
    insert into temp_work_items (
      id, workspace_id, kind, project_id, parent_id, competition_id,
      title, description, assignee_id, start_date, end_date, target_deadline,
      status, progress, created_at, updated_at, is_direct_edit
    ) values (
      v_item_id, p_workspace_id, 'task', v_project_id, v_parent_id, null,
      v_title, v_desc, v_assignee_id, v_start, v_end, v_deadline,
      'todo', 0, now(), now(), true
    );

  elsif v_cmd_type = 'update_item' then
    v_item_id := (p_command->>'item_id')::uuid;
    v_patch := p_command->'patch';

    select * into v_target_item from temp_work_items where id = v_item_id;
    if not found then
      raise exception 'WORKSPACE_NOT_FOUND: Item kerja tidak ditemukan';
    end if;

    -- Check if item is summary task or project
    select exists (
      select 1 from temp_work_items where parent_id = v_target_item.id
    ) into v_is_direct; -- true if has children

    if v_target_item.kind = 'project' or v_is_direct then
      -- Summary task or project: leaf-field edits are rejected
      if v_patch ? 'start_date' or v_patch ? 'end_date' or v_patch ? 'status' or v_patch ? 'progress' then
        raise exception 'INVALID_HIERARCHY: Tanggal, status, dan progres pada kelompok/proyek diturunkan dari sub-tugas dan tidak dapat diedit langsung';
      end if;

      if v_patch ? 'title' then
        v_title := trim(v_patch->>'title');
        if v_title is null or char_length(v_title) < 1 or char_length(v_title) > 200 then
          raise exception 'INVALID_HIERARCHY: Judul harus antara 1 dan 200 karakter';
        end if;
        update temp_work_items set title = v_title where id = v_item_id;
      end if;

      if v_patch ? 'description' then
        update temp_work_items
        set description = case when jsonb_typeof(v_patch->'description') = 'null' then null else v_patch->>'description' end
        where id = v_item_id;
      end if;

      if v_patch ? 'assignee_id' then
        if jsonb_typeof(v_patch->'assignee_id') = 'null' then
          update temp_work_items set assignee_id = null where id = v_item_id;
        else
          v_assignee_id := (v_patch->>'assignee_id')::uuid;
          if not exists (
            select 1 from public.workspace_members
            where workspace_id = p_workspace_id and user_id = v_assignee_id and role = 'editor'
          ) and not exists (
            select 1 from public.workspaces
            where id = p_workspace_id and owner_id = v_assignee_id
          ) then
            raise exception 'FORBIDDEN: Penerima tugas harus anggota editor pada workspace';
          end if;
          update temp_work_items set assignee_id = v_assignee_id where id = v_item_id;
        end if;
      end if;

      if v_patch ? 'target_deadline' then
        update temp_work_items
        set target_deadline = case when jsonb_typeof(v_patch->'target_deadline') = 'null' then null else (v_patch->>'target_deadline')::date end
        where id = v_item_id;
      end if;

    else
      -- Leaf task
      if v_patch ? 'title' then
        v_title := trim(v_patch->>'title');
        if v_title is null or char_length(v_title) < 1 or char_length(v_title) > 200 then
          raise exception 'INVALID_HIERARCHY: Judul harus antara 1 dan 200 karakter';
        end if;
        update temp_work_items set title = v_title where id = v_item_id;
      end if;

      if v_patch ? 'description' then
        update temp_work_items
        set description = case when jsonb_typeof(v_patch->'description') = 'null' then null else v_patch->>'description' end
        where id = v_item_id;
      end if;

      if v_patch ? 'assignee_id' then
        if jsonb_typeof(v_patch->'assignee_id') = 'null' then
          update temp_work_items set assignee_id = null where id = v_item_id;
        else
          v_assignee_id := (v_patch->>'assignee_id')::uuid;
          if not exists (
            select 1 from public.workspace_members
            where workspace_id = p_workspace_id and user_id = v_assignee_id and role = 'editor'
          ) and not exists (
            select 1 from public.workspaces
            where id = p_workspace_id and owner_id = v_assignee_id
          ) then
            raise exception 'FORBIDDEN: Penerima tugas harus anggota editor pada workspace';
          end if;
          update temp_work_items set assignee_id = v_assignee_id where id = v_item_id;
        end if;
      end if;

      if v_patch ? 'target_deadline' then
        update temp_work_items
        set target_deadline = case when jsonb_typeof(v_patch->'target_deadline') = 'null' then null else (v_patch->>'target_deadline')::date end
        where id = v_item_id;
      end if;

      -- Status and progress rules
      if v_patch ? 'status' and v_patch ? 'progress' then
        v_status := v_patch->>'status';
        v_progress := (v_patch->>'progress')::integer;

        if v_status not in ('todo', 'in_progress', 'done') then
          raise exception 'INVALID_PROGRESS: Status tugas tidak valid';
        end if;
        if v_progress is null or v_progress < 0 or v_progress > 100 then
          raise exception 'INVALID_PROGRESS: Progres harus bernilai 0 sampai 100';
        end if;

        if v_status = 'todo' and v_progress <> 0 then
          raise exception 'INVALID_PROGRESS: Tugas berstatus todo harus memiliki progres 0%%';
        elsif v_status = 'done' and v_progress <> 100 then
          raise exception 'INVALID_PROGRESS: Tugas berstatus done harus memiliki progres 100%%';
        elsif v_status = 'in_progress' and (v_progress < 0 or v_progress > 99) then
          raise exception 'INVALID_PROGRESS: Tugas berstatus in_progress harus memiliki progres 0 sampai 99%%';
        end if;

        update temp_work_items set status = v_status, progress = v_progress where id = v_item_id;

      elsif v_patch ? 'status' then
        v_status := v_patch->>'status';
        if v_status not in ('todo', 'in_progress', 'done') then
          raise exception 'INVALID_PROGRESS: Status tugas tidak valid';
        end if;

        if v_status = 'todo' then
          v_progress := 0;
        elsif v_status = 'done' then
          v_progress := 100;
        else -- in_progress
          if coalesce(v_target_item.progress, 0) = 100 then
            v_progress := 0;
          else
            v_progress := coalesce(v_target_item.progress, 0);
          end if;
        end if;

        update temp_work_items set status = v_status, progress = v_progress where id = v_item_id;

      elsif v_patch ? 'progress' then
        v_progress := (v_patch->>'progress')::integer;
        if v_progress is null or v_progress < 0 or v_progress > 100 then
          raise exception 'INVALID_PROGRESS: Progres harus bernilai 0 sampai 100';
        end if;

        if v_progress = 0 then
          v_status := 'todo';
        elsif v_progress = 100 then
          v_status := 'done';
        else
          v_status := 'in_progress';
        end if;

        update temp_work_items set status = v_status, progress = v_progress where id = v_item_id;
      end if;

      -- Dates update
      if v_patch ? 'start_date' or v_patch ? 'end_date' then
        v_start := case
          when v_patch ? 'start_date' and jsonb_typeof(v_patch->'start_date') <> 'null' then (v_patch->>'start_date')::date
          when v_patch ? 'start_date' then null
          else v_target_item.start_date
        end;

        v_end := case
          when v_patch ? 'end_date' and jsonb_typeof(v_patch->'end_date') <> 'null' then (v_patch->>'end_date')::date
          when v_patch ? 'end_date' then null
          else v_target_item.end_date
        end;

        if (v_start is null and v_end is not null) or (v_start is not null and v_end is null) or (v_start is not null and v_end < v_start) then
          raise exception 'INVALID_HIERARCHY: Tanggal mulai dan selesai harus keduanya diisi atau kosong, dan selesai >= mulai';
        end if;

        -- If clearing dates, verify task does not participate in dependencies
        if v_start is null and v_end is null then
          if exists (
            select 1 from temp_work_dependencies
            where predecessor_id = v_item_id or successor_id = v_item_id
          ) then
            raise exception 'DEPENDENCY_REQUIRES_SCHEDULE: Tugas yang memiliki dependensi tidak boleh dihapus tanggalnya';
          end if;
        end if;

        update temp_work_items
        set start_date = v_start, end_date = v_end, is_direct_edit = true
        where id = v_item_id;
      end if;

    end if;

  elsif v_cmd_type = 'wrap_task' then
    v_item_id := (p_command->>'item_id')::uuid;
    v_group_id := (p_command->>'group_id')::uuid;
    v_title := trim(p_command->>'title');

    if v_title is null or char_length(v_title) < 1 or char_length(v_title) > 200 then
      raise exception 'INVALID_HIERARCHY: Judul kelompok harus antara 1 dan 200 karakter';
    end if;

    select * into v_target_item from temp_work_items where id = v_item_id;
    if not found or v_target_item.kind = 'project' then
      raise exception 'INVALID_HIERARCHY: Hanya tugas yang dapat dibungkus dalam kelompok';
    end if;

    if exists (select 1 from temp_work_items where id = v_group_id) then
      raise exception 'INVALID_HIERARCHY: ID kelompok bentrok dengan item yang sudah ada';
    end if;

    -- Insert new summary group at item's current parent
    insert into temp_work_items (
      id, workspace_id, kind, project_id, parent_id, competition_id,
      title, description, assignee_id, start_date, end_date, target_deadline,
      status, progress, created_at, updated_at
    ) values (
      v_group_id, p_workspace_id, 'task', v_target_item.project_id, v_target_item.parent_id, null,
      v_title, null, null, null, null, null,
      null, null, now(), now()
    );

    -- Reparent item under the new group
    update temp_work_items set parent_id = v_group_id where id = v_item_id;

    v_converted_summary_ids := v_converted_summary_ids || jsonb_build_array(v_group_id::text);

  elsif v_cmd_type = 'reparent_task' then
    v_item_id := (p_command->>'item_id')::uuid;
    v_parent_id := (p_command->>'parent_id')::uuid;

    select * into v_target_item from temp_work_items where id = v_item_id;
    if not found or v_target_item.kind = 'project' then
      raise exception 'INVALID_HIERARCHY: Hanya tugas yang dapat dipindahkan posisinya';
    end if;

    select * into v_target_parent from temp_work_items where id = v_parent_id;
    if not found then
      raise exception 'INVALID_HIERARCHY: Induk target tidak ditemukan';
    end if;

    -- Must belong to same project
    if v_target_parent.kind = 'project' then
      if v_target_parent.id <> v_target_item.project_id then
        raise exception 'INVALID_HIERARCHY: Pemindahan tugas lintas proyek tidak diizinkan';
      end if;
    else
      if v_target_parent.project_id <> v_target_item.project_id then
        raise exception 'INVALID_HIERARCHY: Pemindahan tugas lintas proyek tidak diizinkan';
      end if;
    end if;

    -- Cannot parent under self or descendants
    with recursive descendants as (
      select id from temp_work_items where parent_id = v_item_id
      union all
      select t.id from temp_work_items t join descendants d on t.parent_id = d.id
    )
    select exists (select 1 from descendants where id = v_parent_id) into v_is_direct;

    if v_parent_id = v_item_id or v_is_direct then
      raise exception 'INVALID_HIERARCHY: Tidak dapat memindahkan tugas ke bawah dirinya sendiri atau keturunannya';
    end if;

    -- If target parent is currently a leaf, convert it
    if v_target_parent.kind = 'task' then
      select exists (
        select 1 from temp_work_items where parent_id = v_target_parent.id
      ) into v_is_direct;

      if not v_is_direct then
        if coalesce(v_target_parent.status, 'todo') <> 'todo' or coalesce(v_target_parent.progress, 0) <> 0 then
          raise exception 'INVALID_HIERARCHY: Induk target memiliki progres aktif; tidak dapat dijadikan kelompok';
        end if;
        if exists (
          select 1 from temp_work_dependencies
          where predecessor_id = v_target_parent.id or successor_id = v_target_parent.id
        ) then
          raise exception 'INVALID_HIERARCHY: Induk target memiliki dependensi langsung; tidak dapat dijadikan kelompok';
        end if;

        update temp_work_items
        set start_date = null, end_date = null, status = null, progress = null
        where id = v_target_parent.id;

        v_converted_summary_ids := v_converted_summary_ids || jsonb_build_array(v_target_parent.id::text);
      end if;
    end if;

    -- Record old parent
    v_curr_node := v_target_item.parent_id;

    -- Update parent
    update temp_work_items set parent_id = v_parent_id where id = v_item_id;

    -- If old parent now has no children and is a task, it becomes a leaf
    select * into v_temp_record from temp_work_items where id = v_curr_node;
    if found and v_temp_record.kind = 'task' then
      if not exists (select 1 from temp_work_items where parent_id = v_curr_node) then
        update temp_work_items
        set status = 'todo', progress = 0, start_date = null, end_date = null
        where id = v_curr_node;

        if exists (
          select 1 from temp_work_dependencies
          where predecessor_id = v_curr_node or successor_id = v_curr_node
        ) then
          raise exception 'DEPENDENCY_REQUIRES_SCHEDULE: Induk lama yang kehilangan semua sub-tugas memiliki dependensi tetapi tidak bertanggal';
        end if;
      end if;
    end if;

  elsif v_cmd_type = 'delete_item' then
    v_item_id := (p_command->>'item_id')::uuid;

    select * into v_target_item from temp_work_items where id = v_item_id;
    if not found then
      raise exception 'WORKSPACE_NOT_FOUND: Item kerja tidak ditemukan';
    end if;

    -- Find entire subtree
    with recursive subtree as (
      select id from temp_work_items where id = v_item_id
      union all
      select t.id from temp_work_items t join subtree s on t.parent_id = s.id
    )
    select jsonb_agg(id::text) into v_deleted_item_ids from subtree;

    -- Collect removed dependencies
    select coalesce(jsonb_agg(
      jsonb_build_object('predecessor_id', predecessor_id::text, 'successor_id', successor_id::text)
    ), '[]'::jsonb)
    into v_removed_dependencies
    from temp_work_dependencies
    where predecessor_id in (select (jsonb_array_elements_text(v_deleted_item_ids))::uuid)
       or successor_id in (select (jsonb_array_elements_text(v_deleted_item_ids))::uuid);

    -- Delete dependencies
    delete from temp_work_dependencies
    where predecessor_id in (select (jsonb_array_elements_text(v_deleted_item_ids))::uuid)
       or successor_id in (select (jsonb_array_elements_text(v_deleted_item_ids))::uuid);

    -- Record old parent
    v_curr_node := v_target_item.parent_id;

    -- Delete items
    delete from temp_work_items
    where id in (select (jsonb_array_elements_text(v_deleted_item_ids))::uuid);

    -- If old parent is a task and now has no children, it converts to leaf
    if v_curr_node is not null then
      select * into v_temp_record from temp_work_items where id = v_curr_node;
      if found and v_temp_record.kind = 'task' then
        if not exists (select 1 from temp_work_items where parent_id = v_curr_node) then
          update temp_work_items
          set status = 'todo', progress = 0, start_date = null, end_date = null
          where id = v_curr_node;

          if exists (
            select 1 from temp_work_dependencies
            where predecessor_id = v_curr_node or successor_id = v_curr_node
          ) then
            raise exception 'DEPENDENCY_REQUIRES_SCHEDULE: Induk yang kehilangan semua sub-tugas memiliki dependensi tetapi tidak bertanggal';
          end if;
        end if;
      end if;
    end if;

  elsif v_cmd_type = 'add_dependency' then
    v_pred_id := (p_command->>'predecessor_id')::uuid;
    v_succ_id := (p_command->>'successor_id')::uuid;

    if v_pred_id is null or v_succ_id is null or v_pred_id = v_succ_id then
      raise exception 'INVALID_HIERARCHY: Dependensi tidak valid (predecessor dan successor tidak boleh sama atau kosong)';
    end if;

    if not exists (select 1 from temp_work_items where id = v_pred_id) or
       not exists (select 1 from temp_work_items where id = v_succ_id) then
      raise exception 'WORKSPACE_NOT_FOUND: Endpoint dependensi tidak ditemukan dalam workspace ini';
    end if;

    -- Check ancestor/descendant relationship
    with recursive anc as (
      select parent_id from temp_work_items where id = v_succ_id
      union all
      select t.parent_id from temp_work_items t join anc a on t.id = a.parent_id
    )
    select exists (select 1 from anc where parent_id = v_pred_id) into v_is_direct;
    if v_is_direct then
      raise exception 'INVALID_HIERARCHY: Tidak dapat menghubungkan tugas dengan induk atau keturunannya';
    end if;

    with recursive anc2 as (
      select parent_id from temp_work_items where id = v_pred_id
      union all
      select t.parent_id from temp_work_items t join anc2 a on t.id = a.parent_id
    )
    select exists (select 1 from anc2 where parent_id = v_succ_id) into v_is_direct;
    if v_is_direct then
      raise exception 'INVALID_HIERARCHY: Tidak dapat menghubungkan tugas dengan induk atau keturunannya';
    end if;

    insert into temp_work_dependencies (workspace_id, predecessor_id, successor_id, created_at)
    values (p_workspace_id, v_pred_id, v_succ_id, now())
    on conflict do nothing;

  elsif v_cmd_type = 'remove_dependency' then
    v_pred_id := (p_command->>'predecessor_id')::uuid;
    v_succ_id := (p_command->>'successor_id')::uuid;

    delete from temp_work_dependencies
    where predecessor_id = v_pred_id and successor_id = v_succ_id;

    v_removed_dependencies := jsonb_build_array(
      jsonb_build_object('predecessor_id', v_pred_id::text, 'successor_id', v_succ_id::text)
    );

  else
    raise exception 'INVALID_HIERARCHY: Tipe perintah tidak dikenal: %', v_cmd_type;
  end if;

  -- New simulated items inherit the authorized create/parent path. Keep deleted
  -- visible IDs in the sets so deletion change lists remain safe and complete.
  insert into temp_visible_work_items
  select t.id from temp_work_items t
  where not exists (select 1 from public.work_items w where w.id = t.id)
  on conflict do nothing;
  insert into temp_affected_work_items
  select t.id from temp_work_items t
  where not exists (select 1 from public.work_items w where w.id = t.id)
  on conflict do nothing;

  -- -------------------------------------------------------------------------
  -- Dependency Expansion, Cycle Detection, and Topological Scheduling
  -- -------------------------------------------------------------------------

  -- Build map of descendant leaves for every item in temp_work_items
  drop table if exists temp_item_leaves;
  create temporary table temp_item_leaves (
    item_id uuid not null,
    leaf_id uuid not null,
    primary key (item_id, leaf_id)
  ) on commit drop;

  -- Leaf tasks (tasks with no children in temp_work_items)
  with recursive item_tree as (
    select id as item_id, id as child_id
    from temp_work_items
    union all
    select it.item_id, t.id as child_id
    from item_tree it
    join temp_work_items t on t.parent_id = it.child_id
  )
  insert into temp_item_leaves (item_id, leaf_id)
  select distinct it.item_id, it.child_id
  from item_tree it
  join temp_work_items l on l.id = it.child_id
  where l.kind = 'task'
    and not exists (select 1 from temp_work_items c where c.parent_id = l.id);

  -- Build expanded leaf-to-leaf edges
  drop table if exists temp_expanded_edges;
  create temporary table temp_expanded_edges (
    pred_leaf_id uuid not null,
    succ_leaf_id uuid not null,
    primary key (pred_leaf_id, succ_leaf_id)
  ) on commit drop;

  -- Check endpoints have leaves and all leaves have dates
  for v_temp_record in
    select d.predecessor_id, d.successor_id
    from temp_work_dependencies d
  loop
    if exists (select 1 from temp_affected_work_items where id = v_temp_record.predecessor_id or id = v_temp_record.successor_id) then
    -- Predecessor leaf set
    if not exists (select 1 from temp_item_leaves where item_id = v_temp_record.predecessor_id) then
      raise exception 'DEPENDENCY_REQUIRES_SCHEDULE: Predecessor dependensi belum memiliki tugas anak';
    end if;

    -- Successor leaf set
    if not exists (select 1 from temp_item_leaves where item_id = v_temp_record.successor_id) then
      raise exception 'DEPENDENCY_REQUIRES_SCHEDULE: Successor dependensi belum memiliki tugas anak';
    end if;

    -- Check unscheduled leaves in predecessor
    select title into v_succ_title
    from temp_work_items
    where id in (select leaf_id from temp_item_leaves where item_id = v_temp_record.predecessor_id)
      and (start_date is null or end_date is null)
    limit 1;
    if found then
      raise exception 'DEPENDENCY_REQUIRES_SCHEDULE: Tugas dalam dependensi ("%") belum memiliki tanggal', v_succ_title;
    end if;

    -- Check unscheduled leaves in successor
    select title into v_succ_title
    from temp_work_items
    where id in (select leaf_id from temp_item_leaves where item_id = v_temp_record.successor_id)
      and (start_date is null or end_date is null)
    limit 1;
    if found then
      raise exception 'DEPENDENCY_REQUIRES_SCHEDULE: Tugas dalam dependensi ("%") belum memiliki tanggal', v_succ_title;
    end if;

    end if;

    -- Insert expanded leaf-to-leaf edges
    insert into temp_expanded_edges (pred_leaf_id, succ_leaf_id)
    select distinct p.leaf_id, s.leaf_id
    from temp_item_leaves p
    cross join temp_item_leaves s
    where p.item_id = v_temp_record.predecessor_id
      and s.item_id = v_temp_record.successor_id
    on conflict do nothing;
  end loop;

  -- Reject self-link on leaf level
  if exists (select 1 from temp_expanded_edges where pred_leaf_id = succ_leaf_id) then
    raise exception 'DEPENDENCY_CYCLE: Dependensi menghasilkan siklus terhadap tugas yang sama';
  end if;

  -- -------------------------------------------------------------------------
  -- Cycle Detection & Kahn's Topological Order on Scheduled Leaves
  -- -------------------------------------------------------------------------

  drop table if exists temp_scheduled_leaves;
  create temporary table temp_scheduled_leaves (
    id uuid primary key,
    start_date date not null,
    end_date date not null,
    duration integer not null,
    status text not null,
    title text not null,
    is_direct_edit boolean not null,
    indegree integer not null default 0
  ) on commit drop;

  insert into temp_scheduled_leaves (id, start_date, end_date, duration, status, title, is_direct_edit, indegree)
  select
    id,
    start_date,
    end_date,
    (end_date - start_date + 1),
    coalesce(status, 'todo'),
    title,
    is_direct_edit,
    (select count(*) from temp_expanded_edges e where e.succ_leaf_id = temp_work_items.id)
  from temp_work_items
  where kind = 'task'
    and start_date is not null
    and end_date is not null
    and not exists (select 1 from temp_work_items c where c.parent_id = temp_work_items.id);

  -- Count total participating nodes in expanded dependencies
  drop table if exists temp_graph_nodes;
  create temporary table temp_graph_nodes (
    id uuid primary key,
    indegree integer not null
  ) on commit drop;

  insert into temp_graph_nodes (id, indegree)
  select distinct id, indegree
  from temp_scheduled_leaves
  where id in (select pred_leaf_id from temp_expanded_edges union select succ_leaf_id from temp_expanded_edges);

  select count(*) into v_nodes_count from temp_graph_nodes;
  v_processed_count := 0;

  drop table if exists temp_topo_queue;
  create temporary table temp_topo_queue (
    seq serial primary key,
    node_id uuid not null
  ) on commit drop;

  insert into temp_topo_queue (node_id)
  select id from temp_graph_nodes where indegree = 0;

  while exists (select 1 from temp_topo_queue where seq > v_processed_count) loop
    v_processed_count := v_processed_count + 1;
    select node_id into v_curr_node from temp_topo_queue where seq = v_processed_count;

    -- Process successors of v_curr_node
    for v_succ_node in
      select succ_leaf_id from temp_expanded_edges where pred_leaf_id = v_curr_node
    loop
      -- Decrease indegree
      update temp_graph_nodes set indegree = indegree - 1 where id = v_succ_node;
      if (select indegree from temp_graph_nodes where id = v_succ_node) = 0 then
        insert into temp_topo_queue (node_id) values (v_succ_node);
      end if;
    end loop;
  end loop;

  if v_nodes_count > 0 and v_processed_count < v_nodes_count then
    raise exception 'DEPENDENCY_CYCLE: Terdeteksi siklus dependensi pada jadwal kerja';
  end if;

  -- -------------------------------------------------------------------------
  -- Topological Date Push Simulation (Calendar Days)
  -- -------------------------------------------------------------------------

  -- Re-traverse in topo order to push dates
  for v_temp_record in
    select q.node_id from temp_topo_queue q
    join temp_affected_work_items a on a.id = q.node_id
    order by q.seq asc
  loop
    v_curr_node := v_temp_record.node_id;

    -- For each successor of v_curr_node
    for v_succ_node in
      select succ_leaf_id from temp_expanded_edges where pred_leaf_id = v_curr_node
    loop
      -- Required start is predecessor end_date + 1 calendar day
      select (end_date + 1) into v_req_start
      from temp_scheduled_leaves
      where id = v_curr_node;

      select start_date, end_date, status, title, is_direct_edit
      into v_succ_old_start, v_succ_old_end, v_succ_status, v_succ_title, v_is_direct
      from temp_scheduled_leaves
      where id = v_succ_node;

      if v_req_start > v_succ_old_start then
        v_shift_delta := v_req_start - v_succ_old_start;

        -- Check lock conflict: only 'todo' leaves can be shifted automatically
        if not v_is_direct and v_succ_status in ('in_progress', 'done') then
          raise exception 'LOCKED_TASK_CONFLICT: Tugas "%" sudah berstatus % dan tidak dapat digeser otomatis',
            v_succ_title, v_succ_status;
        end if;

        -- Apply shift preserving duration
        update temp_scheduled_leaves
        set start_date = start_date + v_shift_delta,
            end_date = end_date + v_shift_delta
        where id = v_succ_node;

        update temp_work_items
        set start_date = start_date + v_shift_delta,
            end_date = end_date + v_shift_delta
        where id = v_succ_node;

        -- Record shift change
        v_shifted := v_shifted || jsonb_build_array(
          jsonb_build_object(
            'item_id', v_succ_node::text,
            'old_start', to_char(v_succ_old_start, 'YYYY-MM-DD'),
            'old_end', to_char(v_succ_old_end, 'YYYY-MM-DD'),
            'new_start', to_char(v_succ_old_start + v_shift_delta, 'YYYY-MM-DD'),
            'new_end', to_char(v_succ_old_end + v_shift_delta, 'YYYY-MM-DD')
          )
        );
      end if;
    end loop;
  end loop;

  -- -------------------------------------------------------------------------
  -- Direct Edit predecessor constraint verification
  -- -------------------------------------------------------------------------
  -- If a task was directly edited, verify that it does not start before any predecessor finish
  for v_temp_record in
    select id, start_date, title
    from temp_scheduled_leaves
    where is_direct_edit = true
  loop
    for v_curr_node in
      select pred_leaf_id from temp_expanded_edges where succ_leaf_id = v_temp_record.id
    loop
      select end_date into v_succ_old_end from temp_scheduled_leaves where id = v_curr_node;
      if v_temp_record.start_date <= v_succ_old_end then
        raise exception 'DEPENDENCY_CYCLE: Tanggal tugas "%" mendahului selesainya pendahulu (%)',
          v_temp_record.title, to_char(v_succ_old_end, 'YYYY-MM-DD');
      end if;
    end loop;
  end loop;

  -- -------------------------------------------------------------------------
  -- Rollups and Projected Items
  -- -------------------------------------------------------------------------

  -- Refresh temp_item_leaves after any deletions/mutations
  delete from temp_item_leaves where true;
  with recursive item_tree2 as (
    select id as item_id, id as child_id
    from temp_work_items
    union all
    select it.item_id, t.id as child_id
    from item_tree2 it
    join temp_work_items t on t.parent_id = it.child_id
  )
  insert into temp_item_leaves (item_id, leaf_id)
  select distinct it.item_id, it.child_id
  from item_tree2 it
  join temp_work_items l on l.id = it.child_id
  where l.kind = 'task'
    and not exists (select 1 from temp_work_items c where c.parent_id = l.id);

  -- Compute deadline warnings & rollups
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', i.id,
      'workspace_id', i.workspace_id,
      'kind', i.kind,
      'project_id', i.project_id,
      'parent_id', i.parent_id,
      'competition_id', i.competition_id,
      'title', i.title,
      'description', i.description,
      'assignee_id', i.assignee_id,
      'target_deadline', to_char(i.target_deadline, 'YYYY-MM-DD'),
      'created_at', i.created_at,
      'updated_at', i.updated_at,
      -- Derived or stored dates/status/progress
      'start_date', to_char(calc.start_date, 'YYYY-MM-DD'),
      'end_date', to_char(calc.end_date, 'YYYY-MM-DD'),
      'status', calc.status,
      'progress', calc.progress,
      'leaf_count', calc.leaf_count,
      'unscheduled_leaf_count', calc.unscheduled_leaf_count,
      'deadline_exceeded', (i.target_deadline is not null and calc.end_date is not null and calc.end_date > i.target_deadline),
      'waiting_on_predecessor', calc.waiting_on_predecessor
    )
    order by i.created_at, i.id
  ), '[]'::jsonb)
  into v_result_items
  from temp_work_items i
  cross join lateral (
    select
      case
        when i.kind = 'task' and not exists (select 1 from temp_work_items c where c.parent_id = i.id)
        then i.start_date
        else (select min(l.start_date) from temp_item_leaves til join temp_work_items l on l.id = til.leaf_id where til.item_id = i.id and l.start_date is not null)
      end as start_date,

      case
        when i.kind = 'task' and not exists (select 1 from temp_work_items c where c.parent_id = i.id)
        then i.end_date
        else (select max(l.end_date) from temp_item_leaves til join temp_work_items l on l.id = til.leaf_id where til.item_id = i.id and l.end_date is not null)
      end as end_date,

      case
        when i.kind = 'task' and not exists (select 1 from temp_work_items c where c.parent_id = i.id)
        then coalesce(i.status, 'todo')
        else (
          select
            case
              when count(l) = 0 then 'todo'
              when count(l) = count(l) filter (where l.status = 'done') then 'done'
              when count(l) = count(l) filter (where l.status = 'todo' and coalesce(l.progress, 0) = 0) then 'todo'
              else 'in_progress'
            end
          from temp_item_leaves til
          join temp_work_items l on l.id = til.leaf_id
          where til.item_id = i.id
        )
      end as status,

      case
        when i.kind = 'task' and not exists (select 1 from temp_work_items c where c.parent_id = i.id)
        then coalesce(i.progress, 0)
        else (
          select
            case
              when count(l) = 0 then 0
              else floor(sum(coalesce(l.progress, 0))::numeric / count(l))::integer
            end
          from temp_item_leaves til
          join temp_work_items l on l.id = til.leaf_id
          where til.item_id = i.id
        )
      end as progress,

      case
        when i.kind = 'task' and not exists (select 1 from temp_work_items c where c.parent_id = i.id)
        then 1
        else (select count(distinct leaf_id) from temp_item_leaves where item_id = i.id)
      end as leaf_count,

      case
        when i.kind = 'task' and not exists (select 1 from temp_work_items c where c.parent_id = i.id)
        then case when i.start_date is null then 1 else 0 end
        else (
          select count(distinct l.id)
          from temp_item_leaves til
          join temp_work_items l on l.id = til.leaf_id
          where til.item_id = i.id and l.start_date is null
        )
      end as unscheduled_leaf_count,

      case
        when i.kind = 'task' and not exists (select 1 from temp_work_items c where c.parent_id = i.id)
        then exists (
          select 1 from temp_expanded_edges e
          join temp_work_items p on p.id = e.pred_leaf_id
          where e.succ_leaf_id = i.id and coalesce(p.status, 'todo') <> 'done'
            and exists (select 1 from temp_visible_work_items v where v.id = p.id)
        )
        else false
      end as waiting_on_predecessor
  ) calc
  where exists (select 1 from temp_visible_work_items v where v.id = i.id);

  -- Deadline warnings collection
  select coalesce(jsonb_agg(
    jsonb_build_object('code', 'DEADLINE_EXCEEDED', 'item_id', elem->>'id')
  ), '[]'::jsonb)
  into v_warnings
  from jsonb_array_elements(v_result_items) elem
  where (elem->>'deadline_exceeded')::boolean = true;

  -- Result dependencies
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'predecessor_id', predecessor_id,
      'successor_id', successor_id,
      'workspace_id', workspace_id,
      'created_at', created_at
    )
    order by created_at, predecessor_id, successor_id
  ), '[]'::jsonb)
  into v_result_deps
  from temp_work_dependencies d
  where exists (select 1 from temp_visible_work_items v where v.id = d.predecessor_id)
    and exists (select 1 from temp_visible_work_items v where v.id = d.successor_id);

  -- Filter all change arrays explicitly; deleted IDs use the pre-mutation set.
  select coalesce(jsonb_agg(e), '[]'::jsonb) into v_shifted
  from jsonb_array_elements(v_shifted) e
  where exists (select 1 from temp_visible_work_items v where v.id = (e->>'item_id')::uuid);
  select coalesce(jsonb_agg(e), '[]'::jsonb) into v_deleted_item_ids
  from jsonb_array_elements(v_deleted_item_ids) e
  where exists (select 1 from temp_visible_work_items v where v.id = (e #>> '{}')::uuid);
  select coalesce(jsonb_agg(e), '[]'::jsonb) into v_removed_dependencies
  from jsonb_array_elements(v_removed_dependencies) e
  where exists (select 1 from temp_visible_work_items v where v.id = (e->>'predecessor_id')::uuid)
    and exists (select 1 from temp_visible_work_items v where v.id = (e->>'successor_id')::uuid);
  select coalesce(jsonb_agg(e), '[]'::jsonb) into v_converted_summary_ids
  from jsonb_array_elements(v_converted_summary_ids) e
  where exists (select 1 from temp_visible_work_items v where v.id = (e #>> '{}')::uuid);

  return jsonb_build_object(
    'items', v_result_items,
    'dependencies', v_result_deps,
    'changes', jsonb_build_object(
      'shifted', v_shifted,
      'deleted_item_ids', v_deleted_item_ids,
      'removed_dependencies', v_removed_dependencies,
      'converted_summary_ids', v_converted_summary_ids
    ),
    'warnings', v_warnings
  );
end;
$$;

revoke all on function public.compute_workspace_plan(uuid, jsonb) from public, anon, authenticated;


-- Transaction boundary and revision semantics remain unchanged.
create or replace function public.plan_workspace_change(
  p_workspace_id uuid,
  p_expected_revision bigint,
  p_command jsonb,
  p_apply boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid;
  v_role text;
  v_ws record;
  v_plan jsonb;
  v_new_revision bigint;
  v_item record;
  v_dep record;
  v_has_mutations boolean := false;
  v_cmd_type text;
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

  -- Verify caller role
  select public.workspace_role(p_workspace_id) into v_role;
  if v_role is null or v_role not in ('owner', 'editor') then
    raise exception 'FORBIDDEN: Tidak memiliki hak akses untuk mengubah workspace ini';
  end if;

  -- Check revision
  if p_expected_revision <> v_ws.revision then
    raise exception 'STALE_REVISION: Revisi workspace sudah berubah; silakan muat ulang';
  end if;

  -- Compute plan
  v_plan := public.compute_workspace_plan(p_workspace_id, p_command);

  v_cmd_type := p_command->>'type';

  -- If apply requested, commit changes to database
  if p_apply = true then
    -- Check if command produced actual changes
    if v_cmd_type = 'create_project' then
      -- Idempotent if project already existed
      if not exists (select 1 from public.work_items where id = (p_command->>'item_id')::uuid) then
        v_has_mutations := true;
      end if;
    elsif v_cmd_type in ('create_task', 'update_item', 'wrap_task', 'reparent_task', 'delete_item') then
      v_has_mutations := true;
    elsif v_cmd_type = 'add_dependency' then
      if not exists (
        select 1 from public.work_dependencies
        where predecessor_id = (p_command->>'predecessor_id')::uuid
          and successor_id = (p_command->>'successor_id')::uuid
      ) then
        v_has_mutations := true;
      end if;
    elsif v_cmd_type = 'remove_dependency' then
      if exists (
        select 1 from public.work_dependencies
        where predecessor_id = (p_command->>'predecessor_id')::uuid
          and successor_id = (p_command->>'successor_id')::uuid
      ) then
        v_has_mutations := true;
      end if;
    end if;

    -- Apply temp_work_items and temp_work_dependencies state into real tables
    if v_has_mutations then
      -- 1. Apply deletions based on command
      if v_cmd_type = 'delete_item' then
        delete from public.work_dependencies
        where workspace_id = p_workspace_id
          and (
            predecessor_id in (select (jsonb_array_elements_text(v_plan->'changes'->'deleted_item_ids'))::uuid) or
            successor_id in (select (jsonb_array_elements_text(v_plan->'changes'->'deleted_item_ids'))::uuid)
          );

        delete from public.work_items
        where workspace_id = p_workspace_id
          and id in (select (jsonb_array_elements_text(v_plan->'changes'->'deleted_item_ids'))::uuid);
      elsif v_cmd_type = 'remove_dependency' then
        delete from public.work_dependencies
        where workspace_id = p_workspace_id
          and predecessor_id = (p_command->>'predecessor_id')::uuid
          and successor_id = (p_command->>'successor_id')::uuid;
      end if;
      -- 2. Apply inserts / updates for work_items
      -- Insert new items (parents first, then children)
      insert into public.work_items (
        id, workspace_id, kind, project_id, parent_id, competition_id,
        title, description, assignee_id, start_date, end_date, target_deadline,
        status, progress, created_at, updated_at
      )
      select
        t.id, t.workspace_id, t.kind, t.project_id, t.parent_id, t.competition_id,
        t.title, t.description, t.assignee_id, t.start_date, t.end_date, t.target_deadline,
        t.status, t.progress, t.created_at, now()
      from temp_work_items t
      where not exists (select 1 from public.work_items w where w.id = t.id);

      -- Update existing items
      update public.work_items w
      set
        parent_id = t.parent_id,
        project_id = t.project_id,
        title = t.title,
        description = t.description,
        assignee_id = t.assignee_id,
        start_date = t.start_date,
        end_date = t.end_date,
        target_deadline = t.target_deadline,
        status = t.status,
        progress = t.progress,
        updated_at = now()
      from temp_work_items t
      where w.id = t.id and w.workspace_id = p_workspace_id
        and exists (select 1 from temp_affected_work_items a where a.id = w.id)
        and (
          w.parent_id is distinct from t.parent_id or
          w.project_id is distinct from t.project_id or
          w.title is distinct from t.title or
          w.description is distinct from t.description or
          w.assignee_id is distinct from t.assignee_id or
          w.start_date is distinct from t.start_date or
          w.end_date is distinct from t.end_date or
          w.target_deadline is distinct from t.target_deadline or
          w.status is distinct from t.status or
          w.progress is distinct from t.progress
        );

      -- 3. Apply dependency additions
      if v_cmd_type = 'add_dependency' then
        insert into public.work_dependencies (workspace_id, predecessor_id, successor_id, created_at)
        values (
          p_workspace_id,
          (p_command->>'predecessor_id')::uuid,
          (p_command->>'successor_id')::uuid,
          now()
        )
        on conflict do nothing;
      end if;
      -- Bump revision
      update public.workspaces
      set revision = revision + 1
      where id = p_workspace_id
      returning revision into v_new_revision;
    else
      v_new_revision := v_ws.revision;
    end if;

    return jsonb_build_object(
      'revision', v_new_revision,
      'items', v_plan->'items',
      'dependencies', v_plan->'dependencies',
      'changes', v_plan->'changes',
      'warnings', v_plan->'warnings'
    );
  else
    -- Preview mode: return computed plan with current workspace revision
    return jsonb_build_object(
      'revision', v_ws.revision,
      'items', v_plan->'items',
      'dependencies', v_plan->'dependencies',
      'changes', v_plan->'changes',
      'warnings', v_plan->'warnings'
    );
  end if;
end;
$$;

revoke all on function public.plan_workspace_change(uuid, bigint, jsonb, boolean) from public;
grant execute on function public.plan_workspace_change(uuid, bigint, jsonb, boolean) to authenticated;


-- Every overview rollup is derived exclusively from readable items.
create or replace function public.get_project_overview(
  p_workspace_id uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid;
  v_workspaces jsonb;
  v_items jsonb;
  v_dependencies jsonb;
  v_members jsonb;
  v_official_stages jsonb;
begin
  v_caller_id := (select auth.uid());
  if v_caller_id is null then
    raise exception 'Not authenticated';
  end if;

  -- If explicit workspace provided, verify access
  if p_workspace_id is not null then
    if not exists (
      select 1 from public.workspaces w
      where w.id = p_workspace_id
        and (
          w.owner_id = v_caller_id or
          exists (
            select 1 from public.workspace_members m
            where m.workspace_id = w.id and m.user_id = v_caller_id
          )
        )
    ) then
      raise exception 'WORKSPACE_NOT_FOUND: Workspace tidak ditemukan';
    end if;
  end if;

  -- 1. Authorized workspaces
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

  -- 2. Members across authorized workspaces (safe profiles: no email)
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'workspace_id', m.workspace_id,
      'user_id', u.id,
      'full_name', u.full_name,
      'avatar_url', u.avatar_url,
      'role', case when w.owner_id = u.id then 'owner' else m.role end
    )
    order by u.full_name
  ), '[]'::jsonb)
  into v_members
  from public.workspace_members m
  join public.workspaces w on w.id = m.workspace_id
  join public.users u on u.id = m.user_id
  where (
    w.owner_id = v_caller_id or
    exists (select 1 from public.workspace_members m2 where m2.workspace_id = w.id and m2.user_id = v_caller_id)
  ) and (p_workspace_id is null or w.id = p_workspace_id);

  -- 3. Work items with derived rollups
  with recursive visible_items as materialized (
    select i.* from public.work_items i
    where public.can_view_work_item(i.id)
      and (p_workspace_id is null or i.workspace_id = p_workspace_id)
  ), item_tree as (
    select id as item_id, id as child_id
    from visible_items
    union all
    select it.item_id, t.id as child_id
    from item_tree it
    join visible_items t on t.parent_id = it.child_id
  ),
  item_leaves as (
    select distinct it.item_id, it.child_id as leaf_id
    from item_tree it
    join visible_items l on l.id = it.child_id
    where l.kind = 'task'
      and not exists (select 1 from visible_items c where c.parent_id = l.id)
  ),
  expanded_edges as (
    select distinct p.leaf_id as pred_leaf_id, s.leaf_id as succ_leaf_id
    from public.work_dependencies d
    join item_leaves p on p.item_id = d.predecessor_id
    join item_leaves s on s.item_id = d.successor_id
    where public.can_view_work_item(d.predecessor_id)
      and public.can_view_work_item(d.successor_id)
  )
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', i.id,
      'workspace_id', i.workspace_id,
      'kind', i.kind,
      'project_id', i.project_id,
      'parent_id', i.parent_id,
      'competition_id', i.competition_id,
      'title', i.title,
      'description', i.description,
      'assignee_id', i.assignee_id,
      'target_deadline', to_char(i.target_deadline, 'YYYY-MM-DD'),
      'created_at', i.created_at,
      'updated_at', i.updated_at,
      'start_date', to_char(calc.start_date, 'YYYY-MM-DD'),
      'end_date', to_char(calc.end_date, 'YYYY-MM-DD'),
      'status', calc.status,
      'progress', calc.progress,
      'leaf_count', calc.leaf_count,
      'unscheduled_leaf_count', calc.unscheduled_leaf_count,
      'deadline_exceeded', (i.target_deadline is not null and calc.end_date is not null and calc.end_date > i.target_deadline),
      'waiting_on_predecessor', calc.waiting_on_predecessor
    )
    order by i.created_at, i.id
  ), '[]'::jsonb)
  into v_items
  from visible_items i
  join public.workspaces w on w.id = i.workspace_id
  cross join lateral (
    select
      case
        when i.kind = 'task' and not exists (select 1 from visible_items c where c.parent_id = i.id)
        then i.start_date
        else (select min(l.start_date) from item_leaves il join visible_items l on l.id = il.leaf_id where il.item_id = i.id and l.start_date is not null)
      end as start_date,

      case
        when i.kind = 'task' and not exists (select 1 from visible_items c where c.parent_id = i.id)
        then i.end_date
        else (select max(l.end_date) from item_leaves il join visible_items l on l.id = il.leaf_id where il.item_id = i.id and l.end_date is not null)
      end as end_date,

      case
        when i.kind = 'task' and not exists (select 1 from visible_items c where c.parent_id = i.id)
        then coalesce(i.status, 'todo')
        else (
          select
            case
              when count(l) = 0 then 'todo'
              when count(l) = count(l) filter (where l.status = 'done') then 'done'
              when count(l) = count(l) filter (where l.status = 'todo' and coalesce(l.progress, 0) = 0) then 'todo'
              else 'in_progress'
            end
          from item_leaves il
          join visible_items l on l.id = il.leaf_id
          where il.item_id = i.id
        )
      end as status,

      case
        when i.kind = 'task' and not exists (select 1 from visible_items c where c.parent_id = i.id)
        then coalesce(i.progress, 0)
        else (
          select
            case
              when count(l) = 0 then 0
              else floor(sum(coalesce(l.progress, 0))::numeric / count(l))::integer
            end
          from item_leaves il
          join visible_items l on l.id = il.leaf_id
          where il.item_id = i.id
        )
      end as progress,

      case
        when i.kind = 'task' and not exists (select 1 from visible_items c where c.parent_id = i.id)
        then 1
        else (select count(distinct leaf_id) from item_leaves where item_id = i.id)
      end as leaf_count,

      case
        when i.kind = 'task' and not exists (select 1 from visible_items c where c.parent_id = i.id)
        then case when i.start_date is null then 1 else 0 end
        else (
          select count(distinct l.id)
          from item_leaves il
          join visible_items l on l.id = il.leaf_id
          where il.item_id = i.id and l.start_date is null
        )
      end as unscheduled_leaf_count,

      case
        when i.kind = 'task' and not exists (select 1 from visible_items c where c.parent_id = i.id)
        then exists (
          select 1 from expanded_edges e
          join visible_items p on p.id = e.pred_leaf_id
          where e.succ_leaf_id = i.id and coalesce(p.status, 'todo') <> 'done'
        )
        else false
      end as waiting_on_predecessor
  ) calc
  where (
    w.owner_id = v_caller_id or
    exists (select 1 from public.workspace_members m where m.workspace_id = w.id and m.user_id = v_caller_id)
  ) and (p_workspace_id is null or w.id = p_workspace_id);

  -- 4. Dependencies
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'workspace_id', d.workspace_id,
      'predecessor_id', d.predecessor_id,
      'successor_id', d.successor_id,
      'created_at', d.created_at
    )
    order by d.created_at, d.predecessor_id, d.successor_id
  ), '[]'::jsonb)
  into v_dependencies
  from public.work_dependencies d
  join public.workspaces w on w.id = d.workspace_id
  where public.can_view_work_item(d.predecessor_id)
    and public.can_view_work_item(d.successor_id)
    and (
    w.owner_id = v_caller_id or
    exists (select 1 from public.workspace_members m where m.workspace_id = w.id and m.user_id = v_caller_id)
  ) and (p_workspace_id is null or w.id = p_workspace_id);

  -- 5. Official stages for accessible project roots
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', s.id,
      'competition_id', s.competition_id,
      'name', s.name,
      'type', s.type,
      'is_attendance_required', s.is_attendance_required,
      'start_date', s.start_date,
      'end_date', s.end_date,
      'is_free', s.is_free,
      'price_idr', s.price_idr,
      'price_note', s.price_note,
      'sort_order', s.sort_order
    )
    order by s.sort_order, s.start_date
  ), '[]'::jsonb)
  into v_official_stages
  from public.stages s
  where s.competition_id in (
    select distinct i.competition_id
    from public.work_items i
    join public.workspaces w on w.id = i.workspace_id
    where i.kind = 'project'
      and public.can_view_work_item(i.id)
      and public.can_view_competition(i.competition_id)
      and i.competition_id is not null
      and (
        w.owner_id = v_caller_id or
        exists (select 1 from public.workspace_members m where m.workspace_id = w.id and m.user_id = v_caller_id)
      )
      and (p_workspace_id is null or w.id = p_workspace_id)
  );

  return jsonb_build_object(
    'workspaces', v_workspaces,
    'members', v_members,
    'items', v_items,
    'dependencies', v_dependencies,
    'official_stages', v_official_stages
  );
end;
$$;

revoke all on function public.get_project_overview(uuid) from public;
grant execute on function public.get_project_overview(uuid) to authenticated;

-- Moving snapshots requires source readability and a selected team destination.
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

  if not public.can_view_work_item(p_project_id) then
    raise exception 'FORBIDDEN: Proyek tidak dapat diakses';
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

  -- Re-read after the ordered workspace locks: a concurrent move may have
  -- changed the root while we were acquiring them.
  select * into v_project from public.work_items
  where id = p_project_id and kind = 'project' and workspace_id = v_source_id;
  if not found or not public.can_view_work_item(p_project_id) then
    raise exception 'FORBIDDEN: Proyek tidak dapat diakses';
  end if;

  -- Authorize the whole subtree before counts, diagnostics, or mutations.
  if exists (
    with recursive subtree as (
      select id from public.work_items where id = p_project_id
      union
      select t.id from public.work_items t join subtree s on t.parent_id = s.id
    )
    select 1 from subtree where not public.can_view_work_item(id)
  ) then
    raise exception 'FORBIDDEN: Perubahan melibatkan proyek yang tidak dapat diakses';
  end if;

  if exists (
    select 1 from public.competitions c
    where c.id = v_project.competition_id and c.visibility = 'teams'
  ) and not exists (
    select 1 from public.competition_audiences
    where competition_id = v_project.competition_id and workspace_id = v_target_id
  ) then
    raise exception 'FORBIDDEN: Workspace tujuan bukan audiens kompetisi';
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
