Covered: internal links, orphan pages, redirects, thin and duplicate pages, pagination and breadcrumbs, by code trace of every public page, the menus, the footer, the sitemap builder and robots.txt; live checks were limited to robots.txt and the www redirect because the site's bot protection answered every other request with a challenge (see Not checked).

Overall: no Critical or High issue was found. No link written directly in the code points at a missing page or at a retired address, and every section link between guides that was checked has a matching target. News archive pages (tag, team, player, category) and page 2 onward of the news feed are already kept out of search on purpose.

### SEO-03-01
- Category: SEO
- Severity: Medium
- Title: The Guides page leaves out one of the 13 guides
- What is wrong: The Guides page is meant to list every guide, but it shows 12 cards. The guide to FAAB and waiver settings on Sleeper, Yahoo and ESPN is missing. The page's own figure says 12 guides while the footer link on every page says "All 13 guides", so a reader who follows that link cannot find the last one. Search engines also get a 12-item list from this page.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\guides\page.tsx:144-301 (the hand-written list), :97 and :125 (the count), :66 (the list for search engines); lib\guides\published.ts:156 (the missing guide) and :264 (the footer label). URL /guides
- Evidence: The page list has 12 href entries (lines 148 to 291) and none is /guides/faab-settings-by-platform. PUBLISHED_GUIDES has 13 entries. The comment at lib\guides\published.ts:251 says every guide is linked from /guides, which is not true today. The missing guide is still in the Guides menu, the sitemap and links from four other pages, so it is not an orphan.
- How checked: code trace only
- Proposed fix: Add a card for faab-settings-by-platform to GUIDES, and add a small test that the slugs on the page match PUBLISHED_GUIDES.
- What the fix could break: Very little. The page gets one more card and both counts become 13.
- Needs database change: no
- Effort: small
- Confidence: high, because both lists were read in full

### SEO-03-02
- Category: SEO
- Severity: Medium
- Title: Player pages with no ranking or value are still open to search engines
- What is wrong: The sitemap lists only players with a current ranking, because other profiles have little on them. The player page itself blocks search engines only for individual defenders. Every other unranked player, including offensive linemen, punters, long snappers and retired players, can still be indexed under a title that promises "Fantasy Football Stats, Trade Value, News". News cards link to any player they mention, so crawlers can reach these thin pages.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\players\[slug]\page.tsx:180 and :186 (the rule), :148 (the title); lib\sitemap\sections.ts:537-540 (the sitemap rule and its reason); lib\sync-sleeper-players.ts:26-30 (which positions are stored); components\relays\relay-card.tsx:112 (the links). URL /players/[slug]
- Evidence: "const indexable = !defender" is the only test, and isDefender (lib\site.ts:671) covers only DL, LB and DB. The sitemap comment gives about 10,000 retired or practice squad rows; that figure is from the comment and was not counted.
- How checked: code trace only
- Proposed fix: Mark a profile noindex (links still followed) when the player has no ranking inside the same 90-day window the sitemap uses, sharing one rule between the two files. A softer first step is to do it only for positions outside QB, RB, WR, TE, K and DEF.
- What the fix could break: A rookie or newly signed player with no ranking yet would stay out of search until he is ranked. A failed ranking read must never be treated as "not ranked", or good pages could drop out of search.
- Needs database change: no
- Effort: small
- Confidence: high on the rule in the code, medium on how many such pages search engines have found

### SEO-03-03
- Category: SEO
- Severity: Low
- Title: Nine page types send search engines two breadcrumb trails
- What is wrong: A breadcrumb trail tells search engines where a page sits on the site. The shared page frame sends one, and these pages also send their own, so search engines get two. On three of them the two trails use different capital letters for the same page. The code's own rule is that a page should never carry two competing trails. Visitors see only one trail, so this affects search results only.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\breadcrumbs.ts:178 (the list of exceptions); components\app-shell\app-shell.tsx:67. Pages with their own copy: app\season\page.tsx:292, app\season\leaders\page.tsx:187, app\season\stats\page.tsx:164, app\season\weather\page.tsx:233, app\season\[week]\page.tsx:187, app\waiver-wire\page.tsx:591, app\waiver-wire\[week]\page.tsx:394, app\rankings\idp\page.tsx:249, app\tools\free-agent-finder\page.tsx:260
- Evidence: OWN_JSON_LD holds only "/brief", "/guides" and "/players". The leaders, stats and weather pages name themselves "Fantasy leaders", "Season stat leaders" and "Game day weather" while the shared trail says "Fantasy Leaders", "Season Stat Leaders" and "Game Day Weather" (lib\breadcrumbs.ts:85-87).
- How checked: code trace only
- Proposed fix: Remove the page-level breadcrumb block from these nine pages and let the shared one stand. This is safer than growing the exception list, because /rankings and /tools have other pages that depend on the shared trail.
- What the fix could break: Little. Any test that expects the page-level block would need a look, and one page of each type should be checked in a structured data tester afterward.
- Needs database change: no
- Effort: small
- Confidence: high, because both sources of the trail were read; the served page itself could not be fetched

