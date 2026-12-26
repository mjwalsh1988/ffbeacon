Review M-PRIV-02-1 (security, privacy, accessibility): issues 224, 225, 226, 227

VERDICTS
- #224: not safe until findings 1 to 3 are fixed. No wrong-account path and no missed table were found. What is missing is a record of the deletion, a way to finish a failed last pass, and one refusal rule that differs from the database trigger.
- #225: safe to commit as built. Findings 6 to 8 are minor.
- #226: safe to commit as built.
- #227: safe to commit as built, with the terms date in finding 5.

HOW IT WAS CHECKED
- Code read, plus read-only selects on the live database. Nothing was written and the routine was not run.
- vitest on this change's folders: 38 files, 296 tests, all passed. eslint on its files: clean. The full gate was not run.
- Not checked in a browser or with a screen reader.
- The tests were read, not run against the old code. The ones covering clearing, refusals, script order and the four name expectations would fail without the fixes.

TEST BY HAND BEFORE RELEASE
1. One supervised run of the delete routine on a throwaway account that has: a photo, a guide message sent signed in, a message sent signed out from the same confirmed address, a private and a shared saved trade, a ranking board, a game score, a bookmark, and a delivered test order with a file. Afterward search every table in the builder's list for the old id, look in both storage buckets, open the shared trade link signed out, and check the leaderboard after two minutes.
2. The refusals: an admin account, a live renewal in Stripe test mode, a wrong email, the right email in different case.
3. The delete page with a screen reader: each refusal is heard once, and focus lands on the result.
4. In production: with analytics off, the network panel shows no request to googletagmanager.com or google-analytics.com and there is no _ga cookie. Turn it on and off without a reload. Repeat from an EU address and with Global Privacy Control on.
5. An emailed sign-in with a saved analytics choice. Both sets of cookies should survive.

OWNER DECISIONS
- Where the record of a deletion is kept, and whether it may hold the old account id (finding 1). A table needs a migration, which the brief did not expect.
- Iceland, Liechtenstein, Norway and visitors with an unknown country also start with analytics off. That goes past the owner's words. I agree with it.
- An open card dispute does not stop a deletion, and the deletion removes the written review, which may be evidence. Decide whether an open dispute should refuse or only warn.
- The answers typed on an order, contact details included, stay after deletion. The privacy page says so ("with what is recorded on them"). Confirm that is wanted.

FINDINGS

1. #224, should fix. lib/account-deletion/delete-account.ts:349-363 and app/admin/system/accounts/delete-actions.ts:38.
Nothing records that a deletion happened, who did it or when. The only log lines are errors, and they do not name the account.
Change: write a service-role-only row before the clearing starts (time, admin id, account id, state "started") and set it to "finished" or "last pass failed" at the end. No email and no name. If the row cannot be written, stop with nothing deleted. If the owner does not want a table, at least log the account id and admin id at start and end. Platform logs expire, so that is weaker.

2. #224, should fix. lib/account-deletion/delete-account.ts:357-363, delete-account-form.tsx (the "swept" sentence) and the delete page.
If the pass after the account is gone fails, it cannot be run again: the page answers 404 and the action answers "There is no account with that id." The admin is sent to a server log that names neither the account nor the step. The first pass did succeed, so what can be left is only what was written in between.
Two things that pass can never find, although the header comment says it catches them: a private saved trade and a guide message sent from another address. Their account id was already emptied by the foreign key.
Change:
- Retry the last pass a few times. If it still fails, return the step name and account id and show both.
- Let the routine run the clearing for an id whose account is gone, driven by the record in finding 1. That record then also needs the order ids, or the order files cannot be found.
- In the last pass also delete signal_check_analyses rows with no user_id and is_public false. There are none live today. First confirm guests cannot save a private one.
- Correct the comment for what remains.

3. #224, should fix. lib/account-deletion/delete-account.ts:150-160.
The rule for a failed cancel that names only its order is not the trigger's rule (live function membership_subscriptions_block_live_delete).
- Too loose: it compares the failure with the newest cancel of any renewal on the account. The trigger compares it with the cancel of the renewal that order belongs to. With two past renewals the check can pass, the data is cleared, and the trigger then refuses. The admin sees "one step failed. Run it again", and every rerun ends the same way until the hourly retry succeeds.
- Too strict: a failure whose order is linked to no renewal still refuses. The hourly job skips those (lib/membership/maintenance.ts, failedCancels), so "retried every hour" is untrue and the refusal can be permanent.
Change: for each renewal, match order-only failures through origin_order_id first, then orders.subscription_id, as the trigger does, and compare with that renewal's own cancel. Add tests for two renewals and for an unlinked order. Also give the trigger's two refusals their own message if deleteUser is refused after the clearing.
There are no renewals in the live table today, so nobody is affected yet.

4. #224, minor. app/admin/system/accounts/[user_id]/delete/page.tsx and load() in delete-account.ts.
Only paid, undelivered orders are warned about. An unpaid order with an open Stripe checkout can still be paid after the account is gone, and there is then no account to give it to.
Change: count open unpaid Stripe orders and warn, or refuse until they are canceled or expired.

