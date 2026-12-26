# Second review M-Z01-2-1 (issues 260, 99, 40, 259, 234)

Verdict: do not commit yet. Findings 1 and 2 are in the fetch layer under every
read. Both have the same small fix, which I tried on a scratch copy and which
worked. The rest of the batch is sound.

Count: 2 high, 0 medium, 6 low.

## How findings 1 and 2 were measured

The builder's tests give the fetch a plain stub. On the site the global fetch is
Next's own wrapper, which behaves differently. I ran the real
node_modules/next/dist/server/lib/dedupe-fetch.js, the real React server
renderer and the real supabase-js client over a stub network whose first answer
is bad and whose every later answer is good. "Committed" is
lib/supabase/retrying-fetch.ts at HEAD. "Requests" is how many reached the
network.

Dropped connection, inside a page render
- Committed: 2 requests, recovered in 3.3 s
- This batch, page client: 1 request, failed after 2.3 s
- This batch, admin client: 1 request, failed after 10.3 s

Dropped connection, outside a render (cron, route handler)
- All three: 2 requests, recovered in 0.2 s

One 503, outside a render (a 502 gave the same)
- Committed: 1 request, still waiting when I stopped at 75 s
- This batch, page client: 1 request, failed after 10 s
- This batch, admin client: 1 request, failed after 60 s

One 503, inside a render
- Committed: 1 request, still waiting at 75 s
- This batch, page client: 1 request, failed after 10 s
- Admin client in a render, and 502 in a render: not finished when I wrote this

With the fix below, all 12 cases (page and admin, in and out of a render, dropped
connection, 503 and 502) recovered on the second request in about 0.2 s.

I also confirmed that Next's production route runtime
(compiled/next-server/app-route.runtime.prod.js) holds the same code. The
experiment used Next's request memory directly, not a running site.

## Findings

1. High, new in this batch. lib/supabase/retrying-fetch.ts:101-111 and 137-142.
   Inside a page render, no retry reaches the database any more.
   Next remembers each GET in a render by address and headers, failed ones
   included (dedupe-fetch.js: the entry is stored before the answer arrives and is
   never removed). Our second, third and fourth tries are identical, so each is
   handed the first failure again. Until now the database client's own retries
   hid this, because it adds an X-Retry-Count header and so asks afresh. The fix
   for finding 1 of the first review names the error AbortError, which stops
   those retries, and nothing is left.
   Failure case: one dropped connection while a league page renders. Today the
   read recovers after about 3 seconds. With this batch the reader gets the
   failure message, and an admin read first waits 10 seconds for nothing.
   Fix: from the second try on, send a changed header, for example
   X-Retry-Count with the try number, on a copy of init. Identical reads in one
   render still share each try, and no abort signal is needed.

2. High. The defect is older than this batch, but the batch's limits and longer
   waits rest on it. lib/supabase/retrying-fetch.ts:107.
   `await response.body?.cancel()` never finishes on the site, so no 502, 503,
   504 or 520 is ever retried, in a page, a route or a cron.
   Next splits every GET answer in two and keeps one half. Cancelling one half
   finishes only when the other half is cancelled too, which nobody does.
   Failure case: the database API restarts and answers one 503 to a nightly job.
   The job waits the full 60 seconds, makes no second request, and gets "The
   database did not answer in time.". lib/supabase/retry.ts:53 does not
   recognize that sentence as temporary, so withRetry does not try again either
   and the step fails. A page waits 10 seconds in the same way.
   The committed code waits without end here, so the batch is better than today,
   but the longer admin waits (200 to 5000 ms) never run for these answers.
   Fix: do not await the cancel: `void response.body?.cancel().catch(...)`, as
   line 133 already does.
   Tests for 1 and 2: run the retrying fetch over Next's createDedupeFetch, once
   with a dropped connection and once with a 503. The 503 case needs no renderer.
   The render case needs React's server condition, or a stub that remembers by
   address and headers.

