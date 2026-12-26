Review: M-Z08-2-1 (issues 120, 286, 121, 124, 284)

Verdict: CHANGES NEEDED. Issues 120, 286, 121 and 124 do what their briefs ask. Issue 284
is mostly right, but three failure paths still give a false answer or cache a failure.
0 high, 3 medium, 5 low.

MEDIUM

1. A failed share image is cached publicly for up to 5 minutes.
   app/api/og/breakdown/[a]/[b]/route.tsx:156 and :171, headers at :503.
   Both "Comparison unavailable" answers go through notFoundImage, which sends
   "public, max-age=60, s-maxage=300". The new failed-reads branch adds a route into it.
   Failure case: one trends read times out while a link is being previewed. The edge may
   then serve "Comparison unavailable" for that URL for 5 minutes after the database is back.
   Fix: give notFoundImage a failure option and send "no-store" for the two load failure
   branches. "Players not found", the defender refusal and "Invalid comparison" can keep the
   short cache. Status 503 fits better than 404 for a failure. Add a route test that pins
   the header and the words for a failed read; there is none today.

2. Reads that come before the figures still fail silently, and a leader is still named.
   a. lib/beacon-breakdown.ts:378-385 with lib/source.ts:39-50 and :85-95.
      getAvailableSources ignores its error and getActiveFormats returns [] on a failure. An
      empty list makes valueSource and rankingsSource null, so values, trends and ranks are
      never read, and failedReads stays empty. With no formats, scoringKeyForType(undefined)
      also sets the scoring, whatever ?format= asked for.
      Failure case: format_configs fails on /api/og/breakdown/a/b?format=<a standard format>.
      The card names a leader with no values or ranks, under default scoring, and is cached
      with s-maxage=3600 and a day of stale-while-revalidate.
   b. lib/breakdown/load-extras.ts:590 with lib/start-sit/clock.ts:71-91.
      resolveSeasonClock ignores both of its read errors. A failed season read gives
      season null, so projections are skipped with no onReadFailed call. A failed graded
      season read skips the reliability weeks the same way.
      Failure case: that one read fails. The Projections tab is empty, no notice is shown,
      and the head to head and the share image pick a leader without projections.
   Fix, inside this batch's files: in loadBreakdownCore, treat an empty registry or an empty
   active format list as failed "values", "trends" and "ranks" (neither list is ever empty
   on a working site). In loadBreakdownExtras, call onReadFailed("projections") when
   clock.season is null and onReadFailed("reliability") when clock.gradedSeason is null. Do
   not edit lib/source.ts, which another builder has open. The test file mocks
   getAvailableSources as [], so that mock needs a row. Add a case for each.

3. Two sentences still say "we do not have enough data yet" after a failed read.
   a. app/tools/who-should-i-start/page.tsx:905 passes null recent form when reliability
      failed. recent-form-chart.tsx:113-118 then prints "Not enough graded weeks to chart
      yet." on every card. The build report says recent form is left off the cards; it is not.
   b. page.tsx:1053 still draws MarketTab when "value-history" failed. market-tab.tsx:284-290
      prints "Not enough value history yet to chart for <format>. It builds up as daily
      values are captured." The same tab shows "-" for a failed ADP, rank or 30-day range.
   The general notice sits below the cards and above the tabs, so a screen reader user on a
   card or in the Market tab hears only the false reason.
   Fix: tell the recent form chart that the read failed ("Recent form could not be loaded.")
   or leave it out in that case. Tell MarketTab which reads failed and print "Value history
   could not be loaded. Reload the page to try again." in place of the chart sentence, and
   "Could not be loaded" for a failed stat. Test both.

LOW

4. components/trade-finder.tsx:794-804. The remove handler uses the saved list from the
   moment of the press. If the reader presses Remove and then Saved before the answer
   arrives, the list can load with the trade still in it. The handler then sees its old
   null and leaves the removed trade on the Saved tab.
   Fix: setSaved((cur) => cur === null ? null : cur.filter(...)).

5. lib/breakdown/load-extras.ts:580. The comment says "Never throws for one", but
   loadDefenseSplits (lib/power-pulse/load.ts:869) throws on a failed page. This is safe:
   the page and the image both catch it, and it answers the build report's open question.
   The cost is that one failed matchup read removes the whole comparison. Fix the comment,
   or catch it there and report "projections".

6. components/trade-ideas/trade-outcome.tsx:440-451 still has its own copy of the reasons.
   The brief asked for shared wording. The two agree in meaning today for every cause, so
   nothing false is shown, but they can drift. Use simulationGapSentence there too, or
   record why not.

7. components/trade-ideas/trade-verdict.tsx:632 and trade-outcome.tsx:320. In a package
   trade the top bar says "4,500 value in" (adjusted) and the tile says "Value in 6,000"
   (raw). This was there before the batch. The new note explains the Gap only. One more
   clause saying the totals at the top carry the same adjustment would settle it.

8. lib/breakdown/types.ts:344. affectsEdge decides whether a leader is named, and it has no
   direct test that "adp" and "value-history" alone still allow one. Add it.

CONFIRMED

- 120: a list not yet loaded stays null, the Saved tab loads it, and the message comes from
  the remaining keys. Focus on the Saved tab is unchanged.
- 286: the default sentence is used only at app/leagues/[league_id]/trade-ideas/page.tsx:1666,
  which passes retryHref, so the button exists. suggestion-evaluation.tsx has its own true
  sentence and its own button.
- 121: evaluate.ts sets a cause whenever the simulation did not run. The chopped case is in
  simulationGapSentence, and the after-season filter still drops that sentence (it matches
  "playoff" and "odds"). Their-side odds stay hidden for chopped.
- 124: the tile and the top of the page read the same outcome, so figure and direction
  agree, including after the season and with unpriced assets.
- 284: a failed players read throws and the page keeps its board. Failed value, trend, rank,
  finish, projection, reliability, ADP and history reads are reported by both loaders. No
  metric in lib/breakdown/metrics.ts reads ADP or value history, so affectsEdge is right.
- League mode: a failed league read returns a notice, claims no slot and caches nothing. The
  league and roster reads inside the cached call throw, so those failures are not cached.
- Share image: the slug check, then the rate limit slot, then the reads and the render. The
  limit and its no-store 429 are unchanged.
- Reader's source and format, and the league's own inside a league, are passed as before.
- The three files outside the batch list: load-extras.ts and the page hold only issue 284
  edits, and reasons.ts holds only the chopped case for issue 121.
- No guard test or allow list touched. The one changed assertion in
  trade-verdict-gaps.test.tsx is stricter than before. Added lines are plain ASCII.
- vitest on the batch's areas: 49 files, 714 tests passed. tsc: no errors. eslint on the
  batch files: clean.

NOT CHECKED

- No browser, screen reader or rendered share image. The edge cache behavior in finding 1 is
  read from the headers, not observed.
- loadBreakdownStats and findPlayerTrades failure handling, which the brief does not cover.
- No component in the repo links to /api/og/breakdown, so its live traffic is unknown.
