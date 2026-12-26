-- Positional finishes: defender games with no snap counts are counted, and an
-- offensive player who never played in a season has no finish for it.
--
-- Access matrix: unchanged. player_positional_finishes keeps its policies
-- (public SELECT, service-role writes), rebuild_positional_finishes stays
-- service_role only, and get_player_positional_finishes keeps security invoker
-- and execute for anon and authenticated.
--
-- The source writes a row for an inactive player too. In the offensive ranking
-- a player needs at least one regular-season row with gp > 0 in the season. It
-- is a having, not a where, so a player who did play keeps the points of a row
-- that has points and gp 0.
--
-- Sleeper sent most of 2025 week 18 with tackles and sacks but no def_snp, and
-- the defender ranking required def_snp. A week now also counts when no
-- defender on that team has a count for that game, the player appeared (gp > 0)
-- and he has an IDP stat. The same rule is in lib/idp/seasons.ts.
--
-- One exception: 2022 week 17, Bills at Bengals. The game was abandoned in the
-- first quarter and cancelled, so it is not a game played. It has no snap counts,
-- so both teams are listed below as if they had them.

create or replace function public.rebuild_positional_finishes()
returns integer
language plpgsql
security definer
set search_path to 'public'
set statement_timeout to '300s'
as $$
declare
  n integer;
  m integer;
begin
  -- Its own statement, NOT a CTE arm (0171 DEFECT 1).
  -- `where true` is required by safeupdate on the PostgREST connection.
  delete from public.player_positional_finishes where true;

  with season_totals as (
    select
      ps.player_id,
      ps.season,
      p.position,
      k.scoring,
      sum(
        coalesce(
          case k.scoring
            when 'pts_ppr' then ps.pts_ppr
            when 'pts_half_ppr' then ps.pts_half_ppr
            else ps.pts_std
          end,
          0
        )
      ) as pts
    from public.player_stats ps
    join public.players p on p.id = ps.player_id
    cross join (values ('pts_ppr'), ('pts_half_ppr'), ('pts_std')) as k(scoring)
    where ps.season_type = 'regular'
      and p.position in ('QB', 'RB', 'WR', 'TE', 'K', 'DEF')
    group by ps.player_id, ps.season, p.position, k.scoring
    having bool_or(ps.gp > 0)
  ),
  ranked as (
    select
      season,
      scoring,
      position,
      player_id,
      pts,
      rank() over (partition by season, scoring, position order by pts desc) as finish,
      count(*) over (partition by season, scoring, position) as players_ranked
    from season_totals
  )
  insert into public.player_positional_finishes
    (player_id, season, scoring, position, finish, total_points, players_ranked, computed_at)
  select player_id, season, scoring, position, finish, pts, players_ranked, now()
  from ranked;

  get diagnostics n = row_count;

  with team_games_with_snaps as (
    select distinct ps.season, ps.week, ps.metadata ->> 'team' as team
    from public.player_stats ps
    join public.players p on p.id = ps.player_id
    where ps.season_type = 'regular'
      and p.position in ('DL', 'LB', 'DB')
      and ps.def_snp is not null
      and ps.metadata ->> 'team' is not null
    union all
    -- The cancelled 2022 week 17 Bills at Bengals game: never count it.
    select 2022, 17, x.team from (values ('BUF'), ('CIN')) as x(team)
  ),
  idp_totals as (
    select
      ps.player_id,
      ps.season,
      p.position,
      sum(
        2 * coalesce(ps.idp_tkl_solo, 0)
        + 1 * coalesce(ps.idp_tkl_ast, 0)
        + 2 * coalesce(ps.idp_tkl_loss, 0)
        + 6 * coalesce(ps.idp_sack, 0)
        + 1 * coalesce(ps.idp_qb_hit, 0)
        + 3 * coalesce(ps.idp_pass_def, 0)
        + 3 * coalesce(ps.idp_ff, 0)
        + 3 * coalesce(ps.idp_fum_rec, 0)
        + 3 * coalesce(ps.idp_safe, 0)
        + 3 * coalesce(ps.idp_blk_kick, 0)
        + 6 * coalesce(ps.idp_int, 0)
        + 6 * coalesce(ps.idp_def_td, 0)
      ) as pts
    from public.player_stats ps
    join public.players p on p.id = ps.player_id
    where ps.season_type = 'regular'
      and p.position in ('DL', 'LB', 'DB')
      and (
        ps.def_snp is not null
        or (
          ps.gp > 0
          and num_nonnulls(
            ps.idp_tkl, ps.idp_tkl_solo, ps.idp_tkl_ast, ps.idp_tkl_loss,
            ps.idp_sack, ps.idp_sack_yd, ps.idp_qb_hit, ps.idp_int,
            ps.idp_int_ret_yd, ps.idp_pass_def, ps.idp_pass_def_3p, ps.idp_ff,
            ps.idp_fum_rec, ps.idp_fum_ret_yd, ps.idp_def_td, ps.idp_safe,
            ps.idp_blk_kick, ps.bonus_tkl_10p, ps.bonus_sack_2p
          ) > 0
          and ps.metadata ->> 'team' is not null
          and (ps.season, ps.week, ps.metadata ->> 'team') not in (
            select f.season, f.week, f.team from team_games_with_snaps f
          )
        )
      )
    group by ps.player_id, ps.season, p.position
  ),
  idp_ranked as (
    select
      season,
      position,
      player_id,
      pts,
      rank() over (partition by season, position order by pts desc) as finish,
      count(*) over (partition by season, position) as players_ranked
    from idp_totals
  )
  insert into public.player_positional_finishes
    (player_id, season, scoring, position, finish, total_points, players_ranked, computed_at)
  select player_id, season, 'idp123', position, finish, pts, players_ranked, now()
  from idp_ranked;

  get diagnostics m = row_count;
  return n + m;
