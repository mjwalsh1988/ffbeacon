# Review M-Z01-2-1 (issues 260, 99, 40, 259, 234)

Verdict: fix findings 1 to 4 before commit. No high findings. Nothing here loses
data, repeats a write or leaks an email.

Count: 0 high, 4 medium, 7 low.

## Findings

1. Medium. lib/supabase/retrying-fetch.ts:31-32 (PAGE_READ_LIMIT_MS), 91-113.
   The 10 second limit does not cover "one read with all of its tries". It covers
   one call of our fetch. The database client (node_modules/@supabase/postgrest-js/
   dist/index.cjs:255-290) calls our fetch up to 4 times, waiting 1, 2 and 4
   seconds between, when it throws anything not named AbortError or returns 503
   or 520. Each call starts a new 10 second limit.
   Failure case: every connection is refused at once. Our fetch spends 2.3
   seconds and rethrows "fetch failed", four times: about 16 seconds. If each
   try fails at 9.9 seconds, the read takes about 47 seconds. The verifier asked
   for the total to be capped because of these retries.
   Fix: in the limited path, once our own tries are used up, reject with an
   AbortError for a thrown failure and for a last 503, so the client does not
   start again (keep the first error as `cause`). supabase-js does not pass a
   retry option through, so it cannot be switched off there. Test it through a
   real supabase-js client with a stub fetch, not through createRetryingFetch
   alone.

2. Medium. lib/supabase/server.ts:91-105. The admin client has no limit at all,
   so #259 is only partly fixed. 46 non-admin pages, layouts and loaders name
   createAdminClient, nearly every league page included. One stalled admin read
   still leaves those pages on the loading state. The verifier said to give
   scheduled jobs a longer limit, not none.
   Checked in the database: service_role has no statement_timeout of its own and
   the authenticator login role has 8s, so an API read by a job should also be
   cancelled by the database at about 8 seconds (read from the role settings, not
   timed).
   Failure case: the database stops answering while /leagues/[id] waits on an
   admin read. The page hangs until the platform stops it.
   Fix: give the admin client's GET and HEAD a long limit, for example 60
   seconds, through the same option. Writes and rpc stay unlimited. On the 8
   second figure this cuts off no valid read.

3. Medium. app/admin/system/league-view-alerts/league-view-alert-settings-form.tsx:71-75
   and 111-116. This is a real form, so Enter saves without a blur. While a box
   is being emptied, the settings value keeps the last digit left.
   Failure case: Refusals per hour is 150. Delete all three digits and press
   Enter. The box is blank and 1 is saved (if 1 is in range). On leaving the box
   it goes back to 150, so the screen says 150 and the database holds 1.
   The save of the last digit is older than this batch. The box then showing the
   old figure is new.
   Fix: in onChange, when the text is blank, call onChange(before.current). Do
   the same in the shared kit and the other nine copies so the held value is
   never a half-deleted number. The other nine save from a button, which blurs
   first, so they are not affected today.

4. Medium, accessibility. components/admin/setting-field.tsx:45-48,
   signal-weights-table.tsx:71-74, value-bands-editor.tsx:79-83 and 115-118.
   The new blank refusal is in a live region but is not tied to the box: no
   aria-invalid, no aria-describedby to the message, and focus stays on Save.
   In the value band rows and the override form, "Enter a number" does not say
   whether the floor or the ceiling is blank. A second press sets the same text,
   so nothing is announced the second time.
   Failure case: ceiling blank, Save pressed twice with a screen reader. The
   first press says "Enter a number" with no field named, the second is silent.
   Fix: name the field ("Enter a ceiling."), set aria-invalid and
   aria-describedby on that box, move focus to it. Focus also solves the silent
   second press.

5. Low. lib/supabase/retrying-fetch.ts:70-86. After the limit has passed during
   a wait, the loop still sends one more request nobody will read. The test
   "covers every try with one limit" expects that extra call
   (toHaveBeenCalledTimes(2)). On a struggling database this adds load.
   Fix: after `await wait(...)`, stop when expired() is true. Change the test to 1.

6. Low. lib/league-read-cache.ts:241-249 with the new limit. A signed-out league
   read that joined another reader's stalled request waits up to 10 seconds, then
   asks for itself with a fresh 10 seconds, so 20 in all. Acceptable, but the
   comment in retrying-fetch.ts should not promise 10.

7. Low. lib/supabase/middleware.ts:81. If a token refresh answers after 5
   seconds, its new cookies are lost and the browser keeps the used refresh token.
   Supabase is documented to accept the parent of the active token, so the next
   request should recover. Not tested by the builder or by me.
   Fix: none in code. Confirm once against the live project.

8. Low. lib/public-name.ts:17. The joiner is kept only between emoji. Persian
   names need U+200C and some Indic names need U+200D, and both are removed, so a
   real name can change shape (checked: Devanagari ka, virama, joiner, ssa loses
   its joiner). Separately, up to 79 combining marks on one letter still pass, so
   one name can still draw over the rows near it.
   Fix: keep U+200C and U+200D between two letters or marks of a joining script,
   and cap combining marks at about 4 per letter.

