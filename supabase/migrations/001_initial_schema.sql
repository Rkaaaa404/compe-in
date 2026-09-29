-- =============================================================================
-- Compe-In — Initial Database Schema
-- Supabase Postgres migration
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Users profile table (extends Supabase auth.users)
-- ---------------------------------------------------------------------------

create table public.users (
  id          uuid primary key references auth.users(id) on delete cascade,
  email       text not null,
  full_name   text,
  avatar_url  text,
  role        text not null default 'user' check (role in ('user', 'admin')),
  created_at  timestamptz not null default now()
);

-- Auto-create a profile row when a new auth user signs up
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.users (id, email, full_name, avatar_url)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'),
    coalesce(new.raw_user_meta_data ->> 'avatar_url', new.raw_user_meta_data ->> 'picture')
  );
  return new;
end;
$$ language plpgsql security definer;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- 2. Competitions
-- ---------------------------------------------------------------------------

create table public.competitions (
  id                uuid primary key default gen_random_uuid(),
  created_by        uuid not null references public.users(id) on delete cascade,
  name              text not null,
  slug              text not null unique,
  description       text,
  category          text not null check (category in (
                      'hackathon', 'ctf', 'business_case', 'ui_ux', 'data_science', 'other'
                    )),
  level             text check (level in ('national', 'international')),
  organizer         text,
  website_url       text,
  guidebook_url     text,
  source_url        text,
  instagram_url     text,
  linkedin_url      text,
  contact_url       text,
  image_path        text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  last_verified_at  timestamptz default now()
);

-- Indexes for common filter queries
create index idx_competitions_category on public.competitions(category);
create index idx_competitions_level    on public.competitions(level);
create index idx_competitions_slug     on public.competitions(slug);

-- Auto-update updated_at on row change
create or replace function public.update_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create trigger set_updated_at
  before update on public.competitions
  for each row execute function public.update_updated_at();

-- ---------------------------------------------------------------------------
-- 3. Stages (flexible, ordered per competition)
-- ---------------------------------------------------------------------------

create table public.stages (
  id                      uuid primary key default gen_random_uuid(),
  competition_id          uuid not null references public.competitions(id) on delete cascade,
  name                    text not null,
  type                    text not null check (type in (
                            'registration', 'submission', 'evaluation', 'event',
                            'announcement', 'workshop', 'mentoring', 'networking'
                          )),
  is_attendance_required  boolean not null default false,
  start_date              timestamptz not null,
  end_date                timestamptz not null,
  is_free                 boolean not null default true,
  price_idr               integer,
  price_note              text,
  sort_order              integer not null default 0,
  created_at              timestamptz not null default now(),

  constraint stages_date_order check (end_date >= start_date)
);

create index idx_stages_competition on public.stages(competition_id, start_date);

-- ---------------------------------------------------------------------------
-- 4. User ↔ Competition join table
-- ---------------------------------------------------------------------------

create table public.user_competitions (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references public.users(id) on delete cascade,
  competition_id      uuid not null references public.competitions(id) on delete cascade,
  registered_stage_id uuid references public.stages(id) on delete set null,
  fee_paid_idr        integer,
  notes               text,
  joined_at           timestamptz not null default now(),

  unique (user_id, competition_id)
);

create index idx_user_competitions_user on public.user_competitions(user_id);

-- ---------------------------------------------------------------------------
-- 5. Row Level Security
-- ---------------------------------------------------------------------------

-- Enable RLS on all tables
alter table public.users enable row level security;
alter table public.competitions enable row level security;
alter table public.stages enable row level security;
alter table public.user_competitions enable row level security;

-- Users: everyone can read profiles, users can update their own
create policy "Profiles are viewable by everyone"
  on public.users for select using (true);

create policy "Users can update own profile"
  on public.users for update using (auth.uid() = id);

-- Competitions: public read, authenticated insert, owner/admin update/delete
create policy "Competitions are viewable by everyone"
  on public.competitions for select using (true);

create policy "Authenticated users can create competitions"
  on public.competitions for insert
  with check (auth.role() = 'authenticated');

create policy "Owners and admins can update competitions"
  on public.competitions for update using (
    auth.uid() = created_by
    or exists (select 1 from public.users where id = auth.uid() and role = 'admin')
  );

create policy "Owners and admins can delete competitions"
  on public.competitions for delete using (
    auth.uid() = created_by
    or exists (select 1 from public.users where id = auth.uid() and role = 'admin')
  );

-- Stages: public read, authenticated insert, follow parent competition permissions
create policy "Stages are viewable by everyone"
  on public.stages for select using (true);

create policy "Authenticated users can create stages"
  on public.stages for insert
  with check (auth.role() = 'authenticated');

create policy "Competition owners and admins can update stages"
  on public.stages for update using (
    exists (
      select 1 from public.competitions
      where id = competition_id and (
        created_by = auth.uid()
        or exists (select 1 from public.users where id = auth.uid() and role = 'admin')
      )
    )
  );

create policy "Competition owners and admins can delete stages"
  on public.stages for delete using (
    exists (
      select 1 from public.competitions
      where id = competition_id and (
        created_by = auth.uid()
        or exists (select 1 from public.users where id = auth.uid() and role = 'admin')
      )
    )
  );

-- User Competitions: users manage their own joins
create policy "Users can view own joined competitions"
  on public.user_competitions for select using (auth.uid() = user_id);

create policy "Users can join competitions"
  on public.user_competitions for insert
  with check (auth.uid() = user_id);

create policy "Users can update own joins"
  on public.user_competitions for update using (auth.uid() = user_id);

create policy "Users can unjoin competitions"
  on public.user_competitions for delete using (auth.uid() = user_id);

-- Admins can also view all user_competitions (for admin panel)
create policy "Admins can view all joins"
  on public.user_competitions for select using (
    exists (select 1 from public.users where id = auth.uid() and role = 'admin')
  );
