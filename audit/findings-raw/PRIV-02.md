Covered: a code trace of cookies, analytics loading, stored personal data and its retention, account deletion, admin member pages, third-party payloads, log lines, league pages and share images, compared with /privacy and /terms. Live header checks were tried on 4 URLs and all were stopped by the bot checkpoint (see "Not checked").

Checked and found sound (not findings): the error-report, rate-limit, sign-in-record and game IP hashes are salted and refuse to run in production without a salt; sign-in events and error reports are deleted after 90 days by the league-view-alerts job; the donation path stores no email; analytics events carry no email, account id or username; /admin is excluded from Google Analytics; the email sender masks addresses in its own log lines; a live Plus renewal blocks an account deletion (migration 0402); league pages are noindex and disallowed in robots.txt.

### PRIV-02-01
- Category: Privacy and trust
- Severity: Medium
- Title: The contact and question forms store visitor network addresses in a reversible form
- What is wrong: When someone sends a message through the contact form or the guide question form, the site saves a scrambled version of their IP address next to their name, email and message. This one is scrambled without the secret ingredient (salt) used elsewhere on the site. There are few enough IPv4 addresses that anyone holding the table could work the original addresses back out. The privacy policy tells visitors these are salted and cannot be reversed.
- Location: app/api/guide/submit/route.ts:42-44 and 150; URL path /api/guide/submit (used by /contact and the guide panel); policy text at app/privacy/page.tsx:375-381; column comment at supabase/migrations/0079_signal_guide_global_and_submissions.sql:54-56
- Evidence: createHash("sha256").update(getTrustedClientIp(req)).digest("hex") with no salt. The shared helper hashClientIp in lib/rate-limit-actor.ts:69 adds a salt and a purpose, and is not used here.
- How checked: code trace only
- Proposed fix: Replace clientIpHash with hashClientIp(req, "guide-submit"). Then clear the ip_hash values already stored, since they are only needed for a 10-minute window.
- What the fix could break: The 5-per-10-minutes limit would forget messages sent just before the deploy. hashClientIp throws in production if no salt is set, so a missing salt would fail the form; other features already depend on that same salt.
- Needs database change: yes (a one-time update to clear old values; no schema change)
- Effort: small
- Confidence: high, the hashing line is explicit

### PRIV-02-02
- Category: Privacy and trust
- Severity: Medium
- Title: Contact messages, names and emails are kept with no end date, and the policy does not say so
- What is wrong: Messages from the contact form, guide questions and "Help BEAM learn" requests are stored with the sender's name, optional email and message. No job deletes them. They leave only when an admin deletes one by hand. The "How long we keep it" section of the privacy policy has no entry for them, so a visitor cannot find out how long their message is held.
- Location: app/api/guide/submit/route.ts:142-153; app/api/beam/learn/route.ts:210-222; manual deletes at app/admin/signal-guide/actions.ts:313 and app/admin/beam/actions.ts:100; policy list at app/privacy/page.tsx:658-724
- Evidence: A search of lib, app and supabase/migrations for deletes on guide_question_submissions and beam_learning_requests found only the two admin actions above.
- How checked: code trace only
- Proposed fix: Pick a period (for example 12 months after a message is resolved), add a prune beside the existing ones in the league-view-alerts job, and add one line to the policy. At minimum, add the policy line.
- What the fix could break: Old questions would leave the admin queue. Published guide answers are separate rows and would stay.
- Needs database change: no
- Effort: small
- Confidence: high, every delete path was searched; rows removed by hand in the database cannot be seen from code

### PRIV-02-03
- Category: Privacy and trust
- Severity: Medium
- Title: Deleting an account leaves the photo, contact messages and some account ids behind
- What is wrong: Accounts are deleted by hand after an email request; the code has no deletion routine or checklist. Removing the account clears most linked data, but some things are not linked in a way that removes them. The profile photo file, contact messages with name and email, and a few rows holding the old account id would remain unless someone remembers each one. The policy says account and preference data is deleted on request.
- Location: photo files: app/my-beacon/profile/avatar-uploader.tsx:94; messages: supabase/migrations/0079_signal_guide_global_and_submissions.sql:46-53; BEAM requests: supabase/migrations/0197_beam_learning_requests.sql:37-43; sync limits: supabase/migrations/0168_league_sync_attempts.sql:51; refresh log: supabase/migrations/0025_league_resync_attempts.sql:19 and app/api/leagues/[league_id]/refresh/route.ts:114; policy at app/privacy/page.tsx:660 and app/terms/page.tsx:714
- Evidence: No call to deleteUser exists in app, lib, components or scripts. Message tables use "on delete set null", which drops the account link and keeps name and email. league_sync_attempts.actor_key holds "user:" plus the account id as plain text, has no link to accounts and is never pruned. triggered_by_user_id has no link either. No migration removes files from the user-avatars bucket when an account goes.
- How checked: code trace only
- Proposed fix: Write one admin-only delete routine (or a written checklist as a first step) that removes the photo folder, deletes messages by account id and by email address, clears the two leftover id columns, then deletes the account.
- What the fix could break: Deletion is permanent, so the routine needs a confirmation step. Orders must be left alone because the policy says they stay.
- Needs database change: no for a routine or checklist; yes if the columns are linked to accounts instead
- Effort: medium
- Confidence: high on the code; medium on real leftovers, since past manual deletions were not checked

