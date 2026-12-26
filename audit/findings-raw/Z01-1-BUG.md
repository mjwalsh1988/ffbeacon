Reviewed: 77 files, 15513 lines. Skipped: nothing.

### Z01-1-BUG-01
- Category: General bugs
- Severity: Medium
- Title: "Try again" on the error page does not load the page's data again
- What is wrong: When a page fails because the database was slow or dropped, the reader sees an error page with a Try again button. The button only clears the error on screen. It does not ask the server for the page again, so the same failure is shown again and the button looks broken.
- Location: app/error.tsx:62, app/global-error.tsx:56; the comments that promise recovery are app/error.tsx:25-27 and app/global-error.tsx:19-21
- Evidence: Both buttons call only `reset`. In the installed Next 15.5.25, reset is just a state change to `error: null` (node_modules/next/dist/client/components/error-boundary.js:97-101), so a failed server render is shown again from the same payload. The global-error comment says a full reload is used, but the code does not do one.
- How checked: code trace only
- Proposed fix: In app/error.tsx call `startTransition(() => { router.refresh(); reset(); })`. In app/global-error.tsx call `window.location.reload()`.
- What the fix could break: Little. A full reload in global-error loses in-page state, but that page has already replaced everything.
- Needs database change: no
- Effort: small
- Confidence: high, the framework source was read; errors thrown purely in the browser do recover today

### Z01-1-BUG-02
- Category: General bugs
- Severity: Medium
- Title: Replacing an avatar deletes the old photo before the new one is saved
- What is wrong: Choosing a new profile photo removes the current one first and uploads second. If the upload fails, the member loses the old photo and gets no new one. The saved profile then still points at a file that no longer exists.
- Location: app/my-beacon/profile/avatar-uploader.tsx:93-98; unguarded calls at :81-85 and :131-135
- Evidence: `await removeExisting(supabase, user.id);` runs before `.upload(path, file, ...)`. The catch only shows a message and restores nothing. The import and getUser calls sit outside the try, so a network failure there goes to the error page.
- How checked: code trace only
- Proposed fix: Upload the new file, save its path, then remove every other file in the folder. Move the import and getUser calls inside the try.
- What the fix could break: If the last cleanup step fails, an old file is left in storage. It is harmless and the next upload would clear it.
- Needs database change: no
- Effort: small
- Confidence: high, the order is plain in the code; how often uploads fail is not known

### Z01-1-BUG-03
- Category: General bugs
- Severity: Medium
- Title: The sessions list may not recognize the device you are using
- What is wrong: The account page finds the current session by reading the login cookie. When that cookie is too large it is split into numbered parts, and the code skips those parts on purpose. Then no session is marked "This device", and the member's own session is counted as another one they are told to be wary of.
- Location: app/my-beacon/account/page.tsx:336-349, and the conflicting text at :209-212; app/my-beacon/account/sessions-list.tsx:32, 98-108
- Evidence: The match requires a name ending in "-auth-token" and `!c.name.includes(".")`. The Supabase library splits values over 3180 characters (node_modules/@supabase/ssr/dist/main/utils/chunker.js:8), and lib/supabase/auth-cookie.ts:59-67 already treats the parts as valid.
- How checked: code trace only
- Proposed fix: Read the `session_id` claim from `supabase.auth.getClaims()` in place of parsing the cookie by hand.
- What the fix could break: Little. If the claim is missing the result is the same null as today.
- Needs database change: no
- Effort: small
- Confidence: medium, the skipped case is certain but how many members have a split cookie was not measured

