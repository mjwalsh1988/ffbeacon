# Review of the last fixes: M-Z12-5-1 and M-Z08-3-1

Verdict: shutouts, the cache key, the evaluation limit and the "no games left" wording hold.
Fix findings 1 and 2 before the commit. The rest are small.

High 0, medium 2, low 6.

## Findings

1. Medium. A 1. lib/brief-desk/datasets.ts:512 (NOT_PLAYING) and :553 (doubtedAfter). The return
   parser still gives a false return week for some denials. Edition week 15:
   - "Week 16 return ruled out": back in week 16. doubtedAfter does not list "ruled out".
   - "hardly expected to play in Week 16": back in week 16.
   - "questionable to return in Week 16": back in week 16, stated as fact.
   The second review found no stored timeline with wording of this kind; I did not recheck.
   Fix: add "ruled out", "out", "not happening" and "off the table" after the week, and "hardly",
   "questionable" and "ruled out" before it, with tests.

2. Medium. B 1. lib/trade-finder/types.ts:168. A dynasty league with no playoffs can still get a
   playoff sentence. inferStrategy gives a "middle" team "Compete, because your team is still in the
   playoff picture." and is not told about hasPlayoffs. evaluate.ts uses it as strategyReason.
   Found by reading; I did not count the leagues it reaches.
   Fix: pass hasPlayoffs and say "still in the race" when it is false.

3. Low. A 3. datasets.ts:512. True returns that are lost, and two that give a wrong earliest week:
   - "no earlier than Week 17" (edition 15): no return week, earliest 18. It should be 17.
   - "not ruled out for a Week 17 return": no return week, earliest 18. It should be 17.
   - "expected to miss Week 15 but should be ready for Week 16" (edition 14): no return week,
     earliest 16. "ready" is not a comeback word. The earliest week is right.
   Fix: treat "no earlier than" like "until", drop "not ruled out" before the test, add "ready".

4. Low. B 1. components/trade-ideas/trade-verdict.tsx:297. In a league with no playoffs, before
   week 15, the page says "The week by week figures and odds cover the 9 weeks left" (week 10,
   schedule to week 18). The simulation stops before week 15 (evaluate.ts:701), so the projected
   wins cover 5 of those weeks. New with this fix, because the weeks now run to 18.
   No live league shows it now: in week 16 the cause is "late-season". Fix: say which weeks the
   wins figure covers when noPlayoffs is set.

5. Low. B 3. trade-verdict.tsx:948-956. When the reader's team is out, the other team is alive and
   projections are missing, the tile says "They have no title left to play for". That is false.
   The test is gaps.lineup and readerOut, not the other team's own state. Fix: carry a theirOut
   flag in the gaps and use it.

6. Low. B 4. lib/league-relay/trade-commentary.ts:49-86 and 99-126. In the playoffs the Discord
   lines still say "{name}'s 2 remaining weeks", though the team may lose or have a bye. The page
   was changed to "weeks left in the league"; the Discord lines were not.

7. Low. B 4. lib/league-relay/takes.ts:118. "Check back in December to see who was right." is drawn
   whatever the date, so it can close a report in a finished season or late December. Older than
   the batch. trade-commentary and fitLine (trade-writeup.ts:197, "December will say which") have
   the same date problem in weeks 17 and 18. Fix: drop them once the regular season is over.

8. Low. A 1. lib/brief-desk/week-results.ts:62. Games played above 0 alone is enough for zero points
   allowed. No stored defense line since 2020 needs that: every line without points allowed also
   has pts_allow_0. A line with gp 1 and neither figure on both sides becomes a 0 to 0 tie. Using
   pts_allow_0 alone would be safer. See the live game note below.

## A. M-Z12-5-1

