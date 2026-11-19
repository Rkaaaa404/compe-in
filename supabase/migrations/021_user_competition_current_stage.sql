-- =============================================================================
-- 021: Track user's current stage/round for multi-stage competitions
-- =============================================================================

alter table public.user_competitions
  add column if not exists current_stage_id uuid;

alter table public.user_competitions
  drop constraint if exists fk_user_competitions_current_stage;

alter table public.user_competitions
  add constraint fk_user_competitions_current_stage
  foreign key (current_stage_id) references public.stages(id) on delete set null;

create index if not exists idx_user_competitions_current_stage
  on public.user_competitions(current_stage_id)
  where current_stage_id is not null;

grant insert (current_stage_id) on table public.user_competitions to authenticated;
grant update (current_stage_id) on table public.user_competitions to authenticated;

-- Extend stage validation trigger to ensure current_stage_id belongs to competition_id
create or replace function public.check_user_competition_stage()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_stage_type text;
  v_exists boolean;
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

  if new.current_stage_id is not null then
    select true into v_exists
    from public.stages
    where id = new.current_stage_id
      and competition_id = new.competition_id
    for share;

    if not found then
      raise exception 'Tahap saat ini tidak valid untuk kompetisi ini';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.check_user_competition_stage() from public;

-- Extend upsert_user_competition to support current_stage_id
create or replace function public.upsert_user_competition(p_competition_id uuid, p_patch jsonb)
returns public.user_competitions
language plpgsql security invoker set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_result public.user_competitions%rowtype;
  v_key text;
  v_status text;
begin
  if v_user_id is null then raise exception 'Not authenticated'; end if;
  if not public.can_view_competition(p_competition_id) then raise exception 'Kompetisi tidak ditemukan'; end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then raise exception 'Patch tidak valid'; end if;
  for v_key in select jsonb_object_keys(p_patch) loop
    if v_key not in ('registered_stage_id', 'current_stage_id', 'fee_paid_idr', 'notes', 'progress_status') then
      raise exception 'Kunci patch tidak valid: %', v_key;
    end if;
  end loop;

  v_status := p_patch->>'progress_status';
  if p_patch ? 'progress_status' and (v_status is null or v_status not in (
    'interested', 'registered', 'submitted',
    'advanced', 'won', 'not_selected', 'withdrawn'
  )) then
    raise exception 'Status keikutsertaan tidak valid';
  end if;

  insert into public.user_competitions as uc (
    user_id, competition_id, registered_stage_id, current_stage_id, fee_paid_idr, notes,
    progress_status, status_updated_at, joined_at
  ) values (
    v_user_id, p_competition_id,
    (p_patch->>'registered_stage_id')::uuid,
    (p_patch->>'current_stage_id')::uuid,
    (p_patch->>'fee_paid_idr')::integer,
    p_patch->>'notes',
    coalesce(v_status, case when p_patch->>'registered_stage_id' is not null then 'registered' else 'interested' end),
    now(), now()
  ) on conflict (user_id, competition_id) do update set
    registered_stage_id = case when p_patch ? 'registered_stage_id' then (p_patch->>'registered_stage_id')::uuid else uc.registered_stage_id end,
    current_stage_id = case when p_patch ? 'current_stage_id' then (p_patch->>'current_stage_id')::uuid else uc.current_stage_id end,
    fee_paid_idr = case when p_patch ? 'fee_paid_idr' then (p_patch->>'fee_paid_idr')::integer else uc.fee_paid_idr end,
    notes = case when p_patch ? 'notes' then p_patch->>'notes' else uc.notes end,
    progress_status = coalesce(v_status, uc.progress_status),
    status_updated_at = case
      when v_status is not null and v_status is distinct from uc.progress_status then now()
      else uc.status_updated_at
    end
  returning * into v_result;
  return v_result;
end;
$$;

revoke all on function public.upsert_user_competition(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.upsert_user_competition(uuid, jsonb) to authenticated;

-- Skip reminders for stages earlier than the user's recorded current_stage_id
create or replace function public.due_telegram_reminders(p_today date)
returns table (
  user_id uuid,
  chat_id bigint,
  stage_id uuid,
  kind text,
  stage_name text,
  stage_end timestamptz,
  competition_name text,
  competition_slug text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    uc.user_id,
    tl.chat_id,
    s.id,
    s.type,
    s.name,
    s.end_date,
    c.name,
    c.slug
  from public.user_competitions uc
  join public.telegram_links tl on tl.user_id = uc.user_id and tl.reminders_enabled
  join public.competitions c on c.id = uc.competition_id
  join public.stages s on s.competition_id = c.id
  left join public.stages cur_s on cur_s.id = uc.current_stage_id
  where (cur_s.id is null or s.sort_order >= cur_s.sort_order)
    and (
      (
        s.type = 'submission'
        and (s.end_date at time zone 'Asia/Jakarta')::date between p_today and p_today + 3
        and s.end_date > now()
        and uc.progress_status in ('interested', 'registered', 'advanced')
      )
      or (
        s.type = 'registration'
        and (s.end_date at time zone 'Asia/Jakarta')::date between p_today and p_today + 3
        and s.end_date > now()
        and uc.progress_status = 'interested'
      )
      or (
        s.type = 'announcement'
        and (s.start_date at time zone 'Asia/Jakarta')::date = p_today
        and uc.progress_status not in ('won', 'not_selected', 'withdrawn')
      )
    )
    and not exists (
      select 1 from public.telegram_daily_reminder_log l
      where l.user_id = uc.user_id
        and l.stage_id = s.id
        and l.kind = s.type
        and l.sent_on = p_today
    )
    and public.can_user_view_competition(uc.user_id, c.id)
  order by uc.user_id, s.end_date;
$$;

revoke all on function public.due_telegram_reminders(date) from public, anon, authenticated;
grant execute on function public.due_telegram_reminders(date) to service_role;
