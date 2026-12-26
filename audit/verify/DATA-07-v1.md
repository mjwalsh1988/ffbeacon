Verifier pass on DATA-07. All figures below come from my own read-only queries on 2026-12-24, about 23:00 UTC, or from reading the code.

### DATA-07-01
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The player_weekly_projections entry (lib/data-freshness.ts:118-125) has no match on source, while the player value entries do. The run log shows build-beacon-projections as error on 12-22, 12-23 and 12-24, last success 12-21 14:30 UTC, and cron-health stored an empty staleTables list on all three days, including 12-24 when the rows were about 73 hours old. I lowered the severity because the same three cron-health runs listed the job under "failing" and emailed the owner, and readers are on the Sleeper engine (the settings row has no beaconProjections entry). The gap that remains is a green run that does not refresh its rows.
- Fix check: safe with this change: set the offseason rule for the ffbeacon entry on purpose, because the build returns a clean skip (no rows written) when there are no weeks or no Sleeper rows, and the current entry has no months field. The registry test in lib/data-freshness.test.ts:116-121 needs a unique label for each entry; no test pins the current single entry. No index is required for this fix: EXPLAIN with source = ffbeacon uses an index-only scan on idx_player_weekly_projections_source_season_updated plus a small sort (cost 7,467).
- Duplicate of: none

### DATA-07-02
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: EXPLAIN gives a Parallel Seq Scan and Sort (cost 108,499) on an 893 MB table of 572,610 rows, and pg_indexes has no index on created_at. Query statistics show 45 calls, mean 4,733 ms, max 5,634 ms. A failed read is graded "unknown" and staleOnly drops it, so no email would go out, as claimed. It is Low because nothing fails today, only the admin home page and one nightly job run it, and the separate failed-job check still covers sync-sleeper-market.
- Fix check: safe as proposed for the index on (created_at desc). The snapshot_date option is riskier: it is a date, so the measured age shifts by up to a day against a 48 hour limit. The extra index on player_weekly_projections (source, updated_at desc) is optional, see DATA-07-01.
- Duplicate of: none

### DATA-07-03
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes
- Reason: All four strings say once a day (lib/start-sit/copy.ts:47, written-sections.tsx:362, start-sit-board.tsx:151, how-ff-beacon-works/page.tsx:479-484). vercel.json has five extra game-day entries for each sync, and the log shows 36 successful runs of each in 14 days, at exactly those slots on Sundays, Mondays and Thursdays. The comment in lib/cron-runs.ts says the times were chosen to land after inactives, so the guide's statement that the inactive list waits for the next day's sync is wrong. Both syncs clear their cache tags, so the new figures do reach the page.
- Fix check: safe with this change: name the days (Sunday, Monday and Thursday, September through February) and do not promise every game, because Saturday, Friday and holiday games get only the daily run. The game-day projection run refreshes the live week and the next one only (lib/game-day-sync.ts), so do not say every week is refreshed. The guide's last sentence ("That is true whichever engine is projecting: both read the same daily sync") must be rewritten too: the FF Beacon build runs once, at 14:30 UTC, so a later designation does not change its figure that day. No test pins the old text. START_SIT_FAQ is also imported by the page file, so the new answer must stay plain text.
- Duplicate of: none

### DATA-07-04
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: EXPLAIN on the loadTeamSlate query uses the (source, season, season_type, updated_at) index with team as a filter only, cost 35,152 for 994 rows. Statistics show 6,271 calls, mean 235 ms, max 2,985 ms, about 32,700 blocks per call. The loader runs only inside loadDefenderProfileCached (lib/player-profile-cache.ts:183-201), so a reader pays this only on a cache miss, which is why I put it at Low.
- Fix check: safe as proposed. The index matches all four equality filters, and including opponent helps. Every write to this table already changes the indexed updated_at column, so the added write cost is one more index entry per row. The shared-slate option must keep the current rule that a failed read claims no byes, and it must not be wrapped in a nested unstable_cache (see DATA-07-06).
- Duplicate of: none

