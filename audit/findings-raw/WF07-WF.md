Reviewed: 67 files read whole, 9,448 lines, plus parts of lib/account-tracking/store.ts, lib/sleeper-handle/resolve.ts, lib/user-identity.ts, lib/account-tracking/league-activity.ts, app/admin/page.tsx, app/privacy, app/terms, app/contact, migration 0402 and the installed Supabase auth and ssr packages. Skipped: lib/account-tracking/suspicion.ts, disposable-email-domains.ts, the admin accounts page and its tables, the Sleeper change dialog and copy files, lib/sleeper-handle/admin-accounts.ts, and most test files. The Supabase dashboard settings and the live database were not checked; migrations were read as files. Statements about how the Supabase auth server behaves internally come from general knowledge of that product and are marked where they matter.

## Flow map

1. A visitor opens the sign-in page. One form handles sign in and sign up: app/login/page.tsx:20, app/login/login-form.tsx:38.
2. Google or Discord: the browser asks Supabase for the provider page and leaves the site: app/login/login-form.tsx:133-150.
3. Email link: the browser asks Supabase to email a link. A new address becomes a new account: app/login/login-form.tsx:172-207.
4. Password sign up: password rules, then Supabase creates the account and emails a confirmation link: app/login/login-form.tsx:247-256 and 283-320. Two quiet signals go to the server and into a cookie: app/login/actions.ts:105, app/login/signup-signals.ts:93.
5. Password sign in: the browser signs in with Supabase, asks the server to record it, then loads the next page: app/login/login-form.tsx:262-280, app/login/actions.ts:74.
6. Google, Discord, email links and confirmations return to the callback, which trades a one-time code for a session, checks the return path, records the sign-in after the response and copies saved preferences into cookies: app/auth/callback/route.ts:30-188. A stray code on any other page is forwarded there: middleware.ts:12-20.
7. Sign-in records are written by service-role-only database functions: lib/account-tracking/record.ts:96-151, supabase/migrations/0383_account_tracking.sql:81, supabase/migrations/0384_signup_signals_first_confirmation.sql.
8. Forgot password: the form calls a server action (3 per 15 minutes) that always gives the same answer and sends the email afterwards: app/login/password-reset-actions.ts:31-91.
9. The reset link moves its token into a private cookie without spending it: app/auth/reset/route.ts:26-60. The form then checks the password, claims a slot, spends the token, saves the password and signs out other sessions: app/reset-password/actions.ts:60-160.
10. Account page: email change (app/my-beacon/account/actions.ts:37), password change with the current password checked (line 74), connect a provider in the browser (app/my-beacon/account/identity-manager.tsx:94-117), disconnect a provider (actions.ts:159), sign out other sessions (actions.ts:16).
11. Profile: name and bio through a server action (app/my-beacon/profile/actions.ts:23), photo straight from the browser to private storage (app/my-beacon/profile/avatar-uploader.tsx:56-125). Row and folder ownership rules: migrations 0008, 0057, 0133, 0138.
12. Sleeper username: validate, session, suspension check, rate limit, ask Sleeper, then one locked database function applies one account per Sleeper account and one change every 30 days: app/actions/sleeper-handle.ts:144-271, supabase/migrations/0404_sleeper_account_limits.sql.
13. Sign out: same-site check, end the session, return to a public page: app/auth/signout/route.ts:19-40.
14. Suspension: an admin sets it (app/admin/system/accounts/actions.ts:31), each server copies the list into memory (lib/account-tracking/suspension.ts:108), actions and pages refuse (lib/account-tracking/reader-access.ts), and database rules refuse direct writes (migration 0393).
15. Account deletion: there is no button or admin tool. It is by email request (app/contact/page.tsx:178, app/privacy/page.tsx:749). Deleting the login record cascades to user tables, orders keep their row without the account id (migration 0345:33), and a live Beacon Plus renewal blocks the delete (supabase/migrations/0402_membership_hardening.sql:76-97).

## Manual test steps

Use a throwaway email address. Every step runs on the live site and writes to the production database.

