Reviewed: 123 files, 15255 lines. Skipped: nothing.

### Z01-2-HEALTH-01
- Category: Code health
- Severity: Medium
- Title: One failed read of the format or source list is treated as "there are none" and kept for a minute
- What is wrong: The site keeps a short list of league formats and value sources that nearly every page uses. If the database refuses that read, the code ignores the error, treats the list as empty, and hands the empty list to every visitor on that server for 60 seconds. During that minute every rankings board answers "page not found" to people and to Google. Nothing is written to the log, so the owner would not know why. The nightly community rankings job would also build nothing and return an empty result without an error.
- Location: lib/source.ts:39-51 and lib/source.ts:62-76. Effects: app/rankings/(board)/[format]/layout.tsx:26-27, app/rankings/(board)/[format]/page.tsx:51-53 and 109, lib/community-rankings/build.ts:73, app/api/cron/recalculate-derived/route.ts:95, app/api/cron/sync-weekly-projections/route.ts:65, lib/preferences.ts:107-109
- Evidence: "const { data } = await supabase" then "return data ?? [];" inside memoTtl(..., 60_000). memoTtl drops an entry only when the loader throws, and this loader never throws. The rankings layout calls notFound() when the slug is not in the list.
- How checked: code trace only
- Proposed fix: Read `error` in both functions, log it, and throw so the empty list is never stored. If a softer result is wanted, return the last good list. Add a test that a failed read is not remembered.
- What the fix could break: About 60 places call these functions. A page with no catch would show the error page where it now shows an empty or 404 page. That is more truthful, but the site header must be checked first because it is on every page.
- Needs database change: no
- Effort: medium
- Confidence: high on the code path; how often it happens is unknown, because the Supabase client already retries brief network, 502, 503 and 504 failures on reads

### Z01-2-HEALTH-02
- Category: Code health
- Severity: Medium
- Title: The admin gate and the shared rate limiter have no test of their own
- What is wrong: One small file decides who may enter the admin area, and another decides whether a visitor has made too many requests. Every test that mentions them replaces them with a stand-in, so nothing tests the real rules. A mistake that let a signed-in non-admin through, or that let requests pass when the limiter cannot be read, would not fail any test.
- Location: lib/admin-auth.ts:24-64 and lib/rate-limit-claim.ts:36-69 (claimRateLimitSlot)
- Evidence: Searching all test files for both modules finds only vi.mock replacements, plus lib/security/order-pages-auth.test.ts, which checks that the text "await requireAdmin(" appears in pages and does not run it. Untested branches: signed out goes to login, non-admin goes to /my-beacon, a failed preferences read refuses, the limiter returns false on a database error, and the sharedKey path.
- How checked: code trace only
- Proposed fix: Add two small test files with a fake Supabase client covering those five branches.
- What the fix could break: Nothing; tests only.
- Needs database change: no
- Effort: small
- Confidence: high, the search covered every .test.ts and .test.tsx file in the repository

### Z01-2-HEALTH-03
- Category: Code health
- Severity: Medium
- Title: A monthly job that never starts is never reported
- What is wrong: The daily health check looks for scheduled jobs that did not run, because a job that never starts leaves no trace. It skips any job that runs on a set day of the month. The Long Shot history job, added in November 2026, runs on the first of each month, so if the platform misses it, the player pool stays a month or more out of date with no alert. A run that starts and fails is still emailed.
- Location: lib/cron-health.ts:85-88 and 101-106; job at lib/cron-runs.ts:404-411
- Evidence: expectationFor returns checked: false with "Runs on specific days, which this check does not model." The comment above it says "Nothing in CRON_JOBS uses those today", which stopped being true. lib/data-freshness.ts FRESHNESS_SPECS has no entry for the history pool either.
- How checked: code trace only
- Proposed fix: Treat a single fixed day of the month as a known schedule with a maximum gap of about 32 days, use the job's addedOn date when it has never run, correct the comment, and add a test for "0 12 1 * *".
- What the fix could break: A wrong gap would send a false alert once a month. Check that the ledger keeps the job's rows for more than 32 days (standard retention is 365 days).
- Needs database change: no
- Effort: small
- Confidence: high, both the check and the freshness list were read in full

