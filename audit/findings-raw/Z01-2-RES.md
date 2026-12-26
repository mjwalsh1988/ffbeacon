Reviewed: 123 files, 15255 lines. Skipped: nothing.

### Z01-2-RES-01
- Category: States and resilience
- Severity: High
- Title: One failed database read can make every rankings board answer "not found" for a minute
- What is wrong: The site keeps its list of value sources and its list of league formats in memory for 60 seconds. If the read of either list fails, the failure is dropped and an empty list is remembered as if it were the real answer. For the next minute, every visitor on that server copy gets no formats or no sources, even if the database recovered a second later. The rankings boards then return a real "page not found" to visitors and to Google, and the header says no value source is available.
- Location: lib/source.ts:41-48 (sources) and lib/source.ts:64-73 (formats); effects at app/rankings/(board)/[format]/layout.tsx:26-27, app/rankings/(board)/[format]/page.tsx:51-53 and 108-109, lib/preferences.ts:85-92 and 105-122, lib/league-format-resolution.ts:142-151, components/source-toggle.tsx:261-272
- Evidence: `const { data } = await supabase` then `return data ?? [];` inside `memoTtl("ref:formats", REF_TTL_MS, ...)`. The Supabase client returns an error and does not throw, and lib/memo-ttl.ts:49-53 only forgets an answer when it throws. The board layout then runs `if (!formats.some((f) => f.slug === slug)) notFound();`. The shared fetch retries dropped connections and 502, 503 and 504 answers, so this needs a failure that outlasts about 2.3 seconds of waits, or another kind of error such as a database timeout, which is not retried.
- How checked: code trace only
- Proposed fix: Read `error` in both functions and throw inside the memo callback, so a failure is never remembered. Better still, keep the last good list and serve it when a refresh fails, and throw only when there has never been a good one.
- What the fix could break: Many pages call these two functions. Throwing with no last good list would show the general error page where some pages now render partly empty. The header already catches a throw (components/site-header-controls.tsx:135). Serving the last good list avoids most of this, at the cost of slightly old settings during an outage.
- Needs database change: no
- Effort: small
- Confidence: high, because the dropped error, the memo rule and the notFound call are all directly visible; how often such a failure happens was not measured

### Z01-2-RES-02
- Category: States and resilience
- Severity: Medium
- Title: Database requests have no time limit, so a stalled database leaves pages hanging
- What is wrong: The shared connection code retries a database read that fails, but it never gives up on one that simply does not answer. A page waiting on a stalled request stays on its loading state until the hosting platform stops it, and the visitor never gets a "try again" message. The session check that runs before most pages has neither a time limit nor retries of its own.
- Location: lib/supabase/retrying-fetch.ts:61-72; lib/supabase/middleware.ts:8-27 and 51; lib/supabase/server.ts:14, 69 and 92
- Evidence: `const response = await baseFetch(input, init);` is awaited with no abort signal of its own, while the header comment (lines 14-15) says "a page that is going to fail still fails quickly". That holds for a refused connection, not a silent one. lib/account-tracking/record.ts:20-21 already works around it and says the shared client has no time limit.
- How checked: code trace only
- Proposed fix: Add a time limit to each GET and HEAD attempt (for example 10 seconds, combined with any signal the caller passed) and treat it like a dropped connection, with a cap on total time. Give the session client in lib/supabase/middleware.ts a fetch with a short limit. Leave writes alone, because a write that timed out may still have happened.
- What the fix could break: Slow but valid reads, mainly in scheduled jobs that share this code, could be cut off if the limit is too short. Use a longer limit for the admin client, or make it an option.
- Needs database change: no
- Effort: medium
- Confidence: medium, because the missing limit is certain but how the platform and the runtime's own defaults cut off a stalled request was not tested

