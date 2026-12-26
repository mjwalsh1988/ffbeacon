# Review: M-DEPS-01-1 (issue 228)

Verdict: the code part is correct and can be committed. The issue is not finished until zod is
upgraded to 4.6.7. High 0, medium 1, low 2.

## What holds

- parseManualTradeInput refuses a side over 200 before safeParse, as the verifier asked. The
  shared schema is unchanged, so saved admin regression cases are not affected.
- The public action parses before the rate limit claim, and the draft room action goes through the
  same function. No other caller exists. Neither needed an edit.
- The cap cannot collide with the admin limit. lib/admin-number-setting.ts:82 allows
  signal_check_max_assets_per_side only from 1 to 50, so the report's "if an admin ever set the
  limit above 200" cannot happen through the admin page.
- A side of 13 to 200 still gets "Each side is limited to N assets."
- No UI, migration, guard test or allow list touched. Files are plain ASCII.

## Findings

1. Medium. package.json:21 and package-lock.json:7296. The upgrade is still needed, for a reason
   the build report does not give. zod 4.6.6 does not limit issue collection in general: it checks
   an array's size bound before its items. I ran both versions on 100,000 junk items:
   - array with no maximum: 100,000 issues in 4.4.3 and also in 4.6.7
   - array with max(12): 100,001 issues in 4.4.3, 1 issue in 4.6.7
   So the new cap is the only protection for the trade calculator, before and after the upgrade,
   and must not be removed later as redundant. The upgrade is what protects the arrays that do
   have a maximum.
   Failure case today: runLeagueSignalCheck (app/tools/trade-calculator/league-actions.ts:171,
   sideSchema at :55) and evaluateProposedTrade (app/actions/trade-impact.ts:86, arrays at :76
   and :77) both run safeParse before any rate limit claim. A huge list of junk sent to either one
   still collects one issue per item on 4.4.3, up to the framework's request size limit.
   Fix: do the upgrade below before calling 228 closed.

2. Low. lib/signal-check/run-manual.ts:49 to 56. The comment does not say the cap is still needed
   on a fixed zod. Someone could remove it after the upgrade.
   Fix: add one sentence: "Still needed on zod 4.6.6 and later, which only stops early on an array
   that has a maximum."

3. Low. app/tools/trade-calculator/actions.test.ts:21 mocks parseManualTradeInput, so no single
   test shows that an oversized trade reaches the visitor as the unreadable message with no rate
   limit slot used. The two halves are each tested. Optional: one test with the real parser.

## The zod upgrade

- Version and advisory are right. package.json declares ^4.4.3 and the lock has 4.4.3. npm audit
  reports GHSA-mrhx-c7xc-m3w5, high, range below 4.6.6. The advisory page gives 4.6.6 as the
  patched version. 4.6.7 is on the registry with a provenance attestation, no dependencies and no
  engines field.
- It is a minor step (4.4 to 4.6), not a patch. I tested it without installing, by unpacking the
  published 4.6.7 package in the scratch folder and pointing the tools at it:
  - Typecheck of app, lib and components against 4.6.7: no errors.
  - 56 test files that use zod or the settings, commerce, membership, brief desk, games and trade
    schemas: 850 tests passed. I confirmed the redirect was really in use.
  - 20 sample schemas side by side: the default messages were word for word the same.
- One behavior change seen: when an array breaks its size bound, only the size message is returned.
  Item errors, and a superRefine on that same array, are no longer reported with it. Forms here
  mostly show issues[0], so an admin who sends a list that is too long and also has a bad item now
  sees the size message first. That is acceptable.
- The email pattern was rewritten. The sample gave the same result, but I did not compare it on a
  wide set of addresses.
- The release notes also say error maps now run when result.error is first read. A search of app,
  lib, components and scripts found no errorMap, setErrorMap or z.config use, so nothing here
  depends on it.

After npm install zod@4.6.7, check:
1. The diff touches only the zod line in package.json, and the root and node_modules/zod entries
   in package-lock.json. Integrity should be
   sha512-g8W2D2kU6a8untc053fX1uVBKzM7yqAxW/3zwk83+6RyF2+SKOuV+c0wBDhUwzV1PaGapmZH+rmcUzPf+3CGwg==
2. npm ls zod shows one copy, 4.6.7. @anthropic-ai/sdk accepts ^4.0.0 as an optional peer.
3. npm audit no longer lists zod.
4. The full gate, build included. The build is the one part my trial did not cover.
5. Stored settings still load: no "stored settings invalid, using defaults" in the log for faab,
   signal-scout or on-the-clock.

## Checks run

- npx vitest run on run-manual, schema and the two action tests: 4 files, 36 passed.
- npx tsc --noEmit -p . : 7 errors, none in this batch's files. They were in
  app/guides/how-ff-beacon-works/page.test.ts, components/bottom-sheet.tsx,
  lib/home-content.test.ts and lib/lost-connection.test.tsx, files other builders were editing.
  The later typecheck against 4.6.7 had no errors.

## Noticed, outside this batch

- npm audit also lists other packages, two of them critical: cross-spawn, and vite 8.0.0 to 8.1.6
  (a network-exposed development server). I did not trace whether either reaches production.

## Could not check

- The production build on 4.6.7, and the whole test suite on it.
- A real oversized request against a running server. No bodySizeLimit is set in next.config.ts, so
  the framework default applies.
- Stored settings rows in the live database against 4.6.7. I ran no database reads.