### Z01-1-BUG-04
- Category: General bugs
- Severity: Medium
- Title: A dropped connection while saving replaces the form with an error page
- What is wrong: Many forms send their save without handling a request that never gets an answer. When the connection drops, the whole form is swapped for the error page and anything typed is lost. This affects sign-in, the account and profile forms, and most admin editors, including ones that hold long text.
- Location: Member side: app/login/login-form.tsx:138-149, 176-206, 259-322; app/my-beacon/account/email-form.tsx:35-42; app/my-beacon/account/password-form.tsx:87-92; app/my-beacon/account/identity-manager.tsx:103-118, 122-146; app/my-beacon/account/sessions-list.tsx:36-47; app/my-beacon/profile/profile-form.tsx:50-64. Admin side (all under components/admin or its subfolders): articles-manager.tsx:71-81, 123-138; categories-manager.tsx:53-57; sources-manager.tsx:41-45; webhooks-manager.tsx:36-40; filtered-manager.tsx:73-81; moderation-manager.tsx:254-258, 549-557; ai-model-field.tsx:37-41; webhook-select-field.tsx:31-35; beam-aliases-manager.tsx:60-77; beam-requests-manager.tsx:56-77; edition-review.tsx:519-538; relays-manager.tsx:129-139, 226-244; commerce-settings-manager.tsx:35-39; format-names-editor.tsx:38-47; guide-entries-manager.tsx:97-140, 409-422, 537-545; guide-submission-accept-form.tsx:65-80; guide-submissions-manager.tsx:42-65; manual-composer.tsx:91-111; attachment-uploader.tsx:60-90
- Evidence: Each awaits a call inside `startTransition(async () => ...)` with no try/catch. In React 19 a rejection there goes to the nearest error boundary. The site already has the right pattern in components/admin/order-action.tsx, which catches it and says the answer did not arrive, and in app/reset-password/reset-password-form.tsx:92-101.
- How checked: code trace only
- Proposed fix: Wrap each awaited action in try/catch, pass the error to `unstable_rethrow`, and set the form's own error status. A small shared helper would cover most of them.
- What the fix could break: A catch without `unstable_rethrow` would swallow redirects from the server, so that call must be kept.
- Needs database change: no
- Effort: medium
- Confidence: high, on the mechanism; it was not reproduced in a browser

### Z01-1-BUG-05
- Category: General bugs
- Severity: Medium
- Title: Opening another section throws away unsaved writing without a warning
- What is wrong: In the order deliverable editor, opening a second section closes the first one and drops what was typed in it. Nothing asks first. The article editor does the same. Publish also stays available while a section has unsaved changes, so the customer can receive the older text.
- Location: components/admin/deliverable-editor.tsx:225, 255, and :162-163, 338-350 for publish; components/admin/beacon-brief/articles-manager.tsx:567
- Evidence: One `editing` value decides which form is mounted, so changing it unmounts the open form, whose text lives only in its own state. A section body can be up to 20,000 characters.
- How checked: code trace only
- Proposed fix: Track whether the open form has changes. Ask before switching, and disable Publish with a stated reason while there are unsaved edits.
- What the fix could break: An extra prompt in normal use if the check for changes is too eager.
- Needs database change: no
- Effort: medium
- Confidence: high, on the lost text; medium on how often it happens

### Z01-1-BUG-06
- Category: General bugs
- Severity: Low
- Title: Keyboard focus is lost after saving, adding or deleting a guide entry
- What is wrong: After these actions the page tries to move focus to the Add button. At that moment the button is disabled or not on the page, so the move does nothing. A screen reader user is likely dropped back at the top of the page.
- Location: components/admin/guide-entries-manager.tsx:136, 154, 167 (the calls); :344-348 (the button)
- Evidence: `addButtonRef.current?.focus()` runs while the transition is still pending. The button is disabled while pending and is not rendered while an entry form is open.
- How checked: code trace only
- Proposed fix: Set a "return focus" flag and focus the button in an effect once the form has closed and the pending state has cleared.
- What the fix could break: Little. The effect must run only when the flag is set or it would take focus at other times.
- Needs database change: no
- Effort: small
- Confidence: medium, traced in code and not tried in a browser

### Z01-1-BUG-07
- Category: General bugs
- Severity: Low
- Title: Missing space in the sign-in confirmation message
- What is wrong: After asking for a sign-in link, the message runs two words together, as in "Checkyou@example.com for a sign-in link." It appears on a main sign-in path and is read that way by a screen reader.
- Location: app/login/login-form.tsx:548
- Evidence: The word "Check" is followed directly by a span holding the address, with no space between them.
- How checked: code trace only
- Proposed fix: Put `{" "}` after "Check".
- What the fix could break: Nothing.
- Needs database change: no
- Effort: small
- Confidence: high, visible in the markup

