-- Migration 0428: the newest stored price of every draft pick from one source.
--
-- The nightly values job (lib/beacon/latest-picks.ts) needs one row a pick. It
-- used to download the whole price history, 21,312 rows on 2026-12-26, to keep
-- 144 of them. This function returns those 144 and nothing else changes: a pick
-- the source has stopped listing still comes back with its last price.
--
-- Access matrix
--   latest_draft_pick_values(text, uuid[])
--     anon           : none
--     authenticated  : none
--     service_role   : EXECUTE (the values job)
--   It runs as the caller, so it can read no more than the caller can.
--   draft_pick_values itself is unchanged.
--
-- Additive. Safe before or after the code deploys: without it the job reads the
-- history as before and publishes the same prices.

create or replace function public.latest_draft_pick_values(
  p_source text,
  p_format_ids uuid[]
)
returns setof public.draft_pick_values
language sql
stable
security invoker
set search_path = ''
as $function$
  select distinct on (v.season, v.round, v.pick_position, v.format_config_id) v.*
  from public.draft_pick_values v
  where v.source = p_source
    and v.format_config_id = any (p_format_ids)
  order by v.season, v.round, v.pick_position, v.format_config_id, v.captured_at desc;
$function$;

-- Supabase keeps a named grant unless each role is revoked by name.
revoke execute on function public.latest_draft_pick_values(text, uuid[])
  from public, anon, authenticated;
grant execute on function public.latest_draft_pick_values(text, uuid[]) to service_role;

comment on function public.latest_draft_pick_values(text, uuid[]) is
  'The newest stored price of each draft pick for one source and a set of formats, whatever its age. Service role only.';
