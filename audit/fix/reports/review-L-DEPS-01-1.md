# Review L-DEPS-01-1: #364, #365, #1353

Verdict: PASS. No findings (0 high, 0 medium, 0 low).

## How it was checked

Compared every package entry in the committed lockfile with the working copy by script, ran
npm audit on both, ran npm ls, and read the registry's dependency ranges. Also ran the
project's Tailwind, autoprefixer and postcss setup in memory over app/globals.css twice, once
with the old postcss-selector-parser, cssesc and source-map-js, and once with the new ones.

## Confirmed

- package.json: one line, vitest ^4.1.9 to ^4.1.12. No direct dependency changed major
  version. vitest is the only direct dependency whose installed version changed. There is no
  "overrides" entry.
- npm audit goes from 16 (2 critical, 3 high, 11 moderate) to 2 (1 high, 1 moderate), as
  reported. Each flagged package in the old audit is now at a release outside its flagged range.
- Forced by those updates: rolldown (vite 8.1.7 asks for ~1.1.7), @oxc-project/types (rolldown
  pins it), vite's picomatch (^4.0.5), minimatch 11 (typescript-estree 8.73.0 asks for
  ^11.0.1), brace-expansion ^5.1.6 and @isaacs/nonrecursive-glob-match (minimatch 11).
- typescript-eslint 8.73.0 is the first release outside the advisory range (through 8.72.2).
- minimatch 11.0.31 is used only by @typescript-eslint/typescript-estree and is marked dev.
  All eslint packages that need the 3.x range still get 3.1.5. The new @isaacs package has the
  same maintainer as minimatch and is published with provenance.
- Runtime packages: next, react, react-dom, @supabase/*, @anthropic-ai/sdk, zod and sharp are
  unchanged. source-map-js 1.2.1 to 1.2.2 is the only changed entry not marked dev. It is
  there through next's own postcss copy.
- lightningcss is used only by vite (the test runner), so it does not touch the site's CSS.
- postcss-selector-parser is used by Tailwind and does touch the CSS build. 6.1.6 replaces
  cssesc with an internal copy. The CSS produced with the old and new packages is
  byte-identical (190,491 characters, same SHA-256), before Next's own minify step.
- sharp stays in dependencies at ^0.35.6 and next uses the same copy, as the verifier asked.
- The two entries left are one flaw: next 15.5.31 pins postcss at exactly 8.4.31, and it is the
  newest 15.x release. npm offers only next 16.5.3. The other route is an override, which the
  verifier ruled out.
- Every added platform entry is dev and optional. Every lockfile entry comes from the npm
  registry with an integrity hash.
- #1353: plan only, no major taken, and Next 16, Tailwind 4 and eslint 10 are left for the off
  season, as the owner asked.

## Notes, no action needed

- Four small moves were not forced: lightningcss 1.33.0, chai 6.3.0, tinyrainbow 3.2.1 and
  @rolldown/pluginutils 1.1.2. The old versions were still in range. The build report lists
  them as pulled in. All are dev only and in range.
- Browser check: none is required for this unit, because the generated CSS is identical. If
  the wave does a browser pass anyway, the home page and one league page are enough.

## Not checked

- Typecheck, lint, tests and build: the orchestrator's gate covers them. It is the real test of
  the vitest, vite and typescript-eslint moves.
- An install on Linux (Vercel). The lockfile now records the Linux binaries for rolldown and
  lightningcss, which the old one did not.
