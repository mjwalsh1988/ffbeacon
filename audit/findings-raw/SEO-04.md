Covered: page speed factors from the code, the saved build output and the matching files in .next (script, style and font sizes measured with gzip), plus 8 live GET requests with curl. All 8 live requests were answered by Vercel's bot challenge (status 429), so no live page, image or cache header could be observed. Findings are from code and build files unless they say otherwise.

### SEO-04-01
- Category: Performance
- Severity: Medium
- Title: Every page is built fresh for every visit, including pages written to be saved and reused
- What is wrong: Six pages ask to be saved and reused for a set time: Brief articles, the list of Brief editions, IDP rankings, Contact, Privacy and Terms. That setting has no effect, because the site frame reads the visitor's night or day choice from a cookie on every request. Every visitor and every search crawler therefore waits for our server to build the page, where a saved copy could have been sent at once from a nearby server. The article page's own comment says saved copies are its biggest speed gain, so the site is missing a benefit it was designed to have.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\layout.tsx:161 and :182 (cookie read in lib\edition-server.ts:11); a second cookie read in components\site-header.tsx:28. Affected: app\brief\[slug]\page.tsx:68, app\brief\editions\page.tsx:37, app\rankings\idp\page.tsx:35, app\contact\page.tsx:48, app\privacy\page.tsx:15, app\terms\page.tsx:19. URL paths /brief/[slug], /brief/editions, /rankings/idp, /contact, /privacy, /terms.
- Evidence: .next\prerender-manifest.json lists 10 saved routes, all of them text, XML or manifest files and none of them a page, and its dynamicRoutes list is empty. The build table marks five of the six pages as dynamic. It marks /brief/[slug] as SSG, but with no Revalidate value, and no article HTML file exists in .next\server\app\brief. The comments at app\brief\[slug]\page.tsx:55-67 and app\rankings\idp\page.tsx:26 ("No cookies are read, so the page caches") are no longer true.
- How checked: code trace only (build files read; live cache headers were blocked by the bot challenge)
- Proposed fix: Two steps. First, a small one: keep the pages dynamic, but save the article and edition data with the shared data cache for 5 minutes, and correct the misleading comments. Second, only if wanted: set the edition before first paint with a small inline script, as the bookmark bar already does, and move the header, sub menu, bookmark, footer and tab bar parts that read the visitor out of the server frame. Removing the layout read alone is not enough, because the header also reads cookies.
- What the fix could break: Step one could show an edited article up to 5 minutes late unless the save action clears the cache. Step two touches the frame of every page and risks a flash of the wrong edition, or, if done badly, one visitor's signed-in header being saved and shown to others.
- Needs database change: no
- Effort: small for step one, large for step two
- Confidence: high that no page is saved, because the build files show it directly; the time cost to visitors was not measured

