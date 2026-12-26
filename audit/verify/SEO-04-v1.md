Verifier 1 for SEO-04. Checked by reading the code and the saved build in .next, plus 7 plain GET requests to the live site. No scripts from the project were run.

### SEO-04-01
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes. The header cookie read is at components\site-header.tsx:30, called at :50.
- Reason: .next\prerender-manifest.json holds 10 routes, all text, XML or manifest files, and an empty dynamicRoutes list. No article HTML exists in .next\server\app\brief. readEdition() reads cookies() in both generateViewport and RootLayout (app\layout.tsx:161 and :182), which overrides the revalidate export on all six pages. Those exports and the comments at app\brief\[slug]\page.tsx:54-67 and app\rankings\idp\page.tsx:26 are therefore out of date. The time cost to a reader was not measured.
- Fix check: safe with this change: for step one only. IDP rankings data is already cached (lib\idp\rankings.ts:273), so only the article and the edition list need it. Publishing in lib\brief-desk\publish.ts:195 and lib\beacon-brief\worker.ts:2175 clears only the "home" tag, so a new tag must be cleared in both places. Do not store a failed read or a missing article, or a new article could answer "not found" for 5 minutes. Step two is risky: it touches the frame of every page, themeColor in generateViewport also depends on the cookie, and Privacy (isBeamEnabledFresh) and Terms (loadMembershipFacts) read live facts that would then lag by up to an hour. It should be a separate owner decision.
- Duplicate of: none

### SEO-04-02
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, but incomplete. The same await is also in app\page.tsx:202, app\about\page.tsx:129, app\author\michael\page.tsx:86, app\tools\page.tsx:51, app\tools\league-pulse\page.tsx:289, app\tools\on-the-clock\page.tsx:102, app\tools\trade-calculator\page.tsx:158, app\tools\free-agent-finder\page.tsx:179, app\tools\who-should-i-start\page.tsx:398, app\tools\faab\calculator-data.ts:100, both waiver wire pages and components\beacon-brief\brief-feed.tsx:120.
- Reason: The 8 second timeout, the uncached "unknown" answer and the per-instance Map are as described (lib\discord-membership.ts:44, :48, :109). All 13 guides and the index await it, and there is no loading.tsx under app\guides or at the app root. /rankings/[format] does have a loading.tsx, so there the reader gets a loading screen during the wait. Severity is lowered because it affects only signed-in members with Discord linked, normally once per server instance per 24 hours, and the long wait needs a Discord problem.
- Fix check: safe with this change: lib\discord-membership.test.ts:91-112 pins that an "unknown" answer is not cached (two tests), so remembering a failure for one minute needs those tests updated on purpose, with the short lifetime applied only to "unknown". Keep the Map in process, because the file header says it must never move to a shared cache. For the Suspense version, on rankings isMember also sets the hero button, so a late swap must not replace a button that has keyboard focus.
- Duplicate of: none

### SEO-04-03
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes. The code to change is components\site-header-controls.tsx:20 (SiteSearch) and :29 (DonateLauncher), with the form imported at components\donate\donate-launcher.tsx:6.
- Reason: I recomputed the gzip sizes from .next\app-build-manifest.json with each page's layouts added: /terms 110 kB alone and 160 with layouts, home 144 and 192, and the layout's own file 23.8 kB. These match the finding. The layout file contains the donate and search text. The comment in components\bookmarks\lazy.tsx:6-21 records the same cause and the same cure. The saving can only be a part of that 23.8 kB file, so it is small.
- Fix check: safe with this change: split only the panel contents and keep both buttons and the dialog shell in the first load. The search shortcut, focus into the input and the listbox announcements in components\site-search.tsx must work as soon as the dialog opens, so preload on hover or focus. The donate form is the safer first step, since it is already mounted only when opened.
- Duplicate of: none

### SEO-04-04
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes. The static imports that make up the first load are at app\tools\on-the-clock\on-the-clock-client.tsx:160-215; lines 269-340 are the panels already split out.
- Reason: Recomputed sizes match: sleeper-leagues 241 kB, league draft 240, trade-ideas 235, on-the-clock 229, trade-calculator 219, faab 214. Chunk 7233 is 52 kB gzip (178 kB raw) and holds both the connect text and the room, and chunk 3262 is 23.7 kB and is shared by both FAAB pages. The largest parts have already been moved out on purpose (nine dynamic panels, the heavy engines and the database client), so what remains is a partial gain that nobody has measured.
- Fix check: risky because on-the-clock-client.tsx is one component of nearly 4,000 lines that holds the connect step, the league list and the room in shared state, with focus handling between steps (room-entry.ts). Splitting it adds a load step and a possible failed load at the start of a live draft. The league draft page imports the same component and should not change (draft-room.tsx:16-18). Do it only after a trial build shows a worthwhile saving.
- Duplicate of: none

