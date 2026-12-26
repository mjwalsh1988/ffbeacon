Verifier 1 for audit/findings-raw/DEPS-01.md. Checked by reading the code and lockfile, the public GitHub advisory pages and the public npm registry pages. No npm command was run.

### DEPS-01-01
- Verdict: CONFIRMED
- Severity after review: High
- Location correct: yes
- Reason: The lockfile and the installed copy are both next 15.5.25. The GHSA-p3m5-59mp-jv5r page says versions up to 15.5.27 are affected, 15.5.28 fixes it, any App Router site with a Server Action qualifies, and there is no workaround. The repo has 59 "use server" files, including public ones. The reviewer is right not to claim the critical image advisory (GHSA-2464-fhr4-w9xw) is reachable. That page says the cause is an upstream library, that it applies on glibc-based Linux, and that sharp 0.35.5 or later is the workaround, so DEPS-01-03 closes the same hole. GHSA-4jqv-mc3x-m676 states that sites on Vercel are not affected, and GHSA-7qx7-33qx-rqx2 and GHSA-pc58-hwjq-p385 are described as self-hosted only. No page says whether Vercel reduces the denial of service problem.
- Fix check: safe with this change: update sharp in the same change (DEPS-01-03), because next 15.5.31 asks for sharp "^0.34.3 || ^0.35.5" and the lock holds 0.35.4. next 15.5.31 and eslint-config-next 15.5.31 both exist on the registry. eslint-config-next is pinned exactly in package.json:115, so it needs its own edit. lib/seo/html-limited-bots.test.ts:2 imports a private Next.js file and is the test to watch.
- Duplicate of: none

### DEPS-01-02
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes
- Reason: schema.ts:46 and :47 are plain arrays with no maximum, and actions.ts parses at :33 before the slot claim at :42. The installed zod 4.4.3 loops over every item and stores every issue (node_modules/zod/v4/core/schemas.js, handleArrayResult at 674 and the loop at 695 to 707), which matches GHSA-mrhx-c7xc-m3w5 (below 4.6.6). The 12 asset limit is only at pipeline.ts:62, after buildValueResolver has queried ids in batches of 200 and 300 (lib/signal-check/values.ts:112 and :131). The other public trade schemas already use .max(), so this one is the gap. next.config.ts sets no bodySizeLimit, so only the framework default caps a request, which keeps this at Medium. A crash was not demonstrated.
- Fix check: safe with this change: refuse an oversized list in parseManualTradeInput (lib/signal-check/run-manual.ts:50), before safeParse, and leave the shared schema alone. The admin regression tool uses the same schema at regression-actions.ts:41 and :128, so a schema maximum could reject saved cases. Set the cap well above the admin setting signal_check_max_assets_per_side (default 12). No client-side limit was found in the builder files, so a cap at 12 would replace the clear "Each side is limited to 12 assets." message with "That trade could not be read." zod 4.6.7 exists on the registry.
- Duplicate of: none

### DEPS-01-03
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: sharp is locked and installed at 0.35.4, and GHSA-wq5f-xc86-pv6w affects versions below 0.35.5. The only two imports are scripts/optimize-beam-mascot.ts:24 and scripts/optimize-brand-images.ts:25. The repo tracks no SVG files. Low holds only if this ships with DEPS-01-01, because this update is also the published workaround for the critical image advisory.
- Fix check: safe with this change: do the version update, and skip the optional move to devDependencies. next lists sharp only as an optional dependency (package-lock.json:4657), and a direct entry in dependencies is what guarantees a fixed version for the framework. sharp 0.35.6 exists and needs Node 20.9.0 or later, the same as package.json engines.
- Duplicate of: none (ships with DEPS-01-01)

### DEPS-01-04
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: All the listed versions and line numbers match the lockfile. vite, cross-spawn, vitest, @vitest/mocker and postcss-selector-parser are marked dev. The advisory lists show the critical vite entry is about a network-exposed development server and the critical cross-spawn entry is about Windows batch files. vitest.config.ts sets no server, browser mode or test UI, and the test script is "vitest run". Visitors cannot reach these.
- Fix check: safe with this change: do not expect a refresh within current ranges to clear every report. next pins postcss at exactly 8.4.31, and next 15.5.31 still does, so that entry stays unless a package.json override is added. An override changes the CSS build and is not worth it for a flaw no visitor can reach. vitest 4.1.12 exists, but it takes vite as a peer range (6, 7 or 8), so vite must be refreshed explicitly as well.
- Duplicate of: none

### DEPS-01-05
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Line 117 sends only Content-Security-Policy-Report-Only, and the directives at lines 83 to 99 contain no report-uri or report-to. A search of TypeScript, script, CSS and JSON files found no reporting handler. The file's own plan (lines 106 to 112) names "the browser console / a report endpoint", and no endpoint was built. Framing is already enforced through X-Frame-Options at line 42.
- Fix check: safe with this change: adding reporting alone is safe if the endpoint is rate limited and strips query strings. The "smaller first step" of enforcing three directives would fail lib/security/security-headers.test.ts:60, which asserts that no Content-Security-Policy header exists. That test documents the current report-only decision, so changing it needs the owner's agreement and must be part of the enforcement change. Of the three directives, frame-ancestors adds little over X-Frame-Options.
- Duplicate of: none

### DEPS-01-06
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: plausible.io appears only in lib/security-headers.ts:89 and :93, with the comment at :71. app/layout.tsx:297 to 298 loads Vercel Speed Insights and says Google Analytics is the only page-view analytics, and the privacy page names no Plausible. No Worker, data:font or CSS url() font source was found, and the one createObjectURL call is a file download (components/league-war/war-player-table.tsx:252).
- Fix check: safe as proposed. No test asserts on plausible.io, blob: or data:. Removing the Plausible entries blocks nothing, because the policy is report-only. Leaving the blob: and data: entries until reports exist is the right order.
- Duplicate of: none

### DEPS-01-07
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: Every installed version quoted matches the lockfile (next 15.5.25, tailwindcss 3.4.19, @anthropic-ai/sdk 0.104.1, lucide-react 0.460.0, typescript 5.9.3, eslint 9.39.5, vitest 4.1.9, @types/node 22.19.19, @supabase/ssr 0.10.3). The anthropic SDK is used in exactly the three files named, and lucide-react is imported in more than 300. The latest version numbers come from the reviewer's npm outdated run and were not checked again. One addition: the lockfile marks eslint 9.39.5 as deprecated and no longer supported (package-lock.json:2809).
- Fix check: safe with this change: eslint 10 cannot be taken on its own. eslint-config-next 15.5.31 accepts eslint 7, 8 or 9 only, so eslint 10 has to wait for the Next.js 16 upgrade. Otherwise the order proposed (security patches first, then one major at a time) is sound.
- Duplicate of: none

Not checked
- npm audit and npm outdated were not run again, because this brief names no npm command. The totals (17 packages, 3 critical, 4 high, 10 moderate) and the latest version numbers are the reviewer's.
- Live response headers. One GET to https://ffbeacon.com/ returned 429 with X-Vercel-Mitigated: challenge, the same as the reviewer saw.
- Whether Vercel's platform reduces the Next.js denial of service problem. The advisory does not say.
- Which Next.js version production is running.
- The advisories for source-map-js, postcss, semver, minimatch, postcss-selector-parser and the typescript-eslint packages, and the fixed version numbers for vite and cross-spawn.
- Whether an oversized trade really exhausts memory. No such request was sent.
