Verifier 1 for PRIV-02. Method: code reading, plus 2 plain GET requests to the live site (/privacy and /login). Both returned 429, so nothing below rests on a live response. Paths are relative to the project root.

### PRIV-02-01
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes
- Reason: app/api/guide/submit/route.ts:42-44 hashes the bare trusted IP with SHA-256 and no salt, and line 150 stores it on the same row as the name, email and message. lib/rate-limit-actor.ts:18-22 says why that matters: the IP space is small enough to enumerate. app/privacy/page.tsx:376-380 promises a "salted one-way hash" that "cannot be reversed back to an IP", which is not true for this table. The table is service role only (migration 0079 lines 73-78), so this is a wrong promise and a weak safeguard, not an open leak.
- Fix check: safe with this change: wrap the hashClientIp call so a missing salt returns the route's own JSON error. The call sits outside any try block at line 108, so a throw would otherwise be a bare 500 on the contact form. Clearing old ip_hash values is safe: the column is nullable, the only reader is the 10-minute count at lines 113-117, and no admin page selects it. lib/account-tracking/suspended-routes.test.ts:32 mocks lib/rate-limit-actor with resolveRateLimitActorKey only; its guide test returns 403 before the hash is taken, so it should still pass, but any new test that reaches the hash must add hashClientIp to that mock. The comment in migration 0079 lines 54-55 ("Not reversible") is history and should not be edited.
- Duplicate of: none

### PRIV-02-02
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes
- Reason: The only deletes on either table are app/admin/signal-guide/actions.ts:313 and app/admin/beam/actions.ts:100, both manual. The league-view-alerts job prunes refusals, sign-in events and error reports only. The retention list at app/privacy/page.tsx:658-724 has no line for messages, although section 1 (lines 178-186) says they are stored. It is slightly worse than reported: app/admin/signal-guide/submissions/page.tsx:28 lists pending rows only, so a denied or accepted message leaves the list that offers the delete.
- Fix check: safe with this change: do not key the prune on resolved_at. denySubmission (app/admin/signal-guide/actions.ts:297-306) sets only status and updated_at, so denied messages would never be deleted. Use created_at, or updated_at with status not pending. The length of the period is the owner's choice. The policy line can ship alone, but it must state what really happens until a prune exists. A policy edit must keep the strings pinned by lib/client-errors/prune.test.ts:28-36 and lib/legal/membership-facts.test.ts, and line 181 of that second test pins the Effective date, so changing the date means updating that test.
- Duplicate of: none

### PRIV-02-03
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes
- Reason: No deleteUser call and no deletion routine exists in app, lib, components or scripts. guide_question_submissions (0079 line 53) and beam_learning_requests (0197 line 43) use "on delete set null" and keep the name and email. league_sync_attempts.actor_key (0168 line 51) and triggered_by_user_id (0025 line 19) have no link to accounts and nothing prunes them. The table made in 0025 is now called league_refresh_attempts (migration 0028). One more leftover was missed: signal_scout_activity_counters.identity_key holds "user:" plus the account id (0131 lines 20-21 and 34), with no link and no prune. Would You Rather votes are fine, because their user_id cascades (0225 line 163). Not proven: whether the photo file is left behind or whether its presence blocks the account deletion.
- Fix check: safe with this change: the routine must also clear signal_scout_activity_counters rows for "user:<id>", and must use the current table name league_refresh_attempts. It should delete the review deliverable, because the policy at app/privacy/page.tsx:674-676 promises that on a deletion request. Remove the photo files through the storage API before deleting the account. A live renewal must still block the deletion (migrations 0402 and 0405). Deleting messages by email address should be limited to the account's verified email, because the form accepts any address and a message may have been typed in by somebody else.
- Duplicate of: none

### PRIV-02-04
- Verdict: NEEDS OWNER INPUT
- Severity after review: Medium
- Location correct: yes
- Reason: The behavior is as described. components/google-analytics.tsx:33-40 runs gtag config with no consent default, app/layout.tsx:224 and 302-307 load it on the production site, and no consent, Global Privacy Control or Do Not Track handling exists in app, lib or components. This is a disclosed choice and not an oversight: app/privacy/page.tsx:505-511 states the legal basis and says there is no banner, lines 437-448 give the opt-out, and lines 774-776 say the browser signal is not acted on. Whether to change it is a business and legal decision. Question for the owner: do you want Google Analytics to stay off for visitors in the EU, UK and Switzerland, and for anyone whose browser sends the Global Privacy Control signal, until they say yes, accepting lower visitor counts? Or do you want to keep it on for everyone, as the policy says today?
- Fix check: risky because the consent default must run before the config line in the same inline script, or the first page view still sets cookies. A region rule must be done by Google's own region setting or on the server without making static pages dynamic. The policy text at lines 505-511, 446-447 and 774-776 must change in the same release, since it says the opposite. Any new control needs a keyboard and screen reader check.
- Duplicate of: none