### Z01-1-BUG-08
- Category: General bugs
- Severity: Low
- Title: iPhones and iPads are listed as Macs in the sessions list
- What is wrong: The sessions list names each device so a member can spot one they do not know. An iPhone is labeled macOS, and Opera is labeled Chrome. A wrong label can make a member's own phone look unfamiliar.
- Location: app/my-beacon/account/sessions-list.tsx:166-168 (system), :173-176 (browser)
- Evidence: The test for `/Mac OS X/` comes before the iPhone test, and iPhone browsers identify themselves with "like Mac OS X". The Chrome test comes before the Opera test, and Opera's text also contains Chrome.
- How checked: code trace only
- Proposed fix: Test iPhone and iPad before Mac, and Opera before Chrome.
- What the fix could break: Nothing. These are display labels only.
- Needs database change: no
- Effort: small
- Confidence: high, based on standard browser identification strings

### Z01-1-BUG-09
- Category: General bugs
- Severity: Low
- Title: Cancelling an account link sends a signed-in member to the sign-in page
- What is wrong: If a signed-in member starts linking Google or another account and cancels, they land on the sign-in page with "That sign-in link was incomplete." They are still signed in and did not use a link. A leftover marker cookie also means a sign-in during the next 10 minutes is not recorded.
- Location: app/auth/callback/route.ts:47-49, 95, 128; app/my-beacon/account/identity-manager.tsx:102
- Evidence: The route handles any request with no code the same way. It does not look at the provider's error parameters or at the return cookie, and it does not clear that cookie.
- How checked: code trace only
- Proposed fix: When there is no code and the return cookie is set, clear the cookie and send the member back to the account page with a message that linking was cancelled.
- What the fix could break: Little. The return target must stay limited to the known account path.
- Needs database change: no
- Effort: small
- Confidence: medium, returning an error with no code is standard provider behavior but was not tested here

### Z01-1-BUG-10
- Category: General bugs
- Severity: Low
- Title: A busy sign-in service is reported as an expired password reset link
- What is wrong: If the sign-in service says "too many requests" while a reset is being submitted, the site tells the member the link has expired and throws the link away. The link was still good. The member has to ask for another email.
- Location: app/reset-password/actions.ts:163-166 and :105-107
- Evidence: `isRefusal` counts every status from 400 to 499 as a refusal, which includes 429. The caller then clears the token cookie.
- How checked: code trace only
- Proposed fix: Leave 429 and 408 out of `isRefusal`, so the existing "try again" path handles them and keeps the token.
- What the fix could break: Nothing likely. The token is still single use on the service side.
- Needs database change: no
- Effort: small
- Confidence: high, on the code path; it needs a rate limit to occur

### Z01-1-BUG-11
- Category: General bugs
- Severity: Low
- Title: Any failure while checking a password says the password is wrong
- What is wrong: When a member changes their password, the site first checks the current one. Any problem with that check, including a rate limit or network trouble, is reported as "Current password is incorrect." The member may think they have forgotten it.
- Location: app/my-beacon/account/actions.ts:126-132
- Evidence: The code returns that message for any error from the check and does not look at the error's code or status.
- How checked: code trace only
- Proposed fix: Show that message only for the invalid credentials error. For anything else, say the check could not be completed and to try again.
- What the fix could break: Nothing likely.
- Needs database change: no
- Effort: small
- Confidence: high, the branch does not inspect the error

### Z01-1-BUG-12
- Category: General bugs
- Severity: Low
- Title: A failed save of the value source or scoring format is reported as saved
- What is wrong: When a signed-in member picks a value source or format, a database failure is ignored. The toggle can say the choice was saved. On a later page the old choice comes back, because the database copy is read before the cookie.
- Location: app/actions/preferences.ts:42-51, 85-94 (and :40, :83 for suspended members); read order at lib/preferences.ts:77-83, 118-127
- Evidence: The result of the database write is not checked. components/source-toggle.tsx:139-145 and components/format-toggle.tsx:126-131 already show "That choice could not be saved" when the action throws, but it never throws for this.
- How checked: code trace only
- Proposed fix: Check the write's error and throw, so the existing message in the toggles is used.
- What the fix could break: Where the toggles load a new page they ignore a failure, so that path would still be silent. Suspended members need a deliberate choice about what they are told.
- Needs database change: no
- Effort: small
- Confidence: high, on the ignored error

