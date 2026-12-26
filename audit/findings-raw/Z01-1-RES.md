Reviewed: 77 files, 15513 lines. Skipped: nothing.

### Z01-1-RES-01
- Category: States and resilience
- Severity: Medium
- Title: A value source or format choice that fails to save is announced as saved
- What is wrong: When a signed-in member picks a value source or scoring format and the database refuses or misses the write, the site ignores the failure. The menu can then say "Saved ... as your format" although the account still holds the old choice. The account choice is used ahead of the browser cookie, so the next page without the choice in its address goes back to the old values with no explanation.
- Location: app/actions/preferences.ts:42-51 and app/actions/preferences.ts:85-94 (result dropped); app/actions/preferences.ts:19-25 and 61-67 (failed lookup treated as "not a real source or format"); shown at components/format-toggle.tsx:126-140 and components/source-toggle.tsx:139-145
- Evidence: The upsert result is awaited but its `error` is never read, and both actions return void. The menus only say "That choice could not be saved. Try again." inside a `catch`, and a database error is returned, not thrown, so that message cannot appear for one. lib/preferences.ts:77-83 reads the account value before the cookie.
- How checked: code trace only
- Proposed fix: Read `error` on the lookup and on the upsert and throw (or return a failed result) when either is set. The menus already handle a thrown error.
- What the fix could break: Little. On the path that loads a new page the menus swallow a thrown error and still load the chosen view. Any test that expects a silent return on a database error would need updating.
- Needs database change: no
- Effort: small
- Confidence: high, the dropped result and the catch that depends on it are both visible in the code

### Z01-1-RES-02
- Category: States and resilience
- Severity: Medium
- Title: A failed photo upload deletes the member's existing photo
- What is wrong: Replacing a profile photo deletes the old photo first and uploads the new one second. If the upload fails (weak signal, storage trouble), the old photo is already gone, and the account still points at the deleted file. The member sees an error about the upload but is not told that the previous photo was lost.
- Location: app/my-beacon/profile/avatar-uploader.tsx:91-110; also app/my-beacon/profile/avatar-uploader.tsx:140-152 (removal deletes the file before clearing the saved path)
- Evidence: `await removeExisting(supabase, user.id);` runs before `.upload(path, file, ...)` and before the `avatar_path` upsert. The catch at lines 118-124 only sets an error message; nothing restores the file or clears the saved path.
- How checked: code trace only
- Proposed fix: Upload the new file under its new time-stamped name, save the new path, and only then delete the other files in the member's folder. If the final cleanup fails, still report success.
- What the fix could break: For a moment, or after a failed cleanup, a member could have two files in the folder. The next successful upload clears them. Storage rules that limit a folder to one file, if any exist, would block this order; none were checked.
- Needs database change: no
- Effort: small
- Confidence: high, the order of the steps is explicit

### Z01-1-RES-03
- Category: States and resilience
- Severity: Medium
- Title: Password change says "Current password is incorrect" when the sign-in service is down or busy
- What is wrong: To change a password, the site first checks the current one. Any problem during that check, including an outage, a timeout or a "too many tries" answer, is reported as a wrong password. A member who typed the right password is told it is wrong and may start a needless password reset.
- Location: app/my-beacon/account/actions.ts:126-132
- Evidence: `if (verifyError) { return { ok: false, error: "Current password is incorrect." }; }` with no look at the error's code or status. The reset flow separates a refusal from an outage (app/reset-password/actions.ts:105-117), so the distinction is already known in this codebase.
- How checked: code trace only
- Proposed fix: Return the wrong-password message only for the invalid credentials error code. For anything else return "We could not check your current password just now. Please try again in a moment.", with separate wording for a rate limit.
- What the fix could break: If the error code is read wrongly, a truly wrong password could show the outage message. The password still would not change.
- Needs database change: no
- Effort: small
- Confidence: high, every error takes the same branch

### Z01-1-RES-04
- Category: States and resilience
- Severity: Medium
- Title: Sign-in form crashes or shows raw technical text when the connection or sign-in service fails
- What is wrong: The Google, Discord, email link and password buttons load extra code at the moment of the click. If that load fails (offline, or an old tab after a new release), nothing catches it and the whole page is replaced by "Something went wrong". If the sign-in service itself answers with an outage, the form prints the library's own text, which for a gateway error is just "{}".
- Location: app/login/login-form.tsx:138-149 (Google and Discord), app/login/login-form.tsx:176-206 (email link), app/login/login-form.tsx:259-322 (password sign-in and sign-up)
- Evidence: Each `startTransition(async () => { const { createClient } = await import(...)` has no try/catch, unlike the password reset request at lines 230-244. React 19 (19.2.6 is installed) sends an error from an async transition to the nearest error page, here app/error.tsx. Lines 148, 199, 268 and 308 print `error.message`; node_modules/@supabase/auth-js/dist/main/lib/fetch.js:15-41 builds that message with `JSON.stringify` of the response for 502, 503, 504 and 52x answers.
- How checked: code trace only
- Proposed fix: Wrap each of the three handlers in try/catch with a plain "We could not reach the sign-in service. Check your connection and try again." Map network and 5xx errors to the same sentence and keep the service's wording only for known refusals.
- What the fix could break: Too broad a mapping could hide useful messages such as "Email not confirmed" or "Invalid login credentials". Those need to stay.
- Needs database change: no
- Effort: small
- Confidence: high, the missing catch is visible and the raw text was traced through the installed library