### SEO-03-04
- Category: SEO
- Severity: Low
- Title: Player pages show one trail to readers and another to search engines, with no way back to the rankings
- What is wrong: On a player page the visible trail reads Players, then the name, and "Players" is plain text because no players page exists. Search engines are told the trail is Home, Rankings, name. The overview of a player who is not a defender also has no link to the rankings board his rank comes from, so a reader has to go back to the main menu. Hundreds of the site's best pages therefore pass no direct link to the format boards.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\breadcrumbs.ts:68 and :103 (visible trail); app\players\[slug]\page.tsx:341-355 (search engine trail); components\player-profile\overview-tab.tsx:215-227 (the links under the summary). URL /players/[slug]
- Evidence: "/players" is in NON_NAVIGABLE. A search of components\player-profile found links to /rankings/idp and /rankings/community only, and none to /rankings/[format]. The community link shows only when that board has published.
- How checked: code trace only
- Proposed fix: Add one link beside the rank summary to the board for the format on screen, for example "See the Dynasty Superflex PPR rankings". Make the visible trail say Rankings with a link for players who are not defenders, to match what search engines are told.
- What the fix could break: The visible trail is worked out from the address alone, so it needs the page to say whether the player is a defender. The link by itself carries no real risk.
- Needs database change: no
- Effort: small
- Confidence: high, because all profile components were searched for ranking links

### SEO-03-05
- Category: SEO
- Severity: Low
- Title: 31 old news addresses are set to redirect to other old addresses
- What is wrong: When duplicate news articles were merged, each old address was pointed at the article that was kept. Those kept articles were later archived too, and most now redirect again to a short report. A reader or search engine following an old link goes through two redirects, or lands on a missing page if the archived article had no report to point at.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\next.config.ts:270-458; app\brief\[slug]\page.tsx:308-313 (the second redirect)
- Evidence: 31 redirect entries point at a /brief/ article address, covering 15 different targets. progress.md:14906 records that 492 published articles were archived, 463 with a redirect and 29 without. An earlier review (docs\completed\beacon-brief\reviews\seo-pass-2.md:219) found the same two hops and chose to leave them. The comment at next.config.ts:495-498 shows one entry was already shortened for this reason.
- How checked: code trace only
- Proposed fix: Point each of the 31 entries straight at its final report address, taken once from the saved redirect table. Point any target with no report at /brief, as was done for two others.
- What the fix could break: A mistyped target would turn a working redirect into a missing page, so check each one after the change. If a report is later withdrawn its entry would need an update.
- Needs database change: no
- Effort: small
- Confidence: medium, because the code and records agree but the live redirects could not be followed

### SEO-03-06
- Category: SEO
- Severity: Low
- Title: A person's league list opened by link can be indexed by search engines
- What is wrong: League Pulse can be opened with a Sleeper username in the address, and it then lists that person's leagues without a sign-in. Nothing on that version tells search engines to stay away. It only names the plain page as the preferred address, which search engines may ignore. If someone posts such a link in public, the page with their username and league names could appear in search, and each crawl also asks Sleeper for data.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\tools\league-pulse\page.tsx:57-67 (the same settings for every address), :183-242 (the lookup). URL /tools/league-pulse?username=
- Evidence: The page exports fixed metadata with a canonical address and no robots rule. By contrast, league pages and Manager Pulse reports are noindex (app\tools\manager-pulse\[handle]\page.tsx:98).
- How checked: code trace only
- Proposed fix: Turn the fixed metadata into a function that returns noindex when a username is in the address, and leave the plain page as it is.
- What the fix could break: If the condition were wrong, the main League Pulse page could drop out of search. Cover both cases with a test.
- Needs database change: no
- Effort: small
- Confidence: high that the noindex is absent, low that such an address is in search today, because the index was not checked

