Covered: the text of /privacy, /terms, /editorial-policy, /about and /contact plus lib/legal, the footer that links them, and a code trace of what the site really stores, sets as cookies and sends to other companies. All findings are from reading code; no database was queried.

Confirmed in order, so no finding: all five pages exist and are linked from the shared footer (lib/site.ts:599-608, rendered for every normal page at app/layout.tsx:277). Browser error reports match the policy, including the 90 day delete (lib/client-errors/prune.ts:8). The 90 day sign-in log matches (lib/account-tracking/store.ts:39). Google Analytics, Vercel Speed Insights, Stripe, Resend, Google sign-in, Discord sign-in and Anthropic are all named on /privacy.

### PRIV-01-01
- Category: Privacy and trust
- Severity: High
- Title: The policy says IP addresses are never stored, but one tool stores them as they are
- What is wrong: The Privacy Policy says the site stores a scrambled version of an IP address, "not the address". On The Clock, the live draft tool, saves the plain address to limit how often it can be used, and in one table saves it joined to the Sleeper username that was looked up. The policy also says signed-in people are limited by account, but these limits use the address even though the tool needs an account. A visitor is told something about their data that is not true.
- Location: app/privacy/page.tsx:375-381 (/privacy); lib/on-the-clock/cache.ts:94-105 and 118-134; app/api/on-the-clock/leagues/route.ts:157-164; app/api/on-the-clock/draft/route.ts:87; app/api/on-the-clock/draft/snapshot/route.ts:97; app/api/on-the-clock/draft/sync/route.ts:120; app/api/on-the-clock/pulse/route.ts:111; app/api/on-the-clock/transactions/route.ts:105
- Evidence: getTrustedClientIp (lib/client-ip.ts:27) returns the plain address and it is passed unhashed. supabase/migrations/0135_on_the_clock_ip_budget.sql:63 writes it to on_the_clock_ip_budget.ip_key. supabase/migrations/0111_try_claim_on_the_clock_lookup.sql:23-27 writes "address:username" to on_the_clock_lookup_attempts.key. Rows are pruned nightly once older than 24 hours (app/api/cron/recalculate-derived/route.ts:153). Separately, the sign-in system keeps an address per session, which the account page shows (app/my-beacon/account/sessions-list.tsx:78-80); the policy does not mention that either.
- How checked: code trace only
- Proposed fix: Pass the address through the salted hash helper already in lib/rate-limit-actor.ts before every one of these calls. Add one sentence to the policy saying the sign-in provider keeps the address of each active session.
- What the fix could break: Current limit counters restart once at deploy. The helper refuses to run in production without its salt setting, so confirm the setting is present. One test expects the plain address (app/api/on-the-clock/leagues/league-card-characterization.test.ts:444-448) and would need to follow the change.
- Needs database change: no
- Effort: small
- Confidence: high, the value is followed from the request header to the insert statement

### PRIV-01-02
- Category: Privacy and trust
- Severity: High
- Title: The policy says the site never receives or stores a password, but it has password accounts
- What is wrong: The Privacy Policy lists Google, Discord and perhaps an email link as ways to sign in, then says "We do not receive or store your password". The login page also lets people create an account with a password, sign in with it, reset it and change it. The reset and change forms send the new password through the site's own server, and the sign-in provider keeps it for the site. People who made a password account are told the opposite of what happens.
- Location: app/privacy/page.tsx:137-141 (/privacy); app/terms/page.tsx:157-162 (/terms, which also leaves passwords out); app/login/login-form.tsx:263 and 283; app/reset-password/actions.ts:131-133; app/my-beacon/account/actions.ts:126 and 136
- Evidence: signInWithPassword and signUp calls in the login form, a "Use a password instead" button on /login, and server actions that take the new password as an argument.
- How checked: code trace only
- Proposed fix: Say that an account can use a password, that Supabase, our sign-in provider, stores it in protected form, and that the site does not keep a copy in its own tables. Add password sign-in to section 2 of the Terms.
- What the fix could break: Nothing in code. Text change only.
- Needs database change: no
- Effort: small
- Confidence: high, both the text and the password code are present in the current files

