# Review: R5-BREAKDOWN-UNAVAILABLE

Reviewed 2026-12-30. No source file or row was changed.

## Verdict

PASS. The build matches the design and the rule is right. Nothing blocks the release.

Findings: 0 high, 0 medium, 4 low.

## Is dropping the row the right rule?

- The design (investigate-R5-MISC.md item 1) asked for the row to be dropped in all three views. It did not ask for the player's real role.
- The build does exactly that.
- Dropping it is right, because the real role is not available. BUGFIX-DEPTH-ROLE does not find it either: depthChartRowRole in lib/player-profile.ts shows the status and no role, since no depth chart history is stored (progress.md line 20736; the earlier review searched the schema).
- Dropping the row gives nearly the same answer as the real role when the healthy player is also a starter, because Starter against Starter scores 0.5.

Two live examples:
- Puka Nacua (LAR, IR, slot 8, "Dart Throw") against Malik Nabers (Starter). The old score gave Nacua 0.06 of the row. A starter's role would give 0.50.
- Lamar Jackson (BAL, IR, slot 2, "Backup" behind Jacoby Brissett) against C.J. Stroud (Starter). The old score gave him 0.33. A starter's role would give 0.50.

The limit: against a healthy backup, a displaced starter gets no credit for his real role. That needs stored depth chart history, which would be a new feature.

## Findings

### 1. LOW. A player listed Out who still holds the Starter slot loses a true role
lib/breakdown/metrics.ts:231 to 236.

The comment says his absence moved him down the chart. That is not always so. Of the 48 unavailable players in the top 200, 9 are still in the Starter slot: Bijan Robinson, Chase Brown, Drake London, Carnell Tate, Mike Evans, Zach Charbonnet, Deebo Samuel Sr., Pat Freiermuth and Travis Hunter. All 9 are also "pending" (tagged, but projected to play).

Failure case: against healthy players at the same position, these nine drop by up to 3 points in Win Now and 2 in Dynasty. The verdict turns to the healthy player in 9 Win Now pairs and 3 Dynasty pairs. This Week does not move, because pending players were already left out there.

Recommendation: keep the rule. The cell shows "Listed as out" and no role, so scoring a role there would bring back the mismatch this piece removes. Correct the comment only, for example: "His absence usually moves him down the chart, and we cannot tell a displaced slot from a real one."

### 2. LOW. The build report understates the size of the change
build-R5-BREAKDOWN-UNAVAILABLE.md, "Reading the table".

"At most 2.5 points and no player crossed 50" is true of its 12 pairs only. I scored all 2,227 same-position pairs of one unavailable and one available player in the top 200, old against new:
- Dynasty: up to 2 points. 197 results changed label or leader. 35 now lead with the unavailable player where they did not before, all of them already close to 50 (for example Puka Nacua v Chris Olave, 51 Toss-Up to 52 Slight Edge). 2 went the other way.
- Win Now: up to 8 points. 147 changed. 3 now lead with the unavailable player: Drake Maye (Out) v Justin Herbert 49 to 52, v Sam Darnold 51 to 54, v Anthony Richardson Sr. 52 to 55. 8 went the other way.
- This Week: up to 8 points. No label or leader changed.

