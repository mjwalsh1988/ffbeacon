Verifier 1 for audit/findings-raw/PRIV-01.md. Checked by reading code. One GET to https://ffbeacon.com/privacy answered 429, so nothing here rests on the live page.

One note for every fix that changes the words on /privacy or /terms. lib/legal/membership-facts.test.ts:178-183 pins the effective date on both pages to December 24, 2026. If the fix ships on a later day, the date on both pages and that test move together. The same file requires one h1, no skipped heading levels and working in-page links, and pins several payment and membership sentences. lib/client-errors/prune.test.ts:29-37 pins the three error report sentences on /privacy. None of the sentences quoted in these findings is pinned.

### PRIV-01-01
- Verdict: CONFIRMED
- Severity after review: High
- Location correct: yes
- Reason: getTrustedClientIp (lib/client-ip.ts:27) returns the plain address, and all five routes pass it on without hashing. Migration 0135 stores it as ip_key, and migration 0111 stores address, colon and username in the lookup table. For the snapshot and transactions routes the second half is a draft or league id, not a username. All of these routes refuse signed-out callers first, so the policy's "limited by account" is wrong for them too. In mitigation, only the service role can read the tables, and rows older than 24 hours are deleted nightly, so a row can live up to about two days.
- Fix check: safe with this change: use hashClientIp(req, purpose) from lib/rate-limit-actor.ts. Do not use resolveRateLimitActorKey, which would switch these limits from network to account. Use one shared purpose for the Sleeper budget across the leagues, draft, snapshot, sync and transactions routes, because today they share one counter and separate purposes would multiply the allowance. The helper throws when the salt is missing. The leagues route reads the address before its try block, and the draft route passes it straight in as an argument, so put the hash call where a throw is caught or the reader gets a bare 500. The test at league-card-characterization.test.ts:444-448 pins the plain address and has to follow. Plain rows already stored clear themselves through the nightly prune.
- Duplicate of: none

### PRIV-01-02
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes
- Reason: app/privacy/page.tsx:137-141 says "We do not receive or store your password". login-form.tsx:263 and 283 sign in and sign up with a password, and reset-password/actions.ts:131 and my-beacon/account/actions.ts:126 and 136 receive the password in server actions on the site. Terms section 2 also names only Google, Discord and an email link. Lowered from High because this is a wrong sentence with no exposure behind it: the site's own code passes the password to Supabase and does not save it.
- Fix check: safe as proposed. Also say that the reset and change forms pass the password through our server, or the new text is still incomplete. The security advice at app/privacy/page.tsx:791-794 speaks only of "whichever provider you sign in with" and could be widened in the same edit. See the date note at the top.
- Duplicate of: none

### PRIV-01-03
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes
- Reason: Both routes run a plain SHA-256 of the address with nothing added (guide/submit/route.ts:42-44, report-format/route.ts:38-40). lib/rate-limit-actor.ts says itself that the salt is needed because the address space is small enough to list. The guide route saves the value in the same row as name, email and message. The report-format value goes only to the rate limit ledger, which is pruned after 24 hours, so the contact form is the lasting problem.
- Fix check: safe with this change: use hashClientIp with a purpose for each route, not resolveRateLimitActorKey, so the limit still follows the network. The guide route must use the same function for its count and its insert, which it does today through one variable. lib/account-tracking/suspended-routes.test.ts:32 mocks the helper module with only resolveRateLimitActorKey; its guide test is refused before the hash is made, so it should still pass, but add hashClientIp to the mock if that changes. A missing salt would make the contact form fail, so confirm the setting or catch the error.
- Duplicate of: none

### PRIV-01-04
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes
- Reason: Section 6 has no entry for messages, and the only deletes for guide_question_submissions and beam_learning_requests are the single-row admin actions (app/admin/signal-guide/actions.ts:313, app/admin/beam/actions.ts:100). No migration schedules a database job or defines a cleanup function for these tables. The sentence that hashes "expire with their window" is wrong for guide submissions, BEAM help requests, guest Signal Scout rounds and Would You Rather votes (actor_key, migration 0227:73-80). The review missed one more: signal_scout_activity_counters keeps "ip:" plus the hash (migration 0131) and no prune for it was found.
- Fix check: safe with this change: correcting the text needs no database change and can ship first. The prune needs a period chosen by the owner. guide_question_submissions has only the states pending, accepted and denied, so an answered contact message may still say pending, and "resolved only" would leave it in place. The site shows a count of would_you_rather_votes, so clear the actor_key value and never delete the rows; a delete would also lower the vote totals through the trigger.
- Duplicate of: none (overlaps PRIV-01-07 on contact messages)