### PRIV-02-05
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: components/sleeper-handle/save-handle-notice.tsx:70 puts the whole return path into next, and app/tools/league-pulse/page.tsx:151-154 puts the looked-up username in that path. The sign-in page then has an address of the form /login?next=(encoded path with username=...), and nothing in the code cleans it before Google reads it. The policy at app/privacy/page.tsx:432-434 says usernames typed into a search are stripped. The recorded setting (progress.md:15044) lists session_id, code, token, token_hash, access_token, refresh_token, email, username and name, and not next. Sleeper usernames are public and Manager Pulse usernames are already disclosed, so Low is right. The live Google setting was not seen. The same path is also built in app/tools/faab/league-panel.tsx:768 and app/tools/on-the-clock/signed-out-notice.tsx:58.
- Fix check: safe with this change: use the dashboard option (add next to the redacted fields). Avoid the code option as worded. Page views on in-app navigation come from Google's own history listener (components/google-analytics.tsx:19-21), so a fixed page address set in the config line could be reused for later pages and make their counts wrong. Do not remove next from the link: components/sleeper-handle/save-handle-notice.test.tsx pins it, and it is what brings the reader back to their leagues.
- Duplicate of: none

### PRIV-02-06
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes
- Reason: deriveDisplayName (lib/user-identity.ts:82-98) falls back from display name to "First L." and then to the first two letters of the email plus three asterisks, and both leaderboards call it with the "public" setting (lib/signal-scout/leaderboards.ts:231, lib/long-shot/leaderboards.ts:154). In app/my-beacon/profile/profile-form.tsx only the display name has the hint "Shown publicly", which suggests the other two names are private. The photo control has no hint either, and the privacy page never mentions leaderboards. Reach is limited: Long Shot shows boards only to signed-in readers (app/games/long-shot/page.tsx:95), and the Signal Scout default requires sign-in, though the live setting was not read.
- Fix check: safe with this change: change only the "public" branch. The "private" branch is used by admin pages. Update the test "masks the email local part on the public surface" (lib/user-identity.test.ts:93-97) as a deliberate behavior change, along with any resolveUserIdentities case that expects a masked email. maskEmailLocalPart and its tests would then have no caller. Hints must go through the Field component's hint prop so aria-describedby reads them out. Hint wording should say when the name is used, for example that first name and last initial appear on game leaderboards if there is no display name.
- Duplicate of: none

### PRIV-02-07
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes
- Reason: app/privacy/page.tsx:191-199 says the data "remains visible to other members of the same league inside our product". lib/league-locked-pages.ts:7-27 says a league page is reachable by anyone with a league id, that the overview, teams, rosters and transactions stay public, and that being signed in "is not a claim about being a member of the league". lib/league-view-gate.ts only counts page loads. The share image routes read team and manager names with no sign-in check. The policy does say the data is already public on Sleeper, which softens it, but the audience it names is narrower than the real one.
- Fix check: safe with this change: correct app/terms/page.tsx:366-367 in the same edit, because it carries the same idea ("League data that other members of the same league can also see may remain visible to them"). Keep the sentence that the data is already public on Sleeper. A removal offer must match the retention line at app/privacy/page.tsx:664-665, which today covers only "the leagues you brought in", so offering removal to any league member is a wider promise the owner should approve. No test pins this sentence.
- Duplicate of: none

### PRIV-02-08
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes
- Reason: app/privacy/page.tsx:136-141 names Google, Discord and an email link, then says "We do not receive or store your password". app/login/login-form.tsx calls signInWithPassword at line 263 and signUp with a password at line 283. The statement is wrong in a second way the finding missed: changing a password (app/my-beacon/account/actions.ts:75-143) and resetting one (app/reset-password/actions.ts:58-131) are server actions, so the password does pass through the site's own server on its way to Supabase.
- Fix check: safe with this change: do not write that the password "cannot be read by the site" or that the site never receives it, since the two server actions above handle it in transit. Accurate wording: a password is optional; if you set one, Supabase stores it in hashed form; when you change or reset it, it passes through our server to Supabase and we do not save it. Line 792 ("whichever provider you sign in with") should be read again in the same edit. No test pins the current sentence.
- Duplicate of: none

