Covered: Signal Scout, Long Shot and Would You Rather stored totals, streaks and vote tallies recomputed from recorded rounds, attempts and votes; Long Shot daily puzzles for gaps and duplicates; community rankings eligibility against member boards. Read-only queries plus code trace, December 24, 2026.

Checks that passed (no finding):
- Signal Scout all-time board: all 10 accounts recomputed from recorded rounds. Points, rounds, wins, late, failed, skipped, burned, hints and wrong guesses match the stored stats, and points, rounds and wins match the daily scores (0 mismatches). Current and best signal streaks and best daily streaks also match for all 10.
- Long Shot: only 2 accounts have a stats row. Both match their recorded attempts. Attempt points equal the sum of their answer points on all 4 attempts. Film Room play did not reach the tallies or the stats.
- Long Shot puzzles: 48 puzzles, one per date, no gap from November 8 to December 25, all with 5 different prompts. Every date before today is settled. Tomorrow's puzzle exists. One day ahead is the design (app/api/cron/long-shot-generate/route.ts:18), with a catch-up for today. No prompt wording was reused in under 22 days, and stored answer counts match the answer lists on all 240 prompts.
- Would You Rather has no leaderboard or streak in the game. Site votes: 102 stored against 102 recorded, 0 of 332 trades differ. Discord votes: 279 stored against 279 recorded, 0 trades differ, 0 closed polls differ from their voter rows, and no poll is overdue. The percentage code (lib/would-you-rather/round.ts:430) always adds to 100 and agrees with the counts.
- Community rankings: no format is published, and no rows are listed. Stored counts (3 boards from 3 accounts in redraft PPR, 1 board from 1 account in dynasty PPR tight end premium superflex, 0 elsewhere) match a count done by hand from the 12 member boards under the default limits. The build reads only member boards that are not opted out. No board is opted out and there are no guest boards today, so those two exclusions were confirmed in code only.

### DATA-06-01
- Category: Data accuracy
- Severity: Medium
- Title: Signal Scout shows a daily streak that ended long ago
- What is wrong: The Daily Scout Streak is meant to reset when a player misses a day, and the page says so. The stored number only changes when the player finishes another round, and the page shows it as is. Someone returning after weeks away is told they still have a live streak. A streak longer than one day would then drop to 1 as soon as they finish a round.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\games\signal-scout\page.tsx:140 and C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\signal-scout\round-engine.ts:665; URL /games/signal-scout
- Evidence: All 10 accounts with stats have a stored current daily streak of 1, and none has played since December 9, 2026 (the oldest last played July 11). All 10 should read 0 today. The page's own text says "a missed day resets the second" (app/games/signal-scout/written-sections.tsx:69). Long Shot already handles this with displayedStreak (lib/long-shot/streaks.ts:31). The same raw value is returned by app/api/games/signal-scout/me/stats/route.ts:58 and shown in app/admin/signal-scout/users/user-detail-panel.tsx:223.
- How checked: read-only query
- Proposed fix: Also read last_played_date in those places and show 0 unless it is today or yesterday in Eastern time, using the same rule as Long Shot's displayedStreak. Leave the stored value alone, because the next round's calculation uses it.
- What the fix could break: Little. Tests that expect the raw value need a last played date in their sample data. Changing the stored value instead of the shown value would risk wrong streak math.
- Needs database change: no
- Effort: small
- Confidence: high, because the stored rows and the display code both confirm it

### DATA-06-02
- Category: Data accuracy
- Severity: Medium
- Title: Would You Rather has had no new trades since August 28
- What is wrong: Every trade in the game was added in one batch on August 28, 2026. The game only looks for more when fewer than 25 playable trades are left, and trades do not leave the pool as people vote, so it does not refill. Visitors in late December are judging preseason deals, and every one is from a dynasty league.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\would-you-rather\pool.ts:86, C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\games\would-you-rather\page.tsx:117 and C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\api\games\would-you-rather\next\route.ts:101; URL /games/would-you-rather
- Evidence: 332 pool rows, all added within about 4 minutes on August 28; 307 are active, from 42 leagues, all in the dynasty category. The newest trade in the pool is dated August 27. The site has since stored 7,331 completed trades dated after September 1. The Discord settings have a separate channel for redraft trades, and the pool holds none to send there. The daily Discord poll draws from the same pool.
- How checked: read-only query
- Proposed fix: Run the existing pool top-up on a schedule (for example a few passes a day inside the Would You Rather hourly job), or use the admin top-up button regularly. Consider favoring recent trades when sampling.
- What the fix could break: Grading trades takes database work, so passes must be few and time-limited or the hourly job could run long and delay Discord polls. A redraft trade entering the pool would start posting to the redraft Discord channel, so the owner should confirm that channel is ready.
- Needs database change: no
- Effort: small
- Confidence: high, because the add dates and the refill condition agree

