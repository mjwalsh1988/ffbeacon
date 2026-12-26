REVIEW M-WF13-1: issues 253, 254, 255, 357, 358, 359, 360, 361 and 1344

Method: code read and traced; the 21 test files for the relay, its admin page and the poll post were run (279 passed); eslint on the changed folders is clean; read-only selects on production. No live Discord or Sleeper call. The failure sequences below are traced from the code, not reproduced.

No finding is blocking. The files are shared, so this is one commit: fix the four "should fix" findings first.

VERDICTS
- 253: safe to commit as built. Finding 8 is a small gap in the same file.
- 254: not safe until finding 4 is fixed (keyboard focus).
- 255: safe to commit as built. Finding 7 is a minor gap.
- 357: safe to commit as built.
- 358: not safe until finding 1 is fixed.
- 359: safe to commit as built. Finding 6 is minor.
- 360: safe to commit as built, with one owner decision below.
- 361: not safe until finding 3 is fixed.
- 1344: not safe until findings 1 and 2 are fixed.

OWNER DECISION
A league added on Tuesday morning, or on Monday night after kickoff, gets no recap of the week that just ended. The rule comes from the verifiers' notes on 360 and matches the page's promise that nothing already in the league's history is posted. The choices are to keep that, or to make an exception for the week just ended.
Recommendation: keep it. The first recap comes a week later.

FINDINGS

1. Issues 358 and 1344. Should fix. lib/league-relay/relay.ts:690-692.
After claimAndSend, every move in this run's part is marked covered if the ledger row is finished. When claimAndSend returned "duplicate", another run sent that row, and its list can be shorter than ours.
Sequence: the cron and an admin "Run now" overlap. Run A posts a digest of moves 1 to 8. Run B synced later and sees 1 to 10 under the same first move. B's claim collides, B reads A's posted row, and B marks 9 and 10 as covered. They are never posted.
Change: mark only what the row lists: `const covered = coveredBy(sent, part.rows, () => part.rows)`, then mark `covered`. If any of part.rows is left over, break, so the next run takes the rest. Add a test in which the claim collides with a posted row that lists fewer moves.

2. Issue 1344. Should fix. lib/league-relay/relay.ts:587-635.
A digest row is found only through the first move of the unhandled group. If a digest was sent but its moves were not yet marked, and an earlier-sorting move then joins, the first move changes, the row is not found, and the same moves are posted again.
Sequence: digest(t2) posts t2 to t9; the marking write fails, or the function dies before it. t1 arrives with the same or an earlier processed time. The next run groups t1 to t9, looks up digest(t1), finds nothing and posts all nine. The same happens with a "claimed" row whose send had started. An admin retry of a failed part 1 while part 2 is posted but unmarked can do it too.
This needs two rare events together, and the waiver channel is off today, but the row already stores its move list, so the fix is small.
Change: before grouping, read this league's digest rows created since the age floor (league_id, dedupe_key containing "-digest:", paged, ordered by id). Moves listed by a finished row are marked covered and removed. Moves listed by a "claimed" row are removed and not marked. Then group what is left. Keep the first-move lookup only for rows with no list. Add the t1 to t9 test above.

3. Issue 361. Should fix. lib/would-you-rather/discord.ts, the Promise.all after a successful send in postScheduledPoll.
If saving the message id on the poll row fails twice, the trade is still marked with holdTrade(!sent.id), so discord_identity_gap stays false. The ingest later closes the poll as having no message id, its votes are lost, and the second pass of the picker can post the trade again. That is the issue's own "save right after it fails" case.
Change: write the poll row first, then call holdTrade(!sent.id || pollWriteFailed). Put the message id in the warning so the row can be repaired by hand. Add a test where the poll row write fails twice; the current fake only fails trade writes.

4. Issue 254. Should fix (WCAG 2.4.3). app/admin/league-relay/retry-post-button.tsx:35 and 49-54.
On success the focused button is removed, so keyboard and screen reader focus falls to the page body in the middle of a long table. The button is also natively disabled while working, which can drop focus sooner.
Change: give the status paragraph a ref and tabIndex={-1}, and focus it when the retry succeeds. Use aria-disabled with an early return in place of disabled. Hide " of {label}" while busy, or word it "Working on {label}", since "Working of ..." does not read.

5. Issue 1344. Minor. lib/league-relay/waiver-writeup.ts (intro and title), reached from relay.ts:667.
If part 1 posts and part 2 is held back, the next run builds the leftover moves as a new digest. It says that only the leftover moves went through and "here is the whole board", after a message titled "part 1 of 2". No move is lost or repeated, but the count is wrong.
Change: when the leftover follows a digest already on file, use an intro such as "More claims from the same run in week 3." with no "whole board" sentence.

6. Issue 359. Minor. relay.ts:531-555 and 639-660.
After a long 429 the claim is released, but the loop goes on to the next message on the same webhook, which is likely to be refused too. The digest path stops correctly.
Change: break out of the trade loop and the single-claim loop when claimAndSend returns "retry" because of a 429.

