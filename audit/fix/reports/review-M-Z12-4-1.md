# Review: M-Z12-4-1 (issues 318, 77, 75, 161, 317, 76, 316)

Verdict: FIX FIRST. The new Retry can lead to a Discord card for an old post after one failed
database write. Two other fixes are incomplete. 318, 77 and 161 are good.

Counts: 0 high, 3 medium, 5 low.

## Findings

1. MEDIUM (#75, breaks the 24 hour card rule). lib/beacon-brief/curate.ts, retryRelayWrite,
   with lib/beacon-brief/held.ts:380-457, reclaimStaleClaims.
   Retry decides "too old, no card", but it claims the post as 'processing' and nothing
   records that decision. Reclaim picks up any claim older than 10 minutes and has no age
   check. Both cases below were run through the real functions, for a post 10 days old:
   - a. The Relay is written with no card, then the last status update fails. Its error is not
     read. The owner is told "No Discord card will be sent" and the item closes. Reclaim then
     queues a discord_post job, and the worker sent the card (a stubbed webhook, 1 POST). A
     function killed at that point does the same.
   - b. The Relay insert fails and so does the read in the catch block. The post stays
     'processing' and reclaim puts it back to held ('new'). From the code, the next run then
     sorts it again (a second paid AI call) and calls writeRelay with discord: true and no age
     limit.
   Fix: in reclaimStaleClaims, do not call queueMissingCard when isTooOldForCard says so, and
   finish the row instead. For case b, do not send a post with a pending relay_write item back
   to held: return it to 'error' so its item can be retried. Read the error of the last status
   update in retryRelayWrite too. Add a test for each case.

2. MEDIUM (#76). lib/beacon-brief/deletion.ts:335-342.
   A second approval skips everything when the Relay is already retracted, including the card
   change that may have failed the first time. Run through the real function: the Relay is
   retracted, the retract job cannot be queued, and the post update fails. The first approval
   throws and its card warning is lost. The second returns success with no warning and 0
   retract jobs. The item is closed and the Discord card still shows the story. One short
   outage can cause both failures.
   Fix: for an already retracted Relay, queue the retract discord_patch again (it only edits
   the card, so repeating it is safe) and return RETRACT_CARD_WARNING when that fails. The
   brief_correction row can be missed the same way, because setRelayStatus only logs a failed
   insert. Check for it on the repeat as well.

3. MEDIUM (#317, part of the verifier's version is missing and not reported).
   lib/beacon-brief/curate.ts:1405-1430.
   Both verifiers say an edit past the age limit is dropped silently and needs an item too.
   That path is unchanged. Run through the real runCuration: an edit 4 hours old, of a post
   with a published Relay, was stored as dropped_no_context with no Moderation item, and the
   Relay kept the old text. It happens when X or the cron is down for over 180 minutes. It is
   also where an edit ends up when saving it keeps failing.
   No live correction has been lost this way so far: 3 edits were dropped for age, and none had
   an earlier version with a Relay.
   Fix: in the skipStale branch, when the post is a native edit whose earlier version has a
   Relay that is not retracted, call openCorrectionReview before recording the drop.

4. LOW (#317). lib/beacon-brief/curate.ts:1203-1236. When the edited post or the Moderation
   item cannot be saved, the edit is tried again every 5 minutes and each try pays for a new
   classify call. The age limit bounds it at about 36 calls. Optional: check that Moderation can
   be read before the AI call.

5. LOW (#316). lib/beacon-brief/worker.ts:2210-2239. In the slug collision path, a failed
   article read still goes on to publish a second article, which the new comment at :1514 says
   it prevents. Article writing is switched off today. Fix: return the failure when the read
   failed, so the job retries.

6. LOW (#318). components/signal-guide/signal-guide-mount.tsx:98-103. When a link to one guide
   entry fails to open, Try again clears the requested entry and opens the guide at the top.
   Fix: keep focusRequest on Try again.

7. LOW (#317). components/admin/beacon-brief/moderation-manager.tsx:550. The correction item
   is titled "Failed task: Check a Relay against an edited post", but no task failed and the
   row says "Flagged". Fix: leave out the "Failed task:" prefix for it.

8. LOW (tests). The Retry tests mock writeRelay and the threads module, and none covers a failed
   last update, a reclaim after a Retry, or a repeated approval after the card job failed.

## 1. The Discord card rule

Real functions, with live rows copied into memory. Reads were live, every write stayed in the
test process and all other network calls were blocked.

Existing routes, all 175 Relays with no card that are not retracted:
- Publish anyway: 16 held, never public reports queue a card.
- Unhide and the edit form: 3 of those 16.
- The 158 public Relays, hidden and then published again by all three routes: none.
These match the third review of M-Z12-6-1. The hide and publish code did not change here.

The new Retry, on 60 recent live posts with their Relay removed:
- Real age, and set to 25 hours: 0 cards.
- Set to 1 hour: one card each for the 42 that passed the check. The other 18 were written
  hidden with no card.
- Retry pressed again on a reopened item: no second Relay and no second card.
- Two presses at once: one Relay and one card, and the second press is refused.
- The exception is finding 1.

An old post that Retry writes hidden counts as held and never public, so Publish anyway sends its
card. That follows the rule.

Not from this batch, but the owner should know: force push from the Filtered queue
(curate.ts:2033) and the release of posts held in an AI outage queue a card with no age check.

## 2. Retries (#316)

- Every new throw in the Discord jobs comes before the "already sent" marker and the send, so a
  retry cannot send a card twice. Updates posted on their own are protected one by one.
- Jobs stop after 5 attempts, then open a Moderation item and email the owner (throttled).
- In curation, the new throws come before writeRelay. The post is reclaimed after 10 minutes and
  set aside on the third failure. Each repeat pays for the classify call again.
- Failed runs are recorded and emailed through recordCronRun, at most one email per job every 6
  hours.
- When only the article job list fails, the Discord jobs already claimed still run first.

## 3. Correction items (#317)

- One open item per post, so repeated runs add no duplicate.
- It holds the Relay id, its headline and the reason. The table is service role only.
- The X edit warning is now in the log at warn level.

## 4. Filters (#77)

- The category, team and player pages, their layouts and /brief are the only direct callers.
  During a failed read they now show the error page in place of a 404 or "not recognized", as
  the brief asks. The article page catches the error and still shows.
- memoTtl drops a rejected read, so a failure is not remembered. The RSS feeds do not use these
  functions.
- clearBriefArticleCache: approveDeletion is the only article write this batch touches, and it
  clears the cache. Retry writes Relays only.

## 5. Guide panel (#318)

- Each retry makes a new lazy component. A panel that was only warmed fails silently.
- The message is role="alert". Focus stays on the Guide button, and Try again moves focus there
  first. Both buttons are at least 44 px tall.

## 6. Issue 161

Confirmed fixed by d45ca523: curate.ts:2002-2065 claims the post, writes the Relay in a try block
and puts 'filtered' back when no Relay was written. The test is in held.test.ts.

## Checks

- vitest on lib/beacon-brief, lib/relays, lib/sitemap, the feed test and the guide: 36 files,
  689 tests passed.
- eslint on the batch's folders: clean.
- tsc: errors only in lib/calculate-projection-accuracy.test.ts, from another batch.
- No guard test or allow list was touched.
- A database read after the simulation shows no Relay or Moderation row changed and no Discord
  job created. Nothing was sent and no paid API was called.

## Not checked

- No browser or screen reader pass. A real failed download of the guide panel was not run; the
  test throws from the panel's render.
- In finding 1b, the run after the post returns to held was traced in the code, not run.
- There has never been a relay_write item in the live database, so the Retry items were made from
  live posts.
