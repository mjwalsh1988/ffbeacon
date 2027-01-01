MD-T059 and MD-T062 build report

Created
- components/mock-draft/results/results-view.tsx (also exports resultsText)
- components/mock-draft/results/grade-list.tsx
- components/mock-draft/results/lineup-chart.tsx
- components/mock-draft/results/results-view.test.tsx, grade-list.test.tsx, lineup-chart.test.tsx, results-fixtures.ts
- components/mock-draft/computer-explainer.tsx and computer-explainer.test.tsx
- lib/nav-tree-mock-draft.test.ts

Changed
- lib/nav-tree.ts: a Mock Draft entry after On The Clock, listed only when buildNavTree gets a third argument of true. It defaults to false and no caller passes it yet, so nothing shows on the site.

Decisions where the spec was silent
- ResultsView takes plain data only (playerSlugs record, not a function), so a server page can render it. finished: false draws the "still going" notice.
- Each grade's disclosure also holds a table of that team's saved picks: pick, player with position and team, rank and value at pick time, and Changed. This is where the value source name and saved rank and value show. It is an addition to spec 14.
- Copied text marks a replaced pick "(changed)" and an ungraded team "not graded".
- Teams with no projection are left out of the chart and read "No projection" and "Not ranked" in its table.
- The explainer leaves out admin-tunable numbers. Its example uses made-up players (Receiver A and so on).

Checks
- npx vitest run components/mock-draft/results, computer-explainer.test.tsx, lib/nav-tree, lib/site-layout: 8 files, 70 tests passed.
- npx eslint on the new and changed files: clean.
- npx tsc --noEmit -p .: one error, in lib/mock-draft/server/board-choices.ts line 90, which is not mine (another builder's file).
- No guard or naming test names lib/nav-tree or components/mock-draft.
- The tests render to static markup. No browser or screen reader pass, so keyboard use rests on native links, buttons, details and tables.

Left for the page task
- app/mock-draft/[code]/results/page.tsx: wrap ResultsView in PageBody. Build grades (computeDraftGrades, rosterId = seat number), lineups (computeDraftPulse, null with no projections), playerSlugs, entries (with sleeperId, for photos), sourceName, formatName, pageUrl and runAgainHref. Use the closed room notice for a code that is not found.
- app/mock-draft/[code]/results/image/route.tsx: the share image. ShareStrip already points at /mock-draft/{code}/results/image?seat={n}.
- Setup must read whatever query runAgainHref uses.
- app/tools/mock-draft/page.tsx: landing page, using ComputerExplainer.
- Nav switch: in components/site-header-controls.tsx and components/app-shell/section-subnav-slot.tsx, pass await isMockDraftEnabled() as the third argument of buildNavTree, only once the landing page exists.
- The other spec 16 entries (lib/site.ts, tools-catalog, site layout defaults, tools page, home card, breadcrumbs, bookmarks icon, sitemap, Draft Room tab button, On The Clock button) were not built. They all link to the missing page and none has a switch. If TOOLS_NAV gets the tool, remove MOCK_DRAFT from nav-tree and filter TOOLS_NAV there by the flag, or it is listed twice.

Waiting for the morning
- Nothing. No database access, no migrations.
