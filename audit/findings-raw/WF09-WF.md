Reviewed: 91 files, about 16,400 lines. Skipped: part of one file (lib/signal-scout/clues.ts lines 51 to 439, the clue catalog and types) and these files, not opened: all test files; lib/long-shot/templates, lib/long-shot/history other than answers.ts, and lib/long-shot/{settings,tiers,random,rates,completed-week}.ts (puzzle building); lib/signal-scout stats bundle and settings loaders; lib/would-you-rather Discord files (poll text, schedule, routing) and grade.ts and settings.ts; most display-only components in app/games and components/long-shot; app/admin/signal-scout and app/admin/would-you-rather screens (only the hide-user lines of the Signal Scout actions were seen, through a search); migrations 0123, 0130, 0228 to 0232 and 0363. Migration 0274 was searched, not read in full. The background inventories in audit/recon were not read. Everything below is a code trace only; nothing was run and no database was queried.

## Flow map

Signal Scout (guess the player from clues)

1. The player presses the start button: app/games/signal-scout/signal-scout-client.tsx:179. It calls app/api/games/signal-scout/round/route.ts.
2. The route refuses requests without the site's own header and refuses suspended accounts. It works out who is playing (signed in, else a guest cookie) in lib/signal-scout/route-helpers.ts:148, then checks the game and guest switches (round/route.ts:69-75), an unfinished round (:77), one start per 5 seconds (:85), and the guest daily limit inside one database function (:95-109, migration 0131).
3. lib/signal-scout/round-engine.ts:827 picks the hidden player, saves the round (:852), then saves every clue in a second write (:904). Only the free clues go back to the browser. The hidden player and the locked clue text do not.
4. Buying a hint: client :275, route round/[id]/hint/route.ts:52 (one per 6 seconds, :86), engine :927. The score is taken first (:981), then one clue is opened (:996).
5. Guessing: client :413, route round/[id]/guess/route.ts:77 (one per 2 seconds), engine :1065. The round is updated first, only if it is still active and the score has not changed. Then the guess row is saved, then the player's totals. The answer is sent only after the round is finished.
6. Skipping: client :469, engine :1152. No rate limit, but a round can be skipped only once.
7. Totals, streaks and the daily score: round-engine.ts:738-816. Signed-in players only. Guest streaks live in the browser.
8. Boards: lib/signal-scout/leaderboards.ts:130 (rows), :339 (your rank). Hidden accounts are left out and raw user ids are not sent.

Long Shot (daily rarity game, signed-in only)

9. Start: app/api/games/long-shot/attempt/route.ts, then lib/long-shot/attempt.ts:471. One Hurry-Up per day and one open game at a time, both held by database rules (migrations 0366 and 0369).
10. A prompt is served at attempt.ts:370. Saving the pending answer row (:421) starts the clock on the server, so reloading does not reset it. Only the prompt text is sent, never the list of right answers.
11. Answer: attempt/[id]/answer/route.ts, then attempt.ts:554. The server scores it, saves it only if it is still waiting (:598-613), moves the game on (:615), counts the answer for the room (:617), and finishes the game after the last prompt (:621). The room figures are read only after that (:623).
12. Finishing records totals and streak once through lib/long-shot/stats.ts:19 and the function in migration 0369. If that fails, the next page load repairs it (lib/long-shot/page-state.ts:48).
13. The next night app/api/cron/long-shot-settle/route.ts pays the Lone Signal bonus once per game through lib/long-shot/settle.ts, and resets missed streaks.
14. Film Room practice uses settled past days, or today after the player's own Hurry-Up is over (attempt.ts:447-469). It never touches totals.

Would You Rather (vote on a real trade)

15. The first trade is drawn on the server: app/games/would-you-rather/page.tsx:113-141. Later ones come from app/api/games/would-you-rather/next/route.ts:102-121. No tally, value or verdict is sent with the trade.
16. Vote: app/games/would-you-rather/would-you-rather-client.tsx:222, then app/api/games/would-you-rather/vote/route.ts:102-183. Signed-in votes are held to one per trade by a database rule. Guest votes go through one database function that checks the allowance and saves the vote together (migration 0326).
17. The results are built only after the vote is on record. A repeat vote returns the first one and changes nothing.

What was checked and found sound: answers do not reach the browser before the player's answer is recorded in any of the three games; the browser never sends a score; another person's round id gets the same "not found" as a made-up id; repeat presses and two tabs cannot pay a round twice; the write functions are closed to site visitors by name; guest vote and guest round allowances hold even when the cookie is thrown away.

