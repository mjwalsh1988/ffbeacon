Covered: npm audit, npm outdated and npm ls for all 24 direct packages, whether each reported vulnerability can be reached in this app, unused and undeclared packages, packages in the wrong section, and the allowed sources in lib/security-headers.ts. npm audit reports 17 vulnerable packages: 3 critical (next, vite, cross-spawn), 4 high (zod, sharp, postcss, source-map-js) and 10 moderate.

### DEPS-01-01
- Category: Security
- Severity: High
- Title: The site framework is behind on security fixes, and one of the holes can be used to stall the site
- What is wrong: The site runs on Next.js 15.5.25. Later releases in the same 15.5 line fix several published security problems. One lets a stranger send a crafted request that ties up a server process so it cannot answer anyone else, and it applies to any site built the way this one is. Another, rated critical, concerns the framework's image resizing service when it is given a certain image type.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\package.json:101; C:\Users\mjwal\OneDrive\Desktop\ffbeacon\package-lock.json:4630 (locked at 15.5.25); C:\Users\mjwal\OneDrive\Desktop\ffbeacon\next.config.ts:75 (image settings)
- Evidence: npm audit lists 7 advisories against next. Reachable: GHSA-p3m5-59mp-jv5r (high, denial of service, affects App Router sites with at least one Server Action, fixed in 15.5.28, the advisory says there is no workaround); this repo has 59 "use server" files, several open to signed-out visitors, such as app/tools/trade-calculator/actions.ts:29. Not proven reachable: GHSA-2464-fhr4-w9xw (critical, possible remote code execution in image optimization with SVG files, fixed in 15.5.28); the repo tracks no SVG files, dangerouslyAllowSVG is not set, and the only next/image use is unoptimized (components/league-sign-in-notice.tsx:130). Looks not to apply: GHSA-f3mh-rxg3-f5g2 (cookies on Edge runtime route handlers; every explicit runtime setting here is nodejs) and GHSA-mcj8-r9mp-w47p (needs a root-level catch-all page; there is none). Two others, GHSA-4jqv-mc3x-m676 and GHSA-pc58-hwjq-p385, are titled as self-hosted problems. GHSA-7qx7-33qx-rqx2 is an image-service SVG check bypass, fixed after 15.5.28. npm outdated shows 15.5.31 is available inside the declared range.
- How checked: code trace only (plus npm audit, npm outdated and four of the public advisory pages)
- Proposed fix: Update next to 15.5.31 and eslint-config-next to the matching 15.5 release if one exists, then run the full gate and check the live site. Stay on version 15 for this.
- What the fix could break: Low risk, since it is a patch update in the same line. Watch sign-in, server actions, streamed pages and share images. lib/seo/html-limited-bots.test.ts:2 imports a private Next.js file, so that test could fail if the file moved.
- Needs database change: no
- Effort: small
- Confidence: high that the version is affected and that the denial of service conditions are met; low on real-world impact, because the advisory does not say how Vercel hosting changes it

### DEPS-01-02
- Category: Security
- Severity: Medium
- Title: The trade calculator accepts a trade of any size from anyone, using a checker with a known memory problem
- What is wrong: The public trade calculator checks a submitted trade before it counts the request against the speed limit, and that check has no limit on how many players a trade may hold. The installed version of the checking library can run out of memory on very large lists. A stranger could send oversized trades over and over and slow or crash the server process behind the tool.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\signal-check\rules\schema.ts:46 and :47; C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\tools\trade-calculator\actions.ts:33 (check) and :42 (speed limit); /tools/trade-calculator
- Evidence: zod is locked at 4.4.3. GHSA-mrhx-c7xc-m3w5 (high) affects versions below 4.6.6; npm outdated shows 4.6.7 inside the declared range. node_modules/zod/v4/core/schemas.js:695 to 707 checks every list item and stores every problem found, with no early stop. The two sides of the trade are plain lists with no maximum. The 12 asset limit exists only in lib/signal-check/pipeline.ts:62, which runs after buildValueResolver (lib/signal-check/run-manual.ts:93) has already looked up every submitted player in batches of 200 and 300. No bodySizeLimit is set in next.config.ts, so the framework's default request size limit is the only cap. The draft room version of the same tool trims its sides first (app/tools/on-the-clock/actions.ts:151).
- How checked: code trace only
- Proposed fix: Update zod to 4.6.7. Also add a maximum to both sides in the schema, set above any limit an admin might choose, or refuse an oversized list before the schema runs. In the installed version a schema maximum alone would not stop the memory use, because every item is checked regardless.
- What the fix could break: A zod minor update could change error wording that tests or forms compare. The schema is shared with the admin regression tool, so a cap set too low could reject an existing saved test case.
- Needs database change: no
- Effort: small
- Confidence: high on the missing cap and the order of checks; medium on impact, because no oversized request was sent and the default request size limit reduces it

