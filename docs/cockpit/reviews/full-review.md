# Cockpit Stage 5: the full review

Status: review and round 2 done, in two commits (2026-12-22). What is still
unproven is listed under "Not verified"; the Manager Pulse fix for large
accounts can only be checked after deploy. Reviewed range: 00a2b93 to 4db2600. Nothing was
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
| B11 | should-fix | components/power-pulse/rank-mode-toggle.tsx:54 | The rank mode toggle does nothing (same-path navigation). | FIXED: full page load; passed in round 2 pass A |
| B12 | should-fix | components/picks-toggle.tsx:31 | The picks switch does nothing (same-path navigation) and focus falls to the body. | FIXED: full page load; passed in round 2 pass A |
| B13 | should-fix | components/format-toggle.tsx:105, source-toggle.tsx | Focus falls to the body after a change in the header menu. | FIXED: focus returns to the trigger; pass A found F2 and F3, fixed in G15 |
| B14 | should-fix | lib/league-reader.ts, missingLeagueMetadata | A suspended league page kept the league name as its title. | FIXED: "Account suspended"; passed in round 2 pass A |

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
| B15 | should-fix | lib/use-league-warmup.ts, app/api/leagues/[league_id]/warm/route.ts | On the member home, focusing a league link fired POST /api/leagues/{id}/warm for each one (21 in the test, focus set by script and not by a Tab press), and warm runs a league sync. | FIXED in round 2 (decision 1): no sync on focus or hover, and the warm route is deleted |

Still owed after these passes: the keyboard pass, a signed-out pass, Sleeper
call counts (4.7) and a browser check of the fixes made after the second build.
Round 2 passes A and B below cover the signed-out checks and most of the fixes.

## Lens 3. No-touch audit

101 no-touch matches (63 code, 38 tests). 19 of the 63 code files had an entry.

