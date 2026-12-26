# Review M-WF09-1 (issue 231)

Verdict: the limits and the deletion are correct and safe. Fix finding 1 before
commit, because the deleted count is not actually recorded anywhere. 0 high,
1 medium, 5 low.

## Findings

1. Medium. app/api/cron/recalculate-derived/route.ts:291-304. The deleted count
   does not survive to the run ledger.
   - What is wrong: the count is only a field of the job's result.
     lib/cron-runs.ts:833 caps a stored result at 2048 bytes and replaces later
     fields with a marker. The last four runs (Dec 22 to 25) were all truncated,
     about 2,500 bytes stored, and the neighboring rateLimitLedgerRowsDeleted
     reads "[omitted: 3 bytes]" in each. The new field comes after it. There is
     no console line on success.
   - Failure case: the first run deletes 196 rows and cron_runs says
     "[omitted: 3 bytes]". A failed prune (null) reads "[omitted: 4 bytes]".
   - Fix: put the small count fields right after failedSteps in the returned
     object, before rankings, trends and waiverBoards. The truncation keeps
     fields in order while there is room, so all four prune counts are then
     kept. Add a console.info of the count too if a function log line is wanted.
     Test it: the key order, or the real truncation with a large rankings object.

2. Low. app/games/signal-scout/page.tsx:100-105. The page derives the guest
   address a second way (first x-forwarded-for entry, then x-real-ip, then
   "unknown"). The routes use lib/client-ip.ts (x-vercel-forwarded-for,
   x-real-ip, last x-forwarded-for entry, then "unknown-ip"). The salt and hash
   function are the same.
   - Dodge the limit: no. Every limit is claimed in the routes from the trusted
     address. The page only reads.
   - Lose a round: no. Rounds are found and owned by guest_id
     (round-engine.ts:146, 166, 321), never by the address.
   - What can go wrong is display only. When the two hashes differ, the page can
     say 2 guest rounds are left while the address has used both, and Start then
     answers "You are out of guest rounds for today." A visitor whose request
     carries a chosen first entry can also make the page show the used count of
     that other address. When the first and last entries match, there is no
     difference; I did not check what the live host sends.
   - Fix: const ipHash = hashGuestIp(clientIp(new Request(
     "https://ffbeacon.internal/signal-scout", { headers: await headers() }))),
     the same wrapping lib/rate-limit-claim.ts:54 uses. Small and in this area.

3. Low. lib/signal-scout/counter-retention.ts:19-22. One unbatched delete with no
   index on game_date (the only index is the primary key, identity_key first).
   PostgREST requests run under an 8 second statement timeout.
   - Failure case: the new limits still let one address write up to about 390
     rows a minute with rotating cookies (240 search, 90 guess, 60 hint), over
     500,000 a day. If a day that size cannot be deleted in 8 seconds, the
     prune fails, and the next night has more to delete, so the table only grows
     again. The failure is a console line and does not alert.
   - Today (199 rows) this is not a problem. Fix: delete one game_date at a time,
     oldest first, so a partial pass still makes progress, or accept and note it.

4. Low. lib/signal-scout/client.ts:68. "Too fast. Give the signal a second and try
   again." is not true for an address refusal: the wait is up to 60 seconds, and
   the reader may have done nothing fast. It is also shown when the limiter call
   fails, because claimRateLimitSlot fails closed to false; before this change
   guess, hint and start answered 500 "Something went wrong" when the database
   was down at that step. Fix: wording true in each case, for example "Too many
   requests. Wait a minute and try again."

5. Low. app/api/cron/recalculate-derived/route.test.ts:81. The test proves the
   field exists with a count of 0. Nothing tests that a failed delete leaves the
   run at 200 with no failed step. Add that case, and a non-zero count.

6. Low. lib/signal-scout/route-helpers.test.ts has no direct test of
   claimGuestAddressSlot. The signed-in pass is tested only through search. Add
   a user case for round, guess or hint, since those use the same helper.

## The deletion, checked read-only on 2026-12-26

Cutoff on that day: rows with game_date before 2026-12-18.

- Deleted: 196 rows, 2026-07-11 to 2026-12-14. By action: guess 35 (14 guest, 21
  member), guest_round_start 38 (19 guest, 19 address), hint 39 (15 guest, 24
  member), leaderboards 5 (member), round_start 44 (19 guest, 25 member), search
  35 (14 guest, 21 member).
- Kept: 3 rows, all 2026-12-24 (guest_round_start for one guest and one address,
  and round_start).
- What the rows are: speed and daily-cap counters only. Nothing needed is lost.
  - Member streaks and totals are in signal_scout_user_stats. Guest streaks are
    in the browser session and are never stored.
  - Rounds and guesses are in signal_scout_rounds and signal_scout_guesses. The 9
    active guest rounds are not touched and stay resumable.
  - Readers of the table: the game page (today only), the integrity page (today
    minus 7), the two claim functions (the date passed in, today), and account
    deletion (deletes a member's own rows). No view, foreign key or trigger uses
    it.
  - What the owner does lose: search, hint and start counts older than 8 days,
    which no page shows.
- Record the 196 before the deploy, as the builder says. The number can change by
  the run date.

## Confirmed

- Cutoff: currentEasternGameDate (America/New_York) minus 8 calendar days, the
  same function the game uses to write game_date. The UTC-evening case is tested.
- A failed delete throws, is caught in the route, is logged, and is not in
  failedSteps, so the rest of the cron continues and the run stays a success.
- The address claim comes before the per-cookie claim in all four routes that
  write a row per guest cookie. A refused address writes no counter row. The
  remaining claimAction caller, leaderboards, keys signed-out readers by address.
- It uses claimRateLimitSlot with its own bucket names in rate_limit_hits, so the
  integrity page's "ip:" search rows are not mixed, as the verifier asked.
  cleanup_rate_limit_hits prunes those rows after 24 hours.
- The key is the salted hash from the trusted address, the same in every route.
  The window is fixed: refused requests do not extend it.
- Shared addresses: one guest can reach at most 60 searches, 30 guesses, 10 hints
  and 12 starts a minute under the per-cookie limits, so the address limits are
  4, 3, 6 and 2.5 times a single guest's ceiling. The guest daily cap (2 rounds
  per address today) already limits a building far below these numbers, and
  signed-in players are exempt. No normal play is locked out.
- Refusals are a 429 with rate_limited. Start, hint and guess show the message in
  a role="alert" line. Search keeps the old results, retries twice, then says
  "Too many searches. Change the text to try again."
- The round start limit, not named in the brief, is right: that route also wrote a
  row per new cookie. A resume is answered before any claim.
- No migration, guard test or allow list was touched. ASCII punctuation is clean.
- vitest on app/api/games/signal-scout, lib/signal-scout and the cron: 20 files,
  347 tests passed. eslint clean on those folders. tsc has errors only in files
  outside this batch (other builders' work in progress).

## Not checked

- Not tried in a browser or against the live site.
- The delete was not run or timed; finding 3 is a reading of the limits.
- The lib/signal-scout/settings.ts change in the same folder belongs to another
  batch and was not reviewed. Keep it out of this commit.
