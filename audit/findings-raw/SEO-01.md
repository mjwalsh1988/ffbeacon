Covered: technical SEO, mostly by code trace (robots, the sitemap index and its three files, canonicals, noindex, redirects, 404 handling, llms files, RSS feeds, server-rendered content), plus 18 plain GET or HEAD requests to the live site. Vercel's bot check answered 429 to every live page and feed I asked for except robots.txt and ads.txt, so page-level results below are from code and are marked that way.

### SEO-01-01
- Category: SEO
- Severity: Medium
- Title: A database failure makes real player pages, rankings and articles say "not found"
- What is wrong: When the database does not answer, several public pages treat the failure as "this page does not exist" and return a 404. A visitor is told a real player or article is missing. A search engine that crawls during an outage is told the page is gone, when it should hear "try again later", and can drop it from results until it is crawled again.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\player-profile.ts:139-154 with app\players\[slug]\page.tsx:222-231 (/players/[slug]); lib\source.ts:62-73 with app\rankings\(board)\[format]\layout.tsx:26-27 (/rankings/[format]); lib\beacon-brief-feed.ts:555-564 with app\brief\[slug]\page.tsx:304-314 (/brief/[slug]); lib\relays\load.ts:351-353 and 363-369 with app\brief\relay\[slug]\page.tsx:69-95 (/brief/relay/[slug], which is noindex)
- Evidence: The player read destructures only `data` and returns null when it is empty, and the page then calls notFound(). loadArticle has `if (error || !data) return null`. getActiveFormats returns `data ?? []` and ignores the error, and the layout calls notFound() when the slug is not in that list. That empty list is also kept in memory for 60 seconds (REF_TTL_MS, lib\source.ts:10), so one failed read can turn every format board into a 404 on that server for a minute.
- How checked: code trace only
- Proposed fix: In these four reads, throw when `error` is set and keep notFound() for a read that succeeded and found nothing. A thrown error gives a 500, which crawlers retry. In getActiveFormats the throw also stops the bad list being remembered, because memoTtl deletes a rejected entry.
- What the fix could break: getActiveFormats is shared with the site header and many pages, so a throw there could turn a page that now degrades quietly into an error page. Safer to throw only in the rankings layout, or to add a strict version for it. The other three are local to their pages.
- Needs database change: no
- Effort: small
- Confidence: high, the missing error checks are plain in the code; no outage was reproduced

### SEO-01-02
- Category: SEO
- Severity: Medium
- Title: A failed database read can silently remove pages from the sitemap
- What is wrong: The sitemap tells search engines which pages exist. Several of its reads ignore errors, so a brief database failure publishes a shorter sitemap with no warning, and that copy is reused for an hour. The rankings boards, the waiver wire, Season Pulse or the Brief editions file can drop out. The same mistake can briefly tell search engines not to index the editions page.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\sitemap\sections.ts:343-377 (core reads), 460-473 (season clock), 277-291 (hasPublishedEditions); lib\start-sit\clock.ts:72-95; app\sitemap.xml\route.ts:36-39; app\brief\editions\page.tsx:40-57. URLs: /sitemap.xml, /sitemaps/core.xml, /brief/editions
- Evidence: coreSection destructures only `data` from five reads and then loops over `rankingFormats ?? []`. resolveSeasonClock returns season null on a failed read, and the whole waiver wire and Season Pulse block is skipped when season is null. hasPublishedEditions reads only `count` and returns `(count ?? 0) > 0`, so a failure means "no editions", which removes articles.xml from the index and sets noindex on /brief/editions. The answer is kept for 60 seconds. The paged reads in the same file already throw on failure, on purpose (comments at 252-253 and 310-311).
- How checked: code trace only
- Proposed fix: Check `error` on these reads and throw, as the paged reads and lib\llms\data.ts:123-133 already do. In the sitemap, throw when the season read itself failed, and keep the skip for a season that is truly absent.
- What the fix could break: These routes regenerate in the background, so a throw should leave the last good copy in place. A failure during a deploy build would fail the build. hasPublishedEditions is also called by the /brief hub, so a throw there needs catching or the hub would show an error page.
- Needs database change: no
- Effort: small
- Confidence: high, the ignored errors are visible; how often it has happened is unknown