### Z01-2-HEALTH-04
- Category: Code health
- Severity: Medium
- Title: Creating a free order can lose the form and never say whether the order was made
- What is wrong: On the admin page for giving a customer a free review, a dropped connection while saving is not handled. The page is replaced by the general error page, the typed notes are lost, and nothing says whether the order exists. The natural next step is to try again, and no check in the action looks for an existing order, so the customer could get two orders and two emails. Other order screens already handle this with a clear message. The same gap is in several older settings screens, where a retry is harmless but typed text is lost.
- Location: components/admin/new-order-form.tsx:72-87 (submit) and 57-70 (loadTeams). Same gap: components/admin/recompute-bar.tsx:36, reference-actions.tsx:31, setting-field.tsx:45, signal-weights-table.tsx:82, sources-manager.tsx:51, 67 and 87, value-bands-editor.tsx:78 and 105, manual-signals-list.tsx:52. Correct pattern: components/admin/order-action.tsx:58-62. Action: app/admin/orders/actions.ts:1289
- Evidence: The search handler in the same form has try and catch (lines 47-53); submit awaits createComplimentaryOrderAction with neither. The project is on React 19, where an error thrown in an async transition goes to the nearest error page. There is no error.tsx under app/admin, only app/error.tsx.
- How checked: code trace only
- Proposed fix: Catch the failure in submit and show the wording order-action.tsx uses: the change may or may not have been made, check the orders list first. Rethrow Next redirects as that file does. Then use the same small helper in the other screens.
- What the fix could break: A catch that swallows Next's redirect signal would stop a signed-out admin from being sent to login, so the rethrow is needed.
- Needs database change: no
- Effort: small
- Confidence: medium, the missing catch is certain and neither the action nor the insert (lib/commerce/orders.ts:230-288) checks for a duplicate, but the error page behavior was not run and database constraints were not checked

### Z01-2-HEALTH-05
- Category: Code health
- Severity: Medium
- Title: For three frequent jobs, a refused run record disappears without a log line
- What is wrong: Each scheduled job writes a record of its run. For three frequent jobs (league sync worker, league view alerts and market signals) the code does not look at the database's answer, so if the database refuses the record nothing is logged. A failure can go missing from the admin list. The marker that says "an alert was already sent" is lost with it, so later runs on another server may email again. The version used by all the other jobs does check the answer.
- Location: lib/cron-runs.ts:717-729 and 754-766 (quiet path); compare 624-628 and 653-661 (normal path); helper at 540-546
- Evidence: The quiet path is "await admin.from("cron_runs").insert({...})" with the result dropped. The normal path has "if (error) throw new Error(error.message);". boundedLedgerWrite logs only when something throws, and the Supabase client returns errors without throwing.
- How checked: code trace only
- Proposed fix: Add the same error check to both quiet inserts, and a test in lib/cron-runs.test.ts that a refused insert is logged and the job's result still comes back. Today's refused-write test covers only the normal path.
- What the fix could break: Very little; the helper already catches the throw and only logs it.
- Needs database change: no
- Effort: small
- Confidence: high on the missing check; medium on repeat emails, since each server also remembers recent alerts in memory

