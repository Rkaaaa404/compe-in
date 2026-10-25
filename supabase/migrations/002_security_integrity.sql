-- =============================================================================
-- Compe-In — Forward Migration 002: Security & Integrity
-- Hardens RLS, revokes insecure grants, protects admin roles, and guards verification
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Helper function to check admin role safely
-- ---------------------------------------------------------------------------

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.users
    where id = (select auth.uid())
      and role = 'admin'
  );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Hardened handle_new_user: fixed search path & always assign role 'user'
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.users (id, email, full_name, avatar_url, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'),
    coalesce(new.raw_user_meta_data ->> 'avatar_url', new.raw_user_meta_data ->> 'picture'),
    'user'
  );
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Revoke inherited public/anon/authenticated mutation privileges
-- ---------------------------------------------------------------------------

revoke all on table public.users from public, anon, authenticated;
revoke all on table public.competitions from public, anon, authenticated;
revoke all on table public.stages from public, anon, authenticated;
revoke all on table public.user_competitions from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Granted permissions
-- ---------------------------------------------------------------------------

-- Users: authenticated can select own or admin can select all; update only full_name, avatar_url
grant select on table public.users to authenticated;
grant update (full_name, avatar_url) on table public.users to authenticated;

-- Competitions: public select; authenticated insert/update/delete on non-immutable columns
grant select on table public.competitions to anon, authenticated;
grant insert (
  id, created_by, name, slug, description, category, level, organizer,
  website_url, guidebook_url, source_url, instagram_url, linkedin_url,
  contact_url, image_path, created_at, updated_at, last_verified_at
) on table public.competitions to authenticated;
grant update (
  name, description, category, level, organizer,
  website_url, guidebook_url, source_url, instagram_url, linkedin_url,
  contact_url, image_path, last_verified_at
) on table public.competitions to authenticated;
grant delete on table public.competitions to authenticated;

-- Stages: public select; authenticated insert/update/delete on permitted columns
grant select on table public.stages to anon, authenticated;
grant insert (
  id, competition_id, name, type, is_attendance_required,
  start_date, end_date, is_free, price_idr, price_note,
  sort_order, created_at
) on table public.stages to authenticated;
grant update (
  name, type, is_attendance_required,
  start_date, end_date, is_free, price_idr, price_note,
  sort_order
) on table public.stages to authenticated;
grant delete on table public.stages to authenticated;

-- User Competitions: authenticated only
grant select on table public.user_competitions to authenticated;
grant insert (
  id, user_id, competition_id, registered_stage_id, fee_paid_idr, notes, joined_at
) on table public.user_competitions to authenticated;
grant update (
  registered_stage_id, fee_paid_idr, notes
) on table public.user_competitions to authenticated;
grant delete on table public.user_competitions to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Row Level Security Policies
-- ---------------------------------------------------------------------------

-- Drop old policies
drop policy if exists "Profiles are viewable by everyone" on public.users;
drop policy if exists "Users can update own profile" on public.users;
drop policy if exists "Competitions are viewable by everyone" on public.competitions;
drop policy if exists "Authenticated users can create competitions" on public.competitions;
drop policy if exists "Owners and admins can update competitions" on public.competitions;
drop policy if exists "Owners and admins can delete competitions" on public.competitions;
drop policy if exists "Stages are viewable by everyone" on public.stages;
drop policy if exists "Authenticated users can create stages" on public.stages;
drop policy if exists "Competition owners and admins can update stages" on public.stages;
drop policy if exists "Competition owners and admins can delete stages" on public.stages;
drop policy if exists "Users can view own joined competitions" on public.user_competitions;
drop policy if exists "Users can join competitions" on public.user_competitions;
drop policy if exists "Users can update own joins" on public.user_competitions;
drop policy if exists "Users can unjoin competitions" on public.user_competitions;
drop policy if exists "Admins can view all joins" on public.user_competitions;

-- Users policies
create policy "Users and admins can select profiles"
  on public.users for select
  to authenticated
  using (
    id = (select auth.uid())
    or public.is_admin()
  );

create policy "Users can update own profile"
  on public.users for update
  to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- Competitions policies
create policy "Competitions are viewable by everyone"
  on public.competitions for select
  using (true);

create policy "Authenticated users can create competitions"
  on public.competitions for insert
  to authenticated
  with check (
    (select auth.role()) = 'authenticated'
    and created_by = (select auth.uid())
  );

