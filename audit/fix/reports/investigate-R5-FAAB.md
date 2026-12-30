Investigation R5-FAAB: the manual projection sentence, and eliminated rivals in redraft

Read only. No source file changed, no SQL that writes. Checked 2026-12-30, NFL week 17.
Line numbers are from the working tree of that day.

==============================
ITEM 1. "No weekly projections for this player right now"
==============================

CAUSE
- lib/faab/outlook.ts:350 sets lastRegularWeek from settings.userDefaults.defaultLastRegularWeek.
  The stored settings row has no such key, so the code default applies: 14.
- outlook.ts:354 weeksRemaining = max(0, 14 - currentWeek + 1). From week 15 it is 0.
- With 0 weeks, outlook.ts:391-433 skips both projection reads. projectedPointsPerWeek is null
  and the position curve is empty.
- lib/faab/manual.ts:110 then returns marginal null, so app/tools/faab/manual-result.tsx:251
  builds no view and falls to FallbackResult. Line 626 prints the false sentence.
- outlook.ts:357 does write a notice about the season being over, but notices are drawn only on
  the full card, which never exists in this case. Nobody can see it.
- Projection rows were never the problem. The source resolves to sleeper (the projection engine
  switch is not set) and it holds 2,528 player rows for each of weeks 17 and 18.

SCOPE
- Not about Malik Willis. Every player, every scoring format, every league type (chopped too),
  since Tuesday 2026-12-15 00:00 Eastern, when week 15 became the live week.
- Still happening today, reproduced by running the real loader on live data.
- On the FF Beacon redraft PPR list (414 players), 304 have a week 17 projection above zero and
  get the false sentence: WR 102, RB 70, TE 41, K 32, DEF 32, QB 27. For the other 110 the words
  happen to be true.
- Defenders are worse off: the IDP switch is on, and each gets "No weekly projections are
  published for this defender right now ... so there is no bid to show." and no bid at all.
  767 defenders have a projected row for week 17.
- Malik Willis himself does not show it today. He is on injured reserve and his week 17 and 18
  rows are now "out" with 0 points, so he correctly gets the refusal sentence. On 2026-12-26 his
  week 16 row was projected (17.19 points).
- League mode is not affected. It has its own week window (league-faab.ts:417-448).

THE BID IS WRONG TOO, not only the sentence. The card is the old rank and value calculator. It
ignores projections, bid style, competition, league type, the chopped controls and market prices.
Live examples (redraft PPR, 12 teams, 9 starters, 100 of 100 FAAB, medium need):
  Player              today      with the window fixed (value / make sure / walk away)
  Justin Jefferson    75 to 95   18 / 41 / 86
  Jonah Coleman       75 to 95   9 / 26 / 24
  Travis Kelce        24 to 38   9 / 26 / 36
  Devaughn Vele       11 to 20   0 (below replacement)
  Konata Mumpfield    6 to 11    9 / 26 / 35
  Justin Herbert      3 to 6     0 (below replacement)

INTRODUCED: 70bc376e, 2026-08-06, where 14 was written into the code. dbe29219 (2026-09-19) moved
it to a setting with the same value. Hidden until week 15. Nothing from late December caused it.

SECOND BUG FOUND ON THE WAY, must ship in the same fix
- Every kicker and team defense projects 0.0 in manual mode, in every week, so the full card
  says he is no upgrade and bids 0.
- outlook.ts:220 scores them with CANONICAL_SCORING, which holds only passing, rushing and
  receiving keys (lib/draft-value/default-settings.ts:216). The dot product is 0, not null, so
  scoreWithFallback (lib/league-scoring.ts:216) never reaches the stored points column.
- Since 942b6eea, 2026-09-01. Today it is masked by the first bug. Fix only the window and all 64
  of them go from "1 to 3 FAAB" to a false 0.
- Tested with the fix below: Ka'imi Fairbairn 0.0 becomes 8.3, Cam Little 9.6, Vikings 8.9,
  Steelers 8.4.

BUILD-READY FIX

