-- Allow competitions to be created or updated with empty stages ([])
-- while rejecting null or non-array payloads.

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
  if p_stages is null or jsonb_typeof(p_stages) <> 'array' then
    raise exception 'Data tahap tidak valid';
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
