Reviewed: 123 files, 15255 lines. Skipped: nothing.

### Z01-2-BUG-01
- Category: General bugs
- Severity: Medium
- Title: One failed read of the source or format list blanks values for up to a minute
- What is wrong: The lists of value sources and league formats are read once and kept in memory for 60 seconds. If that read fails, the code ignores the error and keeps an empty list as if it were the real answer. Every visitor served by that server copy then sees no sources and no values until the minute is up, instead of one request being affected.
- Location: lib/source.ts:43-48 and lib/source.ts:66-73, with lib/memo-ttl.ts:49-52
- Evidence: `const { data } = await supabase` ... `return data ?? [];` inside memoTtl. memoTtl only drops an entry when the callback throws (`fn().catch((err) => { store.delete(key); throw err; })`), and supabase-js returns the error here without throwing. lib/preferences.ts also turns off its format check when the list is empty (`activeSlugs.size === 0 ||`).
- How checked: code trace only
- Proposed fix: Read `error` too and throw it inside the memoTtl callback, so the entry is dropped. Catch it outside memoTtl and return an empty list for that one request.
- What the fix could break: During a long outage each request would retry the read instead of waiting out the minute, which adds load. Callers would still get an empty list, so they need no change.
- Needs database change: no
- Effort: small
- Confidence: high, the error is visibly dropped; the retry wrapper in lib/supabase/retrying-fetch.ts makes short outages less likely to reach it, so how often it happens is unknown

### Z01-2-BUG-02
- Category: General bugs
- Severity: Medium
- Title: A missed run of the monthly Long Shot history job is never reported
- What is wrong: The health check that notices a scheduled job did not run skips any job that runs on certain days of the month. Its comment says no job does that, but the Long Shot history job runs on the first of each month. If that job stops firing, this check will not tell the owner.
- Location: lib/cron-health.ts:101-106, comment at lib/cron-health.ts:85-88; the job is at lib/cron-runs.ts:405-407
- Evidence: `if (f.dayOfMonth !== "*" || f.dayOfWeek !== "*") { return { checked: false,` and the job has `schedule: "0 12 1 * *"`.
- How checked: code trace only
- Proposed fix: For a single numeric day of the month with any month and any weekday, return checked with a maximum gap of about 32 days. Correct the comment.
- What the fix could break: A false alarm is possible if the history rows for this job are deleted before 32 days, or right after a new monthly job is added. Check retentionDaysFor and the first-run handling at the same time.
- Needs database change: no
- Effort: small
- Confidence: high, the schedule and the skip are both in the code

### Z01-2-BUG-03
- Category: General bugs
- Severity: Low
- Title: The admin pages say the monthly job runs daily
- What is wrong: The text that describes a job's schedule leaves out the day-of-month part. The Long Shot history job runs once a month but is described as "Daily" with a time. The owner could think 29 or 30 runs a month are missing.
- Location: lib/cron-runs.ts:50 and lib/cron-runs.ts:86; shown at app/admin/page.tsx:542 and app/admin/beacon/runs/page.tsx:92
- Evidence: `const [minute, hour, , month] = schedule.trim().split(/\s+/);` skips the third field, and the function ends with "Daily, " plus the time.
- How checked: code trace only
- Proposed fix: Read the day-of-month and day-of-week fields. Return "Monthly on day 1, 8:00 AM EDT" for a single day, and the raw schedule for patterns the function does not handle.
- What the fix could break: The registry test in lib/cron-runs.test.ts requires every job to have a description that is not the raw schedule, so the monthly wording has to cover this job.
- Needs database change: no
- Effort: small
- Confidence: high, the field is skipped in the code

### Z01-2-BUG-04
- Category: General bugs
- Severity: Medium
- Title: Clearing a number box in admin settings turns the setting into 0
- What is wrong: On several admin settings screens, an emptied number box is treated as zero. On the shared settings form, clearing a box and tabbing away puts 0 in it with no message, and the next save stores it if 0 is allowed. On the FF Beacon settings, weights and value band screens, saving an empty box stores 0 and says it saved. These numbers feed player values, so one slip could shift the site's figures.
- Location: components/admin/settings-form-kit.tsx:52-57; components/admin/signal-weights-table.tsx:85-86; components/admin/value-bands-editor.tsx:80 and 108; components/admin/setting-field.tsx:47
- Evidence: `const n = Number(text); if (Number.isFinite(n)) onChange(n);` and Number("") is 0. The typing handler just below does guard against blank. The server does not catch it either: app/admin/beacon/actions.ts:37-39 uses `Number(raw)`, line 61 allows a weight of 0, and line 200 only checks that the ceiling is not below the floor.
- How checked: code trace only
- Proposed fix: Treat blank text as not a number in all four places. The shared form should restore the last value; the others should show "Enter a number" and not call the server. Reject a blank number in updateBeaconSetting as well.
- What the fix could break: An admin who clears a box to mean zero would have to type 0.
- Needs database change: no
- Effort: small
- Confidence: high, both the browser and server paths were read; settings with a minimum above 0 are refused by the server on the Game Plan screen