### Z01-1-RES-05
- Category: States and resilience
- Severity: Medium
- Title: A dropped connection while saving account or profile details replaces the page and loses what was typed
- What is wrong: The email, password, connected accounts, sessions and profile forms do not handle a save request that never gets an answer. In that case the whole page is replaced by the general "Something went wrong" screen. A member who had written a bio loses it and is not told whether the save happened.
- Location: app/my-beacon/profile/profile-form.tsx:50-64, app/my-beacon/account/email-form.tsx:35-42, app/my-beacon/account/password-form.tsx:87-111, app/my-beacon/account/identity-manager.tsx:103-117 and 122-146, app/my-beacon/account/sessions-list.tsx:36-47, app/my-beacon/profile/avatar-uploader.tsx:79-89 and 129-139 (the load and account check sit outside the try)
- Evidence: Each awaits a server action (or a code load) inside `startTransition` with no try/catch. There is no error page under app/my-beacon, so app/error.tsx takes over and its "Try again" builds the form afresh. app/reset-password/reset-password-form.tsx:92-101 already handles the same case correctly.
- How checked: code trace only
- Proposed fix: Add a try/catch in each handler that shows a plain message in the form's existing status area. Say the change may or may not have been made, as components/admin/order-action.tsx:45-46 does, and rethrow Next's own redirects with `unstable_rethrow`.
- What the fix could break: A catch that also swallows Next's redirect signal could stop a signed-out member from being sent to sign in, hence the rethrow.
- Needs database change: no
- Effort: small
- Confidence: high, the pattern is the same in every listed handler

### Z01-1-RES-06
- Category: States and resilience
- Severity: Medium
- Title: Admin editors lose unsaved writing when a save gets no answer
- What is wrong: Many admin screens do not catch a save that fails to come back. The page is replaced by the general error screen, so an edited Brief section, article body or guide answer that was not yet saved is gone. The orders area already solved this and says so in its own notes, but these screens do not use that solution.
- Location: components/admin/brief-desk/edition-review.tsx:518-525 and 532-538, components/admin/beacon-brief/articles-manager.tsx:71-81, 123-131 and 134-138, components/admin/guide-entries-manager.tsx:409-422 and 537-545, components/admin/guide-submission-accept-form.tsx:65-80, components/admin/brief-desk/relays-manager.tsx:129-139, 226-244, 460-463 and 480-483, components/admin/commerce-settings-manager.tsx:35-39, components/admin/attachment-uploader.tsx:60-78 and 84-89, components/admin/manual-composer.tsx:91-111. The same shape is in components/admin/ai-model-field.tsx:37-41, components/admin/format-names-editor.tsx:38-47, components/admin/beam-aliases-manager.tsx:60-108, components/admin/beam-requests-manager.tsx:56-77, components/admin/guide-submissions-manager.tsx:42-65, and in categories-manager.tsx:53-57, filtered-manager.tsx:73-81, moderation-manager.tsx:254-258 and 549-557, sources-manager.tsx:41-45, webhook-select-field.tsx:31-35 and webhooks-manager.tsx:36-40 under components/admin/beacon-brief/
- Evidence: `const res = await fn();` runs inside `startTransition` with no try/catch, and there is no error page under app/admin. components/admin/order-action.tsx:18-20 states the intended behavior: "the page and what was typed stay as they are", and lines 60-66 implement it.
- How checked: code trace only
- Proposed fix: Move the catch from `useOrderAction` into a small shared helper that returns a failed result with the "may or may not have been made" message, and call it in these handlers. Start with the screens that hold long text: edition review, articles and guide entries.
- What the fix could break: The optimistic lists (guide entries, guide submissions) must roll back in the caught case too, or they would show a change that did not happen. Next's redirects need `unstable_rethrow`.
- Needs database change: no
- Effort: medium
- Confidence: high, every listed handler was read

