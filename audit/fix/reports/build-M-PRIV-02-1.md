Build report M-PRIV-02-1: issues 224, 225, 226, 227

Nothing was committed. Migration 0418 is written and NOT applied. No SQL that writes was run.
The delete routine has never been run against a real account.

DATABASE STEP
Migration 0418_account_deletions.sql, then regenerate types. See "Review fixes" at the end,
which also replaces the order of work, the refusals and the last-pass text below.


ISSUE 224: account delete routine

Scope decision to confirm in review
The brief, which the owner approved, says one admin-only routine for requests by email.
That is what was built. It is not a self-service button for members, and the privacy and
terms pages still say to email. A member cannot call it at all, for their own account or
any other.

Files
- lib/account-deletion/delete-account.ts (new) and its test
- app/admin/system/accounts/delete-actions.ts (new) and its test
- app/admin/system/accounts/[user_id]/delete/page.tsx and delete-account-form.tsx (new)
- app/admin/system/accounts/accounts-table.tsx: a "Delete account" link in each account's
  details, beside the suspend form
- app/privacy/page.tsx, app/terms/page.tsx

Order of work
1. requireAdmin.
2. Validate the id and the typed text.
3. Claim a rate limit slot (10 in 10 minutes, fails closed).
4. Read the account again on the server and compare the typed text with its own email
   address. An account with no address is confirmed with its id.
5. Refuse an admin account, a live renewal (pending, active, past_due), and a failed
   cancel still waiting for its retry. This is the rule of the trigger in migrations 0402
   and 0405, checked first so nothing is removed from an account that cannot go. The
   trigger still stands behind it.
6. Clear what no foreign key clears, photo files first, through the Storage API.
7. Delete the sign-in account.
8. Run step 6 once more for anything an open page wrote in between.
Any read that fails stops it with nothing changed. A step that fails in 6 or 7 leaves the
account in place, and running it again finishes. It is not one transaction, so a failure
there can leave part of the data already gone. The message says so.

Table by table (foreign keys read from the live database, read-only; key = what the
foreign key does when the account goes)

Deleted by the database when the account goes (cascade):
- account_login_events, account_signup_records
- user_preferences, user_bookmarks
- user_ranking_boards, with user_ranking_board_players
- ranking_builder_runs
- user_draft_trackers, with user_draft_tracker_picks
- long_shot_attempts (with long_shot_answers), long_shot_user_stats
- signal_scout_rounds (with guesses and round clues), signal_scout_daily_scores,
  signal_scout_user_stats
- would_you_rather_votes, votes
- trade_suggestion_saves, trade_suggestion_declines
- game_plan_choices, game_plan_personal_results
- league_bulk_sync_requests, league_sync_jobs
- manager_pulse_runs (with errors), manager_pulse_run_leagues
- membership_periods, membership_subscriptions, stripe_customers
- sleeper_account_limits, sleeper_account_resets
- coupons locked to the account (locked_user_id)
- the auth tables: identities, sessions, tokens, MFA, OAuth consents

Deleted by the routine:
- Storage user-avatars/<id>/, every file, subfolders included, then read again to confirm
- Storage order-files/orders/<order id>/ for this account's orders
- order_deliverables: the review. The policy already promised this.
- order_admin_snapshots: the copy of the Game Plan and its choices. Not a financial record,
  and the policy says Game Plan choices go with the account.
- guide_question_submissions: rows sent from the account, and rows with its confirmed email
  address. An unconfirmed address matches nothing.
- signal_check_analyses that were never shared: nobody can open them once the owner is gone
- league_sync_attempts, rate_limit_hits, signal_scout_activity_counters: rows keyed
  "user:<id>". rate_limit_hits was not in the brief; it holds the same key.

Kept, with the account id removed:
- orders, order_events, order_messages: financial record, per the policy. The order rows
  are never written by the routine; the foreign key empties user_id. Email text the admin
  sent about an order stays with it.
