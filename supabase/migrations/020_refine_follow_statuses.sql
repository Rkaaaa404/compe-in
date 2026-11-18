-- =============================================================================
-- Compe-In — Forward Migration 020: Refine Follow Statuses
-- Consolidates redundant statuses:
--   preparing_submission -> registered
--   waiting_announcement -> submitted
-- Leaves 7 distinct statuses:
--   interested | registered | submitted | advanced | won | not_selected | withdrawn
-- =============================================================================

update public.user_competitions
set progress_status = case progress_status
  when 'preparing_submission' then 'registered'
  when 'waiting_announcement' then 'submitted'
  else progress_status
end
where progress_status in ('preparing_submission', 'waiting_announcement');

alter table public.user_competitions
  drop constraint if exists user_competitions_progress_status_check;

alter table public.user_competitions
  add constraint user_competitions_progress_status_check
  check (progress_status in (
    'interested', 'registered', 'submitted',
    'advanced', 'won', 'not_selected', 'withdrawn'
  ));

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
    if v_key not in ('registered_stage_id', 'fee_paid_idr', 'notes', 'progress_status') then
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
    user_id, competition_id, registered_stage_id, fee_paid_idr, notes,
    progress_status, status_updated_at, joined_at
  ) values (
    v_user_id, p_competition_id, (p_patch->>'registered_stage_id')::uuid,
    (p_patch->>'fee_paid_idr')::integer, p_patch->>'notes',
    coalesce(v_status, case when p_patch->>'registered_stage_id' is not null then 'registered' else 'interested' end),
    now(), now()
  ) on conflict (user_id, competition_id) do update set
    registered_stage_id = case when p_patch ? 'registered_stage_id' then (p_patch->>'registered_stage_id')::uuid else uc.registered_stage_id end,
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
  where (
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
