Review, batch M-Z11-3-1 (audit 68, 312, 311)

VERDICT: fix the three medium findings, then commit. No high findings. The core of all
three issues is built correctly: failures throw, nothing failed is cached, and each
profile section catches its own read. 3 medium, 7 low.

FINDINGS

1. Medium. app/rankings/community/page.tsx:86-128 and 155-158. Two failed reads still end
   as "building" plus noindex, which the brief for 311 forbids.
   a. The published list (loadRankerSiteStats) fails on the bare URL. defaultPublished is
      null, so the page falls to the reader's own format. For a crawler that is the site
      default. If that format is not published and another one is, the page says "Not
      enough people ranking ... yet" and answers noindex. Nothing is published today
      (checked in the database: 13 formats, 0 published), so this starts to matter with
      the first published format that is not the default.
   b. getActiveFormats fails with no last good copy and returns []. format is null, no row
      is read, and communityPageState(null) gives building: 0 boards, "Not enough people
      ranking this format yet", noindex.
   Fix: read formats through getActiveFormatsStrict (already in HEAD) and catch it as its
   own failed state. When publishedSlugs is null and no valid ?format= was asked for, do
   not answer noindex and do not claim the board is still being built; treat state as
   unread unless the resolved format is published. Add a test for each case. The present
   "published list" test uses one format that is itself published, so it misses (a).

2. Medium. lib/player-profile/defender.ts:192-197 and 479. A failed team slate still
   labels a past bye week "Did not play". With an empty slate, isBye is false, and a bye
   has no stat row, so every bye at or before lastPlayedWeek becomes "missed". The result
   is no longer cached, but it is shown, and the comment says only that "an empty slate
   claims no byes". Failing input: buildDefenderWeeks with stats for weeks 1 to 6 and 8 to
   10, empty teamWeeks and slateWeeks, lastPlayedWeek 10: week 7 is "missed".
   This is the false label issue 68 names.
   Fix: pass slate.failed into buildDefenderWeeks and give a past week with no stat row its
   own status, for example "Could not be checked". Do not reuse "unavailable", whose words
   are "Snap count unavailable". Test it.

3. Medium (accessibility). Several failure sentences replace a headed section without its
   heading, so they sit under the wrong heading or none.
   - components/player-profile/overview-tab.tsx:276 and defender-tabs.tsx:193: the depth
     chart sentence follows the bio panel, so it reads as part of the bio. The "Depth
     chart" heading is gone.
   - defender-tabs.tsx:212: no "game log" heading, and the "This week" panel disappears
     from the side column.
   - defender-tabs.tsx:252-258: the whole Statistics tab is one paragraph with no h2.
   A reader moving by heading finds nothing where the section should be. The offensive game
   log, value, projections, career and weekly stats do this correctly, inside their Panel.
   Fix: wrap these in the same Panel with the same title and heading level.

4. Low (accessibility). components/player-profile/load-failed.tsx:4. role="status" is on
   text that is there when the section arrives. The tabs stream in, so a screen reader may
   announce every one. A bad moment on the Overview can produce eight: finishes twice (hero
   and side column), headline, depth chart, game log, value, projections and trades. Fix:
   drop the role, since the headings from finding 3 make each sentence findable, or keep
   one status for the page.

5. Low. components/player-profile/stats-tab.tsx:313. "Weekly projections could not be
   loaded" also shows when the projections loaded and only the stats read failed. For a
   retired player with no projections, it names a panel that he never has. Fix: with
   projections read and hasProjections false, show nothing. With projections read and
   stats failed, say that the stats behind the card could not be loaded.

6. Low. app/tools/custom-rankings/page.tsx:132. With stats null the page renders an empty
   dl under the sentence. Fix: render the dl only when stats is set.

7. Low. lib/player-profile.ts:167-206 and overview-sidebar.tsx:109. If the format list or
   source list cannot be read and there is no last good copy, formatConfigId or
   valueSourceSlug is null, the value loaders return early without an error, and the panel
   says "No value". valueFailed stays false. This predates the batch and needs a cold
   process. Fix: set valueFailed when formatConfigId is null or the registry is empty.

8. Low, outside the brief's files. lib/relays/load.ts:432 returns [] on a failed read, so
   the profile's Beacon Brief tab says "No Beacon Brief report mentions {name} yet". It is
   not cached. Fix here or log it as a follow-up.

9. Low. defender-tabs.tsx:179. With no defender data the scoring selector still shows with
   "Every point figure below is worked out ... under the scoring you pick", and there is no
   figure to change. The builder noted it. Fix: leave the provider's selector out when data
   is null.

