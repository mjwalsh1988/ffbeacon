# Cockpit Stage 5: the full review

Status: review done and fixes committed (2026-12-22), with the browser checks
listed under "Not verified" still owed. Reviewed range: 00a2b93 to 4db2600. Nothing was
pushed and no production switch was changed.

## Method

- One Opus reviewer per lens of Part 13 (wiring, no-touch audit, duplication,
  security, performance, accessibility, search, data rules), each given the
  lens text, the spec parts it needed and the file list, never a builder's
  conclusions. The regressions lens is the browser passes (Sonnet).
- Every finding was checked against the code by the lead before a fix was
  ordered. Fixes were made by Sonnet agents with separate file ownership, read
  by the lead, then checked by an Opus reviewer per group.
- Browser passes ran on a local production build with the switches forced by an
  environment variable on the local servers only (a temporary line in
  lib/site-layout/settings.ts and one in lib/account-tracking/suspension.ts,
  both removed from the tree before any commit).

Severity is blocker, should-fix or nit. Status is FIXED, NOT FIXED (with the
reason), FOR THE OWNER (a decision), or RECORD (a documentation entry).

## Lens 1. Wiring

| Id | Severity | Where | Finding | Status |
| --- | --- | --- | --- | --- |
| W1 | should-fix | app/leagues/[league_id]/trade-ideas/page.tsx:314 and 349, components/league-shell/jobs.ts:181 | The older "season is over" notice ran ahead of the season gate, so a finished dynasty or keeper league never reached the value-ranked deals FIX-R2-15 describes, and with League jobs on, Open sent a finished dynasty league to that dead end. | FIXED: the notice shows only for a league that does not carry over (season-view.ts) |
| W2 | should-fix | lib/trade-builder/resolve-calculator-league.ts:79, components/trade-builder/league-check-builder.tsx | A member on their own saved handle got ?username=their own name on "See the full league analysis", which made the league page treat them as a visitor. | FIXED: separate linkUsername, null for the reader's own handle |
| W3 | should-fix | app/tools/trade-calculator/calculator-slot.tsx, components/trade-builder/calculator-league-picker.tsx | Picking another league in the calculator did not update the current league, so the bar still said "Working in" the old one. | FIXED: RememberLeagueSlot with announce for the reader's own view |
| W4 | should-fix | lib/trade-builder/resolve-calculator-league.ts:88 | The stored current league was opened without the member home check or the stored-roster ownership check (D7: the hint is re-derived every time). | FIXED: currentLeagueHint |
| W5 | should-fix | app/leagues/[league_id]/lineups/page.tsx:513 | "Work out what to bid" went to the bare FAAB tool. | FIXED: the league's Waivers page with League jobs on and the reader's own team; otherwise /tools/faab as before |
| W6 | nit | lib/site-layout/default-settings.ts:257 | The Draft tab note does not say it has no menu link while League jobs is off. | FIXED: the note says so |
| W7 | nit | components/app-shell/section-subnav.tsx:166, nav-levels.tsx:408 | Trade Builder menu row is a same-path next/link (see B1). | FIXED: plain anchors |
| W8 | nit | components/trade-builder/calculator-league-picker.tsx:104 | &sync=failed was written and never read. | FIXED: removed |

## Lens 2. Regressions (browser)

First pass (chopped teams, Final pending, League not found), signed in, local build of 4db2600.

