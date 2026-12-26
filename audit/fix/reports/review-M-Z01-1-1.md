Verdict: changes needed before commit. No high findings, 4 medium, 6 low. #257, #39 and #95 are
fixed. #38, #258 and #96 are partly fixed.

Method: code read and targeted tests. 14 files with 106 tests, then 35 files with 222 tests, all
pass. Read-only selects on cron_runs. No browser, no screen reader, no full typecheck.

## Findings

1. MEDIUM, #38. A health check that starts and is killed is reported by nobody.
   lib/cron-health-watch.ts:23-26; app/api/cron/cron-health/route.ts:87.
   Scenario: the platform kills the run at its 300 second limit (the longest run on record is 52
   seconds), so no error handler and no failure email runs, and the row stays "running". The watch
   looks only at the start time, sees a start 19 hours ago and says nothing. The health check skips
   its own rows when it closes abandoned runs, so it never reports it either. It can happen every
   day in silence.
   Fix: in watchHealthCheck also take recentByJob from loadCronLedgerState. When the newest
   cron-health row has status "running" and isStaleRunning(started_at, nowMs) is true, call
   sendCronHealthEmail with missed: [] and stalled: [{ name: "cron-health", startedAt, count: 1 }].
   Add a test for a stale running row and one for a fresh running row.

2. MEDIUM, #38. The watch can fail silently, and it emails every morning, not once.
   lib/cron-health-watch.ts:28-33; app/api/cron/community-rankings/route.ts:36.
   Scenario A: the ledger read fails, or the mail service refuses the message. The result of
   sendCronHealthEmail is dropped and the read error is only a console warning, so the community
   rankings run is recorded green and nothing says the watch did not work.
   Scenario B: the health check is down for five days. Nothing records that an alert went out, so
   the same email goes out on each of those mornings.
   Scenario C: the server database client has no request timeout. The watch is awaited before the
   rankings and before their log row is written, so a request that hangs could use up the rankings
   job's 300 seconds and leave no row. In normal use the cost is one indexed read (plus at most 10
   seconds for a send), and the rankings take at most 3.5 seconds, so this is unlikely.
   Fix: call the watch inside the recordCronRun handler, after the rankings are built, in a
   try/finally so it also runs when the build throws. Cap it at 15 seconds. Have it return
   { alertedAt, error }. Put alertedAt in the job result as healthWatchAlertedAt, and an error or a
   refused send in failedSteps, which already records the run as failed and sends the instant email.
   Before sending, look for a community-rankings row newer than the last cron-health start that
   holds healthWatchAlertedAt, and stay quiet if there is one. If that lookup fails, send.
   Add tests for each.
   Confirmed good: the route checks CRON_SECRET before anything else, the watch never throws, no
   league is read, and 10:45 UTC against a 26 hour limit gives no false alarm on a normal day.

3. MEDIUM, #96. The new sentence tells people to reload, which deletes what they typed.
   lib/lost-connection.ts:10-11, used by every form in the batch.
   Scenario: a member writes a long bio, or the owner writes a long guide answer. The connection
   drops. The form is kept, as the issue asks, and then says "Reload the page to check before you
   try again." Following that loses the text. For a password, a reload does not show whether it
   changed, so the advice does not work there at all.
   Fix: let the caller pass the sentence.
   - Saves that are safe to repeat (profile, page details, editing an entry, settings, names):
     "The answer did not arrive, so this may or may not be saved. What you typed is still here.
     Check your connection and save again."
   - Creates (new guide entry, accepting a submission, manual signal): "The answer did not arrive,
     so this may or may not be saved. What you typed is still here. Check in a new tab before you
     save again."
   - Password: "The answer did not arrive, so your password may or may not have changed. Try again.
     If your current password is refused, the new one is already in place."
   - Email: "The answer did not arrive. Look for a confirmation email before you try again."
   Lists and buttons with nothing typed can keep the present sentence.
   Add a test that a typed value is still in the field after a lost answer. The present tests cover
   a session list, a queue and a source list, and no form with typed text.

4. MEDIUM, #96. The Beacon Brief admin part is not built.
   The builder was right to skip it: WAVE3-COMMON.md lines 8 to 12 name
   components/admin/beacon-brief as never touch. BUILDER-RULES.md does not name it. The relay fix
   that needed the folder is now committed (8785efd0), so the reason has passed, but #96 cannot be
   closed yet. A dropped connection still replaces these screens with the error page:
   - articles-manager.tsx: delete (82), archive (95, new in the current edit), run (145) and
     searchPlayers (155)
   - categories-manager.tsx: run (55), which covers create and update
   - sources-manager.tsx: run (62), which covers create and update
   - webhooks-manager.tsx: run (38), which covers create and update
   - filtered-manager.tsx: run (75)
   - moderation-manager.tsx: run (644) and searchPlayers (288)
   - webhook-select-field.tsx: updateBeaconSetting (33)
   log-payloads.tsx already catches. Nothing is left for BEAM.
   Who: the builder who has articles-manager.tsx open now should do that file. One small follow-up
   builder should do the other six after that work is committed.
   How: answerOr(..., LOST) for the actions, with the sentences from finding 3. The two player
   searches return a list, so a lost answer needs its own line, "The search did not go through. Try
   again.", and must not set searched, or it reads as no players found.

