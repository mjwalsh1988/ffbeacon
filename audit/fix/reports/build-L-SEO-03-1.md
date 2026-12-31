Build report: L-SEO-03-1 (2026-12-30)

Per issue
- #1148 built. app/guides/page.tsx: added the faab-settings-by-platform card. app/guides/page.test.ts checks cards match PUBLISHED_GUIDES. Count is now 13.
  Card title: "FAAB and waiver settings"
  Description: "What the waiver settings on Sleeper, Yahoo, ESPN and NFL.com do, and which ones change how your season plays."
  Bullets: "The waiver systems, budgets, minimum bids and when claims process" / "A section for each of the four platforms" / "What you can still change mid-season" / "A commissioner's short list"
- #1576 built. Card bullet: "Nine lessons, each with a key idea, and diagrams for the ones that need them". The only "8 lessons" badge for this guide was on its share picture (app/api/og/guide/[slug]/route.tsx), now "9 lessons". The guide's own chip already said 9.
- #1149 built. New lib/player-indexing.ts holds the 90-day cutoff and isPlayerRanked; used by the sitemap, the player page and the directory. A failed read leaves the page indexable. Defenders stay noindex.
  Check asked for (players with no ranking in the window / total): WR 1577/1792, RB 859/1046, TE 740/848, QB 375/476, K 143/197, DEF 0/32, OL and line codes about 1,500, P 123, LS 108; DL, LB, DB all unranked (already noindex).
  Test changes: sections.test.ts and profile-branch.test.ts updated on purpose for the new rule.
- #1154 built. app/plus/page.tsx follows the example page: noindex while sales are off, last good value or indexable on a failed read, revalidate 3600. app/plus/page.test.ts.
- #1153 built. Published formats: h1 "<format> community fantasy football rankings", description "<format> fantasy football rankings built from every saved Beacon Ranker board in this format, merged head to head into one list. No single board is ever shown." Unpublished text unchanged.
- #1152 built. app/tools/league-pulse/page.tsx and app/tools/free-agent-finder/page.tsx use generateMetadata: with ?username= noindex, follow and no canonical.
- #1150 built. Page-level BreadcrumbList removed from the nine pages; the shared bar's one stands.
- #1151 built. overview-tab.tsx links "See the <format> rankings" to /rankings/<format>. The trail mismatch is settled the other way from the brief's suggestion, because #1574 makes Players a real page: player JSON-LD is now Home > Players > name (every player, defenders too), matching the visible bar. The profile-branch.test.ts trail case was rewritten for this.
- #1574 built. app/players/page.tsx (new), lib/player-directory.ts (paged by range, ordered by id, ranked players of the six positions, held one hour in process), test with 1,500 rows. Breadcrumb "Players" is a link; /players takes the shared JSON-LD (lib/breadcrumbs.ts). Added to the sitemap, the footer Learn column (lib/site.ts, label "Players") and the share card registry (app/api/og/page/[key]/route.tsx). About 700 players.
  Copy: h1 and title "NFL players by position"; "Every ranked quarterback, running back, wide receiver, tight end, kicker and team defense, each linked to a fantasy football profile."; "We could not load the players. Try again in a minute."; "No players are ranked right now."; nav label "Positions"; share card "NFL players" / "by position" / "Every ranked player, each linked to a fantasy football profile." / "Six positions" / "Free" / "Players".
- #509 built. loadRelayFeed returns problem "out_of_range" (PGRST103) or "failed"; the five brief pages pass it to BriefFeed, which hides the report count. "That page does not exist." with "Go to page 1"; "We could not load the reports. Try again in a minute." Test: components/beacon-brief/brief-feed-problem.test.ts.
- #1575 built. app/waiver-wire/[week]/page.tsx permanently redirects "4" or "week-04" to "week-4", keeping pos, format, source. parseWeekSegment unchanged. No page-level redirect test was added.
- Extra llms fix built: lib/llms/llms-txt.ts "Waiver wire pickups, what they cost in FAAB, and how waivers work". build.test.ts did not assert the old text.

Checks
- tsc: only 3 errors, all in lib/signal-scout/route-helpers.test.ts (not mine).
- eslint on changed files: clean.
- vitest: 90 files, 1242 passed, 1 todo; guard, naming and related: 19 files, 134 passed. One earlier run showed 2 league-results snapshot failures from another builder's work in progress; the rerun passed.
- No browser check and no build (not asked).

DATABASE STEP: none.

Noticed, not fixed
- Other guide share pictures' lesson badges were not checked against their guides.

Review fixes
- 1 (#509): lib/relays/load.ts returns "out_of_range" when a later page reads fine with no rows and a count above 0 (join and plain branches). No new visitor-facing text. brief-feed-problem.test.ts covers both branches and an empty view.
- 2 (#1575): new app/waiver-wire/[week]/page-redirect.test.tsx covers "4" and "week-04" redirecting, "week-4" staying, pos/format/source carried, and "9" calling notFound only.
- 3 (#1152): generateMetadata tests added to app/tools/league-pulse/page.test.tsx and app/tools/free-agent-finder/page.test.tsx.
- The new tests exposed no further bug.
- Checks: vitest 17 files, 578 passed, 1 todo; tsc clean; eslint clean.