### DEPS-01-03
- Category: Code health
- Severity: Low
- Title: The image library has a known flaw and is listed as a live-site package, though only two maintenance scripts import it
- What is wrong: The sharp image library is one patch behind a security fix. The site's own code never uses it on a visitor's request. It is imported only by two scripts that shrink brand images by hand. The framework can also use it for image resizing, so the update belongs with DEPS-01-01.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\package.json:105; C:\Users\mjwal\OneDrive\Desktop\ffbeacon\package-lock.json:5621; C:\Users\mjwal\OneDrive\Desktop\ffbeacon\scripts\optimize-beam-mascot.ts:24; C:\Users\mjwal\OneDrive\Desktop\ffbeacon\scripts\optimize-brand-images.ts:25
- Evidence: Locked at 0.35.4. GHSA-wq5f-xc86-pv6w (high, a flaw in the bundled librsvg) affects versions below 0.35.5; 0.35.6 is available in range. A search of all tracked code found only those two imports. next lists sharp as its own dependency (package-lock.json:4657).
- How checked: code trace only (plus npm audit)
- Proposed fix: Update sharp to 0.35.6 in the same change as Next.js. Moving it to devDependencies is optional tidying.
- What the fix could break: Very little. The two scripts might produce slightly different file sizes. If it moves to devDependencies, confirm that the lockfile still installs a fixed version for Next.js.
- Needs database change: no
- Effort: small
- Confidence: high, since every import was searched

### DEPS-01-04
- Category: Code health
- Severity: Low
- Title: Testing and build tools have known flaws that visitors cannot reach
- What is wrong: The remaining reported packages are used to test, lint and build the site. Visitors never reach them, so the critical labels overstate the danger here. They still run on the owner's Windows computer, and some of the flaws are specific to Windows.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\package-lock.json:6468 (vite 8.1.0), :2312 (cross-spawn 7.0.6), :4682 (postcss 8.4.31 inside next), :5776 (source-map-js 1.2.1), :5213 (postcss-selector-parser 6.1.4), :5554 (semver 7.8.5); vitest 4.1.9 from package.json:121
- Evidence: npm audit reports vite (critical, needs a development server exposed to the network) and cross-spawn (critical, Windows command injection), both marked dev in the lockfile. vitest.config.ts sets no server host, browser mode or test UI, and the test script is a one-time run. The postcss copy inside next and source-map-js are not marked dev, but their flaws need attacker-written CSS or source maps, and no code in the repo imports postcss to process visitor input. The moderate entries are vitest, @vitest/mocker, minimatch, semver, postcss-selector-parser and five typescript-eslint packages.
- How checked: code trace only (plus npm audit)
- Proposed fix: After DEPS-01-01 and DEPS-01-02, update vitest to 4.1.12 and refresh the indirect packages within their current ranges. Do not use a forced audit fix, which may jump major versions.
- What the fix could break: New lint rules or test runner behavior could fail the gate. The live site should not change unless the CSS build packages change their output, so compare a few pages after a build.
- Needs database change: no
- Effort: small
- Confidence: high that visitors cannot reach the dev-only packages; medium on postcss and source-map-js, judged from advisory titles and imports

### DEPS-01-05
- Category: Security
- Severity: Low
- Title: The browser safety policy only watches, and nobody receives what it sees
- What is wrong: The site sends browsers a list of places that scripts and images may come from, but in a watch-only mode that blocks nothing. The code says this mode collects violations before the policy is switched on. No reporting address is set, so violations appear only in each visitor's own browser console. The planned switch to blocking has no data to rely on.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\security-headers.ts:117 (watch-only header), :83 to :99 (no report-uri or report-to), :106 to :112 (the plan to enforce)
- Evidence: Only Content-Security-Policy-Report-Only is set, and lib/security/security-headers.test.ts:59 and :60 assert that. A search of the TypeScript files and vercel.json found no report-uri, report-to or securitypolicyviolation handler. Framing protection is separate and is enforced through X-Frame-Options (line 42).
- How checked: code trace only
- Proposed fix: Add a rate-limited report endpoint, collect for a few weeks, remove unused sources (DEPS-01-06), then enforce. A smaller first step is to enforce only object-src, base-uri and frame-ancestors.
- What the fix could break: Enforcing too early could block sign-in, analytics or images. Adding reporting alone breaks nothing but creates traffic to handle, and reports can contain page addresses, so they need the same privacy care as the error reports.
- Needs database change: no
- Effort: medium
- Confidence: high, read directly from the code