### Z01-2-RES-03
- Category: States and resilience
- Severity: Medium
- Title: More admin controls lose typing or leave a wrong state when a save gets no answer
- What is wrong: These admin controls handle a save that is refused, but not one that never comes back, such as a dropped connection or a new version going live mid-save. The page is then replaced by the general error page and anything typed is gone, including long AI prompt text and order notes. On the complimentary order form the order may already have been created, so trying again can create a second one.
- Location: components/admin/setting-field.tsx:44-49; components/admin/new-order-form.tsx:57-70 and 72-87; components/admin/manual-signals-list.tsx:52-64; components/admin/recompute-bar.tsx:36-40; components/admin/reference-actions.tsx:30-39; components/admin/signal-weights-table.tsx:82-90; components/admin/sources-manager.tsx:51-59, 67-75 and 87-95; components/admin/value-bands-editor.tsx:78-82 and 105-111
- Evidence: `const res = await (action ?? updateBeaconSetting)(setting.key, value);` runs inside `startTransition(async () => ...)` with no try/catch. An uncaught rejection there goes to the nearest error page, and the only one that covers admin is app/error.tsx. The search in the same order form (new-order-form.tsx:47-53) does catch. This is the same defect as Z01-1-RES-06, in different files.
- How checked: code trace only
- Proposed fix: Wrap each save in try/catch and show a message that the save got no answer, keeping what was typed. On the order form, say "Check the order list before trying again". `useOrderAction` in components/admin/order-action.tsx:49-83 is a working pattern to copy.
- What the fix could break: Very little. A catch must not swallow the redirect Next.js performs when the admin session has ended.
- Needs database change: no
- Effort: small
- Confidence: high, because every listed handler was read and none has a catch

### Z01-2-RES-04
- Category: States and resilience
- Severity: Low
- Title: During an outage, visitors are told they made too many requests
- What is wrong: The check that limits repeated requests answers only yes or no. When the check itself fails, it answers no, which is the right safe choice, but the page then blames the visitor. Someone placing a first order during a database problem reads "That is a lot of orders in one minute", which is false and gives them the wrong idea of what to do.
- Location: lib/rate-limit-claim.ts:48-69; examples of the wording at app/actions/commerce.ts:221 and 350, app/actions/membership.ts:141-142, app/actions/league-list.ts:34-38, app/tools/custom-rankings/actions.ts:212-213
- Evidence: a database error reaches `return false;` in the catch at line 67, the same value as a real refusal at line 64. The caller then runs `if (!allowed) return refused("That is a lot of orders in one minute. Give it a moment and try again.");`
- How checked: code trace only
- Proposed fix: Keep refusing on failure, but add a version that returns "allowed", "limited" or "unavailable". Use it first in checkout, membership and password reset, with a message such as "We could not process that right now. Try again in a minute."
- What the fix could break: If a caller treated "unavailable" as allowed, the limit would stop protecting the site during an outage. A separate function keeps existing callers unchanged.
- Needs database change: no
- Effort: small
- Confidence: high, because both paths return the same value and the caller wording was read

### Z01-2-RES-05
- Category: States and resilience
- Severity: Low
- Title: Nobody is told if the monthly Long Shot history job never runs
- What is wrong: The daily health check emails the owner when a scheduled job should have run and did not. It skips any job tied to a day of the month, and its comment says no job works that way. One now does: the monthly job that refreshes the Long Shot player history. If it never starts, no alert goes out. A run that starts and fails is still reported.
- Location: lib/cron-health.ts:85-88 and 101-106; lib/cron-runs.ts:405-407
- Evidence: `if (f.dayOfMonth !== "*" || f.dayOfWeek !== "*") { return { checked: false,` and the registry entry `schedule: "0 12 1 * *"`.
- How checked: code trace only
- Proposed fix: Support a single plain day of the month with a maximum gap of about 32 days plus the usual grace, and correct the comment.
- What the fix could break: A false alarm in the job's first month unless its addedOn date is respected. The ledger must also keep monthly rows longer than the new gap; the job description says a year for everything but the frequent workers.
- Needs database change: no
- Effort: small
- Confidence: high, because the schedule and the skip rule are both explicit

### Z01-2-RES-06
- Category: States and resilience
- Severity: Low
- Title: A brief read failure sends the owner out of the admin area with no explanation
- What is wrong: Every admin page and save first checks that the person is an admin. If that check cannot be read, the code treats the owner as signed out or as an ordinary member. The owner lands on the sign-in page or on My Beacon with no message, and if this happens during a save, the unsaved typing is lost.
- Location: lib/admin-auth.ts:49-62; also lib/admin-auth.ts:26-35; example of a save that uses it at app/admin/beacon/actions.ts:29
- Evidence: `const { data: prefs } = await supabase` ignores the error, then `if (!prefs?.is_admin) { redirect("/my-beacon"); }`.
- How checked: code trace only
- Proposed fix: Read the error from both calls. Redirect only on a real "signed out" or "not an admin" answer. On a failed read, throw, so the error page offers a retry. Access must still be refused.
- What the fix could break: An expired session also comes back as an auth error, so that case must keep going to the sign-in page. Saves need the catch from Z01-2-RES-03 to keep typing.
- Needs database change: no
- Effort: small
- Confidence: high on the code path, medium on how often it happens

