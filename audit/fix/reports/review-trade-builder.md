# Review: trade builder piece (old builder and switch removed, 9 issues)

VERDICT: safe to commit. Deletions are clean and all nine issues do what their briefs ask, except one leftover read in 59 (finding 1). 0 high, 1 medium, 6 low.

## Findings

1. MEDIUM. app/tools/trade-calculator/import-actions.ts, the format block of importAndAnalyze (resolveFormat and supportedFormatCandidates), with lib/signal-check/format.ts:36-41, 66 and 89-94.
   Wrong: issue 59 is about failed reads told to the member as a fact about their league. The league, trade and name reads are fixed. The format reads in the same function still drop their errors.
   Failure cases: (a) both format reads fail, and the member is told "FF Beacon does not publish values for this league's format yet." (b) only the first read fails, the fallback then succeeds, and the member is told their format has no values of its own when it does. That notice also shows on the result they save or share from. (c) a failed source_registry read counts as "all formats supported".
   Fix: the loader itself belongs to 285 (HANDOFF says "trade grading format reads are #285"), so either fix it here with an error-reporting read, or write it on 285. Note for 285: these calls sit OUTSIDE the try in importAndAnalyze. If the loader starts throwing, the action rejects and the panel says "We could not reach the server", so the block must be caught and answered with TRADES_UNREAD.

2. LOW. app/admin/signal-check/rules/rules-manager.tsx:182-209 and app/admin/signal-check/regression/regression-manager.tsx:77-99.
   Wrong: the form now stays open while a save runs, but its fields, the Edit buttons and Cancel stay live, and a good answer calls setForm(null) whatever form is open by then.
   Failure case: press Save on rule A, press Edit on rule B and start typing. A's answer arrives, B's form closes and the text is lost. Text typed into A during the save is lost too. For rules this is new (the form used to close at once). For cases it is older.
   Fix: close only the form that was sent: setForm((now) => (now === sent ? null : now)). Editing makes a new object, so this covers both cases.

3. LOW. components/trade-builder/open-trade-builder.tsx:286-310 (orderReview).
   Wrong: the run number is bumped by edits and requests, but not when the builder is hidden or leaves the page.
   Failure case: press the Trade Review button, then "Import a trade from Sleeper" or a site link before the save answers. router.push then pulls the reader to the checkout. Older behavior, but it is the same late-answer problem as 119.
   Fix: bump latestRun in an unmount cleanup, and have the workspace drop a pending order when the import opens. The import panel's order has the same gap on Back.

4. LOW. components/trade-builder/open-trade-builder.tsx:450-457 with components/trade-builder/run-bar.tsx.
   Wrong: the run button gets disabled while checking, so keyboard and screen reader focus drops to the page body during every check. RunBar's own comment says busy keeps focus on the button. The builder listed this as noticed, not fixed; it is older than this piece.
   Failure case: a screen reader user presses Run and loses their place until the answer moves focus to the result.
   Fix: pass disabled: !canRun and let busy do the rest. RunBar already ignores presses while busy.

5. LOW. Docs. The report names three documents. There is a fourth: docs/completed/league-pulse/league-pulse-schedule-and-trade-ideas-plan.md. Exact lines are below.
   Fix: these are records, so a one-line note at the top of the cockpit spec and signal-check.md is enough. cockpit-build-spec.md:299 and 882 and signal-check.md:77-78 and 478 are the ones that read as current.

6. LOW. app/api/og/breakdown/[a]/[b]/route.tsx, comment above RATE_BUCKET. It says this is the only limited picture route. That was already untrue (faab and start-sit are limited) and is now also untrue of the trade picture.
   Fix: correct the comment.

7. LOW. Test gap. No test covers the side-by-side change from 1024 to 768 px. The container class (league-trade-sides.tsx) and splitAt="md" (league-side.tsx) must match, and nothing fails if one is changed alone.
   Failure case: the container goes back to lg while the sides stay md, and a tablet shows stacked sides with a left border and padding.
   Fix: one markup assertion on both.

## The checks asked for

