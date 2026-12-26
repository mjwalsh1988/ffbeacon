# Second review: M-Z12-4-1 (issues 318, 77, 75, 161, 317, 76, 316)

Verdict: FIX FIRST. The first review's findings are applied, but two routes can still send a
Discord card for an old post that was already public, and one of the fixes can stop a news source
for good.

Counts: 0 high, 3 medium, 1 low.

## Findings

1. MEDIUM (new in this batch). lib/beacon-brief/held.ts:477-479, reclaimStaleClaims.
   The held_back mark has no time limit, so a long outage cards an old public post. The mark means
   "never public when it was claimed". Once the Relay is written it is public, and the claim can
   wait for days: the cron is down, bb_enabled is off, or the source is switched off (reclaim reads
   active sources only).
   Run through the real functions: a release was killed after writing the Relay, the Relay was on
   the site for 5 days, then reclaim ran. 1 card queued, 1 send (stubbed).
   Fix: honor held_back only while the Relay has been public for under 24 hours (relays.created_at,
   or the claim's processed_at). Otherwise use the normal age check. Add a test.

2. MEDIUM (older code, but the rule is for every route). lib/beacon-brief/worker.ts:993-1030 and
   lib/beacon-brief/failed-task-resolution.ts:64-80, 98-144.
   The worker sends any discord_post job whatever the age of the post. Three routes reach it, each
   run for a public post 10 days old, and each sent 1 card (stubbed):
   - Retry on a failed "Post to Discord" item.
   - Send again on a "Check the Discord channel" item.
   - A job that waited in the queue while the worker was off.
   The owner is told nothing about the age. The live queue has no failed or waiting card job today,
   and no card has ever gone out more than 24 hours after its post, so nothing is about to happen.
   Fix: check the age in handleDiscordPost, just before the send. Mark the job payload when the card
   is owed at any age (held-post release, force push, a held report published by hand, and reclaim
   under finding 1), and finish any other job for an old post with a log line. Jobs with kind
   "brief" are not Relay cards and must be left out. Retry and Send again should say that no card
   will be sent. If the owner wants Send again to stay a deliberate override, that needs their word.

3. MEDIUM (new in this batch, #317). lib/beacon-brief/curate.ts:1262-1273, saveEditedPost, called
   at :1222 and :1428.
   An edited post with a character Postgres refuses (a NUL, for example) now stops its source for
   good. saveEditedPost throws a plain Error, and holdUnsavablePost (held.ts:183) only accepts a
   SaveError with its code. So no cleaned copy is stored and the cursor stays. Before this batch the
   failed update was ignored, and the insert after it threw the SaveError that stores a cleaned copy.
   Run through the real runCuration for an edit 4 hours old, three runs: 1 error each, no row, no
   Moderation item, cursor never moved. Every later post from that source waits, and X bills each
   download. Under 180 minutes old, each run also pays for a classify call (from the code).
   The live site has one active source, so this would stop the whole feed. It needs a rare post, but
   the existing code was written for exactly this case.
   Fix: save a cleaned copy of the edited text (storable in held.ts), or throw a SaveError carrying
   the code and still open the correction item. Add a test with a refused character.

4. LOW (#76). lib/relays/write.ts:1068, repeatRetractionFollowUps.
   A second approval loses the "no record of this card's Discord message" warning. First approval:
   the Relay is retracted and that warning is set, then the post update fails and the warning is
   dropped. Second approval: returns success with no warning and closes the item. The card may still
   be in the channel and nobody is told. Run and confirmed; without a failure the warning shows.
   Fix: repeat the marker check there and return the same warning.

## 1. Every path that can queue or send a card

- Live post and follow-up (curate.ts:1124, 1827, writeRelay): new posts under 180 minutes old, or
  posts let through in an AI outage. Never public before.
- Held-post release (same calls, with a claim): no age limit. Deliberate.
- Force push (curate.ts:2052): no age limit when there is no Relay. An existing Relay queues nothing.
- Publish anyway, Unhide, edit form (write.ts:1016, queueFirstCard): 24 hours unless
  heldAndNeverPublic. Discord off, already sent and maybe sent are all refused.
- A Relay attached to another card, published again (threads.ts:327): 24 hours.
- Retry of an unwritten Relay (curate.ts:2201): 24 hours, always. The claim drops the mark.
- reclaimStaleClaims (held.ts:477): 24 hours, or the held_back mark. Finding 1.
- postUpdatesOnTheirOwn (worker.ts:1282): 24 hours.
- Too-old card in handleDiscordPatch (worker.ts:1399): no age check. Only a post from before Relays
  reaches it, since a Relay correction is edited in place.
- Retry of a card job, Send again, a job that waited: no age check. Finding 2.
- The Brief's own post (publish.ts:276): not a Relay card. Unchanged.

Relay cards carry no link or mention on any path. Every send passes the Discord switch, the message
id check, the marker check and the conditional claim in postDiscordCard.

Simulation: real functions, live rows copied to memory, every write kept in the test process, no
network except database reads. All 175 Relays with no card that are not retracted:
- Publish anyway: the 16 held, never public reports. Unhide and the edit form: 3 of those 16.
- The 158 public Relays, including the ten September ones: 0 cards by any of Publish anyway, Unhide,
  edit, hide then publish, Retry, reclaim, force push, or force push then reclaim.
- The Dec 6 hidden report: 0 cards by all eight.

## 2. The mark for a killed run

- It cannot card a post twice. Killed before queueing, after queueing, after the send with the id
  saved, after the send with no id, and the last one with the job row gone: at most 1 send each,
  also after a second reclaim.
- A long outage: finding 1.

## 3. The three medium fixes

- Retry after a failed status update: the item stays open with "Press Retry again", reclaim queues
  no old card, and the next Retry closes it (relay-card-age.test.ts, real code).
- Failed insert and failed read: the post goes back to 'error', not held. No AI call, no card.
- Second approval while the card job still fails: the item stays pending with the reason. When it
  works, one retract job is queued and the item closes. See finding 4 for the lost warning.
- An edit past 180 minutes: one item, and still one after a second edit and repeated runs. Finding 3
  is the exception.

## 4. Retries, failures and the cache

- The new throws in the Discord jobs come before the marker and the send. Jobs stop after 5
  attempts, then open a Moderation item and email the owner.
- Both cron routes run inside recordCronRun, so a failed claim, source list or category list is a
  failed run and is reported.
- A post stopped partway is set aside on the third failure. Finding 3 is the one unbounded retry.
- Every write that changes a published article clears the article cache: the worker (2), the
  deletion approval, the admin article actions (4), match resolution, publish (4) and backfill. The
  other article writes touch drafts only. Retry writes Relays only.

## 5. The five low findings

All applied: Moderation is read before the paid call; the slug collision path returns the failure;
Try again keeps the requested guide entry; the correction item has no "Failed task:" prefix; the new
tests run the real curate, held and Relay write code. The slug collision path has no test, as the
build report says.

## Checks

- npx tsc --noEmit: clean.
- vitest on lib/beacon-brief, lib/relays, components/signal-guide, components/admin/beacon-brief and
  the feed test: 38 files, 697 tests passed.
- Nothing was sent to Discord or X, no paid API was called and nothing was written to the database.

## Not checked

- No browser or screen reader pass, and eslint was not run again.
- In finding 3 the database's refusal (code 22P05) was simulated, not sent to the live database.
- Hunks in lib/brief-desk were ignored, as asked.
