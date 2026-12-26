# Build report: M-DEPS-01-1

## Issue 228: trade calculator accepts a trade of any size

Status: code part built. The zod upgrade is not done (see NEEDS A QUIET TREE).

What changed
- lib/signal-check/run-manual.ts: new export MANUAL_TRADE_SIDE_CEILING = 200.
  parseManualTradeInput returns null when either side is an array longer than
  that, before analysisInputSchema.safeParse runs.
- lib/signal-check/run-manual.test.ts (new).

Design (verifier's version)
- The shared schema has no maximum, so admin regression cases are not affected.
- 200 is far above signal_check_max_assets_per_side (default 12). Sides of 13 to
  200 still get the pipeline's "Each side is limited to N assets." message.
- Both callers go through parseManualTradeInput: the public calculator action
  (before the rate limit claim) and the draft room action (which also checks
  the admin limit first). Neither needed an edit.
- If an admin ever set the limit above 200, the parse ceiling would win.

Visitor-facing text
- No new or changed sentence. A side over 200 gets the existing
  "That trade could not be read. Please rebuild it and try again."

DATABASE STEP: none. DASHBOARD STEP: none.

Checks
- npx tsc --noEmit -p . : no errors.
- npx eslint on the two files: no errors or warnings.
- npx vitest run lib/signal-check and the two action tests: 16 files, 151 tests passed.

## NEEDS A QUIET TREE

- Package: zod, installed 4.4.3, target 4.6.7 (on the registry; package.json
  declares ^4.4.3). GHSA-mrhx-c7xc-m3w5 affects versions below 4.6.6.
- Command: npm install zod@4.6.7
- Changes package.json and package-lock.json. Then run the full gate. The brief
  warns that a minor update could change error wording that tests or forms
  compare.
- The cap above closes the trade calculator path without the upgrade. Other uses
  of zod stay on the affected version until it is done.

## Noticed, not fixed

- Nothing.

## Review fixes

- Finding 1: the length refusal and its constant moved to lib/signal-check/side-ceiling.ts
  (TRADE_SIDE_CEILING = 200, hasOversizedSide). parseManualTradeInput,
  runLeagueSignalCheck and evaluateProposedTrade all call it before their schema.
  MANUAL_TRADE_SIDE_CEILING no longer exists. No visitor text changed.
- Finding 2: the comment says why the cap is still needed on zod 4.6.6 or later.
- Finding 3: app/tools/trade-calculator/oversized-trade.test.ts sends oversized trades
  through all three actions with the real parser and schemas.
- The zod upgrade is left to the orchestrator: npm install zod@4.6.7 on a quiet tree.
- The "limit set above 200" note above cannot happen: the admin page allows 1 to 50.
- Checks: tsc and eslint clean; 30 test files, 297 tests passed.
