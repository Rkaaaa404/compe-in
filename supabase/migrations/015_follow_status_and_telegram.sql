-- =============================================================================
-- Compe-In — Forward Migration 015: Follow Status & Telegram Reminders
-- 1. user_competitions.progress_status (personal lifecycle per followed comp)
-- 2. Telegram account linking (one-time deep-link tokens)
-- 3. H-3 reminder selection, dedup log and a daily pg_cron trigger that
--    invokes the telegram-reminders Edge Function (URL + secret in Vault).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Follow status
-- ---------------------------------------------------------------------------

alter table public.user_competitions
  add column progress_status text not null default 'interested'
    check (progress_status in (
      'interested', 'registered', 'preparing_submission', 'submitted',
      'waiting_announcement', 'advanced', 'won', 'not_selected', 'withdrawn'
    )),
  add column status_updated_at timestamptz;

update public.user_competitions
set progress_status = 'registered'
where registered_stage_id is not null;

-- Column-level grants (migration 002) must include the new columns.
grant insert (progress_status, status_updated_at) on table public.user_competitions to authenticated;
grant update (progress_status, status_updated_at) on table public.user_competitions to authenticated;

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
    'interested', 'registered', 'preparing_submission', 'submitted',
    'waiting_announcement', 'advanced', 'won', 'not_selected', 'withdrawn'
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

-- ---------------------------------------------------------------------------
-- 2. Visibility check for an explicit user (service-side jobs have no auth.uid()).
--    Mirrors can_view_competition from migration 013; keep the two in sync.
-- ---------------------------------------------------------------------------

create or replace function public.can_user_view_competition(p_user_id uuid, p_competition_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.competitions c
    where c.id = p_competition_id
      and p_user_id is not null
      and (
        not exists (select 1 from public.catalog_access_profiles cap where cap.user_id = p_user_id)
        or exists (
          select 1
          from public.catalog_access_profiles cap
          join public.catalog_access_grants cag on cag.profile_id = cap.id
          where cap.user_id = p_user_id and cag.competition_id = c.id
        )
      )
      and (
        c.visibility = 'public'
        or exists (select 1 from public.users u where u.id = p_user_id and u.role = 'admin')
        or exists (
          select 1
          from public.competition_audiences a
          join public.workspaces w on w.id = a.workspace_id
          left join public.workspace_members m on m.workspace_id = w.id and m.user_id = p_user_id
          where a.competition_id = c.id
            and (w.owner_id = p_user_id or m.user_id is not null)
        )
      )
  );
$$;