The Maye results are not a fault of this rule. His real role would score 0.5 against another starter and give about the same answer. He leads on market rank and value while projecting fewer points (23.4 against Herbert's 30.7). The old slot score was hiding that by accident. If the owner thinks a player who is out should not lead Win Now, the weights for Health (0.04) and market rank (0.14) are the place to look, as a separate piece.

Recommendation: no code change. Give the owner these figures.

### 3. LOW. In a group of three or more, the table does not say the row was not counted for the unavailable player
app/tools/who-should-i-start/breakdown-table.tsx:109 to 118 (not changed by this piece).

Failure case: Malik Nabers, Puka Nacua and a healthy backup. The row header says "Counts N% toward the verdict for this lens" and Nacua's cell says "On injured reserve". The percentage is the largest of any player's, and his is zero. Nothing false is said about him, but a reader could think the row counted against him. The same gap already exists for a player with no depth chart slot.

Recommendation, optional: a note on that cell in the Dynasty, Win Now and This Week tables, "Not counted for this player". It is new visitor copy, so it can wait.

### 4. LOW. No test covers a pending player listed Out in Dynasty or Win Now
lib/breakdown/metrics.test.ts:256 and edge.test.ts, "changes only the Next Game row in the other lenses".

That edge test compares a pending and a non-pending player, both Out, so it would pass whether the row was scored or not. The new metrics tests use a player with no projection. The code is right today (checked on live data: Bijan Robinson, weight 0, "Listed as out").

Recommendation: in that edge test, also expect the opportunity row to have share null and weight 0.

## What each place shows now for an Out player

- Table cell, Dynasty and Win Now, and This Week when not pending: "Listed as out" (IR: "On injured reserve"). True.
- Table cell, This Week when pending: "Status not confirmed", with the note "Listed Out". True.
- Row header in a pair: "Context only, not counted toward the verdict". True.
- An Out player with no slot shows "-", as before. All 48 in the top 200 have a slot.
- Meter: "Averaged across 14 scored categories." for Nacua v Nabers in Dynasty and Win Now, 6 in This Week. The count leaves the row out. True.
- Contribution chart: the row is absent for him. True.
- Quick Takeaways: no sentence names Opportunity for him. "X leads on opportunity" can name only a healthy leader who is alone at the top of the players counted.
- Verdict sentence, Dynasty: "Malik Nabers holds a slight edge for a dynasty roster at 55 to 45, driven by age & long-term appeal and rest-of-season points. Puka Nacua is the fallback rather than the favorite here." True of the scores.
- Verdict sentence, Win Now: "Caleb Williams holds a clear edge for the rest of this season at 57 to 43, driven by rest-of-season points and health. Drake Maye is the fallback rather than the favorite here." True of the scores.
- Share image, app/api/og/breakdown: prints no Opportunity value. Its "Driven by" line, movers and "N categories scored" read the same contributions, so the row is absent.
- Share image, app/api/og/start-sit, the start/sit cards and the projections tab do not read this row or the composite.
- No null is shown as zero anywhere.

## Confirmed

- Weights: they are divided by the total of the rows that resolved. A total of zero gives 0.5 and "not enough data", with no division. Both players on IR gives Health 0.5, not a divide by zero. No non-finite figure in any pair.
- A settled unavailable player leads no This Week pair (0 of all pairs in the top 200). The unavailable players who lead This Week are pending ones, as d13f8598 intends.
- Statuses stored today: IR 353, Out 222, Questionable 220, NA 60, PUP 19, COV 2, Sus 2, and null. No Doubtful or DNR now. The match trims and ignores case, so "Out" and "Sus" match. Questionable, Doubtful, null and unknown words keep their role.
- The pending rule runs first in share and scalar and is not applied twice. leftOut still drops both rows for a whole group in This Week.
- Groups: 57,662 trios with one unavailable player in each view. He never held an Opportunity score or its Best badge. The others are still compared with each other. The leader changed in about 2% of trios. In the This Week examples I opened, a Toss-Up became an edge for the healthy player who also leads the two-player comparison.
- Available players: 0 of 10,149 results changed (same-position pairs across the three views). The builder's figures for five pairs match mine after rounding: Allen v Burrow, Walker v Jeanty, Smith-Njigba v Chase, Jefferson v St. Brown, Bowers v McBride.
- Cache keys: no bump is needed. The page is force-dynamic. lib/beacon-breakdown.ts caches nothing. breakdown-league-impact (lib/breakdown/league-mode.ts) stores lineup figures, not scores, for 5 minutes. The toughest calls cache (lib/start-sit/toughest-calls.ts) uses the start/sit engine and never this composite. Only the share image's HTTP cache can hold an old picture: fresh for 1 hour, then stale for up to 1 day.
- Tests: the changed test asserts the intended rule and still checks Health. No other test was changed or loosened. The new group test would fail on the old code.
- Security and data: no new input, query or write. ASCII and American English throughout.
- Owner decision: HANDOFF.md line 1616 left this for the owner, and open-owner-decisions.md has no entry for it. ROUND5-COMMON says all decisions are made, so I did not count it as a finding. Name it in the final report as a scoring change.

## Checks run

- npx vitest run on lib/breakdown, lib/start-sit, app/tools/who-should-i-start, app/api/og/breakdown and depth-role.test.tsx: 49 files, 647 passed.
- npx tsc --noEmit -p . clean. eslint on the three files clean.
- A read-only sweep with the real loader, format dynasty-ppr-std, source ffbeacon, top 200 ranks, run from the scratchpad outside the project.

## Not checked

- The running page, a rendered share image and a screen reader.
- Other formats and sources, and a connected league.
- Doubtful, DNR, Sus and COV on live charted players, since none exist today. Tests cover them.
