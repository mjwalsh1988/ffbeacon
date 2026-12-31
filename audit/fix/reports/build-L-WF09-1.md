# L-WF09-1 build report

## #1354 already fixed
app/games/signal-scout/page.tsx already derives the address through clientIp, which uses getTrustedClientIp. No change made.

## #1330 built
Files: app/games/signal-scout/signal-scout-client.tsx, round-error.tsx (new), signal-scout-client.test.tsx (new), lib/signal-scout/resync.ts and resync.test.ts (new).
After a lost reply, a server error, a duplicate guess, or "round not active" / "not found", the client reads the round again and shows what the server has: a clue that was bought opens, a finished round shows its result, and a guest's streak moves once. The buttons stay off until that read ends. If nothing can be confirmed, the error has a "Refresh the round" button. After a refresh, focus goes to the new clue, or to the clue heading. A copy older than the screen is ignored.
New sentences:
- "We could not confirm that hint. It may have taken points. Refresh the round before you buy another."
- "We could not confirm that guess. It may have counted. Refresh the round before you guess again."
- "We could not confirm the skip. Refresh the round to see if it ended."
- "We could not confirm that hint. No points have been taken so far. Refresh the round before you buy another."
- "We could not confirm that guess. It has not counted so far. Refresh the round before you guess again."
- "We could not confirm the skip. The round is still open. Refresh the round before you skip again."
- "That hint took points, but its clue has not opened. Refresh the round to check for it."
- "The round changed before that went through. It is up to date now."
- Button: "Refresh the round", "Refreshing..." while it works.
- Spoken: "Round refreshed. Score 900 of 1000. 1 of 3 bad reads used." (figures vary)

## #1042 built
Files: app/games/would-you-rather/page.tsx, page-read-failure.test.tsx, would-you-rather-client.test.tsx, lib/would-you-rather/route-helpers.ts.
The page has its own limit, 60 loads a minute per caller, claimed before the pool and draw work. Over it, no trade is drawn and the existing "That was too quick. Wait a moment and try again." shows with "Try another trade". A thin pool is topped up after the response. Only an empty pool is topped up first. lib/would-you-rather/pool.ts was not touched.

## #512 built
Files: lib/leaderboard-ranks.ts and test (new), lib/signal-scout/leaderboards.ts and test, lib/long-shot/leaderboards.ts and test, app/games/signal-scout/leaderboard-panel.tsx, app/games/long-shot/leaderboard-panel.tsx, components/long-shot/podium.tsx.
Tied players share a number in the table, matching the reader's own rank. User id is the last sort key, so pages do not repeat or drop a tied player. React row keys no longer depend on the rank. Cache keys moved to v2. The Long Shot daily board stays 1, 2, 3 because finish time already separates players.

## #1331 built
Files: supabase/migrations/0447_signal_scout_complete_round.sql, lib/signal-scout/round-engine.ts and test.
Ending a round (round, guess, totals, streaks, daily score) is one database transaction. If it fails, nothing is saved and the player can try again. The engine calls it through a narrow untyped cast, with a comment, until types are regenerated.
Read-only check of live data: 10 signed-in players with finished rounds, none with a wrong round count or points total. No repair is needed.

## #1332 built
Files: lib/signal-scout/round-engine.ts and test. When the first clues cannot be saved, the new round is deleted, so the player is not stuck on a round with no clues. Live check: 0 rounds without clues.

## #1156 built
Files: lib/auth/session-check.ts and test (new), lib/signal-scout/route-helpers.ts and test, lib/signal-scout/client.ts, the six Signal Scout routes that resolve identity (round, round/[id], hint, guess, skip, search), app/games/signal-scout/page.tsx, session-unchecked-panel.tsx (new), lib/would-you-rather/identity.ts and identity.test.ts (new), types.ts, route-helpers.ts, the next and vote routes, app/games/would-you-rather/page.tsx, would-you-rather-client.tsx.
A failed sign-in check (network, 5xx, 408, 429, unreadable) is no longer read as signed out. Routes answer 503 session_unchecked and write nothing. A refused session (signed out elsewhere, deleted account) still plays as a guest.
New sentences:
- "We could not check your sign-in. Try again in a moment. If it keeps happening, sign in again."
- Signal Scout panel heading: "Sign-in check failed". Buttons: "Try again", "Sign in again".
- Would You Rather adds a "Sign in again" link to the existing failure note.