1. Ask for an email sign-in link on a computer and open it on a phone. Sends one email and creates an account. Expect a sign-in error on the phone (WF07-WF-01).
2. Create an account with a password, then try to create it again with the same address. The first sends a confirmation email. See what the second one says and whether an email arrives (WF07-WF-02).
3. Start Google sign in and press Cancel on Google's page. Writes nothing. Read the message on return (WF07-WF-06).
4. Open the account page and read "Where you're signed in". Writes nothing. Check for a "This device" label, and whether the device names and addresses are really yours (WF07-WF-04, WF07-WF-05).
5. Connect Google while signed in. Adds a sign-in method to the account. Note that no password is asked for (WF07-WF-03).
6. Ask for a password reset and finish it. Sends one email, changes the password and signs out other devices.
7. Change the email address and open both links. Sends two emails. Read what the site says after each link (WF07-WF-11).
8. Upload a profile photo, then replace it. Writes one file and one row, and deletes the old file.
9. Save a Sleeper username, change it once, then try again. Writes the preferences row and the limit row. The third try should be refused with a date.
10. In admin, suspend the throwaway account with a reason, wait five minutes, open My Beacon as that account, then lift it. Updates one row.
11. Delete the throwaway account in the Supabase dashboard. Removes its rows. If it has a profile photo, see whether the delete is refused or the file stays (WF07-WF-08).

## Findings

### WF07-WF-01
- Category: Write flow
- Severity: High
- Title: Sign-in and confirmation links fail when opened on a different device or browser
- What is wrong: The emailed sign-in link and the "confirm your email" link only work in the exact browser that asked for them. Someone who signs up on a computer and opens the email on a phone is told "We could not finish signing you in. Please try again." The message never says why, so trying again the same way fails again. This is the default way to sign up, so it costs new members.
- Location: app/login/login-form.tsx:179, app/login/login-form.tsx:283, app/auth/callback/route.ts:52-57, lib/auth/login-errors.ts:41-51, scripts/build-auth-email-templates.ts:88 and :110
- Evidence: The browser client uses the PKCE flow (node_modules/@supabase/ssr/dist/main/createBrowserClient.js:40), which keeps half of a secret in that browser. Without it the exchange throws code "pkce_code_verifier_not_found" (node_modules/@supabase/auth-js/dist/main/GoTrueClient.js:1472 and lib/errors.js:220), which is not in EXPIRED_CODES, so the generic message shows. The project already knows this: lib/password-reset.ts:25-28 says /auth/callback "only works in the browser that asked" and built a different path for resets only.
- How checked: code trace only
- Proposed fix: Give both emails a link to an FF Beacon page carrying the token hash, with a button that spends it on the server, the way the reset flow does. As a first step, map this error code to a message that says to open the link in the same browser, or sign in with a password if the account was just confirmed.
- What the fix could break: The email templates in the Supabase dashboard must change at the same time as the code. The sign-in record, sign-up signals and analytics event in the callback must also run on the new path. A link opened by a mail scanner must not spend the token.
- Needs database change: no
- Effort: medium
- Confidence: high, because the installed library code and the project's own notes both show it; the live email template was not checked

### WF07-WF-02
- Category: Write flow
- Severity: Medium
- Title: Signing up with an address that already has an account promises an email that may never come
- What is wrong: If a person forgets they have an account and signs up again with a password, the page says "Almost there. We sent a confirmation link." For an address that is already confirmed, Supabase answers as if it worked but sends no confirmation email. The person waits for nothing and is never told to sign in or reset their password.
- Location: app/login/login-form.tsx:283-312, app/login/login-form.tsx:560-566
- Evidence: The only test is "else if (data.user && !data.session)", which is also true for the stand-in answer Supabase gives for an existing address when email confirmation is on. progress.md S5-33 records that confirmation is on.
- How checked: code trace only
- Proposed fix: Keep the answer the same for everyone, so it does not reveal who has an account, but add a sentence such as "If you already have an account, sign in or use Forgot your password instead."
- What the fix could break: Nothing in the flow. Do not say outright that the address exists, because that would let strangers check addresses.
- Needs database change: no
- Effort: small
- Confidence: medium, because the stand-in answer is standard Supabase behavior and was not tested here

