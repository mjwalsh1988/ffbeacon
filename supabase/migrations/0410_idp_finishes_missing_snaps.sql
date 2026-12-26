-- Defender finishes count a team game that arrived with no snap counts.
--
-- Access matrix: unchanged. player_positional_finishes keeps its policies
-- (public SELECT, service-role writes) and rebuild_positional_finishes stays
-- service_role only.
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
