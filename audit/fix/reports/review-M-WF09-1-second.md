# Second review M-WF09-1 (issue 231)

Verdict: safe to commit. The delete can only remove old speed and daily-cap
counters, and all six first-review fixes are in place. 0 high, 0 medium, 2 low.

## Findings

1. Low. lib/signal-scout/counter-retention.ts:36 and
   app/api/cron/recalculate-derived/route.ts:208-220. A run that fails partway
   does not say how many rows it deleted.
   - What is wrong: tally throws on an error, which discards the running count.
     The route then stores null and logs only the error.
   - Failure case: batches 1 to 3 delete 15,000 rows and batch 4 times out. The
     rows are gone, the ledger says null, and the log has no number.
     The first run cannot hit this: 196 rows go in one statement.
   - Fix: put the count in the thrown message, for example
     `${error.message} (after ${deleted} rows deleted)`, for both the boundary
     read and the deletes. The existing console.error then records it.

2. Low. app/api/cron/recalculate-derived/route.ts:215-217. When the deadline has
   already passed on entry, nothing is read, but the log says "0, more remain"
   and the ledger stores 0.
   - Failure case: a night where the earlier steps take over 250 seconds. "more
     remain" may be untrue, and the stored 0 looks like "nothing to delete".
   - Fix: say ", stopped at the time limit" in place of ", more remain".

## The delete

Table: public.signal_scout_activity_counters and no other. It is a plain table
with five columns (identity_key, action, game_date, count, last_at). It has no
trigger and no foreign key in either direction, so nothing cascades.

Three statements, with cutoff = today in New York minus 8 days:
- Less than a full batch left: delete where game_date < cutoff.
- Otherwise: delete where game_date < boundary date, then delete where game_date
  = boundary date and identity_key <= boundary key.

The boundary row is itself read with game_date < cutoff, so every statement stays
under the cutoff even if the ordering were wrong. Each has a WHERE clause, which
the API role's safeupdate setting requires.

Read-only counts, 2026-12-26 (cutoff 2026-12-18):
- Total 199, deletable 196, kept 3. This matches the build report.
- Deletable, 2026-07-11 to 2026-12-14: guess 35, guest_round_start 38, hint 39,
  leaderboards 5, round_start 44, search 35.
- Kept: 3 rows of 2026-12-24.
- Not touched: signal_scout_rounds (123 rows), signal_scout_guesses (191) and
  signal_scout_user_stats (10, member streaks and totals). "leaderboards" above is
  the speed counter for viewing a board, not a leaderboard entry.
- Readers: the game page (today), the integrity page (7 days), the two claim
  functions (today) and account deletion. None needs an older row.

## The loop

- It always ends. A pass either deletes rows, or stops on "nothing went", or
  throws, or reaches the deadline. New rows carry today's date, so the old set
  cannot grow while it runs.
- A failed batch throws, is caught in the route, and is not in failedSteps. The run
  stays 200. Tested.
- No skip or repeat: it does not page by a moving offset. It re-reads the boundary
  from the start after each delete. The sort is the whole primary key, and the
  comparison uses the same column collation as the sort.
- Batch size: the boundary read asks for one row at offset 4,999, so the 1,000 row
  cap does not shorten it. The second delete can pass 5,000 by a few rows, because
  one identity has up to six actions a day. Harmless.
- Count: a delete with an exact count and no returned rows, the same form the
  Positional WAR prune in this job uses. That one has recorded 269. If a count
  were ever capped, only the reported number would be low. The loop would still
  progress.
- Time: the deadline is checked between passes. A pass is three statements with an
  8 second limit each, so the worst overrun is 24 seconds past a deadline set at
  250 seconds. That is inside the 280 second budget, with little left for the last
  two prunes. Recent runs show nothing near this.
- Cost: no index on game_date, so each statement scans the table. Fine at 199 rows.

## First-review fixes

1. In place. The four counts follow failedSteps. truncateResult keeps fields in
   order while there is room, and failedSteps is at most five short strings, so the
   counts fit in 2 kB. The count is also logged.
2. In place. The page uses hashGuestIp(clientIp(...)), the same functions as
   resolveRoundIdentity, which all four routes call.
3. In place, as above.
4. In place. The old sentence is gone from the app.
5. In place. Both cron tests exist and test the real result.
6. In place. Signed-in pass and guest claim are tested for all four actions.

## The address limit

- Search, guess, hint and round start: header check, input validation, identity,
  address claim, then the per-cookie claim. Round start does its settings and
  resume checks first, so a resume costs nothing.
- A refused address writes no counter row. Signed-in members return early and are
  never counted by address.
- The window is fixed at 60 seconds and a refused request does not extend it, so
  "Wait up to a minute" is true for the address limit and for the shorter
  per-player limits (1 to 6 seconds). The one exception: if the limiter call itself
  fails, the reader is also told "Too many requests". The first review accepted
  this.
- The sentence is shown in a role="alert" box for start, hint and guess, and is
  cleared before a new hint or guess, so a repeat is announced again. Search keeps
  its own wording and its two retries.
- Limit of the fix, already in the build report: a script with many addresses is
  held per address only.

## Answers and hints

No change to the round engine or to what any route returns. The only new response
is { error: "rate_limited" }, sent before the engine runs. The page change affects
only the address hash, which stays on the server. The search route takes no round
id.

## Checks

- vitest on the three folders: 20 files, 358 tests passed.
- eslint on the changed folders: clean. tsc: no errors.
- ASCII check on the changed library and cron files: clean. No migration, guard
  test or allow list in this batch.

## Not checked

- Not tried in a browser, with a screen reader, or on the live site.
- The delete was not run.
- lib/signal-scout/settings.ts belongs to another batch. Keep it out of this
  commit.