9. Low. app/admin/beacon/actions.ts:60-65. updateSignalWeight takes a number, so
   the server cannot tell a blank from 0. A caller other than this form that
   turns "" into 0 would store 0. The builder says so in the report. The brief
   asks for the blank check on the server as well.
   Fix: pass the text, as upsertValueBand does, and refuse a blank there.

10. Low. Tests. settleNumberBox is tested as a function, but no test drives
    focus, delete and blur on NumberInput or any of the ten copies, so a missing
    onFocus would pass. Nothing covers the blank refusal in value-bands-editor or
    signal-weights-table, or the lost answer in new-order-form (the one that can
    make a second order).
    Fix: one DOM test on the shared kit, one on the order form.

11. Low. The same focus and blur block now exists in eleven files. The fix for
    finding 3 has to be made in each. A small shared hook in
    lib/admin-number-box.ts would hold it once.

## Hunks that are not this batch's

These belong to audit #326 (confidence cap), which the owner approved with the
note "Remove the Confidence cap control and correct the descriptions".
- app/admin/beacon/actions.ts: the whole diff (confidenceCap gone from
  updateSignalWeight).
- components/admin/signal-weights-table.tsx: confidence_cap in WeightRow, the
  "Conf. cap" column and input, the caption, the header comment, the cap state,
  and confidenceCap in the save call. The answerOr and blank hunks are this
  batch's.
- Outside this batch's files, same issue: lib/beacon/settings.ts,
  lib/beacon-admin-nav.ts, app/admin/beacon/weights/page.tsx.

The removal is safe. Do not undo it. No code in app, lib, components or scripts
reads the cap now; only the generated types and migration 0038 name it. The audit
verifiers found the value engine never read it. All seven stored rows hold 1, and
the column is NOT NULL with default 1, so an insert without it still works.
Commit #326 before or with this batch: signal-weights-table.tsx carries both.

Every other hunk in the files the build report names is this batch's.

## Confirmed

- 259, writes: only GET and HEAD are retried or limited. POST, PATCH, DELETE and
  rpc go straight through once. I found no rpc call using the GET form.
- 259, failure stays a failure: the AbortError comes back from the database
  client as `error` with data null and status 0, never as an empty list. No code
  in lib that handles AbortError as "cancelled" sits on this path.
- 259, limits against the database: anon 3s, authenticated 8s, both under 10s.
- 259, middleware: a normal refresh is unchanged and the cookies are still
  written. The race adds no wait when the check answers. A late rejection is
  handled. auth-js is not aborted.
- 40: a failed source or format read is logged and never stored as an empty list.
  With an earlier good list it is served; with none, strict callers throw and
  others get an empty list for that request only. An admin save forgets the old
  copy. The diff does not touch the order URL, database, cookie, default.
- 40, rankings-view.tsx: the only change is the strict source read. The sentence
  "The rankings could not be loaded just now. Try again in a moment.", the missing
  count and the missing FAQ on a failed board are all still there (lines 263, 287,
  460, 496).
- 40, community build: throws on a failed list, so the night fails and reports.
- 234: the two public callers (lib/signal-scout/leaderboards.ts:231 and
  lib/long-shot/leaderboards.ts:154) pass "public", which never reaches the email
  step. The "private" callers are admin pages, and lib/commerce/customers.ts
  serves the admin order and membership pages and the membership job. A name that
  cleans to nothing falls to first name, then to the Scout label.
- 260: all seven named controls use answerOr, which rethrows a redirect. The
  order form keeps what was typed and says the order may exist.
- 99, server as authority: updateBeaconSetting and upsertValueBand refuse a blank
  and check ranges after 77287691. The settings managers post the whole document
  and the server checks it again. Client and server ranges come from one shared
  object on Manager Pulse, League Relay and Would You Rather. Signal Scout's
  ranges match by hand comparison. Long Shot sends NaN for a blank and the server
  schema refuses it.
- 99, not this batch: On The Clock and Signal Scout clamp an out of range number
  on the server. Signal Scout then says "Saved." while the form still shows the
  typed number. On The Clock has upper limits on the server that several boxes do
  not state. Some FAAB boxes also lack the server's upper limit, but FAAB refuses
  with a message.
- No guard test or allow list is in the batch. ASCII and American English hold in
  the changed lines I read.

## Checks run

- vitest on the covering files: 56 files, 457 tests passed. app/admin/beacon and
  lib/beacon: 32 files, 635 tests passed.
- eslint on the batch's files and folders: clean.
- tsc: 5 errors, all in lib/calculate-projection-accuracy.test.ts, another batch.

## Not checked

- Browser, screen reader, a real stalled database, a real slow token refresh.
- Power Pulse, Draft Value and Beacon Ranker ranges were not compared field by
  field. I read the Power Pulse and Draft Value server schemas; both refuse out of
  range numbers with a message.
- Build reports of the other builders, so the owner of the #326 hunks is taken
  from the issue brief.