### PRIV-02-04
- Category: Privacy and trust
- Severity: Medium
- Title: Google Analytics starts on the first page view with no way to say no on the site
- What is wrong: Every visitor gets Google's tracking script and its two-year cookies on the first page, before any choice. The privacy policy says openly that there is no consent banner and points people to a Google browser add-on. Visitors in the EU and UK are generally entitled to be asked first, and the policy addresses those visitors directly. The policy also says the browser's Global Privacy Control signal is not acted on.
- Location: app/layout.tsx:224 and 302-307; components/google-analytics.tsx:33-40; components/google-analytics-library.tsx:18; policy at app/privacy/page.tsx:505-511 and 774-776; affects every public page
- Evidence: The tag is gated only by isGoogleAnalyticsEnabled (lib/analytics.ts:41), which checks for production and a valid id. The inline script runs gtag('config', ...) with no consent default. A search for consent handling, globalPrivacyControl, Sec-GPC and doNotTrack in app, lib and components found none.
- How checked: code trace only
- Proposed fix: Smallest step: set Google's consent default to denied for EU, UK and Swiss visitors and when Global Privacy Control is on, and add an accessible "Analytics choices" control in the footer. Whether a banner is legally required is a question for a lawyer, not this audit.
- What the fix could break: Visitor counts from those regions would drop and trend lines would show a step. A new control needs screen reader and keyboard testing.
- Needs database change: no
- Effort: medium
- Confidence: high on behavior; medium on the legal need, which depends on who the site serves

### PRIV-02-05
- Category: Privacy and trust
- Severity: Low
- Title: Looked-up Sleeper usernames can still reach Google Analytics through the sign-in link
- What is wrong: The policy says usernames typed into a search are stripped from page addresses before Google records them. That stripping is a Google setting that removes an address field named "username". When a signed-out visitor looks up a username and then presses "Create a free account", the username travels inside a different field named "next", which is not on the recorded list of stripped fields.
- Location: components/sleeper-handle/save-handle-notice.tsx:70; app/tools/league-pulse/page.tsx:151-154; app/tools/on-the-clock/room-entry.ts:67-73; policy at app/privacy/page.tsx:432-434; URL shape /login?next=(encoded path with a username)
- Evidence: noticeNextPath puts username in the return path, which is then encoded into next. progress.md:15044 lists the redacted fields as session_id, code, token, token_hash, access_token, refresh_token, email, username and name. No code strips the address before it is sent (components/google-analytics.tsx:33-40).
- How checked: code trace only
- Proposed fix: Add "next" to the redacted fields in the Google Analytics property. Alternatively send a cleaned page address from code, which would also not depend on a dashboard setting.
- What the fix could break: Reports would no longer show which page a sign-in started from. Nothing on the site changes.
- Needs database change: no
- Effort: small
- Confidence: medium, the Google setting is known only from the progress log and no live hit was inspected

### PRIV-02-06
- Category: Privacy and trust
- Severity: Medium
- Title: Game leaderboards show a real name or part of an email without saying so
- What is wrong: Signal Scout and Long Shot leaderboards show other players a member's name and photo. If the member never set a display name, the site shows their first name and last initial, or failing that the first two letters of their email address. The profile form marks only the display name as shown publicly; the first and last name fields say nothing. The privacy policy does not mention leaderboards at all.
- Location: lib/user-identity.ts:82-98; lib/signal-scout/leaderboards.ts:231; lib/long-shot/leaderboards.ts:154; app/my-beacon/profile/profile-form.tsx:73-99; URL paths /games/signal-scout, /games/long-shot, /my-beacon/profile
- Evidence: deriveDisplayName falls back from display name to "First L." to maskEmailLocalPart. Only the Display name field has the hint "Shown publicly". A search of app/privacy/page.tsx for "leaderboard" returns nothing.
- How checked: code trace only
- Proposed fix: Add a hint to the name and photo fields, add a sentence to the policy, and replace the email fallback with the existing neutral "Scout-" label.
- What the fix could break: Players now listed by masked email would change to a neutral label. Tests for the name order would need updating.
- Needs database change: no
- Effort: small
- Confidence: high, the fallback order is explicit; the default setting limits the Signal Scout board to signed-in readers (lib/signal-scout/default-settings.ts:50) and the live setting was not read

