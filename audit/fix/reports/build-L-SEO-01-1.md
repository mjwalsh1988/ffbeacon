Build report: L-SEO-01-1 (#1138, #1141, #1571, #1139, #1140)

#1138 A failed read publishes an empty news feed: ALREADY FIXED (commit 2ba18b5f), no change.
- app/brief/rss.xml/route.ts:76-77 throws on a read error.
- app/brief/relays.xml/route.ts:30-34 passes onError to loadRecentRelays and throws. loadRecentRelays (lib/relays/load.ts:459-472) does not throw itself, so lib/home-content.ts is unaffected.
- lib/sitemap/read-failures.test.ts covers both feeds.

#1141 Player pages show only a loading message without JavaScript: BUILT.
- app/players/[slug]/page.tsx: removed the Suspense boundary and SectionLoadingCard around PlayerPageBody. The masthead (h1, position, team, status, last 3 finishes) is now sent in place. The tab section keeps its own boundary. notFound() still runs first. No loading.tsx added. One h1, same id.
- Test added in profile-branch.test.ts (one Suspense only, below the hero, notFound before the body).
- Tradeoffs: the first response now waits for the team row and positional finishes reads. The "Loading this player page." message no longer exists, so arriving from another page keeps the old page on screen until those two reads finish.
- The other routes in the brief (rankings, Brief feed, tools, games) were optional and are unchanged.
- Not checked in a browser or with a screen reader.

#1571 Example Game Plan page: BUILT per owner note.
- app/plus/example/page.tsx: static metadata became generateMetadata. noindex, follow while sales are off; indexable while on. revalidate = 3600. A failed settings read keeps the last value read, or leaves the page indexable.
- lib/sitemap/sections.ts: membershipSitemapUrls lists /plus and /plus/example (priority 0.4) while on sale. The "deliberately not listed" note is updated.
- Tests: new app/plus/example/page.test.ts (4 cases); sections.test.ts expectation updated by intent.

#1139 Short AI guide: BUILT.
- lib/llms/llms-txt.ts: three hub links.
- lib/llms/llms-full-txt.ts: new "Waiver wire" section.
- Test added in lib/llms/build.test.ts. The under-16,000-byte test still passes with test data (the real file was already just over 16,000 and grows by about 350 bytes).

New visitor-facing text, exact:
- "Waiver wire": "Weekly pickups with FAAB bids, and how waivers work"
- "Season Pulse": "NFL season leaders, usage, defense matchups and weather"
- "Defender rankings": "IDP players ranked by projected rest-of-season points"
- llms-full.txt heading "Waiver wire": "Weekly waiver wire pickups, each with a FAAB bid as a percentage of budget priced from real claims, and how waivers and priority work. In season each week's board has its own page at /waiver-wire/week-N. In the offseason the main page looks back at last season's best pickups."

#1140 31 old article links: BUILT.
- Read-only lookup: all 15 distinct destinations are archived articles with a published Relay in legacy_article_redirects. All 31 entries in next.config.ts now point straight at /brief/relay/<slug>. None needed /brief or the two-step route. A comment was added.
- New lib/seo/redirects.test.ts: no redirect targets a /brief/<article> address, and none lands on another redirect.
- A Relay the owner later hides would make its entries 404 (the brief's stated risk).

DATABASE STEP: none.

Checks
- vitest (lib/llms, lib/sitemap, lib/seo, app/plus, app/players, lib/page*, components/player-profile): 21 files, 186 tests passed.
- eslint on the changed files: clean.
- tsc: the only errors are in lib/would-you-rather/pool.ts (another builder's file).

Noticed, not fixed
- app/plus/page.tsx sets no robots rule, so /plus is indexable while sales are off, although the owner note describes it as the model for noindex.
