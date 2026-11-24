-- =============================================================================
-- Compe-In — Forward Migration 025: Bootcamp Category
-- Allows bootcamps and training programs (e.g. DBS Foundation AI Camp) to be
-- tracked alongside competitions.
-- =============================================================================

alter table public.competitions
  drop constraint if exists competitions_category_check;

alter table public.competitions
  add constraint competitions_category_check check (category in (
    'hackathon', 'ctf', 'business_case', 'ui_ux', 'data_science', 'bootcamp', 'other'
  ));
