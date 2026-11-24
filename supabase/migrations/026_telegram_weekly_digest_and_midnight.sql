-- =============================================================================
-- Compe-In — Forward Migration 026: Weekly Telegram digest + midnight schedule
-- 1. weekly_digest_items(): each linked user's deadlines and stage starts for
--    the 7 WIB days from p_week_start (service role only).
-- 2. telegram_weekly_digest_log: one digest per user per week.
-- 3. Daily reminders move from 08:00 to 00:00 WIB; the digest runs Monday 00:00 WIB.
-- =============================================================================

create table if not exists public.telegram_weekly_digest_log (
  user_id uuid not null references public.users(id) on delete cascade,
  week_start date not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, week_start)
);

alter table public.telegram_weekly_digest_log enable row level security;
revoke all on table public.telegram_weekly_digest_log from public, anon, authenticated;
grant select, insert on table public.telegram_weekly_digest_log to service_role;

create or replace function public.weekly_digest_items(p_week_start date)
returns table (
  user_id uuid,
  chat_id bigint,
  competition_name text,
  competition_slug text,
  stage_name text,
  event text,
  event_at timestamptz,
  is_attendance_required boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with events as (
    select uc.user_id, tl.chat_id, c.id as competition_id, c.name, c.slug, s.name as stage_name,
           'deadline'::text as event, s.end_date as event_at, s.is_attendance_required
    from public.user_competitions uc
    join public.telegram_links tl on tl.user_id = uc.user_id and tl.reminders_enabled
    join public.competitions c on c.id = uc.competition_id
    join public.stages s on s.competition_id = c.id
    where (s.end_date at time zone 'Asia/Jakarta')::date >= p_week_start
      and (s.end_date at time zone 'Asia/Jakarta')::date < p_week_start + 7
      and uc.progress_status not in ('won', 'not_selected', 'withdrawn')
    union all
    select uc.user_id, tl.chat_id, c.id, c.name, c.slug, s.name,
           'starts'::text, s.start_date, s.is_attendance_required
    from public.user_competitions uc
    join public.telegram_links tl on tl.user_id = uc.user_id and tl.reminders_enabled
    join public.competitions c on c.id = uc.competition_id
    join public.stages s on s.competition_id = c.id
    where (s.start_date at time zone 'Asia/Jakarta')::date >= p_week_start
      and (s.start_date at time zone 'Asia/Jakarta')::date < p_week_start + 7
      and (s.start_date at time zone 'Asia/Jakarta')::date <> (s.end_date at time zone 'Asia/Jakarta')::date
      and uc.progress_status not in ('won', 'not_selected', 'withdrawn')
  )
  select e.user_id, e.chat_id, e.name, e.slug, e.stage_name, e.event, e.event_at, e.is_attendance_required
  from events e
  where public.can_user_view_competition(e.user_id, e.competition_id)
    and not exists (
      select 1 from public.telegram_weekly_digest_log l
      where l.user_id = e.user_id and l.week_start = p_week_start
    )
  order by e.user_id, e.event_at;
$$;

revoke all on function public.weekly_digest_items(date) from public, anon, authenticated;
grant execute on function public.weekly_digest_items(date) to service_role;

-- Same vault secrets as invoke_telegram_reminders (migration 015).
create or replace function public.invoke_telegram_weekly_digest()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'telegram_reminders_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'telegram_reminders_cron_secret';
  if v_url is null or v_secret is null then
    raise warning 'telegram reminders not configured (missing vault secrets)';
    return null;
  end if;
  return net.http_post(
    url := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
    body := '{"kind":"weekly"}'::jsonb,
    timeout_milliseconds := 30000
  );
end;
$$;

revoke all on function public.invoke_telegram_weekly_digest() from public, anon, authenticated;

-- 17:00 UTC = 00:00 WIB. cron.schedule upserts by job name.
select cron.schedule('telegram-reminders', '0 17 * * *', 'select public.invoke_telegram_reminders();');
-- Sunday 17:00 UTC = Monday 00:00 WIB.
select cron.schedule('telegram-weekly-digest', '0 17 * * 0', 'select public.invoke_telegram_weekly_digest();');
