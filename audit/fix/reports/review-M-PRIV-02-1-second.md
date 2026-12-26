Second review M-PRIV-02-1 (security and database): issue 224 after the review fixes

VERDICTS
- #224: no blocking finding. Fix finding 1 before release. Findings 2 to 7 are minor. The routine itself has still never been run, so the supervised deletion of a throwaway account stays a release step.
- 0418: safe to apply before the deploy, with the old code running.
- #225, #226, #227: the fixes for findings 5 to 8 of the first review are right. Nothing new found.

WHAT WAS RUN AGAINST THE DATABASE
1. Four read-only selects: the live definition and grants of account_is_active, every policy and function that names it, the donation_receipts columns, the triggers on auth.users, the live backfill, sign-up record and renewal trigger functions, order statuses and constraints, counts, and the live policies and grants of game_plan_choices.
2. One execute_sql call that began with begin and ended with rollback. An earlier send of the same call expired waiting for confirmation, and it was sent again. Inside it: account_is_active() was asked for all 175 accounts, the whole of 0418 was applied, the function was asked again for all 175, then the checks below. It also tried test inserts into account_deletions and storage.objects and a no-change update of user_preferences, all inside the same transaction.
3. The third of those selects was sent after the rollback: account_deletions does not exist, the function is the old one, and no test file row is left. Nothing persisted.

Results inside the transaction
- All 175 accounts got the same answer before and after, and every answer was true.
- As authenticated: a live account got true, and a random uuid got false.
- Photo upload row as authenticated: accepted for a live account, refused for the random uuid by objects_active_insert (42501).
- account_deletions: anon and authenticated select and insert all refused (42501). service_role select and insert worked. RLS on, one policy, service_role only. Table grants: postgres and service_role only.
- account_is_active: security definer, stable, empty search_path, owner postgres, grants to authenticated and service_role only, as live now. anon cannot execute it.
- 1,000 calls took 18 ms.
- Inconclusive: the member table write. The test used a column user_preferences does not have (display_name), so it stopped at 42703 before any policy was tested. The table policies call the same function in the same form as the storage policy that was tested, but release step 4 should still be done.

OTHER CHECKS
- vitest on the change's files: 21 files, 210 tests, all passed. eslint on its files: clean. The full gate was not run.
- The tests were read, not run against the old code.
- No browser or screen reader pass. The Stripe API was not called and the routine was not run.

THE EIGHT QUESTIONS

1. Migration 0418
- The new body adds one condition: the caller's id exists in auth.users. A real member always has that row. Suspension is judged as before, and no live account is suspended now.
- One theoretical change: a caller with no account id in the token used to get true and now gets false. Such a caller could never pass the "own rows" policies anyway.
- 36 live restrictive policies call it, on 11 public tables and storage.objects, all for authenticated. No function calls it. Every policy wraps it in (select ...), so it runs once per statement, not once per row. Both lookups are by primary key.
- The service role skips RLS, so server writes and crons are not affected.
- game_plan_choices has no such policy live, although the 0403 file shows three. Members hold only SELECT on that table, so nothing is open.
- Creating the foreign key takes a brief lock on auth.users. Apply it at a quiet moment.

2. Missing 0413 or 0418
- It fails closed in both cases. Without 0413 the donation read fails, and the page and action say the account could not be read and nothing was deleted. Without 0418 the record cannot be written, and the action says "The deletion could not be recorded, so nothing was deleted. Try again." This happens before anything is cleared.
- From 0413 it uses only dispute_status and dispute_closed_at, as filters. It selects stripe_session_id and livemode, which are live today.
- The builder's sentence is slightly too wide: an account with no email address skips the donation read, so it needs only 0418. There are 2 such accounts.

3. Open donation dispute
- The call is GET /v1/checkout/sessions/{id}, one per open disputed donation, one after another. None is made when no donation is under dispute.
- Stripe returns the whole session, with the donor's name, address and email. Only the email is compared, in memory. Nothing is stored. The Stripe client logs only the status, type, code, parameter and request id.
- A failed call throws, and nothing is deleted. The message is wrong and one case is treated as "no dispute": finding 1.
- The action does it after requireAdmin and the rate limit. The delete page also does it when it opens, after requireAdmin but with no rate limit. That is acceptable for an admin page.

4. Missing records created on a page view
- It inserts into account_signup_records, up to 2,000 accounts that have none: sign-up date, method, email domain and last sign-in. It uses the service role through the live function backfill_account_signup_records, during the server render.
- It runs after requireAdmin, so a crawler or a member cannot reach it. There is no loading file on that route, so a link prefetch does not render the page. An admin's own reload or view change does run it again.
- It repeats safely (on conflict do nothing), and it does not lose sign-up signals: ensure_account_signup_record fills empty fields later.
- It is harmless but not justified, because a button on the same page already does it: finding 2.

