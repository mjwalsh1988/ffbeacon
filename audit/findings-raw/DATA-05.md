Covered: Trade Calculator player and pick values, Beacon Steals (draft value) and room and rookie ADP figures, stored On The Clock draft snapshots, and how traded picks are valued, all by reading code and running read-only queries on 2026-12-24.

What matched (no finding):
- 20 sampled players on FF Beacon, Dynasty PPR superflex: stored current value equals the newest value history row for all 20. The same comparison on every row of 11 source and format pairs (about 5,000 rows) had 0 mismatches.
- 16 FF Beacon mid-round picks (4 seasons, 4 rounds, Dynasty PPR superflex): each equals the stored baseline times 0.85, with a stored 0.9 manual adjustment on rounds 3 and 4 of 2027 and 2028.
- Beacon Steals: all 8 formats, 3,768 rows. Value, rank, market ADP and room ADP all equal their source rows, 0 mismatches.
- Rookie ADP for 2026 Dynasty PPR superflex, recomputed from 102 drafts: 236 of 236 rows match.
- Draft snapshot 1366856177459167232 (414 players): ranks, value order and values all match history at the draft date, 0 mismatches. 28 deep players in it have no ADP although the ADP table has one; none is in the top 150, and the code comment at lib/on-the-clock/history-lookup.ts:554 describes the already fixed cause.

### DATA-05-01
- Category: Data accuracy
- Severity: Medium
- Title: Traded rookie picks that have already been used are not valued as the player taken in league trade grades
- What is wrong: When a league trade included a rookie pick and that rookie draft has since finished, the league trade feed still prices the pick as a generic early, mid or late pick. A 2023 to 2025 pick gets no value at all. On The Clock's trade history values the same kind of pick as the player who was taken, so one trade can read differently in two places, and the winner shown in the league feed can be wrong.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\league-signal-check.ts:422 (rookie path), lib\league-startup-picks.ts:261 (only startup drafts are read), lib\trade-analyzer.ts:399 (fallback path); compare lib\on-the-clock\trade-history.ts:248. Shown on /leagues/[league_id] trade views.
- Evidence: Counting stored trades with a pick from a season whose completed drafts in that league were all 6 rounds or fewer: 2026 has 2,210 trades (4,014 picks) in 308 leagues; 2023, 2024 and 2025 have 240, 384 and 597 trades. The selections are already captured for 3,999 of the 4,014 picks from 2026 and for all of the earlier ones. FF Beacon Dynasty PPR superflex currently prices a 2026 late 1st at 3,482, while the players taken in the last third of round 1 now average 2,417 (median 2,497, 386 picks). For a mid 1st it is 3,959 against an average of 3,029 (392 picks). No FF Beacon pick price exists before 2026. The file header at lib\league-signal-check.ts:22 says rookie picks were left untouched on purpose, so this is a known scope limit and not a slip.
- How checked: read-only query and code trace
- Proposed fix: For a completed rookie draft, resolve the pick through its stored seat and draft_selections, as startup picks already are, and grade it as that player. Keep the generic price when the seat or selection is not known.
- What the fix could break: Grades on existing league trades will change, including Would You Rather and other readers of the same function. A season that ran both a startup and a rookie draft needs the existing trade-date rule applied in reverse. A pick and the player it became must not be counted twice on one side.
- Needs database change: no
- Effort: medium
- Confidence: high, the code path and row counts agree; the trade counts cover stored trades, not trades confirmed on screen

### DATA-05-02
- Category: Data accuracy
- Severity: Medium
- Title: FF Beacon still publishes 2026 rookie pick prices frozen since September 7
- What is wrong: The outside market stopped pricing 2026 picks on September 7 because that draft had happened. The FF Beacon build keeps copying the last price it saw and stamps it with today's date every night. A visitor pricing a 2026 pick in the Trade Calculator gets a number that looks current but has not moved in over three months.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\calculate-beacon-values.ts:745-761; read by lib\draft-pick-snapshot.ts:33, lib\signal-check\values.ts:178 and lib\pick-pricing.ts:40. Pick suggestions for any typed year come from app\api\signal-check\search\route.ts:85. Page: /tools/trade-calculator
- Evidence: FF Beacon's 2026 mid 1st (Dynasty PPR superflex) is 3,959 in every capture from the week of 2026-09-07 through 2026-12-24. The newest FF Beacon capture has 12 pick slots for 2026 in each of 5 dynasty formats; the newest KTC capture has none. lib\draft-pick-snapshot.ts:23 says a slot the source stopped publishing should be absent and not carried forward. Because FF Beacon is the backup for other sources, a KTC reader's 2026 pick also falls back to this frozen price.
- How checked: read-only query and code trace
- Proposed fix: In the build, use only the newest KTC capture per format, which is the rule loadLatestPickSnapshot already follows, so spent picks drop out.
- What the fix could break: If done before DATA-05-01, league trades with 2026 rookie picks would show no market value where they now show a price, so do that one first. Signal Check looks back 14 days, so old rows would linger for two weeks. A partial KTC capture would drop slots, so the build should check that the capture is complete. A league that has not yet held its 2026 draft would lose its pick prices.
- Needs database change: no
- Effort: small
- Confidence: high, the flat price and the carry-forward code agree