### SEO-01-03
- Category: SEO
- Severity: Medium
- Title: News feeds and the AI guide file are blocked by the bot check
- What is wrong: The site publishes RSS feeds for feed readers and an llms.txt file for AI tools. Both are read by programs, and Vercel's bot check answers a plain program with a "verifying your browser" page. A feed reader or AI tool that Vercel does not recognize gets that page in place of the content, so a subscription would fail. Google is not the concern here: the owner's firewall notes say it passes as a verified bot.
- Location: Vercel Firewall settings (not in the repo). URLs: /brief/rss.xml, /llms.txt, /sitemap.xml, and the IndexNow key file in C:\Users\mjwal\OneDrive\Desktop\ffbeacon\public. The feeds are advertised to readers at app\brief\(feed)\(index)\page.tsx:57-60
- Evidence: Live GETs with curl's default identity returned 429 with header `x-vercel-mitigated: challenge` and an HTML body for /brief/rss.xml, /llms.txt, /sitemap.xml, / and /about. A HEAD request for the IndexNow key file got the same. /robots.txt and /ads.txt returned 200; the firewall notes record a bypass rule for those two only. No attempt was made to get past the check.
- How checked: live GET request
- Proposed fix: Extend the existing ads.txt and robots.txt bypass rule to /brief/rss.xml, /brief/relays.xml, /llms.txt, /llms-full.txt and the IndexNow key file. Leave the sitemaps as they are: the notes say they were left out on purpose.
- What the fix could break: Scrapers could fetch those files freely. The build output lists all four feed and llms files as static with a 15 minute or 1 hour refresh, so extra requests should rarely reach the database. A pattern that is too wide would weaken protection for other pages, so match exact paths.
- Needs database change: no
- Effort: small
- Confidence: high that a plain client is blocked; medium on impact, because which feed readers Vercel recognizes was not tested

### SEO-01-04
- Category: SEO
- Severity: Low
- Title: A failed read publishes an empty news feed for up to an hour
- What is wrong: Both RSS feeds ignore database errors. If the read fails while a feed is being refreshed, subscribers get a valid feed with no stories in it. The editions feed keeps that empty copy for an hour and the reports feed for 15 minutes.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\brief\rss.xml\route.ts:33 and 66-80 (/brief/rss.xml); lib\relays\load.ts:437-445 with app\brief\relays.xml\route.ts:15 and 28-32 (/brief/relays.xml)
- Evidence: rss.xml reads `const { data: articles }` and uses `articles ?? []`. loadRecentRelays reads only `data` and uses `data ?? []`. With no rows, lastBuildDate falls back to the current time, so the empty feed also looks fresh.
- How checked: code trace only
- Proposed fix: Throw on `error` in both feed routes so the last good copy stays in place. For Relays, do the check in the feed route or behind an option, because loadRecentRelays may have other callers.
- What the fix could break: A failure during a deploy build would fail the build. Throwing inside loadRecentRelays itself could break any other page that calls it.
- Needs database change: no
- Effort: small
- Confidence: high, clear in the code