5. Finishing a deletion later
- Only an admin can reach it, and it reads only the record. It is used only when the auth read says the account does not exist, so a living account always takes the full path with its own email address.
- Email reuse: the later run has no address, so it cannot touch a new account's messages.
- Reused account id: ids are random uuids, and the text keys are built from the id. No path found.
- Order ids: no code ever gives an existing order a new owner. No path found today. Finding 4 adds a guard.
- Private trades with no account: both save paths need a signed-in account to save a private trade, and there are none live. A living account's trade always has its id.

6. Typing
- account_deletions is reached only through records() in lib/account-deletion/delete-account.ts.
- The row type matches 0418 for the six columns it reads, in name, type and nullability. The seventh, admin_id, is only written.

7. Findings 1 to 10 of the first review
- 1, 2, 3, 4, 6, 7 and 8: fixed as specified, with tests that would fail without the fix. The renewal rule was compared line by line with the live trigger and matches.
- 5: fixed. No test, and none needed.
- 9: fixed, but by a write on render, and no test covers it. See finding 2.
- 10: fixed in 0418 and confirmed in the rollback test. Its unit test only reads the SQL text.

8. Terms and privacy sentences
- Dates agree (December 25, 2026). The deletion record sentence matches the table. The wait for disputes and unpaid card orders matches the code, except as in finding 3.

RELEASE STEPS, IN ORDER
1. Fix finding 1.
2. Apply 0413_donation_money_events.sql.
3. Apply 0418_account_deletions.sql. Then confirm in pg_policies that account_deletions has one policy, for service_role.
4. Straight after, as a signed-in member, change the photo and add a bookmark. If either is refused, restore the old account_is_active body from 0393.
5. Regenerate lib/database.types.ts.
6. If the release is not on December 25, 2026, change both dates.
7. Run the gate and deploy.
8. Do the supervised deletion of a throwaway account, then the refusals listed in the build report.

FINDINGS

1. Should fix. lib/account-deletion/delete-account.ts:308-327, 387 and 632-636; app/admin/system/accounts/[user_id]/delete/page.tsx:101-104.
The donation check has two faults.
- When Stripe fails, the admin reads "The account could not be read. Nothing was deleted. Try again." The account was read. If one disputed session can never be read, that message stops every deletion of an account with an email until the dispute closes, and nothing points to the cause.
- When Stripe answers but the session has no email, line 323 gives undefined and the donation counts as somebody else's. That is an unknown treated as "no dispute".
Change: add DELETION_ERRORS.donationUnread, "A donation has an open card dispute, and Stripe could not say who made it, so nothing was deleted. Try again, or check the dispute at Stripe." Return it as `blocked` from load() when the session read fails or has no email. Then the page and the action both show it. Add a test for each case.

2. Minor. app/admin/system/accounts/page.tsx:79-86 and 131-141; lib/account-tracking/store.ts:391-398.
A database write runs on every admin view of the page.
Change: remove createMissingRecords and its call. Leave the work to the existing button, and say in that section: "An account with no record is not in the lists below, and has no Delete link there. The button creates the missing records."

3. Minor. app/privacy/page.tsx (rights list) and app/terms/page.tsx (termination).
Both say we wait while a dispute about one of "your" or "its" donations is open. The code can only match a donation paid with the account's email address.
Change: say "a donation made with your account's email address" on the privacy page, and "a donation made with its email address" in the terms.

4. Minor, a guard. lib/account-deletion/delete-account.ts:599-616.
The later run trusts the stored order ids. Nothing reassigns an order today, but a future feature that did would let this run delete another member's review and files.
Change: in finishDeletion, read those orders and keep only the ones whose user_id is null. Refuse if the read fails. Add a test with an order that now has another owner.

5. Minor. lib/account-deletion/delete-account.ts:632-677.
Orders are read once, before the clearing. An order placed by an open page between that read and the account's deletion is not in the list, so its Game Plan copy stays, and it can still be paid.
Change: just before deleteUser, read the account's orders again. If one is new, stop with the "partial" message so the next run picks it up.

6. Minor. lib/account-deletion/delete-account.ts:371-374.
An unpaid order opened in the other Stripe mode blocks for good. The hourly job cannot read its session, and canceling asks Stripe to close it, which also fails. The dispute check already skips the other mode, and this one does not. The stored livemode is empty until payment, so the session id has to decide. There is no such order live.
Change: skip an order whose session id starts with cs_test_ when stripeMode(false) is "other", and one that starts with cs_live_ when stripeMode(true) is "other". Add a test.

7. Minor. app/admin/system/accounts/[user_id]/delete/page.tsx:178-186.
For a donation dispute the link under the reason is "Open the member's page", which shows nothing about the donation.
Change: show that link only for the two renewal reasons.

LOOKED AND FOUND NOTHING WRONG
- requireAdmin comes first in the action and before every read on both pages. Validation, then the rate limit, then the work.
- The record is written before anything is cleared, and its order ids are emptied at the end.
- Two admins running the same deletion at once: the second run ends as finished, with nothing extra removed.
- Logs hold the account id, the step and the error, with no email address.
- Analytics off in a browser that keeps no cookie, and the Accept header fallback for older Safari.
- Plain ASCII in the changed files that were searched.