### Z01-2-HEALTH-06
- Category: Code health
- Severity: Medium
- Title: The code that suspends an account and lists suspicious accounts is untested, and two of its reads fail silently
- What is wrong: One file suspends and restores accounts, ranks suspicious ones, and deletes old sign-in records. Tests elsewhere use stand-ins for it, so its own rules are never tested. Two of its reads return nothing on failure with no log, and one of them supplies the account list in the usage alert email. The owner could get an alert with no accounts listed and no hint that the list could not be read.
- Location: lib/account-tracking/store.ts:304 (setLeagueAccessSuspension), 166 (listAccountsBySuspicion), 348 (backfillAccountRecords), 392 (pruneLoginEvents); silent failures at 132 and 137 (loadAccountEmails) and at about 437 and 448 (loadMostActiveAccounts)
- Evidence: "if (error) return [];" and "} catch { return []; }" with no console call. app/admin/system/accounts/actions.test.ts and app/api/cron/league-view-alerts/route.test.ts replace this module.
- How checked: code trace only
- Proposed fix: Log both failures. Return null for a failed most-active read so the email can say "The account list could not be read". Add tests for suspend, restore, unknown account, a failed read, and lists longer than one page.
- What the fix could break: The alert email builder must accept null. Logs must carry no email addresses.
- Needs database change: no
- Effort: medium
- Confidence: high, the file was read in full and its test references searched

### Z01-2-HEALTH-07
- Category: Code health
- Severity: Low
- Title: Two admin screens still say 24 hours for a wait time that is now a setting
- What is wrong: The time a PayPal or Venmo membership payment may take to confirm is a setting. The order screen still tells the owner that the customer was told 24 hours, whatever the setting is. The help text beside the setting says the order emails, the locked Game Plan and the Terms still use a fixed 24 hours, but all three now follow the setting. The owner could avoid changing it, or quote a customer the wrong time.
- Location: components/admin/order-payment-panel.tsx:327-328 and components/admin/membership-settings-form.tsx:271; the setting is used in lib/email/order-emails.ts:775, lib/membership/locked-notice.ts:40-45 and lib/legal/membership-facts.ts:52
- Evidence: "this can take up to 24 hours." is literal text. membership-facts.ts has "confirmHours: count(settings.manualActivationHours, "hour")".
- How checked: code trace only
- Proposed fix: Pass the hours setting to the payment panel, or reword it without a number. Correct the help text to say those three places follow the setting.
- What the fix could break: An order placed before the setting changed was told the old number, so wording without a number is safest on the order screen.
- Needs database change: no
- Effort: small
- Confidence: high, all five places were read

### Z01-2-HEALTH-08
- Category: Code health
- Severity: Low
- Title: Failed reads of a person's own settings leave no trace
- What is wrong: When the read of a signed-in person's saved source and format fails, the site acts as if nothing was saved and shows the cookie or default choice. The numbers on the page can change with no explanation. The admin check drops the same error, so during a database problem the owner is sent to the ordinary dashboard as if not an admin. That refusal is the safe choice. Neither case is logged, so both would be hard to diagnose.
- Location: lib/preferences.ts:23-38; lib/admin-auth.ts:30-35 and 55-62
- Evidence: "const { data: prefs } = await supabase" with no `error` read in all three places.
- How checked: code trace only
- Proposed fix: Read `error` and log it with no personal data. Keep the current fallback and keep refusing admin access.
- What the fix could break: Nothing in behavior; more log lines during an outage. Do not log the normal "no session" answer from the auth call.
- Needs database change: no
- Effort: small
- Confidence: high, all three reads are short and plain

### Z01-2-HEALTH-09
- Category: Code health
- Severity: Low
- Title: The daily "too many browser errors" notice can be lost for the day
- What is wrong: When browser error emails reach their daily limit, the owner should get one notice saying that further errors are only being saved. The code uses up the day's single notice before sending and does not look at whether the send worked. If the mail service refuses it, no second try happens for 24 hours. The counts of unsent errors in these emails also show 0 when the count could not be read.
- Location: lib/client-errors/alert.ts:58-69 (unsentLastDay), 72-88 (sendDailyLimitNotice) and about 149 (repeat count); lib/email/send.ts:69-126
- Evidence: "await sendClientErrorLimitEmail({" ignores the result, and sendEmail returns { ok: false } without throwing. "const { count } = await query; return count ?? 0;" drops the error.
- How checked: code trace only
- Proposed fix: Check the result and allow a retry after a short wait, for example with an hourly attempt slot plus a daily sent marker. Have the email say "could not be counted" when a count fails.
- What the fix could break: A careless retry could send the notice many times, so keep an attempt limit.
- Needs database change: no
- Effort: small
- Confidence: high on the code; the impact is small because the send failure itself is logged and the reports are still saved

