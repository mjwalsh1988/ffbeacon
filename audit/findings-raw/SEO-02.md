Covered: page titles, meta descriptions, Open Graph and Twitter tags, share image routes, h1 use and structured data for the public routes, by code trace. The planned 40-page live check was not possible: the site's bot checkpoint answered plain curl with 429 (see SEO-02-08 and "Not checked"). Lengths include the " | FF Beacon" suffix wherever the root layout adds it, and were counted by a script reading the code.

### SEO-02-01
- Category: SEO
- Severity: Medium
- Title: Nine pages publish two breadcrumb trails to search engines
- What is wrong: The site-wide breadcrumb bar publishes a hidden trail for search engines on every page unless the page's section is on a short exception list. The Season Pulse pages, the waiver wire pages, IDP rankings and Free Agent Finder publish their own trail and are not on that list, so each sends two. On two pages the last step is even named differently. The site's own code comments say a page should never carry two competing trails.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\breadcrumbs.ts:178 (exception list); page copies at app/season/page.tsx:292, app/season/leaders/page.tsx:187, app/season/stats/page.tsx:164, app/season/weather/page.tsx:233, app/season/[week]/page.tsx:187, app/waiver-wire/page.tsx:591, app/waiver-wire/[week]/page.tsx:394, app/rankings/idp/page.tsx:249, app/tools/free-agent-finder/page.tsx:260. URLs: /season, /season/leaders, /season/stats, /season/weather, /season/week-N, /waiver-wire, /waiver-wire/week-N, /rankings/idp, /tools/free-agent-finder
- Evidence: OWN_JSON_LD is ["/brief", "/guides", "/players"]. components/app-shell/app-shell.tsx:67 passes emitJsonLd={!hasOwnBreadcrumbJsonLd(pathname)}, which is true for all nine. Name mismatch: "Fantasy Leaders" (lib/breadcrumbs.ts:85) against "Fantasy leaders" (page), and "Season Stat Leaders" against "Season stat leaders".
- How checked: code trace only
- Proposed fix: Delete the BreadcrumbList block from those nine pages and let the shared bar supply it. The alternative, adding paths to OWN_JSON_LD, matches by prefix, so "/rankings" must not be added whole or the format boards would lose their only trail.
- What the fix could break: Very little. The visible trail is unchanged. A page test that expects the block would need updating.
- Needs database change: no
- Effort: small
- Confidence: high, both emitters and the exception list were read directly

### SEO-02-02
- Category: SEO
- Severity: Medium
- Title: Season, waiver wire and IDP pages tell search engines Michael is the author, but show no byline
- What is wrong: The hidden data on eight page types names the founder as the author. No byline was found in those pages' own code, unlike the guides and Brief editions, which show "By Michael". Google asks that structured data describe what a reader can see. These are mostly automatically built data pages, so the claim is also harder to stand behind.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\season\page.tsx:263, app/season/leaders/page.tsx:165, app/season/stats/page.tsx:158, app/season/weather/page.tsx:228, app/season/[week]/page.tsx:183, app/waiver-wire/page.tsx:538, app/waiver-wire/[week]/page.tsx:351, app/rankings/idp/page.tsx:244
- Evidence: Each has author: authorJsonLd(). A search for SITE.author, bylineHref and Byline found no match in app/season, app/waiver-wire or app/rankings/idp, and in components only the Brief edition byline.
- How checked: code trace only
- Proposed fix: Either add a visible byline where Michael did write the page (the /waiver-wire lessons are the clearest case), or change the author to the FF Beacon organization on the data pages. The owner decides which is true for each page.
- What the fix could break: Nothing functional. Changing the author may slightly alter how Google credits these pages.
- Needs database change: no
- Effort: small
- Confidence: medium, the searches were clear but the rendered pages could not be opened

