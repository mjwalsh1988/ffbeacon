Second review L1-DATA-04-05 (review fixes only)

Verdict: approve after fixes. 1 medium, 2 low. First-review findings 1 to 6 are fixed. The warm-view
wait goes past what the owner approved and has to come out.

Findings

1. Medium. lib/manager-ledger/derived-pass.ts:50-81, app/leagues/[league_id]/decisions/page.tsx:202
   and 321. Warm Decisions views now wait. Before this wave LedgerSection called
   refreshManagerLedger at once on every view. Now every view waits for movesStored. The owner
   approved the wait on a fresh view only, and the brief says "Leave the order as it is on a warm
   view".

   Added cost per warm view, before grading starts:
   - Finished (frozen) or settled league: 1 added read (readCaptureState). The ledger also waits for
     the pass's first read wave, so two database round trips in a row. A signed-out view that skips
     the pass has 1 added read and one round trip. No Sleeper wait.
   - In-season league mid-sync on this server: the view joins the running pass, gets no callback, and
     waits for all of it, rankings and Power Pulse included. Up to 20 seconds, then 1 read. A finished
     league pays this too when it joins a pass that is slow for another reason.
   - Warm league whose capture is owed (the last try did not fully land and is over 15 minutes old):
     this view pulls and now waits for that capture, up to 20 seconds. That includes leagues that miss
     only scores or a bracket, which has nothing to do with moves. 338 unfrozen leagues have a capture
     that has not landed since their last sync today. A warm view is one within 60 minutes of that
     sync, so only the ones in that window are affected at any moment.
   - Capture running on another server: 1 added read, two round trips, and normally no protection. The
     record says "attempted just now", captureIsOwed is false, and the partial rows are graded as
     before. The added read buys nothing here unless the previous capture failed. If this view
     lands between the core stamp and the attempt stamp, it pulls as well and can wait 20 seconds.
   These are counts from the code. Real times were not measured.

   What to revert: when resynced is false, movesStored must not depend on the pass, the callback or
   the timer.
   - In startLedgerDerivedPass, for a warm view, start the pass and return movesStored already
     settled. Keep the wait, the callback and the 20 second cap for resynced views only.
   - To keep the guard after a failed capture at no added read: add capture_error and frozen_at to the
     leagues select decisions/page.tsx already makes (both are in the generated types, and
     capture_error is readable by anon and authenticated) and settle to false only when the league is
     not frozen and capture_error names transactions or draftSelections. Do not use captureIsOwed for
     this: on a warm view it would hide the grading for leagues missing only scores.
   - Correct the page header comment, the capture-notice comment if needed, and the tests. Add one:
     a warm view whose pass never settles still answers at once.

2. Low. lib/manager-ledger/derived-pass.ts:73-76. On a fresh view the timeout always answers false,
   even when the capture landed. Two readers open a stale league together: both read as fresh, the
   second joins the first one's pass and gets no callback. If rankings and Power Pulse push the pass
   over 20 seconds, the second reader is told the newest moves "could not be brought in yet, so nothing
   new has been graded", while the moves are stored and the first reader's view graded them.
   Fix: at the timeout call captureHasLanded for a fresh view too. It is safe for a capture that is
   still running, because its completed stamp is older than the sync. The existing timeout test needs
   a record with no completed stamp, plus a new case for a joined pass whose capture landed.

3. Low. app/leagues/[league_id]/lineups/page.tsx:744 with
   components/league-lineups/season-context.tsx:56-69. When the guard skips grading and no ledger is
   stored, the season panel says "No week of this season has settled yet." and "Fills in after your
   first settled week." In week 10 that is false. Before the guard the ledger was graded there.
   Failure case: a league opened for the first time on Lineups, with one transaction week unanswered.
   Fix: pass the guard's answer to SeasonContextPanel and, with no ledger, say "Grading waits until
   this league's newest moves are in." Add a test.

Answers

Lineups guard. Keep it. Lineups stores the same league_manager_ledger_cache rows as Decisions, so
without it a failed capture is graded there and the short counts are stored for both pages. The
fingerprint would correct it later, so it prevents a temporary wrong answer, not a permanent one. It
costs 1 read and one round trip on every Lineups view, after a pass the page already waited for, and
adds no capture wait. It sits in the season section's own boundary, so the lineup board is not held.

Failed or timed-out capture. On a fresh view "failed" and a timeout both settle to false, a promise
settles once, and refreshManagerLedger runs only on true. A capture that finishes after the cap stores
moves and never a ledger. A failed record is replaced by the next capture, and a draft that never
answers is dropped after 3 tries, so grading is not blocked forever. The transactions and draft
outcomes are the right two to use.
Still open and older than this wave: the Refresh endpoint (pulseLeague, lib/league-pulse.ts:511)
grades beside its own capture, so it can store a short ledger. The fingerprint corrects it on the next
Decisions view. The first review and the brief accepted the separate-request case.

Notice. One per page, in a status region present from the first paint, plain text, theme tokens only.
The words are true after a failure and after a capture that is still running. They are false only in
finding 2.

Rules. No cron touches this. The ledger is still computed on view only, and its skip path still clears
and stores nothing. No cached shape changed.

Rookie sentence. True in all four forms. The key comes from the active board, the numbers are a
ranking place and a board pick, and "FantasyPros rookie rankings" stays. Sleeper keys keep their words.

Power Pulse empty state and the tests for findings 5 and 6 are right. The onCaptured tests hold
rankings and Power Pulse open, so moving the call would fail them.

Checks
- npx tsc --noEmit -p . : exit 0, no errors in any file. The two errors reported in
  components/player-profile/positional-finishes.test.tsx are gone.
- 18 test files, 262 tests pass.
- Database: two SELECT queries, nothing written.

Not checked: a browser, a screen reader, or real capture times.