3. Low. lib/supabase/retrying-fetch.ts:47. The 60 second admin limit is as long
   as the whole time allowed to some callers: league-view-alerts and
   ranking-guest-cleanup crons, the draft snapshot route, the Long Shot attempt
   route and the Manager Pulse page all have maxDuration 60. There the platform
   stops the work before the limit can report anything.
   Checked in the database: service_role has no limit of its own, and the
   authenticator role it signs in through has 8 seconds.
   Fix: 45 seconds leaves time to report and still covers the 10.3 seconds of
   waits. Not required for this commit.

4. Low. lib/supabase/retrying-fetch.ts:53 and the header comment. After the fix,
   the admin client covers about 10.3 seconds of refused connections. The old
   total, with the client library's retries, was about 16 seconds and also
   honored the database's Retry-After header. Code that uses withRetry covers
   much more. Reads without it cover less than before, so "has to outlast it" in
   the comment promises too much.
   Fix: add one more wait of about 8000 ms, or soften the comment.

5. Low. The message "did not answer in time" is what keeps withRetry from
   repeating a 60 second wait five times (315 seconds, past the 300 second cron
   limit). Nothing says so. A later edit to "timeout" would match the pattern in
   lib/supabase/retry.ts:53, lib/calculate-defense-splits.ts:259 and
   lib/long-shot/history/sync.ts:114.
   Fix: one comment line at the message, and a test that withRetry does not
   repeat it.

6. Low. lib/admin-number-box.ts:29-31. The earlier figure is taken only when
   focus arrives, so it is out of date after a save with Enter.
   Failure case, league view alerts: the box holds 150. Type 200, press Enter
   (200 saved), clear the box without leaving it, press Enter. 150 is saved, not
   200. It is never 0 or a stray digit, and the box shows 150 on leaving.
   Fix: none needed, or refresh the held figure after a save.

7. Low. lib/memo-ttl.ts:64-76. A read already on its way when an admin saves can
   finish after bustMemo and put the old list back as the last good copy. It is
   used only if the next read fails, and the next good read replaces it.
   Fix: none needed.

8. Low, carried over. app/admin/beacon/actions.ts updateSignalWeight still takes a
   number, so the server cannot tell a blank from 0. The form refuses a blank and
   is its only caller. The file belongs to M-Z11-2-2. Record it for that batch or
   a later one.

## Worst case in seconds

As the batch stands
- Silent read: page 10, admin 60. Then an error, no repeat.
- 502, 503, 504, 520: page 10, admin 60 (finding 2).
- Refused connection: page 2.3, admin 10.3.

With findings 1 and 2 fixed
- Silent read: the same, 10 and 60.
- Refused connection or a quick bad answer: page 2.3, admin 10.3.
- The same under withRetry (5 tries, 15 seconds between): admin about 66. The
  committed code would take about 96 for a refused connection.
- Bad answers that each take 8 seconds or more under withRetry can pass 300
  seconds. The committed code would too.

Can a slow night pass the limit where it used to fail fast? Not for a silent
read: that had no limit of ours before, so a job stood still until the platform
stopped it. It now fails after 60 seconds and is recorded. A job that carries on
after a failed read (for example a league relay run that goes on to the next
league) can use its 300 seconds on five silent reads one after another. It used to
use them all on the first. The relay checks its 240 second budget between leagues,
so a last league with several silent reads can still be cut off, as before.

## First review's findings

1. Applied: the client library no longer restarts a read. It caused finding 1 here.
2. Applied: 60 seconds on admin GET and HEAD.
3. Applied in the shared kit and all ten copies.
4. Applied: aria-invalid, aria-describedby and focus on the named box.
5. Applied: no request after the limit passes during a wait.
6. Applied: the comment says two limits.
7. No code change. Still not tested against the live project, by the builder or me.
8. Applied: joiners kept in joining scripts, marks cut to four.
9. Not applied, as the builder says (finding 8 here).
10. Applied: DOM tests for the kit, value bands, signal weight and order form.
11. Applied: one shared hook.