### PRIV-01-05
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes
- Reason: deriveDisplayName (lib/user-identity.ts:81-97) uses the display name, then first name and last initial, then a masked email start, then a generic label. Both leaderboards call it with "public" and return a signed photo link. The word leaderboard does not appear on /privacy, and only the Display name field has the hint "Shown publicly". Long Shot boards always need a sign-in (lib/long-shot/route-helpers.ts:64), while Signal Scout's sign-in rule is an admin switch.
- Fix check: safe as proposed. Do not write that only members can see the boards, because the Signal Scout switch can be turned off. The Field component already ties its hint to the input with aria-describedby, so the name hints should use that prop. The photo control is a separate component (avatar-uploader.tsx) and needs its own tied hint.
- Duplicate of: none

### PRIV-01-06
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes
- Reason: ImageWithFallback renders a plain img element with the sleepercdn.com address, and the file comment says next/image is avoided on purpose. The content security policy lists sleepercdn.com as an image source for the browser. So "your browser does not contact them directly" and "they do not know who is browsing our site" are not true of Sleeper. The words "for this content" could be read as covering only data, but the last clause has no such limit. A saved Sleeper username is also sent to Sleeper, against "We do not send them anything about you".
- Fix check: safe with this change: give Sleeper its own list entry and leave the existing sentence for KeepTradeCut, FantasyCalc, DynastyProcess and the odds providers. No browser request to those was found in the image host search or the content security policy. Text only.
- Duplicate of: none

### PRIV-01-07
- Verdict: NEEDS OWNER INPUT
- Severity after review: Medium
- Location correct: yes
- Reason: The code facts hold. No deleteUser call exists in app, lib, components or scripts, photo removal is only in the member's own form, and signal_check_analyses.user_id is "on delete set null" while the row keeps sleeper_context. Section 6 does not say that saved trade checks stay. Whether the photo is really left behind depends on what the owner does by hand and on Supabase, and neither can be seen in the code. The questions for the owner are: when someone asks for their account to be deleted, do you already remove their photo and their contact messages by hand? And should their saved trade checks be deleted, which breaks any link they shared, or kept without their account id and named in the policy?
- Fix check: safe with this change: if trade checks are kept, also clear sleeper_context on them, since it is private import detail and the share page and picture read only public_payload. If they are deleted, a Trade Review can no longer be ordered from that link (lib/commerce/context.ts:39-54). No foreign key to signal_check_analyses was found in the migrations. The photo folder is named by the account id, so remove the photo before or together with the login while that id is still known.
- Duplicate of: none (overlaps PRIV-01-04 on contact messages)

### PRIV-01-08
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes
- Reason: app/login/page.tsx and login-form.tsx have no link to either document, and Terms section 1 relies on "By creating an account you confirm". components/contact-panel.tsx and components/signal-guide have none either. One correction: /contact does link the policy outside the footer, in an answer about deleting an account (app/contact/page.tsx:181), so that page is not without a link, only the form is. The login gap is the part that carries the severity.
- Fix check: safe as proposed. Place the line inside LoginForm above the provider buttons, so it is read before all three ways to sign up. app/login/actions.test.ts reads the form's source and checks the order of the sign-up calls, which added text does not touch. ContactPanel is shared by About, the author page and /contact, so one link there covers all three. Use wording for people who already have an account too, since the form serves both.
- Duplicate of: none

### PRIV-01-09
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Migration 0028 dropped email_digest_enabled and favorite_players, and the current user_preferences type has neither. No digest sender was found in lib/email or the cron routes, and My Beacon lists "Weekly digest" under coming soon. The same migration dropped the account theme column, and the day or night choice is now only the ffb-edition cookie, so "theme" as a stored account preference at lines 159-161 is out of date as well.
- Fix check: safe as proposed. Remove it in all five places together (lines 159-161, 512-515, 573-574, 733-736 and 746). Keep the rest of the Resend entry. The /login page description also promises that you can "follow players" (app/login/page.tsx:10 and 15), which is the same missing feature and should change with it.
- Duplicate of: none

### PRIV-01-10
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Migrations 0101, 0173, 0175, 0219 and 0279 each have a user_id tied to the account, and the user_preferences type has first_name, last_name and bio. None of these is named in the Preferences, Content you post or Ranking boards blocks. The header comment of the page says it describes what the code really stores, so the gap is against the page's own rule.
- Fix check: safe as proposed. Use the names readers see: bookmarks, Draft Tracker boards, Trade Ideas you saved or declined, and saved Signal Check trades. Keep saved trades apart from the rest, because the other tables are deleted with the account and that one is not.
- Duplicate of: none

