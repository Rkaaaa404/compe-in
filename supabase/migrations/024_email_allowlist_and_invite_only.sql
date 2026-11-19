-- =============================================================================
-- Compe-In — Forward Migration 024: Invite-Only Mode & Email Allowlist
-- Prevents uninvited Google accounts from signing up when invite_only is on.
-- Seeds all existing public.users emails into public.allowed_emails so current
-- users & admins are never locked out.
-- =============================================================================

create table if not exists public.app_settings (
  id smallint primary key default 1 check (id = 1),
  invite_only boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.app_settings enable row level security;

insert into public.app_settings (id, invite_only)
values (1, true)
on conflict (id) do nothing;

create table if not exists public.allowed_emails (
  email text primary key
    check (email = lower(trim(email)) and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  note text check (note is null or char_length(note) <= 200),
  added_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.allowed_emails enable row level security;

-- Seed all existing (non-banned) users into allowed_emails
insert into public.allowed_emails (email, note)
select lower(trim(u.email)), case when u.role = 'admin' then 'Administrator' else 'Pengguna terdaftar' end
from public.users u
where u.email is not null
  and trim(u.email) <> ''
  and u.banned_at is null
on conflict (email) do nothing;

-- ---------------------------------------------------------------------------
-- BEFORE INSERT ON auth.users: enforce invite-only allowlist at signup
-- ---------------------------------------------------------------------------

create or replace function public.enforce_email_allowlist()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invite_only boolean := false;
  v_email text := lower(trim(coalesce(new.email, '')));
begin
  select s.invite_only into v_invite_only
  from public.app_settings s
  where s.id = 1;

  if coalesce(v_invite_only, false) then
    if v_email = '' or not exists (
      select 1 from public.allowed_emails a where a.email = v_email
    ) then
      raise exception 'INVITE_ONLY: Email Anda belum terdaftar dalam daftar undangan Compe-In.';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists before_auth_user_insert_allowlist on auth.users;
create trigger before_auth_user_insert_allowlist
  before insert on auth.users
  for each row execute function public.enforce_email_allowlist();

-- ---------------------------------------------------------------------------
-- Admin RPCs for Access Settings & Email Allowlist
-- ---------------------------------------------------------------------------

create or replace function public.admin_get_access_settings()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_invite_only boolean := false;
  v_emails jsonb;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN: Hanya administrator yang dapat melihat pengaturan akses';
  end if;

  select s.invite_only into v_invite_only
  from public.app_settings s
  where s.id = 1;

  select coalesce(jsonb_agg(jsonb_build_object(
    'email', a.email,
    'note', a.note,
    'created_at', a.created_at,
    'has_account', exists (
      select 1 from public.users u where lower(trim(u.email)) = a.email
    )
  ) order by a.created_at desc, a.email), '[]'::jsonb)
  into v_emails
  from public.allowed_emails a;

  return jsonb_build_object(
    'invite_only', coalesce(v_invite_only, false),
    'allowed_emails', v_emails
  );
end;
$$;

create or replace function public.admin_set_invite_only(p_enabled boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN: Hanya administrator yang dapat mengubah mode invite-only';
  end if;
  if p_enabled is null then
    raise exception 'INVALID_HIERARCHY: Nilai invite_only tidak valid';
  end if;

  -- Always ensure active admins remain in allowed_emails when enabling invite-only
  if p_enabled then
    insert into public.allowed_emails (email, note)
    select lower(trim(u.email)), 'Administrator'
    from public.users u
    where u.role = 'admin' and u.banned_at is null
    on conflict (email) do nothing;
  end if;

  insert into public.app_settings (id, invite_only, updated_at)
  values (1, p_enabled, now())
  on conflict (id) do update
    set invite_only = excluded.invite_only,
        updated_at = now();

  return jsonb_build_object('success', true, 'invite_only', p_enabled);
end;
$$;

create or replace function public.admin_add_allowed_email(
  p_email text,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_note text := nullif(trim(coalesce(p_note, '')), '');
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN: Hanya administrator yang dapat menambah email undangan';
  end if;
  if v_email = '' or v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'INVALID_HIERARCHY: Format email tidak valid';
  end if;
  if v_note is not null and char_length(v_note) > 200 then
    raise exception 'INVALID_HIERARCHY: Catatan maksimal 200 karakter';
  end if;

  insert into public.allowed_emails (email, note, added_by)
  values (v_email, v_note, (select auth.uid()))
  on conflict (email) do update
    set note = coalesce(excluded.note, public.allowed_emails.note);

  return jsonb_build_object('success', true, 'email', v_email, 'note', v_note);
end;
$$;

create or replace function public.admin_remove_allowed_email(p_email text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_self_email text;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN: Hanya administrator yang dapat menghapus email undangan';
  end if;
  if v_email = '' then
    raise exception 'INVALID_HIERARCHY: Email wajib diisi';
  end if;

  select lower(trim(email)) into v_self_email
  from public.users
  where id = (select auth.uid());

  if v_email = v_self_email then
    raise exception 'FORBIDDEN: Anda tidak dapat menghapus email Anda sendiri dari daftar undangan';
  end if;

  delete from public.allowed_emails where email = v_email;
  return jsonb_build_object('success', true);
end;
$$;

revoke all on function public.admin_get_access_settings() from public;
grant execute on function public.admin_get_access_settings() to authenticated;

revoke all on function public.admin_set_invite_only(boolean) from public;
grant execute on function public.admin_set_invite_only(boolean) to authenticated;

revoke all on function public.admin_add_allowed_email(text, text) from public;
grant execute on function public.admin_add_allowed_email(text, text) to authenticated;

revoke all on function public.admin_remove_allowed_email(text) from public;
grant execute on function public.admin_remove_allowed_email(text) to authenticated;
