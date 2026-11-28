-- Migration 0382: record_league_view_refusal takes a batched count
--
-- Why
--   Migration 0381 shipped record_league_view_refusal(p_reason, p_audience,
--   p_sleeper_league_id), which adds 1 to a counter row. The league page called
--   it once per refused request, so a crawl that hit a cap all day cost one
--   database write per refused request, exactly when the site is under the
--   most load. The app now buffers refusals in memory and sends one call that
--   carries a count.
--
-- What changes
--   The three-argument function is dropped and replaced by a four-argument one
--   with p_count integer default 1. The body is the same as in 0381 except that
--   it adds p_count where it added 1. p_count is clamped first: null or less
--   than 1 becomes 1, more than 100000 becomes 100000.
--
--   The old signature is dropped, not kept beside the new one. Two functions
--   with this name would make a PostgREST call with three named arguments
--   ambiguous.
--
-- Access (unchanged)
--   record_league_view_refusal: EXECUTE for service_role only. Revoked from
--   public, anon and authenticated BY NAME, because a bare revoke from public
--   leaves Supabase's own grants to anon and authenticated in place. No table
--   or policy changes here.
--
-- Rollback note (no down migration ships):
--   drop function if exists public.record_league_view_refusal(text, text, text, integer);
--   then recreate the three-argument function from 0381.

drop function if exists public.record_league_view_refusal(text, text, text);

create or replace function public.record_league_view_refusal(
  p_reason text,
  p_audience text,
  p_sleeper_league_id text,
  p_count integer default 1
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bucket timestamptz := date_trunc('hour', now());
  v_league text := p_sleeper_league_id;
  -- Null or less than 1 becomes 1, more than 100000 becomes 100000.
  v_count integer := least(greatest(coalesce(p_count, 1), 1), 100000);
begin
  -- An unknown reason or audience is dropped, not raised: the caller is a page
  -- that has already refused a reader and has nothing to do with an error.
  if p_reason is null or p_reason not in ('member', 'address', 'league', 'site') then
    return;
  end if;
  if p_audience is null or p_audience not in ('anonymous', 'member') then
    return;
  end if;

  -- The league id comes from the address bar. Anything that is not a plain
  -- numeric id is counted under 'other', and so is a league beyond the 40
  -- already tracked for this hour and cap. Two requests racing past the count
  -- can add a row or two over 40, which costs nothing.
  if v_league is null or v_league !~ '^[0-9]{1,24}$' then
    v_league := 'other';
  elsif not exists (
    select 1
      from public.league_view_refusals r
     where r.hour_bucket = v_bucket
       and r.reason = p_reason
       and r.audience = p_audience
       and r.sleeper_league_id = v_league
  ) and (
    select count(*)
      from public.league_view_refusals r
     where r.hour_bucket = v_bucket
       and r.reason = p_reason
       and r.audience = p_audience
       and r.sleeper_league_id <> 'other'
  ) >= 40 then
    v_league := 'other';
  end if;

  insert into public.league_view_refusals as r
    (hour_bucket, reason, audience, sleeper_league_id, refusal_count)
  values (v_bucket, p_reason, p_audience, v_league, v_count)
  on conflict (hour_bucket, reason, audience, sleeper_league_id) do update
    set refusal_count = r.refusal_count + v_count;
end;
$$;

revoke all on function public.record_league_view_refusal(text, text, text, integer)
  from public, anon, authenticated;
grant execute on function public.record_league_view_refusal(text, text, text, integer)
  to service_role;

comment on function public.record_league_view_refusal(text, text, text, integer) is
  'Atomic upsert-and-add of a batched count of league view refusals to one counter for the current hour. p_count is clamped to 1 through 100000 (null or less than 1 counts as 1). Unknown reasons and audiences are ignored; a non-numeric league id, or a league past the 40 tracked per hour and cap, counts under other. service_role EXECUTE only.';