create policy "Owners and admins can update competitions"
  on public.competitions for update
  to authenticated
  using (
    created_by = (select auth.uid())
    or public.is_admin()
  )
  with check (
    created_by = (select auth.uid())
    or public.is_admin()
  );

create policy "Owners and admins can delete competitions"
  on public.competitions for delete
  to authenticated
  using (
    created_by = (select auth.uid())
    or public.is_admin()
  );

-- Stages policies
create policy "Stages are viewable by everyone"
  on public.stages for select
  using (true);

create policy "Competition owners and admins can create stages"
  on public.stages for insert
  to authenticated
  with check (
    exists (
      select 1 from public.competitions c
      where c.id = stages.competition_id
        and (c.created_by = (select auth.uid()) or public.is_admin())
    )
  );

create policy "Competition owners and admins can update stages"
  on public.stages for update
  to authenticated
  using (
    exists (
      select 1 from public.competitions c
      where c.id = stages.competition_id
        and (c.created_by = (select auth.uid()) or public.is_admin())
    )
  )
  with check (
    exists (
      select 1 from public.competitions c
      where c.id = stages.competition_id
        and (c.created_by = (select auth.uid()) or public.is_admin())
    )
  );

create policy "Competition owners and admins can delete stages"
  on public.stages for delete
  to authenticated
  using (
    exists (
      select 1 from public.competitions c
      where c.id = stages.competition_id
        and (c.created_by = (select auth.uid()) or public.is_admin())
    )
  );

-- User Competitions policies (personal joins remain private to user)
create policy "Users can view own joined competitions"
  on public.user_competitions for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "Users can join competitions"
  on public.user_competitions for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy "Users can update own joins"
  on public.user_competitions for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "Users can unjoin competitions"
  on public.user_competitions for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- 6. Verification triggers & default NULL
-- ---------------------------------------------------------------------------

alter table public.competitions alter column last_verified_at drop default;

create or replace function public.handle_competition_verification()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  is_privileged boolean;
  content_changed boolean;
begin
  is_privileged := (
    current_user in ('postgres', 'supabase_admin')
    or (select auth.role()) = 'service_role'
    or public.is_admin()
  );

  if tg_op = 'INSERT' then
    if new.last_verified_at is not null and not is_privileged then
      raise exception 'Only administrators can verify competitions';
    end if;
    if not is_privileged then
      new.last_verified_at := null;
    end if;
    return new;
  elsif tg_op = 'UPDATE' then
    content_changed := (
      new.name is distinct from old.name or
      new.description is distinct from old.description or
      new.category is distinct from old.category or
      new.level is distinct from old.level or
      new.organizer is distinct from old.organizer or
      new.website_url is distinct from old.website_url or
      new.guidebook_url is distinct from old.guidebook_url or
      new.source_url is distinct from old.source_url or
      new.instagram_url is distinct from old.instagram_url or
      new.linkedin_url is distinct from old.linkedin_url or
      new.contact_url is distinct from old.contact_url or
      new.image_path is distinct from old.image_path
    );

    if new.last_verified_at is distinct from old.last_verified_at then
      if new.last_verified_at is not null and not is_privileged then
        raise exception 'Only administrators can verify competitions';
      end if;
    elsif content_changed then
      new.last_verified_at := null;
    end if;

    return new;
  end if;

  return new;
end;
$$;

revoke all on function public.handle_competition_verification() from public;

drop trigger if exists trg_competitions_verification on public.competitions;
create trigger trg_competitions_verification
  before insert or update on public.competitions
  for each row execute function public.handle_competition_verification();

-- Stage change trigger clears affected competition's verification
create or replace function public.handle_stage_verification_invalidation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_comp_id uuid;
begin
  if tg_op = 'DELETE' then
    target_comp_id := old.competition_id;
  else
    target_comp_id := new.competition_id;
  end if;

  update public.competitions
  set last_verified_at = null,
      updated_at = now()
  where id = target_comp_id
    and last_verified_at is not null;

  return null;
end;
$$;

revoke all on function public.handle_stage_verification_invalidation() from public;

drop trigger if exists trg_stages_verification_invalidation on public.stages;
create trigger trg_stages_verification_invalidation
  after insert or update or delete on public.stages
  for each row execute function public.handle_stage_verification_invalidation();