### PRIV-01-03
- Category: Privacy and trust
- Severity: Medium
- Title: Two forms scramble IP addresses without the secret the policy promises
- What is wrong: The policy promises a "salted" hash that "cannot be reversed back to an IP". The guide and contact form, and the wrong-format report form, scramble the address with no secret added. There are few enough IPv4 addresses that anyone holding the stored value could try them all and find the original. The contact form keeps that value beside the sender's name, email and message.
- Location: app/privacy/page.tsx:375-381 (/privacy); app/api/guide/submit/route.ts:42-44 and 150; app/api/on-the-clock/report-format/route.ts:38-40
- Evidence: Both use createHash("sha256").update(getTrustedClientIp(req)) with nothing else mixed in. The first result is stored in guide_question_submissions.ip_hash; the second is the rate limit key.
- How checked: code trace only
- Proposed fix: Use the salted helper in lib/rate-limit-actor.ts in both routes. Consider clearing the old unsalted values in guide_question_submissions, which are only needed for a 10 minute window.
- What the fix could break: The limits restart once. If the salt setting were missing in production the helper throws, and the contact form would fail, so confirm it first.
- Needs database change: no (clearing old values would be an optional one-time data update)
- Effort: small
- Confidence: high, the hashing lines are explicit

### PRIV-01-04
- Category: Privacy and trust
- Severity: Medium
- Title: Contact messages and some IP hashes are kept with no end date, and the policy does not say so
- What is wrong: The section on how long things are kept says nothing about messages sent through the contact and guide forms or the BEAM help form, which can hold a name, email and free text. No job deletes them. The same section says rate-limit hashes are "short-lived, and expire with their window", but hashes are also saved for good on contact messages, on guest Signal Scout rounds and on Would You Rather votes. Someone asking what is held about them would get an incomplete answer.
- Location: app/privacy/page.tsx:178-186 and 654-725, especially 704-706 (/privacy); app/api/guide/submit/route.ts:142-153; app/api/beam/learn/route.ts:210-222; lib/signal-scout/round-engine.ts:845; supabase/migrations/0227_would_you_rather_review_fixes.sql:73-80
- Evidence: The nightly cleanup (app/api/cron/recalculate-derived/route.ts:148-215) covers only the rate limit ledgers, the On The Clock cache, the BEAM question log and one league table. A search of app, lib and migrations found no timed delete for guide_question_submissions, beam_learning_requests, signal_scout_rounds or would_you_rather_votes; the only deletes for the first two are single-row admin actions. On account deletion the two message tables only lose the account link (supabase/migrations/0079:53 and 0197:43), so the name and email stay. WF10 reports the message part too.
- How checked: code trace only
- Proposed fix: Choose a period for messages, state it in section 6, and add a prune to an existing housekeeping job. Correct the hash sentence, or clear the saved hashes once the day they protect has passed.
- What the fix could break: A prune could remove a message the owner still needs, so limit it to resolved ones. Clearing vote hashes would let a guest who drops their cookie earn free votes again.
- Needs database change: yes
- Effort: medium
- Confidence: high on the code, a job set up by hand in a dashboard would not be visible here

### PRIV-01-05
- Category: Privacy and trust
- Severity: Medium
- Title: Names and photos appear on game leaderboards without the policy saying so
- What is wrong: Players on the Signal Scout and Long Shot leaderboards are shown to other members by display name, or else by first name and last initial, or else by the first two characters of their email. Their profile photo is shown too. The Privacy Policy never mentions leaderboards. The profile form says only the display name is "Shown publicly", so someone who fills in just their real first and last name is not warned.
- Location: app/privacy/page.tsx:143-162 and 178-186 (/privacy); lib/user-identity.ts:79-96 and 183-201; lib/signal-scout/leaderboards.ts:231; lib/long-shot/leaderboards.ts:154; app/my-beacon/profile/profile-form.tsx:98 (/my-beacon/profile)
- Evidence: Both leaderboards call resolveUserIdentities with the "public" setting, which returns the name in that order plus a signed photo link. The code default for Signal Scout requires sign-in to view the boards (lib/signal-scout/default-settings.ts:50).
- How checked: code trace only
- Proposed fix: Add a short "Game leaderboards" paragraph to section 1 listing what is shown and in what order, and add a matching hint beside the first name, last name and photo fields.
- What the fix could break: Nothing. Text only.
- Needs database change: no
- Effort: small
- Confidence: high on the code path, the live leaderboard settings were not read