| Id | Severity | Where | Finding | Status |
| --- | --- | --- | --- | --- |
| NT1 | should-fix | Part 16 | Commit 4db2600 changed 43 no-touch code files with no Part 16 entry; line 2462 still says the no-touch diff is empty. | RECORD: added to Part 16 |
| NT2 | should-fix | app/leagues/[league_id]/trade-ideas/page.tsx:113 | Trade Ideas did not refresh a settled league, against the recorded rule that a trade builder never opens on old rosters. | FIXED: resyncSettled for a league that carries over only (a one-year league shows the notice and keeps its stored brackets) |
| NT3 | should-fix | lib/power-pulse/engine.ts:846 | Opponents with a weekly mean of 0 are left out of strength of schedule in the regular season. A model figure changed beyond what progress.md says, with switches off. | APPROVED in round 2 (decision 2): the change is kept |
| NT4 | should-fix | lib/league-view-gate.test.ts:231 | getSyncedLeague( swapped for storedLeagueForMetadata( in the guard; not in Part 14 or 16. Not a loosening in effect (metadata-no-sync.test.ts forbids a sync in metadata). | RECORD: added to Part 16; APPROVED in round 2 (decision 3) |
| NT5 | nit | Part 16 lines 1551 to 1560 | The JsonColumn entry omits nine type-only no-touch files. | RECORD: added to Part 16 |
| NT6 | nit | Part 16 lines 2318, 2338, 2363 | On The Clock entries do not name client.ts, use-draft-sync.ts, settings.ts, sleeper-sync.ts, lookup-failure.ts. | RECORD: added to Part 16 |
| NT7 | nit | lib/faab/multi-league.test.ts:60 | A pinned assertion was reversed for co-owners (matches FIX-R2-10). | RECORD: added to Part 16 |

## Lens 4. Duplication

M1 to M10 are all done or have a recorded reason.

| Id | Severity | Where | Finding | Status |
| --- | --- | --- | --- | --- |
| D1 | should-fix | lib/sleeper-leagues/list-member-leagues.ts:91 and its four callers | A Sleeper timeout was reported as "No leagues found" by FAAB, Who Should I Start and the import panel; only the calculator picker worked around it. | FIXED: `failed` in the shared core; all four callers say "Sleeper did not answer"; Retry or Try again offered |
| D2 | should-fix | app/my-beacon/sleeper-leagues/page.tsx:122 | My Beacon told a member their Sleeper account was gone after a timeout. | FIXED: handleUnconfirmedMessage |
| D3 | should-fix, latent | lib/trade-builder/load-calculator-league.ts:164, lib/trade-finder-grade.ts:234, lib/trade-finder-data.ts:335 | The grading format rule is copied, and Trade Ideas totals use a third rule. No difference today (signal_check_disabled_formats is empty). | FIXED in round 2 (decision 8): one rule in lib/signal-check/grading-format.ts |
| D4 | nit | load-calculator-league.ts:116 and 258, trade-finder-data.ts:240 and 502 | Pick pricing is copied, with different source fallbacks. | FIXED in round 2 (decisions 8 and 9): one rule in lib/pick-pricing.ts |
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
| S1 | nit | app/tools/trade-calculator/league-actions.ts:100 | Two addresses could fill a league's shared load budget and lock its members out of league mode. | FIXED: a signed-in caller falls back to their own budget; guests stay under the cap. Assumes email confirmation is on in the auth settings; read in round 2: Confirm email on, anonymous sign-ins off |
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
| R2b-3 | should-fix | picks-toggle.tsx:31, rank-mode-toggle.tsx:54, transaction-filters.tsx:85, format-toggle.tsx:105, source-toggle.tsx:163, lens-switch.tsx:60 | Other same-path navigations remain. | The second browser pass led to B11 to B13 (picks, rank mode, format and source). transaction-filters.tsx and lens-switch.tsx were owed a browser press; round 2 pass A pressed the same-page controls, and the failures (F1 to F6) and the lens switch were fixed in G15 and G16 |

Follow-ups: B7 and B8 also cover the transactions and review page titles; A5
covers the My Beacon home title, and order pages, open to a suspended account,
keep their own titles. Not traced: brackets are rebuilt by the derived pass
after a forced resync of a finished dynasty league, but a load refused by a rate
limit leaves them dropped until a later pass.

## Findings made by the Opus check of the focus, button and toggle fixes

No blocker. The fixes for these were first run in a browser in round 2 pass A.

| Id | Severity | Where | Finding | Status |
| --- | --- | --- | --- | --- |
| R3-1 | should-fix | components/league-lineups/lineup-controls.tsx | Each of the two forms dropped the other's pending choice. | FIXED: both buttons load the chosen team and the chosen week, and say so ("Loading week 5 for Team B.") |
| R3-2 | should-fix | league view selects | A select value restored by the browser disagreed with the component's state. | FIXED: autoComplete off, and a restored value becomes the pick on mount (useLeagueViewChoice) |
| R3-3 | should-fix, older | league view addresses | The new addresses dropped ?source=. | FIXED: leagueViewHref and LeagueViewLink keep ?source= and other params. Deliberate drops: the Matchups week view drops roster, the team view drops week, Leaderboards Season drops week |
| R3-4 | nit | focus on mount | replaceState leaves Next's canonicalUrl with the fragment, so a later router refresh can restore it. | NOT FIXED: a nit |
| R3-5 | should-fix | focus on mount | It could take focus from a reader who had already moved. | FIXED: it moves focus only from the body |
| R3-6 | should-fix | components/use-full-page-load.ts | The working state never cleared if the load was stopped. | FIXED: released after 10 seconds |

## Round 2: the owner's decisions and what was built (2026-12-22, after commit 611a68a)

### The decisions

1. Member home league links never sync on focus or hover, only on opening a league or a manual sync (B15).
2. Keep the strength of schedule change (NT3).
3. Approve the guard edit in lib/league-view-gate.test.ts (NT4).
4. Keep the Show week button.
5. Remove the opponent and win chance columns for chopped leagues, with nothing looking empty.
6. Dynasty and keeper leagues keep Trade Ideas and the builder all year, with only the dead figures hidden after the season; finished one-year leagues hide Trade Ideas.
7. Check the Supabase auth settings, read only.
8. Merge the duplicate grading format and pick pricing rules (D3, D4) now.
9. Pick prices: use the reader's source where it prices picks; otherwise players come from that source and picks from FF Beacon, with a subtle notice.
10. Everything that grades a trade or move stays on FF Beacon values whatever source is chosen, with a short plain notice saying why.
11. Used picks in trade history keep the original pick and its value, with a subtle old value notice and a small card showing the player it became or what the team got for trading it away.

### What was built

| Decision | Built | Files |
| --- | --- | --- |
| 1 | The focus and hover warm-up is gone, and the warm route and its hook are deleted | components/league-open-link.tsx, lib/league-endpoint-limits.ts, lib/use-league-warmup.ts (deleted), app/api/leagues/[league_id]/warm (deleted) |
| 2, 3, 4 | Nothing to build | |
| 5 | The chopped table shows Week, Score or projection and Outcome | components/league-schedule/team-season.tsx |
| 6 | After the season Trade Ideas judges on value alone: no projected record, playoff odds, projections or Positional WAR; a one-year league shows that the season is over | app/leagues/[league_id]/trade-ideas/page.tsx and season-view.ts, components/trade-ideas, lib/trade-finder-data.ts, lib/trade-impact/load.ts, lib/trade-finder-cross-league.ts |
| 7 | Read from the dashboard: Confirm email on, anonymous sign-ins off, new signups on, manual linking on. Manual linking was judged to open no hole for S1. Nothing was changed | |
| 8, grading format | One rule | lib/signal-check/grading-format.ts, lib/trade-finder-grade.ts, lib/trade-builder/load-calculator-league.ts |
| 8 and 9, pick pricing | One rule, applied pick by pick, with a notice when another source priced a pick. A slot nobody has published is placed from the standings. KTC is no longer a fallback | lib/pick-pricing.ts, lib/pick-price.ts, lib/trade-analyzer.ts, lib/signal-check/values.ts, lib/trade-finder-data.ts, lib/league-format-resolution.ts, lib/league-power-rankings.ts, components/trade-ideas/pick-source-notice.tsx |
| 10 | The values notice was reworded and placed under results | components/decision-values-notice.tsx, decision-values-announcement.tsx, lib/decision-values-names.ts and the pages that show a grade |
| 11 | Old value notice and a block showing what a used pick became | lib/pick-outcomes.ts, components/pick-outcome-block.tsx, used-pick-notice.tsx |
| Owed from round 1 | A free agent load that throws offers Try again | components/faab/waivers-panel.tsx |
| Found in round 2 | The league relay retries a failed read on a later run; the trade age cap is under 23 hours | lib/league-relay/post.ts, relay.ts |

While merging pick pricing the two rules turned out to differ (source
fallback and unknown slots), so the owner was asked, which gave decision 9.
Calculator league mode still grades on FF Beacon values (decision 10).

### Opus check of the round 2 work (R4)

No blocker. Severity was not logged per finding.

| Id | Severity | Where | Finding | Status |
| --- | --- | --- | --- | --- |
| R4-1 | not a blocker | lib/trade-finder-cross-league.ts, components/trade-finder.tsx | A finished dynasty league was sent as "contender", so its card talked about projections. | FIXED: ranked on value |
| R4-2 | not a blocker | lib/league-blueprint/cache.ts | A Blueprint built on in-season projections could match the finished season for good. | FIXED: the fingerprint includes season over; model version 8 |
| R4-3 | not a blocker | components/trade-ideas/season-text.ts | The pitch lost its opening sentence when a pick label had a handle. | FIXED |
| R4-4 | not a blocker | app/api/leagues/[league_id]/warm | The warm route had no caller left. | FIXED: deleted |
| R4-5 | not a blocker | lib/trade-impact/load.ts | A finished season could still count weeks as remaining. | FIXED |
| R4-6 | not a blocker | components/league-schedule/team-season.tsx | The chopped row flag was no longer read. | FIXED: removed |

### Opus check of pick pricing (R5)

No blocker.

| Id | Severity | Where | Finding | Status |
| --- | --- | --- | --- | --- |
| R5-1 | not a blocker | lib/trade-analyzer.ts | Traded picks were never placed: all were priced mid. | FIXED |
| R5-2 | not a blocker | app/api/og/trade/[transaction_id]/route.tsx | The trade share image contradicted the page. | FIXED |
| R5-3 | not a blocker | public copy (guides and calculator text) | It still promised a KTC fallback. | FIXED |
| R5-4 | not a blocker | components/trade-finder-card.tsx | The preview differed from the copied text. | FIXED |
| R5-5 | not a blocker | components/transaction-row.tsx | An unpriced asset showed "-". | FIXED |
| R5-6 | not a blocker | trade history | Used 2026 picks were still priced as live picks, and FF Beacon's 2026 pick prices are frozen at 2026-09-07. | Went to the owner: decision 11 |
| R5-7 | not a blocker | lib/trade-analyzer.ts and source reads | A failed source read was read as empty. | FIXED |

### Opus check of the notice, share image and used pick work (R6)

No blocker.

| Id | Severity | Where | Finding | Status |
| --- | --- | --- | --- | --- |
| R6-1 | not a blocker | lib/pick-outcomes.ts | A startup draft and a rookie draft could be confused. | FIXED |
| R6-2 | not a blocker | ungraded trades | A two-team trade Signal Check did not grade still named a winner on the reader's source, and a one-sided trade said "Even trade". | FIXED: no winner is named, and the card says why |
| R6-3 | not a blocker | Who Should I Start | The values notice was not true there. | FIXED |
| R6-4 | not a blocker | graded path | Failed reads were swallowed. | FIXED |
| R6-5 | not a blocker | player page Trades tab | The used pick block linked to the league. | FIXED |
| R6-6 | not a blocker | trade share image | The three-team image was wrong. | FIXED |
| R6-7 | not a blocker | leagues table | The next season lookup had no index. | FIXED: migration 0394 |
| R6-8 | not a blocker | review checkout | A values notice sat under the checkout. | FIXED |

Recorded, not fixed: a few Signal Check settings, ruleset and format reads
swallow errors; redraft graded cards list no picks; the player tab's ungraded
mini cards were not changed; the graded card has no direct test.

### Production changes

- Migration 0394 (0394_leagues_previous_league_id_index.sql), applied: an index
  on the previous league id in the leagues table. No table, column or policy
  changed.
- BLUEPRINT_MODEL_VERSION 7 to 8, so stored Blueprints rebuild on next view
  once this is live.
- The warm route (/api/leagues/[league_id]/warm) is deleted in the tree.

### Live data facts

- FF Beacon prices picks in all 5 dynasty formats, 2026 to 2029, rounds 1 to 4.
  KTC prices them in 3 formats, 2027 to 2029, with no 2026. FantasyCalc and
  DynastyProcess price none.
- The scales differ for picks: a mid first is 3959 on FF Beacon and 5497 on
  KTC, while top players are about 10000 to 11000 on every source.
- Used picks: for 2026 picks the drafted player was matched 86% of the time and
  the block shows something about 85% of the time. For trades from 2023 to
  2025, the next season's league is stored 64% of the time.

### Browser pass A (round 2 build)

Passed: the rank mode radios, the picks switch, the WAR axis, the Matchups and
Lineups pickers (every point, including both choices at once and a reload),
Blueprint "Show team", Leaderboards, the Trade Ideas tabs, no league sync from
the league lists (member home and My Beacon Sleeper leagues), the Waivers
retry and the suspended tab titles.

| Id | Finding | Status |
| --- | --- | --- |
| F1 | Who Should I Start week select stayed disabled, lost focus and reverted the value. | FIXED (G15) |
| F2 | The header source and format menus did nothing on a league page, and the trigger stayed aria-disabled. | FIXED (G15) |
| F3 | A source change on /rankings moved focus to the h2, not the menu button. | FIXED (G15) |
| F4 | Transaction filters stuck on a second change. | FIXED (G15) |
| F5 | The Overview Teams tab left #league-section-nav in the address, with focus on the nav and not the link. | FIXED (G15) |
| F6 | Activity filters left #league-activity-title in the address with focus on the h2, and the team link dropped the Moves filter. | FIXED (G15) |
| F7 | Focus is on the body after following the league menu Waivers link or the waiver wire week link. | Not a fault: ordinary page navigation |

### Fix group G15

The Who Should I Start week select has a Show week button. The header menus
save and then load the page. Transaction filters have a "Show transactions"
button. A new components/fragment-focus.tsx, mounted in app/layout.tsx, moves
focus to the named control after a full load. The Activity chips were fixed,
and the same pattern was applied to the Trade Ideas evaluation retry, the trade
builder evaluate link, the board rail, the lens switch, the calculator league
picker and the section subnav.

### Opus check of G15 (R7)

One blocker and eight others. The check found the focus allow list leaves auth
tokens and #main alone, and the saves are awaited.

| Id | Severity | Finding | Status |
| --- | --- | --- | --- |
| R7-1 | blocker | The Trade Ideas evaluation "Try again" did nothing (#trade-evaluation was not on the allow list). | FIXED (G16) |
| R7-2 | not a blocker | The new focus piece lost focus on streamed content. | FIXED (G16) |
| R7-3 | not a blocker | The Who Should I Start league panel id. | FIXED (G16) |
| R7-4 | not a blocker | The Who Should I Start league panel loading announcement. | FIXED (G16) |
| R7-5 | not a blocker | The lens "All" could not be chosen. | FIXED (G16) |
| R7-6 | not a blocker | Choosing the source already shown no longer saved it. | FIXED (G16) |
| R7-7 | not a blocker | Source menu wording inside a league. | FIXED (G16) |
| R7-8 | not a blocker | The format menu reloaded a league page for nothing, and its note was not tied to it. | FIXED (G16) |
| R7-9 | not a blocker | The custom rankings ranker used a same-path replace. | FIXED (G16) |

G16 added components/trade-ideas/retry-evaluation.tsx and a message the custom
rankings ranker keeps in session storage across its load.

### Browser pass B

Passed: the used pick line, "Drafted with this pick" and the "Traded again"
link; the no verdict wording on a three-team and a one-sided trade; the grading
notice once with ?source=ktc and not without it; the season-over sentence and 12
suggestions for a dynasty league; the finished redraft notice; the chopped table
and team page; the signed-out checks (cookies restored and signed in again). The
league overview is visible signed out on purpose (lib/league-locked-pages.ts).

| Id | Finding | Status |
| --- | --- | --- |
| PB1 | A dynasty league with its season over still mentioned Rebuild mode, with no Rebuild control. | FIXED (G17) |
| PB2 | "Recent trades" on the public player page showed a used pick with no pick block and no words. | FIXED (G17) |
| PB3 | The trade share image headline had a stray ".:", the image had no side totals, and the page og:image stays the league image with ?tx=. | FIXED (G17): the headline; totals draw only when signal_check_show_raw_values is on (not read live). NOT CHANGED: the transactions page og:image |
| PB4 | With ?source=ktc the header button said "Values: FF Beacon" while the cards said "Values via KTC". | FIXED (G17) |

### Fix group G17

PB1 to PB4 and the mode tab and team links. New files:
lib/player-trade-pick-outcomes.ts and components/announced-load-link.tsx;
components/preferences-menu.tsx changed.

### Opus check of G16 and G17 (R8)

One blocker and three others. The check confirmed the used pick block on the
player page keeps the league private.

| Id | Severity | Finding | Status |
| --- | --- | --- | --- |
| R8-1 | blocker | components/fragment-focus.tsx could freeze the browser tab: its observer fed itself by setting the open attribute. | FIXED (G18): open is not observed, the observer disconnects around the write, attempts are capped at 200, and it stops on pagehide |
| R8-2 | not a blocker | The saved source and format were not shared between the header menu and the phone drawer. | FIXED (G18) |
| R8-3 | not a blocker | The trade builder run link, pointing at the address already open, only moved to the fragment. | FIXED (G18) |
| R8-4 | not a blocker | The custom rankings ranker message was not tied to its board and did not expire. | FIXED (G18) |

### Fix group G18

The four R8 fixes. New files: components/use-value-choices.ts and
components/trade-builder/run-bar-link.tsx; components/preferences-menu.tsx and
components/app-shell/app-mobile-nav.tsx use the shared choices.

### Browser recheck C

Passed: no freeze (4 team chips), the Matchups source and format menus, the Who
Should I Start week, the transaction filters, the Teams link, the Trade Ideas
tabs, no mode wording once the season is over, the used pick blocks on the
player page, the header under ?source and the share image headline. The owner's
saved source and format were put back and confirmed.

| Id | Finding | Status |
| --- | --- | --- |
| C1 | A source change on /rankings put focus on the board heading, not the menu button. | FIXED (G19) |
| C2 | After a Manager Pulse lens switch focus was on the body. | FIXED (G19) |
| C3 | The Manager Pulse report for an account in 119 leagues failed twice with "The report could not be built". The console also showed React error #418 and a "parentNode" error. | Fixed in G19 to G21, not verified until deploy (see below) |
| C4 | Inside a league the header named the newly saved format while the page used the league's own. | FIXED (G19) |
| C5 | A transactions week with no trades said "No trades in this league yet" for a league with 36. | FIXED (G19) |
| C6 | "Rebuild mode" wording is still in hidden page data. | NOT FIXED: a nit |

### Fix group G19

The Manager Pulse failure was traced to database statement timeouts on reads of
league_transactions and league_matchups, paged by id over 200 leagues at a
time. That was older than this review's changes. The reads now take 10 leagues
at a time, and a league whose grading fails is counted, said in words and not
cached as fresh (lib/manager-pulse). Also fixed: C1
(app/rankings/scroll-to-rankings.tsx), C2, C4 (components/preferences-menu.tsx)
and C5 (empty-feed-sentence.ts, with "Show all weeks"). The hydration warning
on the elapsed clock, which predates this work, is suppressed. The
"parentNode" errors are unexplained.

### Opus check of G19 (R9)

One blocker and two others.

| Id | Severity | Finding | Status |
| --- | --- | --- | --- |
| R9-1 | blocker | The draft_selections read was still paged by id over 200 drafts (10.6 s a page). | FIXED (G20) |
| R9-2 | not a blocker | A partial run overwrote a complete stored report. | FIXED (G20) |
| R9-3 | not a blocker | The report said "No trades in this window" when the trades had failed to load. | FIXED (G20) |

### Fix group G20

The draft selections, rosters and league users reads take 10 at a time on
unique indexes. A complete report is kept when a refresh does not finish, with a
note saying so, and the next try waits 10 minutes. The report says "Trades could
not load this time." and how many league-seasons it covers. Small reads by id
(leagues, drafts, observations, ledger, value trends, players) were left as they
were.

### Browser check D

Passed: the lens switch focus, focus on the value settings button on /rankings,
the league format menu (the header keeps the league's format and the note is
tied to the menu) and the empty week sentence. The saved source and format were
put back.

| Id | Finding | Status |
| --- | --- | --- |
| D1 | The Manager Pulse report for the 119 league account still failed. | Cause found (G21), not verified until deploy |
| D2 | A failed build restarted on reload within 10 minutes, the sections said "Still reading leagues" and nothing said when to try again. | FIXED (G21), not rechecked in a browser |
| D3 | The "Show all weeks" link on Transactions was missing a slash and led to "League not found". | FIXED (G21), with a test; not rechecked in a browser |
| D4 | React error #418 and "parentNode" console errors on Transactions after the filter form loaded the page, seen once. | NOT FIXED: investigated and not explained |

### Fix group G21

Manager Pulse runs are finalized by the deployed production worker, not by the
local server, so every test run on 2026-12-22 was finalized by the old code. The
stored errors are statement timeouts on the league_matchups and
league_transactions reads in the deployed loader. That account's report last
succeeded on 2026-10-02, and every run since 2026-12-13 failed, which began
before this review. The chunked reads from G19 and G20 are the fix for those
timeouts, but they have not run yet and cannot be verified until this work is
deployed.

A page view no longer restarts a failed build for 10 minutes, the failure state
shows when it will try again, and the sections no longer say "Still reading
leagues". The "Show all weeks" link is fixed
(app/leagues/[league_id]/transactions/page.tsx).

## For the owner

1. On a player's public page, each graded trade has a "Copy link to this trade"
   button. That link shows which league the trade came from, which the page
   otherwise hides. I recommend removing the button there.
2. If the site fails to read a few of the trade grading settings, it carries on
   as if nothing was set. You can leave it or have it fixed later. I recommend
   fixing it in a follow-up.
3. After the season, Trade Ideas also hides Positional WAR. That was the
   builder's own call, not yours. I recommend keeping it hidden.
4. If you turn off a league format in admin, trades in a dynasty league could be
   graded in a different format from the one its league page shows. None of this
   happens today. There is nothing to do unless you turn a format off.
5. On trade history, about a third of used picks in 2023 to 2025 trades say "We
   do not have this draft's result". The site has not stored that league's next
   season. There is nothing to decide unless you want those seasons filled in.
6. The Manager Pulse report for very large accounts has been failing on the live
   site since December 13 and will keep failing until this work is deployed.
   After deploying, open your own report once to confirm it builds. I recommend
   doing that right after the deploy.

## Not verified

- The Manager Pulse fix for large accounts cannot be verified until this work is
  deployed. Then open the owner's report and check that the newest row in
  manager_pulse_run_errors does not show a statement timeout.
- Not rechecked in a browser after G21: the "Show all weeks" link and the Manager
  Pulse failure state.
- The React #418 and "parentNode" console errors on Transactions are
  unexplained.
- No pass with a real screen reader. The browser passes read the accessibility
  tree and used real key presses.
- No 360 px pass beyond the week picker check at 500 px for the changed
  controls.
- Sleeper call counts (Part 4.7) were not measured.
- Never seen live: "No market value", "We do not have this draft's result" and
  the attention list.
- A chopped league where the owner's team is still alive, and "Final pending"
  in one of the owner's leagues (viewing finalized the weeks).
- A live draft and a pick arriving over Realtime (no live draft exists).
- Test lookups (about 7 FAAB bids, 2 Who Should I Start loads, 21 warm requests,
  the free agent loads in pass A and league page views) may have left rate limit
  and sync rows in production.

## Gate

Run in order on the finished tree, 2026-12-22:

- typecheck: clean.
- lint: zero errors, zero warnings.
- test: 846 files, 10899 tests, all passed (the FIX-R2 gate had 10776).
- build: passed.
- verify:idp-invariant: every sampled ordinary league is identical.

Run again in order after round 2, on the finished tree:

- typecheck: clean.
- lint: zero errors, zero warnings.
- test: 871 files, 11075 tests, all passed.
- build: passed.
- verify:idp-invariant: every sampled ordinary league is identical.