### PRIV-02-09
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: app/privacy/page.tsx:704-706 says rate-limit hashes are "short-lived, and expire with their window". The nightly cleanups delete from rate_limit_hits (0137), on_the_clock_ip_budget and on_the_clock_lookup_attempts (0135), which is three tables, not the two stated. No delete was found in migrations or code for would_you_rather_votes, signal_scout_activity_counters, league_sync_attempts, or the ip_hash on signal_scout_rounds. The hashes are salted, so Low is right. The ip_hash columns on the two message tables in PRIV-02-02 are also kept with no end date.
- Fix check: safe with this change: leave would_you_rather_votes.actor_key alone and disclose it, because cast_would_you_rather_guest_vote (0326) and guestVotesUsed count every vote by that key with no time limit, and deleting vote rows would lower the public tallies through the trigger in 0227. The rest is safer than the finding says: signal_scout_rounds.ip_hash is written at lib/signal-scout/round-engine.ts:845 and never read by the app, the integrity page looks back only 7 days (app/admin/signal-scout/integrity/page.tsx:21), and a league_sync_attempts row only matters for minutes. A new cleanup function must revoke execute from public, anon and authenticated by name.
- Duplicate of: none

### PRIV-02-10
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: In app/api/cron/recalculate-derived/route.ts the calls at lines 152, 157 and 209 read only data. The Supabase client returns a database refusal in error and does not throw, so the catch blocks at 164 and 213 miss it and the count stays null. The On The Clock cleanup at lines 189-195 checks error, with a comment giving this exact reason. No failure has been observed, so this is a missing alarm and not a current data problem.
- Fix check: safe with this change: log each error on its own instead of throwing inside the first try block. The two rate-limit cleanups share that block, so a throw after the first would skip the second, which runs today. No test file refers to this route. Logging alone reaches the server logs only; it does not send an alert.
- Duplicate of: none

### PRIV-02-11
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: app/privacy/page.tsx:309-316 lists sign-in, format and source, a game guest id, "transient interface state" and the five-minute analytics note. The code also sets ffb-edition for a year (lib/edition.ts:19-22), ffbeacon.ranker_guest for 30 days (lib/ranking-boards/guest.ts:18-23), ffb_signup_signals for a day (app/login/signup-signals.ts:32-40), the two reset cookies for 60 and 15 minutes (lib/password-reset.ts) and ff_oauth_return for 10 minutes. The policy does disclose the theme choice (line 160) and how the sign-up form was filled in (lines 396-397), but not that cookies hold them.
- Fix check: safe as proposed. Plain wording such as "whether you chose the night or day look" is clearer than cookie names. Keep the strings pinned by the two tests named under PRIV-02-02.
- Duplicate of: none

### PRIV-02-12
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: https://plausible.io is in script-src and connect-src at lib/security-headers.ts:89 and 93, and nothing in the code loads it. The effect is smaller than described: line 117 sends this policy as Content-Security-Policy-Report-Only, so it neither allows nor blocks anything today. It is a leftover to clear before the policy is ever enforced. The only other trace is an empty NEXT_PUBLIC_PLAUSIBLE_DOMAIN entry in .env.local.example:36.
- Fix check: safe with this change: also correct the comment at lib/security-headers.ts:70-71, which names Plausible. lib/security/security-headers.test.ts does not mention plausible.io or the exact header text, so no test needs updating. Leave .env.local.example alone unless the owner approves, since it is a protected file.
- Duplicate of: none

Not checked:
- Live headers, cookies and page text. /privacy and /login both returned 429 to a plain GET, and no attempt was made to get around it.
- The live Google Analytics redaction list, retention and signals settings. Known only from progress.md:15044.
- Live admin settings, including whether the Signal Scout board still requires sign-in.
- Row counts, past account deletions, and whether Supabase refuses to delete an account that owns an uploaded photo. No database access was used.
- The legal question in PRIV-02-04.
- No tests were run. Statements about which tests would pass or fail come from reading them.
