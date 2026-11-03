-- Private poster delivery uses session-scoped Storage RLS. Saved bindings are
-- permanent authorization history: replacing/deleting a post never restores
-- the uploader's draft privileges over its old image.

update storage.buckets
set public = false, file_size_limit = 5242880,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
where id = 'competition-posters';

create table public.competition_poster_bindings (
  object_path text not null,
  competition_id uuid not null,
  primary key (object_path, competition_id)
);
-- Deliberately no FK to competitions or storage.objects: historical bindings
-- survive post deletion and privileged object maintenance.
alter table public.competition_poster_bindings enable row level security;
revoke all on table public.competition_poster_bindings from public, anon, authenticated;
grant all on table public.competition_poster_bindings to service_role;

-- Only recognized public-bucket URLs with an actual object are rewritten.
-- External HTTPS images and missing legacy objects are not fetched or copied.
update public.competitions c
set image_path = o.name
from storage.objects o
where o.bucket_id = 'competition-posters'
  and c.image_path ~ '^https://[^/]+/storage/v1/object/public/competition-posters/'
  and split_part(split_part(
    split_part(c.image_path, '/storage/v1/object/public/competition-posters/', 2),
    '?', 1), '#', 1) = o.name;

insert into public.competition_poster_bindings (object_path, competition_id)
select c.image_path, c.id
from public.competitions c
join storage.objects o on o.bucket_id = 'competition-posters' and o.name = c.image_path
on conflict do nothing;

alter table public.competitions add constraint competitions_private_poster_uploaded check (
  visibility = 'public' or image_path is null
  or image_path ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpe?g|png|webp|gif)$'
);

create or replace function public.can_read_competition_poster(p_object_path text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select (select auth.uid()) is not null and (
    exists (
      select 1 from public.competition_poster_bindings b
      join public.competitions c on c.id = b.competition_id and c.image_path = b.object_path
      where b.object_path = p_object_path and public.can_view_competition(c.id)
    )
    or (
      split_part(p_object_path, '/', 1) = (select auth.uid())::text
      and not exists (
        select 1 from public.competition_poster_bindings b where b.object_path = p_object_path
      )
    )
  );
$$;
revoke all on function public.can_read_competition_poster(text) from public, anon, authenticated;
grant execute on function public.can_read_competition_poster(text) to authenticated;

-- A definer is required because bindings deliberately have no app-role SELECT.
create or replace function public.can_delete_competition_poster(p_object_path text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select (select auth.uid()) is not null
    and split_part(p_object_path, '/', 1) = (select auth.uid())::text
    and not exists (
      select 1 from public.competition_poster_bindings b where b.object_path = p_object_path
    );
$$;
revoke all on function public.can_delete_competition_poster(text) from public, anon, authenticated;
grant execute on function public.can_delete_competition_poster(text) to authenticated;

drop policy "Public can view competition posters" on storage.objects;
drop policy "Authenticated users can upload own posters" on storage.objects;
drop policy "Users can delete own posters" on storage.objects;
create policy "Visible competition posters and owned drafts can be read"
  on storage.objects for select to authenticated
  using (bucket_id = 'competition-posters' and public.can_read_competition_poster(name));
create policy "Authenticated users can upload own poster drafts"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'competition-posters'
    and split_part(name, '/', 1) = (select auth.uid())::text
    and name ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpe?g|png|webp|gif)$'
    -- Reusing a deleted, historically bound name is not a new draft.
    and public.can_delete_competition_poster(name)
  );
create policy "Users can delete only unbound poster drafts"
  on storage.objects for delete to authenticated
  using (bucket_id = 'competition-posters' and public.can_delete_competition_poster(name));
-- There is intentionally no authenticated UPDATE policy (including upserts).

-- Extend BOTH existing RPCs through their fixed-column parent INSERT/UPDATE.
-- There is no second callable mutation function or pre-poster RPC alias. This
-- trigger also protects direct maintenance writes unless explicitly trusted.
create or replace function public.bind_competition_poster()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_unchanged boolean := false;
  v_maintenance boolean;
