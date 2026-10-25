-- =============================================================================
-- Compe-In — Forward Migration 004: Poster Storage Bucket & RLS
-- Provisions public bucket competition-posters with strict path-segment owner RLS
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Create or configure 'competition-posters' bucket
-- 5 MB file size limit, allowed MIME types: jpeg, png, webp, gif
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'competition-posters',
  'competition-posters',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update set
  public = true,
  file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

-- ---------------------------------------------------------------------------
-- 2. Storage Objects RLS Policies
-- ---------------------------------------------------------------------------

-- Drop any existing conflicting policies on competition-posters
drop policy if exists "Public can view competition posters" on storage.objects;
drop policy if exists "Authenticated users can upload own posters" on storage.objects;
drop policy if exists "Users can delete own posters" on storage.objects;

-- 1. Public Read: anyone can view poster images (public CDN delivery)
create policy "Public can view competition posters"
  on storage.objects for select
  using (bucket_id = 'competition-posters');

-- 2. Authenticated Insert: only authenticated users with first path segment = auth.uid()
create policy "Authenticated users can upload own posters"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'competition-posters'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- 3. Owner Delete: users can delete their own uploaded posters
create policy "Users can delete own posters"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'competition-posters'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