### WF07-WF-03
- Category: Security
- Severity: Medium
- Title: Anyone with a signed-in browser can add their own Google or Discord login without a password
- What is wrong: Changing the password asks for the current one, so that a borrowed or stolen session cannot take over an account for good. Connecting a new Google or Discord login asks for nothing. Someone at an unlocked computer could connect their own Google account and get back in later, and changing the password would not remove it.
- Location: app/my-beacon/account/identity-manager.tsx:94-117, compare app/my-beacon/account/actions.ts:62-73
- Evidence: link() calls supabase.auth.linkIdentity straight from the browser with no check of any kind. progress.md S5-33 records "manual linking on", and INC-1201-05 records that the security notice emails, including "A sign-in method was added", were designed but "still switched off".
- How checked: code trace only
- Proposed fix: First turn on the "sign-in method added" and "password changed" notice emails in Supabase; the templates already exist. Then consider turning manual linking off or asking for a fresh sign-in first. A check in our own page alone is not enough, because the browser can call Supabase directly.
- What the fix could break: Turning linking off removes the Connect buttons. The notices send one extra email per change.
- Needs database change: no
- Effort: small
- Confidence: medium, because the code is clear but the current dashboard settings were not checked

### WF07-WF-04
- Category: Write flow
- Severity: Medium
- Title: The "Where you're signed in" list probably shows our server's details, not the member's device
- What is wrong: Most sign-ins are completed by the FF Beacon server on the visitor's behalf, so Supabase sees our server and not the visitor's phone or computer. The list would then show "browser on Unknown" and a data center address for the member's own sessions. The page asks people to look for unfamiliar devices, so this can alarm honest members and hide a real intruder.
- Location: app/auth/callback/route.ts:51-52, lib/supabase/server.ts:31-54, app/reset-password/actions.ts:91, app/my-beacon/account/actions.ts:126, app/my-beacon/account/sessions-list.tsx:54 and :78-80
- Evidence: The server client is created with only a fetch function and cookies. Nothing passes on the visitor's browser name or address. The list prints session.user_agent and session.ip straight from auth.sessions (supabase/migrations/0029_get_my_active_sessions.sql:27).
- How checked: code trace only
- Proposed fix: Look at the list on a real account first. If confirmed, pass the visitor's user agent on the server auth calls, and stop showing the address unless it can be made correct.
- What the fix could break: Passing headers on every server auth call touches all signed-in requests, so limit it to the sign-in calls. Old sessions keep their old details.
- Needs database change: no
- Effort: medium
- Confidence: medium, because our code clearly sends no visitor details, but what Supabase stores was not observed

### WF07-WF-05
- Category: General bugs
- Severity: Medium
- Title: The account page often cannot tell which session is this device
- What is wrong: The page finds "This device" by reading the sign-in cookie, but it ignores that cookie when it is long enough to be split into pieces. For those members no session is labeled, and their own session is counted under "other sessions" beside a warning about unfamiliar devices.
- Location: app/my-beacon/account/page.tsx:336-349, app/my-beacon/account/sessions-list.tsx:32
- Evidence: The search requires a name ending in "-auth-token" and excludes any name with a dot. The cookie library splits values over 3180 characters into names ending .0 and .1 (node_modules/@supabase/ssr/dist/main/utils/chunker.js:8 and :26-29).
- How checked: code trace only
- Proposed fix: Read session_id from supabase.auth.getClaims(), which already handles split cookies, and delete the hand-written cookie decoding.
- What the fix could break: Very little. The label simply appears for more people.
- Needs database change: no
- Effort: small
- Confidence: high that split cookies are missed; medium on how many members have one