### PRIV-01-06
- Category: Privacy and trust
- Severity: Medium
- Title: The policy says your browser never contacts Sleeper, but it loads pictures straight from Sleeper
- What is wrong: The policy says of Sleeper and the other data sources that "your browser does not contact them directly for this content", that nothing about you is sent, and that they do not know who is browsing. Player photos, team logos and Sleeper avatars are loaded by the visitor's browser from Sleeper's own image server. Sleeper therefore receives the visitor's IP address, browser details and the fact that they are on FF Beacon. The site also sends Sleeper any username a visitor types in, which may be their own.
- Location: app/privacy/page.tsx:600-609 (/privacy); components/player-headshot.tsx:27 and 58; components/nfl-team-logo.tsx:28; components/player-profile/player-portrait.tsx:16; components/image-with-fallback.tsx:56; lib/sleeper-avatar-url.ts:19
- Evidence: A plain img element is given a sleepercdn.com address, with no image proxy in between. The referrer rule (lib/security-headers.ts:44) sends the site's address with each request.
- How checked: code trace only
- Proposed fix: Correct the paragraph: pictures come directly from Sleeper's image server, which sees what any website sees, and a username you enter is sent to Sleeper to look it up.
- What the fix could break: Nothing if only the text changes. Routing pictures through the site instead would add cost and load, and is not needed.
- Needs database change: no
- Effort: small
- Confidence: high, the address is built and rendered directly in the page

### PRIV-01-07
- Category: Privacy and trust
- Severity: Medium
- Title: Account deletion does not cover the profile photo or saved trade links
- What is wrong: The policy says account and preference data is deleted when you ask. There is no deletion tool in the code, so it is a manual job, and removing the login does not clear everything. No code removes the uploaded profile photo at that point. Saved trade checks stay in the database without the account id, and the policy and Terms do not list them among the things that remain.
- Location: app/privacy/page.tsx:658-682 and 747-753 (/privacy); app/terms/page.tsx:714-723 (/terms); app/my-beacon/profile/avatar-uploader.tsx:42-61; supabase/migrations/0101_signal_check_analyses.sql:33 and 63
- Evidence: A search for deleteUser in app, lib, components and scripts found nothing. Photo removal exists only in the member's own upload form. signal_check_analyses.user_id is "on delete set null", and that table also holds a private Sleeper import context. WF07 also reports the missing tool and the photo.
- How checked: code trace only
- Proposed fix: Write a short deletion checklist for the owner covering the login, the photo folder, contact messages and saved trade checks. Then either delete saved trade checks as part of it or say in section 6 that they stay without the account id.
- What the fix could break: Deleting saved trade checks breaks any trade link the person already shared. The checklist itself breaks nothing.
- Needs database change: no
- Effort: small
- Confidence: medium, the code is clear but the owner may already follow manual steps that are not in the repo

### PRIV-01-08
- Category: Privacy and trust
- Severity: Medium
- Title: The sign-up page never points to the Terms or the Privacy Policy
- What is wrong: The Terms say that by creating an account a person confirms they are old enough and that their details are accurate. The login page, where accounts are made, has no sentence or link about either document. The only links are in the footer. The contact and guide forms, which ask for a name and email, have none either. People are held to terms they were not shown at the moment it mattered.
- Location: app/login/login-form.tsx:340-470 (/login); components/contact-panel.tsx (/contact and /about); app/terms/page.tsx:143-149 (/terms)
- Evidence: A search for "Terms" and "Privacy" in app/login, components/contact-panel.tsx and components/signal-guide returned no matches. The donation and checkout forms do link the Terms (components/donate/donate-form.tsx:437, components/membership/checkout-form.tsx:454).
- How checked: code trace only
- Proposed fix: Add one line of real text with two links above the sign-in buttons on /login, and a privacy link near the send button on the contact form.
- What the fix could break: Very little. Place it before the buttons so a screen reader user hears it first, and keep the links at least 44 pixels tall.
- Needs database change: no
- Effort: small
- Confidence: high, the absence was checked by search and by reading the form

### PRIV-01-09
- Category: Privacy and trust
- Severity: Low
- Title: The policy describes an email digest and favorite players that do not exist
- What is wrong: The policy says the site stores favorite players and an email digest opt-in, sends digest emails, and lets you change the opt-in from your dashboard or unsubscribe from a link in the message. None of that is built. A reader looking for the setting will not find it.
- Location: app/privacy/page.tsx:159-161, 512-515, 573-574, 733-736 and 746 (/privacy); app/my-beacon/page.tsx:132-135 (/my-beacon)
- Evidence: Migration 0028 dropped both columns, with the notes "no digest pipeline" and "no follow feature" (supabase/migrations/0028_user_preferences_slim_and_sleeper_settings.sql:11-12 and 47-48). My Beacon lists "Weekly digest" as coming soon. The current user_preferences columns include neither (lib/database.types.ts:9482-9497).
- How checked: code trace only
- Proposed fix: Remove the digest and favorite players wording until the features exist.
- What the fix could break: Nothing. Put the digest wording back when that feature ships.
- Needs database change: no
- Effort: small
- Confidence: high, the columns were dropped and no sender exists