- membership_events: history, per the policy. One kind (a renewal with no record) stores
  the account id inside its data; the routine takes that key out.
- signal_check_analyses shared by link: the public page keeps working, no account id
- league_refresh_attempts: the league's cooldown row stays, triggered_by_user_id is emptied
- beam_queries, beam_learning_requests: left out by the owner's note. The foreign key
  empties the account id. A read-only count found 74 of 83 beam_queries rows with an account
  id and no email in beam_learning_requests. Both go when the BEAM tables are dropped.

Kept, holds nothing that names the account:
- payment_webhook_events, donation_receipts, client_error_reports (90 days)
- ranking_guest_boards (48 hours), on_the_clock limit tables (address hashes)
- would_you_rather_discord_votes: Discord id, never linked to an account
- community_rankings, long_shot_answer_tallies: totals; the first is rebuilt nightly
- leagues, rosters, league_users, manager_pulse_cache, manager_pulse_live_reports,
  manager_pulse_tendencies: public Sleeper data, keyed to a Sleeper id
- Stripe's own customer record: the policy says Stripe keeps it

Admin-only columns (updated_by, created_by, author_id, reviewed_by, resolved_by,
actor_user_id, sent_by, hidden_by, suspended_by, admin_user_id): set to null by the
foreign key, except beacon_custom_formats, which would be deleted. An admin account is
refused, so this does not come up unless a former admin is deleted.

New admin sentences: the page and form text is in the two new files under
app/admin/system/accounts/[user_id]/delete.


ISSUE 225: analytics choice

Design
- Signal used: the x-vercel-ip-country header Vercel puts on each request, plus the
  Sec-GPC request header and navigator.globalPrivacyControl in the browser.
- Starts off for: the 27 EU countries, EU territories with their own code, Iceland,
  Liechtenstein, Norway, the United Kingdom and Switzerland. The three EEA states go beyond
  the owner's words "EU, UK and Swiss"; they are under the same law and the privacy page
  already names the EEA. Jersey, Guernsey, the Isle of Man and Gibraltar are not included.
- Country missing, unknown (XX) or malformed: off. Local development therefore starts off.
- A choice made with the control beats region and Global Privacy Control.
- Script order: one inline script in head. It defines window.ffAnalyticsOn, then Google's
  consent default, and only then js and config. While off, the config is not sent, the
  library is not loaded, Google's ga-disable switch is on and trackEvent sends nothing, so
  there is not even a cookieless ping. Google's _ga cookies are removed, including for
  returning visitors who now start off.
- Server decision, not Google's region setting: that setting would still load the library
  and send cookieless pings. No page becomes dynamic because of this; the root layout
  already reads the edition cookie on every request, and no page is force-static.
- Only analytics_storage is set. Advertising consent is unchanged.
- The control: a native checkbox in the footer, which the root layout puts on every page.
  44 px target, visible focus, polite status line that is empty until a change.
- Persistence: cookie ffb-analytics (on or off) for one year. Safari drops cookies written
  by a script after seven days, so middleware sends the cookie back on each page load.

Files: lib/analytics-consent.ts, lib/analytics-consent-server.ts,
lib/analytics-choice-renewal.ts, components/analytics-control/analytics-control.tsx (new,
with tests), components/google-analytics.tsx (with a new test),
components/google-analytics-library.tsx, components/site-footer.tsx, app/layout.tsx,
middleware.ts, app/privacy/page.tsx, lib/analytics.ts

Shared file, to commit apart: in lib/analytics.ts only these two lines in trackEvent are
from this batch. The AUTH_EVENT_COOKIE comment change is the sign-in builder's.
    // The reader has analytics off (lib/analytics-consent.ts).
    if (window.ffAnalyticsOn && !window.ffAnalyticsOn()) return;
components/analytics-events.tsx was not touched by this batch.

