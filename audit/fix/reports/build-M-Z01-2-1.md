# Build report M-Z01-2-1 (issues 260, 99, 40, 259, 234)

No database step. No dashboard step. Nothing committed. Not checked in a
browser or with a screen reader.

## 260: admin saves that get no answer

Already fixed before this batch: sources-manager.tsx (answerOr with LOST).

Built, using answerOr from lib/lost-connection.ts (it rethrows redirects):
setting-field, new-order-form (search, load teams, create), manual-signals-list,
recompute-bar, reference-actions, signal-weights-table, value-bands-editor (both
forms). Typed text stays.

New sentences:
- "The answer did not arrive, so the order may or may not have been created. What you typed is still here. Check the order list in a new tab before you try again."
- "The teams could not be loaded. Try again."
- Other controls show the existing LOST and LOST_SAVE lines.

## 99: empty number boxes

Already fixed by 77287691: the server refuses a blank in updateBeaconSetting,
updateBriefDeskSetting, updateSignalCheckSetting and upsertValueBand.

Built:
- lib/admin-number-box.ts: a blank or unreadable box returns to the figure it
  held when focus arrived (not the last digit left while deleting). Used by
  settings-form-kit and ten managers under app/admin (beacon-ranker,
  draft-value, faab, league-relay, manager-pulse, on-the-clock, power-pulse,
  signal-scout, would-you-rather, league-view-alerts).
- long-shot settings: the two template answer boxes stay blank and do not show 0.
- setting-field, signal-weights-table, value-bands-editor: a blank is not sent.
  New sentences: "Enter a number." (setting field) and "Enter a number".

Another builder removed the confidence cap from signal-weights-table.tsx and
updateSignalWeight during this batch. I built on that version and left the
action's signature alone, so the weight blank check is in the browser only.

## 40: failed source or format read

getActiveFormatsStrict already existed (2ba18b5f). Built:
- lib/memo-ttl.ts memoTtlKeepingLast: a failed read serves the last good list;
  bustMemo forgets it.
- lib/source.ts: source read errors are checked and logged. With no last good
  list, getAvailableSourcesStrict throws and getAvailableSources returns an
  empty list for that request only. Formats use the same fallback.
- Strict sources in components/rankings/rankings-view.tsx. Strict sources and
  formats in lib/community-rankings/build.ts, so the nightly job fails.
- The two crons that list formats for IndexNow are unchanged: a failure there
  only skips the ping and is now logged.

## 259: no time limit on database requests