### WF07-WF-06
- Category: States and resilience
- Severity: Medium
- Title: Canceling or failing a Google or Discord step shows the wrong message and loses the page
- What is wrong: If someone presses Cancel at Google or Discord, or tries to connect a login that belongs to another account, they land on the sign-in page with "That sign-in link was incomplete." They never used a link. A signed-in member who was connecting an account is sent to a sign-in form with no hint of what went wrong. The page they were headed for is also forgotten.
- Location: app/auth/callback/route.ts:47-49, app/auth/callback/route.ts:57, app/my-beacon/account/identity-manager.tsx:102
- Evidence: The callback reads only "code" and "next". With no code it always redirects to "/login?error=missing_code", and neither error redirect carries next. The return cookie set for connecting is not cleared either, so a sign-in in the next 10 minutes is treated as connecting and is not recorded (route.ts:95).
- How checked: code trace only
- Proposed fix: Read the provider's error and error_code values, map them to a small fixed set of messages (canceled, already connected elsewhere, try again), keep the checked return path, and send a connecting member back to the account page. Clear the return cookie on failure.
- What the fix could break: Keep using fixed codes only, so no text from the address is ever shown.
- Needs database change: no
- Effort: small
- Confidence: high on our side; medium on the exact error values Supabase sends

### WF07-WF-07
- Category: States and resilience
- Severity: Medium
- Title: A dropped connection while saving can replace the whole page with an error screen
- What is wrong: Several account forms do not handle a request that never gets an answer, such as a phone losing signal or a page left open across a site update. The error is then likely to go to the general error screen, and everything typed is lost. The reset password and Sleeper forms already handle this properly.
- Location: app/login/login-form.tsx:138, :176 and :259, app/my-beacon/account/email-form.tsx:35-36, app/my-beacon/account/password-form.tsx:87-92, app/my-beacon/account/sessions-list.tsx:36-37, app/my-beacon/account/identity-manager.tsx:103 and :122, app/my-beacon/profile/profile-form.tsx:50-51, app/my-beacon/profile/avatar-uploader.tsx:79-85
- Evidence: Each awaits a server action or a code download inside startTransition with no try and catch around it. The site uses React 19 (package.json:102), which passes such errors to the nearest error page, here app/error.tsx. Compare the catch in app/reset-password/reset-password-form.tsx:90-101.
- How checked: code trace only
- Proposed fix: Wrap each call in try and catch and show the form's own error message, such as "We could not save that just now. Try again."
- What the fix could break: Nothing expected. These errors would no longer reach the error report table on their own.
- Needs database change: no
- Effort: small
- Confidence: high, because the missing handling is plain in each file

### WF07-WF-08
- Category: Write flow
- Severity: Medium
- Title: Account deletion is a promise with no tool, and the profile photo is not covered
- What is wrong: The privacy page promises deletion within 30 days of an email request, but there is no admin button and no written steps, so it depends on remembering everything by hand. Deleting the login removes most rows automatically, but it does not remove the member's photo from file storage. As far as I know Supabase can also refuse to delete an account that still owns stored files, so the first try may simply fail.
- Location: app/privacy/page.tsx:660-683 and :749-753, app/contact/page.tsx:178, app/my-beacon/profile/avatar-uploader.tsx:46-52, supabase/migrations/0057_user_profile_fields.sql:27
- Evidence: A search of app and lib finds no call that deletes an auth user. The only code that removes files from the user-avatars bucket is the member's own uploader. The privacy page also promises the written review is deleted, which is a separate button on each order (app/admin/orders/actions.ts:714).
- How checked: code trace only
- Proposed fix: Add an admin action that checks for a live renewal, removes the photo folder, removes the delivered reviews, then deletes the login and reports each step. Until then, write the steps down as a short checklist.
- What the fix could break: Deletion cannot be undone, so it needs a typed confirmation, must refuse admin accounts, and must stop if any step fails.
- Needs database change: no
- Effort: medium
- Confidence: high that no tool exists; medium on how Supabase treats an account that owns files

### WF07-WF-09
- Category: Write flow
- Severity: Low
- Title: A busy moment can throw away a good password reset link
- What is wrong: If Supabase says "too many requests" when a reset link is checked, the site treats that as "this link is no good". It discards the unused link and tells the person it expired, so they must ask for a new email.
- Location: app/reset-password/actions.ts:105-107, app/reset-password/actions.ts:163-166
- Evidence: isRefusal returns true for every status from 400 to 499, which includes 429. The tests cover only 503, status 0 and a network error (app/reset-password/actions.test.ts:187-191). Every reset is checked from our server, so visitors may share one Supabase limit.
- How checked: code trace only
- Proposed fix: Leave 429 and 408 out of isRefusal, so the token is kept and the "try again in a moment" message shows. Add a test for 429.
- What the fix could break: Nothing expected.
- Needs database change: no
- Effort: small
- Confidence: high on the code path; low on how often it happens

