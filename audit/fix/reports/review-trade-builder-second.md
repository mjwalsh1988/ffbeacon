# Second review: trade builder piece

VERDICT: safe to commit once finding 1 is fixed. 0 high, 0 medium, 2 low, 2 notes on older code. The seven first-review fixes are in place; the fix for its finding 3 has one gap (finding 2).

## Findings

1. LOW, fix before the commit. app/admin/signal-check/rules/rules-manager.tsx, submitForm (the onOk closer), and app/admin/signal-check/regression/regression-manager.tsx, save.
   Confirmed: the edge the builder reported is real. It affects new rules and cases only; an edit carries its id, so a second save updates the same row.
   Failure case: press Add rule, change a character in the form while the save runs. The rule is stored, the status says "Rule added.", and the form stays open with no id. Pressing Add rule again inserts a second row. A new rule has no stack group by default, and rules/interpreter.ts always applies rules with no stack group, so if both rows are published the adjustment counts twice in every verdict.
   Why only low: admin only, needs typing during a short save, the copy lands in a draft and is listed on the page.
   Fix: have saveRule (actions.ts, insert at line 150) and upsertRegressionCase (regression-actions.ts, insert at line 65) return the new id with .select("id").single(). Give each opened form a key that survives typing. On success: the sent object closes; the same key with newer text stays and takes the returned id; any other form is left alone. The button then reads Save and updates the row. Suggested status in the second case: "Rule added. Your later changes are not saved yet." Add one test per screen: type during a pending create, finish it, submit again, expect the second call to carry the id.
   Not recommended: disabling the fields while saving. It drops keyboard focus when Enter was pressed in a field, and the pending flag is shared with deletes and regression runs.

2. LOW. components/trade-builder/open-trade-builder.tsx:114-120 and 309, and app/tools/trade-calculator/sleeper-import-panel.tsx:184-189 and 447.
   The "left the page" guard counts an unmount. Next keeps the old page mounted until the next page has something to show, and installed Next still delivers a server action's answer after a navigation starts (server-action-reducer.js calls resolve inside the reducer; "discarded" in app-router-instance.js only drops the router state).
   Failure case: press "Have us review this trade", then a site link to a page with no loading screen. The order's save answers before that page arrives. Nothing has unmounted, so router.push opens the checkout in place of the page the reader chose. No order is made and nothing is charged.
   Fix: while an order is pending, also bump departures on a document click (capture) whose target is inside an a[href] that opens in the same tab, and remove the listener when the order settles. The new tests cover unmount and Back, not this window. It can go in a later change if the owner prefers.

## Notes on older code, not caused by this piece

3. NOTE. app/actions/commerce.ts step 9, with findOpenDuplicate in lib/commerce/orders.ts:786. The open-order guard matches on the share id. Running the same trade again, or making a share link after a private order save, gives a new share id, so a reader who goes back can place a second unpaid order for the same trade. Each needs its own press on the order form, unpaid orders per account are capped, and no charge happens without the reader paying. The guard is also a read followed by an insert; I did not find a unique index in the order migrations I searched, but I did not search all of them.

4. NOTE. An order that answers while the reader is away is saved silently. On return the button is ready again and the next press goes straight to the checkout, so nothing is lost.

## The checks asked for

1. Money and access.
   - Nothing on this page creates an order. The offer button only saves the trade. The order is made by createOrderAction, which this piece does not change: it takes the user from the session, reads the product and price from the database, re-resolves the coupon, compares the expected price, checks for an open duplicate, then claims the rate limit slot, then builds and inserts.
   - Order of work in the two save paths: runSignalCheck validates, claims the run slot, claims the save slot, then works. importAndAnalyze claims the save slot after grading, right before the insert, as issue 241 asked. Values and verdict are computed on the server.
   - No stuck order. An answer that arrives after Back or the import opening keeps the saved row, so the next press goes to the checkout. An edit drops the row, so the next order saves the trade as it now is. In the import the saved row is used only for the trade it belongs to. A private copy is orderable by its owner; a guest's save is public, so it survives sign-in.
   - Double press: ignored while pending in both places. With a saved row a second press only repeats the same navigation.
   - Private rows: the share page and the share picture both refuse a row that is not public. buildTradeReviewContext refuses a private row whose owner is not the reader, on the checkout page and again in the order action.
   - The offer is withheld when share links are off, because an order needs a saved row.

2. throwOnReadError. Every other caller passes no option and behaves as before: run-manual.ts, grading-format.ts, league-signal-check.ts, analyze-league-trade.ts, regression-actions.ts, and supportedFormats on the page. In the import all three calls are inside the try, the answer is the "try again" sentence, and the action returns before any grading or save. No cache wraps these reads. The leftovers for issue 285 are listed correctly in the build report.

3. Admin duplicate: finding 1.

4. Deletion safety. My own search, by file name, component name, chooser function, switch key and the removed league bar line, found no import, dynamic import, string path, script or test that points at a deleted file. oneBuilder in code is only the test that a stored key is ignored. The four documents carry dated notes. tradeLine in lib/commerce is unrelated.
   Database, read only: the site_layout_settings row still has cockpit.oneBuilder = true. Harmless: the merge reads only known keys, the cache key moved to shape-5, and the next admin save drops it. The only effect is on a rollback after such a save, when the old code would show the old builder.

5. Share pictures. The id is checked, then the slot is claimed, then the first read happens. A refusal is a real 429 with no-store and retry-after 60. The limiter fails closed. Tests check that a refusal and a bad id make no read.

6. Accessibility, from the code. The run button stays enabled while checking, with aria-disabled and no click handler, so focus stays and a second press does nothing. The label changes to "Checking..." and the live region says "Checking the trade." It uses the 48 px button class; the small buttons are 44 px. Failures use role="alert".

7. Tests. The new cases exercise the fixes, including late answers, lost connections, the 429, the save limit and the format reads. The removed branches described only the old builder and the stricter side was kept. No guard, naming or allow-list test file is changed. Missing: the cases in findings 1 and 2.

## Commands run

- npx tsc --noEmit -p . : clean.
- npx vitest run on this piece's areas plus the commerce order tests: 63 files, 730 tests, all passed.
- Two read-only database queries.

## Could not check

- Nothing was checked in a browser or with a screen reader. Finding 2 is from reading the installed Next code, not from a reproduction.
- The rate limit and a real payment were not exercised against live services.
- The whole suite, the build and eslint were not run.