5. LOW, #258. A connect that fails at the last step still lands on the sign-in page.
   app/auth/callback/route.ts:55-59.
   Scenario: the provider returns a code but the exchange fails (expired, or used twice). A
   signed-in member who was connecting goes to /login with a sign-in message, and the linking
   cookie stays for up to 10 minutes, so the next real sign-in is treated as linking. A return with
   neither a code nor an error (line 31) also sends a signed-in member to /login.
   Fix: move the "cookie and signed-in user" check and the cookie clearing into one helper. Use it
   for both cases, with connect_error=failed. Add a test for each.

6. LOW, #258. "That account is already connected to another FF Beacon account." can be false.
   lib/auth/account-error-messages.ts:69.
   Scenario: Google was already connected in another tab, and the member presses Connect in the old
   tab. From my knowledge of Supabase Auth, not tested here, identity_already_exists is also the
   code when the account is linked to this same member.
   Fix: "That account is already connected to an FF Beacon account.", the wording that
   connectErrorMessage already uses.

7. LOW, #96. A file upload that loses its connection can still replace the page.
   components/admin/attachment-uploader.tsx:33, 81.
   Scenario: the connection drops during the upload itself, the longest step. The storage client
   returns an error and does not throw, so the text is "The upload did not finish. Try again." and
   router.refresh() still runs. With no connection Next falls back to a full browser load, which is
   the outcome the comment on line 80 says it avoids.
   Fix: skip the refresh for that error too, and say "The upload did not finish. Reload the page and
   press Retry on that file."

8. LOW, #258, accessibility. The connect message may not be read out.
   app/my-beacon/account/page.tsx:105-112.
   Scenario: the message is already in the page when it loads, and many screen readers do not
   announce an alert that was there from the start. The reader lands at the top of the page with no
   word about what happened. The sentence also stays on screen after a later success on the page.
   Fix: a small client component that shows the message, moves focus to it once on load
   (tabIndex -1, visible focus) and removes connect_error from the address with
   history.replaceState. /login has the same pattern from before this batch; list it, do not widen
   this batch.

9. LOW, #257, tests. Nothing tests that a failed read sets readFailed.
   lib/data-freshness.ts:372-379. The report says the cron-health route test covers it, but that
   test replaces checkDataFreshness with a mock, so removing the flag would break no test.
   Fix: in lib/data-freshness.test.ts call checkDataFreshness with a client that returns an error
   for one table and no rows for another. Assert readFailed is true on the first and absent on the
   second. Add one render test of the admin overview for the failed job, league and table reads.

10. LOW, older than this batch, beside #257. The tag says "Before kickoff" after the season ends.
    app/admin/page.tsx, freshnessTone. The regularSeasonOnly rule gives an idle reason once the
    regular season is over, and the tag shows "Before kickoff" for any reason that is not out of
    season, next to the correct sentence "The regular season is over".
    Fix: label it "Idle" when outOfSeason is false; the sentence below gives the reason.

## Checked and correct

- #257: failed table, job log and league reads each say so, an empty table is kept apart, and the
  all-clear shows only when every table was read. Times use lib/datetime.ts.
- #39: failedSteps, unreadTables, freshnessError and emailed are truthful. An empty table is not a
  failure. A bad day can send a digest and one instant email, which the brief accepts.
- #95: all five pages ask for the data again. Each has one h1 and shows no error message text, only
  the reference code on the two general pages.
- #96: unstable_rethrow is kept, and the lists roll back.
- Sign-in: the login form and its tests are untouched. A taken address and a new address still get
  the same answer, and the new "canceled" sentence says nothing about accounts.
- No guard.test.ts or naming.test.ts was changed.

## Owner question

What happens now: every day a health check looks for scheduled jobs that did not run and emails you.
If that check itself does not start, another daily job notices and emails you the next morning. Both
run on the same schedule and use the same database and mail service. If the whole schedule stops, no
email comes, and that looks the same as a good day.

Choices:
A. Keep only this. No setup and no cost. A full stop of the schedule stays silent.
B. Keep this and add an outside timer. The health check contacts a free outside service each time it
   finishes. If that contact does not come, the service emails you. It covers a full stop. You would
   open one account and give us one web address. Confirm that the plan is free before signing up.

My pick: B, as a small separate step. Do not hold this batch for it. If you do not want another
account, A is acceptable once findings 1 and 2 are fixed.