### WF07-WF-10
- Category: General bugs
- Severity: Low
- Title: A member with one Google or Discord login and a password is told they can disconnect it, then gets an error
- What is wrong: The page says any provider can be disconnected as long as there is another way to sign in. Someone who joined with Google and later set a password meets that rule, but Supabase counts connected logins and not passwords, so it should refuse. The member sees Supabase's own technical message.
- Location: app/my-beacon/account/actions.ts:176-199, app/my-beacon/account/identity-manager.tsx:126-134, app/my-beacon/account/page.tsx:113
- Evidence: The check passes when account_has_password is true. The project notes that setting a password "does NOT create an email identity row" (supabase/migrations/0030_account_has_password.sql:29), so only one identity exists, and Supabase requires one to remain.
- How checked: code trace only
- Proposed fix: Refuse when the account has only one identity, and say "Connect another provider first." Correct the sentence on the page.
- What the fix could break: Nothing. It replaces a failed request with a clear message.
- Needs database change: no
- Effort: small
- Confidence: medium, because the one-identity rule is Supabase server behavior not visible in this repo

### WF07-WF-11
- Category: Write flow
- Severity: Low
- Title: After confirming an email change the site says nothing
- What is wrong: Changing an email address needs a click on a link in both mailboxes. After either click the person should land on the home page with no word on whether one more click is needed or the change is done. If the last link is opened in another browser, they are told signing in failed even though the address may have changed.
- Location: app/my-beacon/account/actions.ts:55, app/auth/callback/route.ts:45 and :52-57, middleware.ts:12-20
- Evidence: updateUser is called with no return address, so Supabase uses the site's main address. The callback default is "/", and nothing in the app reads the message Supabase adds after the first link.
- How checked: code trace only
- Proposed fix: Pass emailRedirectTo pointing at the callback with next set to the account page, and show a short status there: "One more link to click" or "Your email address is changed."
- What the fix could break: The return address must be on Supabase's allowed list.
- Needs database change: no
- Effort: small
- Confidence: medium, because the missing return address is certain but the landing behavior was not observed

### WF07-WF-12
- Category: Write flow
- Severity: Low
- Title: Replacing a profile photo deletes the old one before the new one is saved
- What is wrong: The old photo is removed first and the new one uploaded second. If the upload fails, the member has lost the old photo and the account still points at a file that is gone.
- Location: app/my-beacon/profile/avatar-uploader.tsx:92-112
- Evidence: "await removeExisting(supabase, user.id);" runs before the upload, and avatar_path is only updated after the upload succeeds.
- How checked: code trace only
- Proposed fix: Upload the new file, save its path, then remove the other files in the folder.
- What the fix could break: If the last cleanup fails, an extra file stays until the next upload clears it.
- Needs database change: no
- Effort: small
- Confidence: high, the order is plain in the code

### WF07-WF-13
- Category: Security
- Severity: Low
- Title: Password change does not limit guesses itself and calls every failure a wrong password
- What is wrong: The change password form has no guess limit of its own, unlike the reset form, so it relies on Supabase's general limit. Because the check runs from our server, that limit may be shared by all members. When the check fails for any reason, including a limit or an outage, the member is told their current password is wrong.
- Location: app/my-beacon/account/actions.ts:126-132
- Evidence: "if (verifyError) return { ok: false, error: 'Current password is incorrect.' }" does not look at the kind of error, and changePassword never calls claimRateLimitSlot.
- How checked: code trace only
- Proposed fix: Claim a slot (for example 10 per 10 minutes per account) before the check. Show "incorrect" only for the invalid_credentials code, and "try again shortly" otherwise.
- What the fix could break: A member who mistypes many times waits a few minutes. This does not limit someone calling Supabase directly.
- Needs database change: no
- Effort: small
- Confidence: high on our code; the Supabase limits were not checked

