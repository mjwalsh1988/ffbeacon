-- Positional finishes: the defender ranking reads player_stats once.
--
-- Access matrix: unchanged. No table is created. player_positional_finishes
-- keeps its policies (public SELECT, service-role writes) and
-- rebuild_positional_finishes stays service_role only.
--
-- 0410 added the rule for defender games with no snap counts and read the
-- defender rows twice to do it, taking the team out of the metadata jsonb each
-- time. The nightly step went from about 20 seconds to between 75 and 104, and
-- on 2026-12-28 that left no time to start the last step of the stats run.
--
-- The rules and the output are the same as 0410. The defender rows are now read
-- once, into defender_games, and both the games with snap counts and the totals
-- come from it.
--
-- A team's game is identified by the opponent column in place of
-- metadata ->> 'team'. Checked on 2026-12-29 over every regular-season defender
-- row, 2020 to 2026: neither is ever null, and within a season and week each
-- team has one opponent and each opponent one team.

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

  -- The one read of the defender rows. Materialized so it is never inlined into
  -- its two readers and run twice.
  with defender_games as materialized (
    select
      ps.player_id,
      ps.season,
      ps.week,
      ps.opponent,
      p.position,
      ps.def_snp is not null as has_snaps,
      ps.gp > 0
        and num_nonnulls(
          ps.idp_tkl, ps.idp_tkl_solo, ps.idp_tkl_ast, ps.idp_tkl_loss,
          ps.idp_sack, ps.idp_sack_yd, ps.idp_qb_hit, ps.idp_int,
          ps.idp_int_ret_yd, ps.idp_pass_def, ps.idp_pass_def_3p, ps.idp_ff,
          ps.idp_fum_rec, ps.idp_fum_ret_yd, ps.idp_def_td, ps.idp_safe,
          ps.idp_blk_kick, ps.bonus_tkl_10p, ps.bonus_sack_2p
        ) > 0 as played_with_stat,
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
        + 6 * coalesce(ps.idp_def_td, 0) as pts
    from public.player_stats ps
    join public.players p on p.id = ps.player_id
    where ps.season_type = 'regular'
      and p.position in ('DL', 'LB', 'DB')
  ),
  games_with_snaps as (
    select distinct g.season, g.week, g.opponent
    from defender_games g
    where g.has_snaps
      and g.opponent is not null
    union all
    -- The cancelled 2022 week 17 Bills at Bengals game: never count it. Each
    -- team is the other's opponent, so the pair covers both sides.
    select 2022, 17, x.opponent from (values ('BUF'), ('CIN')) as x(opponent)
  ),
  idp_totals as (
    select
      g.player_id,
      g.season,
      g.position,
      sum(g.pts) as pts
    from defender_games g
    where g.has_snaps
      or (
        g.played_with_stat
        and g.opponent is not null
        and (g.season, g.week, g.opponent) not in (
          select f.season, f.week, f.opponent from games_with_snaps f
        )
      )
    group by g.player_id, g.season, g.position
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