### SEO-03-07
- Category: General bugs
- Severity: Low
- Title: A news page number that is too high says there are no reports at all
- What is wrong: Opening the news feed with a page number past the end, for example from an old bookmark or after a filter shrinks the list, shows "Nothing here yet" and "No reports yet". That is untrue, because the reports exist on earlier pages. The same words appear when the database read fails. The page also answers as a normal page, not a missing one, so a crawler can request endless empty pages.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\relays\load.ts:337-343; components\beacon-brief\brief-feed.tsx:229-231 and :241-253; lib\relays\feed-params.ts:66-77. URL /brief?page=9999
- Evidence: Page numbers up to 10,000 are accepted. A range past the last row comes back from the database as an error, and the loader turns any error into an empty list with a total of 0. These pages are already noindex, so the search effect is small.
- How checked: code trace only
- Proposed fix: When the page number is above 1 and nothing comes back, show "That page does not exist" with a link to page 1. Keep a failed read separate, with words that ask the reader to try again.
- What the fix could break: Little. The four filter pages share this component, so check each of them.
- Needs database change: no
- Effort: small
- Confidence: medium, because the code path is clear but the live page could not be opened

### SEO-03-08
- Category: SEO
- Severity: Low
- Title: Every community rankings format has the same heading and description
- What is wrong: Once a format's community board is published, it becomes its own page in search. Only the browser title names the format. The main heading and the search description are the same words for every format, so the pages look like copies of each other to a search engine. A screen reader user who jumps to the main heading also does not hear which format is open.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\rankings\community\page.tsx:118-119 and :135 (description), :194 (heading); lib\sitemap\sections.ts:161-172 (each format listed). URL /rankings/community?format=
- Evidence: The heading is the fixed text "Community fantasy football rankings" and the description is one fixed sentence. The title at :130-132 does include the format.
- How checked: code trace only
- Proposed fix: Put the format's name in the heading and the description when the board is published, using the same wording helper the main rankings pages use.
- What the fix could break: Nothing expected beyond a test that checks the exact heading.
- Needs database change: no
- Effort: small
- Confidence: high on the code; how many formats are published today was not checked

### SEO-03-09
- Category: SEO
- Severity: Low
- Title: The Beacon Plus page can be indexed while sales are switched off
- What is wrong: The site leaves the Beacon Plus sales page out of the sitemap while memberships are not on sale, but the page itself does not tell search engines to skip it. In that state it tells visitors "Beacon Plus is not on sale yet". Other pages that are not ready, such as the editions list and the community rankings, do mark themselves. The example Game Plan page is in the same position and is never in the sitemap.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\plus\page.tsx:10-20; app\plus\example\page.tsx:13-18; lib\sitemap\sections.ts:63-64 and :148; lib\membership\plus-page.ts:91. URLs /plus and /plus/example
- Evidence: Neither page sets a robots rule. The sales switch is off by default in code (lib\membership\default-settings.ts:46). The live value was not read, so this matters only if sales are off now or are switched off later.
- How checked: code trace only
- Proposed fix: Have /plus read the same sales switch the sitemap uses and set noindex while it is off. If the owner wants the page found before launch, list it in the sitemap instead, so the two agree.
- What the fix could break: If left on noindex by mistake after launch, the sales page would not appear in search. Tie it to the same switch so it flips by itself.
- Needs database change: no
- Effort: small
- Confidence: medium, because the code is clear but the live switch was not checked

### SEO-03-10
- Category: SEO
- Severity: Suggestion
- Title: There is no page that lists all players
- What is wrong: The address /players is a missing page, although every player address starts with it and the visible trail names it. A reader who shortens the address, or expects a list by team or position, finds nothing. Players outside the main boards are found only through search, position filters or news cards.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\breadcrumbs.ts:103; lib\sitemap\sections.ts:40-41; lib\rankings-board.ts:62 (the 500-row limit on the all-positions board). URL /players
- Evidence: No page file exists for /players, and the sitemap comment says it is a 404.
- How checked: code trace only
- Proposed fix: Add a simple directory of ranked players grouped by team or position with plain links, then make "Players" in the trail a link. A smaller step is to redirect /players to /rankings.
- What the fix could break: A new page with only a long list of names would itself be thin, so it needs useful grouping. A redirect is low risk.
- Needs database change: no
- Effort: medium
- Confidence: high that the page is missing, medium on how much search traffic it would bring