begin
  if new.image_path is null then return new; end if;
  if new.image_path ~ '^https://[^[:space:]/?#]+([/?#][^[:space:]]*)?$' then
    if new.visibility <> 'public' then
      raise exception 'Unggah poster untuk kompetisi khusus tim atau hapus URL poster publik';
    end if;
    return new;
  end if;
  if new.image_path !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpe?g|png|webp|gif)$' then
    raise exception 'Poster harus berupa URL HTTPS atau berkas unggahan yang valid';
  end if;
  if tg_op = 'UPDATE' then v_unchanged := new.image_path = old.image_path; end if;
  v_maintenance := coalesce(
    (select auth.role()) = 'service_role'
    or ((select auth.uid()) is null and nullif((select auth.role()), '') is null
      and session_user in ('postgres', 'supabase_admin')
      and current_setting('role', true) in ('none', 'postgres', 'supabase_admin')),
    false
  );
  -- Serialize all checks and bindings for the object, including unchanged
  -- paths and public-to-private transitions. Two posts cannot race attachment.
  perform id from storage.objects
    where bucket_id = 'competition-posters' and name = new.image_path for update;
  if not found then raise exception 'Poster unggahan tidak ditemukan'; end if;
  if new.visibility = 'teams' and exists (
    select 1 from public.competition_poster_bindings
    where object_path = new.image_path and competition_id <> new.id
  ) then
    raise exception 'Poster digunakan kompetisi lain; unggah poster baru atau hapus poster';
  end if;
  if not v_maintenance and not coalesce(v_unchanged, false) then
    if (select auth.uid()) is null
      or split_part(new.image_path, '/', 1) <> (select auth.uid())::text then
      raise exception 'Poster baru harus merupakan unggahan Anda sendiri';
    end if;
    if exists (
      select 1 from public.competition_poster_bindings
      where object_path = new.image_path and competition_id <> new.id
    ) then
      raise exception 'Poster digunakan kompetisi lain; unggah poster baru atau hapus poster';
    end if;
  end if;
  -- Same-post historical reattachment is permitted only to its uploader;
  -- unchanged paths are usable by any authorized content editor. Service-role
  -- maintenance may retain/backfill legacy public duplicates, never app users.
  insert into public.competition_poster_bindings (object_path, competition_id)
    values (new.image_path, new.id) on conflict do nothing;
  return new;
end;
$$;
revoke all on function public.bind_competition_poster() from public, anon, authenticated;
create trigger trg_bind_competition_poster
  before insert or update of image_path, visibility on public.competitions
  for each row execute function public.bind_competition_poster();

-- Row locking serializes attachment against deletion too. RLS can have been
-- evaluated before a concurrent attachment commits; recheck bindings after the
-- DELETE has acquired its row lock, using this volatile trigger's fresh read.
create or replace function public.protect_bound_competition_poster_delete()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if old.bucket_id <> 'competition-posters' then return old; end if;
  if coalesce((select auth.role()) = 'service_role'
    or ((select auth.uid()) is null and nullif((select auth.role()), '') is null
      and session_user in ('postgres', 'supabase_admin')
      and current_setting('role', true) in ('none', 'postgres', 'supabase_admin')), false) then
    return old;
  end if;
  if (select auth.uid()) is null
    or split_part(old.name, '/', 1) <> (select auth.uid())::text
    or exists (select 1 from public.competition_poster_bindings where object_path = old.name) then
    raise exception 'Poster yang telah disimpan tidak dapat dihapus sebagai draf';
  end if;
  return old;
end;
$$;
revoke all on function public.protect_bound_competition_poster_delete() from public, anon, authenticated;
create trigger trg_protect_bound_competition_poster_delete
  before delete on storage.objects for each row
  execute function public.protect_bound_competition_poster_delete();