### PRIV-02-07
- Category: Privacy and trust
- Severity: Medium
- Title: The policy says league data is visible to league members, but anyone with the link can see it
- What is wrong: The privacy policy says synced league data "remains visible to other members of the same league inside our product". In fact the league overview, team rosters and transactions open for any visitor who has the league's id, signed in or not, and the computed pages open for any free account. Share images also show league and manager names without a sign-in. Manager display names of people who never used the site are included.
- Location: policy at app/privacy/page.tsx:191-199; behavior at lib/league-locked-pages.ts:14-28 and lib/league-view-gate.ts:7-9; images at app/api/og/league/[league_id]/route.tsx:79-90 and app/api/og/trade/[transaction_id]/route.tsx:82-100; URL paths /leagues/[league_id], /api/og/league/[league_id]
- Evidence: The code comment states "Signed in means any verified account. It is not a claim about being a member of the league." The league gate only counts page loads; it does not check membership.
- How checked: code trace only
- Proposed fix: Correct the policy sentence to say anyone with the league link can view it, and say how a league member can ask for removal. The behavior itself matches Sleeper's public data and looks intended.
- What the fix could break: Nothing on the site; it is a wording change.
- Needs database change: no
- Effort: small
- Confidence: high, the code comments describe this as the design

### PRIV-02-08
- Category: Privacy and trust
- Severity: Medium
- Title: The policy says we never receive a password, but the site offers password accounts
- What is wrong: The privacy policy says sign-in is through Google or Discord, possibly an email link, and "We do not receive or store your password". The login page lets people create an account with a password and sign in with it. That password goes to Supabase, the company that runs the site's accounts, which stores a protected form of it. A visitor who reads the policy is told something that is not true for them.
- Location: app/privacy/page.tsx:136-141; app/login/login-form.tsx:263-285; URL paths /privacy and /login
- Evidence: login-form.tsx calls supabase.auth.signInWithPassword and supabase.auth.signUp with a password. The policy lists Supabase as a processor "on our instructions".
- How checked: code trace only
- Proposed fix: Reword to say a password is optional, is handled and stored in hashed form by Supabase, and cannot be read by the site.
- What the fix could break: Nothing; it is a wording change.
- Needs database change: no
- Effort: small
- Confidence: high, both sides are explicit in the code

### PRIV-02-09
- Category: Privacy and trust
- Severity: Low
- Title: Some visitor hashes are kept forever, though the policy says they expire quickly
- What is wrong: The policy says the scrambled IP addresses used for rate limits are "short-lived, and expire with their window". Two shared limit tables are cleared nightly, but others are not. Guest votes in Would You Rather, guest rounds in Signal Scout, the Signal Scout activity log and the league sync limit keep the hash with no deletion. These are salted, so they do not reveal the address, but they do link one guest's activity over time.
- Location: policy at app/privacy/page.tsx:704-706; would_you_rather_votes.actor_key: supabase/migrations/0227_would_you_rather_review_fixes.sql:74; signal_scout_rounds.ip_hash: supabase/migrations/0125_signal_scout_rounds.sql:36; activity log: supabase/migrations/0131_signal_scout_activity_counters.sql:51; league sync: supabase/migrations/0168_league_sync_attempts.sql:51
- Evidence: The nightly job calls only cleanup_on_the_clock_rate_limits and cleanup_rate_limit_hits (app/api/cron/recalculate-derived/route.ts:152-160). A search of all migrations and code found no delete for the four tables above.
- How checked: code trace only
- Proposed fix: Blank the hash on Signal Scout rounds and delete activity and sync-limit rows older than about 30 days. For votes, either keep the hash and say so in the policy, or blank it after a long period.
- What the fix could break: The Would You Rather free-vote allowance counts votes by this hash with no time limit, so blanking it would give some guests new free votes. The admin integrity page reads the activity log and would lose older history.
- Needs database change: yes
- Effort: medium
- Confidence: high, all delete statements were searched

