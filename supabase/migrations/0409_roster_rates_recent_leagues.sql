-- Roster rates count only recently refreshed leagues (audit 9).
--
-- Access matrix (unchanged from 0292)
--   player_roster_rates: anon, authenticated SELECT; service_role ALL
--   refresh_player_roster_rates: execute by service_role only
--
-- Most leagues are only refreshed when somebody opens them, so a count over
-- every stored roster was mostly rosters over a month old. A season's rates now
-- come from the leagues refreshed (leagues.last_pulsed_at) within the narrowest
-- window that holds enough of them: 21, 45, 90 or 180 days, else every league.
-- "Enough" is 200 leagues, of which 75 are not dynasty. The second floor keeps
-- redraft_total above Long Shot's default of 50 (lib/long-shot/rates.ts).
-- The last step has no floor, so an offseason rebuild or a small season still
-- produces rates instead of an empty table.
--
-- window_days records the window used, so the pages can say it. NULL means no
-- age limit (and every row written before this migration).

alter table public.player_roster_rates
  add column window_days integer check (window_days > 0);

comment on column public.player_roster_rates.window_days is
  'Only leagues refreshed within this many days of computed_at were counted. NULL means no age limit.';

create or replace function public.refresh_player_roster_rates(p_season integer)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c_min_leagues constant integer := 200;
  c_min_redraft constant integer := 75;
  v_days integer;
  v_window integer;
  v_total integer;
  v_dynasty integer;
  v_redraft integer;
  v_written integer;
begin
  -- Every league of the season that has a roster with a player on it. A league
  -- row whose sync failed before the rosters landed would otherwise sit in the
  -- denominator and push every share down.
  create temporary table tmp_rr_all on commit drop as
  select
    l.id,
    l.last_pulsed_at,
    (coalesce(l.metadata -> 'settings' ->> 'type', '0') = '2') as is_dynasty
  from public.leagues l
  where l.season = p_season
    and exists (
      select 1 from public.rosters r
      where r.league_id = l.id
        and jsonb_array_length(coalesce(r.player_ids, '[]'::jsonb)) > 0
    );

  -- v_window stays null when no window holds enough leagues.
  foreach v_days in array array[21, 45, 90, 180] loop
    select count(*),
           count(*) filter (where not is_dynasty)
      into v_total, v_redraft
    from tmp_rr_all
    where last_pulsed_at >= now() - make_interval(days => v_days);

    if v_total >= c_min_leagues and v_redraft >= c_min_redraft then
      v_window := v_days;
      exit;
    end if;
  end loop;

  create temporary table tmp_rr_leagues on commit drop as
  select id, is_dynasty
  from tmp_rr_all
  where v_window is null
    or last_pulsed_at >= now() - make_interval(days => v_window);

  select count(*),
         count(*) filter (where is_dynasty),
         count(*) filter (where not is_dynasty)
    into v_total, v_dynasty, v_redraft
  from tmp_rr_leagues;

  -- Nothing synced for this season yet. Leave whatever is stored alone rather
  -- than replacing real counts with a table of zeroes: a zero here reads as
  -- "nobody rosters him", which is a claim, and we would not have made it.
  if v_total = 0 then
    return 0;
  end if;

  create temporary table tmp_rr_counts on commit drop as
  select
    pid.value as sleeper_player_id,
    count(distinct r.league_id) as leagues_rostered,
    count(distinct r.league_id) filter (where g.is_dynasty) as dynasty_rostered,
    count(distinct r.league_id) filter (where not g.is_dynasty) as redraft_rostered
  from public.rosters r
  join tmp_rr_leagues g on g.id = r.league_id
  cross join lateral jsonb_array_elements_text(coalesce(r.player_ids, '[]'::jsonb)) as pid
  -- Sleeper writes the string "0" into an empty roster slot. It is not a
  -- player, and counting it would produce one row rostered by every league.
  where pid.value <> '0' and pid.value <> ''
  group by pid.value;

  delete from public.player_roster_rates where season = p_season;

  insert into public.player_roster_rates (
    season, sleeper_player_id, player_id,
    leagues_rostered, leagues_total,
    dynasty_rostered, dynasty_total,
    redraft_rostered, redraft_total,
    window_days, computed_at
  )
  select
    p_season,
    c.sleeper_player_id,
    p.id,
    c.leagues_rostered, v_total,
    c.dynasty_rostered, v_dynasty,
    c.redraft_rostered, v_redraft,
    v_window, now()
  from tmp_rr_counts c
  left join public.players p
    on p.external_ids ->> 'sleeper' = c.sleeper_player_id;

  get diagnostics v_written = row_count;
  return v_written;
end;
$$;

revoke all on function public.refresh_player_roster_rates(integer) from public;
revoke all on function public.refresh_player_roster_rates(integer) from anon;
revoke all on function public.refresh_player_roster_rates(integer) from authenticated;
grant execute on function public.refresh_player_roster_rates(integer) to service_role;