10. Low. Test gaps. No test renders DefenderOverviewTab or DefenderStatsTab with a failed
    read. The invalid slug case tests the helper only, not that loadPlayerAndContext
    returns null and generateMetadata does not throw. The missing canonical, and the new
    catches in custom-rankings and the board editor, have no test.
    Minor: overview-sidebar.tsx:103-129 was not re-indented inside its new fragment, and
    the comment at lib/player-profile.ts:125 says every loader there throws, while
    loadTeamRow logs and goes on.

CONFIRMED

68
- Every loader behind unstable_cache in lib/player-profile-cache.ts throws on an error, so
  no failure is stored. The defender result with failed snap counts or a failed slate goes
  past the cache.
- Every caller of a changed loader has a catch: page.tsx, overview-tab, overview-game-log,
  stats-tab and defender-tabs. The other uncaught reads on the page (settings, schedule,
  market signals, pick outcomes, IDP rank line) return a fallback on a read error.
- Cache keys carry player, format, value source, days and projection source as each read
  needs. loadProjectionsMap has no source in its key and always reads Sleeper, by design.
  No cached shape changed for stored entries, so no version bump is needed.
- The batch adds no retry. Retries stay in lib/supabase/retrying-fetch.ts (up to three
  more tries inside a 10 second limit). An uncached failure is asked again on the next view.
- 404 is decided before streaming. A real database failure throws and gives an error, not
  404 or noindex. A missing player still gets 404.
- Null points on a played game still count as zero (pointsFromStatRow).
- No stored pts column is read for a defender. Lines are scored through lib/idp.
- Each projection and accuracy read names one source. Sources show by display name.
- One h1 (the hero). Nothing new is hidden at a small width.
- New sentences are plain ASCII, American English and follow the writing rules. The only
  untrue case found is finding 5.

312
- Already fixed by 2ba18b5f in loadPlayerAndContext and generateMetadata. The added codes
  are right. A SELECT with a null byte gave 22021 on the live database. All 10,484 player
  slugs match a-z, 0-9 and hyphen, so no real player can hit it. Timeouts and connection
  errors carry other codes and still throw. Not checked: whether a crafted address reaches
  the database as a raw null byte or still percent-encoded; the second is a plain miss.

311
- All community readers throw, and null means no row. Page states: published gives index and
  a canonical; truly not enough boards gives noindex and no canonical; a failed format row
  gives index, no canonical and "Not available"; a failed player list keeps index and the
  canonical and says it could not be read. The exceptions are in finding 1.
- custom-rankings keeps the builder working without the counts. The board editor keeps
  working and says the comparison is missing. app/rankings and the profile's community rank
  already had catches.

SHARED FILES AND COMMIT ORDER

overview-tab.tsx
- M-Z10-2-1: the findPlayerTradesCached catch with its comment, and "trades ?? []".
- This batch: everything else (imports, settleRead calls, the unpacking block, the null
  finishes type, the LoadFailed lines, valueFailed, projectionsFailed, projections null).
- The trades catch sits inside the same Promise.all hunk as this batch's lines.
overview-sidebar.tsx
- M-Z10-2-1: trades typed as nullable, and the "Recent trades could not be loaded" branch.
- This batch: the LoadFailed import, valueFailed, projectionsFailed, nullable finishes and
  the two panel branches.
trades-tab.test.tsx is all M-Z10-2-1. Both files are coherent as they stand.

Imports from files changed in other uncommitted batches:
- lib/source.ts and, through it, lib/memo-ttl.ts (M-Z01-2-1): community page,
  custom-rankings, board editor, lib/player-profile.ts.
- lib/player-trades.ts (M-Z10-2-1): lib/player-profile-cache.ts, overview-sidebar.tsx.
- lib/start-sit/clock.ts (another batch, in progress): overview-tab, stats-tab,
  lib/player-profile.ts (type only).
- lib/supabase/server.ts and retrying-fetch.ts (M-Z01-2-1): most files here.
Every name this batch imports from them already exists in HEAD, so none blocks the compile.
Commit M-Z10-2-1 first, or together with this batch, because of the shared hunks and
because without lib/player-trades.ts a failed trades read is still cached as no trades.
New files that must go in this commit: lib/player-profile/settle-read.ts,
components/player-profile/load-failed.tsx and the four new test files.

CHECKS
- vitest, default reporter, on the areas named plus lib/player-trades: 41 files, 374 passed.
- eslint on the batch's areas: clean.
- tsc: clean on the last run. An earlier run had one error outside the batch
  (app/season/[week]/page.tsx, resolveSeasonClockStrict), from another builder's edit.
- No guard test or allow list was touched by this batch.

NOT CHECKED
- Browser, screen reader, build, full suite, or a real outage.