1. lib/faab/outlook.ts, new exported pure function:
     /** Weeks a standard fantasy playoff runs after the last regular week. */
     const MANUAL_PLAYOFF_WEEKS = 3;
     export function lastPricedWeek(currentWeek, lastRegularWeek): number
   Rule:
   - currentWeek <= lastRegularWeek: return lastRegularWeek. Regular season bids do not move.
   - otherwise: min(REGULAR_SEASON_WEEKS, max(currentWeek, lastRegularWeek + 3)).
   With 14: weeks 15, 16 and 17 price to week 17; week 18 prices week 18 alone; week 19 has
   nothing left. Every counted week weighs the same, as the manual average does now. The half and
   quarter weights need a bracket, which manual mode does not have.
2. loadPlayerOutlook: const pricedThrough = lastPricedWeek(currentWeek, lastRegularWeek).
   Use pricedThrough in place of lastRegularWeek at: weeksRemaining (354), toWeek of
   resolveProjectionSourceForWindow (387), loadPositionProjectionsCached (397), loadProjections
   (430) and the weeks filter (460). Keep line 351 as it is. Keep returning the real
   lastRegularWeek (549): lib/faab/market.ts:288 uses it to stay silent about "regular season
   weeks left" once the playoffs start.
3. Same file, loadPositionProjections (220): pass scoringSettings null when position is K or DEF.
   scoreWithFallback then uses the stored column, which for these two is the same in all three
   scorings. Comment why. Defender and offense branches unchanged.
4. Notices. When currentWeek > lastRegularWeek and weeksRemaining > 0, add NEW:
   "Most fantasy playoffs have started, so this bid counts weeks 15 to 17." with the real weeks,
   or "Most fantasy playoffs have started, so this bid counts week 17 only."
   Delete the weeksRemaining === 0 notice at 357-361. It is replaced by step 5.
5. app/tools/faab/manual-result.tsx: when the outlook on screen is for this player and
   weeksRemaining is 0, FallbackResult says NEW:
   "The NFL regular season is over, so there are no weeks left to project. This is priced on ranking and market value, and there is no chance-to-win figure."
   Defender NEW:
   "The NFL regular season is over, so there are no weeks left to project. No value source ranks defenders, so there is no bid to show."
   Pass a separate prop for this, not `error`. The kicker "Rough estimate, no projections
   available" stays. The defender form must also reach liveSummary through `unpriced`. The old
   sentence at 626 stays for a player who truly has no projection.
6. components/faab/impact-grid.tsx:58-62, manual only: label "Weeks left" with the unseen text
   " regular season weeks" would be false in week 15. Change to label "Weeks counted" and extra
   " in this bid".
7. app/admin/faab/faab-settings-manager.tsx, hint of "Last regular season week", add:
   "After it, manual mode prices the three playoff weeks that follow."
   Do not solve this by raising the setting to 17: that would change every regular season bid.

CACHE: outlook.ts:279 "faab-position-projections" becomes "faab-position-projections-v2". The
shape is the same, but the kicker and defense figures change under an unchanged key and the entry
lives 24 hours. The week window is already in the key.

TESTS
- New lib/faab/outlook-window.test.ts. lastPricedWeek with 14: 10 gives 14, 14 gives 14, 15, 16
  and 17 give 17, 18 gives 18, 19 gives 18 (so 0 weeks). With 17: 18 gives 18.
- loadPlayerOutlook in week 17 (mocks as in outlook-shown.test.ts): asks for weeks 17 to 17,
  projection not null, curve not empty, new notice present, lastRegularWeek still 14.
  Week 10: asks for 10 to 14, no new notice. Week 19: no projection read, weeksRemaining 0.
- K and DEF pass null scoring; WR and TE pass the canonical map; a defender passes idp123.
- One test through the real loadAdjustedProjections with a DEF stat line whose stored points are
  12.51: the result is above 0.
- manual-result: weeksRemaining 0 shows the season-over sentence and not "No weekly projections",
  for a normal player and for a defender, on screen and in the live region.
- lib/faab/reserve-bid.test.ts: its manual case runs in week 16 with the setting at 15 and relies
  on no curve being read. It will now read one, so add a mock for the curve reads. Its two
  expected answers do not change.