### PRIV-01-10
- Category: Privacy and trust
- Severity: Low
- Title: Several saved profile and account items are missing from the policy
- What is wrong: The policy presents a specific list of what is stored for an account, but leaves out things the site keeps: first and last name and a bio typed into the profile, bookmarked pages, draft tracker boards, saved and declined trade ideas, and saved trade checks. None is alarming, but the page promises to describe what the code really does.
- Location: app/privacy/page.tsx:155-186 (/privacy); app/my-beacon/profile/page.tsx:27; supabase/migrations/0279_user_bookmarks.sql:31; supabase/migrations/0219_user_draft_trackers.sql:39; supabase/migrations/0173_trade_suggestion_declines.sql:45; supabase/migrations/0175_trade_suggestion_saves.sql:54; supabase/migrations/0101_signal_check_analyses.sql:29
- Evidence: Each table has a user_id column tied to the account, and the profile page reads first_name, last_name and bio.
- How checked: code trace only
- Proposed fix: Add these to the "Preferences and product data" paragraph.
- What the fix could break: Nothing. Text only.
- Needs database change: no
- Effort: small
- Confidence: high, the tables and columns are in the migrations and generated types

### PRIV-01-11
- Category: Privacy and trust
- Severity: Low
- Title: The site asks Discord whether a member is in its server, and the policy does not say so
- What is wrong: When someone with a linked Discord account opens certain pages, the site sends their Discord id to Discord to ask if they belong to the FF Beacon server. It uses the answer to hide the "Join our Discord" prompts. The policy says Discord receives only the sign-in and poll activity, and says the site does not access any Discord server.
- Location: app/privacy/page.tsx:149-153 and 579-585 (/privacy); lib/discord-membership.ts:76-116; app/about/page.tsx:129 (/about)
- Evidence: A request to the Discord members address with the member's Discord id, with the answer held in memory for 24 hours (line 45).
- How checked: code trace only
- Proposed fix: Add one sentence describing this check, and reword "any Discord server" to "any other Discord server".
- What the fix could break: Nothing. Text only.
- Needs database change: no
- Effort: small
- Confidence: high, the request is explicit in the code

### PRIV-01-12
- Category: Privacy and trust
- Severity: Low
- Title: League activity can be posted to Discord with managers named, and the policy does not mention it
- What is wrong: For leagues the owner picks as community leagues, the site writes up trades, waiver claims and matchups and posts them in Discord using each manager's Sleeper username. The policy says league data stays visible to other members of the same league inside the product. A manager in one of those leagues would not learn from the policy that their moves can appear in a Discord channel.
- Location: app/privacy/page.tsx:188-199 and 584 (/privacy); lib/league-relay/load.ts:78-112; lib/league-relay/matchup-writeup.ts:126; app/api/cron/league-relay/route.ts
- Evidence: The writeups name managers by username, and the table notes say the stored message "names managers in a private league" (supabase/migrations/0234_league_relay.sql:47-49).
- How checked: code trace only
- Proposed fix: Add a sentence to the Sleeper league data block and to the Discord entry, including how to ask for a league to be left out.
- What the fix could break: Nothing. Text only.
- Needs database change: no
- Effort: small
- Confidence: medium, the code does this but whether the feature is switched on now was not checked

### PRIV-01-13
- Category: Privacy and trust
- Severity: Low
- Title: The cookie section leaves out some cookies and gives no lifetimes for the site's own
- What is wrong: The policy describes the site's cookies in general terms and gives a lifetime for only one of them. It does not mention the day or night theme cookie, the guest ranking board cookie, the short-lived password reset cookies, or the sign-up cookie that carries a code made from the email address. A visitor cannot tell how long each one stays.
- Location: app/privacy/page.tsx:306-324 (/privacy); lib/edition.ts:19-22; lib/preferences.ts:42-44; lib/ranking-boards/guest.ts:23-28; lib/signal-scout/route-helpers.ts:56-57; lib/would-you-rather/identity.ts:47-48; lib/password-reset.ts:28-45; app/login/signup-signals.ts:32-40 and 77-81
- Evidence: Lifetimes in code: theme, format, source and the two game guest cookies 1 year; guest ranking board 30 days; sign-up signals 1 day; password reset 1 hour and 15 minutes.
- How checked: code trace only
- Proposed fix: Replace the paragraph with a plain list: what each cookie is for and how long it lasts.
- What the fix could break: Nothing. Text only.
- Needs database change: no
- Effort: small
- Confidence: high, names and lifetimes are constants in the code