## Manual test steps

These are for the owner to do by hand. None of them sends an email or charges money in the code read. All of them write to the live database, so note the time of each play for cleanup.

1. Signal Scout, signed out. Start a round. Writes one round, its clues, a guest cookie and counter rows. Reload: the same round should come back.
2. Buy two hints within 6 seconds. The second should be refused with a "Too fast" message (see WF09-WF-10). Writes the score change and one opened clue.
3. Buy a hint, and turn the network off just after pressing. Turn it back on and buy the same tier again without reloading, then reload. Check whether two clues were charged and one was hidden until the reload (WF09-WF-01).
4. Guess wrong once, then skip. Writes one guess row and ends the round. As a guest, no totals are saved.
5. Keep starting rounds until the daily guest limit message appears. Clear cookies and try again: it should still refuse, because the network address is counted too.
6. Signal Scout, signed in. Note your total points, win a round, and check that the total, the daily board and the streak all moved once. Writes your totals row and your daily row.
7. Long Shot, signed in. Play Hurry-Up: answer one, let one time out, and reload in the middle of one (the clock should carry on). Writes one game, its answers and room counts. On finishing, writes totals and streak.
8. Start Film Room and press End practice. Writes a practice game marked abandoned. Totals must not move.
9. The next day, check that the Yesterday panel shows the bonus and that the total rose by that bonus only.
10. Would You Rather, signed out. Vote until the sign-in panel appears. Clear cookies and try again: a new vote should be refused. Writes vote rows and raises the public tally.
11. Vote on a trade signed out, sign in, and see whether that same trade can be offered again (WF09-WF-08). Double click a vote: only one vote should count.

## Findings

### WF09-WF-01
- Category: Write flow
- Severity: Medium
- Title: A dropped connection while buying a hint can charge the player for a clue they do not see
- What is wrong: When a Signal Scout hint request loses its reply, the server may already have taken the points and opened the clue. The page only shows an error and keeps the old score and old clues. If the player presses the button again, a second clue is bought, and the first stays hidden until they reload. Guessing has the same gap: a retry says "You already guessed that player" while the score and strikes shown are out of date.
- Location: app/games/signal-scout/signal-scout-client.tsx:361, :464 and :507; lib/signal-scout/client.ts:115-120; lib/signal-scout/round-engine.ts:981-1010
- Evidence: Only round_not_active and not_found fetch the round again (:350 and :453). Network and server errors fall through to `setHintError(result.message)`. Even on that refetch, a round that is still active is thrown away and only the message is shown (:352-357).
- How checked: code trace only
- Proposed fix: On a network error, a server error, guess_duplicate or round_not_active, fetch the round again and show whatever the server says, active or finished. The server keeps the opened clue, so nothing is lost.
- What the fix could break: Very little. It is one extra read after a failure. The error message must still be announced after the refreshed state is shown.
- Needs database change: no
- Effort: small
- Confidence: high, because both the client branches and the write order are explicit

### WF09-WF-02
- Category: Write flow
- Severity: Medium
- Title: A finished Signal Scout round can lose its points and streak for good
- What is wrong: When a round ends, the round is marked finished first, and the player's totals, streak and daily score are saved in later separate steps. If one of those steps fails, the win is on record but the points never reach the player's total or the boards. Nothing goes back to fix it. The code notes describe this as an accepted tradeoff, but they call it "one round behind", and the missing round is never added later.
- Location: lib/signal-scout/round-engine.ts:1132-1141, :1106-1115, :1157-1166, :790-815; accepted in the notes at :34-42
- Evidence: `completeRoundTransition` commits, then `insertGuess` and `applyStatsAndStreaks` run and can throw. A retry is refused because the round is no longer active (:1073). Long Shot has a repair marker for the same case (lib/long-shot/stats.ts:4-8); Signal Scout has none.
- How checked: code trace only
- Proposed fix: Finish the round, save the guess and update both totals tables in one database function. A smaller choice is a "stats recorded" marker on the round plus a repair on the next page load, copied from Long Shot.
- What the fix could break: Streak rules would need to match the current ones exactly. A repair that runs late must not move the streak date backward.
- Needs database change: yes
- Effort: medium
- Confidence: high on the gap, low on how often it happens, because no logs were read