## Confirmed

Fetch layer
- POST, PATCH, PUT, DELETE and rpc go straight through once, with no limit and no
  retry. No rpc call in app, lib or components asks for the GET or HEAD form.
- A read given up on comes back as an error with data null and status 0, never as
  an empty list. fetchAllRows and its relatives throw on it.
- A caller's own abort signal is passed to the request and ends a wait, and its
  reason is passed on unchanged.
- Auth: sign-in and token refresh are POST, so unlimited in the page client. The
  user read is a GET with the limit. The auth library treats a thrown request as a
  lost connection.
- Bodies are passed on untouched. The limit ends when the headers arrive, so a
  body that stalls later is not covered. The builder discloses this.
- A reader who joins another reader's failed league read asks again for itself. A
  failed read is not stored.
- Middleware does not use this fetch. A check that answers within 5 seconds behaves
  as before. The timer is cleared, a refresh is not aborted or repeated, and admin
  access is still checked in the page.

Number boxes
- A blank or unreadable box gives the form the earlier figure on the keystroke and
  again on leaving, with each form's own rounding kept.
- The value band message says floor, ceiling or both. The box is marked and gets
  focus on every press, so a second press is read again (tested in the DOM harness,
  not with a screen reader).
- Power Pulse and Draft Value: I compared every range the batch added with the
  server's schema, field by field. All agree. Adding a minimum cannot make a form
  refuse to submit there: neither has a form element.
- Beacon Ranker and league view alerts take their box limits from a shared bounds
  object.
- Not every page states every server limit: some On The Clock and FAAB boxes lack
  an upper limit, as the first review noted. This is older than the batch. The
  server still decides, but On The Clock changes the figure where FAAB refuses it.

Names
- Both public callers (Signal Scout and Long Shot leaderboards) pass "public",
  which never reaches the email step. A name that cleans to nothing goes to the
  first name, then to the Scout label. Every "private" caller is an admin page or
  the order admin. No code or migration I searched copies an email into the display
  name. A member who types an email as their own display name would still show it;
  the brief does not ask for that to be stopped.
- app/admin/page.tsx still falls back to the email local part, on an admin page
  that shows the full email anyway.

Sources and memory
- A failed read is logged. It serves the last good list, or throws to strict
  callers and gives others an empty list for that request only. No failure is
  stored. Readers who arrive together share one read and one outcome.
- The diff does not touch the order URL, database, cookie, default.

## Whose hunks

components/admin/signal-weights-table.tsx
- M-Z11-2-2 (#326): confidence_cap removed from WeightRow, the header comment, the
  caption, the "Conf. cap" column heading, the cap state, the cap cell and input,
  and confidenceCap in the save call.
- This batch: the useId and useRef imports, answerOr and LOST_SAVE, the refused,
  weightRef, errorId and invalid lines, the ref and aria attributes and change
  handler on the weight input, the blank check and answerOr in the button, and the
  id on the status span.

components/admin/value-bands-editor.tsx: every hunk is this batch's.

app/admin/beacon/actions.ts: every hunk is M-Z11-2-2's.

The table and the action must go in the same commit, or M-Z11-2-2 first. The table
no longer sends confidenceCap, which the old action requires.

## Checks run

- npx tsc --noEmit -p . : clean.
- vitest on lib/supabase, lib/source, lib/memo-ttl, lib/public-name,
  lib/user-identity, lib/admin-number, lib/community-rankings, components/admin,
  components/rankings and app/admin: 73 files, 538 tests passed.
- eslint on the batch's library files, components/admin and app/admin: clean.
- One read-only query for database role time limits.

## Not checked

- A running site, a browser, a screen reader, or a real stalled database.
- A token refresh that answers after 5 seconds.
- Ranges on FAAB, On The Clock, Signal Scout, Manager Pulse, League Relay, Would
  You Rather and Long Shot, field by field. For these I rely on the first review.
