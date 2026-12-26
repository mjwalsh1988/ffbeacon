Issue 8: code is built and tested, with review findings applied. The database half is NOT applied, so it is not finished until migration 0410 is applied and the two rebuilds are run. The owner note says the build agent applies the database change; I did not, as instructed.

WHAT IT WAS
Defender games counted only rows with def_snp. Most of 2025 week 18 has tackles and sacks but no snap counts.

WHAT I CHECKED
- Sleeper (read-only GET of 2025 week 18 regular): 73 rows with def_snp, the same number we store. Only SF, TB, SEA and CAR have counts; the other 28 teams have none. So a re-import would bring nothing. I did not re-import and did not add a one-week backfill option. The counting rule changes instead, as the owner note allows.
- The rule is limited to a team game where no defender has def_snp. In those games a row counts when gp > 0, it has any IDP stat and it has a team. Special-teams-only rows in games that do have counts are still excluded.
- The cancelled 2022 week 17 Bills at Bengals game is excluded from the rule.
- Regular-season rows added (read-only, before the exclusion): 2025 week 18, 487 rows and 4,032 default-scoring points. 2020 week 17, 31 rows. 2026 week 16, 32 rows. The 13 rows in 2022 week 17 are the cancelled game and are now excluded.
- Preseason has many such team games too, and postseason 2023 has two. The season builder applies the rule to every season type. Finishes are regular season only.
- 2026 week 16 is the current week, so its counts may not have arrived. Once they do, the next rebuild drops any special-teams-only rows again.
- Read time: one week of the builder query took 0.4 s. The review ran the whole new function in a rolled-back transaction: 21.9 s, under its 300 s timeout.

FILES CHANGED (all under C:\Users\mjwal\OneDrive\Desktop\ffbeacon)
- supabase\migrations\0410_idp_finishes_missing_snaps.sql: new, not applied.
- lib\idp\seasons.ts and seasons.test.ts: the rule, the cancelled game exclusion, exported hasIdpStat.
- lib\calculate-idp-seasons.ts: reads rows with def_snp or gp > 0, and selects week, gp and the row's team.
- lib\player-profile\defender.ts and defender.test.ts: game log statuses for games with no counts, and for a failed check.
- lib\player-profile-cache.ts: defender profile key v2, comment fixed, and a result built on a failed read is not cached.
- components\player-profile\defender-scoring.tsx and defender-scoring.test.tsx: the new words.
- lib\idp\rankings.ts (cache v2), lib\faab\manual-defenders.ts (v3), lib\guides\idp-seasons.ts (v5): cache key bumps only.
- lib\sync-sleeper-stats.ts and its test: the missing snap count warning from the first pass. These now also hold another task's playoff change, and I did not edit them in this pass.

REVIEW FINDINGS
- 1: applied in the SQL and TypeScript, with comments and a test.
- 2: applied. A dressed player with no IDP stat in a game with no counts reads "No snap count" and is left out of the season count.
- 3: cache keys bumped and comment fixed. Release order is below.
- 4: used the review's second option. The first (let the error through) would replace the whole player page with the site error page, because the only boundary there is app\error.tsx. Instead the week reads "Snap count unavailable", and the cached wrapper throws the result past the cache and catches it, so it is served but not stored.
- 5: applied ("No count" in the career table).
- 6: accepted as built.
- 7: component test added for the changed cells and the new words.

VISITOR-FACING WORDS
- "No count": snap share unknown, in the game log and the career table (was "-").
- "No snap count": new game log status.
- "Snap count unavailable": new game log status, only when the check fails.

BEHAVIOR THE OWNER WILL SEE
- After the SQL and rebuilds: 2025 defender totals, games, points per game and finishes change, with smaller changes in 2020 and 2026.
- The "G 20+" column and average snap share still leave the no-count games out, because the snap numbers do not exist.

DEVIATIONS
- The sync warning is per team with no counts at all, not a "far fewer rows than usual" threshold.
- I did not edit progress.md and did not run review sub-agents.

RELEASE ORDER (from the review)
1. Apply supabase\migrations\0410_idp_finishes_missing_snaps.sql. Safe while the old code is live.
2. npm run calculate:finishes
3. npm run calculate:idp-seasons -- --all, from this working tree (this also does what issue 491 asks).
4. Deploy.
Do not leave a night (09:00 UTC job) between step 3 and step 4, or the old code rewrites the current season under the old rule.

Conflict to watch: issue 86 rewrites the same function. If 0410 is still unapplied when 86 is built, put that change in 0410; otherwise start a new migration from the full 0410 body. The review gives the exact having line.

Count select for the rows the change adds (expect 2020 week 17: 31, 2025 week 18: 487, 2026 week 16: 32 or whatever this week holds; nothing for 2022):

with fed as materialized (
  select distinct ps.season, ps.week, ps.metadata->>'team' as team
  from player_stats ps join players p on p.id = ps.player_id
  where ps.season_type = 'regular' and p.position in ('DL','LB','DB')
    and ps.def_snp is not null and ps.metadata->>'team' is not null
  union all
  select 2022, 17, x.team from (values ('BUF'), ('CIN')) as x(team)
)
select ps.season, ps.week, count(*) as rows_gained
from player_stats ps join players p on p.id = ps.player_id
where ps.season_type = 'regular' and p.position in ('DL','LB','DB')
  and ps.def_snp is null and ps.gp > 0
  and num_nonnulls(ps.idp_tkl, ps.idp_tkl_solo, ps.idp_tkl_ast, ps.idp_tkl_loss, ps.idp_sack, ps.idp_sack_yd, ps.idp_qb_hit, ps.idp_int, ps.idp_int_ret_yd, ps.idp_pass_def, ps.idp_pass_def_3p, ps.idp_ff, ps.idp_fum_rec, ps.idp_fum_ret_yd, ps.idp_def_td, ps.idp_safe, ps.idp_blk_kick, ps.bonus_tkl_10p, ps.bonus_sack_2p) > 0
  and ps.metadata->>'team' is not null
  and not exists (select 1 from fed f where f.season = ps.season and f.week = ps.week and f.team = ps.metadata->>'team')
group by 1, 2 order by 1, 2;

RELATED, NOT FIXED
- The other "-" placeholders in the defender game log (opponent, projection, difference) are still not words.

CHECKS
- vitest on lib/idp, lib/player-profile, components/player-profile, lib/faab, lib/guides: 55 files, 736 tests passed. The sync test was not rerun in this pass.
- npm run typecheck: clean.
- eslint on my 11 files: clean.
- The CTE with the cancelled game exclusion was run read-only and returns the BUF and CIN rows. The whole 0410 function with the exclusion has not been executed.
- verify:idp-invariant: not run, no League Pulse loader or engine touched.
- Nothing checked in a browser. Nothing committed. No database writes.

SECOND REVIEW (findings 1, 2 and 3 applied)
- lib\player-profile-cache.ts: positional finishes cache key now has v2.
- lib\ranking-boards\seed.ts: defender seed cache key v2 to v3.
- lib\player-profile-cache.test.ts (new): a failed snap count check is served and not stored; another error reaches the caller.
- Tests: the earlier folders plus lib/ranking-boards and the new file, 62 files and 814 tests passed. eslint on these three files: clean.
- npm run typecheck failed in two files I did not touch: app/tools/custom-rankings/board-changed-choice.test.tsx (cannot find @testing-library/react) and lib/league-signal-check.ts (ValueResolver is not exported by lib/signal-check/types). No errors in my files.
- No commit and no database writes.