### DATA-05-03
- Category: Data accuracy
- Severity: Medium
- Title: Some locked draft reviews mix June player values with pick values from a later date
- What is wrong: For a draft that finished before FF Beacon began storing values on June 13, 2026, the locked review uses player values from June 13. Its future pick values come from the day someone first opened the review, which can be months later. The review's own note gives only the June date, and trades of players for future picks are judged on two different dates.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\on-the-clock\history-lookup.ts:371-380 (newest picks used when none exist before the draft); the note is app\tools\on-the-clock\on-the-clock-client.tsx:4041. Page: /tools/on-the-clock
- Evidence: 15 stored dynasty snapshots are affected, and all 15 contain trades with future picks. In each, the stored 2027 mid 1st equals the price on the lock date and not the price on the value date. For the superflex formats the June 13 price was 5,629, but the snapshots hold 4,644 to 4,903; the Dynasty PPR one holds 5,228 against 6,012. One of the 15 was locked on 2026-12-24, so new ones are still being made. 8 of the 15 are the newer version that also stores draft grades.
- How checked: read-only query and code trace
- Proposed fix: When no pick row exists at or before the draft date, take the earliest capture after it, as the player values already do.
- What the fix could break: Nothing for drafts after June 13. Existing locked reviews do not change unless they are rebuilt, and a rebuild could change awards and grades people have already seen.
- Needs database change: no (only if the owner chooses to rebuild the 15 stored reviews)
- Effort: small
- Confidence: high, all 15 rows show the mismatch

### DATA-05-04
- Category: Data accuracy
- Severity: Low
- Title: Rookie drafts label expert rookie rankings as Sleeper ADP
- What is wrong: In a rookie draft, the number shown as Sleeper ADP is an expert consensus rookie ranking from another provider. Sleeper does not publish rookie ADP. A visitor reads "taken 5 picks after Sleeper ADP" as where real Sleeper drafts take the player, which is not what was measured.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\tools\on-the-clock\on-the-clock-client.tsx:4048, app\tools\on-the-clock\available-list.tsx:246 and :385, lib\on-the-clock\adp.ts:208-209; the data comes from lib\sync-rookie-adp.ts:7-13 and :240. Page: /tools/on-the-clock
- Evidence: lib\sync-rookie-adp.ts stores the expert consensus rank under the "rookie" key and states that Sleeper's own rookie field is never filled. 12 of 49 stored draft snapshots use that key, and the snapshot note has no branch for it.
- How checked: read-only query and code trace
- Proposed fix: When the board's ADP key is "rookie", say "rookie consensus rank" in place of "Sleeper ADP" in the note, the column label and the pick labels.
- What the fix could break: Tests that match the current wording. Text stored inside already locked awards would keep the old wording.
- Needs database change: no
- Effort: small
- Confidence: high on the data source, medium on the full list of labels, because not every string was traced to a rookie room

Not checked:
- What the pages show on screen. No browser or sign-in was used, so no displayed number was compared with the stored one.
- Whether trades counted in DATA-05-01 change winner once the used pick is valued as the player. Grades were not recomputed.
- Value order and values in the other 48 draft snapshots. For those, only the ADP figures were compared with the stored ADP rows.
- The Beacon Steals score, gap and category math. Only its inputs were compared with their source rows.
- The rookie draft guide's rendered figures and its price history chart.
- Room ADP recomputation for any cohort other than 2026 rookie drafts in Dynasty PPR superflex.
- Whether the outside sources' own numbers are right at the origin.