### SEO-01-05
- Category: SEO
- Severity: Low
- Title: The short AI guide leaves out the waiver wire, Season Pulse and defender rankings
- What is wrong: The llms.txt file is the short map AI tools read to learn what the site has. It lists tools, format rankings, guides, the Brief and games, but not the weekly waiver wire pages, the Season Pulse pages or the defender rankings. An assistant using that map would not learn that those pages exist. The longer file covers Season Pulse and defender rankings but not the waiver wire pages.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\llms\llms-txt.ts:116-285 (/llms.txt); lib\llms\llms-full-txt.ts:131-134 and 263-270 (/llms-full.txt)
- Evidence: llms-txt.ts has no link to /waiver-wire, /season or /rankings/idp, and none of them is in lib\tools-catalog.ts, which supplies its tools list. A search of lib\llms for "waiver-wire" and "waiver wire" found nothing. The sitemap gives /waiver-wire, /season and /rankings/idp priority 0.8 (lib\sitemap\sections.ts:111, 213, 462).
- How checked: code trace only
- Proposed fix: Add three links to llms.txt (waiver wire, Season Pulse, defender rankings) and a short waiver wire section to the full file.
- What the fix could break: Very little. lib\llms\build.test.ts and crawlability.test.ts check these files and may need the new links to meet their rules.
- Needs database change: no
- Effort: small
- Confidence: high, read directly from the file builders

### SEO-01-06
- Category: SEO
- Severity: Low
- Title: 31 old article links redirect to articles that have since been archived
- What is wrong: Old duplicate news articles redirect to the article that replaced them. Those replacements were later archived too, so a visitor is sent on a second time to the short report, or reaches "not found" if there is no published report behind it. Extra hops are slower, and a redirect ending in a missing page is a dead end.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\next.config.ts:270-458 (old /brief/... addresses); second hop at app\brief\[slug]\page.tsx:307-313
- Evidence: 31 entries point at a /brief/<slug> article. progress.md (task BD-T024c) records that all 492 published legacy articles were archived on 2026-09-17, that 463 got a redirect to a Relay, and that 29 have none and answer 404. lib\relays\legacy-redirect.ts:16-18 adds that 42 rows point at a hidden Relay, which also gives a 404. The config already corrected this for three slugs, with comments saying why (lines 418-420, 460 and 494-498).
- How checked: code trace only
- Proposed fix: Look up each distinct destination in legacy_article_redirects, point the old address straight at its published Relay, and use /brief where none exists.
- What the fix could break: A mistyped slug would send readers to the wrong report. If a Relay is later hidden, a hard-coded redirect would lead to a 404, while the current two-step route checks first.
- Needs database change: no
- Effort: small
- Confidence: medium, the second hop follows from code and the project record; the final target of each slug was not checked

### SEO-01-07
- Category: SEO
- Severity: Low
- Title: Without JavaScript, player pages and many others show only a loading message
- What is wrong: Player profiles, format rankings, the Brief feed, eight tool pages and the three games first send a loading message, and a script then swaps in the real content. If scripts fail or are off, the visitor is left on the loading message. The content is still in the page source, and Google runs scripts, but simpler crawlers may see the loading text first and the content out of order.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\players\[slug]\page.tsx:237-251 (/players/[slug]); loading.tsx files in app\rankings\(board)\[format], app\brief\(feed), app\games\long-shot, signal-scout and would-you-rather, and under app\tools: custom-rankings, faab, free-agent-finder, league-pulse, manager-pulse, on-the-clock, who-should-i-start and manager-pulse\[handle]
- Evidence: The player page wraps its whole body in a Suspense boundary with a loading card. lib\seo\html-limited-bots.ts:21-29 records the owner's own measurement: on a route with a loading file the loading line comes first and the h1 arrives later "in a hidden block a script moves into place", and the crawler list does not change that. The waiver wire, Season Pulse and guide pages have no route loading file.
- How checked: code trace only
- Proposed fix: For player pages, move the name, h1 and key facts above the Suspense boundary so they are sent first, and leave the slow sections behind it. Treat the other routes as optional.
- What the fix could break: The first response would wait for any data the heading needs. Loading announcements for screen readers would change and need retesting. The boundary was placed to keep correct 404s, so that order must stay.
- Needs database change: no
- Effort: medium
- Confidence: medium, the structure is clear and was measured by the project earlier, but live HTML could not be fetched