### DATA-06-03
- Category: Data accuracy
- Severity: Low
- Title: Signal Scout can lose a finished round's points if a save fails
- What is wrong: When a round ends, the site first marks it finished, then updates the player's totals and the daily board in separate steps. If a later step fails, the round is closed and cannot be replayed, but its points and streak are not added, and nothing repairs it later. No player is affected today, but the loss would be permanent and silent.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\signal-scout\round-engine.ts:1132 to 1141 and 738 to 816; URL /games/signal-scout
- Evidence: Code trace. The round is completed at line 1132 and the totals are written afterwards at line 1141, as two separate upserts (lines 790 and 812). Long Shot does the equivalent in one database transaction and repairs missed ones on the next visit (lib/long-shot/page-state.ts:48). A recompute of all 10 accounts found 0 lost rounds so far.
- How checked: code trace only
- Proposed fix: Follow the Long Shot pattern: a "stats recorded" stamp on the round, one database function that writes the stamp, the totals and the daily score together, and a repair step for finished rounds with no stamp.
- What the fix could break: A repair step that treats old rounds as unrecorded would count them twice, so existing finished rounds must be stamped in the same migration. Repairs must run in the order the rounds were finished or streaks would come out wrong.
- Needs database change: yes
- Effort: medium
- Confidence: high on the code gap; no real loss has been seen

### DATA-06-04
- Category: Data accuracy
- Severity: Low
- Title: "Your rank" can disagree with the numbered leaderboard when players tie
- What is wrong: The leaderboard numbers tied players 1, 2, 3 in order, but the "Your rank" box gives every tied player the best shared position. A player can hear rank 4 in the box and then find themselves at number 8 in the list below. That is confusing, especially when the two are read out one after the other.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\signal-scout\leaderboards.ts:322 (list) and :424 (your rank), shown in C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\games\signal-scout\leaderboard-panel.tsx:297; the same pattern is in C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\long-shot\leaderboards.ts:212 for the all-time and streak boards
- Evidence: On the Signal Scout streak board, 5 of 10 accounts share a best streak of 2. The list numbers them 4 to 8, while the box would say 4 for all five. The comment at line 334 shows the shared rank is deliberate, but the list does not follow it.
- How checked: read-only query
- Proposed fix: Use one rule in both places. The smallest change is to give tied rows in the list the same shared rank. Rows are keyed by rank in the panel (leaderboard-panel.tsx:320), so that key must change too.
- What the fix could break: Shared ranks would create duplicate list keys if the key is not changed. A tie that crosses a page boundary needs the first row's rank counted, not guessed from its position. Tests that expect 1, 2, 3 would need updating.
- Needs database change: no
- Effort: small
- Confidence: high, because the tied rows exist and both calculations are plain in the code

### DATA-06-05
- Category: Data accuracy
- Severity: Low
- Title: Long Shot "Best day" leaves out bonus points
- What is wrong: A player's day total can grow overnight when a Lone Signal bonus is added. The total points and the daily board include that bonus, but "Best day" keeps the score from before it. A player's best day could then read lower than the score shown for that same day on the board.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\long-shot\stats.ts:64, shown in C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\games\long-shot\my-record-panel.tsx:37; URL /games/long-shot
- Evidence: Best day is set from base_points only. The live long_shot_settle_attempt function raises the attempt total and the player's total_points by the bonus but never touches best_day_points. No account is affected yet: no bonus has been paid on any of the 4 attempts.
- How checked: code trace only
- Proposed fix: In the settle function, also raise best_day_points to the greater of its current value and the day's new total.
- What the fix could break: Very little. The change must stay inside the existing guarded transaction so a rerun does nothing. If base points only was intended, a label such as "Best day before bonuses" would be the alternative.
- Needs database change: yes
- Effort: small
- Confidence: medium, because the gap is certain but leaving the bonus out could have been intended

### DATA-06-06
- Category: Microcopy
- Severity: Low
- Title: Signal Scout's search description promises one new player a day
- What is wrong: The description used for search results says "A new hidden player every day." The game actually picks a random player for each round, and signed-in players can play many rounds a day. A visitor may expect a shared daily puzzle, or think they are done after one round.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\games\signal-scout\page.tsx:39; URL /games/signal-scout
- Evidence: startRound picks a target per player per round with a random draw (lib/signal-scout/round-engine.ts:832 to 839). The records show signed-in players finished 90 rounds across only 23 player-days, including 9 rounds in one day by one account. The guest limit is 2 rounds a day, not 1.
- How checked: read-only query
- Proposed fix: Change the opening to "Name the hidden player." or "A new hidden player every round."
- What the fix could break: Nothing in the game. The search snippet changes after Google next reads the page.
- Needs database change: no
- Effort: small
- Confidence: high, because the code draws a player per round

Not checked
- Long Shot and Would You Rather have too little play for a real top 10. Long Shot has 2 ranked accounts, and Would You Rather has no leaderboard to recompute.
- The Lone Signal bonus has never been paid, so its payout was read in code but not confirmed against real rows.
- Whether opted-out and guest boards are left out of a real community build. The code excludes them, but no such boards exist right now.
- The community ranking order itself, because no format has enough members to publish.
- Eight dates between August 29 and December 23 have no Would You Rather Discord poll (August 31, September 12, 24, 27 and 29, October 17, November 2 and 3). Job history only goes back to December 17, and the posting schedule may have been changed by hand, so the cause could not be established.
- Signed-in screens were not opened. What players see was read from the code and the stored data.
- The older votes and vote_matchups tables are empty, so there were no percentages to check there.
