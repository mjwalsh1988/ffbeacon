Checked on 2026-12-24 with my own read-only queries and a code trace. No code or data was changed.

### DATA-01-01
- Verdict: NEEDS OWNER INPUT
- Severity after review: Medium
- Location correct: yes
- Reason: The facts hold. Two active player multipliers exist (0.9 and 1.07, silent, all formats), and the newest FF Beacon capture has one player with a non-zero hand offset on all 11 formats, from -531 to -987. On dynasty-ppr-sflex he is 8,884 published against 9,871 market, which moves him from 5th to 8th. lib/rankings/faq.ts:94-95 and :153 say the opposite and feed the FAQPage structured data. I found no public disclosure: app/editorial-policy/page.tsx:249-252 mentions a formula and a language model adjustment, but no hand adjustment. I lowered the severity because one player on each board is affected and nothing breaks. The question for the owner: do you want to tell readers that FF Beacon values include a few adjustments made by hand, or do you want to remove the two player adjustments so the current sentences become true?
- Fix check: safe with this change: if the owner chooses wording, change both sentences (lines 95 and 153) only when the value source is FF Beacon, and add the same fact to app/editorial-policy/page.tsx:249-252. buildRankingsFaq currently receives only the display name, so pass it a flag or the source slug and do not compare the display name. No test pins the text; lib/rankings/locale-guard.test.ts lists faq.ts only for its number formatting. Removing the adjustments is a data change that reprices the player everywhere FF Beacon values are used.
- Duplicate of: none

### DATA-01-02
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes (the copy step itself is lib/calculate-beacon-values.ts:674-712)
- Reason: My query found identical values for 415 of 415, 415 of 415 and 701 of 701 players on the three pairs, and no other FF Beacon pair fully matches. lib/calculate-beacon-values.ts:651-652 says the best ball presets "inherit byte-for-byte and are flagged placeholder until manually diverged". That placeholder flag is read only on the admin rankings page, so a visitor is never told. The page text at faq.ts:140-143 implies a best ball effect that the numbers do not contain.
- Fix check: safe with this change: do the wording step only. The new sentence should apply when the value source is FF Beacon, which is the only source that lists these formats today. Do not drop the formats as part of this fix: lib/league-format-resolution.ts prefers a best ball board for best ball leagues, and lib/league-format-resolution.test.ts:78-91 and :125-127 cover that behavior.
- Duplicate of: none

### DATA-01-03
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes
- Reason: Line 357 sorts on value alone over rows that arrive in row id order, so ties fall in a different order in each capture. lib/seed-rankings.ts:179-190 breaks ties by player_id and its comment describes this exact problem. I recomputed the top 500 with a player_id tie-break. DynastyProcess dynasty-ppr-sflex: 286 differ, 114 by 10 or more places, largest 100, and 34 of those had no value change at all while showing a move of 10 or more. FF Beacon dynasty-ppr-sflex: 124 differ, 7 by 10 or more, largest 70. The first player off by 5 or more is ranked 220 and 256. These agree with the reviewer to within a few rows; I did not limit my counts to players whose 30-day figure is shown.
- Fix check: safe as proposed. Use the same comparison as seed-rankings.ts (value descending, then player_id.localeCompare). lib/calculate-trends-staleness.test.ts tests the staleness gate, not tie order, and lib/brief-desk/bundle.ts also calls computeTrendRows and would gain the same fix. The 7-day and 90-day rank changes improve too.
- Duplicate of: none

### DATA-01-04
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, with one more place: app/tools/who-should-i-start/market-tab.tsx:169-177 also shows the 30-day range (through lib/beacon-breakdown.ts), as does lib/breakdown/metrics.ts:192-193
- Reason: Exactly 9 of the 11 FF Beacon formats have one player whose current value is outside his stored 30-day range, and no other source has any. On dynasty-ppr-sflex the range is 9,385 to 9,871 and the current value is 8,884. The code stores current_value as published (line 460) but builds the high and low from the market series (lines 423-428), and rankings-table.tsx:790-794 prints them side by side.
- Fix check: safe with this change: do not build the range from the raw published history, because a new silent adjustment would then appear as a new monthly high or low. Keep the high and low on the market series and add the newest row's formula_offset to both. The range then always contains the current value, a silent change stays silent, and sources with a zero offset are unchanged. Leave change, volatility and rank on the market series. I found no test that pins these two fields as computed.
- Duplicate of: none

### DATA-01-05
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, but incomplete. The same claim about the boards is also at app/api/og/page/[key]/route.tsx:346, app/api/og/rankings/[format]/route.tsx:97 and :169, lib/llms/llms-full-txt.ts:132 and app/guides/superflex-strategy/page.tsx:843
- Reason: app/rankings/page.tsx:135 promises "the seven-day move beside each one", while the board's movement columns are 30-day (rankings-table.tsx:775-776, and the comment at lib/rankings-board.ts:79-82). Seven-day figures appear only in the top-five Market movers lists, so they are not beside each player.
- Fix check: safe with this change: use "30-day move" in all six places listed above so the hub, share images, guide and machine-readable summary agree. Looser mentions of "seven-day movement" (app/about/page.tsx:276, app/author/michael/page.tsx:252, app/my-beacon/page.tsx:89, app/guides/fantasy-football-terms/page.tsx:640) are partly true because of the movers lists, but should be reviewed in the same pass. Leave app/about/page.tsx:417 and lib/llms/context.ts:56 alone: they describe how the window is calculated. My search found no test that pins the phrase.
- Duplicate of: none

### DATA-01-06
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, with two more places: rankings-view.tsx:486 ("500 players in" the format) and the page intro at lib/rankings-formats.ts:180 ("Every ranked player in ...")
- Reason: rankings-view.tsx:191-193 cuts the All positions view to 500 (lib/rankings-board.ts:62), and lines 268 and 486 count the cut list. The newest ranking run has 699 players on each of the 5 FF Beacon dynasty-horizon boards and 580 on each of the 2 DynastyProcess boards, so 199 and 80 are left out. I found no visible text that mentions the cap. "Nothing is held back" at faq.ts:153-154 is mainly about cost and accounts, so the heading is the clearer error.
- Fix check: safe with this change: show the cap sentence only when the full list is longer than 500 and no position is chosen, and build it from enriched.length and the cap constant, not fixed numbers. Correct lines 268, 413 and 486 and the intro together, or the page will give two different counts. lib/rankings-formats.test.ts:173-194 checks parts of the intro, but not the words "Every ranked player".
- Duplicate of: none

### DATA-01-07
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The sentence at faq.ts:120-121 is fixed text for every source. FantasyCalc's top stored value is 12,112 on dynasty-ppr-std and 11,292 on dynasty-ppr-sflex, while every other source and format pair tops out between 9,997 and 10,468. The board shows the stored value without rescaling, so the first row on screen contradicts the sentence.
- Fix check: safe with this change: do not take the figure from the rows on screen, because on a position view the first row is only the best player at that position. Pass in the top value of the full board (the first row of enriched in rankings-view.tsx) and drop the scale clause when that value is missing. Format it with toLocaleString("en-US"), which lib/rankings/locale-guard.test.ts requires in this file. No test pins the sentence.
- Duplicate of: none

Not checked
- The live pages. I made no requests to the site; what the boards show was taken from the code and the tables it reads.
- Rank movement for the other 22 source and format pairs with stable tie-breaking.
- The reviewer's "What passed" list and the note on the projections job, which are not findings.
- Whether hand adjustments are disclosed in text stored in the database, on Discord or in emails.
