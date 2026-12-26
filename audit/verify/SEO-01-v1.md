# SEO-01, verifier 1

Method: code reading, the existing local build files, and 5 plain GET requests to the live site. No database read was made.

### SEO-01-01
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes. generateMetadata at app\players\[slug]\page.tsx:123-130 and the second format check in app\rankings\(board)\[format]\page.tsx:51 and 65 have the same gap.
- Reason: loadPlayerAndContext drops `error` (lib\player-profile.ts:139-154), loadArticle has `if (error || !data) return null` (lib\beacon-brief-feed.ts:564), both relay reads drop `error`, and getActiveFormats returns `data ?? []` inside memoTtl for 60 seconds. Each page then calls notFound(). One thing the reviewer did not mention: lib\supabase\retrying-fetch.ts retries reads on a dropped connection or a 502, 503 or 504, for under 2.5 seconds, so a short blip is absorbed. A longer outage, or an error with another status, still ends in a 404. app\robots.ts:63-66 records a real six hour database outage on 2026-11-27.
- Fix check: safe with this change: do not throw inside getActiveFormats. It has about 40 callers, including the site header, preferences and cron routes. Use a strict read in the rankings layout, and make sure it does not reuse the remembered empty list, which shares the "ref:formats" key. The claim that the other three are local to their pages is not fully right: loadRelayBySlug is also called by app\api\og\relay\[slug]\route.tsx:46, which today falls back to the generic Brief card and would return an error instead, so catch it there. loadArticle is also called from lib\brief-desk\edition-data.ts:177 when no article is passed in.
- Duplicate of: none

### SEO-01-02
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes
- Reason: coreSection destructures only `data` from five reads (sections.ts:343-377), and the waiver wire and Season Pulse block is skipped when clock.season is null (460-473), which is also what a failed projections read gives (clock.ts:70-79 and 92). hasPublishedEditions reads only `count`, so a failure reads as "no editions" (285-290). That drops articles.xml from the index and sets noindex on /brief/editions. The paged reads in the same file throw on purpose, and lib\llms\data.ts:113-133 explains why this pattern is wrong. The retrying fetch lowers the odds but does not remove the case.
- Fix check: safe with this change: do not throw inside resolveSeasonClock, which has more than 20 callers across tools, crons and BEAM. It also gives no sign that a read failed, so the sitemap needs its own checked season read or a new error flag. Catch hasPublishedEditions in components\beacon-brief\brief-feed.tsx:121 so the hub still renders. Keep the exact source text pinned by lib\sitemap\sections.test.ts:20, 125 and 126 (`const slugs = await rankedPlayerSlugs(supabase);`, `newestWeatherQuery(supabase),` and the seasonPulseSitemapUrls call). The dates in sectionLastModified and playersSection ignore errors too, but there a failure only leaves a date out.
- Duplicate of: none

### SEO-01-03
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes (Vercel dashboard, not the repo)
- Reason: Repeated live. /brief/rss.xml, /brief/relays.xml, /llms.txt and the IndexNow key file all answered 429 with an HTML body, and the feed response carried X-Vercel-Mitigated: challenge. /robots.txt answered 200. progress.md:17940 confirms the bypass rule covers only /ads.txt and /robots.txt. Feeds and llms.txt exist to be read by plain programs. Which readers and AI tools Vercel recognizes and lets through is not known, so the size of the effect is unproven.
- Fix check: safe with this change: only the owner can publish it, in the Vercel dashboard. Match exact paths with escaped dots and end anchors, and leave the sitemaps out as the firewall notes ask. The build output lists the feeds and llms files as static with a 15 minute or 1 hour refresh, so extra fetches should rarely reach the database. A bypass also skips the remaining custom rules (network denies, YouBot) for those paths.
- Duplicate of: none

### SEO-01-04
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, though the rss.xml read is at lines 66-76
- Reason: rss.xml\route.ts:66-76 drops `error` and uses `articles ?? []`. loadRecentRelays does the same (lib\relays\load.ts:438-444). With no rows, lastBuildDate becomes the current time in both routes. Subscribers keep items they already have and the feed heals at the next refresh, so Low is right.
- Fix check: safe with this change: throw in the rss.xml route directly. For Relays, do not throw inside loadRecentRelays, because lib\home-content.ts:63 calls it inside the cached home page read and a throw would fail the home page content. Use an option or a separate strict read for the feed route.
- Duplicate of: none. Same cause as SEO-01-02 in different files.

