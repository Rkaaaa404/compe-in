-- =============================================================================
-- Compe-In — Forward Migration 003: Competition Transactions & Preserved Joins
-- Atomic RPCs, composite stage foreign key, and join consistency triggers
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Constraints on stages & user_competitions
-- ---------------------------------------------------------------------------

-- Stages constraints: nonnegative sort/price and paid/free consistency
alter table public.stages
  add constraint stages_sort_order_nonnegative check (sort_order >= 0),
  add constraint stages_price_nonnegative check (price_idr is null or price_idr >= 0),
  add constraint stages_paid_free_consistent check (
    (is_free = true and (price_idr is null or price_idr = 0)) or
    (is_free = false and price_idr > 0)
  );

-- User competitions constraints: fee bounds and notes length
alter table public.user_competitions
  add constraint user_competitions_fee_nonnegative check (
    fee_paid_idr is null or (fee_paid_idr >= 0 and fee_paid_idr <= 2147483647)
  ),
  add constraint user_competitions_notes_length check (
    notes is null or length(notes) <= 5000
  );

-- ---------------------------------------------------------------------------
-- 2. Composite Foreign Key for registered stage
-- (registered_stage_id, competition_id) -> stages(id, competition_id)
-- ---------------------------------------------------------------------------

alter table public.stages
  add constraint uq_stages_id_competition unique (id, competition_id);

alter table public.user_competitions
  drop constraint if exists user_competitions_registered_stage_id_fkey;

alter table public.user_competitions
  add constraint fk_user_competitions_stage
  foreign key (registered_stage_id, competition_id)
  references public.stages(id, competition_id)
  on delete set null (registered_stage_id);

-- ---------------------------------------------------------------------------
-- 3. Join row trigger: verify stage belongs to competition and is registration
-- Uses FOR SHARE lock to prevent concurrent type changes
-- ---------------------------------------------------------------------------

create or replace function public.check_user_competition_stage()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_stage_type text;
begin
  if new.registered_stage_id is not null then
    select type into v_stage_type
    from public.stages
    where id = new.registered_stage_id
      and competition_id = new.competition_id
    for share;

    if not found then
      raise exception 'Tahap registrasi tidak valid untuk kompetisi ini';
    end if;

    if v_stage_type <> 'registration' then
      raise exception 'Tahap yang dipilih harus bertipe registrasi';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.check_user_competition_stage() from public;

drop trigger if exists trg_user_competitions_check_stage on public.user_competitions;
create trigger trg_user_competitions_check_stage
  before insert or update on public.user_competitions
  for each row execute function public.check_user_competition_stage();

-- ---------------------------------------------------------------------------
-- 4. Stage type change trigger: clear registrations if type changes away from registration
-- Runs SECURITY DEFINER with fixed search_path to clear other users' joins despite RLS
-- ---------------------------------------------------------------------------

create or replace function public.handle_stage_type_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.type = 'registration' and new.type <> 'registration' then
    update public.user_competitions
    set registered_stage_id = null
    where registered_stage_id = old.id;
  end if;
  return new;
end;
$$;

revoke all on function public.handle_stage_type_change() from public;

drop trigger if exists trg_stages_type_change on public.stages;
create trigger trg_stages_type_change
  after update on public.stages
  for each row execute function public.handle_stage_type_change();

-- ---------------------------------------------------------------------------
-- 5. RPC: create_competition_with_stages
-- Atomic creation, owner derived from auth.uid(), slug retry on 23505
-- ---------------------------------------------------------------------------

