Second review: audit issues 14, 29 and 117 (uncommitted Manager Pulse diff)

VERDICT
- Safe to ship once findings 1 and 2 below are fixed. Both are small. As it stands, no.
- Findings 1 to 7 of the first review are closed, but the fix for 7 opened finding 1 here.
- Finding 2 was missed by the first review and by the builder: the public sample report shows figures the new wording makes impossible.

MUST FIX

1. Medium. A league that always fails freezes the report for good, and brings issue 29 back for that manager.
File: lib/manager-pulse/finalize.ts, the partial guard after the fingerprint (const partial = ...), with lib/manager-pulse/service.ts 70-78.
- Scenario: a manager has a complete stored report. One league then fails on every capture. Each rebuild keeps the old report, never moves generated_at and sets refreshFailedAt. So the figures stay at the old date forever, and any visit more than 10 minutes after the last failure shows the progress screen and rebuilds everything. The committed code stored the partial report and treated it as fresh for 24 hours, so this is new.
- It can happen: 9 leagues have failed in Manager Pulse runs. 8 have since been captured. One (1389386117035364352) never has.
- Trade Ideas drops the manager's notes after 72 hours in the same case, because the tendency row is not refreshed.
- Request storm: no. Retries happen only when a signed-in reader visits. Each visit by handle uses a lookup slot (10 a minute, 200 a day), a failing league is charged to the reader's 150 an hour budget, a league already being captured is joined and not queued twice, and each job stops after 3 tries. Only the failing and out of date leagues are fetched again, plus 1 handle request and 4 season lists.
- So the cap is needed for staleness and for the repeated progress screen, not for load.
Exact change, in finalize.ts:
    /** How long a complete report is kept in place of one that is missing leagues. */
    const KEEP_COMPLETE_MS = 3 * 86_400_000;
  and in the guard:
    const tooOldToKeep =
      tradesFailed === 0 &&
      !!cached &&
      Date.now() - Date.parse(cached.generatedAt) > KEEP_COMPLETE_MS;
    if (partial && cached && cachedIsComplete && !tooOldToKeep) {
- After 3 days the partial report is stored. It says "Partial report" with the count, has no avoid list, writes no tendency, and is fresh for 24 hours, so the loop ends. A later full run replaces it.
- tradesFailed === 0 keeps the old protection for a database timeout.
- Reword the header line "A PARTIAL REPORT NEVER REPLACES A COMPLETE ONE" to say for how long.
- Tests: a failed league with a complete report 1 day old is kept; the same with one 4 days old is replaced; failed trades with one 4 days old is kept.

2. Medium. The sample report shown to guests now states impossible figures.
File: lib/manager-pulse/sample.ts 63, 71 and 79.
- The rates are 0.34, 0.41 and 0.22. With the new wording a guest reads "34% of all teams on FF Beacon have him." The highest real share is 7.2 percent, because one team in each league holds a player.
- Exact change: 0.034, 0.041 and 0.022, which print as 3%, 4% and 2%.
- Also line 292-294: the comment says avoids are empty because the manager "has no such pattern". The page now says the list needs every league read and 36 league-seasons, and the sample has 9 with 5 skipped, so the page is right and the comment is not. Reword the comment.

SHOULD FIX, NOT BLOCKING

3. Low. A failed read of the stored report still lets a partial one overwrite it.
File: lib/manager-pulse/finalize.ts, readCachedReport: if (error || !data) return null;
- Scenario: the read times out and the run has a failed league. cached is null, the guard is skipped and the complete report is replaced. This breaks the rule that a failure is not an empty answer.
- Exact change: if (error) throw new Error(`stored report: ${error.message}`); if (!data) return null; The catch closes the run as an error and the stored report stays.

4. Low. "has never had" covers only the report's window.
File: components/manager-pulse/affinity-section.tsx, the Avoids description. This wording came from my first review.
- The report reads four seasons (2023 to 2026). A manager who had Travis Kelce in 2021 can be told they have never had him.
- Replace the description with: "Widely rostered players this manager has not had in the seasons this report covers. A player is listed only after at least 36 league-seasons and three seasons in the NFL with this manager playing." If that is too long, use: "Widely rostered players this manager has not had in the seasons this report covers." The empty message already states the minimum.
- In the tile and the summary, change "never on this manager's teams" to "not on this manager's teams in the seasons covered".

5. Low. "this season" is wrong while last season's rates are used.
File: components/manager-pulse/affinity-section.tsx, the avoid tile, summary and caption.
- From the March rollover until 200 leagues are counted, the rates are from the season before. Nothing is wrong today.
- Exact change: return head.season from fetchWidelyRostered, carry it to affinity as avoidsRateSeason, and write "of the 2026 leagues we counted", with "of the leagues we counted" when it is missing. This can be its own item, due before March.

6. Low. A share under half a percent prints as "0% of all teams on FF Beacon have him".
File: affinity-section.tsx, three uses of formatPercent on favorites.
- 1 of the 576 favorites stored today is affected, so it is rare, but the sentence contradicts itself. Exact change: print "Under 1%" when the rate is above 0 and below 0.005, in the tile, the summary and the table.

7. Low. The setting accepts a fraction from a hand-made request.
File: lib/manager-pulse/validate.ts 65. The form truncates and the schema does not, so 36.5 could be saved and shown as "36.5 league-seasons". Only an admin can do it, and the other whole-number settings behave the same way. Exact change if wanted: bounded(B.samples.minAvoidLeagueSeasons).int().

THE FIRST REVIEW'S FINDINGS

1. Avoid list and chance: closed.
- The floor counts league-seasons, per candidate, since the player's first NFL season, and only where the manager had players. Kickers and defenses need the slot. Both minimums must be met.
- Tested at 5, 35 and 36.
- Setting: bounds 1 to 500 are shared by the form and the schema. The save action calls requireAdmin first, then validates the whole document, then writes with the service role. A stored settings row without the new field gets 36 through the merge. The field has a label and a linked hint.
2. Favorites: closed. They read player_roster_exposure, a failed read throws, and the ranking test uses real team shares. The sentences now give the count and the share as two separate facts, and both are true. "Added in" matches what is counted until issue 113.
3. Failed or skipped leagues: closed in finalize and in the live report, with tests for each.
4. Wording and migration 0409: closed. "the leagues we counted this season" is true before and after it, apart from finding 5. "all teams on FF Beacon" is true both ways, because 0409 does not touch that table.
5. Thin early season: closed. 200 leagues, falling back to the season before, tested. 0409 leaves about 395 leagues, so the floor still passes.
6. Empty league-seasons: closed. hasPlayers ignores "0" and blank ids, and counts rosters, own picks and own moves. Tested at both levels.
7. Partial over complete, and the blank report: closed as asked, but see findings 1 and 3. The empty guard is right: it ends as an error, stores nothing, and the page waits 10 minutes before trying again.

ALSO CHECKED
- The minimums in the copy come from the values stored in the report, so changing the setting cannot make an already stored report misstate its own rule.
- Trade Ideas: an empty avoid list means no player loses points. Favorites and position leanings still count. Old mp-4 tendencies are ignored by version. A run past the league cap writes a tendency with an empty avoid list, which is right.
- Accessibility: each list has its own caption and column headers, with scope="col" and an sr-only caption. Each figure is one text node. Nothing is hidden on mobile. The singular and plural forms are right. "of leagues" under the percentage reads correctly.
- Punctuation in the new sentences follows CLAUDE.md.

CHECKS RUN
- npx vitest run lib/manager-pulse components/manager-pulse: 28 files, 419 tests, all passed.
- npm run typecheck: clean.
- The tests cover the new rules. Not covered: the schema rejecting 0 and 501 for the new setting, and the rendered sentences in affinity-section.tsx.
- Not checked in a browser. No database writes.

OWNER DECISIONS
- The minimum of 36 league-seasons (from the first review).
- How long to keep an old full report when a league keeps failing. I recommend 3 days, the same as the 72 hour limit on Trade Ideas notes.