### PRIV-02-10
- Category: Privacy and trust
- Severity: Low
- Title: If the nightly privacy cleanup fails, nothing reports it
- What is wrong: The nightly job deletes old rate-limit records and old BEAM questions, which the policy promises. If the database refuses one of those deletions, the job ignores the error and records a blank count. Old data could pile up past the promised period and nobody would be told.
- Location: app/api/cron/recalculate-derived/route.ts:152-163 and 209-212; the promise for BEAM questions is at app/privacy/page.tsx:232
- Evidence: Those three calls read only "data" from the result and never "error". The database client returns errors rather than throwing them, so the surrounding catch does not run. The neighboring On The Clock cleanup at lines 189-195 does check, with a comment explaining why.
- How checked: code trace only
- Proposed fix: Read "error" from each of the three calls and log it, the same way lines 189-195 do.
- What the fix could break: Nothing; the job already treats a cleanup failure as non-fatal.
- Needs database change: no
- Effort: small
- Confidence: high on the code; no failure was observed

### PRIV-02-11
- Category: Privacy and trust
- Severity: Suggestion
- Title: The cookie list in the policy misses several cookies the site sets
- What is wrong: The policy names sign-in, format and source, a game guest id and the analytics sign-in note. The site also sets a one-year night or day theme cookie, a 30-day guest id for Beacon Ranker, a one-day cookie about how the sign-up form was filled in, and short-lived password reset and account-linking cookies. All are first-party and have a clear purpose; the list is just incomplete.
- Location: app/privacy/page.tsx:309-316; lib/edition.ts:19-22; lib/ranking-boards/guest.ts:23-28; app/login/signup-signals.ts:32-40; lib/password-reset.ts:28-45; app/my-beacon/account/identity-manager.tsx:102
- Evidence: Cookie names ffb-edition, ffbeacon.ranker_guest, ffb_signup_signals, ffb_reset_token, ffb_reset_verified and ff_oauth_return. The game guest cookies are set httpOnly, secure in production and SameSite=Lax.
- How checked: code trace only
- Proposed fix: Add one sentence covering the theme, the ranking board guest id, and short-lived sign-up, reset and account-linking cookies.
- What the fix could break: Nothing; it is a wording change.
- Needs database change: no
- Effort: small
- Confidence: high, each cookie is named in code

### PRIV-02-12
- Category: Privacy and trust
- Severity: Suggestion
- Title: The site's browser safety rules still allow an analytics company it does not use
- What is wrong: The security rules sent with pages list plausible.io as allowed to run scripts and receive data. No code in app, lib or components loads anything from it. The allowance does no harm today, but it is a third party the privacy policy does not name.
- Location: lib/security-headers.ts:89 and 93
- Evidence: https://plausible.io appears in script-src and connect-src. A search for the name in app, lib and components found no other use of it as a service.
- How checked: code trace only
- Proposed fix: Remove plausible.io from both lines.
- What the fix could break: Nothing found in the code depends on it; any test that asserts the exact header text would need updating.
- Needs database change: no
- Effort: small
- Confidence: high for app, lib and components; other folders were not searched

Not checked:
- Live response headers and cookies. GET requests to /, /games/would-you-rather, /games/signal-scout and /login each returned 429 with X-Vercel-Mitigated: challenge. No attempt was made to get around it, so every cookie statement here comes from code.
- Google Analytics property settings (redacted fields, 14-month retention, Google signals off). These are known only from progress.md:15044.
- What Vercel Speed Insights sends. It is loaded on every page with no address filter (app/layout.tsx:297); the script comes from Vercel and was not read.
- Row counts, live admin settings (leaderboards, BEAM on or off, BEAM retention days) and how past account deletions were done, since this pass had no database access.
- Whether Supabase refuses to delete an account that still owns an uploaded photo.
- Which manager and team names League Relay posts to Discord, and whether those league members were told.
- The full content of Beacon Brief AI prompts. The value-adjustment prompt describes player market data only; the Brief call sites were located but the text they send was not traced.
- Log lines were checked by pattern search, not line by line. Raw error objects are logged in several places (for example app/api/guide/submit/route.ts:156) and their contents depend on the database's error text.
- Admin access control itself. The admin overview lists member names, emails, photos and last sign-in and re-checks for an admin (app/admin/page.tsx:56); the other admin pages were not opened one by one.
- Supabase, Stripe, Resend and Vercel dashboard retention settings.