### Z01-2-BUG-05
- Category: General bugs
- Severity: Medium
- Title: A dropped connection during an admin save replaces the page with the error screen
- What is wrong: Many admin buttons call the server without handling a call that never comes back. If the connection drops or a long recompute times out, the whole page is replaced by the general error page. The admin is not told whether the change happened, and typed text such as notes on a new order is lost. The new order form matters most, because the order may already exist and a second try could create another one.
- Location: components/admin/new-order-form.tsx:59-60 and 75-76; components/admin/recompute-bar.tsx:36-38; components/admin/reference-actions.tsx:31-36; components/admin/setting-field.tsx:45-47; components/admin/signal-weights-table.tsx:82-84; components/admin/value-bands-editor.tsx:80 and 107; components/admin/sources-manager.tsx:51-52, 67-68 and 87-88; components/admin/manual-signals-list.tsx:52-54
- Evidence: Each awaits the server action inside startTransition with no try or catch. React 19 (package.json) sends an error from such a transition to the nearest error page, and the only one covering admin is app/error.tsx. components/admin/order-action.tsx:58-67 already handles this case with OUTCOME_UNKNOWN.
- How checked: code trace only
- Proposed fix: Wrap each call as useOrderAction does: catch, call unstable_rethrow, and show the "may or may not have been made" message. sources-manager.tsx should also undo its early on-screen change, and manual-signals-list.tsx should clear pendingId.
- What the fix could break: Little. Leaving out unstable_rethrow would swallow the redirect sent when an admin session has ended.
- Needs database change: no
- Effort: medium
- Confidence: high on the missing handling, medium on how often a call fails this way

### Z01-2-BUG-06
- Category: General bugs
- Severity: Medium
- Title: Choosing a source or format does nothing when the browser blocks site storage
- What is wrong: Before saving a choice, both menus write a copy to the browser's local storage. In a browser that blocks site storage, or when it is full, that write throws an error and the rest never runs. The menu closes, nothing changes, and the visitor hears no message. Nothing in app, lib or components reads this copy back, so the write has no benefit.
- Location: components/format-toggle.tsx:117; components/source-toggle.tsx:133 and 175
- Evidence: `window.localStorage.setItem(LOCAL_STORAGE_KEY, slug);` sits outside any try block. A search of app, lib and components for a read of "ffbeacon.format" or "ffbeacon.source" from local storage found none; the same names in lib/preferences.ts are cookies.
- How checked: code trace only
- Proposed fix: Delete the three localStorage writes and the key constants. The cookie and account saves already keep the choice.
- What the fix could break: Nothing found that depends on them. Check the toggle tests for an expectation on localStorage first.
- Needs database change: no
- Effort: small
- Confidence: high on the code path, medium on how many visitors block storage

### Z01-2-BUG-07
- Category: General bugs
- Severity: Low
- Title: An old or mistyped link makes the menu name a format or source the page is not using
- What is wrong: When a link carries a format or source that does not exist or was retired, the menu inside the settings panel shows a stand-in name. The format menu always says "Redraft PPR" and the source menu shows the first source in the list. For formats, the page itself ignores the bad value and uses the visitor's saved choice, so the menu and the page disagree.
- Location: components/format-toggle.tsx:64 and 184-187; components/source-toggle.tsx:73 and 230-235
- Evidence: `urlSlug ?? saved ?? initialSlug ?? DEFAULT_FORMAT_SLUG` takes the address value unchecked, then the label falls to `"Redraft PPR"`. lib/preferences.ts resolveFormatSlug and components/use-value-choices.ts both check the address value against the known list first.
- How checked: code trace only
- Proposed fix: Use the address value only when it is in the options list, as use-value-choices.ts does.
- What the fix could break: Nothing expected for valid links.
- Needs database change: no
- Effort: small
- Confidence: high, the unchecked value and the fixed label are both in the code

### Z01-2-BUG-08
- Category: General bugs
- Severity: Low
- Title: Turning off two manual signals quickly brings the first one back on screen
- What is wrong: Each deactivate button works from the list as it was when clicked, and only the clicked row is locked. If the admin turns off a second signal before the first finishes, the second result puts the first signal back on screen as active. The spoken count of remaining signals is then wrong too. The database is correct, so a reload fixes it.
- Location: components/admin/manual-signals-list.tsx:47-64 and 108
- Evidence: `const remaining = items.filter((s) => s.id !== id);` then `setItems(remaining);` uses the list captured at click time. The button lock is `disabled={pendingId === s.id}`.
- How checked: code trace only
- Proposed fix: Block every deactivate button while one is running, or build the new list from the current state with `setItems((prev) => ...)`.
- What the fix could break: Disabling a focused button can drop keyboard focus, so use aria-disabled with an early return.
- Needs database change: no
- Effort: small
- Confidence: high, it follows from the captured list