### WF07-WF-14
- Category: Write flow
- Severity: Low
- Title: Signing out on one device signs the member out everywhere
- What is wrong: The Sign out button ends every session on the account, not only the one in use. A member who signs out on a work computer is also signed out on their phone. The account page has a separate button for other devices, so this is not what people will expect, and nothing says so.
- Location: app/auth/signout/route.ts:31, app/my-beacon/page.tsx:215
- Evidence: signOut() is called with no scope, and the installed library's default is "{ scope: 'global' }" (node_modules/@supabase/auth-js/dist/main/GoTrueClient.js:3176).
- How checked: code trace only
- Proposed fix: Call signOut({ scope: "local" }). If signing out everywhere is intended, say so beside the button.
- What the fix could break: Someone relying on Sign out to end all sessions would need the account page button instead.
- Needs database change: no
- Effort: small
- Confidence: high, the default is in the installed library

### WF07-WF-15
- Category: Security
- Severity: Low
- Title: The 80 character limit on display names can be skipped, and the name appears on public leaderboards
- What is wrong: The limit is applied only by our own form. A signed-in member can set any length of name by talking to Supabase directly. The game leaderboards show that name to everyone without shortening it, so one person could make a public board unreadable. A suspended account can do it too.
- Location: app/my-beacon/profile/actions.ts:37-54, lib/user-identity.ts:83-84 and :147-150, lib/signal-scout/leaderboards.ts:292, lib/long-shot/leaderboards.ts:173
- Evidence: deriveDisplayName returns the trimmed name with no length check. The name is stored on the login record, which the account holder can edit directly, and the suspension rules in migration 0393 cover tables and files, not that record.
- How checked: code trace only
- Proposed fix: In deriveDisplayName, remove control characters and cut the name to 80 characters.
- What the fix could break: Nothing for names saved through the form.
- Needs database change: no
- Effort: small
- Confidence: high that there is no limit when the name is shown; the leaderboard layout was not viewed

### WF07-WF-16
- Category: Security
- Severity: Low
- Title: "Sign out other sessions" is not instant
- What is wrong: The page says to sign an unfamiliar device out right away and then reports "All other sessions signed out." The other device cannot renew its session, but the pass it already holds keeps working until it runs out, usually up to an hour. In that time it can still open league pages and use the database directly as that member.
- Location: app/my-beacon/account/sessions-list.tsx:41 and :107, lib/league-reader.ts:26-37, lib/supabase/middleware.ts:51
- Evidence: leagueReaderId uses getClaims, which checks the pass's signature locally and does not ask Supabase whether the session was ended. Actions that use getUser do ask.
- How checked: code trace only
- Proposed fix: Say "Other devices are signed out. It can take up to an hour to reach every page." Shorten the pass lifetime in Supabase if a faster cutoff is wanted.
- What the fix could break: A shorter lifetime means more renewals and slightly more traffic. The wording change is free.
- Needs database change: no
- Effort: small
- Confidence: medium, because the pass lifetime is a dashboard setting that was not checked

### WF07-WF-17
- Category: General bugs
- Severity: Low
- Title: The "check your email" message runs two words together
- What is wrong: After asking for a sign-in link the page reads "Checkyou@example.com for a sign-in link." The space after "Check" is missing. A screen reader may read the word and the address as one, on the most common sign-in path.
- Location: app/login/login-form.tsx:548
- Evidence: The line is "Check<span className="font-semibold">{status.email}</span> for a". The other two messages at lines 554 and 562 put a space in with {" "}.
- How checked: code trace only
- Proposed fix: Write "Check{" "}" before the span.
- What the fix could break: Nothing.
- Needs database change: no
- Effort: small
- Confidence: high, visible in the source