### Z01-2-RES-07
- Category: States and resilience
- Severity: Low
- Title: A member's saved source and format can be silently replaced when they cannot be read
- What is wrong: If the read of a member's saved choices fails, the page uses the browser cookie or the site default and says nothing. On a device without a matching cookie, the member sees another source's or format's numbers with no sign that their own choice was not applied. The failure is not logged either.
- Location: lib/preferences.ts:23-38, used at lib/preferences.ts:77-93 and 118-129
- Evidence: `const { data: prefs } = await supabase` drops the error, and `prefs?.default_source_slug ?? null` makes a failed read look the same as "never chose one".
- How checked: code trace only
- Proposed fix: Keep the fallback, but log the error and return a flag saying the saved choice could not be read, so the page can show one short line saying so.
- What the fix could break: Little if the flag is optional. An expired session is a normal case and should not trigger the notice.
- Needs database change: no
- Effort: small
- Confidence: high, because the error is plainly ignored; the page still names the source it shows, which limits the harm

### Z01-2-RES-08
- Category: States and resilience
- Severity: Low
- Title: Frequent jobs can fail to record a run without leaving any trace
- What is wrong: Jobs that run every few minutes write a history row only when something happened. If the database refuses that row, the code neither notices nor logs it. A failed run can then be missing from the admin history, along with the note that an alert email was sent. The ordinary jobs in the same file do check for this.
- Location: lib/cron-runs.ts:717-729 and 754-766
- Evidence: `async () => await admin.from("cron_runs").insert({` returns the error in its result and never looks at it, so the catch at lines 543-545 is not reached. Lines 625-628 and 655-661 do it correctly with `if (error) throw new Error(error.message);`.
- How checked: code trace only
- Proposed fix: Check `error` and throw inside both callbacks, as the other two writes do. The existing wrapper turns that into a logged warning.
- What the fix could break: Nothing likely; the wrapper already catches a throw.
- Needs database change: no
- Effort: small
- Confidence: high, because both patterns sit side by side in one file

### Z01-2-RES-09
- Category: States and resilience
- Severity: Low
- Title: The once-a-day "errors are being held back" email is lost if it fails to send
- What is wrong: When the daily limit on error emails is reached, the site sends one notice saying later errors are being saved without an email. It uses up that day's notice before sending and ignores whether the send worked. If the email service is down at that moment, no notice can be sent for 24 hours.
- Location: lib/client-errors/alert.ts:72-88
- Evidence: the slot is claimed with `windowSeconds: 86_400`, then `await sendClientErrorLimitEmail({` runs and its result is not read. The normal alert at line 156 does check, with `if (!sent.ok) return false;`.
- How checked: code trace only
- Proposed fix: Check the result and log a failure. To allow a retry, use a one-hour attempt slot and claim the 24-hour slot only after a successful send.
- What the fix could break: Two reports arriving together could send two notices if the one-hour slot is left out.
- Needs database change: no
- Effort: small
- Confidence: high, because the order of the claim and the send is explicit

### Z01-2-RES-10
- Category: States and resilience
- Severity: Low
- Title: Choosing a source or format can do nothing, or stay on "Loading" with no way out
- What is wrong: Picking a value source or format first writes a note to browser storage. If the browser blocks storage, that step fails, the rest never runs, and the menu closes with nothing saved, loaded or announced. Separately, the page waits for the save to finish before it loads the new view. If the save never answers, the control stays locked and a screen reader user has heard only "Loading".
- Location: components/source-toggle.tsx:132-134, 174-176 and 190-196; components/format-toggle.tsx:116-118 and 146-147
- Evidence: `window.localStorage.setItem(LOCAL_STORAGE_KEY, slug);` has no try/catch and the caller is `onClick={() => void selectSource(option.slug)}`, so the failure is dropped. `await Promise.all([` at source-toggle.tsx:192 has no time limit.
- How checked: code trace only
- Proposed fix: Remove the storage write if nothing reads it, or wrap it in try/catch. Race the save against about 4 seconds and then load the page anyway, since the address already carries the choice.
- What the fix could break: If the page loads before a slow save finishes, the choice applies to that page but may not be remembered.
- Needs database change: no
- Effort: small
- Confidence: medium, because the code path is certain but blocked storage and a save that never answers are uncommon

## Outside my piece
- lib/long-shot/leaderboards.ts:153-157 and lib/signal-scout/leaderboards.ts:229-235 cache player names for a time set by CACHE_TTL_SECONDS (60 seconds in the Long Shot file). lib/user-identity.ts falls back to "Scout" labels when a read fails, so a failed read can show placeholder names until the cache expires. Minor, because it clears itself.
