Covered: all 24 source and format pairs claimed by the 4 active sources (FF Beacon 11, KTC 5, FantasyCalc 6, DynastyProcess 2), checked with read-only queries on 2026-12-24 for board value against stored value, rank order, trend arithmetic, identical formats and freshness, plus a code trace of the rankings pages. The live boards could not be compared (see Not checked).

What passed, for the record:
- Values: on every pair, the value each ranking was built from equals the stored current value for every ranked player, not only the top 25 (0 mismatches). For the top 25 of each pair, the current value also equals the newest history row (0 mismatches in 600).
- Order: ranks run 1 to N with no gaps or repeats, and value never rises as rank falls (0 cases on any pair).
- Value trends: for the top 25 of each pair, the 7-day and 30-day change equal the difference of the stored history points, on the market value before hand adjustments (0 mismatches in 600 each).
- Freshness: KTC, FantasyCalc, DynastyProcess, FF Beacon, derived rankings and market signals each recorded 10 successful runs in the last 10 days, and none failed. The newest captures on 2026-12-24 were 07:00 UTC for KTC, 08:00 for FantasyCalc and 09:30 for FF Beacon. DynastyProcess is weekly and its newest capture is 2026-12-18. KTC, FantasyCalc and FF Beacon have a capture on each of the last 35 days.

### DATA-01-01
- Category: Privacy and trust
- Severity: High
- Title: The rankings page says nothing is hand-ranked, but a top-10 player is marked down by hand
- What is wrong: FF Beacon is the default source, and its boards currently cut one player's value by 10 percent through an owner adjustment. That moves him from 5th to 8th on the dynasty superflex board. The questions section under the same board tells visitors the order "moves with the market rather than with one person's opinion" and that "Nothing here is hand-ranked". For this player that is not true, and I found no notice on the board. The same text is also sent to search engines as structured data.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\rankings\faq.ts:94-95 and :151-154; the adjustment is applied in lib\calculate-beacon-values.ts:413-437; the structured data is built in components\rankings\rankings-view.tsx:295-306. URL paths: /rankings/[format], all 11 FF Beacon formats.
- Evidence: beacon_manual_signals has 2 active player rows, multipliers 0.9 and 1.07, both marked silent and both applying to all formats. In the 2026-12-24 FF Beacon rows, 1 player has a non-zero hand adjustment on all 11 formats, from -531 to -987. On dynasty-ppr-sflex the stored value is 8,884 and the market value is 9,871. The other active adjustment leaves no difference between market and published value today. Four draft pick adjustments (0.9) are also active.
- How checked: read-only query, and code trace
- Proposed fix: Owner decision. Either change the two sentences when the source is FF Beacon (for example, "Values come from the market, and we adjust a few players by hand"), or remove the active player adjustments. The wording can stay as it is for the other three sources.
- What the fix could break: The wording change is low risk, though any test that pins the FAQ text would need updating. Removing the adjustments would change values everywhere FF Beacon values are used, including trade tools and league pages.
- Needs database change: no
- Effort: small
- Confidence: high, because the adjustment rows, the stored values and the page text were all read directly