1. Deletion safety: clean.
   - Grep of the whole repo, untracked files included, for every deleted file name, component, chooser function, oneBuilder, tradeLine and TRADE_LINE. No import, dynamic import, string path, script or test points at a deleted file. The only oneBuilder in code is parse.test.ts:415, which checks that a stored key is ignored.
   - "tradeLine" in lib/commerce and the checkout form is an unrelated function. "signal-check-builder-section" is a live page anchor.
   - Database, read only: site_layout_settings row "global" has cockpit.oneBuilder = true, so the builder being kept is the one members use today. The merge ignores the key, and the next admin save drops it. After such a save, rolling back to the old code would show the old builder, because the old code defaults the missing key to off.
   - The cache key moved from shape-4 to shape-5, as the rules require.
   - Document lines that name removed files:
     - docs/cockpit/cockpit-build-spec.md: 774, 775, 896, 897, 899, 1582, 1876, 1877, 1957
     - docs/completed/signal-check/signal-check.md: 77, 78, 478
     - docs/completed/seo/who-should-i-start-and-site-seo-plan.md: 1148
     - docs/completed/league-pulse/league-pulse-schedule-and-trade-ideas-plan.md: 742, 1194, 1213, 1217
   - cockpit-build-spec.md lines that name the removed switch: 299, 341, 420, 421, 441, 882, 906, 969, 1115, 1591, 2071, 2077, 2082, 2153, 2401, 2557. Line 794 describes the removed calculator line (CK-T224).

2. Behavior parity: nothing lost. I read both old builders and the old workspace against the live ones. Only the tablet layout differed and it was carried over. The "Build this trade with both rosters loaded" line was already off, because the switch is on in the database.

3. Issues.
   - 119: done. Late verdicts, errors, share links and orders are dropped, as the verifiers asked.
   - 281: done in the builder and both admin screens.
   - 325: done in both places. The prop defaults to true, as the verifier asked.
   - 282: done. Status line and visible panel use the same words.
   - 59: done except finding 1. A failed name read refuses a save and is stated on a plain check. The trade list refuses on any failed read, which is stricter than the verifier's minimum and acceptable.
   - 241: done. Claimed only when a row is about to be written, and the reason is shown.
   - 283: done, including not_found_unconfirmed. The stored copy is not used, as the owner decided.
   - 209: done. Graded in parallel from the loaded leagues, and the map stays on the server.
   - 240: done.
   - 1210 (a Low item) is also fixed by this piece: a refused share link keeps the verdict. Mark it when the Low groups start.

4. Share links and pictures: prices, ownership and identity come from the server in runSignalCheck and importAndAnalyze. The picture route checks the id, claims the slot, then reads. A 429 is no-store. The query string source is only resolved after the claim, which is fine.

5. Paid review: the order still goes through a saved row. lib/commerce/context.ts:53 refuses a private row whose user_id is not the reader. The offer is withheld when share links are off. This piece changes no Game Plan file.

6. Source and format: no new hardcoding. The picture keeps resolveLeagueContext and the reader's source. FF Beacon values for verdicts is the existing owner rule. Missing values are in words. Trade Ideas keeps a failed sync apart from a missing league.

7. Accessibility, by reading the code: names, live regions, alerts and focus after removal are in place. Findings 2 and 4 are the exceptions. The dropped-check sentence is spoken only; a sighted reader sees the result area go back to its empty state.

8. Tests: none weakened. The removed branches described only the old builder, and the strict branch was kept each time. All four old workspace tests have a twin in open-trade-workspace.test.tsx. No guard, naming or allow-list file was touched. decision-values-notice.test.tsx changed one stale component name.

9. Text: no non-ASCII character in added lines of the changed files I scanned. No hardcoded color.

## Commands run

- npx tsc --noEmit -p . : clean.
- npx vitest run on the piece's areas: 52 files, 666 tests, all passed.
- npx eslint on the piece's folders: clean.

## Could not complete

- Nothing was checked in a browser or with a screen reader, including the 768 px layout.
- The live value of the share links setting was not read. My one query used a wrong table name and I did not look further. The code handles both positions.
- The rate limit was checked in code and tests, not against the live database.
- The whole suite and the build were not run, as instructed.