### Z01-1-RES-07
- Category: States and resilience
- Severity: Medium
- Title: The admin overview reports good health when it could not read the data
- What is wrong: The overview page treats "could not check" as "nothing wrong". If the freshness checks fail, the page still says every watched table was written in the last 48 hours, and labels the unread table "No rows". Failed reads of the job log and league list appear as "No runs yet" and "No leagues have been pulsed yet". This misleads the owner at the very moment the page is needed.
- Location: app/admin/page.tsx:424 and 447-453 (freshness sentence), app/admin/page.tsx:393-395 ("No rows"), app/admin/page.tsx:113-117 and 577-584 (job log), app/admin/page.tsx:225 and 628-631 (leagues); the same on app/admin/crons/page.tsx:49 and 70-75
- Evidence: A failed read is graded "unknown" (lib/data-freshness.ts:348-354), and `staleOnly` keeps only "stale" rows, so `stale.length` is 0 and the all-clear sentence prints. `for (const { data: run } of latestRuns)`, `recentLeagues.data ?? []` and `const { data: runs } = await query;` all drop the error. The sentence is also not exact for DynastyProcess, whose limit is 216 hours (lib/data-freshness.ts:136).
- How checked: code trace only
- Proposed fix: Count the "unknown" results and say "N tables could not be checked" in place of the all-clear. Check `error` on the job log and league reads and show "Could not be read". Word the all-clear as "within its limit".
- What the fix could break: A table that is truly empty is also graded "unknown", so the message must cover both cases or the grade must carry a reason.
- Needs database change: no
- Effort: small
- Confidence: high, the path from a failed read to the all-clear sentence is direct

### Z01-1-RES-08
- Category: States and resilience
- Severity: Medium
- Title: The daily health check can fail without anyone being told
- What is wrong: The daily check is what emails the owner about missed or stuck jobs. If its own first read of the job log fails, it stops before sending anything, and it is on the list of jobs that never send a failure email. If the email service refuses the message, the run is still recorded as having emailed the owner. Either way a day of alerts can vanish while the record looks normal or goes unread.
- Location: app/api/cron/cron-health/route.ts:90 (no fallback around the ledger read), app/api/cron/cron-health/route.ts:126-132 and 160 (`emailed: anything`), app/api/cron/cron-health/route.ts:95-106 (a failed freshness check is not in the saved result)
- Evidence: `loadCronLedgerState` throws on any read error (lib/cron-health.ts:562), and lib/cron-alerts.ts:39-43 excludes "cron-health" from immediate alerts. `sendCronHealthEmail` returns nothing and drops the result of `sendEmail` (lib/email/cron-health-emails.ts:165), and `sendEmail` returns `{ ok: false }` on failure without throwing (lib/email/send.ts:104-119).
- How checked: code trace only
- Proposed fix: In the route's outer catch, send one plain "the health check itself failed" email. Have `sendCronHealthEmail` return the send result, record that in `emailed`, and retry once on failure. Add a `freshnessError` field beside `abandonError`.
- What the fix could break: A database outage at that hour would now send an extra email. If both the immediate alert and this one were turned on, the owner would get two.
- Needs database change: no
- Effort: small
- Confidence: high for the code path; I did not look for monitoring set up outside this repository

### Z01-1-RES-09
- Category: States and resilience
- Severity: Low
- Title: Canceling or failing to connect Google or Discord sends a signed-in member to the sign-in page with the wrong message
- What is wrong: If a member starts connecting Google or Discord and backs out, or the provider refuses, they land on the sign-in page and read "That sign-in link was incomplete." They are still signed in and never clicked a link. People who cancel while signing in with Google or Discord see the same sentence.
- Location: app/auth/callback/route.ts:47-49 and 54-58; the return cookie is set at app/my-beacon/account/identity-manager.tsx:102
- Evidence: The callback only looks for `code`. It never reads the provider's `error` or `error_code`, and it redirects to `/login?error=missing_code` even when the account-linking cookie is present. That cookie is cleared only on the success path (lines 67-69), so for up to 10 minutes a real sign-in is treated as account linking and is not recorded (line 95).
- How checked: code trace only
- Proposed fix: Read the `error` parameter. When the linking cookie is present, clear it and return to /my-beacon/account with a fixed code that page turns into a plain sentence. For a canceled sign-in add a "Sign-in was canceled" code to the fixed set in lib/auth/login-errors.ts.
- What the fix could break: The account page would need to accept an error code, and it must be from a fixed list so no text from the address is ever shown.
- Needs database change: no
- Effort: small
- Confidence: medium, the code path is clear but the exact parameters the provider sends back were not tested