### PRIV-01-11
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, with an addition: the check runs on the home page, the tools, the guides, the rankings and other pages too, not only /about
- Reason: fetchGuildMembership (lib/discord-membership.ts:76-116) sends the member's Discord id to the Discord members address and keeps a definite answer in memory for 24 hours. It runs only when a Discord identity is linked. The policy says Discord is involved "only when you choose to sign in" plus poll activity, and that no Discord server is accessed.
- Fix check: safe as proposed. The new wording must keep the promise about message content: the site checks only whether the person is a member of the FF Beacon server. The phrase "only when you choose to sign in with one of them" in section 3 needs the same correction.
- Duplicate of: none

### PRIV-01-12
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: loadRelayTeams names every roster by its Sleeper username, and its comment says the feature "NAMES PEOPLE on purpose". matchup-writeup.ts:126 does the same, and migration 0234 says the stored message names managers in a private league. The policy mentions only visibility "inside our product". Whether posting is switched on now could not be seen, so the sentence should be written as something that happens for chosen leagues.
- Fix check: safe with this change: say "for leagues we pick as community leagues", and mention that we keep a copy of each post, since league_relay_posts stores it. A promise to leave a league out on request is a commitment by the owner, so get a yes before printing it. Without that, give the contact address only.
- Duplicate of: none

### PRIV-01-13
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Lines 309-316 give one lifetime, five minutes, and do not name the theme, guest ranking board, password reset or sign-up cookies. The lifetimes quoted in the finding match the constants in the code. Two corrections: the sign-up cookie holds a code made from the email address only for an email link, and the account id for a password sign-up. The review also missed ff_oauth_return, set for 10 minutes when a sign-in provider is linked (app/my-beacon/account/identity-manager.tsx:102).
- Fix check: safe with this change: include ff_oauth_return, and describe the sign-up cookie for both cases. Give the purpose of each cookie before its technical name, or leave the names out, so the list reads well aloud. Supabase sets its own sign-in cookie lifetime, so do not state a figure for it without checking.
- Duplicate of: none

### PRIV-01-14
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Terms line 390 says the site is paid for "by advertising", and the AdSense entry says it "serves the ads" and that "We receive aggregate reporting". The Editorial Policy says advertising "would be another source if it runs". The only AdSense item in the code is the ownership tag at app/layout.tsx:80, and the script source list in lib/security-headers.ts has no ad host. Most of the privacy section is already conditional ("Any ads", "When an ad is shown"), so only a few phrases disagree.
- Fix check: safe with this change: besides the Terms and the AdSense entry, line 330 also states it as fact ("advertising is how the hosting bill gets paid"). Change that clause only, and keep every sentence on third-party cookies and opting out, which the file comment says Google requires. When ads start, all of these have to change back together.
- Duplicate of: none

### PRIV-01-15
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The version for when the assistant is on has no time limit, and the other has "180 days" typed in. The nightly prune uses beamSettings.logging.retentionDays, which lib/beam/settings.ts:118 allows from 7 to 1,095, with 180 as the default. Saving the BEAM settings already refreshes /privacy (app/admin/beam/actions.ts:56), so a printed value would stay current.
- Fix check: safe with this change: read it with loadBeamSettingsFresh, which reports a failed read. loadBeamSettings hides a failure by returning the default, and would print a wrong number with no warning. On a failed read leave the number out. lib/legal/membership-facts.test.ts:12 mocks lib/beam/enabled with one function and gives an empty database client, so a new export there has to be added to the mock.
- Duplicate of: none

### PRIV-01-16
- Verdict: NEEDS OWNER INPUT
- Severity after review: Suggestion
- Location correct: yes
- Reason: Both promises are on the pages, and a search of app, lib and components found no notice about policy or terms changes. Git shows eight commits touching the two files on December 23 and 24, 2026. Whether those changes were announced another way cannot be seen in the code, though the promise names the homepage or an in-app notice. The question for the owner is: when the policy or the terms change in a way that matters, do you want a short notice on the site, or should the pages promise only what you do now, which is changing the date at the top?
- Fix check: safe with this change: do not promise an email to account holders unless the owner agrees to send one, because no such mailing was found. If a notice is built, put it in the normal reading order as plain text with a link and a dismiss button, and do not move focus to it. Terms section 16 treats continued use as acceptance, so change both pages together.
- Duplicate of: none

Not checked
- The live pages. The one GET to /privacy answered 429 and was not repeated.
- Whether the salt settings exist in production. The client error route and the guest limits already depend on one, but the setting itself was not read.
- Saved admin settings: BEAM on or off and its retention, League Relay, and the leaderboard switches.
- What the owner does by hand when an account is deleted, and what Supabase does with stored photos when a login is removed.
- Jobs or announcements set up outside the repository.
- Any row counts or stored data. No database was queried.
