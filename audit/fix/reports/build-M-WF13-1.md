BUILD REPORT M-WF13-1: issues 253, 254, 255, 357, 358, 359, 360, 361 (plus 1344)

Not committed. No migration, no database step, no SQL that writes. I did not edit
lib/discord.ts (it shows as modified; that is the other builder's work).

CHECKS
- npx tsc --noEmit -p .: clean on the last run.
- npx eslint lib/league-relay app/admin/league-relay lib/would-you-rather
  app/api/cron/would-you-rather-discord: no output.
- npx vitest run lib/league-relay lib/would-you-rather app/admin/league-relay
  lib/cron-runs.test.ts: 31 files, 428 tests passed (lib/would-you-rather rerun after a
  type fix in the new test: 135 passed).
- npx vitest run guard naming: 11 files, 71 passed.
- Not run: full suite, build, browser check. No live Discord call.
- One read-only select: nfl_game_odds holds all 18 weeks of 2026 with no null kickoff,
  which the new recap date check depends on.

ISSUE 253 (failed reads)
- lib/league-relay/load.ts: league, rosters, members, pulse ranks, players, value trends
  and FAAB median reads throw.
- lib/league-relay/relay.ts: the move, ledger, digest ledger and recap ledger reads throw.
  The digest marking write throws too. preview.ts: its move read throws.
- A waiver failure is caught around the waiver part, so trades still run. A failure in the
  transaction stream does not stop previews and recaps, and the reverse.
- The retry after a failed read now covers waivers (same age cap as trades), previews
  (only while a later tick is inside the preview hour) and recaps (only while a later
  tick is inside the recap window; the hour claim is given back with post.ts releaseHour).
- The recap ledger is read before the hour is claimed.

ISSUE 254 (admin log)
- page.tsx shows the title and the error under it.
- New retry-post-button.tsx and retryRelayPostAction in actions.ts (requireAdmin, failed
  rows only, a digest's covered rows deleted first). Browser confirm before it runs.
- New lib/league-relay/delivery.ts holds the "may have arrived" wording and test.
- No revalidatePath after a retry, so the result stays announced in place.

ISSUE 255 (failed runs recorded as success)
- relay.ts returns failedSteps: community read, league sync, a league that threw, and each
  message or part with status error. "retry" outcomes are not listed. The route already
  spreads the result, so it did not change.
- Poll route returns failedSteps: post error, post warning (below), and ingest.failures.
- lib/would-you-rather/discord.ts: IngestOutcome.failures holds only real failures (pending
  read, webhook read, Discord poll fetch other than 404, voter rows write, tally). No bot
  token, unreadable voter list and a switched-off webhook stay in errors only.
- Failed reads of the webhook and of the trade pool now throw (they read as "webhook off"
  and "no trade"). lib/cron-runs.ts unchanged.

ISSUE 357 (50 row limit)
- The window is paged with fetchAllRows, ordered processed time, created time, id. Ledger
  keys are looked up in chunks of 100. This also fixes the noted late-posting of newer
  moves behind handled ones. Player and trend reads are chunked for the larger window.
- Test: 1,200 handled moves plus 1 new one; the new one posts.

ISSUE 1344 (done with 357, as review finding 37-A requires)
- relay.ts digestParts: a list too long for one message goes out as numbered parts, every
  move in exactly one. waiver-writeup.ts takes a "part"; standouts and FAAB figures go on
  the last part. The preview shows every part.
- Each part is keyed by its FIRST MOVE, not by a suffix as one verifier suggested. The
  first part keeps the existing digest key, and a later part is found again on any tick
  because the moves before it are already marked.
- The row's payload now lists its moves.
- Once a digest starts, all its parts go in that tick even past the per-run message
  budget, so the numbering holds.

ISSUE 358 (covered but never sent)
- Moves are marked only after re-reading a digest row that is not "claimed". A failed
  claim, a lost send lease or a released claim marks nothing. A "claimed" row means the
  run is neither sent nor marked.

ISSUE 359 (429)
- post.ts: a 429 asking for 5 seconds or less is waited out once. Otherwise the row is
  deleted (guarded on id and status claimed) and retried later, if a later run could
  still send it; else it closes as error. The poll gets the short wait only, never a
  release. A send with no answer is recorded as possibly delivered and not retried.

ISSUE 360 (old recaps)
- A week is recapped only if its last stored kickoff is in the past, at most 6 days ago,
  and after the league's watermark. A failed calendar read claims nothing and is reported.
  A week with no stored kickoff is skipped silently.
- Owner should know: a league added on Tuesday gets no recap of Monday's games.
- The admin preview keeps its own week choice.

ISSUE 361 (poll that arrived)
- No answer (status 0): trade gets discord_posted_at and discord_identity_gap.
- Success with no message id: same flags.
- Both success writes are checked and retried once, then logged and returned as
  PostOutcome.warning.
- Ingest keeps the send's own error text on a poll with no message id.

NEW OR CHANGED SENTENCES (admin page, Discord, job log)
Admin page:
- "Allow retry removes a failed row so that a later run can send the message again. A
  trade or claim is only sent while it is inside the age window, and a preview or recap
  only inside its scheduled window."
- "This message may have reached Discord. Check the channel before retrying."
- "Allow retry" / "Working" (screen reader adds " of {type}, {league}, {title}")
- "This message may already be in the channel. Check Discord first. Allow retry anyway?
  It could post twice."
- "Allow this message to be sent again? It is only sent while it is still inside its
  window."
- "Retry allowed. The next run sends it if it is still inside its window."
- "Only a failed message can be retried. Reload the page." / "Not a message id." /
  "Could not allow a retry. Reload the page and try again."
Stored row errors:
- "No answer from Discord, so the message may have arrived ({detail})."
- "The send started and never confirmed, so the message may have arrived. Not retried
  automatically."
- "No answer from Discord, so the poll may have arrived ({detail}). The trade will not be
  posted again."
- "Discord returned no message id, so its votes cannot be read."
- "Could not record {the poll|the trade} after the send: {message}."
Run notes: "{n} to try again on a later run."
Preview note: "Part {i} of {n}. A run of {count} {waiver claims|free agent moves}, over
the digest threshold of {t}, so it becomes a digest."
Discord (only when a digest is split):
- Title ends ", part {n} of {total}".
- Part 1: "... Too many to write up one at a time, so here is the whole board in {total}
  parts."
- Later parts: "Part {n} of {total} of the board: more {claims|moves} from the same run in
  week {w}." (with ", every one of them from {name}" when one manager made them all).

TESTS ADDED
- lib/league-relay/relay-delivery.test.ts, load.test.ts, five cases in post.test.ts
- lib/would-you-rather/discord-post.test.ts
- app/admin/league-relay/retry-action.test.ts
- relay-processed-time.test.ts: expected order now ends with id.

PARTS SKIPPED
None.

NOTICED, NOT FIXED
- resolveRelayContext (load.ts) still swallows a failed format read and writes without
  values.
- The admin page's own reads ignore errors, so a failed log read shows "Nothing yet."
  (settings side is issue 1193).
- claimHour treats any insert error as "hour taken".
- community_leagues status updates in relay.ts ignore errors.
- loadFaabMedian reads at most 500 bids with no order.
- Issue 398 describes what 357 and 358 now fix; it can likely be closed with them.

Review fixes

Applied review-M-WF13-1.md findings 1 to 10. Not committed. No database write, no live
Discord or Sleeper call. The core.syncFailed block in relay.ts is unchanged.

CHECKS
- npx tsc --noEmit -p .: 3 errors, all in app/my-beacon/orders/[order_id]/page.tsx
  (cannot find ALREADY_OPEN, SELLER_EMAIL). Not my file. No errors in mine.
- npx eslint lib/league-relay lib/would-you-rather app/admin/league-relay: no output.
- npx vitest run lib/league-relay lib/would-you-rather app/admin/league-relay
  lib/cron-runs.test.ts guard naming: 43 files, 513 tests passed.
- Not run: full suite, build, browser or screen reader.

WHAT CHANGED
1. After a send, only the moves the stored digest row lists are marked. If any are left,
   the run stops there and a later run takes them.
2. relay.ts reads the league's digest rows (inside the age window, paged by id) before
   grouping. Moves a finished row lists are marked covered and dropped; moves a claimed
   row lists are dropped unmarked. The first-move lookup stays only for rows with no
   list. This replaces the "keyed by its FIRST MOVE" note above for matching.
3. The poll row is written first. The trade is held if there is no message id or that
   write fails twice, and the warning names the id.
4. retry-post-button.tsx: aria-disabled while working; on success focus moves to the
   result (not a live region, so read once); failures use the status region.
5. A leftover message no longer says "the whole board" and carries no standouts or FAAB
   figures.
6. A 429 that cannot be waited out stops all further sends to that webhook for the run.
7. An unknown week and a failed matchup sync are in failedSteps; after a failed sync no
   preview or recap goes out for that league.
8. resolveRelayContext throws on a failed read, including the source and format lists
   (they answer empty on failure, so empty counts as failed).
9. A dry run marks nothing.
10. Tests for each, including findings 1 and 2, the stale sweep, a 429 at part 2, send
    counts for later parts, the previous-week recap and a component test
    (app/admin/league-relay/retry-post-button.test.ts).

This also closes the first "noticed, not fixed" line above.

EVERY FINAL ADMIN SENTENCE
- "Allow retry removes a failed row so that a later run can send the message again. A
  trade or claim is only sent while it is inside the age window, and a preview or recap
  only inside its scheduled window."
- "This message may have reached Discord. Check the channel before retrying."
- "Allow retry of {type}, {league}, {title}" (button; "of ..." is screen reader only)
- "Working on {type}, {league}, {title}" (button while busy)
- "This message may already be in the channel. Check Discord first. Allow retry anyway?
  It could post twice."
- "Allow this message to be sent again? It is only sent while it is still inside its
  window."
- "Retry allowed. The next run sends it if it is still inside its window." followed for
  screen readers by "Message: {type}, {league}, {title}"
- "Retry allowed." (fallback if no message comes back)
- "Only a failed message can be retried. Reload the page."
- "Not a message id."
- "Could not allow a retry. Reload the page and try again."
- "No message was built."
Stored row errors and notes:
- "No answer from Discord, so the message may have arrived ({detail})."
- "The send started and never confirmed, so the message may have arrived. Not retried
  automatically."
- "Covered by the run digest ({key})."
Job log:
- "{league id}: the league row disappeared mid-run, or Sleeper did not say what week it
  is."
- "matchup sync failed ({error})" or "matchup sync failed (Sleeper did not answer)"
- "value source or format read failed"
- "{n} to try again on a later run."
- "No answer from Discord, so the poll may have arrived ({detail}). The trade will not be
  posted again."
- "Could not record the poll after the send: {message}."
- "Could not record the trade after the send: {message}."
- "The Discord message id is {id}."
- "Discord returned no message id, so its votes cannot be read."
Preview note:
- "Part {i} of {n}. A run of {count} {waiver claims|free agent moves}, over the digest
  threshold of {t}, so it becomes a digest."

EVERY FINAL DISCORD SENTENCE ADDED OR CHANGED
- Title: "{Waivers|Free agents}: {count} moves ({week}), part {i} of {n}"
- Leftover title: "{Waivers|Free agents}: {count} more moves ({week})", plus ", part {i}
  of {n}" if split.
- Part 1: "{opener} {count} {claims|moves} went through in week {w}, {across N teams |
  every one of them from NAME}. Too many to write up one at a time, so here is the whole
  board in {n} parts."
- Later parts: "Part {i} of {n} of the board: more {claims|moves} from the same run in
  week {w}."
- Leftover, one message or part 1: "More {claims|moves} from the same run in week {w}."
- Leftover, later parts: "Part {i} of {n}: more {claims|moves} from the same run in week
  {w}."
- When one manager made every move, the "more" sentences end ", every one of them from
  {NAME}." and " in week {w}" is left out when the week is unknown.
