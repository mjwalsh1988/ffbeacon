VERDICT: safe once findings 1 and 2 are fixed. No blocker, no high, 1 medium, 4 low.

No money finding: nothing in this batch charges a wrong amount, charges twice, marks an unpaid order paid or loses a payment. Findings 1 and 2 are about the "review is ready" email.

How checked: every diff and new file in the batch read, with the callers of the changed functions. vitest on app/actions, app/admin/orders, app/my-beacon/orders, app/api/guide, lib/commerce, lib/email, components/commerce and lib/client-errors: 79 files, 989 tests, all pass. tsc: one error, in lib/membership/stripe.test.ts (another batch). Not run: eslint, a browser, a screen reader, Stripe, any database query. The double-email cases below come from reading the code, not from running them.


FINDINGS

1. MEDIUM. A half-finished delivery offers a button that emails "your review is ready" with nothing published, and then a second time.
Where: app/admin/orders/actions.ts:937-955 (resendDeliveryEmailAction); app/admin/orders/[order_id]/page.tsx:547; components/admin/deliverable-editor.tsx:371-382.
Scenario: a publish fails and its rollback fails too, the case first-review finding 1 was about. The order reads delivered, its sections are drafts, and there is no "delivered" event. The order now shows under Needs attention with the hint "delivery email not sent". On the order page:
- the message says "Publish again", but because delivered_at is set the button reads "Save changes". No button says Publish.
- "Re-send the delivery email" is drawn, and is the obvious answer to the hint. Its action checks only the delivered status. It sends E5, with the opening text of an unpublished draft, to a customer whose page shows no review.
- when the admin later presses Save changes there is still no "delivered" event, so E5 is sent again.
So the ready email is not sent exactly once, and it can go out with nothing delivered.
Fix:
 a. In resendDeliveryEmailAction, after the delivered check, read order_events for a "delivered" event on this order, as publishDeliveryAction does. On a read error return "The order's history could not be read. Try again." With no event return "This delivery was not finished. Publish the review, which also sends the email." Send nothing in both cases. One shared helper for the read serves both actions.
 b. In the order page pass everDelivered as: order.delivered_at != null && (detail.unread?.events || events.some((e) => e.kind === "delivered")). Pass delivered as: order.fulfillment_status === "delivered" && the same condition. The button then reads "Publish and mark delivered", matching the message, and the re-send button is hidden until the delivery is recorded.
 c. Tests: re-send with no event sends nothing; with an event it sends; a failed event read sends nothing; the page shows the publish button in this state.

2. LOW, but fix with 1. A "delivered" event that fails to save causes a second ready email.
Where: app/admin/orders/actions.ts:905-919.
Scenario: the sections publish, then the insert of the "delivered" event fails. insertEvent logs it and returns false, which is ignored, and E5 is sent. The next time the admin corrects a typo and presses Save changes, no event is found, so it counts as the first delivery and the customer gets "Your review is ready" again. Needs attention also says the email was not sent when it was, for up to 30 days. Before the review fix this was keyed on delivered_at and could not happen.
Fix: use the return value.
  const recorded = await insertEvent(...);
  if (!recorded) { refresh(order.id); return { ok: false, error: "The review is published, but the delivery could not be recorded, so no email was sent. Publish again." }; }
Do this before after(). The retry then records the event and sends E5 once. The tests' insertEvent mock must return true by default. Add a test for false: no email.

3. LOW. Two publish presses at the same moment on a half-finished delivery send two emails.
Where: app/admin/orders/actions.ts:842-851 and 872-919.
Scenario: the order already reads delivered with no event, and two admin tabs press publish together. The conditional status move is skipped in this state, so both read "no event" and both send E5. The button is disabled while one tab is working, so it takes two tabs.
Fix: none needed now with one admin. If wanted, a partial unique index on order_events (order_id) where kind = 'delivered' makes the insert the claim, and finding 2's check then stops the second email. That needs a migration.

4. LOW. The rollback does not check that the order is still paid.
Where: app/admin/orders/actions.ts:881-892.
Scenario: a full refund lands between the move to delivered and the undo. The refund leaves the work "delivered", then the undo sets it to in progress. The refunded order is counted under In progress for good. The window is well under a second.
Fix: add .eq("payment_status", "paid") to the undo. When it matches nothing the existing "still reads delivered" message is returned.

5. LOW, older than this batch. A failed count lifts the contact form's network limit.
Where: app/api/guide/submit/route.ts:128-133.
The error on the ip_hash count is dropped and the count becomes 0, so the limit of 5 messages in 10 minutes is off while that read fails. Each message emails the owner. The new limit per address is separate and refuses on failure, so visitors' addresses stay protected.
Fix: read error too, and answer with the same 503 used when the key cannot be made. Can go in a later batch.


FIRST-REVIEW FIXES

1. Failed publish, failed rollback: the retry through the publish button records the event and sends E5 once, and a failed event read writes nothing. The conditional move still keys on delivered_at being null. The order shows under Needs attention: the in-memory rule and the query agree, and both reads throw on failure. "Exactly once" fails through the re-send button (finding 1) and when the event does not save (finding 2).
2. Three reported orders: correct. Total and reported use the same filter. All reported gives the "still confirming" sentence. A mix gives "Pay for one or cancel one", which is true because at least one can be paid or canceled. "Not received" clears the mark, so the sentence changes back.
3. Settings: correct. With no good copy the read is tried once more. With a good copy it is used at once. Failed reads are not kept.
4. Message: correct.
5. Chargeback count: correct in the owner's email ("Other open chargebacks could not be checked.") and on the admin order page, where the Orders line reads "Could not be read just now". See the note below about that page.
7. Questions form sentence: correct.
8. Address key: correct. hashPrivateValue is an addition only. resolveRateLimitActorKey, hashClientIp and the salt lookup are unchanged, so no other key or limit moves. A missing salt in production throws, is caught, and skips only the confirmation. The value has its own purpose and its own bucket.
10. The rollback test now asserts the three conditions, and the two render tests exist.

#43 order page: matches the specification. It needs the recorded event, a paid order, an account, access that is not revoked, and no code for the order. source_order_id has a unique index, so maybeSingle cannot fail on two rows. A failed read shows "Membership warnings could not be loaded". The page calls requireAdmin first and the notice is built only there. The customer's order page never loads it and says only that the code has not been issued yet. A code can be locked to one member by email, so the advice can be followed.


FRESH READ, SOUND

- Price and ownership: prices come from the products table. expectedCents is only compared. Every action on an order compares user_id after a strict read.
- Limit of three: checked on the server after the duplicate guard. Free orders and memberships are left out. An expired or lapsed order that is refused has its Stripe session closed, or its payment recorded if it was already paid.
- A failed duplicate check throws, so no second order is placed on an unknown.
- Settings fallback: only selling paths close. The webhook, reconcile, the hourly job, the "I sent it" button and the admin actions keep normal values.
- Order page after a payment whose second read fails: it still draws the Pay and Cancel buttons from the older copy, under "We are still confirming your payment". Both actions read the order again and refuse a paid one, so no second charge.
- Internal notes for unsent urgent emails are written hidden, and the order_events select policy requires visible_to_customer.
- Rate limits come after validation. The address slot is claimed after the message is saved.
- Neither confirmation email holds the name or the message.
- Accessibility: new errors go to the alert or status regions already there, checkout moves focus to its alert, typed text is kept, and the "could not be loaded" lines are ordinary text in reading order.

Note, no fix required: when the customer history cannot be read, the admin order page says so only on the Orders line. It does not say in words that chargebacks on other orders were not checked. It is not shown as none. One sentence there would match the email.