New sentences in the footer
- "Analytics choices"
- "Allow Google Analytics"
- "It counts visits and page views, and it sets cookies. Your choice is saved in this browser."
- "What Google Analytics records"
- "Google Analytics is on."
- "Google Analytics is off. Its cookies are removed from this browser."
- "Your browser did not save that choice. Check that it allows cookies."


ISSUE 226: names on leaderboards

- lib/user-identity.ts: the public name no longer uses the email address. With no display
  name and no first name it is the Scout label. The private (admin) branch is unchanged.
  maskEmailLocalPart had no caller left and was removed with its tests.
- Three tests that expected a masked email were changed on purpose: lib/user-identity.test.ts
  (two cases), lib/signal-scout/leaderboards.test.ts and
  app/api/games/signal-scout/leaderboards/route.test.ts (one each).
- Names already in the leaderboard cache change when that short cache expires.
- app/my-beacon/profile/profile-form.tsx, through the Field hint prop:
  "Shown on game leaderboards if you have no display name."
  "Only its first letter is shown, after your first name, on game leaderboards if you have no
  display name."
  "Shown publicly, including on game leaderboards. This updates the display name on your
  account."
- app/my-beacon/profile/avatar-uploader.tsx, tied to the button and the file field:
  "Shown next to your name on game leaderboards."


ISSUE 227: who can see league data

Wording only. The removal line in the retention list was left as it is, because offering
removal to any league member is a wider promise the owner has not approved.


PRIVACY PAGE, new or changed sentences (effective date line unchanged)
- "The leaderboards for our games, Signal Scout and Long Shot, show your name and photo to
  other people, next to your scores. The name is your display name. If you have not set one,
  it is your first name and the first letter of your last name. If you have given no name
  either, it is a label made of the word Scout and four letters or numbers. We do not use any
  part of your email address there."
- "This data is already public on Sleeper. Anyone who has the link to a league here can open
  its overview, team rosters and transactions, signed in or not. The other pages of a league
  need an account, but that account does not have to belong to the league. The pictures made
  for sharing a league or a trade show the league's name and its managers' names to anyone who
  has the link, including managers who have never used FF Beacon."
- Cookies list: "to remember whether you allow Google Analytics"
- "You can turn Google Analytics on or off with the "Allow Google Analytics" checkbox at the
  bottom of every page. It starts off, and stays off until you turn it on, if you are in the
  European Economic Area, the United Kingdom or Switzerland, if we cannot tell which country
  you are in, or if your browser sends the Global Privacy Control signal. For everyone else it
  starts on. We work out the country from your connection when a page loads. While Google
  Analytics is off, its code is not loaded, nothing is sent to it, and any of its cookies
  already in your browser for this site are removed. Your choice is saved in a cookie in that
  browser, so it has to be made again in another browser or after you clear your cookies."
- "When it is on, Google Analytics sets cookies."
- "To stop Google Analytics on every site you visit, use Google's opt-out browser add-on. Our
  site works the same with it on or off."
- Legal basis: "Basis: where Google Analytics starts off, your consent, given by turning it on
  and withdrawn by turning it off. Everywhere else, our legitimate interest in improving the
  product. We do not show a cookie consent banner. The checkbox is at the bottom of every page,
  and the Analytics block in section 1 says where it starts off."
- "Account and preference data, including your photo, your ranking boards and your game
  history: while your account is active, and deleted when you ask us to delete the account."
- "Questions and messages you send through the guide and contact forms: until we delete them.
  When an account is deleted we delete the ones sent while signed in to it, and the ones sent
  with its confirmed email address."
- "Trades you saved in the Signal Check trade calculator: deleted with your account if you kept
  them private. A trade you shared by link stays at that link, and no longer carries your
  account id."
- Orders: "When we delete an account we also delete the review we wrote, with any files in it,
  and the copy of the Game Plan and its choices that we saved with the order."
- "Limits counted against your account are deleted with it."
- "Turn Google Analytics on or off with the checkbox at the bottom of any page."
- "If your browser sends the Global Privacy Control signal, Google Analytics stays off unless
  you turn it on yourself. We do not yet act on that signal for advertising; use the opt-out
  links above, and this page will say so when that changes."