### WF09-WF-03
- Category: Security
- Severity: Medium
- Title: Signal Scout's guest speed limits can be avoided, and the table behind them only grows
- What is wrong: A guest is known by a cookie the visitor sends, and any well-formed id is accepted. The speed limits on search, guess and hint count per cookie, so a script that sends a new id each time is never slowed down. Each new id also adds a permanent row to a counter table, even when the round it names does not belong to it. The daily limit on guest rounds still holds, because that one also counts the network address.
- Location: lib/signal-scout/route-helpers.ts:160-171 and :212; app/api/games/signal-scout/search/route.ts:89; app/api/games/signal-scout/round/[id]/guess/route.ts:77; app/api/games/signal-scout/round/[id]/hint/route.ts:86; supabase/migrations/0131_signal_scout_activity_counters.sql:77
- Evidence: The limit key is `guest:${identity.guestId}`, taken straight from the cookie. A search of migrations, app, lib and scripts found no code that deletes from signal_scout_activity_counters.
- How checked: code trace only
- Proposed fix: For guests, also claim a slot under the salted network address hash, with a looser limit so shared networks still work. Add a cleanup of counter rows older than a few days to an existing nightly job.
- What the fix could break: Guests behind one shared address (a school or an office) could slow each other down if the shared limit is too tight. The cleanup must keep today's rows, because the daily guest limit reads them.
- Needs database change: no (the cleanup can be a plain delete from an existing job)
- Effort: small
- Confidence: high on the code, medium on impact, because any hosting-level protection was not checked

### WF09-WF-04
- Category: Write flow
- Severity: Low
- Title: A failed round start can leave a Signal Scout round with no clues
- What is wrong: The round is saved first and its clues second. If the clue save fails, the player is left with an open round that has no clues to read and no hints to buy. Starting again just brings that same empty round back. The ways out are blind guesses or a skip, and a skip resets the streak. A guest has also spent one of the day's free rounds.
- Location: lib/signal-scout/round-engine.ts:852-906; app/api/games/signal-scout/round/route.ts:77-83 and :95-111
- Evidence: `if (clueInsertError) throw clueInsertError;` runs after the round row is saved, with no cleanup. The next start finds the active round and returns active_round_exists.
- How checked: code trace only
- Proposed fix: If the clue save fails, delete the round just created before returning the error. Saving both in one database function is the fuller fix.
- What the fix could break: The delete must target only the round id just made. If the delete also fails, the player is where they are today.
- Needs database change: no for the small fix
- Effort: small
- Confidence: high on the gap, low on how often it happens

### WF09-WF-05
- Category: Security
- Severity: Low
- Title: A player hidden from the Signal Scout boards could read the admin's private reason
- What is wrong: When an admin hides a player, the reason and the admin's account id are stored on the same row the player is allowed to read about themselves. The site does not show it, but a signed-in player could ask the database for their own row directly. The project rule says admin-only notes must not sit on a table a customer can read. Long Shot already closed the same gap.
- Location: supabase/migrations/0128_signal_scout_user_stats.sql:49-51 and :66-69; app/admin/signal-scout/actions.ts:133-135; compare supabase/migrations/0368_long_shot_tallies_stats_rpcs.sql:74-82
- Evidence: Policy signal_scout_user_stats_select_own allows the own row, and row rules do not hide columns. A search of migrations 0100 to 0499 found no later grant change for this table; 0274:187 only rewrites the same policy.
- How checked: code trace only
- Proposed fix: Copy the 0368 approach: remove table-level read for signed-in users and grant back only the game columns. Check first that no page reads this table with the visitor's own login.
- What the fix could break: Any signed-in read of all columns with the visitor's login would fail. The game code read here uses the server's own access and would not be affected.
- Needs database change: yes
- Effort: small
- Confidence: medium, because live grants were not queried and could differ from the migrations

### WF09-WF-06
- Category: Write flow
- Severity: Low
- Title: Would You Rather can say "Nothing was recorded" when the vote was saved
- What is wrong: If the reply to a vote is lost on the way back, the page says nothing was recorded. The vote may well be in the tally. The retry button then loads a different trade, so the reader never sees the result of the vote they cast, and a guest may have used a free vote without knowing.
- Location: lib/would-you-rather/client.ts:52-57; app/games/would-you-rather/would-you-rather-client.tsx:187-190, :248-250 and :590
- Evidence: Every network failure becomes `server_error`, and that case announces "That did not go through. Nothing was recorded." The vote route goes out of its way to avoid this same false message (vote/route.ts:139), but it cannot help when the reply never arrives.
- How checked: code trace only
- Proposed fix: After a failed vote, make the retry button send the same vote again. The server treats a repeat as already voted and returns the result. At the least, change the wording to say the vote may not have been saved.
- What the fix could break: Little. The retry needs to remember whether the failure came from a vote or from loading the next trade.
- Needs database change: no
- Effort: small
- Confidence: high, because the client mapping is explicit