### Z01-1-BUG-13
- Category: General bugs
- Severity: Low
- Title: The admin home page's data freshness sentence is not accurate
- What is wrong: The page says every watched table was written in the last 48 hours. The limits differ by table, and one source is allowed 9 days. The sentence can therefore be false while everything is healthy. Tables that could not be read are also left out of the warning.
- Location: app/admin/page.tsx:447-453; limits at lib/data-freshness.ts:129-136
- Evidence: The text always names 48 hours, while the DynastyProcess check has a 216 hour limit and a comment that it is routinely several days old.
- How checked: code trace only
- Proposed fix: Say "Every watched table is within its own limit" and give a separate count of tables that could not be checked.
- What the fix could break: Nothing.
- Needs database change: no
- Effort: small
- Confidence: high, both files were read

### Z01-1-BUG-14
- Category: General bugs
- Severity: Low
- Title: Admin pages show "nothing recorded" when a read failed
- What is wrong: On the cron panel and the admin home page, a failed database read looks the same as an empty table. The owner would read "No runs yet" during a database problem, which is the wrong conclusion at the worst time.
- Location: app/admin/crons/page.tsx:49, 70-75; app/admin/page.tsx:114-117, 225
- Evidence: Only the data is taken from each query and the error is dropped, so a failure becomes an empty list.
- How checked: code trace only
- Proposed fix: Keep the error and show "Could not load the run history" when it is set.
- What the fix could break: Nothing.
- Needs database change: no
- Effort: small
- Confidence: high, the error is never read

### Z01-1-BUG-15
- Category: General bugs
- Severity: Low
- Title: The Accounts page understates what suspending someone does
- What is wrong: The page says suspension closes league pages "and nothing else". The suspension code also blocks My Beacon and the account tools. The owner could suspend someone expecting a smaller effect.
- Location: app/admin/system/accounts/page.tsx:105-106; compare app/admin/system/accounts/actions.ts:24-28 and the suspension form at app/admin/system/accounts/suspension-form.tsx:60
- Evidence: lib/account-tracking/reader-access.ts says a suspended account is blocked from anything that saves, posts, orders, syncs or uses the account.
- How checked: code trace only
- Proposed fix: Replace the sentence with the wording the suspension form already uses.
- What the fix could break: Nothing.
- Needs database change: no
- Effort: small
- Confidence: high, the two texts contradict each other

### Z01-1-BUG-16
- Category: General bugs
- Severity: Low
- Title: The article editor can stay on "Loading..." forever
- What is wrong: Opening an article loads its players and teams. If that request fails, nothing handles it. The editor keeps saying it is loading and the Save assignments button stays disabled until the page is reloaded.
- Location: components/admin/beacon-brief/articles-manager.tsx:105-117, 365
- Evidence: The load has no catch, and the button is disabled until details arrive.
- How checked: code trace only
- Proposed fix: Catch the failure, show an error with a Try again button, and keep saving disabled until a load succeeds.
- What the fix could break: Nothing, as long as saving stays disabled after a failed load.
- Needs database change: no
- Effort: small
- Confidence: high, on the missing catch

### Z01-1-BUG-17
- Category: General bugs
- Severity: Low
- Title: The profile page can crash when the session has ended
- What is wrong: The profile page assumes someone is signed in. If the session ends while a member is moving around My Beacon, opening Profile can show the error page where a sign-in prompt belongs. The account page shows a blank area in the same case.
- Location: app/my-beacon/profile/page.tsx:31, 38, 41, 42; app/my-beacon/account/page.tsx:28
- Evidence: The page uses `user!` with no check. The redirect for signed-out readers is in app/my-beacon/layout.tsx, which is not run again when moving between pages under it. suspendedPage() returns null for a guest, so it does not stop the page.
- How checked: code trace only
- Proposed fix: In both pages, redirect to sign-in with a return path when there is no user.
- What the fix could break: Nothing.
- Needs database change: no
- Effort: small
- Confidence: medium, the missing check is certain but the in-app navigation case was not reproduced

### Z01-1-BUG-18
- Category: General bugs
- Severity: Low
- Title: The held posts page contradicts itself about Discord
- What is wrong: For a post held by the volume limit, one part of the page says its card was posted and another says the post was held back from Discord. The owner cannot tell which is true before deciding to push it.
- Location: components/admin/beacon-brief/filtered-manager.tsx:134-145 and :183-187
- Evidence: The second text is printed for every reason, while the first is specific to the volume_cap reason.
- How checked: code trace only
- Proposed fix: Choose the second text by reason, as the first already does.
- What the fix could break: Nothing.
- Needs database change: no
- Effort: small
- Confidence: medium, the texts conflict; which one matches the pipeline was not traced

