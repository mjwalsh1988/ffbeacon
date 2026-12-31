Review: L-WF02-1 (membership cancel, resume, renewal, and their emails)

Verdict: changes needed. All five issues are built to their briefs, with one gap in #1303.
One regression can let a charge through after a cancel. 0 high, 1 medium, 2 low.

Findings

1. Medium. lib/membership/stripe.ts, endSubscription (the "unconfirmed && asked" restore),
   with lib/membership/renewals.ts handleDeleted. New in this change.
   What is wrong: after two unanswered cancels the row's cancel_reason is put back to its old
   value, normally null. handleDeleted stops a waiting invoice only when the row has a
   cancel_reason ("One with no reason of ours is left alone"). Before this change the reason
   stayed for exactly this case.
   Sequence: the renewal date has just come, so the row is active and Stripe has a draft
   invoice. The member cancels. DELETE times out, the read says active, DELETE times out again,
   the read still says active. The reason goes back to null and the member hears "could not
   confirm". Stripe then finishes one of the deletes and sends customer.subscription.deleted.
   handleDeleted finds no reason, so stopInvoices is not run and no
   subscription_cancel_failed is written. The code's own comment on stopInvoices says Stripe
   does not promise to stop a draft, so the member can be charged after the cancel. The hourly
   run looks only at live rows and at failed cancels, so nothing catches it. For a past due
   row the same sequence records "payment_failed" for an end the member asked for.
   It needs two lost answers and a late delete, so it is rare, but the result is a charge.
   The restore is also unconditional: a deleted event handled between the read and the restore
   has its recorded reason wiped from a canceled row.
   Fix: in handleDeleted, also run stopInvoices when the row has no reason and is not set to
   stop for a season (stopsAt === null), which is the only case the comment means to leave
   alone. Make the restore conditional on the row not being canceled. Add a test: two
   unanswered deletes, then the deleted event, with a draft invoice waiting.

2. Low. lib/membership/stripe.ts, cancelRenewalForOrder (called by revokePeriodForOrder).
   #1303 is met only in part.
   What is wrong: a lost chargeback for the full amount makes two cancels. endChargebackHolds
   notes its failure with cause "chargeback_lost". recordRefund then runs revokePeriodForOrder
   with "dispute", and cancelRenewalForOrder notes a second failure for the same renewal with
   the plain reason "refund" and no cause. The retry never skips that one.
   Sequence: the chargeback is on the order that started or renewed this renewal, Stripe is
   down for both calls, the admin allows cards again, the renewal is turned back on before a
   retry works. The next hourly run still ends it. The skip works only when the chargeback was
   on another order of the account, or was partial. No test covers both calls together.
   Fix: decide which is meant. If a lost chargeback is undoable, pass the "dispute" reason
   through to cancelRenewalForOrder and store the same cause. If the refund of the renewal's
   own order is meant to win, leave the code and say so in the comment on LOST_CHARGEBACK.

3. Low, was there before this change and is outside the brief's wording.
   lib/membership/maintenance.ts, retryCancels.
   What is wrong: only a renewal_turned_on event takes back the member's own failed stop.
   Paying does not.
   Sequence: a member with a declined card cancels, Stripe gives no answer and cannot be read,
   so a "customer" failure is noted. The page still shows the renewal, the member changes
   their mind, saves a new card and it is charged at once. The next hourly run ends the renewal
   just paid for. The paid period stays, the automatic renewal is lost.
   Fix: write an event when the member's own new card pays an overdue renewal, and count it
   beside renewal_turned_on. Do not count every payment: one from Stripe's own retry is not a
   change of mind.

Confirmed from the code
- #1301: only the cancel goes through when the limit cannot be read. It is told apart by
  onFailure, a real limit still refuses, and resume, plan change, keep plan and card changes
  still fail closed in their own bucket. The default of claimRateLimitSlot is unchanged.
- #1302: a second cancel is sent only after Stripe was read and still showed the renewal on.
  Both requests are safe to repeat. A Stripe refusal, a missing subscription and the other
  Stripe mode are not asked again. System cancels still ask once.
- #1303: a refund's or an upgrade's failed cancel is never skipped, also when a skippable one
  follows it. The refunds step picks up a renewal resumed and then refunded.
- #1304: only a payment newly recorded stops the ending, so an old paid invoice does not. The
  row is read again. A failed read throws and the renewal waits an hour. At most the existing
  cap of renewals is read in a run.
- #1305: each change has its own key. The retry checks owner, Stripe mode, later changes and
  present state, and stops after three days. It is capped and stops at the deadline. A send
  whose result could not be saved can go out twice, which is the existing rule for the other
  two emails and was accepted in the brief.
- The user comes from the session, and rows are read by user id. The retry checks the user id
  on the renewal or the order. Nothing from the browser names a row.
- No guard test or allow list was touched. The one changed test still tests its rule.
- The five test files: 529 tests pass. npx tsc --noEmit -p . has no errors.

Not checked
- Real Stripe, a real email failure, or the finding 1 sequence in a running test. It was
  traced through the code.
- eslint was not run again.
