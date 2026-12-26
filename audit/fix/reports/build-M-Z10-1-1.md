# Build report: M-Z10-1-1 (audit 301, 139, 299, 300, 138)

No database step. No dashboard step. Not checked in a browser or with a screen reader.

## 301: league pages during a Sleeper outage

Already fixed in part: lib/league-synced-page.ts (not found only when Sleeper says so,
stored row otherwise, "failed" with nothing stored) was already used by the other league
pages. Decisions, Lineups and Waivers still did `if (!pulse.ok) return null` then
notFound().

Built: all three use the shared helper and show LeagueLoadError when there is nothing
stored. Waivers calls pulseLeagueCore and syncedLeagueFrom itself, so the derived pass
is still scheduled only after a successful uncached sync (pinned by
app/leagues/derive-after-pages.test.ts). Decisions: a failed second read of the league
row (the one with manager_ledger_status) now shows the retry page, not "not found".
The stored copy keeps the masthead's usual "last updated" line.

Files: app/leagues/[league_id]/decisions/page.tsx, lineups/page.tsx, waivers/page.tsx.

## 139: bids under another player's name

Built: a run number for the one-league bid and one for the every-league check. A new
player or a new league list raises both; a different highlighted league raises the
one-league number (that press already clears the bid on screen). An old answer is
dropped before it is shown or counted in analytics.

Files: app/tools/faab/league-panel.tsx.

## 299: trying again after a failed league load

Built: after a failed load the button reads "Try again" and reruns the load. The league
is remembered as the current league only if the retry succeeds. The pinned remember
branch is unchanged. The three server messages that said "Pick it again in a moment."
now say "Try again in a moment."

Files: app/tools/faab/league-panel.tsx, actions.ts.

New or changed sentences:
- "Try again" (button)
- "That league did not finish syncing. Try again in a moment." (two places)
- "We hold no rosters for this league yet, so we cannot tell who is available. Try again in a moment."

## 300: manual calculator pricing from the last market

Built: the market price is looked up by the situation on screen, so an old one is never
used. While it is being read there is a separate loading state: no bid, a visible and
announced note, no "could not read" sentence and no faab_result event. A thrown request
is caught and reported. A market error is tied to its situation, so it cannot stay on
screen after a price has been read. A chopped reader's chosen goal is not reset by the
wait.

Design note: the bid card is replaced by the loading note for the length of the read, so
anything opened inside the card closes when a setting changes the market situation.
There is no retry button for a failed market read; choosing the situation again (or
reloading) reads it again.

Files: app/tools/faab/manual-result.tsx.

New sentences:
- "Reading the market price for this situation."
- "We could not reach the server. Check your connection and try again." (same words the
  league panel already uses; here it is a note on the bid card)

## 138: default season in January and February

Built: the list is [currentNflSeason, that minus 1]. In January and February the new
calendar year (read in Eastern time) is added as a third choice, never the default.
Listed order in January 2027: 2026, 2025, 2027.

Files: app/tools/faab/season-options.ts.

## Tests

- app/leagues/[league_id]/sync-failure.test.tsx: Decisions, Lineups and Waivers added;
  Waivers runs no derived pass for a stored copy.
- app/tools/faab/league-panel-lookup.test.tsx: late one-league and every-league answers
  dropped; Try again reloads and remembers once.
- app/tools/faab/manual-result-announce.test.tsx: loading state, dropped connection, no
  stale error.
- app/tools/faab/season-options.test.ts: new.

Results: `npx vitest run app/tools/faab app/leagues/` 33 files, 324 tests passed. An
earlier wider run that also covered league-synced-page, league-view-gate, league-links,
league-reader, waivers actions, suspended actions and lost-connection failed only in the
two files fixed afterwards. npx tsc --noEmit is clean. eslint on the changed files is
clean.

## Noticed, not fixed

- manual-result.tsx: for one render after a new player is picked, the last player's
  outlook is still held while the new name is shown (the refusal has a guard for this,
  the bid does not).
- lib/breakdown/league-mode.ts still says "Pick it again from the league list", which is
  a different tool and was not part of this batch.

## Review fixes

All six findings in review-M-Z10-1-1.md applied. No bid figure changed. This replaces
the "no retry button" note under 300.

1. A failed market read now shows above the card, outside "More detail", is announced
   after the bid, and has a "Try again" button. The button stays in place and
   aria-disabled during the read; focus moves to the answer when it goes. The two
   sentences are no longer repeated in the card's notices.
2. The league panel says whichever answer arrived last, and a copy message is cleared
   when a new pricing press starts.
3. A dropped late answer is announced (screen reader only).
4. "Not enough FAAB left" no longer waits for the market read.
5. The dropped-connection test checks the warning and the retry.
6. The season test covers all months, December 31 Eastern and March 1.

Changed visitor-facing sentences:
- "The player or league changed while we were pricing, so that answer was not shown. Price it again." (new, announced only)
- "We could not read a market price for this situation, so there is no chance-to-win figure here. We could not reach the server. Check your connection and try again." (existing words, now shown above the card and announced; the second part is whatever reason the server gave)
- "Reading the market price for this situation." (also shown beside the button during a retry)
- "Try again" (button)

Results: `npx vitest run app/tools/faab app/leagues/` passed; tsc and eslint clean.
