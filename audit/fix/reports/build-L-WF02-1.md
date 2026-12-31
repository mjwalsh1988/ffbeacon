Build report: L-WF02-1 (membership cancel and renewal)

#1301 Built
- app/actions/membership-manage.ts: a cancel claims its own bucket, "membership-cancel", 6 a
  minute. When the limit cannot be read, the cancel goes through. Over the limit it is still
  refused before Stripe.
- lib/rate-limit-claim.ts is unchanged. It already has an onFailure callback that tells "could
  not check" from "over the limit", so the default stays failing closed for every other caller.

#1302 Built, the verifiers' smaller version (no hourly follow-up)
- lib/membership/stripe.ts: when a cancel by the member or the admin gets no answer, Stripe is
  read. If the renewal is off, that is the answer. If it is still on, the cancel is asked once
  more and read once more. Only then is the member told it could not be confirmed. If Stripe
  cannot be read, it is not asked again. This covers both the period end stop and the immediate
  end.
- When Stripe twice shows a declined renewal still on, the row's old cancel reason is put back,
  so a later ending is not put down to the member.
- System cancels (upgrade, refund, grace end, chargeback hold) still ask once and keep their
  reason, because the hourly run repeats them.
- Existing behavior kept: when an immediate end gets no answer and Stripe cannot be read, the
  failure is still noted for the hourly run and the owner is emailed.

#1303 Built
- lib/membership/chargeback-hold.ts: a lost chargeback's failed cancel now carries
  cause "chargeback_lost" beside the reason "refund".
- lib/membership/maintenance.ts: the retry skips a live renewal when every failed cancel it has
  is the member's own stop (reason "customer") or a lost chargeback's, and a later
  renewal_turned_on event exists. A refund's or an upgrade's is never skipped, also when a
  later skippable failure follows it. Events from before this change have no cause, so they are
  retried as before.
- One linked change: the refunds step used to leave any renewal with a failed cancel to the
  retry. It no longer does so for the "customer" reason, or a renewal resumed and then refunded
  could have been left on by both steps.

#1304 Built
- lib/membership/maintenance.ts: before a declined renewal is ended, its invoices are read. If
  recordPaidInvoices records a payment, the renewal is not ended, and the payment counts as
  renewalsFound. If not, the row is read again and left alone when it is no longer past due. A
  failed read throws, so the renewal waits for the next hour.

#1305 Built
- lib/membership/change-emails.ts (new): sends the four emails (canceled, resumed, plan change,
  plan kept) through sendMembershipEmail, each with a key for that one change
  (template:detail:id:time). Builds a failed one again from the current state.
- lib/membership/notify.ts, lib/membership/maintenance.ts: the hourly run retries them for three
  days, as it does the other two. One is dropped when the renewal was changed again since, has
  ended, is past due, is held for a chargeback, belongs to the other Stripe mode, or no longer
  matches what the email says.
- app/actions/membership-manage.ts: uses the new module. accessBeside, monthlyLeftOn and
  PLAN_WORDS moved there unchanged, apart from an optional "now".
- Emails that failed before the deploy have the old repeated keys and are not retried.

Visitor-facing text: none new or changed.

DATABASE STEP: none. Migration 0441 was not used. The unique index on email keys covers only two
templates. The new ones rely on the second read in claimEmail, as both verifiers accepted.

Tests
- Added or extended in membership-manage.test.ts, stripe.test.ts, chargeback-hold.test.ts,
  notify.test.ts and maintenance.test.ts.
- One existing test changed: "says so after a server fault at Stripe" now queues two faults,
  because a cancel is asked twice.
- npx vitest run on the action test, lib/membership, lib/account-deletion, the disputes test,
  app/admin/membership and app/my-beacon/membership: 56 files, 1411 tests, all pass.
- npx tsc --noEmit -p . has no errors. npx eslint on the 11 changed files has none either.
- Not tested against real Stripe or a real email failure.

Parts skipped: none.

Noticed, not fixed
- When a period end stop gets no answer and Stripe cannot be read either, nothing is saved for a
  later check. The verifiers left an hourly follow-up to the owner, because it could cancel a
  renewal the member decided to keep.