==============================
ITEM 2. Eliminated rivals, redraft leagues only
==============================

CURRENT BEHAVIOR (lib/faab/league-faab.ts)
- aliveSet (399-402) is every roster unless the league is chopped. A redraft team knocked out in
  week 15 is still a rival in:
  - the interest loop, 842-899 (skip at 850): interestedRivals, rivalsChecked, rival worth;
  - auctionRivals, 1160-1187 (filter at 1162): THE PRICE, through simulateAuction. Even a team
    that would not start him throws a stray bid;
  - rivalBudgets, 920-924: money sentences only for these leagues. It moves no redraft bid; the
    only pricing use is the dynasty-only branch at ladder.ts:438-443;
  - rivalRows and rivalsNotInterested, 1618-1652: the table;
  - the contested bar in ladder.ts:327-330, a share of rivalsChecked.

THE RULE
A rival is left out of the price when ALL of these hold:
1. The bid is priced under the playoff rule: `situation !== null` (781). That already means not
   chopped, currentWeek >= the league's playoff start, and the playoff value setting on.
2. The league is redraft: `!valueContext.isKeeperLeague` (league-load.ts:478), the same test that
   already decides the reader's own card at 1560. True for dynasty format or Sleeper type 1 or 2.
3. playoffSituation for that rival returns kind "eliminated": lost a title game, or missed the
   playoffs. A team in a third place or toilet bowl game is eliminated, as the reader's own is.
Kept as rivals: alive, on a bye, and every "unknown" (no bracket, result not in yet). Never guess.
If the league is "over" or has no playoffs, nobody is left out and nothing changes.

HOW ELIMINATION IS KNOWN
playoffSituation in lib/faab/playoff-weights.ts:121, which reads playoffStates in
lib/power-pulse/playoffs.ts, the owner of that figure. Call it per rival. Write no second test.

BUILD
1. lib/faab/playoff-weights.ts, new pure function beside playoffSituation:
     export function eliminatedRivalIds(league, teams, myRosterId, currentWeek, scores?):
       { out: Set<number>; needsScores: boolean }
   It loops the other rosters through playoffSituation. needsScores is true when any is
   "unknown" for reason "results".
2. lib/faab/league-faab.ts, after the situation block (after 794) and before 829:
   - hoist the loadCompletedResults answer into a variable so it is read at most once;
   - when rules 1 and 2 hold, call eliminatedRivalIds. If needsScores, read the scores (or reuse
     them) and call again. A failed read throws, as it does today for the reader's own team;
   - do not feed the scores back into the reader's own situation;
   - const isRival = (id) => aliveSet.has(id) && !outRivals.has(id).
   Use isRival at 850, 1162 and 1621. LEAVE rivalBudgets (920) on aliveSet: a team that is out can
   still file a claim, so "nobody left in the league can outbid you" must keep counting its
   money. No redraft bid depends on it.
3. lib/faab/types.ts MarketRead and MarketInput: add rivalsOut: number, 0 everywhere else
   (manual, chopped, dynasty, regular season). buildMarket passes it through.
4. lib/faab/ladder.ts:329: use (market.rivalsChecked ?? 0) + market.rivalsOut for the contested
   share, so the bar stays where it is now. Otherwise a smaller rival count lowers the bar and
   could switch on the "empty the clip" range, raising a bid.
5. Not touched: weekWeights, the reader's own worth, walk-away formula, dynasty blend, chopped.