## #1333 built in part
Files: lib/would-you-rather/identity.ts, round.ts, the next route, the page.
Trades voted on under the guest id a browser still carries are left out of the signed-in reader's draw.
Skipped: having the vote route return the guest-side choice. The two verifiers disagree on it. On a shared browser it could show one person another person's choice, which identity.ts says the design avoids. The sign-in gate copy is unchanged.

## #1117 built
File: supabase/migrations/0446_signal_scout_stats_hide_admin_columns.sql. Players could read hidden_reason, hidden_at and hidden_by on their own stats row. The migration leaves signed-in players SELECT on the other columns only and removes every other anon and authenticated grant. The game and admin code found by search reads this table with the service role, so nothing should lose access. Live now: 0 rows have a hidden_reason.

## DATABASE STEP
1. Apply 0447 BEFORE the deploy. The new code cannot end a round without it, and there is no fallback.
2. Apply 0446 at any time. Then confirm the grants, and that an authenticated reader can select their own total_points but not hidden_reason, hidden_at or hidden_by.
3. Regenerate lib/database.types.ts.
Neither file has been run anywhere. The streak and total arithmetic for a finished round now lives in 0447's SQL and no unit test covers it. Before relying on it, run complete_signal_scout_round inside begin/rollback for: a win, a failed round, a skip, a second round the same day, a first round the next day, a guest round, and a repeat call that should return no row.

## Checks
- vitest on lib/signal-scout, lib/would-you-rather, lib/long-shot, lib/auth/session-check, lib/leaderboard-ranks, app/games, app/api/games: 72 files, 734 tests passed. Only a comment was re-wrapped after that.
- tsc: no errors. eslint on those folders and components/long-shot: no errors or warnings.
- No browser check was done. The build and the full suite were not run.

## Noticed, not fixed
- The hidden-player list is not part of the Signal Scout board cache key, so hiding a player can take up to 60 seconds to show.
- loadLeaderboardPreview is unused.
- A hint purchase and a wrong guess that does not end the round still use two separate writes. #1330 tells the player when a hint took points without opening a clue, but does not give the points back.
- A guest's daily round is not given back when the clue save fails.
- signal_scout_daily_scores also has broad table grants. RLS protects its rows.
- The me/stats and leaderboards routes still ignore a failed sign-in check. They write nothing.
- loadVotedTradeIds ignores a failed read, as before, so a seen trade could be drawn again.

## Review fixes

Findings 1, 2 and 3 from review-L-WF09-1.md.

1. claimPageSlot takes onFailure. The Would You Rather page sets server_error when the limiter itself failed and keeps rate_limited for a full limit. Files: lib/would-you-rather/route-helpers.ts, app/games/would-you-rather/page.tsx, page-read-failure.test.tsx.
2. A failed "Refresh the round" now puts the reason in the visible alert and no longer sends it to the hidden live region. The message is emptied first so a repeat is spoken, and the button stays mounted so it keeps focus. On not_found the button is removed and focus moves to the clue heading. Files: signal-scout-client.tsx, round-error.tsx, signal-scout-client.test.tsx.
3. While a refresh is reading, the guess box, Skip button and all hint buttons are disabled with the native disabled state they already use. HintControls has a new disabled prop. The focused control at that moment is the Refresh button, which uses aria-disabled and keeps focus. Files: signal-scout-client.tsx, hint-controls.tsx, signal-scout-client.test.tsx.

New or changed visitor-facing sentences: none. Already existing sentences now show in new places: the Would You Rather note "The next trade did not load. Try again." for a limiter failure, and the refresh failure's own message in the Signal Scout alert.

Checks: vitest on app/games/signal-scout, app/games/would-you-rather and lib/would-you-rather: 18 files, 184 tests passed. tsc and eslint clean. No browser or screen reader pass.