1. Shutouts
   - "Played" means pts_allow is present, or gp is above 0, or pts_allow_0 is above 0, on both
     teams' lines, and the two lines must name each other. No line, an empty line or gp 0 gives no
     result (run with the real function). A bye team has no line.
   - Stored lines: TB week 8 and IND week 14 have gp 1, pts_allow_0 1 and no pts_allow. The real
     function, given their stored figures, returns TB 16, ATL 0 and IND 27, PHI 0. The season
     records read the same function. I did not rerun the records builder or load the pages.
   - Unplayed week: 2026 week 17 has no defense lines at all, so nothing can be derived. Week 16 has
     8 lines, the four games played by December 25, all with points.
   - Live or stopped game: the stats sync runs once a day at 09:00 UTC, when no game is on. A sync
     started by hand during a game would store a partial score as a final. That was already true
     for a game where both teams had scored; it now also covers one where a team has none.
   - A postponed game: none is stored, so what the feed sends for one could not be checked.
2. Cache key: "season-pulse-finals-v2" appears once, in lib/season-pulse/load.ts:357. Its three
   readers all go through loadSeasonFinalsCached. Nothing reads the old key.
3. Parser: 22 wordings, 10 true returns and 12 not. 16 right, 6 wrong (findings 1 and 3). Right:
   - Returns: "on track to return for Week 17", "will be activated ahead of Week 17", "aiming to be
     back by Week 16", "hopes to play Week 17 against Dallas", "sidelined until at least Week 17",
     "out 2 weeks, could return in Week 17", "cleared to play in Week 16".
   - Not returns: "no chance to return in Week 16", "return in Week 16 is in doubt", "will be held
     out of Week 16", "could miss Week 16", "has not been cleared to return for Week 16", "back
     injury will keep him out in Week 16", "left Week 15 with a back injury", "his return in Week
     16 looks doubtful", "returned to practice in Week 15".
4. edition-write.ts and validate-draft.ts
   - Why: the validator is told which datasets failed, which games have no box score and whether the
     week has no games yet, so it can list missing data for the owner's tick. edition-write.ts also
     throws when the taken slugs cannot be read.
   - The validator's own rules for refusing are unchanged; two messages gained words. Missing data
     is a warning, never an error. No draft refused before passes because of these two files.
   - Passed before, refused now: only when the slug read fails (it used to pass unchecked, which was
     wrong), or, through week-results.ts, a redo of week 8 or 14 with no recap for the shutout game.
     Such a redo that does carry the recap was refused before and passes now. Both are right.

## B. M-Z08-3-1

1. No playoffs: hasPlayoffs comes from lib/power-pulse/load.ts:346, the field FAAB reads.
   trade-finder-data.ts:427 works out the same rule from the league settings. Playoff causes, tiles
   and odds are all skipped, except finding 2. Weeks are priced to the last stored paired week, and
   the week after it reads "season-over". All 117 stored 2026 leagues with no playoff start, no
   chopped setting and a schedule are paired through week 18. Leagues with playoffs still take the
   bracket path: weeks 16 and 17 for a team alive in week 16, none when out.
2. The limit: one limit is right, and the code has it. The first review's low 10 asked that a reader
   told to reload not lose a slot. The fix for it gave old leagues a second budget, while the full
   evaluation still ran for them (second review, low 7). Since the work is done, it should be
   counted. The action (app/actions/trade-impact.ts:149) and the page (page.tsx:1664) claim the same
   bucket, 10 a minute, with no league in the key. Order: shape, sign-in, entry limit, ownership,
   claim, evaluation. No second bucket remains.
3. "No games left" shows only for the "season-over" cause: a finished league, or its last week
   behind. The unread branch (trade-verdict.tsx:713) is present and separate from these fixes.
4. Discord: in a finished season there are no lineup, start or odds lines, and the caveat is "No games
   are left in this league, so the odds are not modeled." In a league with no playoffs the playoff
   and title odds are null, so no odds line is drawn, and late in the season the caveat names no
   playoffs. Exceptions: findings 6 and 7. Nothing was posted.

## Checks

- tsc: clean. eslint on the changed areas: clean.
- vitest, default reporter, the areas in the task: 65 files, 791 tests passed.
- Database: selects only. One temporary script outside the project ran the wordings and was deleted.

## Not checked

- Browser, screen reader, full suite, build.
- A real write-up for a finished or no-playoff league; the sentences were read from the code.