### DATA-01-02
- Category: Data accuracy
- Severity: Medium
- Title: The three best ball boards are exact copies of the redraft and dynasty boards
- What is wrong: Every player has the same value on each best ball board as on its regular counterpart. The page still tells visitors that best ball "lifts boom-or-bust players", which these numbers do not do. A best ball drafter would think the prices were adjusted for the format. It also breaks the project's own rule that a source must not list a format whose values are identical to another's.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\beacon\derived-formats.ts:36-38 (the "identity" copies); lib\rankings\faq.ts:140-143 (the claim). URL paths: /rankings/bestball-ppr-std, /rankings/bestball-ppr-sflex, /rankings/bestball-dynasty-ppr-sflex
- Evidence: Identical values for 415 of 415 players (bestball-ppr-std and redraft-ppr-std), 415 of 415 (bestball-ppr-sflex and redraft-ppr-sflex) and 701 of 701 (bestball-dynasty-ppr-sflex and dynasty-ppr-sflex). No other pair of formats within a source is fully identical. TE premium boards match their base on 395 of 415 or 681 of 701 players, which is expected because only tight ends change.
- How checked: read-only query, and code trace
- Proposed fix: Smallest honest step: replace the boom-or-bust sentence with one that says these boards use the regular redraft or dynasty values. Longer term, either build a real best ball adjustment or drop the three formats from FF Beacon's supported list.
- What the fix could break: The wording change is safe. Dropping the formats would remove three public pages and could leave best ball leagues without a matching format, so it needs its own plan.
- Needs database change: no for the wording, yes if the formats are dropped
- Effort: small for the wording, large for a real best ball model
- Confidence: high, because every player was compared and the copy step is explicit in the code

### DATA-01-03
- Category: Data accuracy
- Severity: Medium
- Title: Players with tied values show rank movement that did not happen
- What is wrong: The board breaks ties between equal values the same way every night, but the job that works out "Rank 30d" does not. It leaves tied players in the order of a row id, which differs from one capture to the next. Lower on the boards, players can appear to gain or lose many places when only the tie order changed. The top of the board is not materially affected.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\calculate-trends.ts:357 (sorts on value only; rows arrive ordered by id, line 154). The board's own tie-break, with a comment describing this exact problem, is at lib\seed-rankings.ts:179-190. Shown at components\rankings-table.tsx:858-892. URL path: /rankings/[format]
- Evidence: I recomputed 30-day rank change with ties broken by player id. DynastyProcess dynasty-ppr-sflex: 283 of the players shown in the top 500 have a different stored figure, 111 of them off by 10 places or more, and the largest gap is 100. In 30 of those cases the player's value did not change at all but the board reports a move of 10 or more places. FF Beacon dynasty-ppr-sflex: 124 differ, 7 of them by 10 or more, with a largest gap of 70. The first player off by 5 or more places is ranked 220 on DynastyProcess and 256 on FF Beacon. On DynastyProcess, 371 of 580 players share a value with someone else.
- How checked: read-only query, and code trace
- Proposed fix: Add player_id as the second sort key at line 357, matching seed-rankings.ts.
- What the fix could break: Little. Rank movement figures lower on the boards will shift once on the next nightly run, and tests that pin a tie order may need a look. Tied players who really did move will still show movement.
- Needs database change: no
- Effort: small
- Confidence: high on the cause; the counts are for the two pairs recomputed, not all 24

### DATA-01-04
- Category: Data accuracy
- Severity: Low
- Title: One player's current value sits below his own 30-day low
- What is wrong: The player details panel shows a 30-day range and then "now" with today's value. For a player with a hand adjustment, the range uses the value before the adjustment and "now" uses the value after it. The panel therefore contradicts itself, showing a current price lower than the lowest price of the month.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\calculate-trends.ts:400-401 and :423-428; shown at components\rankings-table.tsx:781-798. URL paths: /rankings/[format] details panel. lib\player-profile.ts:381 and lib\beacon-breakdown.ts:251 also read these columns.
- Evidence: 1 player, on 9 of the 11 FF Beacon formats. On dynasty-ppr-sflex the range is 9,385 to 9,871 and the current value is 8,884. No other source has a value outside its range.
- How checked: read-only query, and code trace
- Proposed fix: Compute the 30-day high and low from the published value, and leave the change and volatility figures on the market value.
- What the fix could break: A new adjustment would then show up as a new low or high on the day it is applied, which the silent setting is meant to avoid. Check the other readers of these two columns first.
- Needs database change: no
- Effort: small
- Confidence: high, because the stored figures and the display code were both read