### SEO-04-05
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The route builds the cookie-bound client (route.tsx:111), passes undefined when ?format or ?source is missing, and loadBreakdownCore then calls resolveFormatSlug and resolveSourceSlug, which read the account preference and then the cookie (lib\preferences.ts:77-83 and :118-127). The result is sent with a public, s-maxage=3600 header that does not vary by reader. A search of app, components and lib found no page that builds a link to this image. Only a format and a source can cross over, never personal details.
- Fix check: safe with this change: resolve the defaults inside the route and pass them as formatParam and sourceParam. Do not change loadBreakdownCore or loadBreakdownPair, because BEAM uses the same loader (lib\beam\capabilities\player-compare-verdict.ts:110) and should keep the reader's preferences. lib\supabase\middleware.test.ts:107-115 only checks that middleware runs on this path, so it still passes; if the route stops reading the session, that test, the lookahead in middleware.ts:72 and the comment above it should be removed together. lib\breakdown\defender-refusal.test.ts:36 reads this route file by path, so deleting the route would fail that test. The sibling app\api\og\start-sit\route.tsx has the same fallback (lib\start-sit\load.ts:500-505), but every link the site builds to it names the format, so it should be fixed in the same change.
- Duplicate of: none

### SEO-04-06
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes. The same stack is also written at app\globals.css:314, :694 and :1536, which would need the new name too.
- Reason: app\layout.tsx:142 sets adjustFontFallback to false with display swap. The built CSS has size-adjusted fallback faces for Schibsted Grotesk and Martian Mono only. The size of any shift was not measured, so this stays Low.
- Fix check: safe with this change: add the new face to the tailwind stack and to all three places in globals.css. The installed Next.js metrics file does have an entry for "Big Shoulders Display", the earlier name of this family, which is a starting point, but its average width may not be for weight 900, so measure at 900.
- Duplicate of: none

### SEO-04-07
- Verdict: NEEDS OWNER INPUT
- Severity after review: Low
- Location correct: yes for the paths tested, but the proposed list is partly already done
- Reason: Live GET requests today gave 429 with "X-Vercel-Mitigated: challenge" on /img/ff-beacon-mark-96.png, /llms.txt, /sitemap.xml and /api/og/page/home. /robots.txt, /ads.txt and /img/email/ff-beacon-logo.png answered 200, because bypass rules already exist (progress.md:17940 and :18140), so the finding is wrong to list robots.txt and ads.txt as needing one. There is evidence the problem is real: progress.md:18135 records that Discord's and Gmail's image fetchers were challenged on a site image before the email rule was added. Whether link previews of /api/og/ images fail today was not proven, and a plain curl request is not proof for recognized crawlers.
- Fix check: risky because each bypass reopens a path to the scrapers the protection was turned on for. Question for the owner: should link preview services and AI readers be let through, without the browser check, to the site share images (/api/og/page/), the sitemaps and the two llms files, accepting that scrapers can fetch those too? If yes, copy the existing email image rule (exact path pattern, action Bypass), leave league share images protected, and check the firewall log first.
- Duplicate of: none

### SEO-04-08
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: next.config.ts headers() sets only security headers, and no Cache-Control text exists in lib\security-headers.ts, vercel.json or middleware.ts. The live default, which the reviewer could not see, was read from an image that is not challenged: /img/email/ff-beacon-logo.png returned "Cache-Control: public, max-age=0, must-revalidate" with an ETag. The cost is one small "not changed" check per image, not a new download.
- Fix check: safe as proposed. No test pins the headers list (lib\security\security-headers.test.ts covers only the security set, which stays as is). The entry would also cover /img/email/ and the site icon, so a replaced email logo could show the old picture for up to a day.
- Duplicate of: none

### SEO-04-09
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: components\admin\attachment-uploader.tsx:24 imports the browser database client at the top and uses it only in putFile (line 29). In the build manifest, chunks 1613 (51 kB gzip, contains uploadToSignedUrl and GoTrue) and 44530001 (12.6 kB) are listed for /admin/orders/[order_id] alone. Only the admin loads this page.
- Fix check: safe with this change: load the client before asking for the upload token, inside a try and catch that returns the existing "The upload did not finish. Try again." message. The transition in upload() has no catch, so a failed import would otherwise reach the error page, and loading it after the token request would leave a pending row behind.
- Duplicate of: none

Not checked:
- The Vercel firewall rules and log themselves (dashboard only). The rules are taken from progress.md and from the live answers.
- Real time saved by any fix, layout shift scores and response times.
- Whether Vercel's edge has ever stored a comparison image in a reader's own format. The code path allows it; it was not reproduced live, because that needs a signed-in session or a preference cookie.
