# Third review: M-Z12-6-1 (issue 81)

Verdict: GOOD TO COMMIT. No high or medium finding. Three low notes, none blocking.

Counts: 0 high, 0 medium, 3 low.

## (1) The second review's findings

1. High, applied. settleRelayReview "approved" moves pending and rejected rows
   (lib/relays/write.ts:349). Hiding a public Relay approves its rows before the status write:
   setRelayStatus :891-894, failed edit :730-733. A failed approval returns
   NOT_RECORDED_WARNING, and hideRelay and editRelay pass it on.
2. Medium, applied. postUpdatesOnTheirOwn skips and logs an update over 24 hours old
   (lib/beacon-brief/worker.ts:1275-1283). It is the only path to a separate card for an
   attached update there, and all its callers get the check.
3. Low, applied. The tests now check the row statuses, run the kept hidden, published, hidden,
   published again sequence, and cover a public Relay with only a rejected row, by all three
   routes and both ways of hiding.
4. Low, applied. The review panel and the edit form say when a card is sent, before the press.
5. Low, applied. The stale sentence is gone from the build report.

## (2) The simulation

Real setRelayStatus and updateRelayText against live reads, for all 175 Relays with no card
that are not retracted. Every write was answered inside the test process and applied to a copy
in memory, so each sequence ran from start to finish. A database read afterwards shows no
Relay or review row changed at the time of the run and no Discord job was created.

Pressed today:
- Publish anyway: the 16 held, never public reports post. The Dec 6 report does not.
- Unhide and the edit form: the same 3 of those 16 post. The other 13 fail the check.
- The 158 public Relays: no new card by any route.

Public, taken down, then published again, all 158 by all three routes, no new card:
- hide
- a failed edit
- hide twice in a row
- two hides at once
This includes the ten September Relays. The Dec 6 report (hidden, no review row) does not post
by any route.

Held, kept hidden, published with Discord off, hidden, Discord on, published again (the high
finding of the second review): none of the 17 hidden Relays posts.

## (3) Other ways a public Relay can look never public

- No review row at all: counts as public. 61 public Relays and the Dec 6 report are in this
  state; none posts.
- Order of the two writes on hide: right. Another press can only see "hidden" after the
  approval has been tried. The other order would leave a gap.
- Hide lands while a publish is running: the publish approves pending and rejected rows, so the
  result is approved whichever settles first (traced in code).
- Two publishes at once: at most two jobs, and the worker's claim sends one card.
- A failed edit's new row does not count, and an approved row is never moved back. Skip and
  Retry on the Moderation page touch only pending rows.
- The approval fails but the hide succeeds: this is the one way left. See finding 1.

## (4) The approval written on hide

- It queues nothing. Taking down each public Relay queued no card; hiding an attached one
  queued only the refresh of the story card, as before.
- It changes nothing the public sees. The table is service role only, no trigger or database
  function uses it, and no code acts on an approved relay_grounding row except
  heldAndNeverPublic.
- A public Relay hidden by a failed edit still opens a new pending row after the approval, so
  it stays in the review queue.

## Findings

1. LOW. lib/relays/write.ts:891-904 and 730-748. When the approval write fails and the hide
   succeeds, a public Relay with only a rejected or pending row is treated as never public, and
   publishing it again sends an old card. The simulation confirms it for the ten September
   Relays, with the warning returned each time. It needs a database failure on one write and
   success on the next, then a publish against the warning. Hiding again does not repair the
   record, because the Relay is no longer public. Accepting it is reasonable, since hiding a
   wrong report matters more. Optional: try the approval once more before warning.

2. LOW. lib/beacon-brief/curate.ts:1233-1247. When an edit on X hides a public Relay and the
   approval fails, the returned warning is dropped, so nobody sees it on a page.
   settleRelayReview does log an error. Optional: add result.warning to the log message.

3. LOW, not from this batch. lib/relays/write.ts, updateRelayText. A failed edit that hides a
   Relay shown on another post's card does not refresh that card (26 of 26 in the simulation),
   while Hide does. The Discord card keeps showing the update until something else refreshes
   it. Its own issue.

## Checks

- npx vitest run lib/beacon-brief/discord-send.test.ts lib/relays: 10 files, 202 tests passed.
- The commit note stands: app/admin/brief-desk/actions.ts (checkNumberSetting) and
  lib/beacon-brief/worker.ts (clearBriefArticleCache) also hold other batches' hunks.

## Not checked

- Nothing was sent to Discord, no admin button was pressed and the channel was not looked at.
- The concurrent publish and hide case was traced in the code, not run.
- "Never public" for the 16 held reports rests on the review rows and the second review's log
  check. The database keeps no status history.
- tsc and eslint were not run again.
