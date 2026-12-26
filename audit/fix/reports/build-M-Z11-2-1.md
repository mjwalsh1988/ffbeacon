# Build report M-Z11-2-1 (issues 152, 214, 244, 153, 154)

No DATABASE STEP. No DASHBOARD STEP. No database reads or writes.

## 152 Kicker and defense stat columns: built

- components/player-profile/stat-shaping.tsx: statColumns and comparisonStats
  return nothing for K and DEF. Other positions are unchanged.
- components/player-profile/weekly-stats.tsx: for K and DEF the "Vs projection"
  button and its explanation are hidden, because there are no stat columns for
  them to act on. No new sentences.
- Header counts and cells: the game log builds its cells from the same column
  list, so an empty list leaves Wk, Opp, Snap%, points, Proj and +/-. The career
  table leaves Season, G, PPR and PPR/G. The projection columns already returned
  nothing for K and DEF.
- Tests: components/player-profile/game-log-table.test.tsx.

## 214 Trades tab grading on every visit: built

- New lib/player-trade-grades.ts holds the grading that was in trades-tab.tsx
  and caches the result for five minutes, keyed by version, player and the list
  of trade ids. Tags: player values and player trades, so a value sync clears it.
  Maps are stored as entry lists.
- A result with a failed league or a failed pick outcome read is served and not
  stored.
- lib/league-signal-check.ts: new throwOnReadError option, used only by this
  caller. Without it a failed format or ranked board read left a league ungraded
  without counting it as failed, and that would have been cached. Such a league
  now says "We could not load the grade for this trade".
- The reader's source name for the notice is read outside the cache.
- Still not caught: a failed Signal Check settings or ruleset read falls back to
  defaults or no rules without an error (lib/signal-check/settings.ts, which
  another batch is near, so it was not edited). Such a grade can be held for
  five minutes. A single trade whose pipeline throws is logged and left
  ungraded, as before.
- Tests: lib/player-trade-grades.test.ts (stored, Map round trip, failed league,
  failed pick read, failed leagues read).

## 244 Player page trades leading to managers' names: built

- components/signal-check-trade-card.tsx: the card takes either the league and
  transaction ids, or an anonymousId. Anonymous means no Copy link button, no
  Copy image link button, neutral element ids and no links under used picks.
  This replaces the noOutcomeLinks prop, whose only caller was this tab.
- components/player-profile/trades-tab.tsx: passes anonymousId, and its list
  keys are positions. Keys reach the page data.
- components/player-profile/overview-sidebar.tsx: the Overview tab's recent
  trades used league row id and transaction id as keys. Now the position.
- The picture route is unchanged: the player page no longer gives out the id it
  needs, and the league transactions page keeps both buttons.
- OWNER should be told: visitors lose the two share buttons on a player's
  Trades tab.
- Tests: components/player-profile/trades-tab.test.tsx.

## 153 Leaders board shading: built

- components/season-pulse/leaders-board.tsx and app/season/leaders/page.tsx (the
  FAQ, also in its structured data). "A darker cell is a better finish." became:
  "Yellow marks a top three finish, and a shaded cell is a finish in the
  starting range."
- The sentence after it, which defines a starter week, does not repeat it.

## 154 Projection report wording: built

- components/season-pulse/projection-report.tsx. New sentence:
  "Players beat their projection most often in week {N}, at {X}%."
- Tests for 153 and 154: components/season-pulse/season-copy.test.tsx.

## Checks

- npx vitest run over the player profile, season pulse, league signal check,
  trade card guard and cache tests: 13 files, 214 tests passed.
- npx eslint on the changed files: clean.
- npx tsc --noEmit: no errors in this batch's files. Errors from other
  builders' files: app/guides/how-ff-beacon-works/page.test.ts,
  components/bottom-sheet.tsx, lib/home-content.test.ts,
  lib/lost-connection.test.tsx.
- Not checked in a browser or with a screen reader.

## Noticed, not fixed

- app/tools/who-should-i-start/market-tab.tsx links each trade to the league's
  transactions page (near line 555) and keys rows by transaction id (line 499).
  lib/player-trades.ts says that page is anonymous too.
- The trade picture route (app/api/og/trade/[transaction_id]) names managers to
  anyone with a transaction id, and find_player_trade_transactions returns ids.
  Check whether that function can be called with the publishable key.
- findPlayerTrades ignores read errors, so a failed read is cached for an hour
  as "No trades".
- Trades tab roster labels are merged per league, so two trades in one league
  can give both sides the same "Team N" label.

## Review fixes

1. lib/signal-check/settings.ts: loadSignalCheckSettings and loadActiveRuleset
   (with its rules read) take throwOnReadError. analyzeLeagueTrades passes it
   when its caller does, so nothing is stored. Other callers still get the
   defaults or no rules, but a failed settings read is no longer kept for a
   minute. Tests: lib/signal-check/settings-read-errors.test.ts.
2. lib/player-trade-grades.ts: a five minute time bucket is part of the key.
3. Comments corrected in lib/player-profile-cache.ts and lib/pick-outcomes.ts.
4. components/player-profile/trades-tab.test.tsx: traded-again pick outcomes on
   both kinds of card, and an OverviewSidebar case.
5. lib/player-trade-grades.ts: each graded trade's sides are labeled "Team 1"
   and "Team 2" per trade. Tested.

This replaces the "Still not caught" settings note and the "Team N" item under
Noticed above. Share buttons stay removed.

Visitor-facing sentences: no new ones. On a failed settings or ruleset read the
player's Trades tab now shows the existing line "We could not load the grade for
this trade". Changed labels: a card that showed the same team on both sides now
shows "Team 1" and "Team 2".

Checks: npx vitest run, 51 files, 618 tests passed. npx tsc --noEmit clean.
npx eslint on the changed files clean.
