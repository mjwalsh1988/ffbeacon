Covered: every read of weekly projections and projection accuracy in the code, stored 2026 projections against their stat lines and the schedule, a full recompute of the blended PPR accuracy rows, the waiver wire board logic, and the roster-rate table against the stored rosters. Code trace plus read-only SELECT queries, 2026-12-24 (live week 16).

What was confirmed to be right (no finding):
- Projection source: every page-facing read of player_weekly_projections names one source. The site-owned engine is not switched on in the settings row, so readers correctly get the Sleeper source. The only reads that take every source are the accuracy calculator and the admin scoreboard, both by design.
- Stored points: for all 841 quarterbacks, running backs, receivers and tight ends projected above zero in weeks 15 and 16, PPR, half PPR and standard points match a recompute from the stored stat line to within 0.08 points.
- Accuracy: all 877 blended PPR rows for the Sleeper source were recomputed from projections and stats. Weeks projected, weeks played, weeks beaten, beat rate, availability, average difference and average ratio had zero mismatches. The formula itself is questioned in DATA-03-01.
- Opponents: no 2026 projection row that names an opponent disagrees with the stored schedule in any week, and no player projected above zero lacks an opponent.
- Roster rates: all 2,792 players and the 1,742 league total match a recount from stored rosters (largest gap 4 leagues, from syncs since the morning build). The age of those rosters is questioned in DATA-03-02.
- Waiver board, live week on: the code keeps only players whose projection rounds above 0.0, claims a bye only when the schedule is complete, and says "No team" or "Opponent not available" where true.

### DATA-03-01
- Category: Data accuracy
- Severity: High
- Title: Availability shows about 100 percent for players who missed much of the season
- What is wrong: The start or sit tool prints an "Availability" percentage that is meant to show how often a player actually takes the field. A week only counts if his projection was above zero, but once he is ruled out his projection is stored as zero (or is missing), so the missed week is dropped from the count. A player who sat out five or more games therefore still reads as almost perfectly available. The page also says a missed week counts as a miss, which is rarely true in practice, so beat rates are flattered as well.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\calculate-projection-accuracy.ts:763 (skips projections of zero or less) and :854 (the rate); out weeks are stored as zero by C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\sync-weekly-projections.ts:182-197. Shown at C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\tools\who-should-i-start\reliability-tab.tsx:193 (explanation at :145) and start-sit-card.tsx:467, URL /tools/who-should-i-start. Described at app\guides\how-ff-beacon-works\page.tsx:347-352. Also used as a multiplier in lib\power-pulse\project.ts:128 and lib\draft-value\engine.ts:216.
- Evidence: 94 players have at least 5 weeks marked out and at least 4 projected weeks in 2026 weeks 1 to 15. They total 627 out weeks, and in only 9 of those did the player have a game played. Their stored blended availability averages 99.3 percent: 91 of 94 are at 95 percent or higher and 83 show exactly 100 percent. Earlier seasons have the same gap: for the four main positions, 2025 holds 17 out rows and 27 unprojected rows against 6,165 projected ones, so most missed weeks have no row at all.
- How checked: read-only query
- Proposed fix: Count a week marked "out" as a scheduled week the player missed, for availability only. For past seasons with no out rows, use the weeks his team played. Decide separately whether beat rate should include those weeks, and make the sentence on the page match. A copy-only stopgap is to relabel the figure "Played when projected".
- What the fix could break: Availability feeds Power Pulse, Positional WAR, draft value, FAAB and the lineup tools, so a true figure would lower projections for injury-prone players across the site (up to 30 percent at the current floor). A player back from injury could be marked down too hard. Separate the displayed figure from the multiplier first, and backtest before changing the multiplier.
- Needs database change: no for counting out weeks inside the existing column; yes if the displayed figure gets its own column
- Effort: medium
- Confidence: high, because the stored rows reproduce exactly from the code and the out weeks were checked against actual games played

