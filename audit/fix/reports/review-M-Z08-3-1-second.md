Second review: M-Z08-3-1 (issues 287, 128, 289, 126, 288, 127), the review fixes

Verdict: fix finding 1 before commit. Finding 2 is a small wording fix in the same area.
No Power Pulse figure moves and no version bump is needed.
Count: 0 high, 1 medium, 6 low.

## Findings

1. MEDIUM. A league with no playoffs is told its playoffs are under way (288, 128).
   lib/power-pulse/simulate.ts:187 (lastLeagueWeek), lib/trade-impact/load.ts:311-315,
   lib/trade-impact/evaluate.ts:734-741, lib/trade-finder-data.ts:394-453.
   Sleeper's playoff_week_start of 0 means no playoffs. loadLeague then fills in the
   default week 15 and sets hasPlayoffs false (lib/power-pulse/load.ts:344-346). FAAB
   honors hasPlayoffs (lib/faab/league-faab.ts:436, lib/faab/playoff-weights.ts:128). None
   of the new code reads it.
   Case: The Megalabowl (1402098876894175232), playoff start 0, all 12 rosters paired in
   week 16 and in week 18. In week 16 the page and Discord say "The regular season is over
   and the playoffs are under way". Rosters 3, 4, 5, 6, 10 and 12 are stored as "missed", so
   they are told "your team has no title left to play for" and get no weeks at all,
   although each has an opponent this week. The lineup window also stops at week 17, and in
   week 18 the page would say no games are left.
   23 stored 2026 leagues that are not Sleeper's chopped type have no playoff start. All
   have paired games in weeks 15 to 17. Many are named as guillotine or best ball leagues.
   The old sentence was also untrue for them, but the new one adds a false claim.
   Fix: pass hasPlayoffs through. When it is false, price the stored unplayed weeks from
   the current week, end the window at the last stored paired week, ignore the bracket
   status in seasonDone, and do not use the "playoffs" or "playoffs-out" causes. If the
   simulation still cannot run past week 14, say that and nothing about playoffs. Add a
   test. Power Pulse's own default for these leagues is a separate, older matter.

2. LOW. The missing lineup reason was corrected in one of three places.
   components/trade-ideas/trade-verdict.tsx:454 and 943 still print "No weekly projections
   in this league, so lineup impact is unavailable." The new tile at 383-393 says "No games
   are left in this league".
   Case: a league that ends in week 17, not yet marked complete, in NFL week 18. The new
   window rule leaves no lineup figure, so the reader gets both reasons in one panel, and
   the second is untrue. Fix: work the reason out once and use it in all three.

3. LOW. An eliminated team still gets a lineup figure. The window does not look at
   seasonDone, so mineLineup is filled, gaps.lineup is false, and the page can say "Your
   starting lineup gains 4.0 points a week" beside "no title left to play for". That figure
   also votes in the call. The new sentence "Your team has no title left to play for, so
   lineup impact is unavailable" can hardly ever show, because the window is only missing
   once the league is over, where "season-over" is chosen first. Predates the batch. Fix:
   set gaps.lineup for "playoffs-out", or drop the sentence.

4. LOW. Discord takes the weeks from team A alone. lib/league-relay/trade-impact.ts:190
   passes roster A as the reader, so seasonDone is A's. If A is out and B is alive, B's
   lines about how often a player starts are dropped; with the teams the other way round
   both sides get them, the eliminated one included. The odds sentence is true either way.

5. LOW. A team on a bye is priced on the bye week too. priceableWeeks and the window start
   at the first playoff week for every team. Case: a 6 team bracket from week 16, seeds 1
   and 2 in week 16: "starts for you in 3 of your 3 remaining weeks", though week 16 is not
   played. One stored post_season league has that shape now. For the usual week 15 start
   the byes are past. Power Pulse projects the same weeks, so this is a wording matter.

6. LOW. "Playoffs" is chosen when stored weeks exist and none is unplayed, whatever the
   current week. Case: week 4, weeks 1 to 3 stored and final, the later weeks' requests
   failed. The page says the playoffs are under way. evaluate-grade.test.ts pins this with
   current week 1. Rare. Fix: also require the last regular season week to be stored and
   final, or the current week to have reached the playoffs.

