# Build report: live trade builder fixes, hidden builder and switch removed

Owner's decision 2026-12-26: keep the live builder, remove the hidden one and its switch, drop fixes for the hidden one. Nothing is committed.

## Per issue

- 119, done. In the plain calculator every change to the trade and every new request bumps a run number, and an answer for an older run is dropped: verdict, error, share link and order. The run button is usable again at once and the page says the check was stopped. The server already re-derives the trade, prices and verdict on every request, and a save writes only what that request analyzed; that is unchanged. League mode of the calculator already dropped old answers.
- 281, done. A lost connection in the calculator keeps the trade (and, for a share link or an order, the verdict) and shows an alert. Also in the two Signal Check admin screens. The admin rule form used to close before its save finished, which would have lost the text; it now closes only after a good save.
- 325, done. Create share link says why when no link came back, in the calculator and the Sleeper import. With share links switched off in admin the button is not shown.
- 282, done. A failed player search says so, in the status line and in the visible panel. "No matches" is only for a search that answered.
- 59, done. A failed database read in the Sleeper import is no longer "no trades" or "that trade could not be found". If only the team names fail, a plain check still runs and says so; a save is refused.
- 241, done. Saving from the import claims the same hourly slot as the calculator's own saves, right before the write and only when saving. Over the limit the grade is still shown and the reason is given.
- 283, done. Trade Ideas and its build mode show the retry page (`LeagueLoadError`) when Sleeper or the database does not answer. Only Sleeper saying there is no such league is a not-found.
- 209, done. The portfolio search grades from the leagues it already loaded, all at the same time. The leagues map stays on the server, and a test checks it is not in the reply.
- 240, done. The trade picture takes a digits-only id, then claims a slot in its own bucket (`og_trade`, 60 per 60 seconds per caller), then reads. Over the limit it answers 429, not cached. The limiter fails closed, so if it cannot be checked no picture is drawn.
- 427, dropped as decided. Existing test "says No market value on an unpriced row after a check, never 0" covers the live calculator, and the league suite now checks "Total value: No market value" and no "Total value 0".

## Removed

Deleted files (10):

- app/tools/trade-calculator/signal-check-builder.tsx
- app/tools/trade-calculator/signal-check-workspace.tsx
- app/tools/trade-calculator/signal-check-workspace.test.tsx
- app/tools/trade-calculator/open-builder-characterization.test.tsx
- components/trade-ideas/trade-builder.tsx
- components/trade-ideas/league-builder-characterization.test.tsx
- components/trade-builder/choose-league-builder.ts
- components/trade-builder/choose-league-builder.test.ts
- components/trade-builder/choose-open-workspace.ts
- components/trade-builder/choose-open-workspace.test.ts

The two shared behavior suites (`open-builder-characterization.tsx`, `league-builder-characterization.tsx`) stay and now describe the live builder only.

The switch: the "One trade builder" setting is gone from the admin screen, its label, type, default, reading and save check. Pages always render the live builder, also when the layout settings cannot be read. The layout cache key went from shape-4 to shape-5.

Also removed because only the switch could show it: the league bar's line on the calculator ("In [league]? Build this trade with both rosters loaded."). It appeared only while the switch was off.

Search of app, lib, components and the rest of the code, untracked files included: no import or mention of a removed file. The only remaining `oneBuilder` is the test that a stored key is ignored. The page anchor `signal-check-builder-section` belongs to the live page and stays. No guard or naming test names a removed file. No route, sitemap entry or llms text referred to the old builder.

## Carried over

The league builder's two sides now sit side by side from 768 px, as the hidden one did, in place of 1024 px. This covers Trade Ideas build mode and league mode of the calculator. The plain calculator still waits for 1024 px, because each side there holds a search box.

## New or changed sentences

Visitors:

- "We could not reach the server. Check your connection and try again."
- "We could not create a share link right now. Try again."
- "The trade changed, so that check was stopped. Run it again when you are ready." (screen reader announcement)
- "Player search is not answering right now. Try again."
- "Your trades could not be read just now. Please try again."
- "The team names could not be read just now, so the two sides are shown as Side A and Side B."
- "You have saved a lot of trades recently, so this one was not saved. Try again later."
- "Too many requests" (the picture address only)

Admin:

- "The answer did not arrive. Check your connection and run it again."
- The existing lost connection sentences from lib/lost-connection.ts.

## Tests and checks

- New files: app/leagues/[league_id]/trade-ideas/sync-failure.test.tsx, app/admin/signal-check/lost-connection.test.tsx. New cases in the open builder suite, workspace, page, import panel, both import action suites, site layout, trade finder, cross league and trade picture tests.
- Touched areas: 78 test files, 936 tests, all pass. `npx tsc --noEmit` clean. eslint clean on the touched folders.
- The whole suite was run once by mistake: a filter word matched every file. The brief said not to. Result: 15,500 passed and 1 failed. The failure was components/decision-values-notice.test.tsx looking for the old `<Workspace` name on the calculator page. It is a stale name, not a guard test, so it now looks for `<CalculatorSlot`, and it was rerun alone. The whole suite was not run again.
- The build was not run.

## DATABASE STEP

None needed. The stored `cockpit.oneBuilder` key in the site layout settings row is ignored, and the next save of the Site layout screen drops it. Deleting it by hand is optional cleanup.

A Site layout screen left open across the deploy will be refused on save until it is reloaded.

## Owner questions

1. When Sleeper is down, Trade Ideas shows a "try again" page even if we hold a stored copy of the league. The other choice is to show the stored rosters with a notice that they may be old. Built: the "try again" page, because trades built on old rosters can be wrong.
2. One caller can ask for 60 new trade pictures a minute, the same as the league pictures. Social networks share a few addresses, so a lower number could leave some shared links without a picture. Built: 60.