### SEO-04-02
- Category: Performance
- Severity: Medium
- Title: Guide and rankings pages can wait on Discord before they appear
- What is wrong: For a signed-in member who linked Discord, these pages ask Discord whether the member is in our server, only to decide which invitation to show. The page content waits for that answer, for up to 8 seconds if Discord is slow. A failed answer is not remembered, so during a Discord problem each page view waits again.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\discord-membership.ts:44 (8 second limit), :91 (request) and :109 (failures not stored); awaited in components\rankings\rankings-view.tsx:237 and in all 13 guides plus the guides index, for example app\guides\faab-settings-by-platform\page.tsx:155 and app\guides\fantasy-football-terms\page.tsx:217. URL paths /rankings/[format] and /guides/*.
- Evidence: `const isMember = await isDiscordMember();` sits in the page body before anything is returned. The 24 hour memory is a Map inside one server instance (lib\discord-membership.ts:48), so a new instance asks again. The guides folder has no loading.tsx, so a guide has no loading screen for its content during the wait.
- How checked: code trace only
- Proposed fix: Move the invitation into its own small server component inside a Suspense boundary, so the page never waits for it. As a quick interim step, lower the limit from 8 seconds to about 1.5 seconds and remember a failed answer for one minute.
- What the fix could break: The invitation area could change after the page appears, so its fallback needs the same size. A shorter limit would sometimes show the Join invitation to an existing member, which is already the behavior on any failure.
- Needs database change: no
- Effort: small for the interim step, medium for the full one
- Confidence: high on the wait, from the code; how often Discord is slow was not measured

### SEO-04-03
- Category: Performance
- Severity: Low
- Title: Every page loads at least 160 kB of our own code, about 50 kB more than the build report shows
- What is wrong: The build report lists the lightest pages at about 110 kB of script. That figure leaves out the code for the shared site frame, which every page also loads. The real floor is about 160 kB, and the home page is about 192 kB. A visitor on a slow phone waits longer before menus and buttons respond, and the report hides it.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\layout.tsx:233-307 (shared frame); figures in C:\Users\mjwal\OneDrive\Desktop\ffbeacon\audit\recon\baseline-build-output.txt:19 and :312. All URL paths.
- Evidence: Adding each page's layout files from .next\app-build-manifest.json and compressing them with gzip gives: /terms 160 kB (110 without the layout), a text guide 160, home 192 (144). The layout's own file is 23.8 kB compressed (81 kB raw), and it contains the donate dialog, site search and value settings text.
- How checked: code trace only (built files measured)
- Proposed fix: Load the donate dialog and the search dialog contents only when a visitor reaches for them, the way Ask BEAM and the Signal Guide already work. Track the total including the layout, not the build table figure.
- What the fix could break: A dialog that loads late can lose keyboard focus or go unannounced to a screen reader while it loads. The Ask BEAM pattern (load on hover or focus, with a spoken loading label) would have to be copied exactly and tested with a screen reader.
- Needs database change: no
- Effort: medium
- Confidence: high on the sizes; medium on how much can be saved, which was not measured

### SEO-04-04
- Category: Performance
- Severity: Low
- Title: The heaviest tool pages load their full tool before the visitor has connected anything
- What is wrong: The heaviest public pages send 210 to 240 kB of our own script. On The Clock sends the whole draft room to someone who has only reached the connect screen. The FAAB calculator sends one large file covering both the regular and chopped league calculators. First-time visitors from search are the ones who pay for code they may never use.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\tools\on-the-clock\on-the-clock-client.tsx:269-340; URL paths /tools/on-the-clock, /leagues/[league_id]/draft, /my-beacon/sleeper-leagues, /leagues/[league_id]/trade-ideas, /tools/trade-calculator, /tools/faab.
- Evidence: Compressed script including layouts: sleeper-leagues 241 kB, league draft 240, trade-ideas 235, on-the-clock 229, trade-calculator 219, faab 214. On The Clock's shared file 7233 is 52 kB compressed (178 kB raw) and holds draft room text beside the connect screen text. FAAB's file 3262 is 24 kB compressed. Several On The Clock panels are already loaded on demand.
- How checked: code trace only (built files measured)
- Proposed fix: On /tools/on-the-clock only, split the connect and league list screen from the room, and start loading the room when a league is chosen. Leave the league draft page as it is: app\leagues\[league_id]\draft\draft-room.tsx:16 records that splitting there was measured and did not help.
- What the fix could break: A loading step would appear between choosing a league and seeing the draft, during a live draft where time matters. Focus and announcements at that moment would need testing.
- Needs database change: no
- Effort: medium
- Confidence: high on the sizes, medium on the saving, which needs a trial build

### SEO-04-05
- Category: Performance
- Severity: Low
- Title: One player comparison image can show another member's settings
- What is wrong: The share image that compares two players uses the signed-in visitor's own scoring format and value source when the link does not name them. The image is then marked as safe to store and hand to everyone for an hour, and for up to a day while it refreshes. The next person asking for the same image can get numbers in a stranger's format. No personal details are exposed.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\api\og\breakdown\[a]\[b]\route.tsx:374 (public storage) with the preference read through lib\beacon-breakdown.ts:360-361 and lib\preferences.ts:70-137. URL path /api/og/breakdown/[a]/[b].
- Evidence: The response header is "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400", while the format and source fall back to the saved account preference and then the cookie. A search of app, components and lib found no page that links to this image today, which limits the effect.
- How checked: code trace only
- Proposed fix: When the link names no format or source, use the site defaults and never the visitor's preferences. If the image is truly unused, removing the route is an alternative for the owner to decide.
- What the fix could break: A member opening the bare image link would see the default format. lib\supabase\middleware.test.ts:107-115 expects the current behavior and says to update it if this route changes.
- Needs database change: no
- Effort: small
- Confidence: high on the code path; medium on real effect, because nothing on the site appears to link to it

### SEO-04-06
- Category: Performance
- Severity: Low
- Title: Headlines can shift when the display font arrives
- What is wrong: Large headlines first appear in a stand-in font and then switch to the site's display font. The other two fonts have a size-matched stand-in so text stays put, but the headline font has none. The headline can change width, wrap differently and push the page down while someone is reading or about to tap.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\layout.tsx:135-143 and tailwind.config.ts:121. All URL paths with a display headline.
- Evidence: `adjustFontFallback: false` with `display: "swap"`. The built font stylesheet (.next\static\css\0e8f18ad7e572ee2.css) has size-adjusted fallback faces for Schibsted Grotesk and Martian Mono and none for Big Shoulders. The named stand-in, Arial Narrow, is not present on many phones, where the much wider default sans-serif is used.
- How checked: code trace only
- Proposed fix: Add one hand-written fallback font face based on Arial, with a size-adjust value measured against Big Shoulders 900, and name it ahead of Arial Narrow in the display stack.
- What the fix could break: A wrong size value could make the brief stand-in text look squeezed. The final appearance does not change.
- Needs database change: no
- Effort: small
- Confidence: medium, because the missing fallback is certain but the size of the shift was not measured

### SEO-04-07
- Category: Performance
- Severity: Low
- Title: Automated requests get a challenge page, even for share images and the files written for robots
- What is wrong: The site's bot protection answered every plain automated request with a "prove you are a browser" page. That included the share image, the logo, the sitemap and llms.txt, a file that exists for automated readers. Any link preview service or AI reader that Vercel does not recognize would get the challenge page, so a shared link could show no picture.
- Location: Vercel firewall settings for the project (not in the code). URL paths tested: /, /privacy, /brief/week-15-fantasy-football-news-injuries-2026, /rankings/redraft-ppr-std, /api/og/page/home, /img/ff-beacon-mark-96.png, /llms.txt, /sitemap.xml.
- Evidence: 8 of 8 requests returned status 429 with the header "X-Vercel-Mitigated: challenge" and "Cache-Control: private, no-store, max-age=0".
- How checked: live GET request
- Proposed fix: In the Vercel firewall, consider letting read-only public files through without a challenge: /robots.txt, /llms.txt, /llms-full.txt, /sitemap.xml, /sitemaps/, /ads.txt, /img/ and /api/og/page/. Keep the protection on pages and league routes. First check the firewall log to see which services are being challenged.
- What the fix could break: The protection was turned on because of a scraper, so each exception gives scrapers a little more room. League share images should stay protected, since they do real database work.
- Needs database change: no
- Effort: small
- Confidence: high that these requests were challenged; low on who else is affected, because recognized crawlers such as Googlebot may be let through and could not be tested

### SEO-04-08
- Category: Performance
- Severity: Suggestion
- Title: The site's logo and other fixed images have no storage time set
- What is wrong: The project sets no storage instruction for files in the public image folder. Vercel's usual default for such files is to have the browser check back with the server each time. The logo sits in the header of every page, so repeat visitors may make a small extra request that is not needed.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\next.config.ts:114-120 (security headers only); files in public\img; logo used at components\header-shell.tsx:32. URL path /img/*.
- Evidence: next.config.ts contains no Cache-Control text, and vercel.json holds only cron entries. The live header could not be read because of the bot challenge.
- How checked: code trace only
- Proposed fix: Add one headers entry for /img/:path* with a one day browser storage time and a longer refresh window. Do not mark these files as permanent, because their names do not change when the picture does.
- What the fix could break: A replaced logo or portrait could show the old version for up to a day unless its file name changes.
- Needs database change: no
- Effort: small
- Confidence: medium, because the missing setting is certain but the live default was not observed

### SEO-04-09
- Category: Performance
- Severity: Suggestion
- Title: The admin order page loads the full database library just for file uploads
- What is wrong: The admin page for a single order loads about 64 kB of extra script, mostly the database client, which is needed only when a file is attached. Only the admin sees this page, so customers are not affected.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\components\admin\attachment-uploader.tsx:24 and :29, reached from components\admin\deliverable-editor.tsx:22. URL path /admin/orders/[order_id].
- Evidence: Files 1613 (51 kB compressed) and 44530001 (13 kB) are used by this route alone and contain the Supabase client. On The Clock already avoids this by loading the client on demand, as its comment near the top of on-the-clock-client.tsx explains.
- How checked: code trace only (built files measured)
- Proposed fix: Replace the import at the top of the file with a load inside the upload function.
- What the fix could break: The first upload would start a moment later, and a failed load needs to reach the existing upload error message.
- Needs database change: no
- Effort: small
- Confidence: high, because the build files show the library on this route only

Checked and found in good order:
- Fonts are served from our own site, use display swap, and total about 85 kB for the three main Latin files. No outside font or style request was found.
- The main stylesheet is 22 kB compressed, plus under 1 kB for fonts.
- The Google Analytics library loads after the page is usable and is left off admin pages. Vercel Speed Insights is the only other analytics script in the layout.
- Shared photo and avatar components set width and height, load lazily and keep the same space when a photo fails. The player page portrait sits in a fixed-size frame.
- The largest file in public\img is 105 kB, and that picture loads only when someone reaches for Ask BEAM.
- The share image routes reviewed set their own storage times, and their error images are stored only briefly.

Not checked:
- Live cache headers, compression, response times and page weight for real pages. Every request met the bot challenge, and I did not disguise the client to get around it. The gzip seen was on the challenge page only.
- Whether the three main fonts are preloaded on the live site. The local font manifest is empty, but the Next.js plugin matches a path written with forward slashes, so an empty file may be a quirk of building on Windows.
- The file size of player photos from Sleeper. The site asks for the one standard .jpg even where it draws 32 to 48 pixels, but I did not request files from another company's server to measure them.
- The weight of the HTML for the largest boards. The overall rankings are capped at 500 rows (lib\rankings-board.ts:62), but the page size and phone performance were not measured.
- Real visitor speed scores in Vercel Speed Insights or Search Console, which need a signed-in account.
- Database query time, since this pass had no database access.
