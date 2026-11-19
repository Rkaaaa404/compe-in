-- =============================================================================
-- 022: Fix "permission denied for table stages" in check_user_competition_stage
--
-- SELECT ... FOR SHARE on public.stages requires UPDATE privilege, which
-- authenticated does not have (only SELECT is granted on stages). Running the
-- trigger function as SECURITY DEFINER with fixed search_path preserves the
-- row-share concurrency check without exposing table-level UPDATE grants.
-- =============================================================================

create or replace function public.check_user_competition_stage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_stage_type text;
  v_exists boolean;
begin
  if new.registered_stage_id is not null then
    select type into v_stage_type
    from public.stages
    where id = new.registered_stage_id
      and competition_id = new.competition_id
    for share;

    if not found then
      raise exception 'Tahap registrasi tidak valid untuk kompetisi ini';
    end if;

    if v_stage_type <> 'registration' then
      raise exception 'Tahap yang dipilih harus bertipe registrasi';
    end if;
  end if;

  if new.current_stage_id is not null then
    select true into v_exists
    from public.stages
    where id = new.current_stage_id
      and competition_id = new.competition_id
    for share;

    if not found then
      raise exception 'Tahap saat ini tidak valid untuk kompetisi ini';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.check_user_competition_stage() from public;
