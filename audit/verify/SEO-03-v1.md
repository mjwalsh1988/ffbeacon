Verifier: independent check of audit\findings-raw\SEO-03.md. Method: code reading, plus three plain GET requests to the live site.

### SEO-03-01
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The hand-written GUIDES list in app/guides/page.tsx:144-301 has 12 entries and none is /guides/faab-settings-by-platform, while PUBLISHED_GUIDES has 13 and the footer label at lib/guides/published.ts:264 is built from that count. The masthead figure and the search engine list both use the 12-item array. Severity is lowered because the missing guide is still in the Guides menu on every page (lib/nav-tree.ts:206), in the sitemap, and linked from four pages, so readers and crawlers can reach it.
- Fix check: safe as proposed. No existing test pins the list or the number 12. GUIDES is not exported, and a Next.js page file may only export allowed names, so the new test must read the source text, or the list must move to its own file first. lib/breadcrumbs.ts:45-57 also has no written label for this guide (it falls back to the slug words), which could be added in the same change.
- Duplicate of: none

### SEO-03-02
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: app/players/[slug]/page.tsx:180 is "const indexable = !defender", and isDefender (lib/site.ts:671) covers only DL, LB and DB, so an unranked lineman, punter or former player stays indexable under a title that names trade value. The sync header (lib/sync-sleeper-players.ts:26-36) confirms offensive linemen are stored. Severity is lowered because these pages are left out of the sitemap and the finding has no count of how many are linked or indexed. New rows for retired players with no team are skipped by the sync, so the retired group is mainly players stored before they retired.
- Fix check: safe with this change: lib/sitemap/sections.test.ts:26 pins the exact text "const indexable = !defender;" and profile-branch.test.ts:34 pins "robots: { index: false, follow: true }" in the page source, so the first test must be updated on purpose along with the rule. profile-branch.test.ts also requires exactly two isDefender( calls in the file. The ranking read must keep "failed" apart from "none" and must leave the page indexable on a failure. Count the affected players by position before shipping. The softer first step (positions outside QB, RB, WR, TE, K and DEF) needs no extra read and is the lower risk choice.
- Duplicate of: none

### SEO-03-03
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: All nine pages emit their own BreadcrumbList at the cited lines, and OWN_JSON_LD (lib/breadcrumbs.ts:178) holds only /brief, /guides and /players, so app-shell.tsx:67 also emits the shared one. The three label mismatches in capital letters are real (lib/breadcrumbs.ts:85-87 against "Fantasy leaders", "Season stat leaders" and "Game day weather"). This breaks the rule in breadcrumb-bar.tsx:16-18. Two trails in one page are valid to search engines, so the effect is small.
- Fix check: safe as proposed. The shared trail gives the same steps and addresses on all nine pages, and "week-4" becomes "Week 4". No test found pins the page-level blocks. Remove only the BreadcrumbList object from each jsonLd array, because the other objects in the same array must stay. One side effect: until SEO-03-11 is fixed, /waiver-wire/4 would name its last step "4" with the non-preferred address, where the page block now names the right one.
- Duplicate of: none

### SEO-03-04
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: "/players" is in NON_NAVIGABLE (lib/breadcrumbs.ts:103), so the visible trail reads Players as plain text, while the structured data at app/players/[slug]/page.tsx:341-355 says Home, Rankings, name. A search of components/player-profile finds only /rankings/idp and /rankings/community links, and overview-tab.tsx:215-227 has no link to the format board. The site menu still reaches the rankings, so this is a convenience gap and not a dead end.
- Fix check: safe with this change: ship the link first, built from context.formatSlug and context.formatDisplay, which overview-tab.tsx already has. Changing the visible trail is separate work: buildBreadcrumbs works from the address alone and SetBreadcrumbLabel only replaces the last step, so a new way to pass the middle step is needed. A defender must keep a trail with no Rankings step. Do not write a structured data step named "Players" with no address, because profile-branch.test.ts forbids it.
- Duplicate of: none (related to SEO-03-10)

### SEO-03-05
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: next.config.ts has 31 entries that point at a /brief/ article address, covering 15 targets, and app/brief/[slug]/page.tsx:308-313 redirects an archived article again. The earlier review (seo-pass-2.md, item m3) saw the same two hops on the live site and called leaving them defensible, because two hops are inside what crawlers follow. lib/relays/legacy-redirect.ts now checks that the target report is published, so the worst case is one redirect followed by a missing page.
- Fix check: risky because the second hop is worked out at request time from the report's current status, and that is on purpose: a hidden report's redirect comes alive when the owner publishes it. Fixed addresses in next.config.ts lose that, and a report hidden later would leave a permanent redirect to a missing page. The earlier review found three of these entries (two Darnell Wright, one Jedrick Wills) led to hidden reports, so each target's status must be checked first. Leaving the entries alone is reasonable.
- Duplicate of: none

### SEO-03-06
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: app/tools/league-pulse/page.tsx:57-67 exports fixed metadata with a canonical address and no robots rule, and a ?username= address renders that person's league list signed out (:183-242). The live robots.txt does not block it. The canonical is a hint only. The links to this address inside league pages sit under /leagues/, which robots.txt disallows, so discovery depends on someone posting a link in public.
- Fix check: safe with this change: replace the metadata export with generateMetadata (a page cannot export both), and return noindex only when a non-empty username is present. Leave the canonical off that version, as app/rankings/community/page.tsx:136-138 does for its noindex state. No test found imports this page's metadata export. app/tools/free-agent-finder/page.tsx:92-104 also has fixed metadata and takes ?username=, so check it in the same change.
- Duplicate of: none

### SEO-03-07
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: loadRelayFeed (lib/relays/load.ts:337-343, and :320-324 for the player and team path) turns any error into an empty list with total 0, and brief-feed.tsx:229-231 and :241-253 then say "No reports yet" and "Nothing here yet". The database API answers an out of range request with an error when an exact count is asked for, so a page past the end takes this path. A failed read shows the same false words, which is the more serious half because it can happen on page 1. The endless crawl point is weak: pagination never links past the last page and the hub sets noindex past page 1.
- Fix check: safe with this change: tell the two cases apart by the error code from the database (out of range is PGRST103), not by "page above 1 and nothing came back", or a failed read on page 2 would be called a missing page. All five callers (the hub plus category, player, tag and team) use the returned total and need the new state. The masthead also prints "Reports 0" and must not do so in either case. Suggested words: "That page does not exist." with a link to page 1, and "We could not load the reports. Try again in a minute."
- Duplicate of: none

### SEO-03-08
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The h1 at app/rankings/community/page.tsx:194 and DESCRIPTION at :118-119 are fixed text for every format, while only the title at :130-132 names the format. Each published format has its own canonical address and sitemap entry (lib/sitemap/sections.ts:161-172). How many formats are published was not checked, so the search effect today is unknown. The heading problem for a screen reader user exists whatever that number is.
- Fix check: safe as proposed. Use formatPhraseLower from lib/rankings-formats.ts, for example "Community dynasty superflex PPR fantasy football rankings". No test pins the heading. Naming the format in the heading before the board is published is also safe, because that state is noindex, and it helps the same screen reader user. The matching text at app/rankings/page.tsx:126 and in the share image route is a link or image label for the whole section and should stay.
- Duplicate of: none

### SEO-03-09
- Verdict: NEEDS OWNER INPUT
- Severity after review: Low
- Location correct: yes
- Reason: The code is as described: app/plus/page.tsx and app/plus/example/page.tsx set no robots rule, and the sitemap (lib/sitemap/sections.ts:148) and llms.txt list /plus only while sales are on. Leaving a page out of the sitemap does not mean it must be hidden from search, and the page is accurate when sales are off. Whether it matters depends on the live sales switch, which was not read, and on what the owner wants. The question: while Beacon Plus is not on sale, should people be able to find the Beacon Plus page and the example Game Plan in Google, or should both stay out of search until sales open?
- Fix check: safe with this change: if the owner wants them hidden, read the same sales switch in generateMetadata, and treat a failed settings read as "leave indexable" so a brief failure cannot drop the page after launch. Google can take days or weeks to drop a noindex after launch, which is a real cost of hiding it. /plus/example has fixed metadata and would need generateMetadata too.
- Duplicate of: none

### SEO-03-10
- Verdict: NEEDS OWNER INPUT
- Severity after review: Suggestion
- Location correct: yes
- Reason: app/players holds only the [slug] folder, no redirect covers /players, and lib/sitemap/sections.ts:40-41 records that the address is a 404. Nothing on the site links there, so nothing is broken. This is a request for a new page. The question: do you want a page that lists all ranked players by team or position, or only a redirect from /players to the rankings, or nothing?
- Fix check: safe with this change: the redirect must match "/players" exactly so it never catches /players/[slug]. If a real page is added, take "/players" out of NON_NAVIGABLE, add the page to the sitemap, and update the comments that call it a 404. A plain list of about 800 names risks being the kind of thin page the site has been removing.
- Duplicate of: none (related to SEO-03-04)

### SEO-03-11
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The pattern at lib/waiver-wire/weeks.ts:44 accepts "4", "04", "week-04" and mixed capitals, and app/waiver-wire/[week]/page.tsx:249-261 renders all of them with no redirect. The canonical at :142 is correct, so search is not harmed. Season Pulse accepts only the plain "week-4" form (lib/season-pulse/weeks.ts:20).
- Fix check: safe with this change: redirect in the page and leave parseWeekSegment alone, because lib/waiver-wire/weeks.test.ts:56 and :60 require it to accept "7" and "  WEEK-9 " and the share image route uses it. Do it after the isPublishableWeek check so a future week is still a direct 404, and carry pos, format and source over to the new address. Compare the raw segment with the last part of weekPath(week) to avoid a loop.
- Duplicate of: none

### SEO-03-12
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes, with one more place: app/api/og/guide/[slug]/route.tsx:54 (the share image badge says "8 lessons")
- Reason: LESSONS in app/guides/faab-strategy/page.tsx:522-573 has nine entries, the guide's own chip says "9 lessons" (:319) and its heading says "The nine lessons" (:582). The card at app/guides/page.tsx:191 says eight. The reviewer missed the share image badge, which has the same old number.
- Fix check: safe with this change: do not only swap the number. The card says "each with a diagram and a key idea", and the guide does not have a diagram in every lesson (its own header comment at :75 says four diagrams, and lesson 9 has none). Every lesson does have a key idea. Suggested text: "Nine lessons, each with a key idea, and diagrams for the ones that need them". Change the badge to "9 lessons" too. No test pins either text.
- Duplicate of: none

### SEO-03-13
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: A GET for http://www.ffbeacon.com/robots.txt was redirected twice and ended at https://ffbeacon.com/robots.txt with status 200, as reported. docs/seo-audit/seo-audit-and-plan.md:979 already records the same two hops. Nothing on the site links to that form of address, and the finding itself proposes no change.
- Fix check: safe as proposed, because the proposal is to do nothing. Changing the domain settings only for this is not worth the risk.
- Duplicate of: none

## Not checked

- Live pages. One request for /sitemaps/core.xml answered 429 (bot protection), so no page was read. Only robots.txt and the www redirect were confirmed live. No attempt was made to get around the protection.
- The live value of the Beacon Plus sales switch, the number of published community boards, the number of unranked player pages, and the current status of the 15 redirect targets. These need the database, which this brief did not include.
- Whether any page named here is in a search index today.
- The out of range database error in SEO-03-07 was taken from the documented behavior of the database API. It was not reproduced.