### SEO-02-03
- Category: SEO
- Severity: Low
- Title: Waiver wire pages are marked as articles with no publish date or picture
- What is wrong: Both waiver wire pages describe themselves to Google as articles but leave out the publish date and the image. Google lists both as recommended for articles, and the guides include them. Without them the pages are less likely to show a date or a large picture in results.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\waiver-wire\page.tsx:533 and app/waiver-wire/[week]/page.tsx:346. URLs /waiver-wire and /waiver-wire/week-N
- Evidence: A search for datePublished and image: in app/waiver-wire found no matches. dateModified is added only when board.rosterRatesComputedAt has a value.
- How checked: code trace only
- Proposed fix: Add the existing share image to both blocks (/api/og/page/waiver-wire and /api/og/waiver-wire/week-N). Add a publish date only if a real one is available; otherwise use WebPage, as the season pages do.
- What the fix could break: Nothing visible. An invented publish date would be worse than none.
- Needs database change: no
- Effort: small
- Confidence: high, the blocks and the search agree

### SEO-02-04
- Category: SEO
- Severity: Low
- Title: Many search descriptions are too long and will be cut off
- What is wrong: Search results usually show about 160 characters of a description. The pages below run past that, some by more than 100 characters, so the end is lost. On the season page more than a third of the text would not be seen.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\season\page.tsx:78 (272), app/season/stats/page.tsx:49 (233), app/season/leaders/page.tsx:41 (226), app/season/weather/page.tsx:70 (222), app/waiver-wire/page.tsx:124 (over 200), app/rankings/idp/page.tsx:38 (209), app/tools/faab/guillotine/page.tsx:35 (196), app/waiver-wire/[week]/page.tsx:120 (about 192), app/guides/page.tsx:32 (185), app/season/[week]/page.tsx (174 to 177), lib/rankings-formats.ts:178 (163 to 175 for 9 of the 11 formats measured), app/editorial-policy/page.tsx:10 (166). Guides, issue reported only: superflex-strategy 212, faab-settings-by-platform 193, chopped-league-strategy 188, fantasy-football-trade-guide 176, idp-fantasy-football 176
- Evidence: Character counts in brackets, taken from the description strings in the code.
- How checked: code trace only
- Proposed fix: Shorten the non-guide descriptions to about 155 characters, keeping the most useful words first. Start with the season, waiver wire and IDP pages. Leave guide wording to the owner.
- What the fix could break: Google may change the snippet on pages that already rank. app/tools/faab/page.tsx:25 records a choice not to disturb ranking copy, so change a few at a time.
- Needs database change: no
- Effort: small
- Confidence: high on lengths, medium on effect, because Google often writes its own snippet

