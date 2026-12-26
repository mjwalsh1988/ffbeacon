Closing review of the league models: batches M-Z06-4-1, M-Z06-2-1 and M-Z06-3-1

VERDICT
- A, M-Z06-4-1: pass. All six findings are dealt with (five in code or text, the sixth is the owner's note).
- B, M-Z06-2-1: pass. Findings 1 and 2 are applied and hold on the real leagues.
- C, M-Z06-3-1: pass. The commissioner fix holds on both real cases, and both low findings are applied.
- Combined: coherent, no conflict. High 0, medium 0, low 4. None blocks the commit.

FINDINGS

1. LOW, older than these batches. lib/trade-impact/evaluate.ts, survivalFor (about line 814).
   In a chopped league Trade Ideas shows "Survival odds this week" from the stored Power Pulse row without checking its age. The cause is always "chopped", so the out-of-date sentence never shows.
   Case: the page is opened at noon on Sunday and a trade is checked at 4 pm. The survival figure is from before kickoff, and nothing says so.
   Fix: when world.cachedWeeklyOutOfDate is true, return null for survival and give the out-of-date sentence as the reason.
   The "ranked Nth by Power Pulse" sentence and the team label also come from the stored row, in every kind of league.

2. LOW, older than these batches. lib/trade-finder/pulse.ts, chopProbability and survivalDeltaFor.
   The "before" survival figure uses the league's cut count, but the change a trade makes is always worked out for one cut. In a league that cuts two, the change is wrong.
   Example, worked with the real code: ten teams, a trade worth 8 points a week. The card adds 5.9 points of survival. A two-cut simulation gives 9.4.
   Today 22 stored leagues with a chop read as two cuts. Batch B makes this better, since 18 leagues move from two to one, where the math is right.
   Fix: pass the cut count to the chop math, as its own issue.

3. LOW. lib/chopped/cut-line.ts:103 with cut-line-panel.tsx.
   On a settled week with no elimination recorded, a team below the line reads "No team is recorded as going out this week yet." under a large "Survived". That is not known yet. The word "Survived" was there before; the new sentence now contradicts it.
   Case: scores 50, 60, 70, 80, none recorded, usual count two. The 50 and 60 teams both read "Survived".
   Teams above the line still see a score to beat, with a positive margin, from the usual count.
   Fix: return a null survival chance when a settled week has nobody recorded. The panel already has the words "Not settled". Consider a past week in which the league really cut nobody.

4. LOW, older than these batches. lib/manager-ledger/engine.ts:117-122.
   The Manager Ledger reads a chopped week against the single lowest other score, whatever the league's cut count. A team cut with the second lowest score in a two-cut week is recorded as having survived. The Lineups page now says "Chopped" for the same week, so the two pages disagree.
   Fix: use the recorded elimination week, as its own issue, with a ledger version bump.

A. M-Z06-4-1, CONFIRMED
- Upgrade check order (app/leagues/[league_id]/positional-war/actions.ts): shape, account, outer meter, roster, curve, age of the other teams' rows, then the member's slot, then the simulation. The outer meter still limits the reads that come before the slot. The checked rows are handed on, so nothing is read twice. Tests cover a refusal with no slot claimed, and a current row read once.
- The message says to reload the Power Pulse page. That page runs the same staleness rule and rescores, so the advice is true.
- Trade Ideas with an old row, bracket leagues: wins, playoff odds, title odds and win chances against other teams are withheld. They show the reason or "Not available". Lineup figures are worked out from current projections and value figures from current values, so they are not stale. The win chance against the trade partner still shows, because both sides are computed fresh. The exceptions are in finding 1.
- lib/league-relay/relay.ts: one comment changed, no code. No Sleeper call was added there. The extra rescores during games use the existing matchup sync, inside lib/sleeper.ts and its budget.
- Golden file power-pulse-chopped.json: two sentences changed, no figure.
- Empty teams are left out of the FAAB and player comparison simulations. The admin hint, relay comment and merged import are in place.

B. M-Z06-2-1, CONFIRMED
- chopsPerWeek is the smaller of the most common count over the last three chop weeks and the latest week's count. 2, 2, 1 gives 1.
- Live counts (SELECT only) match the report: 46 leagues ever cut more than one, 24 change (18 from 2 to 1, 4 from 3 to 1, 2 from 4 to 2) and 22 stay at 2.
- League 1400122299306283008, week 15, real scores through the real code: all six teams get no line and no margin, and the three teams that went out are named.
- League 1396904196782948352, week 15: one cut, the survivor on 187.72 has a margin of plus 1.54.
- 200,000 random settled weeks: no survivor had a negative margin.

C. M-Z06-3-1, CONFIRMED
- Case A (player 9758, roster 8), real transactions through the real code: the week 6 claim's window now ends at week 7, so week 6 counts again. In the stored rows the drop on Oct 15 is a free agent move, not a commissioner one. The result is the same.
- Case B (player 8267, roster 7): the claim's window stays open, so his points are kept.
- Two real pickups followed by a commissioner add still credit only the later pickup.
- The owners-null test runs the real builder. A manual ledger run now records its fingerprint on failure, and a thrown run becomes an error verdict.

ALL THREE TOGETHER
- lib/league-power-pulse.ts: batch B's cut count is in the version fingerprint, batch A's change is the age rule. They are separate checks joined by "or", so neither can hide the other. The writer, the staleness gate and both what-if readers use the same version function. The test file holds both parts and passes.
- The cut count reaches pp-15 through one field and is used only for the survival simulation and the final week. The live-week change alters each team's mean and spread for this week. The two meet in the survival simulation as intended.
- FAAB reads the same count from the same loader. Bids move in the 24 leagues already reported and nowhere else because of it. The FAAB season simulation changes in batch A do not run for chopped leagues.
- ledger-8 does not feed Power Pulse figures unless the lineup realism setting is on, and it changes moves, not lineup efficiency.
- I found no figure moved by the three together that the earlier reviews missed.

CHECKS
- npx tsc --noEmit -p . : clean.
- vitest, default reporter, on the seven folders asked for plus the league Power Pulse, Manager Ledger and Positional WAR tests: 107 files, 1,606 tests, all pass, no failures.
- Database: SELECT only.

NOT CHECKED
- A browser, a screen reader, the build, and npm run verify:idp-invariant, which is still due.
- eslint was not rerun.
- Full ledger totals for cases A and B were not recomputed, only the windows that decide them.
