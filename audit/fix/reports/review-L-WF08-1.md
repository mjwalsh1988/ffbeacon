Review: L-WF08-1 (league sync), Low wave 1

Verdict: PASS with two low findings, both in the visitor text of #1327. All four issues do
what their briefs ask. No high or medium finding.

Findings

1. Low, components/league-sync-all.tsx:384 (leftOutNote). "Open a league to sync it by
   itself" is not true for a finished league. A page view calls pulseLeagueCore without
   resyncSettled, so a league that isLeagueSettled accepts (status complete, capture done)
   is answered from the stored copy and never synced. Failure case: a member with 103
   leagues presses Sync all in January, opens one of the 3 left out, a finished dynasty
   league with a trade made since the last sync, and nothing syncs. Refresh inside the
   league does sync it (force).
   Fix: point to Refresh, for example "Open a league and press Refresh to sync it by
   itself." Use the exact label of that control, and update the test sentence.

2. Low (accessibility, WCAG 2.5.3 Label in Name), components/league-sync-all.tsx:218 and
   226 to 229. The visible button label is "Sync all leagues". The new accessible name over
   the cap is "Sync 100 of your 103 leagues...", which no longer has the words "Sync all",
   so a speech user who says the visible label may not reach the button. The name for a
   shorter list ("Sync all 14 of your leagues") already did not hold the full label.
   Fix: start both names with the visible label, for example "Sync all leagues. Queues 100
   of your 103. Runs once every 12 hours." and "Sync all leagues. Queues all 14. Runs once
   every 12 hours." Update the test names that match.

Confirmed from the code

#1326
- Every request, the draft detail fan-out and the stored roster read run before the league
  upsert. A failed request writes only the error marker, and only on a stored league. A new
  league returns sleeper_failed with no row.
- The set of requests is the same as before, and none was added, so the call budget use is
  unchanged. No sleep was added. The success result (cached false, rostersChangedAt) is
  unchanged, so pulseLeagueDerived and captureLeagueRawData get the same signal and the
  round 5 scores, corrections and late trades are collected as before. Checked for the page
  open, Sync, Sync all and footprint jobs, Refresh, and the relay (force: true).
- syncFailed still stops pulseLeague, pulseLeagueFootprint, syncLeagueOnDemand and the stale
  refresh from reporting success.
- The complete stamp still comes only after all three child saves. allSettled waits for all
  three, and a rejection of any one goes to the error path.
- No reader found that needs the error row a failed first sync used to leave.
- All league writes are still in lib/league-pulse.ts.

#1329
- The rule needs total_rosters above zero, so a league with zero teams still completes.
  Read only check: of 2,303 stored leagues, none has zero rosters and none has zero
  total_rosters, so no stored league would start failing. If Sleeper did keep sending an
  empty list for a league with teams, that league would show the retry state for as long as
  it did, which is the risk the brief accepts.

#1328
- The release matches actor, claimed_at and released_at null. now() is one value inside the
  claim, so the stored and returned times are equal, and a timestamptz through jsonb and
  back is exact (checked with a read only query).
- Before 0443: no claimed_at, so the old release is used. After 0443 with the old code: the
  extra key is ignored and the old release still exists. Both functions arrive in the same
  migration.
- Both functions have search_path fixed to public, and the revoke names public, anon and
  authenticated. The signature is unchanged, so no second overload is made. No table change,
  so no policy is needed.

#1327
- The cap is on the server, oldest sync first, never synced first. The per-minute claim comes
  after the session, handle and cooldown checks and before any Sleeper call. An unread limit
  gives 503 and a full one 429, and neither spends the 12 hours.
- leagueCount is the full list, not the filtered one, so the count on the page is right.
- The notice, the finished notice and the live region all carry the cut.

Tests
- vitest on the five test files: 155 tests, all pass. The fixture change to total_rosters 0
  is deliberate and has its own tests for both cases. No guard test was touched.
- tsc: no error in this unit's files. Errors in files of other builders:
  lib/league-relay/post.ts, lib/would-you-rather/discord-ingest.test.ts.

Not checked
- 0443 was read, not run.
- No browser or screen reader pass. eslint and verify:idp-invariant were not rerun.