### DATA-01-05
- Category: Microcopy
- Severity: Low
- Title: The rankings hub promises a seven-day move that the boards no longer show
- What is wrong: The hub tells visitors each board shows "the seven-day move beside each one". The boards now show 30-day movement beside each player. The seven-day figures appear only in the top-five movers lists lower on the page.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\rankings\page.tsx:135; the board's 30-day columns are at components\rankings-table.tsx:108-149. URL path: /rankings
- Evidence: The hub text quoted above, against the board columns labeled "Rank 30d". The comment at lib\rankings-board.ts:79-82 says the table columns became 30-day on 2026-09-21.
- How checked: code trace only
- Proposed fix: Change "seven-day move" to "30-day move".
- What the fix could break: Nothing expected.
- Needs database change: no
- Effort: small
- Confidence: high, because both texts are in the current code

### DATA-01-06
- Category: Data accuracy
- Severity: Low
- Title: The full board stops at 500 players but says it shows every ranked player
- What is wrong: The All positions view is cut to the top 500. The heading above it still says "Every ranked player, in one sortable view", and the questions section says nothing is held back. On the FF Beacon dynasty boards about 200 ranked players are missing unless the visitor filters by position, and I found no text that says so.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\components\rankings\rankings-view.tsx:191-193 (the cut), :268 (the "Players ranked" figure counts the cut list) and :413 (heading); lib\rankings\faq.ts:153-154. URL paths: the four dynasty boards and the best ball dynasty board on FF Beacon, and the two DynastyProcess boards.
- Evidence: FF Beacon has 699 ranked players on each of its 5 dynasty formats, and DynastyProcess has 580 on each of its 2. The cap is 500, so 199 and 80 players are left out.
- How checked: read-only query, and code trace
- Proposed fix: Keep the cap and say it, for example "Top 500 of 699. Pick a position to see everyone." Use the full count for the "Players ranked" figure.
- What the fix could break: Little, since it is text and one count. Raising the cap instead would make the page heavier.
- Needs database change: no
- Effort: small
- Confidence: high, because the cap and the stored counts were both read

### DATA-01-07
- Category: Microcopy
- Severity: Low
- Title: The value scale explanation is wrong for FantasyCalc dynasty boards
- What is wrong: The questions section tells every reader that the most expensive player sits near 10,000. On the FantasyCalc dynasty boards the top player is well above that. A reader who uses that scale to judge a price would be misled.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\rankings\faq.ts:120-121. URL paths: /rankings/dynasty-ppr-std and /rankings/dynasty-ppr-sflex with FantasyCalc chosen
- Evidence: The top stored value is 12,112 on dynasty-ppr-std and 11,292 on dynasty-ppr-sflex for FantasyCalc. The top value on every other pair is between 9,997 and 10,468.
- How checked: read-only query, and code trace
- Proposed fix: Use the top value already in the rows on screen in that sentence.
- What the fix could break: Nothing expected beyond a test that pins the sentence. On a position view the sentence should say it means the top player at that position.
- Needs database change: no
- Effort: small
- Confidence: high, because the sentence is fixed text and the values were queried

Not checked
- Live boards against stored values. Six GET requests and one HEAD request to /rankings pages returned status 429 with Vercel's bot challenge (X-Vercel-Mitigated: challenge). I did not try to get around it. What the boards show was taken from the code that builds them and the tables they read, so the 15-minute page cache was not verified.
- Stored values against the outside sources' own sites. Only the site's copy was checked.
- Rank movement for the other 22 source and format pairs with stable tie-breaking (DATA-01-03 recomputed two).
- 7-day and 30-day value change below rank 25, and all 90-day figures.
- The community rankings board, the IDP rankings page, and draft pick values.
- Whether the two "silent" adjustments are explained anywhere outside the rankings pages, About, the guides, the player profile components and the machine-readable site summary, which I searched by keyword only.
- Weekly projections are outside this pass. In passing: the build-beacon-projections job failed on December 22, 23 and 24 with a database timeout. A fix was committed later on December 24 (ab4889d9) and the week 16 to 18 rows were rebuilt at 18:35 UTC that day, but no scheduled run since the fix had been recorded when I looked.