7. LOW. The evaluation limit is looser than before. lib/trade-impact/rate-limit.ts:102
   claims "trade-impact-evaluate-stale" for an old league, and the evaluation then runs in
   full apart from the simulation. A caller with one old and one current league gets 20 a
   minute in place of 10. The file header still says "ONE BUCKET FOR ALL THREE" and why.
   The entry limit of 60 a minute still sits in front of the server action. The
   age check also repeats about eight reads that the evaluation makes again. Fix: accept it
   and correct the header, or answer an old league without running the evaluation.

## Answers to the special points

1. simulate.ts: one import and one new exported function, lastLeagueWeek. No existing line
   changed, and engine.ts does not call it. engine.ts, league-power-pulse.ts, the golden
   JSON files and the golden test have no diff, and the golden tests pass, so the engine's
   output is the same. The cached shape is untouched, so pp-15 stays. The new function
   matches engine.ts:371-376: same field size rule, same playoffWeekCount, same cap of 18.
   One difference: the engine counts rosters with players, this counts all teams. It only
   matters when fewer teams have players than the bracket holds.
   verify:idp-invariant, exit 0, last line:
   "RESULT: every sampled ordinary league is identical."

2. 288, by shape, from the code: a team alive in week 16 of a week 15, 6 team league gets
   weeks 16 and 17. An eliminated team gets none, with the exception in finding 3. A
   two-week championship (round type 1, 6 teams, from week 14) ends in week 17. Four teams
   with two-week rounds from week 14 also end in week 17. Six teams from week 16 end in
   week 18. A finished season gives no weeks and "season-over". Bye: finding 5.
   Alive or out is read from Power Pulse's stored status and not worked out again. With no
   stored status a team counts as alive.

   Two real leagues, read only, NFL week 16. This is worked from the stored rows and the
   code. I did not load the page or build a write-up for them.
   - Never Too Early (1342351609081896960): 12 teams, 6 in the bracket, from week 15, so it
     ends in week 17. Week 15 is final, week 16 is not, weeks 17 and 18 have no pairs yet.
     Roster 3 (seed 5, alive, plays roster 12): weeks 16 and 17, cause "playoffs". "The
     regular season is over and the playoffs are under way. Trades are not run through the
     bracket, so there are no odds figures." True. "The week by week figures cover the 2
     weeks left." True for the league; it is one week for a team that loses now.
     Roster 1 (missed): no weeks, cause "playoffs-out". "No title left to play for" is true.
   - Dynasty saft (1312028799331749888): 10 teams, 5 in the bracket, three rounds, ends in
     week 17. Roster 1 (seed 1, alive): weeks 16 and 17, true as above. Roster 8 (seed 4,
     alive) has no opponent stored for week 16 but still gets that week, so "starts for you
     in 2 of your 2 remaining weeks" counts a week with no stored opponent. I did not find
     out why it has none. Roster 2 (missed): true.
   Discord says for all of them "The regular season is over and the playoffs are under way,
   so the odds are not modeled." True, and said once. Nothing was posted.
   Stored rows are still pp-13. That does not change these sentences, because the playoff
   causes are chosen before "out-of-date".

3. 287: holds. "None of the leagues in this search could be loaded." shows only when every
   league examined failed or had no readable data and at least one read threw. The retry
   button stays and starts from the first failure. "No trade found in the leagues that
   loaded." needs at least one league that loaded. The Trade Ideas page is unchanged here.

4. 128: holds for bracket leagues (tests for week 17 and week 18) and for chopped leagues
   through resolveFinalWeek. Exception: finding 1.

5. Gate order: sign-in, entry limit, validation, age check, evaluation limit, evaluation. A
   failed age check answers false and uses the normal budget. The page path does the same
   after its own validation. Exception on the size of the limit: finding 7.

## First review's findings

- Medium 1 (playoff sentence), 2 (nothing loaded) and 3 (last week): applied. 1 and 3 miss
  the leagues in finding 1 above.
- Low 4, 5, 6, 7, 8, 10 and 11: applied. 10 brought finding 7. 9 is left as a follow-up.

## Checks

- vitest, the areas named in the task: 110 files, 1443 tests passed.
- tsc: one error, outside this batch: components/player-profile/defender-scoring.tsx(269,3),
  'unchecked' does not exist in the record type.
- verify:idp-invariant: passed.

## Not checked

- Browser, screen reader, full suite, build and lint.
- The lineup figures themselves for the two leagues; only weeks, causes and sentences.
- Whether leagues with no playoff start end in week 17 or week 18 on Sleeper.
