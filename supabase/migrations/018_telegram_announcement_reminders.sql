-- =============================================================================
-- Compe-In — Forward Migration 018: Telegram H-0 Announcement Reminders
-- Extends telegram_reminder_log and due_telegram_reminders(p_today) to send
-- H-0 reminders on announcement day (WIB) for active/waiting competitions.
-- =============================================================================

alter table public.telegram_reminder_log
  drop constraint if exists telegram_reminder_log_kind_check;

alter table public.telegram_reminder_log
  add constraint telegram_reminder_log_kind_check
  check (kind in ('submission', 'registration', 'announcement'));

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
  select uc.user_id, tl.chat_id, s.id, s.type, s.name, s.end_date, c.name, c.slug
  from public.user_competitions uc
  join public.telegram_links tl on tl.user_id = uc.user_id and tl.reminders_enabled
  join public.competitions c on c.id = uc.competition_id
  join public.stages s on s.competition_id = c.id
  where (
      (
        s.type = 'submission'
        and (s.end_date at time zone 'Asia/Jakarta')::date = p_today + 3
        and uc.progress_status in ('interested', 'registered', 'preparing_submission')
      )
      or (
        s.type = 'registration'
        and (s.end_date at time zone 'Asia/Jakarta')::date = p_today + 3
        and uc.progress_status = 'interested'
      )
      or (
        s.type = 'announcement'
        and (s.start_date at time zone 'Asia/Jakarta')::date = p_today
        and uc.progress_status not in ('won', 'not_selected', 'withdrawn')
      )
    )
    and not exists (
      select 1 from public.telegram_reminder_log l
      where l.user_id = uc.user_id and l.stage_id = s.id and l.kind = s.type
    )
    and public.can_user_view_competition(uc.user_id, c.id)
  order by uc.user_id, s.end_date;
$$;

revoke all on function public.due_telegram_reminders(date) from public, anon, authenticated;
grant execute on function public.due_telegram_reminders(date) to service_role;
