Second review of issue 8 (defender games with no snap counts)

VERDICT
Safe to ship in the release order below. The migration passed on production and nothing was kept. All the findings I raised are closed or accepted, but finding 3 missed two cache keys. I missed them too. Bump both before the deploy; each is a one-line change.

FINDINGS, BY SEVERITY

1. Low to medium. The last three finishes on a defender's page can stay old for up to a day.
Where: lib/player-profile-cache.ts:38, the key ["player-positional-finishes", playerId]. It is used by app/players/[slug]/page.tsx:274 for the page header and the Overview tab.
Scenario: the rebuild runs by hand, then the deploy. The Stats tab reads the new v2 defender entry and shows the new 2025 finish. The header and Overview read this older entry and show the old one until the nightly job at 09:00 UTC clears it. In 2025, 938 finishes change, so this would be easy to see.
Change: ["player-positional-finishes", "v2", playerId].

2. Low. The defender list in the ranking builder can use old last-season points for up to 6 hours.
Where: lib/ranking-boards/seed.ts, loadDefenderRows, the key "ranking-boards:defender-seed", "v2".
Scenario: a reader starts a defender board soon after the deploy and gets 2025 points without week 18. /rankings/idp is not affected: it calls this inside its own cache, and Next skips the inner cache read there.
Change: bump that "v2" to "v3".

3. Low. No test covers the path that serves a failed check without storing it.
Where: lib/player-profile-cache.ts, loadDefenderProfileCached. The tests cover the "unavailable" status and its words, but not the throw and catch, or the loader's failed read.
Scenario: someone later simplifies the wrapper and a timeout is stored for a day again, with every test still passing.
Change: add a test that mocks next/cache with an unstable_cache that records what its callback returns, and mocks loadDefenderProfile to return snapCountsUnavailable: true. Expect the caller to get the data and nothing to be recorded. Add a second case where the loader throws another error, and expect that error to reach the caller.

THE PRODUCTION TEST
It ran on the first request: one execute_sql call with begin, the updated 0410 function and grants, one call of the function, comparison selects, rollback.
Nothing was kept. Afterwards the table still had 26,127 rows computed at 09:00 UTC today, the live function did not contain the new rule, and its grants were unchanged.
Run time: 24.6 seconds, under the function's 300 second limit. It wrote 26,149 rows. As before, this ran through the SQL console, so the API's 8 second limit was not tested.
Offensive finishes: no change in any season.
Defender finishes, by season:
- 2020: 464 finishes changed, none in the old top 24; 29 totals changed, 2 players added. Same as before.
- 2021: no change.
- 2022: no change. The exclusion works.
- 2023: no change.
- 2024: no change.
- 2025: 938 finishes changed, 58 in the old top 24; 467 totals changed, 20 players added. Same as before.
- 2026: 288 finishes changed, 25 in the old top 24; 32 totals changed. Same as before.
No player loses a finish. Security definer, search_path, the 300 second setting and the grants (postgres and service_role only) match the live function.

FIRST REVIEW FINDINGS
- 1, the cancelled game: closed. Both rules treat BUF and CIN in 2022 regular week 17 as if counts had arrived, with a comment in each place. The test includes a third team that same week which still counts.
- 2, "No defensive snaps" for an unknown count: closed. A dressed player with no IDP stat in a game with no counts reads "No snap count" and is left out of the season count.
- 3, caches and release order: the three keys and the comment are done. The two keys in findings 1 and 2 above remain.
- 4, a failed check stored for a day: closed, see below.
- 5, the career table dash: closed. It reads "No count".
- 6, special-teams-only games in 2025 week 18: accepted as built.
- 7, component tests: closed.

WHAT I CHECKED FOR NEW PROBLEMS
- The two rules still match, by reading them line by line, including the exclusion. The function covers the regular season only and the TypeScript keys name the regular season, so they cover the same games.
- "Snap count unavailable" is not stored. I read the installed Next code: it stores a result only after the callback returns, and here the callback throws. If an older entry is being refreshed in the background, a failure leaves the older entry in place and logs an error. Any other error is still thrown to the page as before.
- The new statuses break nothing. The only readers of the week status are the game log, the season total, the check for which season to show, and the next projected week. The game log's word list must name every status, so the type check catches a missing one. The others look only for "played" or "upcoming".
- During a failed check, the total announced when the scoring changes can leave out a no-count week. That lasts for that page view only.
- The snap check now also runs for defenders who only played special teams in some week. It is still one paged read for his own weeks and teams.
- Wording and accessibility: the new words are plain ASCII, each is one text node, and they sit in cells under named column headers. No color or hidden copy carries the meaning. The older dashes (opponent, projection, difference) are unchanged and outside this fix.
- The new tests are real. They check the statuses, the words in both tables, that "No defensive snaps" is absent, and the cancelled game.

RELEASE ORDER
1. Bump the two cache keys.
2. Apply 0410.
3. npm run calculate:finishes
4. npm run calculate:idp-seasons -- --all, from this working tree.
5. Deploy, before the next 09:00 UTC job.
If issue 86 is built before 0410 is applied, put its change in 0410, as the first review says.

CHECKS
- npx vitest run lib/idp lib/player-profile components/player-profile lib/faab lib/guides: 55 files, 736 tests passed.
- npm run typecheck: clean.
- Not run: lint, the full suite, the season rebuild and a browser check. I did not review lib/sync-sleeper-stats.ts in this pass.
- I changed no file except this report.
