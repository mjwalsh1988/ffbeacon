# Investigation: round 5 leftover checks

Read on 2026-12-30, about 19:20 to 19:40 UTC. SELECT queries only. No source file or row was changed. One script was run, in its dry mode, after reading it.

Summary

1. Comparison tool, unavailable player: NEEDS WORK. Partly fixed on 2026-12-29. Fix below.
2. 2020 defender seasons: PASS. Expected, no backfill.
3. Week 18 kickoffs: PASS for now. Not stored yet; the daily odds job should store them by itself. Look on 2027-01-05.
4. Step 3.10 e: FAIL on 2026-12-28 only. The fix is live and the next two runs passed.
5. Step 3.13: PASS.
6. Step 3.18: PASS.
7. Step 3.23 reads: PASS except the one job failure of item 4. Live Stripe donations were not checked.
8. React error 418: PASS. None since 2026-12-28 02:46 UTC.

## 1. Comparison tool scoring for an unavailable player: NEEDS WORK

What was open: review-BUG-DEPTH-ROLE.md, finding 2. A player who is out is moved down his team's depth chart. The Opportunity row shows his status in place of a role, but still scores the slot.

What later commits fixed (d13f8598, START-SIT-UNCONFIRMED-STATUS): only the This week lens, and only while a player is pending (tagged, with a projection above zero, game not started). START-SIT-MISSED-WEEK and START-SIT-STARTED-GAMES do not touch this row.

What is still wrong, lib/breakdown/metrics.ts lines 350 to 354: share() and scalar() read depthRole with no look at the injury status.
- Dynasty (weight 0.03) and Win now (0.08): every unavailable player is still scored on the displaced slot, pending or not.
- This week (0.12): the same for a player who is out and not pending.
- So one cell can say "Listed as out" and carry the Best badge over another that also says "Listed as out".

How common: of the QB, RB, WR and TE players with a team, 117 are on IR, 84 Out, 5 PUP and 2 NA. All but one of those 208 have a depth chart slot.

Fix. An unavailable player has no role to score, the way an uncharted player has none. Same rule in every lens.

lib/breakdown/metrics.ts, above METRICS:

```ts
/**
 * The role to score. Null for a player who is not playing: his absence moved
 * him down the chart, so the slot is not his role, and Health already counts it.
 */
const scoredRole = (side: MetricSide) =>
  notPlayingWords(side.player.injuryStatus) ? null : side.player.depthRole;
```

In the "opportunity" metric, replace share and scalar:

```ts
share: (a, b, lens) =>
  anyUnconfirmed([a, b], lens)
    ? null
    : shareHigh(roleWeight(scoredRole(a)), roleWeight(scoredRole(b))),
scalar: (s, lens) => (unconfirmed(s, lens) ? null : roleWeight(scoredRole(s))),
```

Leave display, note, leftOut and weights as they are. No visitor-facing sentence changes. notPlayingWords covers Out, IR, PUP, NA, DNR, Sus and COV. Questionable and Doubtful keep their role.

Effect: in a pair with an unavailable player the row is not scored and its weight is shared among the rest. In a group of three or more, that player has no Opportunity score and the others are still compared with each other, as already happens for an uncharted player. computeEdge and computeGroupEdge need no change. lib/beacon-breakdown.ts has no unstable_cache, so no key to change there.

Tests:
- lib/breakdown/edge.test.ts line 729, "still scores both rows for a player who is not pending", asserts the old behavior (Tagged is Out). Change it: health is still scored, opportunity is not, and its row has share null and weight 0.
- lib/breakdown/metrics.test.ts, "the depth chart slot": for each of Out, IR, PUP, NA, DNR, Sus and COV, scalar is null and share against a healthy player is null, in all three lenses. For Questionable, Doubtful and no status in win-now, scalar equals roleWeight of the role.
- A group test: two healthy players and one on IR. The healthy two hold an opportunity contribution, the IR player holds none, and nobody unavailable is Best on it.
- Run: npx vitest run lib/breakdown app/tools/who-should-i-start components/player-profile/depth-role.test.tsx