### Z01-2-HEALTH-10
- Category: Code health
- Severity: Low
- Title: Problems saving or reading a visitor's Sleeper account are hidden in several places
- What is wrong: The code around the saved Sleeper account catches unexpected failures and shows the visitor a general message, but five of those catches write nothing to the log. If saving broke for everyone, the owner would hear about it only from visitors. Other failures in the same file are logged.
- Location: lib/sleeper-handle/resolve.ts:126, 267, 459 and 493; lib/sleeper-handle/limit.ts:31
- Evidence: Each is a bare "} catch {" with no console call, while resolve.ts:119 and 174 call console.error.
- How checked: code trace only
- Proposed fix: Add one console.error to each with a short label and the error message, leaving out the username.
- What the fix could break: Nothing for visitors. A catch that covers an expected case, such as running outside a request, should stay quiet or it will fill the log.
- Needs database change: no
- Effort: small
- Confidence: medium, the catches are certain but the functions they call may log some failures themselves

### Z01-2-HEALTH-11
- Category: Code health
- Severity: Low
- Title: The content security policy watches for problems but reports them nowhere
- What is wrong: The site sends browsers a list of allowed scripts and services in a trial mode that blocks nothing. The plan in the file is to collect violations and then turn blocking on. No reporting address is set, so violations appear only in each visitor's own browser console. The policy gives no protection today, and the evidence needed to turn it on is never gathered.
- Location: lib/security-headers.ts:104-117
- Evidence: The header key is "Content-Security-Policy-Report-Only", and a search of the repository found no report-uri or report-to.
- How checked: code trace only
- Proposed fix: Either add a small rate-limited reporting address that stores only the blocked host and the page path, or test the main pages by hand and turn blocking on.
- What the fix could break: Reports can be numerous and full of browser extension noise. Turning blocking on without testing could break Stripe, sign-in or analytics.
- Needs database change: no (yes if reports are stored in a table)
- Effort: medium
- Confidence: high, the header builder was read and the search returned nothing

### Z01-2-HEALTH-12
- Category: Code health
- Severity: Suggestion
- Title: Leftover code that nothing uses, some of which can still get in a visitor's way
- What is wrong: The source and format menus save a second copy of the choice in browser storage that nothing on the site reads. In a browser that blocks storage, that unneeded step can throw an error before the choice is saved. Separately, one source helper has no users, and one health check function is used only by its own test, so that test proves nothing about the live job.
- Location: components/source-toggle.tsx:133 and 175; components/format-toggle.tsx:117; lib/source.ts:99-104 (getDefaultSourceSlug); lib/cron-health.ts:288 (isStaleRunning)
- Evidence: Three localStorage.setItem calls and no matching getItem in the repository. closeAbandonedRuns works out its own cutoff and does not call isStaleRunning.
- How checked: code trace only
- Proposed fix: Delete the three storage writes and getDefaultSourceSlug. Have closeAbandonedRuns share its cutoff with isStaleRunning, or remove the function and test the live path.
- What the fix could break: Nothing found; the real choice is kept in the cookie and the account.
- Needs database change: no
- Effort: small
- Confidence: high that the code is unused; medium on the blocked storage case, which was not tried in a browser

## Outside my piece
- lib/cron-auth.ts: when the cron secret is missing or wrong, every scheduled job including the health check is refused with no log line and no run record. Related to Z01-1-HEALTH-01.
- app/tools and components (for example components/player-profile/value-trend-chart.tsx:203, app/tools/on-the-clock/available-list.tsx:549): numbers use toLocaleString() with no locale, so a browser set to another language can show a different format from the server. lib/rankings/locale-guard.test.ts guards against this only for the files it covers.
- scripts/_supabase.ts and lib/long-shot/history/sync.ts:106: two more copies of the database retry helper in lib/supabase/retry.ts. No drift found between the first two today.