7. Issue 255. Minor. relay.ts:318-320 and 372-378.
A league skipped because Sleeper did not say the week is only a note, so a day of that is recorded as success. The result of syncLeagueMatchups is also ignored, so a failed matchup sync can lead to a preview from an old schedule, or no recap, with nothing reported.
Change: push a failedSteps entry for the unknown week. When the matchup sync returns ok: false, report it and skip that league's previews and recaps for this run. I found no numbered issue for the matchup sync result in the relay.

8. Issue 253. Minor. load.ts:496-503, resolveRelayContext.
The catch turns a failed format or source read into "no format", and the message is posted without values. See the next section.
Change: remove the try and catch. It runs before any claim, so a throw means the next run tries again.

9. Issues 358 and 357. Minor. relay.ts:622-634.
A dry run can call markCoveredByDigest and write to the ledger, against the comment at line 153. No caller passes dryRun today.
Change: skip the marking when p.dryRun is set.

10. Tests. Minor. Missing cases: a claim closed by the stale sweep whose listed moves are then covered (the fake database's lt filter matches nothing, so the sweep never runs in these tests); a 429 on part 2 with part 1 posted; the number of sends in "keeps a later part's key" (relay-delivery.test.ts:334); a recap whose latest final week is the previous one on a Tuesday; the retry button itself.

THE QUESTIONS ASKED

Paging (357)
- The order ends in id, ledger lookups are in chunks of 100, and a failed page throws. The league sync finishes before the read. A move that goes through mid-read sorts last. A repeated trade would collide on its ledger key, and a skipped move is found on the next run. I found no skip or repeat problem.
- The 1,201 move test fails without the fix: with no paging, the fake returns 1,000 rows and the new move is not seen. relay-processed-time.test.ts pins the order, id last. No test moves rows between pages; the pinned order is the guard.
- The builder is right that this also fixes the late posting of newer moves.

Real volumes
- There is 1 community league. Its busiest day is 22 moves and its busiest week is 43. Its largest runs are 9 waiver claims and 5 free agent moves.
- 712 relay runs in 30 days: longest 5.7 seconds, none failed. The route limit is 300 seconds.
- Across every stored league the largest runs are 175 waiver claims and 334 free agent moves, so splitting matters if a busier league is nominated.
- Live settings: 24 hour window, 5 messages per league per run, digest above 3 moves, waiver channel off. The ledger holds no digest rows, so no old rows need handling.

Split digests (1344)
- A part is posted, read back and marked before the next one starts, so a changed set of moves normally cannot repeat a posted part. Findings 1 and 2 are the exceptions.
- Sending past the message budget is bounded by the size of the run, not by a clock. At 25 to 30 moves a part, 334 moves is roughly 12 messages. A 429, a failed claim or a lost lease stops it.
- Killed halfway: finished parts are marked. The part in flight stays "claimed" and holds back only its own group. Once it is 15 minutes old, a sweep either releases it (send never started) or closes it as "may have arrived" and its listed moves are covered. Later parts go out on a later run. Nothing is sent twice, apart from finding 2.
- Size: title, author, description, footer and fields are summed, with a 5 percent margin on the 6,000 total and a check against each cap. JavaScript length is never lower than a character count, so it errs on the safe side. The trial wording assumes 99 parts, the longest case. No problem found.

Unknown outcome in lib/discord.ts
- Handled correctly. The relay does not read unknownOutcome; it treats every status 0 as "may have arrived", closes the row and never resends. The poll post does the same and holds the trade.
- A connection that never opened is also closed as "may have arrived", so that message is lost unless an admin allows a retry. The verifiers asked for retries on 429 only, so this is right.

Recaps (360)
- The verifiers ask for the last kickoff to be "within the past few days and after the watermark". Six days fits: on Tuesday the week just played is under a day old and the week before is over seven, so a week not yet final does not bring back an older one.
- The last regular season week is recapped as normal. Playoff weeks were never recapped and still are not. A league whose first sync is late loses the recap only if the sync misses the whole Tuesday window.
- The calendar holds all 18 weeks of 2026.

Allow retry (254)
- requireAdmin runs first, the id is checked, and only a row in "error" is deleted, with the status checked again in the delete. Covered rows go first; if the second delete fails, the next run marks them again.
- It can cause a double post only when the first message did arrive. The page and the confirm box both say so for no-answer, unconfirmed and 5xx failures.
- The accessible name includes the type, league and title, the target is 44 px, and the status region is always present. Focus is finding 4.

Noticed, not fixed
- resolveRelayContext: not named in 253, but it is the same fault in a file 253 lists. Fix it here (finding 8).
- Admin page reads: issue 1187, which names this page.
- claimHour: issue 561, which describes it exactly.
- Also seen: a failed format read inside trade grading (lib/signal-check/format.ts) still makes a trade "nothing worth writing" for good. Issue 285 covers that file. Its fix should make the relay retry.
- A failed transactions fetch shown as synced is issue 1158. A failed settings read shown as "switched off" is issue 1193.

Issue 398
- The builder is right. Both halves (covered without a digest row, and the 50 row limit) and the ignored read errors are fixed here. Close it with 357 and 358 once finding 1 is in.

LOOKED AND FOUND NOTHING
- The 429 wait and release: the delete is guarded on id and status, and the poll is never released.
- The split between real poll failures and expected fallbacks (255), and the poll route's failedSteps.
- The preview's use of the same digest parts.
- Punctuation and wording of the new sentences, apart from "Working of" in finding 4.
