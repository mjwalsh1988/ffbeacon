# Build report M-Z01-1-1

## #257 Admin overview reported good health when it could not read the data (built)

Wrong: a failed table, job log or league read showed as all clear, "No rows",
"No runs yet" or "No leagues have been pulsed yet".

Changed:
- lib/data-freshness.ts: a failed read sets readFailed, separate from the
  "unknown" level that an empty table also gets. New unreadOnly().
- app/admin/page.tsx, app/admin/crons/page.tsx, components/cron-status-badge.tsx.

Admin sentences:
- "N table(s) has not been written within its limit: ... The site is still serving those rows as if they were current." (plural: "have not been written within their limits")
- "N table(s) could not be checked: ..."
- "N table(s) has no rows to check: ..."
- "Every watched table was written within its limit."
- "Every watched table is within its limit or has nothing to write right now."
- "Could not be read" (table tag, job badge, Newest row, Written, Last run)
- "The league list could not be read."
- "The run log could not be read. Reload the page to try again."

Tests: the flag is covered through the cron-health route test. The two admin
pages have no page test.

## #38 A broken health check emailed nobody (built)

- lib/cron-alerts.ts: cron-health is no longer excluded from the instant
  failure email. decideAlert() lost its job name argument.
- lib/cron-alerts.test.ts: the test that pinned the old exclusion is replaced
  by one that asserts the alert (the brief says it must change).
- Never started: lib/cron-health-watch.ts, called from the daily
  community-rankings cron (10:45 UTC). It emails the normal "did not run"
  message when cron-health has no run in 26 hours. Never throws.

## #39 The health check reported success when parts failed (built)

- cron-health route returns failedSteps (abandoned runs not closed, freshness
  check thrown, unreadable tables, digest not sent, ledger prune failed), so the
  run is recorded as failed. An empty table is not a failed step.
- New result fields unreadTables and freshnessError. tablesChecked now counts
  only tables that were read.
- sendCronHealthEmail returns the send result; emailed is true only when the
  mail service accepted it.
- When there are other problems too, a failed step sends the instant failure
  email beside the digest.
- Tests: app/api/cron/cron-health/route.test.ts, lib/cron-health-watch.test.ts.

## #258 Canceling Google or Discord showed the wrong message (built)

- app/auth/callback/route.ts reads error and error_code, and clears the linking
  cookie. A signed-in member who was connecting goes to
  /my-beacon/account?connect_error=CODE; everyone else to /login?error=CODE.
- lib/auth/login-errors.ts, lib/auth/account-error-messages.ts,
  app/my-beacon/account/page.tsx.

New sentences:
- "Sign-in was canceled. Choose a way to sign in below."
- "Connecting the account was canceled. Nothing changed."
- "That account is already connected to another FF Beacon account."
- "We could not connect that account. Try again."

## #95 Try again did not load the data again (built)

- app/error.tsx and the three game error pages call router.refresh() and
  reset() in one transition. app/global-error.tsx reloads the document.
- app/leagues/[league_id]/error.tsx already reloads; unchanged.
- Tests: app/error-pages.test.tsx.

## #96 A dropped connection replaced the form (built except Beacon Brief admin)

- New lib/lost-connection.ts: answerOr() calls unstable_rethrow and returns a
  refused result, so each form uses its own error line and optimistic lists
  roll back.
- Applied to: account email, password, sessions, sign-in providers, profile;
  admin ai-model-field, sources-manager, commerce-settings, format-names,
  guide entries and page details, guide submission accept, guide submissions,
  manual composer, attachment uploader, brief desk edition review and relays.
- Sign-in providers also drop the linking cookie when connecting fails.
- app/login/login-form.tsx: already fixed by earlier work. All sign-in calls go
  through askSupabase (try/catch) and the reset request has its own catch;
  app/login/login-form.test.tsx covers the lost connection and passes.
- New sentence: "The answer did not arrive, so the change may or may not have
  been made. Reload the page to check before you try again." Several admin
  forms put "Failed: " or "Could not save: " in front of it.

LEFT: components/admin/beacon-brief (articles-manager, categories-manager,
sources-manager, webhooks-manager, filtered-manager, moderation-manager,
webhook-select-field) is on the WAVE3-COMMON never-touch list, and another
builder has changes in that folder now. Wrap each awaited action there in
answerOr(..., LOST). BEAM files are gone.

