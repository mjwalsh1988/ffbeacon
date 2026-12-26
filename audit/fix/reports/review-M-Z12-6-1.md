# Review: M-Z12-6-1 (issues 81 and 82)

Verdict: CHANGES NEEDED on 81 before commit. 82 is good.

The owner's rule is met for a held-back report, but the 24 hour limit was removed for every
unhide, including Relays that were already public. That is wider than the owner note.

Counts: 1 high, 1 medium, 3 low.

## Findings

1. HIGH. lib/relays/write.ts:890 and 943-967. Unhide of an already public Relay now sends an
   old report to Discord.
   setRelayStatus calls queueFirstCard for any hidden Relay with no card of its own. The
   removed age check was the only thing separating "held back, never public" from "public,
   then hidden".
   - Case A, exists in production today: the hidden Relay from 2026-12-06 with the reason "A
     look back at an off-season trade that went out as news. Removed at the owner's request."
     Its log says its card was posted, and its message id and webhook marker are both empty
     now. No guard can see the earlier send. Unhide (if the stored text passes the check) or
     Publish anyway sends that card again. The old limit blocked this.
   - Case B: any of the 61 published Relays that were never held (2026-06-25 to 2026-09-07,
     all written more than a day after their post, so backfilled). Hide one by mistake, press
     Unhide, and a report more than 90 days old goes to the channel. The header of write.ts
     (lines 17-19) says an old backfilled report must never do that.
   Fix: see Recommendation.

2. MEDIUM. lib/relays/write.ts:777-781. The edit form has the same gap, and had it before
   this batch. For a hidden Relay with no card it queues a card with no age limit and assumes
   "Published for the first time from the queue". A public Relay that was hidden, or whose
   edit failed the check, then saved from the form, posts however old it is. The report from
   finding 1 case A would go out this way as well.
   Fix: use the same helper on both routes, as the verifier suggested. Keep the discord: false
   path for scripts/backfill-relays.ts first and unchanged.

3. LOW. lib/relays/threads.ts:314-317 (republishAttachedRelay). A
   Relay shown as an update on another card, hidden and then published again after the
   10 minute edit window, gets a new card of its own with no age limit. 26 published Relays
   are in this state (2026-11-05 to 2026-12-21). This was there before the batch and is
   documented there as deliberate. It repeats news the channel already had as an update.
   Fix: apply the same already-public rule before the discord_post, or leave it and tell the
   owner.

4. LOW. lib/relays/write.ts:953. The warning says "To try again, hide the Relay and unhide
   it." Under the recommended rule that no longer sends a card for a post over 24 hours old,
   because the Relay has been public by then. Reword it with the fix.

5. LOW. lib/beacon-brief/discord-send.test.ts:379-386. The new cases use a Relay with no
   record of being held, so they assert the wide rule. They need a held record, plus the
   opposite case (public, hidden, unhidden, old: no card).

## Relays with no Discord card today (read-only counts, 2026-12-26)

175 Relays have no card recorded on their own post. None is under 24 hours old.

- Published, never held back: 61. 2026-06-25 to 2026-09-07. All over 90 days old. Backfilled.
- Published, once held back: 71. 2026-07-22 to 2026-12-06. 64 over 30 days, 12 over 90 days.
- Published, shown as an update on another card: 26. 2026-11-05 to 2026-12-21. 14 over 30 days.
- Hidden, held back, never public by the records: 16. 2026-09-27 to 2026-12-24. 12 over
  7 days, 9 over 30 days. 11 still await a decision; 5 were kept hidden with an owner reason.
- Hidden, was public: 1. The 2026-12-06 report in finding 1.

So 132 public Relays can now post an old card through hide then unhide, 26 more can through
finding 3, and 1 hidden Relay can with a single press. Discord posting is on
(bb_discord_enabled is true). No discord_post or discord_patch job is pending, processing or
failed.

## Admin actions that can queue a new Relay card