### WF09-WF-07
- Category: Write flow
- Severity: Low
- Title: A failed room count in Long Shot can wrongly earn the rare-answer bonus
- What is wrong: The player's answer is saved first, and the count of how many people gave that answer is raised in a separate step. If that second step fails, it is never retried. That night a missing count is read as zero, so a common answer can look unique and earn the bonus. The player also sees an error in place of the result.
- Location: lib/long-shot/attempt.ts:598-618 and :393-398; lib/long-shot/settle-math.ts:36-37
- Evidence: The repair in serveNext only moves the game forward and does not redo the count. Settlement uses `?? 0` and then `if (count / total < settings.bonus.lone_share)`.
- How checked: code trace only
- Proposed fix: At settlement, count the saved answers directly in place of the running tally, or rebuild the tally from the answers just before paying. Treat a missing count for a saved correct answer as at least 1.
- What the fix could break: Settlement would read more rows, so it needs paging past 1,000. The figures shown during the day could differ slightly from the settled ones.
- Needs database change: no
- Effort: medium
- Confidence: high on the logic, low on how often it happens

### WF09-WF-08
- Category: Write flow
- Severity: Low
- Title: Someone can vote on a trade as a guest and again after signing in
- What is wrong: Guest votes and signed-in votes are kept under different ids and are never joined. After signing in, a trade the person already voted on can be drawn again, and a second vote counts in the public tally. The sign-in panel tells readers that signing in lets a vote be counted once per person. The guest allowance keeps the number small (2 by default).
- Location: lib/would-you-rather/round.ts:160-175; lib/would-you-rather/identity.ts:92-108; app/games/would-you-rather/sign-in-gate.tsx:46
- Evidence: The list of trades already voted on is read by user id or by guest id, never both. The guest cookie is used only by the game's page, routes and identity file, and none of them moves guest votes to the account.
- How checked: code trace only
- Proposed fix: When a signed-in reader still has the guest cookie, also leave out trades voted on under that guest id, and refuse the vote route the same way.
- What the fix could break: Two people sharing one browser would share that exclusion, which costs them a couple of trades at most.
- Needs database change: no
- Effort: small
- Confidence: high, because both ids are handled separately everywhere they were found

### WF09-WF-09
- Category: States and resilience
- Severity: Low
- Title: A login service hiccup can make a signed-in player play as a guest
- What is wrong: Signal Scout and Would You Rather ask the login service who the player is, and ignore an error from it. If that check fails for a moment, a signed-in player is treated as a guest. Their round or vote is then saved to a guest id and never reaches their totals.
- Location: lib/signal-scout/route-helpers.ts:151-166; lib/would-you-rather/identity.ts:93-107
- Evidence: Both read only `data: { user }` and drop the error. The suspension check on the same request already knows the user id from a local check (lib/account-tracking/reader-access.ts:27-31), so the two can disagree without anyone noticing.
- How checked: code trace only
- Proposed fix: If the local check says the reader is signed in but the login service returns no user, answer with a temporary error in place of guest play.
- What the fix could break: A person whose login was just revoked could see an error until their session clears, so the message should suggest signing in again.
- Needs database change: no
- Effort: small
- Confidence: medium, because how often the login call fails is not known

### WF09-WF-10
- Category: General bugs
- Severity: Low
- Title: Buying two hints quickly is refused with advice that does not work
- What is wrong: Hints are limited to one every 6 seconds, but the message says to give the signal "a second" and try again. A player who waits one second is refused again. The hint buttons show no wait time, so a normal player can press several times with no idea why.
- Location: app/api/games/signal-scout/round/[id]/hint/route.ts:25 and :86; lib/signal-scout/client.ts:68; app/games/signal-scout/hint-controls.tsx:93-108
- Evidence: `const HINT_WINDOW_SECONDS = 6;` against "Too fast. Give the signal a second and try again." The button states cover locked, exhausted, limit reached and pending, not a wait.
- How checked: code trace only
- Proposed fix: Give hints their own message, such as "Hints are limited to one every 6 seconds. Wait a moment and try again." Or shorten the wait to 2 seconds like guesses, since a round already caps the number of hints per tier.
- What the fix could break: Nothing of note.
- Needs database change: no
- Effort: small
- Confidence: high, because both values are plain in the code