create or replace function public.create_competition_with_stages(
  p_competition jsonb,
  p_stages jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_slug text;
  v_comp public.competitions%rowtype;
  v_stage jsonb;
  v_is_free boolean;
  v_price integer;
  v_start timestamptz;
  v_end timestamptz;
  v_sort integer;
  v_idx integer := 0;
begin
  v_user_id := (select auth.uid());
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  if p_stages is null or jsonb_typeof(p_stages) <> 'array' or jsonb_array_length(p_stages) = 0 then
    raise exception 'Minimal satu tahap harus ditambahkan';
  end if;

  v_slug := nullif(trim(p_competition->>'slug'), '');
  if v_slug is null then
    v_slug := 'kompetisi';
  end if;

  -- Create rejects supplied persisted stage IDs
  for v_stage in select * from jsonb_array_elements(p_stages) loop
    if v_stage ? 'id' and nullif(trim(v_stage->>'id'), '') is not null then
      raise exception 'Tahap baru tidak boleh menyertakan ID yang sudah ada';
    end if;
  end loop;

  begin
    insert into public.competitions (
      created_by,
      name,
      slug,
      description,
      category,
      level,
      organizer,
      website_url,
      guidebook_url,
      source_url,
      instagram_url,
      linkedin_url,
      contact_url,
      image_path
    )
    values (
      v_user_id,
      p_competition->>'name',
      v_slug,
      p_competition->>'description',
      p_competition->>'category',
      nullif(p_competition->>'level', ''),
      p_competition->>'organizer',
      p_competition->>'website_url',
      p_competition->>'guidebook_url',
      p_competition->>'source_url',
      p_competition->>'instagram_url',
      p_competition->>'linkedin_url',
      p_competition->>'contact_url',
      p_competition->>'image_path'
    )
    returning * into v_comp;
  exception
    when unique_violation then
      -- Retry once with base slug plus a generated suffix on slug conflict
      v_slug := substring(v_slug from 1 for 40) || '-' || substr(gen_random_uuid()::text, 1, 8);
      insert into public.competitions (
        created_by,
        name,
        slug,
        description,
        category,
        level,
        organizer,
        website_url,
        guidebook_url,
        source_url,
        instagram_url,
        linkedin_url,
        contact_url,
        image_path
      )
      values (
        v_user_id,
        p_competition->>'name',
        v_slug,
        p_competition->>'description',
        p_competition->>'category',
        nullif(p_competition->>'level', ''),
        p_competition->>'organizer',
        p_competition->>'website_url',
        p_competition->>'guidebook_url',
        p_competition->>'source_url',
        p_competition->>'instagram_url',
        p_competition->>'linkedin_url',
        p_competition->>'contact_url',
        p_competition->>'image_path'
      )
      returning * into v_comp;
  end;

  for v_stage in select * from jsonb_array_elements(p_stages) loop
    v_is_free := coalesce((v_stage->>'is_free')::boolean, true);
    if v_is_free then
      v_price := 0;
    else
      v_price := (v_stage->>'price_idr')::integer;
      if v_price is null or v_price <= 0 then
        raise exception 'Tahap berbayar harus memiliki harga lebih dari 0';
      end if;
    end if;

    v_start := (v_stage->>'start_date')::timestamptz;
    v_end := (v_stage->>'end_date')::timestamptz;
    if v_end < v_start then
      raise exception 'Tanggal selesai harus setelah tanggal mulai';
    end if;

    v_sort := coalesce((v_stage->>'sort_order')::integer, v_idx);
    v_idx := v_idx + 1;

    insert into public.stages (
      competition_id,
      name,
      type,
      is_attendance_required,
      start_date,
      end_date,
      is_free,
      price_idr,
      price_note,
      sort_order
    )
    values (
      v_comp.id,
      v_stage->>'name',
      v_stage->>'type',
      coalesce((v_stage->>'is_attendance_required')::boolean, false),
      v_start,
      v_end,
      v_is_free,
      v_price,
      v_stage->>'price_note',
      v_sort
    );
  end loop;

  return jsonb_build_object(
    'competition', row_to_json(v_comp),
    'stages', (
      select coalesce(jsonb_agg(row_to_json(s) order by s.sort_order, s.created_at), '[]'::jsonb)
      from public.stages s
      where s.competition_id = v_comp.id
    )
  );
end;
$$;

revoke all on function public.create_competition_with_stages(jsonb, jsonb) from public;
grant execute on function public.create_competition_with_stages(jsonb, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. RPC: update_competition_with_stages
-- Locks parent and stages, updates in-place, deletes only omitted stages, keeps original slug
-- ---------------------------------------------------------------------------

create or replace function public.update_competition_with_stages(
  p_competition_id uuid,
  p_competition jsonb,
  p_stages jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_comp public.competitions%rowtype;
  v_stage jsonb;
  v_stage_id uuid;
  v_retained_ids uuid[] := array[]::uuid[];
  v_is_free boolean;
  v_price integer;
  v_start timestamptz;
  v_end timestamptz;
  v_sort integer;
  v_idx integer := 0;
  v_new_stage_id uuid;
begin
  v_user_id := (select auth.uid());
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  if p_stages is null or jsonb_typeof(p_stages) <> 'array' or jsonb_array_length(p_stages) = 0 then
    raise exception 'Minimal satu tahap harus ditambahkan';
  end if;

  -- Lock and authorize parent competition
  select * into v_comp
  from public.competitions
  where id = p_competition_id
  for update;

  if not found then
    raise exception 'Kompetisi tidak ditemukan';
  end if;

  if v_comp.created_by <> v_user_id and not public.is_admin() then
    raise exception 'Anda tidak memiliki izin untuk mengubah kompetisi ini';
  end if;

  -- Lock existing stage rows while editing
  perform id
  from public.stages
  where competition_id = p_competition_id
  for update;

  -- Update parent row keeping original slug
  update public.competitions
  set name = p_competition->>'name',
      description = p_competition->>'description',
      category = p_competition->>'category',
      level = nullif(p_competition->>'level', ''),
      organizer = p_competition->>'organizer',
      website_url = p_competition->>'website_url',
      guidebook_url = p_competition->>'guidebook_url',
      source_url = p_competition->>'source_url',
      instagram_url = p_competition->>'instagram_url',
      linkedin_url = p_competition->>'linkedin_url',
      contact_url = p_competition->>'contact_url',
      image_path = p_competition->>'image_path'
  where id = p_competition_id
  returning * into v_comp;

  for v_stage in select * from jsonb_array_elements(p_stages) loop
    v_is_free := coalesce((v_stage->>'is_free')::boolean, true);
    if v_is_free then
      v_price := 0;
    else
      v_price := (v_stage->>'price_idr')::integer;
      if v_price is null or v_price <= 0 then
        raise exception 'Tahap berbayar harus memiliki harga lebih dari 0';
      end if;
    end if;

    v_start := (v_stage->>'start_date')::timestamptz;
    v_end := (v_stage->>'end_date')::timestamptz;
    if v_end < v_start then
      raise exception 'Tanggal selesai harus setelah tanggal mulai';
    end if;

    v_sort := coalesce((v_stage->>'sort_order')::integer, v_idx);
    v_idx := v_idx + 1;

    if v_stage ? 'id' and nullif(trim(v_stage->>'id'), '') is not null then
      v_stage_id := (v_stage->>'id')::uuid;

      if not exists (
        select 1 from public.stages
        where id = v_stage_id and competition_id = p_competition_id
      ) then
        raise exception 'Tahap dengan ID % tidak ditemukan pada kompetisi ini', v_stage_id;
      end if;

      if v_stage_id = any(v_retained_ids) then
        raise exception 'Duplikasi tahap ID %', v_stage_id;
      end if;

      update public.stages
      set name = v_stage->>'name',
          type = v_stage->>'type',
          is_attendance_required = coalesce((v_stage->>'is_attendance_required')::boolean, false),
          start_date = v_start,
          end_date = v_end,
          is_free = v_is_free,
          price_idr = v_price,
          price_note = v_stage->>'price_note',
          sort_order = v_sort
      where id = v_stage_id and competition_id = p_competition_id;

      v_retained_ids := array_append(v_retained_ids, v_stage_id);
    else
      insert into public.stages (
        competition_id,
        name,
        type,
        is_attendance_required,
        start_date,
        end_date,
        is_free,
        price_idr,
        price_note,
        sort_order
      )
      values (
        p_competition_id,
        v_stage->>'name',
        v_stage->>'type',
        coalesce((v_stage->>'is_attendance_required')::boolean, false),
        v_start,
        v_end,
        v_is_free,
        v_price,
        v_stage->>'price_note',
        v_sort
      )
      returning id into v_new_stage_id;

      v_retained_ids := array_append(v_retained_ids, v_new_stage_id);
    end if;
  end loop;

  -- Delete only omitted stages; retained stages retain their IDs and user registrations
  delete from public.stages
  where competition_id = p_competition_id
    and id <> all(v_retained_ids);

  return jsonb_build_object(
    'competition', row_to_json(v_comp),
    'stages', (
      select coalesce(jsonb_agg(row_to_json(s) order by s.sort_order, s.created_at), '[]'::jsonb)
      from public.stages s
      where s.competition_id = v_comp.id
    )
  );
end;
$$;

revoke all on function public.update_competition_with_stages(uuid, jsonb, jsonb) from public;
grant execute on function public.update_competition_with_stages(uuid, jsonb, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. RPC: upsert_user_competition
-- Distinguishes omitted keys (preserve existing) from explicit null (clear)
-- ---------------------------------------------------------------------------

create or replace function public.upsert_user_competition(
  p_competition_id uuid,
  p_patch jsonb
)
returns public.user_competitions
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_result public.user_competitions%rowtype;
  v_key text;
begin
  v_user_id := (select auth.uid());
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  if not exists (select 1 from public.competitions where id = p_competition_id) then
    raise exception 'Kompetisi tidak ditemukan';
  end if;

  -- Reject unexpected keys
  for v_key in select jsonb_object_keys(p_patch) loop
    if v_key not in ('registered_stage_id', 'fee_paid_idr', 'notes') then
      raise exception 'Kunci patch tidak valid: %', v_key;
    end if;
  end loop;

  insert into public.user_competitions as uc (
    user_id,
    competition_id,
    registered_stage_id,
    fee_paid_idr,
    notes,
    joined_at
  )
  values (
    v_user_id,
    p_competition_id,
    case
      when p_patch ? 'registered_stage_id' and jsonb_typeof(p_patch->'registered_stage_id') <> 'null'
      then (p_patch->>'registered_stage_id')::uuid
      else null
    end,
    case
      when p_patch ? 'fee_paid_idr' and jsonb_typeof(p_patch->'fee_paid_idr') <> 'null'
      then (p_patch->>'fee_paid_idr')::integer
      else null
    end,
    case
      when p_patch ? 'notes' and jsonb_typeof(p_patch->'notes') <> 'null'
      then (p_patch->>'notes')::text
      else null
    end,
    now()
  )
  on conflict (user_id, competition_id) do update set
    registered_stage_id = case
      when p_patch ? 'registered_stage_id' then
        case
          when jsonb_typeof(p_patch->'registered_stage_id') = 'null' then null
          else (p_patch->>'registered_stage_id')::uuid
        end
      else uc.registered_stage_id
    end,
    fee_paid_idr = case
      when p_patch ? 'fee_paid_idr' then
        case
          when jsonb_typeof(p_patch->'fee_paid_idr') = 'null' then null
          else (p_patch->>'fee_paid_idr')::integer
        end
      else uc.fee_paid_idr
    end,
    notes = case
      when p_patch ? 'notes' then
        case
          when jsonb_typeof(p_patch->'notes') = 'null' then null
          else (p_patch->>'notes')::text
        end
      else uc.notes
    end
  returning * into v_result;

  return v_result;
end;
$$;

revoke all on function public.upsert_user_competition(uuid, jsonb) from public;
grant execute on function public.upsert_user_competition(uuid, jsonb) to authenticated;