revoke all on function public.can_user_view_competition(uuid, uuid) from public, anon, authenticated;
grant execute on function public.can_user_view_competition(uuid, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 3. Telegram tables
-- ---------------------------------------------------------------------------

create table public.telegram_links (
  user_id uuid primary key references public.users(id) on delete cascade,
  chat_id bigint not null unique,
  reminders_enabled boolean not null default true,
  linked_at timestamptz not null default now()
);

create table public.telegram_link_tokens (
  token_hash text primary key,
  user_id uuid not null references public.users(id) on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create index idx_telegram_link_tokens_user on public.telegram_link_tokens(user_id);

create table public.telegram_reminder_log (
  user_id uuid not null references public.users(id) on delete cascade,
  stage_id uuid not null references public.stages(id) on delete cascade,
  kind text not null check (kind in ('submission', 'registration')),
  sent_at timestamptz not null default now(),
  primary key (user_id, stage_id, kind)
);

create index idx_telegram_reminder_log_stage on public.telegram_reminder_log(stage_id);

alter table public.telegram_links enable row level security;
alter table public.telegram_link_tokens enable row level security;
alter table public.telegram_reminder_log enable row level security;

revoke all on table public.telegram_links from public, anon, authenticated;
revoke all on table public.telegram_link_tokens from public, anon, authenticated;
revoke all on table public.telegram_reminder_log from public, anon, authenticated;

grant select on table public.telegram_links to authenticated;
create policy "Users can view own telegram link"
  on public.telegram_links for select to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- 4. User-facing RPCs
-- ---------------------------------------------------------------------------

create or replace function public.create_telegram_link_token()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_token text;
begin
  if v_user_id is null then raise exception 'Not authenticated'; end if;

  -- One live token per user; old unused tokens are discarded.
  delete from public.telegram_link_tokens
  where user_id = v_user_id or expires_at < now() - interval '1 day';

  -- Telegram /start payloads allow [A-Za-z0-9_-] up to 64 chars.
  v_token := encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.telegram_link_tokens (token_hash, user_id, expires_at)
  values (encode(extensions.digest(v_token, 'sha256'), 'hex'), v_user_id, now() + interval '15 minutes');
  return v_token;
end;
$$;

revoke all on function public.create_telegram_link_token() from public, anon, authenticated;
grant execute on function public.create_telegram_link_token() to authenticated;

create or replace function public.set_telegram_reminders(p_enabled boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
begin
  if v_user_id is null then raise exception 'Not authenticated'; end if;
  if p_enabled is null then raise exception 'Nilai pengingat tidak valid'; end if;
  update public.telegram_links set reminders_enabled = p_enabled where user_id = v_user_id;
  if not found then raise exception 'Akun Telegram belum terhubung'; end if;
  return p_enabled;
end;
$$;

revoke all on function public.set_telegram_reminders(boolean) from public, anon, authenticated;
grant execute on function public.set_telegram_reminders(boolean) to authenticated;

create or replace function public.unlink_telegram()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
begin
  if v_user_id is null then raise exception 'Not authenticated'; end if;
  delete from public.telegram_links where user_id = v_user_id;
  delete from public.telegram_link_tokens where user_id = v_user_id;
end;
$$;

revoke all on function public.unlink_telegram() from public, anon, authenticated;
grant execute on function public.unlink_telegram() to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Service-role RPCs (used by Edge Functions only)
-- ---------------------------------------------------------------------------

-- Consumes a deep-link token and binds the chat. Returns the linked user's
-- display name, or null when the token is unknown, used or expired.
create or replace function public.consume_telegram_link_token(p_token text, p_chat_id bigint)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_name text;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{48}$' or p_chat_id is null then
    return null;
  end if;

  update public.telegram_link_tokens
  set used_at = now()
  where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
    and used_at is null
    and expires_at > now()
  returning user_id into v_user_id;

  if v_user_id is null then return null; end if;

  -- A chat belongs to one account; relinking moves it.
  delete from public.telegram_links where chat_id = p_chat_id and user_id <> v_user_id;
  insert into public.telegram_links (user_id, chat_id, reminders_enabled, linked_at)
  values (v_user_id, p_chat_id, true, now())
  on conflict (user_id) do update
    set chat_id = excluded.chat_id, reminders_enabled = true, linked_at = now();

  select coalesce(nullif(trim(full_name), ''), 'pengguna Compe-In') into v_name
  from public.users where id = v_user_id;
  return v_name;
end;
$$;

revoke all on function public.consume_telegram_link_token(text, bigint) from public, anon, authenticated;
grant execute on function public.consume_telegram_link_token(text, bigint) to service_role;

create or replace function public.set_telegram_chat_reminders(p_chat_id bigint, p_enabled boolean)
returns boolean
language sql
security definer
set search_path = ''
as $$
  with updated as (
    update public.telegram_links set reminders_enabled = p_enabled
    where chat_id = p_chat_id
    returning 1
  )
  select exists (select 1 from updated);
$$;

revoke all on function public.set_telegram_chat_reminders(bigint, boolean) from public, anon, authenticated;
grant execute on function public.set_telegram_chat_reminders(bigint, boolean) to service_role;

-- Reminders due on p_today (a WIB calendar date): stage deadlines exactly
-- three WIB days ahead. Submission reminders go to anyone who has not yet
-- submitted; registration reminders only to users still at 'interested'.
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
  where s.type in ('submission', 'registration')
    and (s.end_date at time zone 'Asia/Jakarta')::date = p_today + 3
    and (
      (s.type = 'submission' and uc.progress_status in ('interested', 'registered', 'preparing_submission'))
      or (s.type = 'registration' and uc.progress_status = 'interested')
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

-- Next deadlines (any stage type) for the /status bot command.
create or replace function public.telegram_upcoming_deadlines(p_chat_id bigint, p_limit integer default 5)
returns table (stage_name text, stage_type text, stage_end timestamptz, competition_name text, competition_slug text)
language sql
stable
security definer
set search_path = ''
as $$
  select s.name, s.type, s.end_date, c.name, c.slug
  from public.telegram_links tl
  join public.user_competitions uc on uc.user_id = tl.user_id
  join public.competitions c on c.id = uc.competition_id
  join public.stages s on s.competition_id = c.id
  where tl.chat_id = p_chat_id
    and s.end_date > now()
    and uc.progress_status not in ('won', 'not_selected', 'withdrawn')
    and public.can_user_view_competition(tl.user_id, c.id)
  order by s.end_date
  limit least(greatest(coalesce(p_limit, 5), 1), 20);
$$;

revoke all on function public.telegram_upcoming_deadlines(bigint, integer) from public, anon, authenticated;
grant execute on function public.telegram_upcoming_deadlines(bigint, integer) to service_role;

grant select, insert on table public.telegram_reminder_log to service_role;

-- ---------------------------------------------------------------------------
-- 6. Daily schedule: 01:00 UTC = 08:00 WIB
--    Vault secrets (created at deploy time, never in git):
--      telegram_reminders_url          https://<ref>.supabase.co/functions/v1/telegram-reminders
--      telegram_reminders_cron_secret  shared with the function's REMINDER_CRON_SECRET
-- ---------------------------------------------------------------------------

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

create or replace function public.invoke_telegram_reminders()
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
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
end;
$$;

revoke all on function public.invoke_telegram_reminders() from public, anon, authenticated;

select cron.schedule('telegram-reminders', '0 1 * * *', 'select public.invoke_telegram_reminders();');