5. #227 and #224, minor. app/terms/page.tsx:35-36.
The terms wording changed but the effective date still says December 24, 2026. The privacy page already says December 25.
Change: set the terms date to the release date, and check the privacy date matches it too.

6. #225, minor. lib/analytics-consent.ts:107-116.
If the browser will not keep the cookie, a reader who turns analytics off stays counted. The page tells them it was not saved, but the refusal should hold at least for the open page.
Change: keep an in-memory "off" that ffAnalyticsOn reads first, and say the choice lasts until the page is closed.

7. #225, minor. lib/analytics-choice-renewal.ts:17.
Older browsers send no Sec-Fetch-Dest header (Safari before 16.4), so the cookie is not renewed there and Safari's seven-day limit applies. An "off" choice would lapse to on outside the ask-first regions.
Change: when the header is absent, treat a GET whose Accept header includes text/html as a page load.

8. #224 and #225, minor. Missing tests.
- The delete form: focus on the result, focus back to the field on a refusal, no second submit while pending.
- readAnalyticsState: country header, Sec-GPC and the saved choice.
- GoogleAnalyticsLibrary: renders no script while off, and renders it after the reader turns it on.

9. #224, minor. The accounts list at /admin/system/accounts.
It lists accounts from account_signup_records (lib/account-tracking/store.ts:230-243), and 4 of the 175 live accounts have no record there, so they have no Delete link. The delete page itself works for them by address.
Change: run the existing backfill on that page before looking for an account, or say so on the page.

10. #224, minor, known limit. The storage rule user_avatars_insert_own checks only the token's account id, so an access token issued before the deletion can upload a photo until it expires. Look at the photo folder again a day after a deletion, or have the retry in finding 2 cover it.

LOOKED AND FOUND NOTHING WRONG

#224
- Every foreign key to auth.users was read live. All are cascade or set null, so none blocks a deletion, and the builder's list matches them.
- Tables of under about 3,000 rows were searched for any text, JSON or account-like uuid column holding a live account id. Text columns holding one were league_sync_attempts, rate_limit_hits, signal_scout_activity_counters, user_preferences.avatar_path and would_you_rather_votes.actor_key. The first three are cleared by the routine and the last two cascade. The one uuid column with no foreign key is league_refresh_attempts, which is cleared. Larger tables were judged by column name only, because the wider search timed out.
- Tables of under 60,000 rows were searched for a member's email address. Only guide_question_submissions holds one.
- No leftovers from past deletions in the "user:" rows, the refresh log or the photo folder.
- Orders, order events, order messages and membership history are kept, as the policy says. The routine never writes to orders. Donation records and payment events hold no name or email.
- BEAM tables: left out by the owner's note. The account id is emptied by the foreign key.
- Leaderboards: scores cascade, and names are cached for 60 seconds, so a deleted member drops off shortly after.
- Stripe: the customer record stays, and the page and policy both say so. A season renewal still waiting to start is not created once the order has no account.
- Wrong account: the id is validated, the account is re-read, and the typed email is compared on the server without regard to case. An account with no email needs its id (2 live accounts). An unconfirmed address does not match messages (9 live accounts).
- requireAdmin comes first in the action and before any read on the page. Validation comes before the rate limit, which fails closed. Error logs carry no email.
- Page: one h1, labeled field, help and error tied to it, errors in an alert with focus on the field, focus on the result. The deleted and kept lists match the code.
- Failure order: the account goes last, a failed step is reported, and a rerun is safe. Data can be gone while the account still signs in. The message says so and the header comment admits it.

#225
- The consent default, config and library are in the right order. While off, no config is queued, no library tag is rendered, trackEvent returns early and the sign-in event is dropped.
- The root layout already read a cookie on every request, and no force-static page was found, so no page becomes dynamic because of this.
- Country list: the 27 EU members, Iceland, Liechtenstein, Norway, the United Kingdom and Switzerland are all there. Unknown is off. Global Privacy Control is read from the header and from the browser. Elsewhere analytics still starts on.
- The checkbox is native, labeled, in a 44 px row, with the site's focus outline, and its status line is polite.
- Turning it off removes the _ga cookies on every parent domain and stops a library that is already loaded.
- Middleware: the change adds one cookie to the response on page loads only, with no read or network call. It cannot interfere with /auth/callback/email or /auth/callback/confirm: the cookie name differs, theirs are scoped to the confirm path, the matcher is unchanged and the routes set their own no-store header.
- In lib/analytics.ts only the two ffAnalyticsOn lines belong to this change.

#226
- Only the public name changed. The private branch still uses the email name. No other use of the masked email remains.
- The four changed expectations are the behavior the verifier asked for, and each checks for the exact Scout label, so they are not weaker.
- The hints go through the Field hint prop, and the photo hint is tied to both the button and the file field.

#227
- The privacy and terms sentences match lib/league-locked-pages.ts. The removal line was left alone, as the verifier asked.