### DATA-07-05
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: room-adp.ts pages with range() over the whole table, and EXPLAIN at row 400,000 costs 53,401 against 55,741 for the full index walk. The log shows 417,081 picks and 92 of 100 seconds on 12-24, a longest run of 117 seconds, and 68 and 83 seconds on 10-25 and 10-26 with about 321,000 picks. The route passes no timeoutMs. One nuance: an error in the ADP step is caught and the board still builds, so the boards stop updating only if the whole route is killed at 300 seconds.
- Fix check: safe with this change: the next-page condition must cover both columns (a later draft id, or the same draft id with a later pick number), and the null filters must stay. The function is also called by scripts/calculate-draft-value.ts, which needs no change if the signature stays the same. Compare selectionsRead and rowsWritten before and after.
- Duplicate of: none

### DATA-07-06
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, but the cause is in the callers: lib/season-pulse/data.ts:156-178, 200-230 and 254-285, and lib/season-pulse/load.ts:171-202 and 220-231
- Reason: Statistics show 37,930 calls, mean 161 ms, 6,103 seconds in total, against a cache meant to last a day. I found the cause the reviewer left open: the installed Next.js skips the cache lookup when one unstable_cache runs inside another (node_modules/next/dist/server/web/spec-extension/unstable-cache.js:99-143, comment "when we are nested inside of other unstable_cache's we should bypass cache"). loadWeekRowsCached is called only from inside other cached loaders, so its entries are never read back. One board rebuild reads every week twice, and one projection report rebuild, which expires hourly, reads the weeks about three times over.
- Fix check: risky because the proposed fixes would not work. Warming the weeks after the stats sync, or clearing finished weeks separately, has no effect while the lookup is skipped, and the logging step is no longer needed. The working fix is to stop nesting: share one in-memory read of the weeks within a rebuild, or drop the outer cache on the loaders whose own work is cheap. Keep each cache entry under 2 MB and keep the nightly tag clear.
- Duplicate of: none

### DATA-07-07
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The table has 8,583 rows, all done, the oldest from 2026-06-24, and 3,398 are deletion sweeps. EXPLAIN shows a Seq Scan and Sort, and table statistics show 39,693 full scans reading 320 million rows, the highest in the public schema. The query averages 2 ms on a 2 MB table, so there is no effect on visitors today.
- Fix check: safe with this change: do the index only. Pruning is riskier than the finding says, because beacon_brief_moderation.queue_job_id is ON DELETE CASCADE (migration 0150), so deleting an old job also deletes its moderation row. lib/relays/threads.ts and the Beacon Brief admin pages also read this table. The index alone removes the scan.
- Duplicate of: none

### DATA-07-08
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes, except idx_draft_selections_cohort, which now shows one scan
- Reason: My catalog queries give 60 foreign keys with no matching index and 87 unused non-unique indexes (the advisor count of 91 was not re-run). Four of the five named indexes have zero scans. idx_draft_selections_cohort has one scan, at 2026-12-24 20:28 UTC, which is inside the reviewer's own session, so it may come from the audit itself. The largest unused index is about 7 MB, so the gain from any cleanup is very small.
- Fix check: safe as proposed, since it asks for a review and one drop at a time. Leaving all of them alone is also reasonable. Do not drop anything before a full draft season and rollover have passed.
- Duplicate of: none

### DATA-07-09
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The security advisor returns the same four warnings. The live definitions of get_my_active_sessions, account_has_password and account_is_active all filter on auth.uid(), take no arguments and set an empty search_path, and their grants list only authenticated and service_role besides the owner. This is a record that nothing is wrong, not a defect.
- Fix check: safe as proposed, because the proposal is to change nothing.
- Duplicate of: none

Not checked:
- The performance advisor was not re-run; its counts were checked against the catalog instead.
- The live pages were not fetched; wording was read from the code.
- For DATA-07-06, the bypass was read in the installed Next.js source and the call paths, and was not observed at runtime. The split of the calls among the three outer loaders was not measured.
- Whether Sleeper keeps publishing projection rows through the offseason, which decides the right months for the DATA-07-01 fix.