### PRIV-01-14
- Category: Privacy and trust
- Severity: Low
- Title: The pages disagree about whether the site runs ads
- What is wrong: The Terms say the site is paid for "by advertising", and the Privacy Policy lists Google AdSense as the company "which serves the ads" and from which "we receive aggregate reporting". The Editorial Policy says advertising "would be another source if it runs". No ad code exists in the site today, so the first two describe something that is not happening.
- Location: app/terms/page.tsx:389-391 (/terms); app/privacy/page.tsx:326-364, 516-521 and 586-593 (/privacy); app/editorial-policy/page.tsx:130-139 (/editorial-policy)
- Evidence: A search of app, lib, components and public for the AdSense script names found no ad script or ad slot, only the ownership tag at app/layout.tsx:80 and comments.
- How checked: code trace only
- Proposed fix: Use the Editorial Policy's conditional wording in the Terms and the AdSense entry. Keep the full Advertising section, since the code notes at app/privacy/page.tsx:50-58 say Google requires it for the application.
- What the fix could break: Weakening the Advertising section could hurt an AdSense review, so change only the present-tense claims.
- Needs database change: no
- Effort: small
- Confidence: high, no ad code was found in the site

### PRIV-01-15
- Category: Privacy and trust
- Severity: Low
- Title: How long assistant questions are kept is missing when the assistant is on, and fixed at 180 days when off
- What is wrong: The policy has two versions of the BEAM paragraph. The one shown while the assistant is offered gives no time limit for logged questions. The one shown while it is off says 180 days, but an admin can set that period anywhere from 7 to 1,095 days, so the page can become wrong without anyone noticing.
- Location: app/privacy/page.tsx:217-237 (/privacy); lib/beam/settings.ts:118; app/api/cron/recalculate-derived/route.ts:207-211
- Evidence: 180 is typed into the page. The cleanup uses the saved setting, whose default is 180 (lib/beam/default-settings.ts:129).
- How checked: code trace only
- Proposed fix: Read the saved retention setting and print it in both versions, the way the sign-in log period already is.
- What the fix could break: Little. The page would need a safe fallback wording if the setting cannot be read.
- Needs database change: no
- Effort: small
- Confidence: high on the code, the current saved value was not read

### PRIV-01-16
- Category: Privacy and trust
- Severity: Suggestion
- Title: The promise to announce policy changes on the site has nothing behind it
- What is wrong: Both the Privacy Policy and the Terms say material changes will be shown on the homepage or in an in-app notice before they take effect. No such notice was found in the code. Both pages were changed several times on December 23 and 24, 2026, including new sections on memberships and error reports.
- Location: app/privacy/page.tsx:817-822 (/privacy); app/terms/page.tsx:835-841 (/terms)
- Evidence: A search of app and components for notice wording about policy or terms changes matched only the two promises. Git history lists eight commits touching the two files on those two days.
- How checked: code trace only
- Proposed fix: Either add a small dismissible notice that links to the changed page, or reword the promise to match what is done, such as an email to account holders.
- What the fix could break: A notice needs correct focus and announcement behavior for screen readers. Rewording breaks nothing.
- Needs database change: no
- Effort: small
- Confidence: medium, a notice could have been given another way, such as in Discord or by email

Not checked
- The live pages. A plain GET to https://ffbeacon.com/privacy answered 429, so the footer links and the BEAM paragraph shown today were confirmed in code only.
- Google Analytics property settings: the 14 month retention, Google signals off, and the removal of payment ids, sign-in codes and usernames from page addresses. No code in the site does that removal (components/google-analytics.tsx:33-40), so the claim rests on settings in the Google dashboard.
- Saved admin settings: whether BEAM, League Relay, the leaderboards and the Discord polls are on.
- Row counts and the age of stored data, since this pass had no database access.
- Whether the salt settings exist in production, and whether Supabase keeps or deletes stored photos when a login is removed.
- Provider side retention at Vercel, Supabase, Stripe and Resend, including the 30 day log figure in the policy.
- Whether the policy meets any particular law. This pass compared words with code and is not legal advice.
- The Beacon Plus wording in section 9 of the Terms was read but not checked rule by rule against the membership code.
