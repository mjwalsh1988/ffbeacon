Verifier 1 for DATA-03. Code trace plus read-only SELECT queries, 2026-12-24. All figures below come from my own queries.

### DATA-03-01
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes
- Reason: lib/calculate-projection-accuracy.ts:763 skips any week projected at zero or less, and out weeks are stored as zero. My query found the same 94 players (5 or more out weeks and 4 or more projected weeks in weeks 1 to 15): 627 out weeks, a game played in 9, 91 of 94 stored at 95 percent or higher and 83 at exactly 100 percent. I lowered the severity because the figure matches its written definition in two places: lib/breakdown/metrics.ts:381 says "Share of the finished weeks he was projected for that he actually played", and lib/beam/capabilities/player-reliability.ts:111 says "of projected games". The bare label "Availability" on the reliability tab and the start or sit card is still misleading, and so is the "Safer floor" sentence at lib/breakdown/verdict.ts:135.
- Fix check: safe with this change: ship the relabel first ("Played when projected" on reliability-tab.tsx:193, start-sit-card.tsx:467 and metrics.ts:380, all together). The full recount is risky as described, for four reasons. (1) Of 2,381 out weeks for the four main positions in weeks 1 to 15, only 1,483 have a stat row, so the "no stat row means not played yet" skip at line 768 would still drop the other 898; the recount must use the latest finished week instead. (2) In 36 out weeks the player did play, so those must count as played. (3) The rows passed to the calculator do not carry the availability column, so it has to be added to the read. (4) availability_rate is also a multiplier in lib/power-pulse/project.ts:128-137 and lib/draft-value/engine.ts:216 (damping 0.5, floor 0.7), and is read by lib/faab/signals.ts:130 and the breakdown scoring, so a changed value in the same column moves projections and verdicts across the site. A separate displayed figure is the safe route. The "From N graded games across N projected weeks" line at reliability-tab.tsx:206 must stay consistent with it.
- Duplicate of: none

### DATA-03-02
- Verdict: CONFIRMED
- Severity after review: High
- Location correct: yes
- Reason: refresh_player_roster_rates (migration 0292, lines 119-129) has no check on roster age. Of 1,742 leagues counted, 1,158 were last refreshed over 30 days ago, 711 over 60 days ago, and 299 within 14 days; the roster rows' own update times give the same 30-day and 14-day counts. Against the 299 recent leagues, 137 players differ by more than 10 points and 36 by more than 20, and 10 players under the 70 percent cut are at or over it in recent leagues (21 the other way). I tested whether league mix explains the gap: chopped leagues are 37 percent of all leagues but 19 percent of the recent ones, so mix adds some of it. The gap remains inside each league type (Sean Tucker 17.1 against 79.1 percent in redraft leagues, 74.8 against 92.9 percent in dynasty leagues), so stale rosters are a real cause.
- Fix check: safe with this change: the window has to be chosen with a minimum league count and a fallback, because the function deletes the season before it inserts, and few leagues will qualify in the offseason. At 21 days 394 leagues qualify. The other reader is Long Shot (lib/long-shot/rates.ts, used for tiers and waiver questions), which reads redraft_rostered over redraft_total and needs at least 50 leagues by default; 159 non-dynasty leagues qualify at 14 days, so it keeps working now, but its difficulty tiers will shift and questions already published should be left alone. The page also prints the league count ("Leagues measured") and says the leagues skew toward dynasty; dynasty is 30 percent of all counted leagues now and 47 percent of the 14-day set, so recheck that sentence. The interim page note alone is safe.
- Duplicate of: none

### DATA-03-03
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes
- Reason: page.tsx:424 says "The week N wire as it stood", while page.tsx:465 says availability is current. loadRosterRates takes only a season, loadRankedUniverseCached takes only a format and source, and the value read uses current_value, so the 70 percent cut and the ranking pool are today's for every week. player_roster_rates holds one build only (2026-12-24). The FAQ top add comes from that same board, and past weeks stay indexable.
- Fix check: safe with this change: do not say that everything on the page is today's. Projections, stat lines (the weeks before the page's week, load.ts:451-459), the opponent, the team and the claim prices (claimWindowFor(week)) do belong to that week. For the same reason the existing note at line 465 is wrong to call usage "current", so correct it in the same edit. Suggested meaning: roster percentages, rankings and values are today's; projections, usage and claim prices are from that week. No test pins either sentence. Saving weekly boards is a separate feature and needs the owner's approval.
- Duplicate of: none

### DATA-03-04
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The global settings row has no beaconProjections entry, so nothing is affected today. Row counts show eight weeks short in the site's own set (weeks 4, 5, 6, 7, 10, 11, 12 and 14, 17 rows in total) and parity in every other week, so the whole-season check at source.ts:182-189 would keep player pages on Sleeper. Week 16 has 12 players whose status differs, and the largest past-week PPR gap is 15.9 points. vercel.json has one build at 14:30 UTC and projection syncs after it on game days. The season check is a known, documented trade-off (current-source.ts:34-42) and it falls back safely to Sleeper, so this is a pre-launch checklist item and not a live defect.
- Fix check: safe with this change: run the extra builds and backfill only the 17 missing rows (insert only, never rewrite an existing past row, because the builder's header at line 28 protects graded weeks). Do not also switch player pages to a "weeks still to come" check without the backfill: the profile reads its weekly projections from the one resolved source, so past weeks missing from that source would disappear from the page. With the backfill done, the whole-season check passes and no code change is needed there.
- Duplicate of: none

## Not checked
- The rendered pages. No live request was made.
- How far projections would move if the availability multiplier used a true figure; that needs a backtest.
- Whether any already published Long Shot question would change if the roster rates were rebuilt with a window.
