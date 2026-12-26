# Review M-Z11-2-1 (issues 152, 214, 244, 153, 154)

Verdict: FIX FIRST. One medium finding (214 can store a grade built on a failed
read). 152, 244, 153 and 154 do what their briefs ask. 0 high, 1 medium, 4 low.

## Findings

1. MEDIUM. lib/signal-check/settings.ts:202-218, 230-236 and 271-276, reached from
   lib/player-trade-grades.ts:74. A failed settings or ruleset read is stored.
   - loadSignalCheckSettings returns DEFAULT_SETTINGS on an error,
     loadActiveRuleset ignores its error and returns no rules, and loadRulesFor
     ignores its error too. analyzeLeagueTrades then succeeds, hasFailedRead
     sees nothing, and the grades are cached.
   - Failure case, with today's live settings: the near-even threshold is 3 and
     the labels are "Fair Trade" and "Fleeced". The defaults are 2.5, "Near
     even" and "Lopsided". One timeout on beacon_settings and a trade with a
     2.8 percent margin is stored as a win for one side, and every lopsided
     trade is stored with the wrong words.
   - Before this batch the wrong settings lasted 60 seconds in one process
     (memoTtl keeps the fallback, because the function does not throw). Now the
     wrong grades are shared by every visitor for five minutes or more
     (finding 2). So this batch made it worse, and it breaks both the brief
     ("never store a result with a failed league") and CLAUDE.md. Fix it here.
   - No published ruleset has an enabled rule today, so the ruleset half has no
     effect on a figure yet. It will once a rule is published.
   - Fix. settings.ts has no uncommitted change by another batch, so it can be
     edited now:
     a. Inside the memoTtl callback throw on `error || !data`, so memoTtl drops
        the entry. Outside it, catch and return the defaults, unless
        `throwOnReadError` is passed, in which case rethrow. Other callers
        behave as now, except that the fallback is no longer kept for a minute.
     b. Give loadActiveRuleset and loadRulesFor the same option and check both
        errors. Default behavior unchanged.
     c. In analyzeLeagueTrades pass the option to both calls
        (lib/league-signal-check.ts:526 and 591). The throw lands in the
        existing catch, the league is marked failed, and nothing is stored.
     d. Tests: with the option each of the three failed reads throws; without
        it the fallback is returned; a failed settings read is read again on
        the next call.

2. LOW. lib/player-trade-grades.ts:133-134. "Five minutes" is not a limit on age.
   unstable_cache serves an expired entry while it rebuilds, as the header of
   lib/on-the-clock/board-cache.ts says. Failure case: an admin changes the
   thresholds at noon; the first visitor to a quiet player at 6 pm still gets
   the old grade. A value sync clears the tag, so values are not affected this
   way. Fix: add the five minute time bucket to the key, as board-cache.ts does.

3. LOW. lib/player-profile-cache.ts:161-163 now says the wrong thing: that the
   grading "still runs per request" and "is deliberately NOT cached here".
   lib/pick-outcomes.ts:14-15 says "nothing here is cached", and its result now
   is, by this caller. Correct both comments.

4. LOW. Test gaps for 244.
   - The Overview tab's key change (overview-sidebar.tsx:159) has no test.
   - The anonymous card is tested with no used pick. A "traded" outcome holds an
     href with the league id and a transaction id, and `noLinks={anonymous}` is
     all that keeps it off the page. Add one such outcome to
     trades-tab.test.tsx, and an OverviewSidebar case with the same checks.

5. LOW, older than this batch, moved into the new file.
   lib/player-trade-grades.ts:66-72. Roster labels are merged across all of a
   league's trades, but the numbers are per trade, so the last trade wins.
   Failure case: trade one is rosters 1 and 5, trade two is rosters 5 and 8;
   roster 5 becomes "Team 1" and trade one shows Team 1 against Team 1. A
   read-only count over stored trades finds 258 such cards on 196 players.
   No audit brief that names these files covers it. Not required for this batch,
   but small: rosters are sorted the same way in both places, so side a is
   always Team 1 and side b always Team 2. Set each side's teamLabel per trade
   after grading. If it is left, record it as a new item.

## Questions asked