### SEO-02-05
- Category: SEO
- Severity: Low
- Title: Several page titles are too long for search results
- What is wrong: Results usually show about 60 characters of a title. The titles below are longer, so their endings are cut. The Season Pulse titles lose real words, while player titles mostly lose only the site name.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\season\page.tsx:82 (80), app/season/leaders/page.tsx:45 (75), app/season/[week]/page.tsx:63 (72 for a finished week), app/season/weather/page.tsx (69), app/season/stats/page.tsx:53 (67), app/tools/custom-rankings/page.tsx:29 (69), app/tools/faab/guillotine/page.tsx:34 (66), app/waiver-wire/page.tsx:123 (64) and its offseason version at :155 (78), app/rankings/community/page.tsx:130 (63 to 80), app/players/[slug]/page.tsx:148 (54 plus the player's name). Guides, issue reported only: dynasty-strategy 67, fantasy-football-draft-guide 67, superflex-strategy 63, fantasy-football-terms 63
- Evidence: Counts in brackets, using 2026 and a two-digit week where the title is built from data.
- How checked: code trace only
- Proposed fix: Shorten the Season Pulse, community and guillotine titles. For player pages, use an absolute title so the site name is not added.
- What the fix could break: Rankings can shift for a while after a title change. The player change touches every profile, so treat it as a separate decision.
- Needs database change: no
- Effort: small
- Confidence: high on lengths, medium on benefit

### SEO-02-06
- Category: SEO
- Severity: Low
- Title: Some browser titles say FF Beacon twice
- What is wrong: The site adds "| FF Beacon" to most titles, and these pages already have the name in theirs. A visitor sees, and a screen reader reads, "About FF Beacon | FF Beacon". The Contact page's code explains that it was shortened to avoid exactly this.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\about\page.tsx:43, app/donate/page.tsx:14, app/author/michael/page.tsx:41, app/join/page.tsx:38, app/guides/how-ff-beacon-works/page.tsx:80
- Evidence: app/layout.tsx:44 sets the template "%s | FF Beacon" and none of the five uses an absolute title. The comment is at app/contact/page.tsx:35-36.
- How checked: code trace only
- Proposed fix: Use title: { absolute: "About FF Beacon" } and the same form on the other four. Leave the share titles alone.
- What the fix could break: Nothing known.
- Needs database change: no
- Effort: small
- Confidence: high, the template rule is explicit

### SEO-02-07
- Category: SEO
- Severity: Low
- Title: Every community rankings format uses the same search description
- What is wrong: Each format with a published community board has its own indexable address and its own title, but all of them share one description. In search results the formats look alike, and the description never says which format a reader would get.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\rankings\community\page.tsx:118. URLs /rankings/community and /rankings/community?format=...
- Evidence: generateMetadata returns the constant DESCRIPTION for every format, while the title at :130 includes the format. lib/sitemap/sections.ts:161-170 lists one address per published format.
- How checked: code trace only
- Proposed fix: When a board is published, put the format phrase at the start of the description, as the title does.
- What the fix could break: Nothing known.
- Needs database change: no
- Effort: small
- Confidence: high on the code; the number of published formats needs the database and was not counted

### SEO-02-08
- Category: SEO
- Severity: Medium
- Title: Share images and the sitemap sit behind the bot check
- What is wrong: A plain request for the home page's share image got the "Vercel Security Checkpoint" page, not a picture. The sitemap files did the same. An app that builds a link preview and is not on Vercel's trusted list would get no image. Whether any particular app is affected was not established.
- Location: https://ffbeacon.com/api/og/page/home, https://ffbeacon.com/sitemaps/core.xml and /sitemaps/articles.xml. The setting is in the Vercel dashboard, not the code.
- Evidence: /api/og/page/home returned 429 text/html. /sitemaps/core.xml returned 429 with X-Vercel-Mitigated: challenge, and /sitemaps/articles.xml returned a file of the same size as that checkpoint page. /robots.txt loaded normally.
- How checked: live GET request (plus one HEAD request)
- Proposed fix: First paste a link into Discord, X, Slack, iMessage and Facebook and see whether the picture appears, and confirm in Search Console that the sitemaps are read. If any fail, add a bypass rule for GET requests to /api/og/ and /sitemaps/ only.
- What the fix could break: Most share image routes have no rate limit (audit/recon/api-routes.md:265), so opening them to all bots could raise cost and load. Do not add a bypass unless a real preview fails.
- Needs database change: no
- Effort: small
- Confidence: low on impact, because known crawlers may already be let through; high on the response itself, though other audit traffic from this address may have contributed

### SEO-02-09
- Category: SEO
- Severity: Low
- Title: Some pages switch off the site's large picture setting for search
- What is wrong: The site tells all search engines they may show a large picture and a full-length snippet. A page that sets its own search rules replaces that instead of adding to it. The community rankings page loses it for every search engine. The season, waiver wire, IDP and Free Agent Finder pages keep it for Google only, so Bing loses it.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\rankings\community\page.tsx:139 (all engines); app/rankings/idp/page.tsx:45, app/season/page.tsx:108, app/season/leaders/page.tsx:71, app/season/stats/page.tsx:79, app/season/weather/page.tsx:103, app/season/[week]/page.tsx:111, app/waiver-wire/page.tsx:181, app/waiver-wire/[week]/page.tsx:160, app/tools/free-agent-finder/page.tsx:104 (Bing and others)
- Evidence: app/layout.tsx:60-69 sets the defaults and warns that a page's own robots object replaces them. app/brief/editions/page.tsx:51-57 already repeats the settings at both levels for this reason.
- How checked: code trace only
- Proposed fix: Remove the robots object where it only says index and follow, so the default applies. On the community page, set it only when the board is not published.
- What the fix could break: Little. On the community page the unpublished state must stay noindex, and the key must be omitted, not set to undefined, or the default is wiped.
- Needs database change: no
- Effort: small
- Confidence: high, the layout comment documents the behavior

### SEO-02-10
- Category: SEO
- Severity: Suggestion
- Title: Shared trade links are missing some preview details
- What is wrong: A shared trade grade sets its own preview title, text and picture but leaves out the page address, the site name and a text description of the picture. Other pages include them. People post these links on purpose, and an image description helps screen reader users in apps that support one.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\tools\trade-calculator\v\[shareId]\page.tsx:51-61. URL /tools/trade-calculator/v/[shareId]
- Evidence: The openGraph object holds only title, description and images, and the image has no alt. A page's openGraph replaces the site default whole (app/layout.tsx:99-104). The description is also cut at 200 characters with slice, which can stop mid-word.
- How checked: code trace only
- Proposed fix: Build the tags with the shared shareMetadata helper in lib/page-og.ts, which supplies all of these.
- What the fix could break: Nothing known. Keep the page's noindex setting.
- Needs database change: no
- Effort: small
- Confidence: high, read directly

### SEO-02-11
- Category: SEO
- Severity: Suggestion
- Title: The How FF Beacon Works guide shares with the general guides picture
- What is wrong: The other twelve guides each have their own share picture. This one uses the general Guides card, so a shared link does not show what the page is about.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\guides\how-ff-beacon-works\page.tsx:63. URL /guides/how-ff-beacon-works
- Evidence: OG_IMAGE points to /api/og/page/guides, and app/api/og/guide/[slug]/route.tsx has twelve entries with none for this guide.
- How checked: code trace only
- Proposed fix: Add an entry for the slug in the guide image route, then point OG_IMAGE at /api/og/guide/how-ff-beacon-works.
- What the fix could break: If the page is changed before the image entry exists, the image would be a 404. Ship both together.
- Needs database change: no
- Effort: small
- Confidence: high, both files were read

Checked in code with no issue found:
- No public page was found without a title or description of its own.
- Every fixed page card named by the public pages read has an entry in app/api/og/page/[key]/route.tsx. The Brief, Relay, player, rankings, guide, waiver week, start/sit, shared trade, join and Manager Pulse image routes exist as files.
- FAQ structured data on the season, waiver wire, IDP, start/sit, trade calculator, rankings and tool explainer pages uses the same source as the visible questions, or the same named list.
- FAAB calculator: two h1 elements appear in the code, but only one renders at a time (app/tools/faab/faab-form.tsx:225 and :242).

Not checked:
- The 40-page live sample. No public HTML page was read live. The first requests met the bot checkpoint, and no attempt was made to get around it, so every page finding rests on code alone.
- Whether share images render correctly, and whether Discord, X, Slack, iMessage or Facebook can fetch them.
- Full heading order in the served HTML. The h1 source was located by search for the public pages, but h2 and h3 order was not traced page by page.
- Structured data in Google's Rich Results Test or a schema validator.
- Titles and descriptions held in the database: Brief editions and articles, Brief category descriptions, the admin-set trade calculator label, and the exact number of active formats. No database access in this pass.
- League pages, My Beacon and admin pages were not reviewed beyond confirming where league pages point for share images. They are noindex or need a login, per the recon inventory.