end;
$$;

revoke execute on function public.rebuild_positional_finishes()
  from public, anon, authenticated;
grant execute on function public.rebuild_positional_finishes() to service_role;

-- The live parity check of the offensive ranking, with the same rule. The body
-- is otherwise 0298's.
create or replace function public.get_player_positional_finishes(
  p_player_id uuid,
  p_seasons integer[] default null
)
returns table (
  season integer,
  scoring text,
  finish integer,
  total_points numeric,
  players_ranked integer
)
language sql
stable
security invoker
set search_path = public
as $$
  with target as (
    select position from public.players
    where id = p_player_id
      and position in ('QB', 'RB', 'WR', 'TE', 'K', 'DEF')
  ),
  keys(scoring) as (
    values ('pts_ppr'), ('pts_half_ppr'), ('pts_std')
  ),
  season_totals as (
    select
      ps.player_id,
      ps.season,
      k.scoring,
      sum(
        coalesce(
          nullif(ps.metadata -> 'stats' ->> k.scoring, '')::numeric,
          nullif(ps.metadata ->> k.scoring, '')::numeric,
          0
        )
      ) as pts
    from public.player_stats ps
    join public.players p on p.id = ps.player_id
    cross join keys k
    where p.position = (select position from target)
      and ps.season_type = 'regular'
      and (p_seasons is null or ps.season = any (p_seasons))
    group by ps.player_id, ps.season, k.scoring
    having bool_or(ps.gp > 0)
  ),
  ranked as (
    select
      st.season,
      st.scoring,
      st.player_id,
      st.pts,
      rank() over (partition by st.season, st.scoring order by st.pts desc) as finish,
      count(*) over (partition by st.season, st.scoring) as players_ranked
    from season_totals st
  )
  select
    r.season,
    r.scoring,
    r.finish::integer,
    r.pts,
    r.players_ranked::integer
  from ranked r
  where r.player_id = p_player_id
  order by r.season desc, r.scoring;
$$;

grant execute on function public.get_player_positional_finishes(uuid, integer[])
  to anon, authenticated;