- An email whose first history row could not be written at all (the database was down, or the run
  died first) has nothing for the hourly run to find.
- In a full Stripe outage a cancel can now wait on up to four Stripe calls of 10 seconds each
  after its first reads.
- lib/membership/admin.ts has its own copies of PLAN_WORDS and monthlyLeftOn.

Review fixes (findings 1, 2 and 3 of review-L-WF02-1.md, all built)

Finding 1, a draft invoice left to charge after a late cancel
- lib/membership/renewals.ts, handleDeleted: the waiting invoice is now stopped also when the row
  has no reason. The one case left alone is monthly that ran to the season it was set to stop for.
  This goes a little past the review's stopsAt === null: a renewal set to stop for a season that
  ends BEFORE that day has its invoice stopped too, or the same late cancel could still charge it.
- lib/membership/stripe.ts, endSubscription: the old reason is put back only while the row is not
  canceled and still has the reason this cancel wrote.
- Tests, stripe.test.ts:
  - Renewal date just come, draft waiting; the member cancels; two deletes get no answer and Stripe
    shows it on; reason back to null; the deleted event arrives; the draft is held. Checked against
    the old condition: it fails there.
  - Two unanswered deletes, and before the restore the deleted event ends the row, or an upgrade
    writes its reason: neither is written over.
- Tests, renewals.test.ts: the deleted event with a draft waiting, for no reason (held), before the
  season day (held), at the season day (left alone). These replace "leaves a draft alone when the
  end was not ours", which asserted the behavior the finding is about.

Finding 2, a lost chargeback's second failed cancel
- lib/membership/grants.ts passes "refund" or "dispute" and the date to cancelRenewalForOrder, which
  stores cause "chargeback_lost" for a dispute, also when the renewal could not be read.
- The chargeback path runs again on a repeated Stripe event and in the hourly refunds step, so both
  now leave on a renewal that was kept on after the chargeback. A refund still always ends it.
- maintenance.ts, refundsLeft: a chargeback failure from before the refund no longer hides the
  renewal from the refunds step, or one turned on and then refunded could have kept charging.
- LOST_CHARGEBACK moved to lib/membership/events.ts, to avoid an import loop.
- Tests, stripe.test.ts:
  - Refund or dispute, Stripe down: the failure has the right cause, with and without the row.
  - The dispute runs again after the renewal was turned on: left on. Turned on before the dispute,
    or a refund: ended.
- Tests, maintenance.test.ts:
  - Chargeback lost, both cancels fail, renewal turned on, hourly run: nothing ends it.
  - Chargeback lost with no failure noted: turned on since is left on, turned on before is ended.
  - Chargeback cancel fails, renewal turned on, order then refunded: the refunds step ends it.

Finding 3, a new card that pays after a cancel with no answer
- No schema change. stripe.ts writes the event renewal_paid_new_card when a card the member added is
  tried for an overdue renewal, from the page return and from Stripe's customer event. It is
  written for a payment that is paid, still settling, or not confirmed (it may have been taken).
- The hourly retry counts it like renewal_turned_on, by the time the CARD WAS ADDED. A card added
  before the cancel and charged after it does not take the cancel back.
- An invoice already paid when the new card arrives also counts: the member chose, after the cancel,
  to add a card on an overdue renewal.
- A refused card is written down too, because the member is then offered Stripe's own page to pay
  on. It counts only once the renewal is paid (the row is active again).
- Tests, stripe.test.ts: the event is written for paid (both paths), processing, unconfirmed and
  declined, with the card's date, and not when Stripe refuses the request itself.
- Tests, maintenance.test.ts: cancel fails, card added, paid: left on. Card added, cancel fails, paid:
  ended. Refund's cancel fails, card added, paid: ended. Cancel fails, card added and refused: left
  on once the renewal is active, ended while it is past due.

Checks: npx vitest run on lib/membership, lib/commerce, lib/account-deletion and the action test: 79
files, 1716 tests, all pass. tsc and eslint on the changed files have no errors or warnings. Not
tested against real Stripe.

Visitor-facing text: none. DATABASE STEP: none.

Noticed, not fixed
- A card added just before a cancel that got no answer can still be charged after it, if Stripe's
  customer event arrives late. The hourly run then ends the renewal, but does not give the money back.