TERMS PAGE, changed sentences
- "That does not remove league data we have already synced. It is public on Sleeper, and anyone
  who has the link to the league here can see it."
- "Deletion removes your account, your photo, your preferences, your voting history, your saved
  Game Plan choices, the messages you sent us through the guide and contact forms, any review
  we wrote for you and your membership, including any access that is left on it. Order and
  payment records stay, as the Privacy Policy explains."
- "Public Sleeper league data synced for a league stays on the Service after an account is
  deleted."


CHECKS
- npx tsc --noEmit: clean on the last run. An earlier run named app/actions/membership-manage.ts
  line 622, a file this batch did not touch.
- eslint on the changed files: no errors, no warnings. Two line-wrap edits to a sentence and a
  comment came after it.
- vitest: 78 files and 799 tests around the change passed, then the guard, naming and coverage
  tests (20 files, 160 tests). The full suite and the build were not run, per the rules.
- Local dev server, /terms: US starts on; Germany, no country, and US with Sec-GPC start off;
  Germany with a saved "on" stays on and the cookie is renewed for a year. In Chrome the
  checkbox was toggled on with the Space key: state, status line, cookie and focus were right,
  and the target measured 44 px. The test cookie was removed.
- NOT checked: a real screen reader; the live Google tag, which only renders in production
  (its script order is tested by running the real inline script); the delete page signed in as
  an admin; the delete routine against a real Supabase account.

NOTICED, NOT FIXED
- The privacy page says Global Privacy Control is not acted on for advertising. That is still
  true and is the owner's call.
- Emails already sent to the admin's inbox about a question are outside the site and are not
  removed by the routine.


REVIEW FIXES (findings 1 to 10 of review-M-PRIV-02-1.md, all applied)

Migration number: 0418, not 0417. Another builder's 0417_manager_pulse_paused_league.sql was
already in the folder.

1. Record. supabase/migrations/0418_account_deletions.sql: one row per deleted account, with
   the account id, admin id, state (started, finished, last_pass_failed), failed step, order
   ids and times. Service role only, no email, no name. It is written before anything is
   cleared; if it cannot be written, nothing is deleted. The order ids are emptied when the
   deletion finishes, so that kept orders are not tied to the old account id.
   Typing: the table is read and written through an untyped client in one helper (records() in
   lib/account-deletion/delete-account.ts), with its row type written by hand there. tsc
   passes before the types are regenerated. The donation dispute columns of 0413 are read the
   same way.
2. Last pass. Tried three times, then recorded as failed, with the step name and account id
   shown to the admin. The delete page and action now work for an account that is gone but has
   an unfinished record; the admin types the account id. The accounts page lists deletions
   that did not finish, including one that died part way. The pass also deletes private saved
   trades with no account. Confirmed first: a guest cannot save a private one
   (app/tools/trade-calculator/actions.ts refuses it, and the Sleeper import always has a
   signed-in account). There are none live. The header comment now says what the pass cannot
   find.
   Limit: a run from the record has no email address, so it cannot look for messages by
   address. The first pass and the three tries of the last pass do.
3. Renewal rule. Now the trigger's own: each renewal against its own cancel, order-only
   failures by origin order first and then the order's link, a failure tied to no renewal does
   not block. If the database refuses after the clearing, the admin gets the reason.
4. Open card page. An unpaid card order with a Stripe page refuses the deletion.
5. Terms date is December 25, 2026, the same as the privacy page.
6. Analytics off holds for the open page when the browser keeps no cookie.
7. With no Sec-Fetch-Dest header, a GET that accepts text/html counts as a page load.
8. Tests added: the delete form, readAnalyticsState, GoogleAnalyticsLibrary, and a text check
   of migration 0418.
9. The accounts page creates missing records when it opens, using the existing function, so
   every account is listed and has a Delete link. Older accounts are behind the existing
   "Also show" link. This is a database write when an admin opens the page.