- Unhide: yes, no age limit now (this batch).
- Publish anyway: yes, no age limit now (this batch).
- Saving the edit form on a hidden Relay, when the text passes the check: yes, no age limit
  (before this batch).
- Any of those three on a Relay attached to another card: a refresh inside 10 minutes, else a
  new card (before this batch).
- Force push from the Filtered queue: yes, through writeRelay (before this batch).
- Moderation, Send again on an unconfirmed send, and Retry on a failed discord_post job: yes
  (before this batch).
- Hide, Keep hidden and Retract never queue a Relay's first card. Hiding or retracting can
  refresh an existing card, and if that card is gone, its published updates go out as cards.
- The backfill script and a reporter's own edit of a post do not queue a first card.

## Is unhiding an old backfilled Relay "publishing by hand"?

No. The owner note is about "publishing a held-back report by hand". A backfilled Relay was
never held back and is already public. Unhiding it undoes a hide. The button is worded
"Unhide", and nothing says it will post to Discord until after the press.

## Recommendation

Send with no age limit only when the Relay was held back and has never been public. For a
Relay that was already public, keep the old 24 hour rule and its note.

How to tell, with no schema change:
- A Relay held at writing has a beacon_brief_moderation row with type failed_task and detail
  job_type relay_grounding. Every one of the 16 held, hidden Relays has one. None of the 61
  backfilled ones does, and neither does the 2026-12-06 report.
- Treat it as held and never public when such a row exists whose detail.error does not start
  with "grounding failed after an edit", and none of its relay_grounding rows is approved.
  Publishing marks the row approved; Keep hidden marks it rejected, so a kept-hidden report
  still counts as held.
- Read this BEFORE settleRelayReview (write.ts:871 and :754), which marks the row approved.
- A failed read is not "never public": queue nothing for an old post and say so.
- Do not use status_reason alone. Keep hidden replaces "grounding" with the owner's reason
  (5 Relays today), and a failed edit of a public Relay sets "grounding".

Known gap: 10 published Relays from 2026-09-18 to 2026-09-28 have a rejected row and no
approved one, though they are public. After a hide they would look never public. Correcting
those 10 rows to approved closes it; that is a data write, for the coordinator to decide.

Tests to add: held and 90 days old sends, by Unhide, Publish anyway and the edit form; kept
hidden, then unhidden, sends; public with no held row, hidden, unhidden, old, does not send;
public, failed edit, published again, old, does not send; a failed read of the row does not
send.

## Confirmed

- Never sent twice when the send is on record. queueFirstCard stops on a message id, on a
  webhook marker with no id, and on a pending or processing job. The worker checks the first
  two again and claims the post with an update that only matches while both are empty
  (worker.ts:1051-1115), so two jobs send one card. The exception is a card whose id and
  marker were both cleared, as in finding 1 case A.
- Discord off: nothing is queued, and the worker checks again at send time.
- Unreadable or missing post: nothing is queued and a warning is returned.
- The worker has no age check, so it will not stop an old card.
- No link in a Relay card. The embed has no url field, source_url is not passed to the
  renderer, URLs with a scheme, www hosts and markdown links are stripped from the text, and
  the footer is the handle and the Eastern time.
- setRelayStatus no longer reads source_posted_at; nothing else there used it. The fix needs
  it back.
- Issue 82: scripts/backfill-article-seo.ts is deleted and its package.json line is the only
  change in package.json. No code, test, script or CI file refers to it. The remaining
  mentions are the audit files, progress.md history and a completed plan
  (docs/completed/beacon-brief/relays-and-briefs-plan.md:286), all records.
- npx tsc: clean. eslint on both changed files: clean. vitest: discord-send, write and render
  tests, 56 passed.
- Punctuation is plain ASCII. No guard test or allow list was touched. No migration.

## Not checked

- Nothing was sent to Discord and no admin action was pressed.
- Whether the 2026-12-06 card is really gone from the channel. The log shows it posted and
  the removal reason is the owner's; the message itself was not looked up.
- Whether each hidden Relay's stored text would pass the check today. Unhide needs a pass;
  Publish anyway does not.
