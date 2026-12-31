Review: L-WF14-1

Verdict: pass with one low finding.

Findings

1. Low. app/admin/manager-pulse/cache/actions.ts, lines 110 to 119 (#1350). The reports are deleted first, then the tendencies. If the second delete fails (a timeout, a dropped connection), the action returns only the raw database error and the panel says "Could not clear. <error>", although every report row on that version is already gone. The page is not revalidated either, so its counts still show the deleted reports.
   Failure case: version mp-4 has 48 reports and 47 tendencies; the tendencies delete errors; the admin reads "Could not clear" with 48 reports deleted. Pressing again does finish the job.
   Fix: when tendenciesRes.error is set, call revalidatePath and return an error that says how many report rows were cleared and that the tendency rows were not, and to try again. Add a test where the second delete fails (the current test's fake can never fail a delete).

Confirmed from the code
- Every action in both files calls requireAdmin before any read or write.
- #1347: position list matches the live rows (QB, RB, WR, TE, K, DEF); every live band (0 to 250, 0 to 1500, 1 to 10000) passes the new check. Blank boxes are refused in the editor and on the server.
- #1348: the guard reads both job names, needs status "running" and a start within 330 seconds, so a crashed run frees the button after at most 330 seconds. It lives only in the admin action; the scheduled routes never read it, so they are not blocked. A failed read starts nothing. A nightly run can still start over a manual one, which the brief did not ask to stop.
- maxDuration 300 is on exactly the seven pages that show the recompute bar (the runs page has none). It is needed: a derived run has taken 283 seconds and a values run 195. The value is already used by app/admin/faab/page.tsx and many cron routes.
- #1351: updates return the changed row and report none as an error; toggleSource stops on a failed default check.
- Migration 0450: fixed search_path, execute revoked from public, anon and authenticated, granted to service_role, WHERE on the update, rows locked before the order is read, access matrix comment present. slug is text and priority has no unique constraint, so the renumber cannot collide. The current order is already 1 to 4.
- Before 0450 is applied the up and down buttons do not work: they announce a "Failed to move" error and change nothing. Apply it before the deploy, as the build report says. Everything else in the unit works without it.
- #1350: both deletes are filtered by an exact model_version, so safeupdate allows them; the live version is read uncached and a failed read stops. The tables hold 49 and 48 rows and nothing references them, so the 8 second limit is not a concern now.
- #1349: already fixed; both reset actions stop on a read error, and a missing row can still be reset.
- #1352: paged with fetchAllRows, ordered by created_at then id (unique). The engine takes the last set value, so "The newest one wins" is true for players and picks. The warning is in an aria-live region.
- No guard test was changed.

Checks
- vitest app/admin/beacon, app/admin/manager-pulse, lib/beacon: 41 files, 713 tests passed.
- eslint on the unit's folders: clean.
- tsc: errors only outside this unit (lib/relays/load.ts, lib/signal-scout/route-helpers.test.ts).

Not checked
- move_source itself was not run, because reviewers run no SQL that writes. Its order and join expressions were run as a SELECT and work. After applying it, press up and down once.
- No browser or screen reader check.