A. Does removing the share buttons go further than the brief? No. The brief's
   proposed fix is to leave out both copy buttons, its Risk line says visitors
   lose them, and both verifiers keep that and add neutral element ids. The
   owner approved it with no note. 1136 is a different page and agrees with it.
   - What a visitor loses, on a player's Trades tab only: "Copy link to this
     trade" (an address on that league's transactions page) and "Copy shareable
     image link for this trade". The same trade in its league's transactions
     page keeps both. The Overview tab never had them. The owner must be told.
   - Smallest change that would keep sharing and stay anonymous: one button that
     copies the player page's own Trades tab address. It is not tied to one
     trade, since a position moves when a new trade arrives. Sharing one trade
     or its picture needs a new opaque trade id plus a picture mode with
     numbered teams and no league line. A flag on the present picture route is
     not enough, because the transaction id in the address still opens the named
     picture. Either is new work and is not recommended here.

B. Does any id or name still reach the browser? No, on both tabs.
   - Trades tab: SignalCheckTradeCard, MiniTrade and PickOutcomeBlock are server
     components. The only client components that took ids, the two copy buttons,
     are not rendered. Element ids and list keys use the position. failedLeagues,
     the cached hrefs and the PlayerTrade rows stay on the server.
   - Overview tab: OverviewSidebar and MiniTrade are server components, the only
     client part is the value chart, which gets no trade data, and the key is
     now the position.
   - What remains: MiniTrade keys each side by the roster number within its
     league (mini-trade.tsx:40), such as 5. With no league beside it that leads
     nowhere. The card also carries the trade's exact time, as it did before.
   - Limit of the promise: league_transactions is readable by anyone by policy,
     and find_player_trade_transactions can be called signed out (checked in the
     database). A person who queries the public API can still find the league.
     The page keeps its promise; the data was always public. This is by design
     in migration 0143 and is not a finding for this batch.

C. Who Should I Start: yes, the same leak, and more direct, since it is a visible
   link. market-tab.tsx:555-562 links to the league, and line 499 puts the
   transaction id in a key, which is enough to open the named picture. It is
   issue 1136, Low, approved, so it belongs to the Low round, not this batch.
   When it is built: remove the link, change the key at 499 to the position
   (the 1136 brief does not mention the key), and update
   components/league-open-link.test.ts:43 and lib/league-links.test.ts:1076.
   The tab is a server component, so the league name is not sent.

D. Cache key for 214. Version, player and the ordered trade ids. That is right.
   - Source: grading always uses FF Beacon values (lib/signal-check/values.ts).
     The reader's source only names the notice and is read outside the cache.
   - Format: each trade is graded in its own league's format, from the league
     row the trade ids imply. The reader's format is not used.
   - Values, pick values and settings are not in the key. The player values tag
     clears the first two after a sync; settings wait for expiry (finding 2).
   - Nothing about the reader is stored.

E. Every other read under the grade does reach the failure path: leagues, format,
   supported formats, player match, pick positions, startup picks, ranked board,
   pool maximum, player rows, values, pick snapshots and pick outcomes.

## Confirmed

- 152: K and DEF get no stat columns. Header and cell counts match on played,
  missed, bye and upcoming rows and in the career table. The comparison button
  and its note are hidden. Stored positions are exactly "K" and "DEF".
- 153: the new sentence matches finishTint (top three yellow, then up to
  STARTER_RANGE), is in both places, and does not repeat the next sentence.
- 154: the sentence matches the bestWeek sort and shows only with two or more
  weeks.
- throwOnReadError is off for every other caller of analyzeLeagueTrades, so the
  transactions page, picture, relay, Manager Pulse and Would You Rather are
  unchanged. The transactions page still passes both ids.
- The Map round trip and the throw-past-the-cache pattern are correct.
- 25 test files, 205 tests pass. Typecheck has no errors anywhere. ESLint is
  clean on the two changed files and two component folders I ran it on. No guard
  test or allow list was touched.

## Noticed, outside this batch

- 123 players have position P (punters) and still get rushing and receiving
  columns if their page is opened. The brief names only K and DEF.
- findPlayerTrades ignores read errors, so a failure is kept for an hour as "No
  trades" (the builder's note is right). It is older than this batch.

## Not checked

- Not viewed in a browser or with a screen reader, and the page data of a running
  build was not inspected; B is from the code.
- How long grading takes before and after.
