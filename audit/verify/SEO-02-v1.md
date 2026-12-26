Verifier 1 on audit/findings-raw/SEO-02.md. Checked by reading the code, the project's own records, and three plain GET requests to the live site. Character counts were recounted from the source strings.

### SEO-02-01
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: All nine pages print their own BreadcrumbList, and components/app-shell/app-shell.tsx:67 also emits the shared one because OWN_JSON_LD (lib/breadcrumbs.ts:178) holds only /brief, /guides and /players. The comment in components/app-shell/breadcrumb-bar.tsx:16-18 says a page never carries two trails, so the site breaks its own rule. The last step differs on three pages, not two: "Fantasy leaders", "Season stat leaders" and "Game day weather" (app/season/weather/page.tsx:237) against title case in ROUTE_LABELS. The two trails otherwise point at the same pages and only the capitals differ, so real harm is small; Medium is too high.
- Fix check: safe as proposed. The shared trail gives the same steps for all nine, including "Week N" from the week segment. No test found pins these page blocks (lib/breadcrumbs.test.ts tests the shared helper only). Do not add "/rankings" or "/tools" to OWN_JSON_LD, because it matches by prefix.
- Duplicate of: none

### SEO-02-02
- Verdict: NEEDS OWNER INPUT
- Severity after review: Low
- Location correct: yes
- Reason: The code facts hold. All eight files set author: authorJsonLd(), and a search of those pages plus components/season-pulse, components/waiver-wire, the footer and the masthead found no byline or author link. What to do depends on who wrote each page, which only the owner knows. The question: for the Season Pulse, waiver wire and IDP rankings pages, should search engines be told the author is you, with a "By Michael" line added to the page, or FF Beacon as the organization, with no line added? The owner already chose the FF Beacon organization for automatically written Brief articles (docs/seo-audit/seo-audit-and-plan.md, decision C01), which points to the organization for the data pages.
- Fix check: safe with this change: use one shared organization author object, and leave authorJsonLd() itself alone, because the guides and Brief editions use it and lib/json-ld.test.ts pins it.
- Duplicate of: none

### SEO-02-03
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The Article blocks at app/waiver-wire/page.tsx:531-550 and app/waiver-wire/[week]/page.tsx:344-369 have no image and no datePublished. dateModified appears only when roster rates have a computed time. These are recommended fields for Google, not required ones, so nothing is invalid.
- Fix check: safe as proposed. Both image routes exist: the "waiver-wire" row in app/api/og/page/[key]/route.tsx:141 and app/api/og/waiver-wire/[week]. Do not invent a publish date. If the type becomes WebPage, headline becomes name and articleSection must go.
- Duplicate of: none

### SEO-02-04
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, with app/season/[week]/page.tsx at lines 71 to 75
- Reason: The recount matches: season 272, stats 233, leaders 226, weather 222, waiver hub 211, IDP 209, guillotine 196, waiver week 192, guides hub 185, season week 174 and 177, editorial policy 166, and the five guides as listed. The rankings format text is 143 characters plus the format phrase, which fits the range given; which formats are active was not checked. The effect is cosmetic, since Google often writes its own snippet.
- Fix check: safe with this change: each string also feeds the share tags and, on the season, waiver wire, IDP and guillotine pages, the structured data, so read it in all three places. The guillotine and IDP texts are exact wording from an owner plan (docs/completed/seo-audit/gsc-growth-plan-2026-10-15.md:234 and 684), so show the owner the new wording for those two. No test found pins any of them.
- Duplicate of: none

### SEO-02-05
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, except the season week title is at app/season/[week]/page.tsx:68
- Reason: The recount matches: season 80, leaders 75, finished week 72, weather 69, stats 67, custom rankings 69, guillotine 66 with the suffix, waiver offseason 78, community 48 plus the format phrase, player 54 plus the name. The waiver hub is 65, not 64. The long player title is already known: the SEO plan has it as item B02, with task SA-T061 still pending.
- Fix check: safe with this change: leave the start of the weather title as it is. "NFL Weather, Week N" was approved by the owner as D1 with the 60 character limit in mind (same plan, section 6.4). The custom rankings title only loses "by FF Beacon" and came from an approved plan, so it needs no change. For player titles follow the B02 length ladder instead of only dropping the site name, and cover the tab titles too.
- Duplicate of: none