SENTENCES (only when rivalsOut > 0; every other case keeps today's words)
- Notice, pushed in league-faab.ts when curve is not null and there is a bid. NEW:
  "5 teams are out of the playoffs. They can still bid, but this price and the chance to win do not count them."
  One team: "1 team is out of the playoffs. It can still bid, but this price and the chance to win do not count it."
- lib/faab/reasons.ts (pass rivalsOut): "No other team still in the playoffs would start him." and
  "2 teams still in the playoffs would start him." with ", 1 of them with a starter out." as now.
- lib/faab/ladder.ts describe(): for 0 interested, "No other team still in the playoffs would start
  him, so expect little competition." For 2 or more, "2 rivals still in the playoffs would start
  him too, so expect company."
- lib/faab/market.ts rivalNeedSignal detail: "2 of the 5 other teams still in the playoffs would
  start him." plus the existing "Expect company." or "Light competition."; for 0, "None of the 5
  other teams still in the playoffs would start him."; when only one is checked, "The one other
  team still in the playoffs would start him." or "... would not start him."
- components/faab/market-card.tsx:43-49: the same sentences as rivalNeedSignal, from one helper.
- components/faab/rival-table.tsx (new prop rivalsOut from view.market): "Nobody else still in the
  playoffs would start him." and "3 other teams still in the playoffs would not start him."
Headlines, live region, copy text and share image need no change.

CACHE KEYS: none to version. A league bid is not cached (no unstable_cache and no table in
app/tools/faab/actions.ts, app/actions/waivers.ts or lib/faab/league-faab.ts), and the cached
inputs (price cells, rankings, free agents) keep their shape. No migration.

TESTS (lib/faab/league-faab.calculation.test.ts, "bids in the fantasy playoffs", fourTeams helper)
- Redraft, week 16, two of four out: rivalsChecked 1, rivalsOut 2, neither team in rivals or
  rivalsNotInterested, sure bid not above the same case with the results unknown.
- Same case with world.keeper true: the whole report equals today's, rivalsOut 0. Capture first.
- Regular season week, and chopped: unchanged, rivalsOut 0.
- No bracket: every rival kept, rivalsOut 0.
- Results late but scores stored: the loser is left out. Tie or missing score: kept.
- Failed score read rejects.
- A rival on a bye in week 15 is kept; a rival that missed the field is left out.
- An eliminated rival holding the most money still sets richestRivalBudget.
- Reader eliminated: still "Bid the minimum"; the notice appears.
- ladder.test.ts: contested bar with rivalsChecked 5 and rivalsOut 6 equals the bar for 11.
- reasons, market, rival table and market card: words with rivalsOut 0 are byte for byte today's.

BEFORE AND AFTER ON REAL LEAGUES (built and run; the rule was patched in memory, no file changed)
Folder: C:/Users/mjwal/AppData/Local/Temp/claude/s/796810306153/scratchpad/faab
Read-only harness (blocks every request that is not GET or HEAD). It prices the best free QB, RB
and WR in all 57 redraft FAAB leagues holding a bracket, plus 4 keeper and 6 dynasty leagues. For
the builder, from the project root in Git Bash, before editing and again after, close together:
  D=<that folder>; HARNESS_DIR="$D" OUT="$D/real-before.json" npx vitest run --config "$D/vitest.config.ts" "$D/bids.test.ts"
  node "$D/cmp.mjs" "$D/real-before.json" "$D/real-after.json"
Leave PROTO unset: that switch is the in-memory patch. A run takes about 2 minutes.
Result of my run (before.json against after.json):
- Redraft, 171 bids: 19 changed, every one downward, none up. Rival counts fell in all 171. Most
  bids did not move because the player would only sit on the bench, or the price was already low.
- Keeper 12 and dynasty 16: no figure changed.
- The walk-away figure moved in none of them. 117 of the 171 were bench-only players.
- Examples (value bid; make sure bid):
    12 teams, 2 alive, Tyrone Tracy Jr., budget 81 of 300: 66 to 0; 81 to 1
    12 teams, 6 out, Tyrone Tracy Jr., budget 84 of 100: 28 to 11; 38 to 12
    10 teams, 6 out, Jameis Winston, budget 992 of 1000: 98 to 1; 123 to 1
    10 teams, 4 out, Jameis Winston, budget 65 of 100: 22 to 12; 28 to 24
- The prototype did not include step 4 or any wording change, so those are untested.

WORTH TELLING THE OWNER (not a question, it follows from the approved rule): in the last round
only one rival is left, so the value bid for a useful player can fall to 0 or 1. If a knocked-out
team bids anyway, that bid loses. The new notice says so.

OWNER QUESTION: none.
DATABASE STEP: none. DASHBOARD STEP: none.

Not checked: the live page in a browser, or a screen reader.
