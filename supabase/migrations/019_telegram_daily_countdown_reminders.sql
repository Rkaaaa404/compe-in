-- =============================================================================
-- Compe-In — Forward Migration 019: Daily H-3..H-0 Telegram Countdown Reminders
-- Sends registration and submission reminders every day from H-3 down to H-0
-- until the user updates their progress_status, deduplicated per WIB day.
-- =============================================================================

create table if not exists public.telegram_daily_reminder_log (
  user_id uuid not null references public.users(id) on delete cascade,
  stage_id uuid not null references public.stages(id) on delete cascade,
  kind text not null check (kind in ('submission', 'registration', 'announcement')),
  sent_on date not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, stage_id, kind, sent_on)
);

create index if not exists idx_telegram_daily_reminder_log_stage
  on public.telegram_daily_reminder_log(stage_id);

alter table public.telegram_daily_reminder_log enable row level security;
revoke all on table public.telegram_daily_reminder_log from public, anon, authenticated;
grant select, insert on table public.telegram_daily_reminder_log to service_role;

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
        and uc.progress_status in ('interested', 'registered', 'preparing_submission')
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
