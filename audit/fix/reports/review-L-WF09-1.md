# L-WF09-1 review

Verdict: pass with 3 low findings. No high or medium. Migrations 0446 and 0447 are correct and safe to apply; 0447 must be live before the code.

## Findings

1. Low. app/games/would-you-rather/page.tsx (the claimPageSlot branch) and lib/would-you-rather/route-helpers.ts claimPageSlot.
   claimRateLimitSlot fails closed: it returns false both when the limit is full and when the limiter itself failed. The page treats both as rate_limited.
   Failure case: try_claim_rate_limit errors once, and a first-time visitor opening the page is told "That was too quick. Wait a moment and try again." They did nothing quickly.
   Fix: use the limiter's onFailure callback in claimPageSlot so the page can tell the two apart, and set initialError to "server_error" for a limiter failure. That state already shows the "did not load" sentence and the same button. Add one test. (The next and vote routes have had the same confusion since before this unit; not part of this finding.)

2. Low. app/games/signal-scout/signal-scout-client.tsx, handleRefreshRound, the `!refetched.ok` branch.
   When "Refresh the round" fails, the reason goes only to the sr-only live region. A sighted player sees the button change to "Refreshing..." and back, with the old sentence unchanged.
   Failure case: the player signed out in another tab. Every refresh answers not_found, the screen never says so, and the button invites them to press it forever. The same applies to session_unchecked, whose advice to sign in again is never visible.
   Fix: put refetched.message in the visible error for the slot in refreshFor (RoundError is role="alert", so drop the separate announce to avoid speaking it twice; clear the message first so a repeat is spoken). On not_found also clear refreshFor, as resyncAfterFailure does.

3. Low. app/games/signal-scout/signal-scout-client.tsx, controls while `refreshing` is true.
   handlePurchaseHint, handleSubmitGuess and handleSkipRound return at once while refreshing, but HintControls, GuessCombobox and the Skip button are not disabled then.
   Failure case: on a slow connection the player presses "Refresh the round", then picks a player. The guess is dropped with no message. hint-controls.tsx notes that a silent no-op reads as broken.
   Fix: include `refreshing` in the disabled state of the guess box and the skip button, and disable the hint buttons too (HintControls needs a small `disabled` prop, since pendingTier names one tier).

## Migration 0447, run on the live database inside one begin/rollback call

The function calls ran as service_role. The test user was an existing account with no Signal Scout rows. Stats are points, played, won, late, failed, skipped, burned, hints, wrong; then signal streak current/best and daily streak current/best. Expected and actual matched in every case.

| Case | Expected | Actual |
|---|---|---|
| First round, win 700, 2 hints, 1 strike, Dec 1 | 1 row; 700 1 1 0 0 0 0 2 1; signal 1/1, daily 1/1; day 700, 1 round, 1 win | same |
| Same round ended a second time | no row, nothing changed | same |
| Second round same day, win 300 | 1000 points, 2 won; signal 2/2, daily stays 1/1; day 1000, 2 rounds, 2 wins | same |
| Next day, failed and burned, 3 strikes | points unchanged, failed 1, burned 1; signal 0/2, daily 2/2; guess saved as wrong | same |
| Next day, win 500 | 1500 points; signal 1/2, daily 3/3 | same |
| Missed a day, then skip | skipped 1, no guess row; signal 0/2, daily 1/3 | same |
| Next day, solved late | late 1, burned 2, 0 points; signal 0/2, daily 2/3 | same |
| Stale score, stale strikes, stale hints (three calls) | no row, round still active, nothing changed | same |
| Guess write fails (guess number taken) | error, round still active, no totals or day row | same (23505, all undone) |
| Status "active" passed in | refused | same (P0001) |
| Retry after that failure, Dec 31 after a gap | win saved once, 2300 points; signal 1/2, daily 1/3 | same |
| Jan 1, win 200 | consecutive across the year: signal 2/2, daily 2/3 | same |
| Guest win | round and guess saved, no stats or day row | same |

Two ends at once: one session can only show the second call finding nothing, which it does. By the code, a truly concurrent second UPDATE waits on the row lock, re-checks status = 'active' and matches no row. That is reasoning, not a test.

The results match applyRoundOutcomeToStreaks in lib/signal-scout/streaks.ts rule for rule.

Nothing persisted. A SELECT afterwards showed the function absent, 124 rounds, 191 guesses, 10 stats rows, 23 daily rows, the same hash over the stats table as before, 0 hidden reasons, no Dec 31 or Jan 1 rows, and the original anon grant still in place.

Other checks on 0447:
- search_path is pinned to public. EXECUTE is held by postgres and service_role only; anon and authenticated calls were refused.
- safeupdate: the only plain UPDATE has a WHERE, and the upserts are INSERT statements. I read this and did not load safeupdate.
- 8 second limit: one round by primary key, one guess, two single-row upserts. No scan.

Release order:
- Code before 0447: every correct guess, final wrong guess and skip answers 500 for players and guests. Nothing is saved, so no data is lost and the round stays open, but no round can end. Starting, hints and non-final wrong guesses still work.
- 0447 before the code: harmless. The live code never calls it.
- Undoing the code later is also safe with 0447 in place.

## Migration 0446, run in the same rolled back call
- Authenticated: own total_points readable, one row only. hidden_reason, select *, and an update were all refused.
- Anon: refused. Service role still reads the reason.
- It does not name PUBLIC, but the live table has no PUBLIC grant, so nothing is missed.
- Every reader of this table in the code uses the admin client. The me/stats route picks its fields by name and leaves out the reason, the time and the admin id. The order of 0446 against the deploy does not matter.

## #1333: skipping the vote-route half is right
The draw now leaves out trades voted on under the browser's guest id. The remaining route to a second vote is a trade already on screen in another tab, or a hand-made request, and a guest has only 2 votes by default. Returning the guest-side choice would show a second person on a shared browser what the first person picked, and would refuse them their own vote. No code change needed.

Optional question for the owner, in plain words: when someone votes as a guest and then signs in, what should happen to those guest votes?
- Leave them as guest votes (today). The person is not shown those trades again.
- Move them to the account. They would count as that person's votes, but on a shared computer someone could receive another person's votes.
My pick: leave them.

## Confirmed
- #1354: already fixed; the page uses the shared trusted address reader.
- #1330: a finished round moves a guest's streak once, an older copy is ignored, the sentences do not promise more than the two copies show. The refresh reads the existing round route, which sends the target only once the round is over.
- #1042: separate page limit, claimed before the pool and draw work; top-up after the response except on an empty pool.
- #512: shared numbers on Signal Scout (all three boards) and Long Shot (all time, streak); the first rank of a page is cached with its rows; cache keys are v2; user_id ends every ordering. Row keys are the row's index, which is unique; a user id key would send raw ids to the browser. The rank is one text node.
- #1332: only the new round id is deleted, and its clue rows go with it (on delete cascade, checked live). The error sent is the general one with no clue or player in it.
- #1156: network, 5xx, 408, 429 and unreadable replies answer 503 and write nothing. No session and refused sessions stay guests. The login page does not turn a signed-in reader away, so "Sign in again" works.
- Rate limit order is unchanged on the routes touched. No guard test or allow list was changed.
- vitest on the unit's folders: 72 files, 734 tests passed. tsc and eslint clean.

## Not checked
- No browser or screen reader pass.
- Two database sessions ending one round at the same moment.
