Second review: L-WF02-1, the fixes made after the first review

Verdict: pass. All three findings are fixed. 0 high, 0 medium, 2 low, neither blocks the commit.

Findings

1. Low. lib/membership/stripe.ts, followCustomerDefaultCard and applyNewCard (through
   payWithNewCard). Open item (a). Was there before this wave.
   What is wrong: nothing checks for a stop the member asked for after the card was added.
   Sequence: the renewal is past due. The member adds a card on Stripe's page at 12:00:00 and
   cancels at 12:00:20. The cancel gets no answer and Stripe cannot be read, so the failure is
   noted and the row stays past due. Stripe's customer event arrives at 12:01. The row is past
   due, not held and not set to stop, so the card is charged. The hourly run ends the renewal,
   rightly, because the card is older than the cancel. No refund is made.
   How likely: very rare. It needs a declined renewal, a card and a cancel within the event's
   delay, and two unanswered Stripe calls. An outage makes the last two more likely together.
   The member keeps the period they paid for, and the owner already gets the "could not be
   confirmed" email, which says a charge may follow.
   Fix: in payWithNewCard, before paying, read the newest subscription_cancel_failed of this
   renewal. If its reason is "customer" or "admin" and it is later than card.created, return
   outcome "none" and charge nothing. Let a failed read throw: Stripe then sends the event again,
   and the page answers "untried". Do not test cancel_reason alone: it is also still set when the
   card was added after the cancel, which is the case that must be charged.
   Limit: Stripe's own retry of the open invoice can still charge in the up to one hour before
   the hourly run. No check on our side closes that.
   Small and safe, worth building, but it can wait. If left, tell the owner to refund when the
   "could not be confirmed" email is followed by a payment.

2. Low, new in the fix. lib/membership/stripe.ts, cancelRenewalForOrder, the catch.
   What is wrong: for a lost chargeback, a failed database read is noted as a new failed cancel
   dated now. The retry compares that date with the day the renewal was turned on, not the day
   of the chargeback.
   Sequence: chargeback lost Monday; cards allowed and renewal turned on Tuesday; on Wednesday
   the revoke path runs again for that order (a later Stripe refund event on it, or the refunds
   step because the period was not yet revoked) and the read of the order, the renewal or
   keptOnSince fails once. A failure is noted Wednesday. It is later than Tuesday, so the next
   hourly run ends a renewal that was turned back on. Before the fix it was ended outright on
   Wednesday, so this is much narrower than before.
   Fix: store the chargeback's date (atIso) in the failure's data for a dispute, and in
   retryCancels compare that date with the kept-on date for a live row. Keep the event's own date
   for a canceled row. Optional.

The three findings of the first review
- Finding 1, fixed. handleDeleted stops the waiting invoice whenever the row has no reason,
  except monthly that ran to its season day. The restore is conditional on the row not being
  canceled and still holding the reason this cancel wrote, so it cannot wipe a reason that the
  deleted event or an upgrade wrote. If the deleted event is handled before the restore it sees
  the reason, and after it the new rule applies: both stop the invoice.
  Left as it was: for a past due row in this sequence the recorded reason is still
  "payment_failed". That is a label for the admin and the analytics. Nothing is charged.
- Finding 2, fixed. Both cancels of a lost chargeback carry the cause, also when only the order is
  known. A refund has none and always ends the renewal. A chargeback followed by a refund of the
  rest keeps the old note on the order, but the refund's later date still ends the renewal.
- Finding 3, fixed. The date the card was added decides, so a card added before the stop does not
  take the stop back. A refused card counts only once the renewal is active. A refund's or an
  upgrade's failed cancel still wins.
- New tests against the old code, by reading and not by running the old code: the held draft and
  the two "does not put the old reason back" cases fail on it, as do the cause, the repeated
  dispute and the new card cases. "drops both stops of one lost chargeback" seeds the cause
  itself, so it does not prove finding 2 alone. The stripe.test.ts cases do.

The replaced renewals test
- The old assertion was "leaves a draft alone when the end was not ours", on a row with no season
  date. It was wrong under the rule: a lost cancel leaves exactly that row, and the draft would
  charge a member who canceled. A renewal ended in Stripe's dashboard, or by Stripe after its last
  retry, should not charge afterwards either.
- What the old rule was there to protect, monthly's last short month before a season, is kept and
  now has its own test. Paid invoices are never touched. An invoice that cannot be stopped is
  noted for the hourly run and the owner is emailed.

The new event, renewal_paid_new_card
- Written in one place, payWithNewCard, reached from the page return and Stripe's customer event.
- It can be written only for the customer's own default card, read from Stripe. The page path
  needs a card under a day old. The event path needs one added since the decline as well. It is
  not written when the renewal is held, turned off or not past due, nor when Stripe refuses the
  request. Nothing from the browser names the card. A member's older card that is made default
  again keeps its old date, so it does not take back a stop.
- Live database, read only: kind has no enum. The check is lower case words joined by underscores,
  40 characters at most. The new kind passes (21), the title is 66 of 160, and the actor
  "customer" is allowed. No unique index covers it. The table has no rows today. The only database
  function that reads the table is the delete trigger of 0405, which looks at two other kinds.
- Readers: the admin history and recent events show the title for any kind. event-words.ts has
  special cases and no exhaustive switch. Analytics reads a fixed list without the new kind, so its
  counts do not change. The hourly run, account deletion, emails and the order page filter by kind.
- A failed write of the event is logged and does not undo or hide the payment. The renewal could
  then be ended by the retry, which is how it was before.
- One card can write two rows, one per path, or one per repeated Stripe event. Harmless.

Open item (b): the admin's own failed stop is retried after the renewal is turned back on
- Was there before this wave. Leave it, and tell the owner.
- Turned back on: all but unreachable. An immediate end that failed leaves the renewal on, and
  "turn back on" works only on one set to stop. It would have to be set to stop and turned on
  again before an hourly retry gets through.
- The likelier form: the admin stops a declined renewal, Stripe gives no answer, and the member
  pays with a new card within the hour. The next run ends the renewal. The paid period stays.
- Why leave it: the same reason, "admin", is stored when the admin takes a membership away
  (admin.ts, cancelSubscriptionNow with "admin"). If a member's new card or their own "turn back
  on" undid that, a member could undo the admin's decision. The admin's choice should win. If the
  owner wants the admin to be able to take it back, count only a renewal_turned_on event whose
  actor is "admin", and leave out the new card.

Checks
- npx vitest run on stripe, renewals, maintenance, chargeback-hold and membership-manage tests:
  5 files, 624 tests, all pass.

Not checked
- Real Stripe. The new tests were not run against the old code. tsc and eslint were not run again.