- The admin's own failed stop (reason "admin") is retried even when the renewal is turned back on
  later. Only the member's and a lost chargeback's are taken back.

Second review fixes (findings 1 and 2 of review2-L-WF02-1.md, both built; open item (b) untouched)

Finding 1, a new card charged after a cancel that got no answer
- lib/membership/stripe.ts: payWithNewCard first asks the new stoppedSinceCard whether this past due
  renewal has a failed cancel by the member or the admin dated at or after the moment the card was
  added. If so it answers "none", charges nothing and writes no renewal_paid_new_card event. Both the
  page return and Stripe's customer event go through it. A failed read throws: the event is sent
  again, and the page answers "untried".
- Two small steps past the review's wording:
  - It looks at the newest failed cancel by the member or the admin, not the newest of any reason. A
    refund's failure written after the member's would otherwise have hidden it.
  - A member's own stop does not block the card when the renewal was turned back on after it
    (keptOnSince), because the hourly run leaves that renewal on. The admin's stop still blocks it,
    because the hourly run still ends that one.
- Known limit, from the review: the card is still saved on the renewal, so Stripe's own retry of the
  open invoice can charge it in the up to one hour before the hourly run.
- Tests, stripe.test.ts, each through the event and the page:
  - Declined, card added 12:00:00, member cancels, every Stripe call for the cancel goes unanswered
    (failure noted 12:00:20), then the customer event and the page return: no charge, no kept-on event.
  - Card added, admin's stop fails: no charge. The same with the renewal turned on after it: no charge.
  - Card added, member's stop fails, a refund's stop fails after it: no charge.
  - Card added, renewal turned on, member's stop fails: no charge.
  - Member's stop fails, then the card is added: charged.
  - Card added, member's stop fails, renewal turned on: charged.
  - Another renewal's failed stop: charged.
  - The failed cancels cannot be read: no charge, the event throws, the page says "untried".

Finding 2, a lost chargeback's failure dated by the run and not by the chargeback
- lib/membership/stripe.ts: cancelRenewalForOrder stores chargebackAt (the date it was given) in the
  failure's data for a dispute, from both the refused cancel and the catch.
- lib/membership/maintenance.ts: for a live renewal retryCancels compares that date with the kept-on
  date. A canceled renewal still goes by the event's own date. A failure with no chargebackAt, or one
  that cannot be read as a date, goes by its own date as before.
- Tests, stripe.test.ts: chargeback on April 10, a run on April 12 whose read fails: the failure
  holds April 10. A refund's failure holds no such date.
- Tests, maintenance.test.ts, chargeback 3 days ago, repeat run failed 1 day ago:
  - turned on 2 days ago: left on.
  - turned on 4 days ago, or never: ended.
  - canceled 2 days ago: the cancel at Stripe is finished, as before.

Checks
- With both fixes switched off for one run, 8 of the tests above failed: the no-charge cases, the
  failed read, the stored date and "turned on 2 days ago". The others guard behavior that was already
  right. The fixes were then put back.
- npx vitest run on lib/membership, lib/account-deletion and the action test: 48 files, 1349 tests,
  all pass. tsc has no errors, eslint on the 4 changed files has no errors or warnings.
- Not tested against real Stripe.

Visitor-facing text: none new or changed. DATABASE STEP: none.

Noticed, not fixed
- app/actions/membership-manage.ts: if the page return itself meets this case, the member reads "Your
  new payment method is saved. We will try the payment again with it." We will not, though Stripe may
  within the hour. It needs a cancel between adding the card and landing back on our page.

Wording fix after second review
- The first "Noticed, not fixed" item of the second review fixes is now built.
- lib/membership/stripe.ts: when payWithNewCard holds back the charge because of a stop asked since the card was added, it returns { outcome: "none", stopAsked: true }.
- app/actions/membership-manage.ts: for that answer the member reads exactly: "Your new payment method is saved. We will not try the payment, because the renewal was asked to stop."
- The known limit above still holds: the card is saved on the renewal, so Stripe itself can retry the open invoice before the hourly run.
- Tests: a new case in membership-manage.test.ts (the sentence, and no pay request); the stripe.test.ts no-charge case now also expects stopAsked.