## Not checked

Nothing was checked in a browser or with a screen reader, including the tablet layout. The time saved by 209 was not measured.

## Noticed, not fixed

- docs/cockpit/cockpit-build-spec.md, docs/completed/signal-check/signal-check.md and docs/completed/seo/who-should-i-start-and-site-seo-plan.md still name the old builder as history.
- app/api/og/breakdown has a comment saying it is the only limited picture route. That is no longer true.
- In the plain calculator the run button is disabled while a check runs, so focus can drop for a moment. League mode does not do this.
- In the league asset list, adding something the builder refuses is still announced as added. The code comment already says so.
- After an admin rule or case is saved the form closes and focus is not placed anywhere.

# Review fixes

All seven findings from review-trade-builder.md applied. Nothing committed.

1. Format reads in the Sleeper import. lib/signal-check/format.ts: resolveFormat and supportedFormatCandidates take an opt-in throwOnReadError, which also covers the source_registry read. app/tools/trade-calculator/import-actions.ts asks for it, catches, logs and answers with a new "try again" sentence. Nothing is cached on this path: no memo holds these reads and the action returns before any grading or save. "Does not publish values" and the closest-match notice now come only from reads that answered.
   Part of #285 covered: the format reads, for the Sleeper import only.
   Left for #285: the same format reads in run-manual.ts, league-signal-check.ts, grading-format.ts, trade-builder/analyze-league-trade.ts, regression-actions.ts and supportedFormats (they behave as before); the settings loader's cached fallback, including in this import, where a failed settings read can still give the default disabled-format list; the ruleset reads (loadActiveRuleset).
2. rules-manager.tsx and regression-manager.tsx: a good save closes only the form that was sent.
3. open-trade-builder.tsx has a new away prop (set by open-trade-workspace.tsx while the import shows) and an unmount cleanup. An order answered after either keeps its saved row and opens no checkout, and the next press goes straight there. sleeper-import-panel.tsx does the same for Back and for leaving the page.
4. open-trade-builder.tsx: the run button is busy, not disabled, while checking. The old effect that moved focus back after a failed check is removed.
5. Dated update notes in the four documents. signal-check.md file list and Sleeper import paragraph now name the live files; cockpit-build-spec.md D10 and Part 8B say the switch is gone.
6. app/api/og/breakdown route comment no longer says it is the only limited picture route.
7. New components/trade-builder/league-trade-sides.test.tsx checks the row and both sides split at md.

league-trade-assets.ts was not touched.

## New or changed visitor-facing sentence

- "We could not read the league format details just now. Please try again."

## Tests and checks

- New: lib/signal-check/format.test.ts, league-trade-sides.test.tsx. New cases in import-actions.test.ts, lost-connection.test.tsx, open-trade-builder.test.tsx, the open builder suite and sleeper-import-panel.test.tsx. Changed expectations: the run button is aria-disabled, not disabled, while checking, and the workspace passes away.
- npx vitest run: 20 files, 297 tests passed; then lib/signal-check, lib/league-signal-check, app/tools/trade-calculator, components/trade-ideas: 30 files, 289 tests passed (the two runs overlap).
- npx tsc --noEmit -p . clean. npx eslint on changed files clean.
- Not checked in a browser or with a screen reader.

## Noticed, not fixed

- Signal Check admin: if the admin keeps typing in a new rule or case while its save runs, the form now stays open with the text and no id, so pressing Add again makes a second copy.

# Second review fixes

Findings 1 and 2 from review-trade-builder-second.md applied. Nothing committed. The duplicate listed above under "Noticed, not fixed" is now fixed.

1. Admin duplicate. saveRule (actions.ts) and upsertRegressionCase (regression-actions.ts) return the id from their own insert (.select("id").single()). Each opened form carries a token that survives typing. If the admin typed during the save, the form stays, takes the new id, and the next press updates that row. No field is disabled. New test app/admin/signal-check/save-twice.test.tsx runs both screens over the real actions and an in-memory table: one rule, one case.
2. Link click during a pending order. New components/trade-builder/use-link-leave.ts, used by open-trade-builder.tsx and sleeper-import-panel.tsx: while an order is pending, a plain click on a same-tab link counts as leaving. Modified clicks, new-tab, download and # links do not. What is ordered or charged is unchanged. Tests added in the open builder suite and sleeper-import-panel.test.tsx.

## New admin sentences

- "Rule added. Your later changes are not saved yet."
- "Rule updated. Your later changes are not saved yet."
- "Saved. Your later changes are not saved yet."
- "Could not add the rule." and "Could not add the case." (only if the database returns no row and no error)

## Checks

- npx vitest run app/admin/signal-check components/trade-builder app/tools/trade-calculator: 21 files, 280 tests passed. Then, after a one line type fix in rules-manager.tsx, app/admin/signal-check again: 8 passed.
- npx eslint on those three folders: clean.
- npx tsc --noEmit -p .: no errors in this piece's files. Errors in app/tools/faab/manual-result.tsx, which this piece does not touch.
- Not checked in a browser or with a screen reader.

## Noticed, not fixed

From the second review, older code, left as is:

- The open-order guard (app/actions/commerce.ts step 9, findOpenDuplicate in lib/commerce/orders.ts) matches on the share id. Running the same trade again, or making a share link after a private order save, gives a new share id, so a reader who goes back can place a second unpaid order for the same trade.
- An order that answers while the reader is away is saved silently. On return the button is ready again and the next press goes straight to the checkout.
