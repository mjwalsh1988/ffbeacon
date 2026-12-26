# Third review: M-Z12-4-1 (card age only)

Verdict: FIX FIRST, small. No route sends a card for a post that has been public for ten days.
But the queue-time clock does break the 24 hour rule for a post brought back late on its first
day: a card can go out when the post has been public for up to about 48 hours. One line on each
of two routes fixes it.

Counts: 0 high, 1 medium, 4 low.

## Findings

1. MEDIUM. lib/relays/write.ts:1035 (queueFirstCard) and lib/relays/threads.ts:329
   (republishAttachedRelay), read by lib/beacon-brief/worker.ts:1039-1043 (cardJobTooOld).
   Both routes check the post's age when the job is queued, but put no public_since on the job. The
   worker then counts from job.created_at, so the clock starts again at zero.
   Each case ran through the real functions with the send stubbed, and each sent 1 card:
   - Public for 23 hours, hidden, then published again. The job waited 20 hours. Sent at 43 hours.
   - The same, but the job failed and Moderation Retry was pressed 23 hours later. Sent at 46 hours.
   - A Relay on another post's card, published again at 23 hours, waited 20 hours. Sent at 43 hours.
   Unhide and Publish anyway share setRelayStatus, and the edit form also uses queueFirstCard.
   It needs a failed job, or a worker that was off, on top of a late republish.
   Fix: in queueFirstCard add public_since: relay.source_posted_at when neverPublic is not true. In
   republishAttachedRelay always add it. Leave it off for a never public report, whose clock
   rightly starts when it is published. Add a test for the 23 hour case.

2. LOW (older code). lib/beacon-brief/worker.ts:1318 (postUpdatesOnTheirOwn). A card that must send
   does not. A held post released as a follow-up joins the story's card. If that card was deleted
   in the channel (404), the update should get its own card, but the check uses source_posted_at,
   so a post ten days old gets none. Only a log line says so. Run and confirmed: one edit attempt,
   no new card, no Moderation item.
   Fix: use update.created_at. An attached Relay is public from the moment it is written.

3. LOW. worker.ts:1046 (closeOldCard) does not look for an open item. A run killed after saving the
   item and before closing the job opens a second one on the next try. Run and confirmed: 2 items.
   Send again on both still sent 1 card, and the second press said it was already recorded as sent.
   Fix: return ok when a pending discord_old item exists for the post.

4. LOW (from the code, not run). failed-task-resolution.ts:99, sendAgain. With Discord off, Send
   again closes the item and says the message is queued. The worker then skips the job and marks it
   done. No card goes out, which is right, but the item is gone, and an old post has no other route
   to a card.
   Fix: refuse in sendAgain while Discord is off, and leave the item open.

5. LOW. curate.ts, retryRelayWrite: the comment "A job already waiting sends whatever the age" is no
   longer true. The message "Its Discord card is already queued." can be shown for a job the worker
   will hold back. The item it then opens tells the owner, so the comment is the main fix.

## 1. The four second-review findings

All applied. Reclaim honors the mark only while the Relay is under 24 hours old. The worker checks
age before the send, with finding 1 above left over. The refused character is handled. The second
deletion approval keeps its warning (checked by the batch's own test).

## 2. A post public for ten days

Real functions, in-memory tables, sends stubbed.

- Moderation Retry of the failed card job: 0 sends, one "Discord card not sent" item. Retry resets
  the same job and does not queue a fresh one, so created_at stays old.
- A job that waited ten days: 0 sends, one item, still one after a second run.
- Reclaim after a killed run, with and without the held_back mark: 0 jobs, 0 sends.
- Reclaim at 23 hours, then 2 hours in the queue: 0 sends. public_since works here.
- Edit of a public post, and an edit that republishes a hidden one: 0 sends.
- Unhide and Publish anyway: 0 sends, and the admin is told why.
- Send again: 1 send, still 1 after another run.
- Held, never public, published by hand: 1 send.

Sends when it must not: only finding 1. Does not send when it must: only finding 2.

## 3. The deliberate mark

any_age is set in one place, sendAgain, on the server. No other route writes it, and it is not
copied to another job. If a Send again job itself fails, a plain Retry of that same job keeps the
mark, so it still sends at any age. That follows from the admin's own request.

## 4. Closed with a reason

The Moderation page loads discord_old items and shows the stored sentence, the title "Discord card
not sent" and a Send again button. Later runs add nothing, except in finding 3.

## 5. The refused character

Works. Three curation runs each, for an edit 1 minute old and one 4 hours old, with a later post from
the same source: the edit was saved cleaned, the later post was published, and nothing repeated.
The new edit cost one extra classify call in total, not one per run. The old edit cost none and
opened one correction item.

## Checks

- npx tsc --noEmit: clean.
- vitest on lib/beacon-brief, lib/relays and components/admin/beacon-brief: 37 files, 704 passed.
- Nothing was sent to Discord or X, no paid API was called, and no database was read or written.
- Hunks in lib/brief-desk were ignored.

## Not checked

- No browser or screen reader pass. The database refusal of a NUL was simulated.