### SEO-02-06
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: app/layout.tsx:44 adds " | FF Beacon", and all five pages pass a plain string title that already has the name. A screen reader user hears the site name twice each time the page loads. app/contact/page.tsx:35-37 shows the same problem was already fixed there on purpose.
- Fix check: safe as proposed. None of the five titles was found in a test. On the How FF Beacon Works page change only the metadata title at line 80, because TITLE also feeds the share tags and image alt.
- Duplicate of: none

### SEO-02-07
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: generateMetadata returns the same DESCRIPTION for every format at app/rankings/community/page.tsx:135 and 143, while the title at 130-132 names the format. lib/sitemap/sections.ts:161-172 lists one address per published format. The effect depends on two or more formats being published, which was not checked.
- Fix check: safe with this change: DESCRIPTION is already 147 characters, so adding a phrase of up to 32 characters in front makes it about 180 and creates the problem in SEO-02-04. Shorten the sentence at the same time, and keep the fact that no single board is ever shown. Keep the plain text for the unpublished state.
- Duplicate of: none

### SEO-02-08
- Verdict: NEEDS OWNER INPUT
- Severity after review: Medium
- Location correct: yes
- Reason: The response is real: a GET for /api/og/page/home and one for /sitemap.xml each returned 429 text/html with X-Vercel-Mitigated: challenge, while /robots.txt returned 200. The sitemap half is not a defect. The project's firewall notes say sitemaps were left behind the check on purpose, because they read the database and Googlebot passes as a verified bot. The share image half is more likely to matter than the finding says: progress.md:18135 and 18140 record that this same check blocked Discord's and Gmail's image fetchers on the email images until a bypass rule was added, and that rule covers only /img/ email files. The question: when you paste an FF Beacon link into Discord, X, Slack, iMessage or Facebook, does the preview picture show up, and if not, do you want the share images opened to all visitors and bots?
- Fix check: risky because a bypass skips the later firewall rules, and only 3 of the share image routes have a rate limit (audit/recon/api-routes.md:265). Test real previews first. If one fails, open GET on /api/og/ only and leave the sitemaps as they are.
- Duplicate of: none

### SEO-02-09
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, but incomplete
- Reason: app/layout.tsx:60-69 documents that a page's own robots object replaces the default. The community page (line 139) sets only index and follow, so every engine loses the large picture permission; the other nine repeat it under googleBot only. The same googleBot-only pattern is also in all 13 guide pages (for example app/guides/how-ff-beacon-works/page.tsx:91-95) and in the Brief article page (app/brief/[slug]/page.tsx:150 and 199), which the finding does not list.
- Fix check: safe with this change: on pages that are always indexable, remove the whole robots key. On the community page spread it in only when the board is not published, never as undefined. Include the 13 guides. In app/brief/[slug]/page.tsx keep the object, because index depends on the article, and add the preview settings at the top level as app/brief/editions/page.tsx does. No test found pins these.
- Duplicate of: none

### SEO-02-10
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The openGraph object at lines 55-59 has only title, description and images, with no url, siteName, type or image alt, and a page's openGraph replaces the site default whole. The description is cut with slice(0, 200) at line 49, which can stop mid-word.
- Fix check: safe with this change: shareMetadata (lib/page-og.ts:43) fills the address, site name and type, but its alt is only the title plus ", on FF Beacon". That names the verdict, which is useful, but it does not describe the two sides of the trade. The helper also does not fix the mid-word cut, so trim the description at a word before passing it in. Keep robots index false.
- Duplicate of: none

### SEO-02-11
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: OG_IMAGE at line 63 is /api/og/page/guides, and GUIDE_CARDS in app/api/og/guide/[slug]/route.tsx has twelve rows with none for this slug. The page comment at lines 55-59 says the shared card was used only because the image route was outside that task's scope, so it was a stopgap and not a design choice.
- Fix check: safe as proposed, with both edits in one change. Also update the comment at lines 55-59, which would become wrong.
- Duplicate of: none

Not checked:
- No public HTML page was read live, because the site's bot check answers plain requests. Page findings rest on the code.
- /sitemaps/core.xml and /sitemaps/articles.xml were not requested; /sitemap.xml was.
- Which ranking formats are active and how many community boards are published (no database access used).
- Whether any app's link preview fails today, and the current firewall rules in the Vercel dashboard. The firewall facts come from dated project records.
- The five guide titles and descriptions were counted, but their wording was not reviewed.