OWNER QUESTION, maybe: this changes comparison scores slightly. The review said it needs the owner's approval and the handoff says "left for the owner later". I found no entry for it in open-owner-decisions.md (searched for depth chart, depth slot, unavailable player and comparison tool). In plain words: when a player is out, should the comparison stop counting his spot on the depth chart? Choices: yes, or leave it. My pick is yes. It matches the owner's 2026-12-29 decision to leave Opportunity out of This week for an unconfirmed player.

## 2. The 2020 defender seasons row count: PASS, expected

Table: player_idp_seasons. It has one row per player, season and season type. The 2020 preseason was canceled, so 2020 has no "pre" rows. That is the whole gap.

Rows by season: regular, post, pre, total
- 2020: 1,015, 283, 0, total 1,298
- 2021: 1,073, 305, 1,095, total 2,473
- 2022: 991, 282, 1,130, total 2,403
- 2023: 984, 297, 1,229, total 2,510
- 2024: 1,001, 283, 1,184, total 2,468
- 2025: 1,001, 293, 1,188, total 2,482
- 2026: 954, 0, 1,138, total 2,092 (season in progress)

Regular season player games agree too: 9,931 over 17 weeks in 2020 (584 a week) against 10,317 over 18 weeks in 2022 (573 a week). player_stats has 64 rows marked 2020 "pre" (32 each in weeks 3 and 4), with no tackles and no defensive snaps, so they make no defender season.

Nothing to backfill.

## 3. Week 18 kickoffs: PASS for now, one look needed on 2027-01-05

Stored now: all 16 week 18 rows in nfl_game_odds have kickoff_at 2027-01-10 05:00 UTC, which is midnight Eastern on Sunday. None has a betting total. Rows were refreshed on 2026-12-30 at 13:15 UTC. No other 2026 regular season week has a midnight kickoff.

Why: the source has not set the times. The one stored payload I opened (NYJ at BUF) says "timeValid": false, "1/10 - TBD" and "Flex Game: 1/9 or 1/10".

Which job stores them: /api/cron/sync-nfl-odds, daily at 13:15 UTC (lib/sync-nfl-odds.ts). It asks for the current week and the next two. Week 18 is already in its window and was rewritten on December 28, 29 and 30.

Will it run in time: yes, if the source publishes the times when expected. The last week 17 game is Monday 2027-01-04 at 8:15 PM Eastern. Runs on January 5, 6, 7, 8 and 9 all come before the first possible Saturday kickoff. The job judges "already kicked off" by the time the source sends, not by our stored one, so it can replace the placeholder even after midnight Sunday.

If the placeholder stayed: from 05:00 UTC on Sunday 2027-01-10 all 32 teams count as started.
- lib/projection-run-window.ts line 63 (loadKickedOffTeams) and lib/build-beacon-projections.ts lines 731 and 828 compare the raw time. They do not use kickoffMs from lib/kickoff.ts, which reads midnight Eastern as "no time stated".
- Every Sunday run would then keep the Saturday night projections, so late inactives would not show.
- Any Saturday game would be unprotected during play, because the placeholder is later than the game.

What to do: on 2027-01-05 after 13:15 UTC, and again on January 6 if needed, run:

```sql
select to_char(kickoff_at at time zone 'America/New_York','Dy YYYY-MM-DD HH24:MI') et, count(*)
from nfl_game_odds where season=2026 and season_type='regular' and week=18 group by 1 order by 1;
```

It must show no 00:00 row by January 8. If it does, run npm run sync:odds and read the query again.

No code change is recommended before then. Treating midnight as "no time" in the two projection jobs would swap a freeze for no protection at all: a player hurt mid-game could be rewritten as out.

## 4. Step 3.10 e, the nightly stats job: FAIL on one day, fixed since

sync-sleeper-stats in cron_runs, 09:00 UTC:
- 2026-12-27: success, 147 s
- 2026-12-28: error, 154 s. "Failed steps: projectionAccuracy: not started: the run was out of time"
- 2026-12-29: success, 134 s
- 2026-12-30: success, 72 s

Cause: the positional finishes step took 104 s on December 28. The fix is STATS-CRON-FINISHES-SPEED in d13f8598 (committed 2026-12-29 23:57 UTC). On December 30 that step took 12 s. The missed grading was made up by the next run: every player_projection_accuracy row is dated 2026-12-30 09:01:40 UTC.