### WF07-WF-18
- Category: General bugs
- Severity: Low
- Title: The account page claims "End-to-end encrypted sessions", which is not accurate
- What is wrong: End-to-end encryption means that even the site cannot read the data. FF Beacon and Supabase can both read sessions and account data, as any normal website can. A false security claim is a trust and legal risk for the owner.
- Location: app/my-beacon/account/page.tsx:235
- Evidence: The privacy page describes the real protection as "HTTPS in transit, encryption at rest via Supabase" in its Security section.
- How checked: code trace only
- Proposed fix: Remove the line, or say "Encrypted connection".
- What the fix could break: Nothing.
- Needs database change: no
- Effort: small
- Confidence: high, sessions are read on the server throughout the code

### WF07-WF-19
- Category: Write flow
- Severity: Low
- Title: Some password sign-ins may never be written to the admin sign-in record
- What is wrong: After a password sign-in the page sends a note to the server and leaves for the next page at the same moment. A browser may drop that note when the page changes. The accounts page would then miss sign-ins, which weakens the tool for spotting fake accounts. Signing in itself is not affected.
- Location: app/login/login-form.tsx:276-280
- Evidence: "void recordPasswordSignInAction()" is followed at once by "window.location.assign(safeNext)". The matching sign-up report is known to have gone missing twice, cause unknown (app/login/signup-signals.ts:12-16). It was given a cookie as a backup; the sign-in report was not.
- How checked: code trace only
- Proposed fix: Wait for the action for at most about half a second before leaving, or record the sign-in on the first server page that loads.
- What the fix could break: A short wait adds a small delay to sign-in, so keep the limit tight.
- Needs database change: no
- Effort: small
- Confidence: medium, because browsers differ and the loss was not observed

### WF07-WF-20
- Category: Write flow
- Severity: Low
- Title: Anyone can save someone else's Sleeper username first and block the real owner
- What is wrong: Sleeper gives no proof of ownership and the site does not ask for any. Since a Sleeper account can be saved on only one FF Beacon account, a stranger can claim it first. The real owner is then refused and must write in, and the owner of the site has no evidence for who is right. The one-account rule was chosen on purpose, so this is a side effect to plan for.
- Location: app/actions/sleeper-handle.ts:178 and :243-248, supabase/migrations/0404_sleeper_account_limits.sql:26-28 and :163
- Evidence: The only check is that Sleeper knows the username. A second account gets the "taken" answer: "If it is yours, contact us." An admin can reset the first account (app/admin/system/accounts/sleeper-actions.ts:59).
- How checked: code trace only
- Proposed fix: Decide on a simple proof for disputes, such as asking the person to put a short code in their Sleeper display name, checking it, then using the existing admin reset.
- What the fix could break: Nothing if it is only a process for disputes. Requiring proof from everyone would add a hurdle to sign-up.
- Needs database change: no
- Effort: small
- Confidence: high on the behavior; no sign was looked for that it has happened

### WF07-WF-21
- Category: Write flow
- Severity: Suggestion
- Title: Lifting a suspension erases who suspended the account and why
- What is wrong: When a suspension is lifted, the date, the admin and the reason are all cleared. If the same account causes trouble again there is no history to look at.
- Location: lib/account-tracking/store.ts:326-331
- Evidence: The lift branch writes null to all three columns and nothing is logged elsewhere. Sleeper resets do keep a log (supabase/migrations/0404_sleeper_account_limits.sql:61).
- How checked: code trace only
- Proposed fix: Add a small service-role-only log table with one row per suspend and lift, written in the same step.
- What the fix could break: Nothing existing. The log should be deleted with the account, or mentioned on the privacy page.
- Needs database change: yes
- Effort: small
- Confidence: high, the code clears all three fields

## Checked and found sound

- Return addresses after sign in are limited to paths on this site (lib/safe-redirect.ts), and sign-in errors shown come from a fixed list.
- A forgot password request never reveals whether an address has an account, and the reset token is never spent by opening the link.
- Account actions take identity from the session, not from the request, and the admin suspension and reset actions check for an admin first.
- A member cannot make themselves an admin or write the saved Sleeper account directly (migrations 0133 and 0323).
- The 30 day Sleeper rule is decided under a per-account lock in the database, and survives clearing the username or deleting the preferences row.
- An account with a live Beacon Plus renewal cannot be deleted by accident (migration 0402).