### Z01-2-BUG-09
- Category: General bugs
- Severity: Low
- Title: A newly created manual signal may not appear in the active list until a reload
- What is wrong: The list of active signals copies its data once, when the page first opens. The form to create a signal is on the same page, and saving refreshes the page data, but the list ignores the new data. The admin may think the save failed and create the signal twice, which would apply the change twice.
- Location: components/admin/manual-signals-list.tsx:25; used at app/admin/beacon/manual/page.tsx:86-95
- Evidence: `const [items, setItems] = useState(signals);` with no later update from `signals`, and the page renders `<ManualSignalsList signals={signals} />` with no key. createManualSignal calls revalidatePath("/admin/beacon"), not the /manual page path.
- How checked: code trace only
- Proposed fix: Show the list from the `signals` prop and keep only a set of removed ids in state. Also revalidate /admin/beacon/manual or call router.refresh after a create.
- What the fix could break: The focus move after a removal depends on `items` changing, so it needs to follow the new derived list.
- Needs database change: no
- Effort: small
- Confidence: medium, the copied state is certain but the behavior was not watched in a browser

### Z01-2-BUG-10
- Category: General bugs
- Severity: Low
- Title: Team values can differ between server and browser for visitors with non-US settings
- What is wrong: Values of 1,000 and up are written using the language settings of whichever machine formats them. The server writes "12,345", but a browser set to German writes "12.345". On the team card, which is drawn in both places, the two texts do not match, so React reports an error and redraws part of the page. That can also create entries in the new browser error reports.
- Location: lib/format-value.ts:16; used in components/team-card.tsx:570, 571 and 590
- Evidence: `return n >= 1000 ? Math.round(n).toLocaleString() : n.toFixed(0);` passes no language, and team-card.tsx starts with "use client".
- How checked: code trace only
- Proposed fix: Use `Math.round(n).toLocaleString("en-US")`, rounding before the 1000 comparison so 999.6 shows as "1,000".
- What the fix could break: Visitors with other language settings would see US separators, matching what the server already sends.
- Needs database change: no
- Effort: small
- Confidence: high on the mismatch, medium on the server language being US English

### Z01-2-BUG-11
- Category: General bugs
- Severity: Low
- Title: The refund form keeps the old amount after a partial refund is recorded
- What is wrong: After a partial refund is recorded, the form stays open with the same amount still filled in and the button ready. Pressing it again records a second refund of that amount whenever enough is left. The order would then show more refunded than was sent back. The tick box confirming a full refund also stays ticked.
- Location: components/admin/order-payment-panel.tsx:200 and 213; rendered at line 372
- Evidence: `useState((leftCents / 100).toFixed(2))` is set once, `run(() => recordRefundAction(...))` passes no onDone, and `<RefundForm` has no key. recordRefundAction in app/admin/orders/actions.ts:529-537 only checks the amount against what is left.
- How checked: code trace only
- Proposed fix: Pass an onDone that clears the amount, note and tick box. A key based on leftCents would also reset the form, but it would remove the success message and its focus.
- What the fix could break: The success message takes focus from inside this form, so keep the form mounted.
- Needs database change: no
- Effort: small
- Confidence: high on the kept amount; a repeat needs a second press by the admin

### Z01-2-BUG-12
- Category: General bugs
- Severity: Low
- Title: Job durations can read "1m 60s"
- What is wrong: The admin duration text rounds the seconds after splitting off the minutes, so it can show 60 seconds. A run of 119.6 seconds reads "1m 60s" where it should read "2m 0s". A run of 59.97 seconds reads "60.0s".
- Location: lib/datetime.ts:174-182
- Evidence: `const m = Math.floor(seconds / 60);` then `const s = Math.round(seconds % 60);` and 119.6 % 60 is 59.6, which rounds to 60.
- How checked: code trace only
- Proposed fix: From one minute up, round to whole seconds first, then split into minutes and seconds. Use the same rounded total to decide when to switch from the seconds form.
- What the fix could break: Nothing expected; only the text changes.
- Needs database change: no
- Effort: small
- Confidence: high, simple arithmetic

### Z01-2-BUG-13
- Category: General bugs
- Severity: Suggestion
- Title: If the daily error-limit email fails to send, it is not tried again for a day
- What is wrong: When the daily limit on error emails is reached, the owner gets one notice that errors are now being saved without an email. The once-a-day slot is used up before the notice is sent, and the send result is not checked. If that send fails, no notice goes out for 24 hours. The errors themselves are still saved.
- Location: lib/client-errors/alert.ts:72-84
- Evidence: claimRateLimitSlot runs with `windowSeconds: 86_400`, then `await sendClientErrorLimitEmail({` with its result unused.
- How checked: code trace only
- Proposed fix: Check the send result and log a clear warning on failure, or claim a shorter slot first and the daily one only after a successful send.
- What the fix could break: Retrying without a short slot could send several notices if many errors arrive together.
- Needs database change: no
- Effort: small
- Confidence: medium, the order is clear but a failed send is rare

Outside my piece
- app/actions/preferences.ts:13-52 and 54-95: both save functions return nothing when the lookup or the account write fails, so the source and format menus announce "Saved" when the account was not updated.