### DATA-03-02
- Category: Data accuracy
- Severity: High
- Title: Waiver wire "rostered" percentages are built mostly from rosters over a month old
- What is wrong: The waiver pages say how many synced leagues already roster a player and that the figure is rebuilt nightly. The nightly rebuild recounts whatever rosters are stored, and most leagues are only refreshed when somebody opens them. Players who became popular recently look far more available than they are, and players who were dropped weeks ago still look rostered. The percentage also decides who is on the board (under 70 percent) and feeds the ranking, the bid and the written reason.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\supabase\migrations\0292_player_roster_rates.sql:119-129 (no check on roster age); C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\waiver-wire\load.ts:420-426 (the 70 percent cut) and :578, :597 (bid and score); wording at C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\waiver-wire\[week]\page.tsx:227. URL paths /waiver-wire and /waiver-wire/week-16.
- Evidence: Of 1,742 leagues counted, 1,152 (66 percent) were last refreshed more than 30 days ago and 703 (40 percent) more than 60 days ago. Against the 299 leagues refreshed in the last 14 days, 134 players differ by more than 10 points and 34 by more than 20. Examples, shown then recent: Harrison Wallace 13.1 and 64.2 percent, Sean Tucker 30.2 and 73.9 percent, Tommy Tremble 16.1 and 56.2 percent, all with a week 16 projection above 9 points. 10 players under the 70 percent cut are at or over it in recent leagues, and 21 are the other way round. Redraft leagues alone show the same pattern (Sean Tucker 11.1 against 57.9 percent).
- How checked: read-only query
- Proposed fix: In refresh_player_roster_rates, count only leagues refreshed within a recent window (for example 21 days) in both the count and the total, and fall back to a wider window when too few qualify. Say the window on the page. Until then, state on the page that many of the rosters are weeks old.
- What the fix could break: The sample shrinks (299 leagues at 14 days, 590 at 30 days) and may lean toward more active or dynasty leagues. The board membership, order and bids would shift the night it ships. Other readers of player_roster_rates should be checked first.
- Needs database change: yes
- Effort: small
- Confidence: high that the rosters are old; medium on the exact size of each gap, because recently opened leagues are not a random sample

### DATA-03-03
- Category: Data accuracy
- Severity: Medium
- Title: Past waiver wire pages say "as it stood" but use today's rosters and rankings
- What is wrong: A page for a week already played is introduced as that week's wire "as it stood". The list is really rebuilt from today's rankings, values and roster percentages. A player who was the best pickup of week 3 and is now rostered nearly everywhere disappears from the week 3 page, and the FAQ then names somebody else as that week's top add. A note lower on the page says availability is current, which contradicts the introduction.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\waiver-wire\[week]\page.tsx:423-424 (introduction), :459-466 (the contradicting note), :206 (top add answer), :157 (indexable); C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\waiver-wire\load.ts:362-364 and :420-435 (current rankings and rates for every week). URL paths /waiver-wire/week-1 through /waiver-wire/week-15.
- Evidence: loadRosterRates and loadRankedUniverseCached take no week. player_roster_rates holds one current row per player and season, all computed 2026-12-24, so no past availability is stored. All 15 past weeks are published and marked indexable.
- How checked: code trace only for the page; read-only query for the single snapshot
- Proposed fix: Change the introduction and the "top add" FAQ answer on past weeks to say the list uses today's rosters and rankings. To keep a true record, save each week's board when the week ends and show that copy.
- What the fix could break: Nothing for the wording change. Saved boards need a new table and a decision about which formats and sources to keep.
- Needs database change: no for the wording; yes for saved boards
- Effort: small
- Confidence: high, because the loader has only current figures to read

### DATA-03-04
- Category: Data accuracy
- Severity: Low
- Title: Switching on the site's own projections would leave player pages on the old ones
- What is wrong: This has no effect today because the site's own projection engine is off. If it is switched on, each page uses it only when it has at least as many rows as Sleeper for the weeks that page covers. Player pages check the whole season, and some past weeks are short a few rows that will never be filled in, so those pages would stay on Sleeper while the waiver and start or sit pages moved. Late injury updates on game days also reach Sleeper's rows after the daily build of the site's own rows.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\projections\source.ts:182-189 (the coverage test); C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\player-profile-cache.ts:66 and C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\projections\current-source.ts:95-100 (whole-season check); C:\Users\mjwal\OneDrive\Desktop\ffbeacon\vercel.json:61-83 (projection syncs through the day) and :105-106 (one build at 14:30 UTC).
- Evidence: Eight 2026 weeks have fewer rows in the site's own set than in Sleeper's (weeks 4, 5, 6, 7, 10, 11, 12 and 14, short by 17 rows in total), so the whole-season test fails now. The player status (projected, out, unprojected) differs between the two sets for 12 players in week 16, and past weeks ended with PPR gaps as large as 15.9 points. The settings row has no beaconProjections entry, and the default is off.
- How checked: read-only query
- Proposed fix: Before the engine is ever switched on, run the build after each game-day projection sync, backfill the 17 missing rows, and have player pages check the weeks still to come.
- What the fix could break: More builds add database load on game days. A backfill of past weeks would slightly change the graded record of the site's own engine.
- Needs database change: no schema change; a one-time data backfill
- Effort: small
- Confidence: high, because the row counts and the setting were read directly

## Not checked
- The rendered pages. This pass did not name live requests, so nothing was fetched from the site. The 30-player spot check was replaced by a wider check of stored points against stat lines. The final adjusted number a page prints (after opponent, reliability and availability adjustments) was read in code and not recomputed per player.
- A full rebuild of the week 16 waiver board, including order, bids and replacement levels. Bid pricing and the claim market were not audited.
- Recomputing accuracy for half PPR, standard, defensive scoring, the per-season rows, the site's own source, and the final reliability multiplier and spread columns.
- Kicker and team defense points against their stat lines.
- The opponent strength table used to adjust projections.