### Z01-1-RES-10
- Category: States and resilience
- Severity: Low
- Title: The account page says there are no active sessions when the session list could not be read
- What is wrong: If the read of a member's sessions fails, the page says "No active sessions visible. (You may need to sign in again on this device.)" and "Across 0 browsers / devices." The member is in fact signed in, and the button to sign out other devices disappears. For somebody checking for a stranger on their account this is a false all-clear.
- Location: app/my-beacon/account/page.tsx:51-54, 62, 155-162 and 207-212
- Evidence: `const [{ data: rawSessions }, { data: hasPasswordRpc }] = await Promise.all([` reads no error, and `(rawSessions ?? [])` turns a failure into an empty list.
- How checked: code trace only
- Proposed fix: Read the error on the sessions call. When set, show "We could not load your sessions right now. Reload the page." in the section and "Not available" on the overview tile, and keep the sign out other sessions button on the page.
- What the fix could break: Very little. The button lives inside the list component, so it would need to be shown without a list.
- Needs database change: no
- Effort: small
- Confidence: high, the error is not read

### Z01-1-RES-11
- Category: States and resilience
- Severity: Low
- Title: One failed user list read takes down the whole admin overview
- What is wrong: The overview page loads every user from the sign-in service before it shows anything. If that one service has a problem, the page errors and the job health and data freshness panels are lost with it, although they do not depend on the user list.
- Location: app/admin/page.tsx:125-136
- Evidence: `throw new Error(...)` on `authUsersError` runs in the page body, after the health data at lines 63-111 has already loaded, and there is no error page or separate loading boundary under app/admin for this section.
- How checked: code trace only
- Proposed fix: Catch the failure, render the other sections, and show "The user list could not be read. Reload the page to try again." in the Users section.
- What the fix could break: The total count and the pager in that section must be hidden in the failed state, or they would show zero users.
- Needs database change: no
- Effort: small
- Confidence: high, the throw is explicit

### Z01-1-RES-12
- Category: States and resilience
- Severity: Low
- Title: A brief hiccup on the second try of a password reset is reported as a used-up link
- What is wrong: A reset link works once. If the new password is turned down after the link was accepted, the person can try again without a new link. If the site cannot confirm their session on that second try, it says the link has expired and throws away the marker that allowed the retry, so they must request a new email.
- Location: app/reset-password/actions.ts:122-129 and 178-201
- Evidence: `if (error || !claims || claims.sub !== verifiedFor) return null;` and `catch { return null; }` treat a failed check the same as a wrong account. The caller then runs `clear(RESET_VERIFIED_COOKIE)` and returns the expired message. The first try separates the two cases (lines 105-117).
- How checked: code trace only
- Proposed fix: Return a separate "could not check" result for errors that are not refusals, keep the cookie, and show the "try again in a moment" message already used on the first try.
- What the fix could break: A session that is really gone must still end in the expired message, or the person would retry forever. Only network and 5xx errors should take the new path.
- Needs database change: no
- Effort: small
- Confidence: medium, the logic is clear but how often this check needs the network depends on the project's signing keys

### Z01-1-RES-13
- Category: States and resilience
- Severity: Low
- Title: The article editor can stay on "Loading..." for good, with the save button off and no reason given
- What is wrong: Opening an article in the admin editor fetches its linked players and teams. If that request fails, the Players part says "Loading..." until the editor is closed, and "Save assignments" stays disabled with no message. The revision history also says "No revisions recorded" both while loading and after a failure.
- Location: components/admin/beacon-brief/articles-manager.tsx:105-117, 291-292, 365 and 390-391
- Evidence: `getArticleDetail(article.id).then((d) => {` has no `.catch`, and `detailLoaded` is set only inside that `then`. The revision list tests only `revisions.length === 0`.
- How checked: code trace only
- Proposed fix: Add a failed state that shows "The linked players and teams could not be loaded." with a Try again button, keep the save button disabled in that state, and hold back the revision sentence until loading is done.
- What the fix could break: Nothing likely. The save button must stay disabled after a failure, because saving with empty lists would remove the real links.
- Needs database change: no
- Effort: small
- Confidence: high, there is no failure branch

Outside my piece
- app/admin/beacon-brief/actions.ts:395-425: `getArticleDetail` drops read errors and returns empty lists, so after a failed read the editor enables "Save assignments", and saving then deletes the article's real player and team links (lines 235-248 delete first and insert second, and do not check the delete).
- app/admin/beacon-brief/actions.ts:365-376: `searchPlayers` drops a read error, so the editor and the moderation page say "No players found."
- app/admin/beacon-brief/actions.ts:444-458: `getBeaconBriefLogPayload` drops a read error, so the retry message in log-payloads.tsx cannot appear for one and the payload shows as blank.