Owner note followed (verifier's safer version).
- lib/supabase/retrying-fetch.ts pageReadFetch: 10 seconds for one GET or HEAD
  with all its tries, by timer race with no abort signal. The error is named
  AbortError so postgrest-js does not retry it. Writes and rpc: no limit.
- Used by createClient and createCachedReadClient. The admin client has no
  limit because scheduled jobs share it, so admin-client page reads can still
  hang.
- lib/supabase/middleware.ts: the whole session check is waited on for 5
  seconds, then the page goes on. A token refresh is not aborted or re-sent. If
  a refresh answers after that, its new cookies are not saved; I expect the
  next request to refresh again, not tested.
- Checked: statement_timeout is 3s for anon and 8s for authenticated, both
  under the 10s limit.
- The limit ends at the response headers; a body that stalls is not covered.

## 234: names on public boards

- lib/public-name.ts: removes control, direction, zero width and filler
  characters, collapses spaces, cuts to 80 code points without splitting an
  emoji, keeps emoji joiners and flag tags. A name with nothing left falls to
  the next step.
- lib/user-identity.ts (boards and admin orders) and the user list in
  app/admin/page.tsx use it.
- Not tested: what length Supabase itself accepts.

## Tests

New: lib/public-name.test.ts, lib/source-read-failure.test.ts,
lib/admin-number-box.test.ts, components/admin/setting-field.test.tsx. Added to
memo-ttl, retrying-fetch and middleware tests. Updated mocks in
new-order-form.test.tsx, rankings-view-read-failure.test.tsx and
community-rankings/build.test.ts.

vitest on the covering files: 62 files, 589 tests passed. eslint on the changed
folders: clean. tsc: errors only in files of other builders
(app/tools/who-should-i-start/page.tsx on one run,
lib/calculate-projection-accuracy.test.ts on the last).

The CLAUDE.md review sub-agents were not run by this builder.

## Noticed, not fixed

- app/admin/signal-check/rules/rules-manager.tsx: an empty action value is
  sent as 0.
- lib/long-shot/generate.ts, lib/brief-desk and lib/league-relay/load.ts still
  treat a source or format list with no last good copy as empty.
- app/api/guide/viewer and app/my-beacon/layout.tsx show the member their own
  name uncleaned.

## Review fixes

Where this section differs from the text above, this section is current.

1. A limited read that is given up on (time, thrown request, last 503 or 520)
   now throws AbortError, so postgrest-js does not start it again. 520 is now
   one of our own retried answers. Tested through a real supabase-js client.
   Writes and rpc are still never retried or limited.
2. The admin client has a 60 second limit on GET and HEAD (adminReadFetch). Its
   own waits are 200, 600, 1500, 3000 and 5000 ms: it no longer gets the client
   library's retries (about 16 seconds of cover), which scheduled jobs relied
   on. This goes beyond the review.
3. lib/admin-number-box.ts now has useNumberBox, used by the shared kit and all
   ten manager and form copies. An emptied box gives the form the earlier figure
   on the keystroke, so Enter saves that figure.
4. Setting field, signal weight and value bands: the refused box gets
   aria-invalid, aria-describedby and focus, so a second press is read again.
5. No extra request after the limit passes during a wait.
6. Comment says a reader who joined a stalled league read can wait two limits.
7. No code change. NOT CONFIRMED against the live project: whether a refresh
   that answers after 5 seconds recovers on the next request.
8. Joiner and non-joiner are kept inside joining scripts; marks are cut to four
   per letter.
9. NOT APPLIED. app/admin/beacon/actions.ts belongs to #326 and was not to be
   touched. updateSignalWeight still takes a number; that batch or a later one
   should pass the text and refuse a blank on the server.
10. New components/admin/number-box.test.tsx, and a lost-answer test for the
    order form.
11. Done by item 3.

Admin sentences:
- "Enter a weight." (was "Enter a number")
- "Enter a floor." (was "Enter a number")
- "Enter a ceiling." (was "Enter a number")
- "Enter a floor and a ceiling." (was "Enter a number")
- "Enter a number." (setting field, wording unchanged)

Range comparison. lib/admin-number-setting.ts covers beacon_settings keys only,
so none of these three forms use it; each was compared with its own schema.
- Beacon Ranker: client and server share RANKING_BUILDER_SETTING_BOUNDS. No
  mismatch.
- Power Pulse, min and max added or completed: reliability prior games 0 to 200;
  reliability, availability floor and opponent multipliers 0.1 to 3; minimum
  games sampled 0 to 34; position default variance 0.05 to 2; games before
  measured 0 to 100; minimum variance 0.01 to 2; maximum variance 0.01 to 3;
  score minimum 0 to 50; score maximum 51 to 100; sharpness 0.2 to 3. Seed has
  no range. Curve fields already share the server's bounds.
- Draft Value, min and max added: starters QB and TE 0 to 4, RB 0 to 6, WR 0 to
  8; flex 0 to 6; the four blend weights 0 to 1; reliability 0.1 to 3;
  availability damping 0 to 1, floor 0.1 to 1; market depth 10 to 1000; value
  depth 10 to 2000; the floors and factors and minimum confidence 0 to 1; room
  drafts 1 to 500; room ceiling 1 to 2, floor 0.1 to 1, rounds 0.1 to 20;
  players to center 1 to 200; saturation 0.1 to 20; steal, fade and swing 0 to
  1000; late round pick 1 to 600.
These attributes only describe the range; the server still does the refusing.

Checks: vitest 135 files, 1308 tests passed. eslint clean. tsc clean.

## Second review fixes

- High 1: from the second try on, lib/supabase/retrying-fetch.ts sends X-Retry-Count, so Next's request memory does not hand back the first failure. The client library's retries do not stack on ours (tested: 3 requests in all). Writes and rpc are sent once.
- High 2: the response body cancel is no longer awaited.
- New tests over Next's createDedupeFetch: lib/supabase/retrying-fetch-next.test.ts.
- Low findings: admin read limit is 45 seconds; admin retry comment now says about 10 seconds and that a longer outage fails (no extra wait added); the "did not answer in time" wording is explained in code and tested against withRetry; useNumberBox refreshes its held figure on Enter; memo-ttl needed no change; updateSignalWeight's blank check stays open for the batch that owns app/admin/beacon/actions.ts.

Client ranges checked against the server, page by page:
- /admin/faab: added the missing maximums.
- /admin/on-the-clock: added the missing maximums; auto refresh minimum is now at least 15.
- /admin/long-shot: added minimum and maximum to every number box. This page is a form, so the browser now stops a save that is out of range.
- /admin/signal-scout/settings: already matched.
- /admin/manager-pulse, /admin/league-relay, /admin/would-you-rather: already matched (shared constants; the pool passes box matches the 1 to 10 in its action).

Where the server rule is "above 0" or "between 0 and 1, exclusive", the box allows the edge and the server refuses it.

Checks: vitest 127 files, 1210 tests passed; eslint clean; tsc clean. Not checked in a browser or with a screen reader.

## Third review fixes

- A count read that keeps getting 502 or 504 now returns an error naming the status.
- A test asserts that the first try carries no X-Retry-Count header.

## Left for a follow-up

- The auth library repeats a failing token refresh on its own (8 calls over about 25 seconds). Older than this batch and outside it. A limit on the page's session check would cover it.

Checks: lib/supabase tests, tsc and eslint passed.