| Id | Severity | Where | Finding | Status |
| --- | --- | --- | --- | --- |
| B1 | blocker | components/league-schedule/schedule-controls.tsx:144 and the Lineups week picker | The week picker often does nothing: it announces the new week but the address and page stay. Failed every try with switches on and 2 of 4 with switches off, so it is likely live in production. Same-path router.push never commits on Next 15.5.25. | FIXED: full page load with a Show week or Show team button, focus returned to the control |
| B3 | should-fix | app/leagues/[league_id]/teams/[roster_id]/page.tsx | A chopped team's page says nothing about being chopped and offers Blueprint and Who Should I Start links that lead nowhere. | FIXED: the page says the team was chopped and drops the dead links |
| B4 | should-fix | Matchups in a chopped league | Speaks of playoff games, byes and brackets, "18 games, none played yet". | FIXED: chopped wording without playoffs, byes or brackets |
| B6 | should-fix | Matchups, a past week of a finished league | "16 games, none played yet" and "No projection" for a week long past. | FIXED in wording: "No scores are stored". The data gap behind it is FOR THE OWNER |
| B7 | should-fix | /leagues/[real id]/teams/999 | Says "League not found" for a league that exists. | FIXED: "Team not found" for a real league |
| B8 | should-fix | Every league page, a league id that does not exist, signed in | The tab title is the page's ordinary title and the h1 is the site-wide "We could not find that page"; "League not found" never shows. | FIXED: title and page say League not found when Sleeper says the league does not exist; a failed read or a prefetch never does |
| B9 | nit | Matchups cards | The "Final pending" chip sits above the card's h3, so heading navigation skips it. | FIXED: chip after the h3 |
| B10 | nit | ChoppedState on Trade Ideas, Waivers, Blueprint | Repeats "there is no lineup to set", off topic there. | FIXED: neutral sentence; the lineup line only on lineup pages |

Confirmed correct in the browser: the chopped sentence on overview, Lineups,
Matchups, Waivers, both Trade Ideas modes and Blueprint; no dead bid, swap or
Price control for a chopped team; one h1 and matching titles; no sideways
scroll at 360 px on overview, Lineups and Matchups; no zero beside "Final
pending"; Back to League Pulse keeps its own title; Back and Forward titles.

Second pass, on a rebuilt copy after the first fixes. The week picker passed
every point on Matchups and Lineups, before the later changes to those
controls. The suspended My Beacon pages, the orders title and Try again on the
manual FAAB result passed. The masking of later announcements by the copy
announcement was not checked: a rough estimate result has no copy button.

| Id | Severity | Where | Finding | Status |
| --- | --- | --- | --- | --- |
| B11 | should-fix | components/power-pulse/rank-mode-toggle.tsx:54 | The rank mode toggle does nothing (same-path navigation). | FIXED: full page load; not rechecked in a browser |
| B12 | should-fix | components/picks-toggle.tsx:31 | The picks switch does nothing (same-path navigation) and focus falls to the body. | FIXED: full page load; not rechecked in a browser |
| B13 | should-fix | components/format-toggle.tsx:105, source-toggle.tsx | Focus falls to the body after a change in the header menu. | FIXED: focus returns to the trigger; not rechecked in a browser |
| B14 | should-fix | lib/league-reader.ts, missingLeagueMetadata | A suspended league page kept the league name as its title. | FIXED: "Account suspended"; not rechecked in a browser |

The FAAB and trade calculator pages show the suspended banner under their normal
titles. That is by design, since reading stays open.

Third pass: the parity sheet (4.5) with the switches off and the tool matrix
(4.6) with the switches on. No failure against either.

- Switches off: the marketing home shows; the league menu has no Waivers or
  Draft tab and those addresses say "League not found"; no attention list.
- Switches on: the member home lists 34 leagues; Waivers says "211 free agents
  loaded." and the bid for one player matches /tools/faab word for word; the
  Draft tab loads; the trade calculator totals sentence reads; the Lineups swap
  link opens the same two players with the same margin; scrolling the member
  home league list started no league request.
- Not checked in this pass: a "No market value" player (none found), the
  attention list (none showed), a live or not started draft, signed-out states,
  screen widths, editions, share images, Sleeper call counts.

| Id | Severity | Where | Finding | Status |
| --- | --- | --- | --- | --- |
| B15 | should-fix | lib/use-league-warmup.ts, app/api/leagues/[league_id]/warm/route.ts | On the member home, focusing a league link fired POST /api/leagues/{id}/warm for each one (21 in the test, focus set by script and not by a Tab press), and warm runs a league sync. | FOR THE OWNER |

Still owed: the keyboard pass, a signed-out pass, Sleeper call counts (4.7) and
a browser check of the fixes made after the second build.

## Lens 3. No-touch audit

101 no-touch matches (63 code, 38 tests). 19 of the 63 code files had an entry.

