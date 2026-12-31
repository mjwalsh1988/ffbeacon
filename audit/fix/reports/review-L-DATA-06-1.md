Review: L-DATA-06-1 (#497, #1034, #498)

Verdict: #497 and #1034 pass. #498 works on day one and meets the owner note, but needs one fix so it does not stall.

Findings

1. Medium. lib/would-you-rather/pool.ts, growPoolOnce (recent sample, then fallback).
   The fallback to older trades runs only when the recent window holds no usable trade at all.
   "Usable" means two-sided and not pooled, so a recent trade that can never be admitted (a
   defender or kicker, pick for pick, a redraft trade holding picks) stays usable for its whole
   30 days. Rejects are not remembered.
   Failure case: the last 30 days hold trades with an unpriced player (6 at a read-only check,
   before counting pick-only trades). Once the gradeable recent trades are pooled, every pass
   grades those same rejects, inserts 0, and never reaches the several thousand unpooled trades
   from September to November. growPool is shared, so the admin button, npm run wyr:pool and the
   low-water top-up stall the same way; before this change they sampled the whole table.
   Fix: when a recent pass inserts nothing and did not fail, run the all-trades sample once in
   the same growPoolOnce call (or force it on the next pass of the same run). Keep the deadline.
   Add a test where the one recent trade does not grade and an older one does.

2. Low. lib/would-you-rather/pool.ts, scheduledTopUp (note).
   The combined note is the first pass's note, not the failed pass's. If pass 1 returns "None of
   the sampled trades could be graded." and pass 2 fails on a read, the failure email says "pool:
   None of the sampled trades could be graded." and hides the error.
   Fix: take the failed pass's note first, then any note. Add a test.

3. Low, for the owner, no code change needed. Discord routing of chopped trades.
   The build report names redraft only. The live settings have no chopped channel, so chopped
   trades use the fallback webhook, which is the same webhook as dynasty. The last 30 days hold
   12 trades from 3 chopped leagues, and they can now enter the pool and post in the dynasty room.
   Fix: tell the owner, who can pick a chopped channel at /admin/would-you-rather.

Confirmed
- #497: page, loadStreaksForRound and the stats route share one helper (today or yesterday
  Eastern, else 0). Both selects read last_played_date. Stored value and round math unchanged.
- #1034: the new description is true; the game draws a player per round.
- No league iteration: each pass reads one window of trades and grades one league.
- Order and time: post, ingest, top-up. No pass starts after 45 seconds of a 120 second limit.
  The 176 recorded runs of this job took 3.1 seconds at most, before the top-up existed.
  A single pass has no timeout of its own.
- Top-up hours (5, 11, 17 Eastern) do not meet the live posting hour (19).
- The first redraft trade posting to the redraft channel is intended: the brief's Risk and
  verifier notes put it to the owner, who approved the scheduled top-up. Redraft and best ball
  redraft are routed to their own webhook in the live settings.
- A failed count, sample, pooled lookup, league read or insert is marked failed, not empty.
- No guard test or allow list touched; the round-engine test edits only add the date the new
  select reads.
- npx vitest run for would-you-rather, signal-scout, the stats route and the cron: 33 files,
  506 tests passed.

Not checked
- npx tsc finished after the first report: no errors in this unit's files. It fails on two
  errors outside it, lib/commerce/deliverables.test.ts lines 162 and 169 (upload_state typed
  as string).
- The top-up against the live database (it writes), and the browser.
- Whether the two webhooks are switched on.