### DEPS-01-06
- Category: Code health
- Severity: Low
- Title: The browser safety policy still allows an analytics service the site does not use
- What is wrong: The policy allows scripts and connections from Plausible, but the site loads only Google Analytics and Vercel Speed Insights. Each unused entry is an extra allowed place once the policy is enforced. A few smaller allowances also have no use in the code today.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\security-headers.ts:89 and :93 (plausible.io), :71 (comment naming Plausible), :95 (worker-src blob:), :91 (font-src data:), :92 (img-src blob:)
- Evidence: plausible.io appears in no TypeScript, module script or CSS file outside this one. No "new Worker" call and no data:font source were found. Fonts come through next/font (app/layout.tsx:3). The only createObjectURL call is a table download (components/league-war/war-player-table.tsx:252), not an image. Still in use: Google Tag Manager (components/google-analytics-library.tsx:18), sleepercdn.com, and the Supabase addresses, including live updates (app/tools/on-the-clock/on-the-clock-client.tsx:2300).
- How checked: code trace only
- Proposed fix: Remove both plausible.io entries and the Plausible mention in the comment. Remove the blob: and data:font allowances only after violation reports confirm nothing needs them.
- What the fix could break: Nothing today, because the policy does not block. Check lib/security/security-headers.test.ts for assertions on these strings.
- Needs database change: no
- Effort: small
- Confidence: high for Plausible; medium for the others, because a third-party script could use them without appearing in this code

### DEPS-01-07
- Category: Code health
- Severity: Suggestion
- Title: Several packages are a major version behind, and none needs a rushed upgrade
- What is wrong: Nine packages have a newer major version, and one more (@supabase/ssr) has newer releases that may carry breaking changes. Visitors see no problem from this today. The practical risk is that security fixes for the older lines will stop at some point, so each upgrade is best planned as its own change.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\package.json:95 to :122
- Evidence: npm outdated, installed then latest. next 15.5.25 to 16.5.3 and eslint-config-next 15.5.25 to 16.5.3: highest risk, touches every page, caching and middleware. tailwindcss 3.4.19 to 4.3.5: high visual risk, the theme lives in tailwind.config.ts and app/globals.css. @anthropic-ai/sdk 0.104.1 to 1.25.0: used in lib/beacon-brief/ai.ts, lib/beacon/signals/ai-adjust.ts and one script, all relying on output_config. lucide-react 0.460.0 to 1.96.0: used across several hundred files, so renamed or removed icons are the risk. typescript 5.9.3 to 7.1.2, eslint 9.39.5 to 10.17.0 and vitest 4.1.9 to 5.1.2: affect the gate, not visitors. @types/node 22 to 26: should follow the Node version in use, so staying on 22 may be right. Before version 1.0, a minor release may break: @supabase/ssr 0.10.3 to 0.12.7 handles sign-in cookies (lib/supabase/client.ts, server.ts, middleware.ts).
- How checked: code trace only (plus npm outdated)
- Proposed fix: Do the security patches first. Then take one major upgrade at a time, each with the full gate and a live check. Leave Next.js 16 and Tailwind 4 for a planned quiet period outside the season.
- What the fix could break: Potentially a lot for Next.js, Tailwind and @supabase/ssr (layout, caching, sign-in). Little for the test and lint tools.
- Needs database change: no
- Effort: large
- Confidence: high on versions; medium on upgrade risk, because release notes were not read

Checked with no finding: every direct dependency is used by an import, a config file, a script or the type checker, so none is unused. No tracked TypeScript or JavaScript file imports a package that package.json does not declare. Apart from sharp (DEPS-01-03), nothing in dependencies belongs in devDependencies.

Not checked
- Live response headers. One GET to https://ffbeacon.com/ returned 429 with X-Vercel-Mitigated: challenge, so the header findings come from code only.
- Whether Vercel's own image service or platform protections block the Next.js image and denial of service problems. The advisory pages read do not say, and no attack request was sent.
- The Next.js and Node versions actually running in production. The versions here come from the lockfile and the local install.
- Advisory pages for packages other than next and zod. Those entries rely on npm audit titles and version ranges.
- Upgrade guides and release notes for the major versions in DEPS-01-07.
- Sources added at run time by settings inside Google Tag Manager or Google Analytics.
- Method note: npm audit --json was run three times. Two of those runs were piped through a read-only text filter because the output was cut off.