10. Photo upload after deletion. Migration 0418 also changes account_is_active(), which the
   restrictive policies on photo uploads and the member tables already ask. It now answers no
   when the account does not exist. Same grants, same answer for every live account.

Disputes (coordinator's decision)
- Orders: refused while dispute_status is open. A dispute of the other Stripe mode is ignored.
- Donations: the ledger holds no account and no email, so an open dispute is matched by asking
  Stripe for the checkout's email and comparing it with the account's. Stripe is asked only
  while a donation dispute is open. If Stripe cannot answer, nothing is deleted. A donation
  paid with a different email address cannot be matched.

Files added or changed in this round
- supabase/migrations/0418_account_deletions.sql, lib/security/migration-0418.test.ts (new)
- lib/account-deletion/delete-account.ts and its test
- app/admin/system/accounts/page.tsx, delete-actions.test.ts, [user_id]/delete/page.tsx,
  delete-account-form.tsx, delete-account-form.test.tsx (new)
- lib/account-tracking/store.ts: one new function, createMissingRecords
- lib/analytics-consent.ts, lib/analytics-choice-renewal.ts and its test
- lib/analytics-consent-server.test.ts, components/google-analytics-library.test.tsx (new)
- components/analytics-control/analytics-control.tsx and its test,
  components/google-analytics.test.tsx
- app/privacy/page.tsx, app/terms/page.tsx (the two donation sentences were left alone)

Visitor sentences, new or changed
- Footer: "Google Analytics is off until you close or reload this page. Your browser did not
  save that choice. Check that it allows cookies."
- Footer, when turning it on did not take (unchanged): "Your browser did not save that choice.
  Check that it allows cookies."
- Privacy, analytics: "If your browser does not keep the cookie, turning it off lasts until you
  close or reload the page."
- Privacy, retention: "Deletion records: when we delete an account we keep a record that it
  happened, with no end date. It holds the date and time, the old account id, which admin did
  it, and whether every step finished. It holds no name and no email address. Until the deletion
  has finished it also lists the ids of the account's orders, so that we can remove what goes
  with them."
- Privacy, rights: "We also wait while a card dispute about one of your orders or donations is
  open, or while one of your orders can still be paid by card."
- Terms, termination: "We also wait to delete an account while a card dispute about one of its
  orders or donations is open, or while one of its orders can still be paid by card."
- Terms: "Effective December 25, 2026"

Admin sentences on the delete page and form
- "There is no account with that id."
- "This account is already deleted."
- "The account could not be read. Nothing was deleted. Try again."
- "The deletion could not be recorded, so nothing was deleted. Try again."
- "What you typed does not match this account. Nothing was deleted."
- "Admin accounts cannot be deleted here."
- "This account has a Beacon Plus renewal that is still on. Cancel it on the member's page, then
  delete the account."
- "A cancel of this account's Beacon Plus renewal failed at Stripe and is retried every hour.
  Delete the account after it succeeds."
- "An order on this account has an open card dispute. Wait until the dispute is closed, then
  delete the account."
- "A donation made with this account's email address has an open card dispute. Wait until the
  dispute is closed, then delete the account."
- "An order on this account has a card payment page that is still open, so it can still be paid.
  Cancel the order or wait until the page expires, then delete the account."
- "The account was not deleted because one step failed. Some of its data may already be gone. Run
  it again to finish."
- "The account was not deleted, but some of its data is already gone. It has a Beacon Plus renewal
  that is on. Cancel it on the member's page, then run this again to finish."
- "The account was not deleted, but some of its data is already gone. A cancel of its Beacon Plus
  renewal failed at Stripe and is retried every hour. Run this again after it succeeds."
- "The account (email or id) is deleted." and, when the last pass failed: "A last check for data
  written while it was being deleted did not finish. The step that failed: (step). The account id
  is (id). Reload this page to run the check again."
- Step names: photo, order files, reviews and Game Plan copies, messages, private saved trades,
  limits counted against the account, league refresh history, membership history, sign-in
  account, deletion record.
- What stays list: "A record of this deletion: when, by which admin, and the old account id"
- "Open the order"
- For an account that is gone: "This account is deleted", "Finish this deletion", "Account id",
  "Finished", "Started", "Step that failed", "Not recorded"
- "The account is gone. The last check, for data written while it was being deleted, did not
  finish. This runs it again. It cannot look for messages by email address, because the address is
  no longer on file."
- "Run the last check again", "Checking...", "Running the last check."

Admin sentences on the accounts page
- "Opening this page creates the record for every account that has none yet, from its sign-up date,
  sign-in method and email domain. Where it signed up from is not known and stays blank. The button
  does the same and also checks the email domains."
- "The missing records could not be created just now, so an account without one is not in the lists
  below. Reload the page to try again."
- "Deletions to finish"
- "These started and did not finish. Open one to run it again."
- "Started (time). Step that failed: (step, or not recorded)."
- "The deletions that did not finish could not be read. Reload the page to try again."

RELEASE STEPS, IN ORDER
1. Apply 0413_donation_money_events.sql (not live when checked). Without its columns the delete
   page cannot read the account and nothing can be deleted.
2. Apply 0418_account_deletions.sql. Safe with the old code running. If the number has moved on,
   renumber the file, the test that reads it and the comments that name 0418.
3. Confirm in pg_policies that account_deletions has only its service role policy, and that anon
   and authenticated can neither read nor write it.
4. Confirm that a signed-in member can still change a photo and a bookmark. This checks the
   changed account_is_active().
5. Regenerate lib/database.types.ts.
6. If the release is not on December 25, 2026, change the date on both the privacy and terms pages.
7. Deploy.

CHECK BY HAND
1. The five checks in the review, starting with one supervised deletion of a throwaway account.
   Afterward its account_deletions row should say finished, with no order ids.
2. Refusals: an order with an open dispute, and an unpaid order with its card page still open.
   Each should link to the order.
3. Reload the delete page after a deletion: it should say the account is deleted.
4. With a session token from before the deletion, a photo upload is refused.
5. Accounts page: every account is listed under "Also show", each with a Delete link.
6. In a browser that blocks cookies, turn analytics off: no more requests to Google on that page.

CHECKS RUN IN THIS ROUND
- npx tsc --noEmit: clean, no error in any file.
- eslint on the files above: clean.
- vitest, default reporter: 46 files, 640 tests, all passed. That covers this change's folders and
  the guard and naming tests.
- NOT done: the full suite, the build, a browser or screen reader pass on the new admin text,
  running migration 0418 anywhere, and the delete routine against a real account.


SECOND REVIEW FIXES (findings 1 to 7 of review-M-PRIV-02-1-second.md, all applied)

This section replaces what "Review fixes" says about finding 9, the donation check, the release
steps and the sentences below. Migration 0418 was not changed.

1. A disputed donation Stripe could not be asked about, and one with no email address, each
   refuse the deletion with a message of their own, on the page and in the action. A match with
   the account's address is reported first. Changed after this: see "Unmatched donation
   disputes" at the end. Only a failed check still refuses outright.
2. The write on page view is gone, with the function it used. lib/account-tracking/store.ts is
   back to what is committed. The existing button does the work.
3. Privacy and terms now name donations made with the account's email address. The two donation
   sentences of the other builder were not touched.
4. The later run skips a stored order that now has an owner, and stops if that cannot be read.
5. Orders are read again right before the account is deleted. A new order stops the run, and so
   does a known one that was opened for payment or disputed meanwhile. The next run picks it up.
6. An unpaid order whose card page belongs to the other Stripe mode no longer blocks.
7. The link to the member's page shows only for the two renewal reasons. The three donation
   reasons (now two) say where to look at Stripe. An order reason still links to the order.

Changed sentences
- Admin, new: "A donation has an open card dispute, and the check with Stripe of who made it could
  not be completed. Nothing was deleted. Try again."
- Admin, new: "To find it, open the Stripe dashboard and look under Disputes."
- Admin, new: "The record of this deletion or its orders could not be read, so nothing more was
  deleted. Try again."
- Admin, new step name: "orders changed during the deletion"
- Accounts page: "An account gets its record when it next signs in or opens a league page. An
  account with no record is not in the lists below, and has no Delete link there. The button
  creates the missing records, from the sign-up date, sign-in method and email domain. Where an
  account signed up from is not known and stays blank."
- Accounts page, removed: "Opening this page creates the record for every account..." and "The
  missing records could not be created just now..."
- Privacy: "We also wait while a card dispute is open about one of your orders or about a donation
  made with your account's email address, or while one of your orders can still be paid by card. We
  cannot match a donation made with a different email address to your account."
- Terms: "We also wait to delete an account while a card dispute is open about one of its orders or
  about a donation made with its email address, or while one of its orders can still be paid by
  card."

Release steps, in order
1. These fixes (done, not committed).
2. Apply 0413_donation_money_events.sql.
3. Apply 0418_account_deletions.sql, at a quiet moment. Confirm in pg_policies that
   account_deletions has one policy, for service_role.
4. Straight after, as a signed-in member, change a photo and add a bookmark. If either is refused,
   restore the account_is_active body from 0393.
5. Regenerate lib/database.types.ts.
6. Check the policy dates: privacy and terms both say December 25, 2026. Change both if the release
   is on another day.
7. Run the full gate.
8. Deploy.
9. Press "Create missing records" on the accounts page, then do one supervised deletion of a
   throwaway account, then the refusals listed under "Check by hand".

Checks
- npx tsc --noEmit: clean. eslint on the changed files: clean.
- vitest, default reporter: 39 files, 593 tests, all passed (this change's folders, guard and
  naming tests).
- The new tests were run with each fix taken out in turn (1, both cases; 4; 5; 6). They failed each
  time, and the fix was put back.
- NOT done: full suite, build, browser or screen reader pass. The routine was not run and Stripe was
  not called.
- The page changes in 2 and 7 have no test.

Unmatched donation disputes (last change to the second review fixes)
An open donation dispute that Stripe has no email address for no longer refuses the deletion. The
page shows a warning with its amount and dates, and the admin has to check a box. A dispute that
matches the account and a check that failed still refuse, whether or not the box was checked.
- The form sends the ids of the disputes it showed. The server checks again and accepts only those,
  so a dispute that opened after the page was loaded still refuses.
- NOT stored on the deletion record: 0418 has no column for it, and 0418 was not changed. The only
  trace is a server log line with the account id, admin id and donation ids, and logs expire.
- The warning is an alert and is also the description of the box. Submitting without the box moves
  focus to it and announces why. The button is not disabled; it does nothing until the box is checked.

Final sentences
- "Warning: an open donation dispute cannot be matched to any account." For more than one: "Warning:
  2 open donation disputes cannot be matched to any account."
- "A donation of $25 made on December 3, 2026, disputed on December 10, 2026." (example values)
- "Stripe has no email address to match, so this member may be the donor. Open the Stripe dashboard,
  look under Disputes, and check who made the donation."
- Box: "I have checked this dispute, and it does not belong to this member". For more than one: "I
  have checked these disputes, and none of them belongs to this member"
- "Check this box first. Nothing was deleted."
- "An open donation dispute cannot be matched to any account, and you have not confirmed that it is
  not this member's. Nothing was deleted. Reload this page to see the dispute and the box to check."
- "The disputes you confirmed could not be read. Reload this page."

Check by hand: the warning and the box with a screen reader.
Checks: tsc and eslint clean; vitest 39 files, 597 tests, all passed. New tests: unmatched without
the confirmation refuses, with it proceeds, a newer unmatched dispute refuses, matched and failed
checks refuse even when confirmed, and the form's warning, box, label and focus. No browser pass.