| Id | Severity | Where | Finding | Status |
| --- | --- | --- | --- | --- |
| NT1 | should-fix | Part 16 | Commit 4db2600 changed 43 no-touch code files with no Part 16 entry; line 2462 still says the no-touch diff is empty. | RECORD: added to Part 16 |
| NT2 | should-fix | app/leagues/[league_id]/trade-ideas/page.tsx:113 | Trade Ideas did not refresh a settled league, against the recorded rule that a trade builder never opens on old rosters. | FIXED: resyncSettled for a league that carries over only (a one-year league shows the notice and keeps its stored brackets) |
| NT3 | should-fix | lib/power-pulse/engine.ts:846 | Opponents with a weekly mean of 0 are left out of strength of schedule in the regular season. A model figure changed beyond what progress.md says, with switches off. | FOR THE OWNER: approve or revert |
| NT4 | should-fix | lib/league-view-gate.test.ts:231 | getSyncedLeague( swapped for storedLeagueForMetadata( in the guard; not in Part 14 or 16. Not a loosening in effect (metadata-no-sync.test.ts forbids a sync in metadata). | RECORD: added to Part 16; FOR THE OWNER to approve |
| NT5 | nit | Part 16 lines 1551 to 1560 | The JsonColumn entry omits nine type-only no-touch files. | RECORD: added to Part 16 |
| NT6 | nit | Part 16 lines 2318, 2338, 2363 | On The Clock entries do not name client.ts, use-draft-sync.ts, settings.ts, sleeper-sync.ts, lookup-failure.ts. | RECORD: added to Part 16 |
| NT7 | nit | lib/faab/multi-league.test.ts:60 | A pinned assertion was reversed for co-owners (matches FIX-R2-10). | RECORD: added to Part 16 |

## Lens 4. Duplication

M1 to M10 are all done or have a recorded reason.

| Id | Severity | Where | Finding | Status |
| --- | --- | --- | --- | --- |
| D1 | should-fix | lib/sleeper-leagues/list-member-leagues.ts:91 and its four callers | A Sleeper timeout was reported as "No leagues found" by FAAB, Who Should I Start and the import panel; only the calculator picker worked around it. | FIXED: `failed` in the shared core; all four callers say "Sleeper did not answer"; Retry or Try again offered |
| D2 | should-fix | app/my-beacon/sleeper-leagues/page.tsx:122 | My Beacon told a member their Sleeper account was gone after a timeout. | FIXED: handleUnconfirmedMessage |
| D3 | should-fix, latent | lib/trade-builder/load-calculator-league.ts:164, lib/trade-finder-grade.ts:234, lib/trade-finder-data.ts:335 | The grading format rule is copied, and Trade Ideas totals use a third rule. No difference today (signal_check_disabled_formats is empty). | NOT FIXED: needs the owner's choice of which board Trade Ideas totals use when the closest board is disabled; touches no-touch files |
| D4 | nit | load-calculator-league.ts:116 and 258, trade-finder-data.ts:240 and 502 | Pick pricing is copied, with different source fallbacks. | NOT FIXED: same reason as D3 |
| D5 | nit | lib/league-blueprint/cache.ts:213 | The Blueprint's own week fallback turns an unknown week into 0, so the deadline gate reads open. | FIXED: resolveLiveWeek; an unknown week is a failed read |
| D6 | nit | lib/sleeper-leagues/sync-member-league.ts:32 | Stale comment. | FIXED |

## Lens 5. Security

No blocker or should-fix. Live check by the lead: user_preferences has own-row
policies plus the three restrictive active-account policies;
current_sleeper_league_id is SELECT only for anon and authenticated and is
written by the admin client in app/actions/current-league.ts;
account_signup_records is service role only.

| Id | Severity | Where | Finding | Status |
| --- | --- | --- | --- | --- |
| S1 | nit | app/tools/trade-calculator/league-actions.ts:100 | Two addresses could fill a league's shared load budget and lock its members out of league mode. | FIXED: a signed-in caller falls back to their own budget; guests stay under the cap. Assumes email confirmation is on in the auth settings |
| S2 | nit | app/actions/commerce.ts:439 and 484 | League and roster reads ran before the retry rate limit claim. | FIXED: claim first. No price, amount or Stripe call changed |

## Lens 6. Performance

| Id | Severity | Where | Finding | Status |
| --- | --- | --- | --- | --- |
| P1 | should-fix | lib/live-week.ts:35 | The kickoff calendar was read on every call: 10 identical reads for "Price in all my leagues". | FIXED: 60 second in-process memo; an empty or failed read is never held |
| P2 | nit | app/page.tsx:249 | The member home waited for marketing content it never used. | FIXED |
| P3 | nit | lib/cockpit/member-leagues.ts:125 | Four independent reads ran one after another. | FIXED: one Promise.all |
| P4 | nit | lib/chopped/reader-out.ts:18 | An extra league read on every Waivers view and bid, even in a league that cannot chop. | FIXED: callers pass the metadata they hold |
| P5 | nit | lib/faab/idp-free-agents.ts:73 | An uncached players query on a jsonb path per defender list load. | NOT FIXED: not measured; no query plan was run |
| P6 | nit, older | lib/breakdown/league-mode.ts:188 | Cache key lacked the projection source. | FIXED |

## Lens 7. Accessibility (code half)

| Id | Severity | Where | Finding | Status |
| --- | --- | --- | --- | --- |
| A1 | should-fix | trade-ideas/page.tsx:705 and 1050 | "You were chopped" was said about another manager's team opened by ?roster=. | FIXED |
| A2 | should-fix (inferred) | components/league-not-found-title.tsx:14 | The title observer might rename the next page. Not reproduced in the browser. | FIXED: the title observer was tightened. The rename was never reproduced |
| A3 | should-fix | trade-ideas/page.tsx, YourTeamRail | The side rail showed standing figures for a chopped team. | FIXED |
| A4 | should-fix | components/faab/waivers-free-agent-field.tsx:42 | The free agent list loaded in silence. | FIXED: its own polite region |
| A5 | nit | app/my-beacon/layout.tsx:57 | A suspended reader's tab title is still the page's own. | FIXED: title template in the My Beacon layout; order pages keep their own titles |
| A6 | nit | components/league-view-refused.tsx:177 | The suspended league page offers only Contact support, inside role="alert". | FIXED: the suspended notice is reused |
| A7 | nit | components/league-schedule/team-season.tsx:330 | A chopped league was told it plays every opponent once. | FIXED |
| A8 | nit | app/tools/faab/manual-result.tsx:508 | The defender sentence could be spoken twice. | FIXED: one status region |
| A9 | nit | manual-result.tsx:432 | Focus after Try again landed on a nameless div. | FIXED: role="group", "Bid result" |
| A10 | nit | components/trade-builder/open-trade-builder.tsx:141 | A repeated message was silent the second time. | FIXED |
| A11 | nit, older | app/leagues/[league_id]/not-found.tsx:19 | Hover is near invisible in the day edition. | FIXED |
| A12 | nit | not-found.tsx:12 | Same as B7. | FIXED with B7 |

## Lens 8. Search

Guest home head, tool titles, canonicals, the sitemap and noindex on league
metadata are unchanged. Recorded changes (the /tools description, On The Clock
FAQ, robots line for the calculator's league param) are not defects.

| Id | Severity | Where | Finding | Status |
| --- | --- | --- | --- | --- |
| SE1 | nit, older | matchups/[week]/[roster_id]/page.tsx:235 | "Matchup not found" had no noindex. | FIXED |
| SE2 | nit | waivers/page.tsx:82, draft/page.tsx:74 | The switch-off branch had no noindex of its own. | FIXED |
| SE3 | nit, older | teams/[roster_id]/page.tsx:82 | "Team not found" had no noindex. | FIXED |
| SE4 | nit | app/tools/league-pulse/written-sections.tsx:50 | One FAQ answer (and so the FAQ JSON-LD) gained two sentences with no Part 16 entry. | RECORD: added to Part 16 |

## Lens 9. Data rules

| Id | Severity | Where | Finding | Status |
| --- | --- | --- | --- | --- |
| DR1 | should-fix | components/league-schedule/team-season.tsx:193 | A stale schedule strength figure showed where "No games left" was true. | FIXED |
| DR2 | should-fix | components/trade-builder/league-trade-assets.ts:65 and the totals | An unpriced asset counted as 0: "Total value 0", "You receive 0 in value". | FIXED: "No market value", "Not compared", and a not-counted note for a mixed side |
| DR4 | nit | components/trade-builder/open-trade-builder.tsx:338 | An unpriced asset row printed 0 after a check. | FIXED |
| DR6 | nit | components/league-shell/masthead-team-slot.tsx:126 | The strip ignores the page's ?source=. | NOT FIXED: needs the source passed from every league page; already an open item with the owner |
| DR7 | nit, older | app/api/og/matchup/[league_id]/[week]/[roster_id]/route.tsx:370 and 440 | A missing projection draws "--" on the share image. | FIXED: "No projection" |

## Findings made by the Opus check of the first fixes

| Id | Severity | Where | Finding | Status |
| --- | --- | --- | --- | --- |
| R1-1 | should-fix | trade-ideas/page.tsx getSyncedLeague | The first fix resynced finished one-year leagues too, which drops the stored brackets (and the champion line) because the notice path never runs the derived pass. | FIXED: carry-over leagues only |
| R1-2 | should-fix | app/my-beacon/sleeper-leagues/page.tsx:56 and 199 | leaguesFailed was ignored: "No active leagues found" on a timeout. | FIXED: says Sleeper did not answer |
| R1-3 | should-fix | app/tools/faab/league-panel.tsx:509, app/tools/who-should-i-start/league-panel.tsx:175 | "lookup-failed" opened the username form with no Retry. | FIXED |
| R1-4 | should-fix | app/tools/trade-calculator/sleeper-import-panel.tsx:185 | No way to reload the list after a failure. | FIXED: Try again button |
| R1-5 | should-fix | app/tools/trade-calculator/import-actions.ts:214, app/tools/who-should-i-start/actions.ts:155 | A timeout said "not linked to your Sleeper account" or "Sleeper no longer has a user". | FIXED |
| R1-6 | nit | lineups/page.tsx:517 | The Waivers link showed on another manager's lineup. | FIXED |
| R1-7 | nit | components/trade-ideas | "No projections loaded yet" and "From here on" for a finished season. | FIXED |

## Findings made by the Opus check of the later fixes

No blocker in either check.

| Id | Severity | Where | Finding | Status |
| --- | --- | --- | --- | --- |
| R2a-1 | should-fix | app/tools/faab/manual-result.tsx:441 | The copy announcement masked later announcements. | FIXED |
| R2a-2 | nit | trade totals | Singular wording for one asset with no market value. | FIXED |
| R2b-1 | should-fix | league view controls | Focus return relied on the native fragment, but the controls load inside Suspense. | FIXED: focus on mount from the hash, then the hash is removed |
| R2b-2 | should-fix | week and team selects | A closed select loaded a page on each arrow key (WCAG 3.2.2). | FIXED: select plus a Show button in a form |
| R2b-3 | should-fix | picks-toggle.tsx:31, rank-mode-toggle.tsx:54, transaction-filters.tsx:85, format-toggle.tsx:105, source-toggle.tsx:163, lens-switch.tsx:60 | Other same-path navigations remain. | The second browser pass led to B11 to B13 (picks, rank mode, format and source). transaction-filters.tsx and lens-switch.tsx NOT CHANGED: each is owed a browser press |

Follow-ups: B7 and B8 also cover the transactions and review page titles; A5
covers the My Beacon home title, and order pages, open to a suspended account,
keep their own titles. Not traced: brackets are rebuilt by the derived pass
after a forced resync of a finished dynasty league, but a load refused by a rate
limit leaves them dropped until a later pass.

## Findings made by the Opus check of the focus, button and toggle fixes

No blocker. The fixes for these were not checked in a browser.

| Id | Severity | Where | Finding | Status |
| --- | --- | --- | --- | --- |
| R3-1 | should-fix | components/league-lineups/lineup-controls.tsx | Each of the two forms dropped the other's pending choice. | FIXED: both buttons load the chosen team and the chosen week, and say so ("Loading week 5 for Team B.") |
| R3-2 | should-fix | league view selects | A select value restored by the browser disagreed with the component's state. | FIXED: autoComplete off, and a restored value becomes the pick on mount (useLeagueViewChoice) |
| R3-3 | should-fix, older | league view addresses | The new addresses dropped ?source=. | FIXED: leagueViewHref and LeagueViewLink keep ?source= and other params. Deliberate drops: the Matchups week view drops roster, the team view drops week, Leaderboards Season drops week |
| R3-4 | nit | focus on mount | replaceState leaves Next's canonicalUrl with the fragment, so a later router refresh can restore it. | NOT FIXED: a nit |
| R3-5 | should-fix | focus on mount | It could take focus from a reader who had already moved. | FIXED: it moves focus only from the body |
| R3-6 | should-fix | components/use-full-page-load.ts | The working state never cleared if the load was stopped. | FIXED: released after 10 seconds |

## For the owner

1. NT3: the strength of schedule change in lib/power-pulse/engine.ts (zero-mean
   opponents left out). Approve or revert.
2. NT4: the guard edit in lib/league-view-gate.test.ts line 231.
3. D3 and D4: one grading format rule and one pick price loader for the
   calculator's league mode and Trade Ideas.
4. In a finished season the Trade Ideas rail can show a projected record,
   weakest slot and Power Pulse figures from the last scoring run in the
   season, and lib/trade-finder-data.ts (about line 406) projects six weeks from
   the last scored week. No-touch model code; not changed.
5. The chopped team table on the schedule still lists a weekly "opponent" with
   a win chance. Removing the columns is a design change.
6. S1 assumes email confirmation is on and anonymous sign-ins are off in the
   Supabase auth settings.
7. The week select now has a "Show week" button beside it (team selects "Show
   team") and no longer loads on change. On phones the sticky Lineups bar is
   taller.
8. Other same-page controls were not changed and are owed a browser press each:
   app/leagues/[league_id]/page.tsx:638; transactions/page.tsx:551, 556, 644;
   trade-ideas/page.tsx:1278, 1699 and its retry links; trade-ideas
   mode-tabs.tsx:69, evaluation-states.tsx:102, trade-builder.tsx:454;
   waiver-wire/board-rail.tsx:82, 100; transaction-filters.tsx:85 to 122;
   lens-switch.tsx:60; who-should-i-start week-select.tsx:65 and
   league-panel.tsx:234, 339.
9. Past weeks with no stored scores now say "No scores are stored". The data gap
   under it (league_matchups points 0 and is_final false for those weeks) was
   inferred from code, not queried. A team chopped in the live week still looks
   in.
10. waivers-panel.tsx does not catch a thrown free agent load.
11. B15: whether focusing a league link on the member home should warm the
    league. The warm route's comment says warming on hover or focus is intended.
    A keyboard or screen reader user tabbing through 34 leagues would start a
    sync for each, which the Stage 4 fixes stopped for scroll and prefetch. Not
    changed.

## Not verified

- The fixes made after the second local build (B11 to B14, the R3 fixes and the
  changed week and team controls) were never run in a browser.
- No keyboard-only pass with a real screen reader. Accessibility fixes were
  verified by tests and code reading; the browser passes that did run read the
  accessibility tree and the DOM.
- No signed-out pass.
- No 360 px pass beyond the week picker check at 500 px for the changed
  controls.
- Sleeper call counts (Part 4.7) were not measured.
- The attention list and "No market value" were never seen live.
- A chopped league where the owner's team is still alive, and "Final pending"
  in one of the owner's leagues (viewing finalized the weeks).
- A live draft and a pick arriving over Realtime (no live draft exists).
- Test lookups (about 7 FAAB bids, 2 Who Should I Start loads, 21 warm requests
  and league page views) may have left rate limit and sync rows in production.

## Gate

Run in order on the finished tree, 2026-12-22:

- typecheck: clean.
- lint: zero errors, zero warnings.
- test: 846 files, 10899 tests, all passed (the FIX-R2 gate had 10776).
- build: passed.
- verify:idp-invariant: every sampled ordinary league is identical.