### WF09-WF-11
- Category: Write flow
- Severity: Low
- Title: A Long Shot bonus could be overwritten if a game finishes at the same instant
- What is wrong: When a player finishes a game, the code reads their totals, adds the new points, and writes the totals back as fixed numbers. The nightly bonus job adds to the same total. If yesterday's bonus lands between the read and the write, it is wiped out and is not paid again, because that game is already marked settled. The window is a fraction of a second once a night.
- Location: lib/long-shot/stats.ts:30-70; supabase/migrations/0369_long_shot_atomic_writes.sql:94-102, compare :135-139
- Evidence: Recording uses `total_points = excluded.total_points`. Settlement uses `long_shot_user_stats.total_points + excluded.total_points`.
- How checked: code trace only
- Proposed fix: Have the recording function add this game's points, days and Long Shots to the stored totals, the way settlement does, and work out the streak while the row is locked.
- What the fix could break: The function's inputs change, so the code and the migration must go out together, and the streak rules must stay the same.
- Needs database change: yes
- Effort: medium
- Confidence: high on the logic, and the chance of it happening is very small

### WF09-WF-12
- Category: Performance
- Severity: Low
- Title: Loading the Would You Rather page does the heavy work with no limit
- What is wrong: Opening the page draws a trade, builds it, may top up the pool of trades, and raises a "served" counter. The button that loads the next trade does the same work but is rate limited. A script that reloads the page skips that limit and also skews how often each trade is counted as shown. Shared caching and a one minute cooldown after an empty top-up keep the cost down.
- Location: app/games/would-you-rather/page.tsx:113-141; app/api/games/would-you-rather/next/route.ts:88-121
- Evidence: page.tsx:120 calls `growPool`, :135 `loadRound` and :140 `markServed` with no claim before them.
- How checked: code trace only
- Proposed fix: Move the pool top-up on the page to after the response is sent, and claim the same limit as the next button. When over the limit, show the start state and let the button load the trade.
- What the fix could break: If the limit is too tight, a real reader who refreshes a few times would see an empty start state.
- Needs database change: no
- Effort: small
- Confidence: medium, because the real cost and the hosting-level bot rules were not measured

### WF09-WF-13
- Category: General bugs
- Severity: Low
- Title: Tied players can see two different ranks for themselves
- What is wrong: The table numbers rows one after another, while the "your rank" line gives tied players the same rank. With three people tied for first, the third row says 3 and that player's own line says 1. The code notes say shared ranks are intended for the line, but the table does not follow the same rule. Separately, the Signal Scout boards have no final tie-breaker, so tied players could repeat or be missed between pages.
- Location: lib/signal-scout/leaderboards.ts:291, :306, :322 against :359-368, :388-396, :416-424; ordering at :146-148, :158-160, :169-170; lib/long-shot/leaderboards.ts:172 against :213-226
- Evidence: Table: `rank: offset + index + 1`. Your line: `rank: 1 + (count ?? 0)`, counting only strictly higher scores. Long Shot's daily board avoids this by ranking on finish time too (:200).
- How checked: code trace only
- Proposed fix: Pick one rule for both. The simplest is to give tied rows the same number in the table. Add user_id as the last sort key on all three Signal Scout boards, as Long Shot does.
- What the fix could break: Some displayed ranks would change. Shared ranks across a page boundary need the count of better scores for the first row.
- Needs database change: no
- Effort: small
- Confidence: high, because both formulas are in the code

### WF09-WF-14
- Category: Code health
- Severity: Suggestion
- Title: The Signal Scout page and its routes read a guest's network address in different ways
- What is wrong: The page works out "rounds left" using a part of the address header that a visitor can write themselves. The routes that enforce the limit use the site's trusted reader. The limit itself is safe, but the number shown can be wrong.
- Location: app/games/signal-scout/page.tsx:101-105; lib/signal-scout/route-helpers.ts:93-95; lib/client-ip.ts
- Evidence: `xff.split(",")[0]?.trim() ?? "unknown"` on the page, against `getTrustedClientIp(req)` in the routes.
- How checked: code trace only
- Proposed fix: Use the shared trusted helper on the page, with a version that accepts the page's headers.
- What the fix could break: Nothing of note.
- Needs database change: no
- Effort: small
- Confidence: high, because the two code paths are plainly different
