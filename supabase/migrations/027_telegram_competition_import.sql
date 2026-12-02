-- =============================================================================
-- Compe-In — Forward Migration 027: Import competitions from the Telegram bot
-- 1. telegram_import_media: photos an admin sent, waiting for "Proses".
-- 2. telegram_import_drafts: extracted competitions awaiting confirmation.
-- 3. telegram_admin_user(): resolves a chat to an active admin (or null).
-- 4. create_competition_as(): runs create_competition_with_stages as that admin,
--    reusing every validation; service role only.
-- 5. find_similar_competitions(): duplicate hints shown before saving.
-- All objects are service-role only; the bot Edge Function is the sole caller.
-- =============================================================================

create table if not exists public.telegram_import_media (
  id bigint generated always as identity primary key,
  chat_id bigint not null,
  file_id text not null check (char_length(file_id) between 1 and 512),
  caption text check (caption is null or char_length(caption) <= 4096),
  created_at timestamptz not null default now()
);
create index if not exists idx_telegram_import_media_chat on public.telegram_import_media(chat_id, created_at);

create table if not exists public.telegram_import_drafts (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null,
  chat_id bigint not null,
  user_id uuid not null references public.users(id) on delete cascade,
  payload jsonb not null,
  summary text not null,
  source_url text,
  status text not null default 'pending' check (status in ('pending', 'saved', 'cancelled')),
  competition_id uuid references public.competitions(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours'
);
create index if not exists idx_telegram_import_drafts_batch on public.telegram_import_drafts(batch_id);

alter table public.telegram_import_media enable row level security;
alter table public.telegram_import_drafts enable row level security;
revoke all on table public.telegram_import_media from public, anon, authenticated;
revoke all on table public.telegram_import_drafts from public, anon, authenticated;
grant select, insert, delete on table public.telegram_import_media to service_role;
grant select, insert, update, delete on table public.telegram_import_drafts to service_role;

-- Active (not banned) admin linked to this chat, or null.
create or replace function public.telegram_admin_user(p_chat_id bigint)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select u.id
  from public.telegram_links tl
  join public.users u on u.id = tl.user_id
  where tl.chat_id = p_chat_id and u.role = 'admin' and u.banned_at is null;
$$;
revoke all on function public.telegram_admin_user(bigint) from public, anon, authenticated;
grant execute on function public.telegram_admin_user(bigint) to service_role;

-- Impersonates the admin for this transaction only, so auth.uid() and is_admin()
-- inside create_competition_with_stages see the real author.
create or replace function public.create_competition_as(p_user_id uuid, p_competition jsonb, p_stages jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.users where id = p_user_id and role = 'admin' and banned_at is null
  ) then
    raise exception 'Hanya admin yang dapat mengimpor kompetisi' using errcode = '42501';
  end if;
  perform set_config('request.jwt.claim.sub', p_user_id::text, true);
  perform set_config(
    'request.jwt.claims',
    jsonb_build_object('sub', p_user_id, 'role', 'authenticated')::text,
    true
  );
  return public.create_competition_with_stages(p_competition, p_stages);
end;
$$;
revoke all on function public.create_competition_as(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.create_competition_as(uuid, jsonb, jsonb) to service_role;

-- Same source link, or most of the significant words (4+ letters) of the name.
create or replace function public.find_similar_competitions(p_name text, p_source_url text)
returns table (name text, slug text)
language sql
stable
security definer
set search_path = ''
as $$
  with words as (
    select distinct w
    from regexp_split_to_table(lower(coalesce(p_name, '')), '[^a-z0-9]+') w
    where char_length(w) >= 4
  ),
  needed as (
    select greatest(2, ceil(count(*) * 0.6))::int as n, count(*) as total from words
  ),
  norm as (
    select nullif(rtrim(lower(btrim(coalesce(p_source_url, ''))), '/'), '') as url
  )
  select c.name, c.slug
  from public.competitions c, needed, norm
  where (norm.url is not null and (
          rtrim(lower(c.source_url), '/') = norm.url or rtrim(lower(c.website_url), '/') = norm.url))
     or (needed.total >= 2 and (
          select count(*) from words where lower(c.name) like '%' || words.w || '%') >= needed.n)
  order by c.created_at desc
  limit 3;
$$;
revoke all on function public.find_similar_competitions(text, text) from public, anon, authenticated;
grant execute on function public.find_similar_competitions(text, text) to service_role;

-- Housekeeping: drop stale drafts and media daily with the existing pg_cron.
select cron.schedule(
  'telegram-import-cleanup',
  '30 17 * * *',
  $$delete from public.telegram_import_drafts where expires_at < now() - interval '7 days';
    delete from public.telegram_import_media where created_at < now() - interval '1 day';$$
);
