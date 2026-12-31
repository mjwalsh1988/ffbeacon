# Build L-DEPS-01-1: #364, #365, #1353

Files changed: package.json (one line), package-lock.json. No source or test code changed.
No new visitor-facing text. No database step. No dashboard step.

## #364 sharp: already fixed, nothing changed

- Commit de101258 moved sharp to ^0.35.6 (package.json:102); 0.35.6 is installed. next uses
  the same copy.
- Kept in dependencies, per the verifier: next lists sharp only as optional, and the direct
  entry pins the version the framework gets.
- Import search: sharp is imported by lib/avatar-strip.ts, scripts/optimize-brand-images.ts,
  scripts/backfill-avatar-strip.ts and two tests. lib/avatar-strip.ts is imported only by
  that backfill script and a test, so no code on the live site imports it. (The second
  script in the brief, optimize-beam-mascot.ts, is gone.)

## #365 test, lint and build tools: built

Method: temporary package.json overrides pinned each target, npm install, overrides removed,
npm install again. No overrides remain. npm audit fix --force was not run.
package.json: vitest ^4.1.9 to ^4.1.12.

npm audit before: 16 (2 critical, 3 high, 11 moderate).
npm audit after: 2 (1 high, 1 moderate).

Remaining: the postcss 8.4.31 copy inside next (high), and next itself, counted as moderate
for depending on it. next pins that exact version and npm's only fix is next 16. The
verifier says not to override it: it changes the CSS build for a flaw no visitor reaches.

js-yaml (high, dev only) was not in the brief; it was reported by the audit and is fixed.

### Resolved versions that changed

Flagged packages:
- vite 8.1.0 to 8.1.7
- vitest and @vitest/expect, mocker, pretty-format, runner, snapshot, spy, utils: 4.1.9 to 4.1.12
- cross-spawn 7.0.6 to 7.1.1
- js-yaml 4.3.2 to 4.3.3
- source-map-js 1.2.1 to 1.2.2
- postcss-selector-parser 6.1.4 to 6.1.6
- semver (three nested 6.x copies) 6.3.1 to 6.3.2
- @typescript-eslint/eslint-plugin, parser, project-service, scope-manager, tsconfig-utils,
  type-utils, types, typescript-estree, utils, visitor-keys: 8.70.1 to 8.73.0 (first release
  outside the flagged range; it takes minimatch 11)

Pulled in by those:
- typescript-estree's minimatch 10.2.6 to 11.0.31 (a major step inside a lint-only
  dependency; no minimatch 10 release clears the advisory), its brace-expansion 5.0.12 to
  5.1.6, and a new package @isaacs/nonrecursive-glob-match 1.1.14 (same author as minimatch)
- @oxc-project/types 0.137.0 to 0.139.0, rolldown and @rolldown/binding-win32-x64-msvc 1.1.3
  to 1.1.8, @rolldown/pluginutils 1.0.1 to 1.1.2
- lightningcss and its win32 binding 1.32.0 to 1.33.0
- chai 6.2.2 to 6.3.0, tinyrainbow 3.1.0 to 3.2.1, vite's picomatch 4.0.4 to 4.0.7
- cssesc 3.0.0 removed (postcss-selector-parser 6.1.6 no longer uses it)

The lockfile diff is larger than the version list because npm also added entries for other
platforms' optional binaries (@rolldown/binding-*, lightningcss-*, fsevents, emnapi), which
the old lockfile did not record. They are not installed on this computer.

### Checks

- npx tsc --noEmit -p .: clean.
- npx eslint on six files: clean.
- npx vitest run on six files (runner now 4.1.12): 56 of 56 passed.
- npm ls --depth=0: no invalid or missing packages. It lists @img/sharp-wasm32 and
  @tybys/wasm-util as extraneous in node_modules.
- Not run: whole suite, full lint, build. The brief asks to compare a few pages after a
  build if CSS tools change; lightningcss and postcss-selector-parser moved, so look at a few
  pages in the wave gate. tailwindcss and the root postcss versions did not change.

## #1353 major upgrades: plan only, none taken

Each is its own later step with the full gate and a live check.

1. vitest 4.1.12 to 5.1.2. Gate only. Needs Node 22.12 or later, while package.json engines
   says >=20.9.0 (this computer has 22.23.3). Check mocks and the DOM harness tests.
2. lucide-react 0.460.0 to 1.97.0. Renamed or removed icons across many files. Check icons
   in both editions.
3. @anthropic-ai/sdk 0.104.1 to 1.25.0. lib/beacon-brief/ai.ts, lib/beacon/signals/ai-adjust.ts
   and one script rely on output_config. Run one real AI call for each.
4. @supabase/ssr 0.10.3 to 0.12.7 (not a major, but may break before 1.0). Sign-in cookies:
   lib/supabase/client.ts, server.ts, middleware.ts. Check sign in, refresh and sign out live.
5. typescript 5.9.3 to 7.1.2. Blocked for now: the newest typescript-eslint (8.79.0) accepts
   TypeScript below 6.1.0 only.
6. @types/node 22 to 26. Follow the Node version in use; staying on 22 is likely right.

Left for a quiet period outside the season (owner):
- next 15.5.31 to 16.5.3, with eslint-config-next to 16.5.3. Touches every page, caching and
  middleware. Also clears the two remaining audit entries.
- tailwindcss 3.4.19 to 4.3.5. High visual risk: tailwind.config.ts and app/globals.css.
- eslint 9.39.5 to 10.17.0. Has to wait for Next 16: eslint-config-next 15 accepts 7 to 9.

## Noticed, not fixed

- Minor and patch updates with no security report are available (supabase-js, react,
  react-dom, postcss, autoprefixer, tsx, speed-insights, types). Not taken.