### SEO-03-11
- Category: SEO
- Severity: Suggestion
- Title: Each weekly waiver page opens at more than one address
- What is wrong: The week 4 waiver page also opens at /waiver-wire/4 and /waiver-wire/week-04. The page does name the right address for search engines, so this is not a ranking problem today. It does mean a shared or guessed address never settles on one form.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\waiver-wire\weeks.ts:44; app\waiver-wire\[week]\page.tsx:249-261. URL /waiver-wire/[week]
- Evidence: The pattern accepts an optional "week-" and one or two digits, and the page has no redirect. The canonical address at page.tsx:142 is correct. Season Pulse accepts only the "week-4" form (audit\recon\pages-and-auth.md:372).
- How checked: code trace only
- Proposed fix: When the address is valid but not in the "week-4" form, send a permanent redirect to that form.
- What the fix could break: A wrong comparison could cause a redirect loop, so test both forms. Other callers of the parser should keep accepting a plain number.
- Needs database change: no
- Effort: small
- Confidence: high, because the pattern and the page were both read

### SEO-03-12
- Category: SEO
- Severity: Suggestion
- Title: The Guides page says the FAAB guide has eight lessons, but it has nine
- What is wrong: The card for the FAAB strategy guide says "Eight lessons". The guide has nine, and the waiver wire page correctly says nine. It is a small mismatch, but it undersells the lesson on chopped leagues that was added later.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\guides\page.tsx:191; app\guides\faab-strategy\page.tsx:522-570; app\waiver-wire\page.tsx:673. URL /guides
- Evidence: The guide's lesson list has nine entries, and lib\guides\published.ts:97 records the ninth being added.
- How checked: code trace only
- Proposed fix: Change "Eight" to "Nine" on the card.
- What the fix could break: Nothing.
- Needs database change: no
- Effort: small
- Confidence: high, because the lessons were counted

### SEO-03-13
- Category: SEO
- Severity: Suggestion
- Title: The oldest style of web address takes two redirects
- What is wrong: An address typed or linked as http://www.ffbeacon.com goes through two redirects before the page loads. One would do. The delay is small and few links use this form.
- Location: Domain settings in the Vercel dashboard, not in the code. The step is described at C:\Users\mjwal\OneDrive\Desktop\ffbeacon\docs\seo-audit\seo-audit-and-plan.md:979
- Evidence: A request for http://www.ffbeacon.com/robots.txt was redirected twice and ended at https://ffbeacon.com/robots.txt with status 200. The https www address answers 301 straight to the main address.
- How checked: live GET request
- Proposed fix: None needed unless the domain settings are being changed for another reason. The move from http to https usually happens before any site rule runs, so it may not be possible to combine the two.
- What the fix could break: A wrong domain setting could take the site offline, which outweighs the gain.
- Needs database change: no
- Effort: small
- Confidence: high, because it was measured on robots.txt; other paths were not tested

## Not checked

- Live pages. Vercel's bot protection answered with status 429 and a browser check on all 39 addresses tried and on one repeat, sitemaps included. It is a deliberate setting, so no attempt was made to get around it. Only robots.txt was readable. Request total: about 45, including the www checks. No league address was requested.
- Because of that, no live status was confirmed for links from the home page, hubs, footer, sitemaps or inner pages. The broken link result above comes from comparing links written in the code with the page files and redirect rules.
- Whether Googlebot and Bingbot are let through the bot protection. The owner's notes say Google is allowed as a verified bot; this pass could not confirm it. Search Console would show it.
- Links stored in the database: article and edition text, admin-edited copy, and saved redirects.
- Actual counts: indexed pages, unranked player pages, very small tag or team feeds, published community boards, published editions, and players beyond the 500-row board limit.
- The live sales switch for Beacon Plus and the five home and league layout switches.
- Word counts and near-duplicate text between rankings formats and between weekly pages. Their titles, headings and descriptions differ by design in the code.
- Links to section targets that are built at run time in the glossary were matched to term names in the code, not to a rendered page.
- Links to other websites.