### Z01-1-BUG-19
- Category: General bugs
- Severity: Low
- Title: A cancelled upload retry sends the next file into the old slot
- What is wrong: On an order, pressing Retry for a failed upload and then closing the file picker leaves the retry switched on. The next file chosen, even a different one, goes into the old slot. The customer would see the new file under the old file's name.
- Location: components/admin/attachment-uploader.tsx:124-127, and :54-58 for an oversize file that is not cleared
- Evidence: Pressing Retry sets `retryFor` and nothing clears it on cancel. On the server, a retry signs an upload to the existing row's path (lib/commerce/deliverables.ts:138-146), and finishing updates only the size and state (:183-186), so the stored name and type stay the old ones.
- How checked: code trace only
- Proposed fix: Clear `retryFor` when the picker is cancelled and when the normal Add button is used. Also reset the input after an oversize file.
- What the fix could break: Little. The cancel event is missing in older browsers, so clearing it on the Add button is the part that matters.
- Needs database change: no
- Effort: small
- Confidence: medium, both sides were read but it was not tried in a browser

### Z01-1-BUG-20
- Category: General bugs
- Severity: Low
- Title: The "done" message disappears when the last item is cleared
- What is wrong: On three admin queues, dealing with the last item swaps the whole list for an empty message. The status area goes with it, so the result of the action is not shown and may not be read out.
- Location: components/admin/beacon-brief/moderation-manager.tsx:559-565, components/admin/beacon-brief/filtered-manager.tsx:83-91, components/admin/beam-requests-manager.tsx:46-52
- Evidence: Each returns early when the list is empty, before the status element is rendered. components/admin/brief-desk/relays-manager.tsx:585-589 keeps its status element in the empty state.
- How checked: code trace only
- Proposed fix: Render the status element in the empty state too, as relays-manager does.
- What the fix could break: Nothing.
- Needs database change: no
- Effort: small
- Confidence: high, on the missing element

### Z01-1-BUG-21
- Category: General bugs
- Severity: Low
- Title: A blank magnitude on a manual value signal is saved as zero
- What is wrong: On the manual signals page, clearing the magnitude box and saving is accepted as 0. For a multiplier or a set value, 0 takes the player or pick's FF Beacon value to zero at the next recompute. The form also keeps its contents after saving, so a second press adds the same signal again.
- Location: components/admin/manual-composer.tsx:101, 209
- Evidence: `magnitude: Number(magnitude)` turns an empty box into 0, and the input is not required. The server allows it: app/admin/beacon/actions.ts:256-260 rejects only non-numbers and negatives. The engine multiplies by the magnitude (lib/beacon/engine.ts:197).
- How checked: code trace only
- Proposed fix: Refuse a blank magnitude in the form, and reset the player and magnitude after a successful save.
- What the fix could break: Resetting the form is less handy if the owner adds several similar signals in a row. A deliberate 0 would still be allowed.
- Needs database change: no
- Effort: small
- Confidence: high, on the blank becoming 0; any later clamp on the value was not traced

### Z01-1-BUG-22
- Category: General bugs
- Severity: Low
- Title: The job health check records an alert email as sent even when it was not
- What is wrong: The daily health check notes that it emailed the owner whenever it found a problem. It does not know whether the email went out. If the mail service is down or not set up, the run history still says the alert was sent.
- Location: app/api/cron/cron-health/route.ts:126-131, 160
- Evidence: The result has `emailed: anything`. sendEmail returns a failure and does not throw (lib/email/send.ts:79, 111, 118), and sendCronHealthEmail in lib/email/cron-health-emails.ts discards that result.
- How checked: code trace only
- Proposed fix: Have sendCronHealthEmail return the send result, and record `emailed` from it along with any error.
- What the fix could break: Nothing. Anything that reads `emailed` would now get the true value.
- Needs database change: no
- Effort: small
- Confidence: high, the whole path was read

## Outside my piece
- app/admin/beacon-brief/actions.ts:390-426: getArticleDetail ignores read errors and returns empty lists, so saving assignments afterward would wipe an article's players and teams.
- app/admin/beacon-brief/actions.ts:234-248: the old links are deleted before the new ones are inserted and delete errors are ignored, so a failed insert loses them.