### SEO-01-08
- Category: SEO
- Severity: Low
- Title: Articles and policy pages are meant to be cached but are built on every visit
- What is wrong: Brief editions and several fixed pages are written to be prepared in advance and served from a fast cache. The site-wide layout reads a cookie for the day or night look, which turns that off. Visitors and crawlers wait for a fresh build of the page each time, and the code comments say the opposite.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\layout.tsx:160-162 and 182 with lib\edition-server.ts:10-13; affected settings at app\brief\[slug]\page.tsx:53-79, app\brief\editions\page.tsx:37, app\contact\page.tsx:48, app\privacy\page.tsx:15, app\terms\page.tsx:19, app\rankings\idp\page.tsx:35
- Evidence: audit\recon\baseline-build-output.txt marks /brief/editions, /contact, /privacy, /terms and /rankings/idp as dynamic. It marks /brief/[slug] as prerendered with 15 paths, but the prerender manifest in the local .next folder lists no /brief/ article page and has an empty dynamicRoutes list.
- How checked: code trace only
- Proposed fix: At minimum correct the comments. To get the caching back, set the edition without a server cookie read, for example with a small script that runs before first paint.
- What the fix could break: The larger fix touches every page. It could cause a flash of the wrong edition and would leave readers without JavaScript on the night edition. It would also expose any other per-visitor read on these pages, so it needs its own project and testing.
- Needs database change: no
- Effort: large
- Confidence: medium, the build files agree with the code, but live cache headers could not be read

### SEO-01-09
- Category: SEO
- Severity: Suggestion
- Title: The example Game Plan page is open to search but missing from the sitemap
- What is wrong: The page showing a made-up example team can be indexed by search engines, but the sitemap does not list it, and it is not in the sitemap's written list of pages left out on purpose. It should be one or the other, so search engines get a clear signal.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\plus\example\page.tsx:13-18 (/plus/example); lib\sitemap\sections.ts:39-67 and 147-150
- Evidence: The page sets a canonical and no robots rule, so it is indexable. membershipSitemapUrls returns only /plus, and /plus/example appears nowhere in sections.ts.
- How checked: code trace only
- Proposed fix: Either list it beside /plus while memberships are on sale, or mark it noindex, follow and add it to the "deliberately not listed" note.
- What the fix could break: Almost nothing. A sitemap test may expect a fixed list.
- Needs database change: no
- Effort: small
- Confidence: high, read directly from both files

## Not checked

- Live status codes, canonical tags, robots tags, X-Robots-Tag headers, page HTML and cache headers for any page. Every page request got the Vercel bot check (429). I did not change the request identity to get past it.
- Live contents of the sitemap index, the three sitemap files, both llms files and both RSS feeds: actual URLs, lastmod values, and whether any listed URL redirects or is noindex. Only the code that builds them was reviewed.
- Whether Googlebot, Bingbot and feed readers really pass the bot check. That needs Search Console or the Vercel firewall log.
- Whether https://www.ffbeacon.com redirects to https://ffbeacon.com. Live, http://ffbeacon.com/about gives a 308 to https on the same host, and http://www.ffbeacon.com/about gives a 308 to https://www.ffbeacon.com/about. The next step was hidden by the bot check.
- Trailing slash redirects and the old-path redirects in next.config.ts, live.
- Live 404 status for made-up addresses. In code, the checks for unknown players, formats, Brief categories, Brief teams and Brief players all run before the loading screen, which should give a real 404.
- 5xx responses on bad parameters, live. In code, the Brief feed parameters, tag decoding, week segments and trade review ids are validated before use. Other routes were not traced for this.
- Which archived article slugs behind SEO-01-06 now end in a 404 (needs a database read).
- Whether memberships are on sale now, which decides whether /plus is in the live sitemap.
- League pages were not requested. Their robots.txt block and noindex tags were read in code only; app\robots.ts:63-75 records why both exist.
