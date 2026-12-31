Build report: L-WF08-1 (league sync), Low wave 1

Issues: #1327, #1326, #1329, #1328. All four built. None was already fixed by commit d0838b97.

#1327 Sync all has no limit
- lib/league-bulk-sync-types.ts: BULK_SYNC_MAX_LEAGUES = 100.
- lib/league-bulk-sync.ts: enqueueBulkLeagueSync queues at most 100. Over that, it reads the
  stored sync times (in pieces of 100 ids) and takes the leagues synced longest ago, never
  synced first. If that read fails, Sleeper's order is used and the cap still holds. The
  result carries leftOut.
- app/api/leagues/bulk-sync/route.ts and lib/league-endpoint-limits.ts: 4 presses per minute
  per member (bucket league-bulk-sync), claimed before any Sleeper call. The answer to a
  press includes leftOut.
- components/league-sync-all.tsx: the notice, the finished notice and the announcements say
  the list was cut. After a press the server's count is used once; polls and reloads use the
  number of leagues on the page minus 100.
- The text sends the reader to the league page, not to a Sync button, because a row that
  already has a standing has no Sync button.

New or changed visitor text
- "One press queues at most 100 leagues, so 3 were left out. Open a league to sync it by
  itself." (added after the running notice, the finished notice and the announcements; "1 was"
  for one)
- "Queues 100 of your 103 leagues at once. Once every 12 hours."
- Button name: "Sync 100 of your 103 leagues. Runs once every 12 hours."
- Finished title: "The queued leagues are synced". Body: "All 100 in the queue finished."
- Finished announcement: "Syncing finished. All 100 queued leagues are up to date. The list has
  been refreshed."
- "Too many tries in a row. Wait a minute, then press Sync all again."
- "We could not start that sync. Try again shortly." (existing sentence, now also used when
  the per-minute limit cannot be read)
A list of 100 or fewer reads exactly as before.

#1326 A sync that stops halfway loses changes
- lib/league-pulse.ts: rosters, members, picks, drafts and the stored roster shapes are
  fetched before the league row is saved. A failed request now changes no stored setting; a
  stored league is only marked error. A league never stored gets no row at all from a failed
  first sync (before, it left an error row with no teams).
- When a save fails, rosters_changed_at is stamped if the rosters or the format changed, or if
  the roster save itself failed. It is not stamped when the rosters landed unchanged, so
  repeated failures do not cause repeated recalculation. All three child saves are waited for
  first, so the stamp is never earlier than a roster save still running.
- Remaining limit, as the verifier noted: when the save itself fails halfway, the activity log
  entries for that change are still lost.

#1329 An empty roster list
- lib/league-pulse.ts: an empty roster list counts as a failed roster request when Sleeper's
  league record has total_rosters above zero. With zero teams, an empty list is still a real
  answer.
- Checked first (read only): no stored league is without rosters, so there is no sign Sleeper
  normally sends an empty list, and no existing league is affected.
- The shared test fixture now has total_rosters 0, on purpose, because its default roster
  answer is empty.

#1328 A late sync frees a newer sync's slot
- supabase/migrations/0443_league_sync_release_by_claim.sql (UNAPPLIED):
  try_claim_league_sync also returns claimed_at (same signature), and a new
  release_league_sync_claim(text, timestamptz) frees the slot only for that claim. Service
  role only; public, anon and authenticated are named in the revoke. The old
  release_league_sync(text) stays.
- lib/league-on-demand-sync.ts: releases by claimed_at. When the claim has none (migration not
  applied yet) it uses the old release, so either order of deploy works.
- Checked (read only): the live claim function matches 0168, and claimed_at survives the trip
  through jsonb exactly.
- The new function is not in lib/database.types.ts. The call uses the "as never" cast the
  two neighboring calls already use.

DATABASE STEP
- Apply 0443_league_sync_release_by_claim.sql, before the deploy (after also works; the fix
  starts once both are live). No rows change. Then regenerate the types.
- Later, once the new code is live: a migration may drop release_league_sync(text), together
  with the fallback in lib/league-on-demand-sync.ts.

Tests
- Added or changed: lib/league-footprint-sync.test.ts, lib/league-on-demand-sync.test.ts,
  lib/league-bulk-sync.test.ts, app/api/leagues/bulk-sync/route.test.ts,
  app/tools/league-pulse/league-results-sync.test.tsx.
- vitest over those and the neighboring league, relay, league page and account folders:
  72 files, 871 tests, all pass.
- eslint on every changed file: clean.
- tsc: no errors in these files. Errors in files of other builders:
  lib/commerce/deliverables.test.ts, lib/membership/change-emails.ts,
  lib/membership/chargeback-hold.ts, lib/membership/maintenance.ts.
- npm run verify:idp-invariant: passes, "every sampled ordinary league is identical".

Skipped: nothing.

Noticed, not fixed
- lib/league-pulse.ts: if the final "complete" stamp fails after everything was saved, the
  activity log is not written and the next sync sees no difference.
- lib/league-pulse.ts: if the league row save itself fails, the league stays marked syncing
  until the maintenance job clears it.

## Review fixes

- Finding 1: the cut-list sentence now reads "One press queues at most 100 leagues, so 3 were
  left out. Open a league and press Refresh from Sleeper to sync it by itself." ("Refresh
  from Sleeper" is the label of the league page control.)
- Finding 2: button names now start with the visible label. "Sync all leagues. Queues 100 of
  your 103. Runs once every 12 hours.", "Sync all leagues. Queues all 14. Runs once every 12
  hours." and, for one league, "Sync all leagues. Queues your 1 league. Runs once every 12
  hours."
- Files: components/league-sync-all.tsx, app/tools/league-pulse/league-results-sync.test.tsx,
  and app/tools/league-pulse/__snapshots__/league-results.test.tsx.snap (updated, the only
  difference is the button name).
- Checks: vitest on league-results and league-results-sync passes, eslint clean, tsc has no
  error in these files (errors only in lib/signal-scout/route-helpers.test.ts).