finished_projection_seasons is unchanged and matches the runbook: 2020 1,785; 2021 1,651; 2022 1,668; 2023 1,417; 2024 2,152; 2025 2,060. All were saved at 2026-12-26 22:09:10 UTC.

No further fix needed.

## 5. Step 3.13, stored league chat keys: PASS

At 2026-12-30 19:24 UTC: leagues 0, draft cache (league_metadata) 0, league_drafts 0, draft cache (metadata) 0. Leagues were being synced in the same minute, so new saves do not bring the keys back. The draft cache was last written on 2026-12-28.

## 6. Step 3.18, Signal Scout counters: PASS

8 rows in total, to_delete 0. The oldest game date is 2026-12-24.

## 7. Step 3.23, the parts that are reads: PASS, apart from item 4

Scheduled jobs, 2026-12-27 to 2026-12-29:
- One failure: sync-sleeper-stats on December 28 (item 4). No other run has status error, a filled failedSteps list or ok false, up to the time of reading on December 30.
- "skipped" runs are normal: beacon-reference-rebuild (references are under 30 days old) and sync-nfl-weather on December 29 and 30 (no game in the next 24 hours).
- long-shot-history is monthly. It last ran on December 1 with success and is next due on January 1.
- The new Friday and Saturday game-day runs (GAME-DAY-SYNC-FRI-SAT) have not come due yet.

Waiver boards, Tuesday 2026-12-29 10:00 UTC: pass.
- waiver_wire_boards holds 24 rows for 2026 week 17, saved from 10:02:12 to 10:02:20 UTC.
- The job's own figure was cut from the log ("[omitted: 61 bytes]"), so I did not read the zeros directly. They follow from the code: any deferred, incomplete or failed board adds a waiverBoards entry to failedSteps, and that list is empty. The expected result with 24 and three zeros is also exactly 61 bytes.

Plain network addresses: 0 and 0. Both tables were empty when read. The 10:00 UTC job deletes rows older than 24 hours, so this shows no old address is left. It does not show a new hashed row. The code passes only the hash (lib/on-the-clock/ip-key.ts).

League capture: pass. The five newest capture_attempted_at values are from 19:23:14 to 19:24:23 UTC on December 30. capture_error is null on all five. Four completed within about a second; the fifth attempt had started less than a second before the read.

Donation receipts: npm run donate:receipts -- --dry lists 0. I read the script first: with --dry it writes and sends nothing. Its output:
- "No recorded donation is waiting for a receipt."
- "Stripe key mode: test or missing. Live donations are NOT checked by this run."
- "Every paid donation from the last 30 days has a row."

donation_receipts has no rows at all. Because the local key is a test key, the last line says nothing about live donations. DASHBOARD STEP, optional: in Stripe live mode, look for a paid donation in the last 30 days. If there is one, its webhook did not record it.

## 8. React error 418: PASS, stopped

418 rows by UTC day: December 24, 8; 25, 17; 26, 10; 27, 17; 28, 1; 29, 0; 30, 0 (to 19:30 UTC).

The last one was 2026-12-28 02:46:38 UTC on /waiver-wire/week-17. It came from the deployment that had the first fix only. The second fix (2254178b) was committed at 03:07:25 UTC, and nothing has been reported since, about 64 hours.

All rows since 2026-12-27 22:00 UTC, by day and family:
- December 27: 418, 4. "Script error." (marked as noise), 3. "@context" TypeError, 1.
- December 28: 418, 1. "Script error." (noise), 14. ChunkLoadError for chunk 4953, 7. "missing ) after argument list", 7. "@context" TypeError, 1.
- December 29: "@context" TypeError, 5.
- December 30: "@context" TypeError, 2. "Error in input stream" (Firefox, one league page), 1.

The other families:
- "@context" (9 rows): Safari on a Mac in the 8 rows I opened. Our code has no such call, and the stack is a script run in the page itself, so it is probably a browser add-on or Safari feature reading our structured data. It is not marked as noise.
- Chunk 4953 and "missing )" (7 each): always as a pair, on player pages, all from one browser string (Chrome 158 on Windows, 1920 wide), across four deployments. The last was 2026-12-28 04:07 UTC. One visitor or a scraper with a damaged copy of that file is the likely cause; not proven.
