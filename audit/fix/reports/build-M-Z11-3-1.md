Build report, batch M-Z11-3-1 (audit 68, 312, 311)

#68 A failed read could blank parts of a player page for a day: BUILT

Already done before this batch (uncommitted, M-Z10-2-1): lib/player-trades.ts throws on a
failed read, and the Overview tab catches it. The Trades tab and who-should-i-start
already catch (components/player-profile/trades-tab.tsx, app/tools/who-should-i-start/page.tsx).
lib/season-schedule.ts already does not cache a failure.

Changed:
- lib/player-profile.ts: finishes, value series, trends, latest value, weekly stats,
  weekly projections (both reads), past projections, depth chart and latest headline
  throw on a failed read, so unstable_cache stores nothing. loadTeamRow is not cached
  and only supplies colors and a chant: it logs and goes on.
- lib/player-profile/settle-read.ts (new): catches outside the cache and logs.
- components/player-profile/load-failed.tsx (new): the sentence a section shows.
- app/players/[slug]/page.tsx, overview-tab, overview-sidebar, overview-game-log,
  stats-tab, defender-tabs, positional-finishes, player-hero: a catch per section.
- lib/player-profile/defender.ts: stats, projections, seasons, finishes, accuracy and both
  played-week reads throw. A failed team slate is served but not cached (new
  slateUnavailable flag, lib/player-profile-cache.ts).

Cache keys were not bumped: no cached shape changed, and any empty entry already stored
expires within a day.

#312 Database error answered as "player not found": ALREADY FIXED (2ba18b5f), one gap built
loadPlayerAndContext and generateMetadata already threw on a failed read. Added the
verifier's case: database codes 22021 and 22P05 (slug rejected as text) stay a 404
(isInvalidSlugError). Those codes were not reproduced against the live database.

#311 Failed community rankings read cached as "not published" or a short list: BUILT
- lib/ranking-boards/community-page-data.ts, community-state.ts, community-comparison.ts:
  throw on a failed read; null only for no row.
- app/rankings/community/page.tsx: a failed read is its own state. No noindex, no zeros,
  no canonical when the published list is unread, no "(not enough boards yet)" label.
- app/tools/custom-rankings/page.tsx and app/my-beacon/rankings/[boardId]/page.tsx: catches.
- app/rankings/page.tsx and the profile's community rank already had catches.

New or changed visitor-facing sentences
- "<What> could not be loaded just now. Reload the page to try again." where <What> is:
  "Positional finishes", "The value trend", "Projections", "The latest headline",
  "The depth chart", "The game log", "Weekly projections", "Career totals",
  "Weekly stats", "The game log and projections", "Defensive stats and projections".
- "Board and player counts could not be loaded just now."
- "The community comparison could not be loaded just now. Reload the page to try again."
- "Not available" (community page masthead figures when unread).
- Unchanged, now also used for a failed read: "The community board for {format} could not
  be read just now. Try again in a minute."

Shared files (other builders' uncommitted work was in them; only added to, nothing reverted)
components/player-profile/overview-tab.tsx, overview-sidebar.tsx.

DATABASE STEP: none. DASHBOARD STEP: none.

Tests added: lib/player-profile-read-failures.test.ts,
components/player-profile/profile-read-failures.test.tsx,
lib/ranking-boards/community-reads.test.ts,
app/rankings/community/page-read-failure.test.tsx, one case in
lib/player-profile-cache.test.ts.

Checks
- vitest on the player profile, ranking boards, rankings, sitemap, players, my-beacon
  rankings, custom rankings, who-should-i-start and idp tests: 65 files, 571 passed.
- vitest guard and naming tests: 11 files, 71 passed.
- eslint on changed files: clean.
- tsc: clean on the last run. An earlier run showed two passing errors in
  app/leagues/[league_id]/trade-ideas/page.tsx (another builder's work in progress).
- Not run: build, full suite, browser or screen reader check.

Noticed, not fixed
- overview-tab loadPositionRank and lib/market-signals reads ignore errors (not cached, so
  the clause or badge is only left out for that request).
- A failed defender read still shows the IDP scoring selector with nothing to rescore on
  the Overview tab.

Review fixes (audit/fix/reports/review-M-Z11-3-1.md, all 3 medium and 7 low)

1. Community page reads formats through getActiveFormatsStrict. A failed format list,
   format row, or published list (when the page picked an unpublished format itself) is
   the failed state: indexable, no canonical, no "Not enough people".
2. A failed team slate marks a past week with no stat or projection row "unchecked".
3. Depth chart, defender game log, This week and the defender Statistics tab keep their
   headings (Panel) over the failure sentence.
4. role="status" removed from LoadFailed. The same role on the trades sentence in
   overview-sidebar.tsx is M-Z10-2-1's line and was left.
5. Statistics: no projections panel when only stats failed and there are no projections.
6. No empty dl on the rankings builder. 7. Value panel says it failed with no format or
   source list. 8. loadRelaysForPlayer throws and the Beacon Brief tab says so
   (lib/relays/load.ts, outside the brief). 9. No scoring selector without defender data.
10. Tests added for each; sidebar re-indented; loader comment corrected.
    components/player-profile/projection-tabs.test.tsx gained registry: [] in its fixture.

Changed visitor-facing sentences (these replace the ones above where they differ)
- "The community rankings for {format} could not be loaded just now. Try again in a minute."
- "Week could not be loaded" (defender game log cell)
- "The game log could not be loaded just now. Reload the page to try again."
- "This week's projection could not be loaded just now. Reload the page to try again."
- "Season totals could not be loaded just now. Reload the page to try again."
- "Positional finishes could not be loaded just now. Reload the page to try again."
- "The stats behind the weekly projections card could not be loaded just now. Reload the
  page to try again."
- "Reports could not be loaded just now. Reload the page to try again."
- Removed: "The game log and projections ..." and "Defensive stats and projections ...".

Checks: tsc clean, eslint clean on changed files, vitest (same areas plus lib/relays and
guard/naming) 87 files, 799 passed. Not run: build, full suite, browser, screen reader.

Second review fixes (both low)
1. components/player-profile/trades-tab.tsx: a failed tab keeps the "Trades" panel heading
   over the unchanged sentence. New trades-tab-read-failure.test.tsx.
2. A failed headline keeps the "Latest headline" section (quick-news.tsx gained
   loadFailed; overview-tab and defender-tabs pass it). No new visitor-facing sentence.
Checks: tsc and eslint clean, components/player-profile 9 files, 49 passed.