## Files changed

app/admin/page.tsx, app/admin/crons/page.tsx, components/cron-status-badge.tsx,
lib/data-freshness.ts, app/api/cron/cron-health/route.ts, route.test.ts (new),
app/api/cron/community-rankings/route.ts, lib/cron-health-watch.ts (new) and
test (new), lib/cron-alerts.ts and test, lib/email/cron-health-emails.ts,
app/auth/callback/route.ts and test, lib/auth/login-errors.ts and test,
lib/auth/account-error-messages.ts, app/my-beacon/account/{page, email-form,
password-form, sessions-list, identity-manager}.tsx,
app/my-beacon/profile/profile-form.tsx, app/error.tsx, app/global-error.tsx,
app/error-pages.test.tsx, app/games/{long-shot, signal-scout,
would-you-rather}/error.tsx, lib/lost-connection.ts and test (new),
components/admin/{ai-model-field, sources-manager, commerce-settings-manager,
format-names-editor, guide-entries-manager, guide-submission-accept-form,
guide-submissions-manager, manual-composer, attachment-uploader}.tsx,
components/admin/brief-desk/{edition-review, relays-manager}.tsx

## DATABASE STEP

None.

## Checks

- vitest, 32 targeted files: 335 tests pass (one test of mine needed a
  next/link mock and was rerun).
- eslint on the changed files: clean.
- tsc: no errors in my files. Errors remain in
  app/leagues/[league_id]/game-plan/page.tsx, which another builder is editing.

## Owner questions

1. If the daily health check never starts, the community rankings job now
   emails you the next morning. Choices: keep that, or also add an outside
   uptime ping, which would still work if the whole schedule stopped. My pick:
   keep it, and add a ping only if you want that second cover.

## Not checked

Browser and screen reader pass. The exact parameters Google and Discord send
back on cancel (assumed access_denied with no error_code of its own).

## Noticed, not fixed

- A linking cookie left behind by pressing Back at the provider still marks a
  sign-in within 10 minutes as account linking.

## Review fixes

1. A cron-health run still "running" past its time limit is now emailed as
   stalled by the community rankings job.
2. The watch runs inside that job after the build (also when it throws), is
   capped at 15 seconds, records healthWatchAlertedAt, stays quiet until
   cron-health finishes a run again, and reports its own errors or a refused
   send as a failed step. If the build throws, the marker is not stored, so
   that day's alert can repeat the next morning.
3. Forms with typed text no longer say to reload. Sentences for save, create,
   password and email are in lib/lost-connection.ts.
4. The seven Beacon Brief admin components use answerOr; both player searches
   say "The search did not go through. Try again."
5. A failed code exchange, or a return with no code and no error, sends a
   connecting member back to the account page.
6. "already connected to an FF Beacon account" (no "another").
7. A dropped upload says to reload and press Retry, and does not refresh.
8. New app/my-beacon/account/connect-notice.tsx takes focus once and removes
   connect_error from the address.
9. readFailed is tested; app/admin/overview-read-failed.test.tsx renders the
   overview.
10. A table idle outside the preseason case is tagged "Idle".

No outside uptime service was added, so the owner question above is closed.
Noticed: getArticleDetail in articles-manager.tsx still has no catch (not
listed). Not checked in a browser or with a screen reader.

Checks: vitest 102 files and 753 tests pass, plus 3 in
lib/lost-connection-review.test.tsx; tsc clean; eslint clean.

## Second review fixes

1. A thrown rankings build is held, so the alert marker and watch error are
   recorded; the route still answers 500.
2. Order editor uploads, article delete and archive, and category, source and
   webhook list actions no longer say a bare reload. The other batch's archive
   changes are untouched.
3. Killed-run email: both contradicting phrases removed; its subject now says
   "never finished" (my addition).
4. Edition page actions use a "change" sentence, not a save one.
5. Article details that fail to load say so, with a "Load details again" button.
6. Stray backslashes removed.

Checks: vitest 99 files, 778 tests pass; tsc and eslint clean. Not checked in a
browser or with a screen reader.