### SEO-01-05
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: A search of lib\llms and lib\tools-catalog.ts finds no waiver wire mention at all. /season and /rankings/idp appear only in llms-full-txt.ts (lines 133, 139 and 264-269). The sitemap lists all three hubs at priority 0.8. The header of llms-txt.ts says the file is a curated map and not a second sitemap, but these are whole sections of the site, so leaving them out does not look deliberate.
- Fix check: safe with this change: add only the three hub links, not the week pages. build.test.ts:273 requires llms.txt to stay under 16,000 bytes with its small test data, and the real file in the local build is already 16,001 bytes, so keep the descriptions short. Each description must be over 20 characters and under the 280 cap, or the truncation test fails. The waiver wire is in the sitemap only when a season is known, so word the link so it is true all year.
- Duplicate of: none

### SEO-01-06
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: next.config.ts has exactly 31 entries whose destination is a /brief/<slug> article. progress.md:14904-14907 records 492 legacy articles archived, 463 redirects and 29 with none. An archived slug goes through lookupLegacyArticleRedirect to a second permanent redirect, or to notFound(). The config already treats this as a defect for three slugs (comments at 418-420, 460 and 495-498). How many of the 31 end in a 404 is not proven.
- Fix check: safe with this change: point an old address straight at /brief/relay/<slug> only when that Relay is published. Where the Relay exists but is hidden, leave the current two-step route. lib\relays\legacy-redirect.ts:18-22 makes the redirect come alive if the owner publishes it, and a permanent redirect to /brief would lose that. Use /brief only where no Relay exists. This needs a read-only database lookup per destination.
- Duplicate of: none

### SEO-01-07
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes. The Brief loading files are in (index), category, player, tag and team under app\brief\(feed).
- Reason: The player page puts its whole body, including the h1 in components\player-profile\player-hero.tsx:113, behind Suspense with a loading card (page.tsx:237-251). All the listed loading.tsx files exist. lib\seo\html-limited-bots.ts:24-29 records the same behavior as measured. It is already known to the project: docs\seo-audit\seo-audit-and-plan.md names it as part of open item A01, so treat it as a known gap.
- Fix check: safe with this change: the name is already in `loaded` before anything streams, so an h1 there would not delay the first response. The h1 sits inside the hero card and names it (labelledBy "player-masthead-title"), and the hero also needs the team row and finishes. Moving it means splitting the hero or awaiting those two reads first. Keep one h1, keep that id, keep notFound() before the boundary, and retest the loading message with a screen reader. Do not add a route loading.tsx for players.
- Duplicate of: none

### SEO-01-08
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, but incomplete. components\site-header.tsx:30 also reads cookies on every page, and its comment at 45-47 says no route is static because of the header controls.
- Reason: The build output marks /contact, /privacy, /terms, /brief/editions and /rankings/idp as dynamic. The local prerender manifest holds only robots, the web manifest, feeds, sitemaps and llms files, with an empty dynamicRoutes list. The comment at app\brief\[slug]\page.tsx:54-67 says articles are prerendered, which is not so. The project already knows this: docs\seo-audit\seo-audit-and-plan.md, item A01, describes the same problem and a fuller plan.
- Fix check: correcting the comments is safe. The larger fix is risky because it is wrong as described: removing the edition cookie read alone would not bring caching back, since the site header, its controls and the bookmark slots also read the request. It needs the wider A01 plan, updated for the edition cookie, as its own project.
- Duplicate of: none

### SEO-01-09
- Verdict: NEEDS OWNER INPUT
- Severity after review: Suggestion
- Location correct: yes
- Reason: The facts are right: app\plus\example\page.tsx sets a canonical and no robots rule, and /plus/example is not in sections.ts, neither as a listed URL nor in the "deliberately not listed" note. An indexable page missing from a sitemap is not an error in itself, and the page is linked from /plus (components\membership\plus-page-view.tsx:43). Which way to go is a product choice. The question: should people be able to find the made-up example Game Plan through Google, or should it be reached only from the Beacon Plus page?
- Fix check: safe with this change: if it is listed, lib\sitemap\sections.test.ts:56 must be updated by intent, because it expects membershipSitemapUrls(true) to return only the /plus URL. If it is hidden from search, add robots index false, follow true to the page and one line to the note in sections.ts. No test found pins the page's robots setting.
- Duplicate of: none

## Not checked
- The database: how many of the 31 redirects in SEO-01-06 end in a published Relay, a hidden one or none. A read was outside the methods this brief names.
- Live HTML, canonical tags, robots tags and cache headers. The bot check answers 429 to plain requests.
- Whether named feed readers, AI tools or the IndexNow service pass the bot check.
- Real behavior during a database outage. SEO-01-01, 02 and 04 are confirmed from code only.
- The exact size of llms.txt under the test data, because no test was run.
