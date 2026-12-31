# Review: L-SEO-02-1

Verdict: the code passes for #1146, #1573, #1147, #1142, #1572 and #1143, with one low test finding. #1144 and #1145 were correctly left unshipped. Five proposed texts state something untrue in some states and need changing before the owner sees them.

## Findings

1. Low. app/rankings/community/page-read-failure.test.tsx lines 87, 106, 118. `expect(meta.robots).toBeUndefined()` also passes when the page returns `robots: undefined`, the exact mistake the brief warns about because it wipes the site default. The noindex state of an unpublished board has no behavior test, only a source text match in app/seo-metadata.test.ts. Failure case: the spread is rewritten as `robots: published ? undefined : {...}` and the source match updated with it; the behavior tests stay green while the preview settings are lost. Fix: use `expect(meta).not.toHaveProperty("robots")`, and add a case with `published = false`, `publishedSlugs = []` and no failed read, expecting `{ index: false, follow: true }`.

## Proposed text (owner has not seen it; nothing shipped)

Every proposed character count in the build report was recounted and is right.

2. Medium, DESC waiverWeek. One description serves every week, past ones included (descriptionFor takes only the week). "See who is still available" and "how much FAAB to bid" are false on a played week, where the page says "has been played". Use (150): "Week 14 waiver wire pickups at every position, with roster rates, role changes and FAAB bids priced from real claims. Find the add your league missed."
3. Medium, DESC rankings (all three). "Market values for every ranked player" is false: the all-positions view is capped at RANKINGS_OVERALL_ROW_CAP, and another builder is removing the same "Every ranked player" claim from the page and from lib/rankings-formats.ts now. Use "{phrase} rankings: see who rose or fell in 30 days and where each tier ends. Sorted by market value, updated daily." (144 for the longest format, against 159).
4. Low, DESC weekLive. "Week 14 is on" is false before the first kickoff; the live phase is the whole current week. Use (152): "Every week 14 NFL game in one place: kickoff times, forecasts, expected scores and the players projected to score the most, with finals as they come in."
5. Low, DESC waiverHub. "each with a bid" is not always true: bid can be null and the card then says "No market read yet, so no bid." Use (139): "Stop guessing your FAAB bid. This week's fantasy football waiver wire pickups, with bids priced from real claims, and when waivers process."
6. Low, DESC guillotine. "One low week ends your season" is wrong: only the lowest score is out. The page's word is "chopped", not "cut". Use (140): "The lowest score goes home. See what to bid in a guillotine or chopped league, your odds of being chopped, and when to keep your FAAB. Free."
7. Low, DESC leaders, guides and stats. Leaders and guides open with a rhetorical question, which the owner's writing rules ban. Stats opens with a claim ("often move before the points do") the page does not back up. Use:
   - leaders (147): "Search any player for his positional rank, points per game and every week's score this season, and see who leads fantasy football at each position."
   - guides (141): "Plain English fantasy football guides with nothing assumed. Learn the words first, then take the draft and trade guides into your own league."
   - stats (148): "See who is getting the targets, carries and snaps this season, plus the yardage and touchdown leaders, team records and what every defense gives up."
8. Low, three titles.
   - guillotine: "Chopped Bids" does not read as English. Use "Guillotine and Chopped League FAAB Calculator | FF Beacon" (57).
   - waiverOff: drops "Fantasy Football", the main search term. Use "Fantasy Football Waiver Wire: Best Pickups of 2026" (50).
   - live: "Week 14 2026" no longer says which sport. Use "NFL Week 14 2026: Game Previews, Weather and Projections" (56).

Fine as proposed: DESC season, weather, waiverOff, idp, weekRecap, editorial; TITLE season, leaders, recap, weather, weatherNoWeek, stats, waiver, community. The player title is a separate owner decision, as the build report says. It drops "Stats", "Trade Value" and "News".

## Confirmed

- The changed community test is not a weakening of the rule. It follows #1147: the old value was the object the brief says to remove, and the layout default carries no noindex, so a failed read stays indexable. Finding 1 only asks for a tighter form.
- Noindex is intact. An unpublished community board still sets index false. The shared trade page keeps index false in both branches. The Brief article keeps its index rule in both branches, with the preview settings added at the top level. No noindex object was removed anywhere in the unit. The 13 guides and the 10 other pages dropped only plain index and follow objects.
- Byline: on all eight page types, inside PageMasthead after the h1, as a real paragraph with a link. It adds no heading, so each page keeps one h1 from the masthead. The link is underlined, has a 44 px minimum size and uses theme tokens only. authorJsonLd() is unchanged.
- #1146: all five titles are absolute and the share titles are unchanged. A search of single-line titles found no other page that doubles the name in its browser title.
- #1573: the picture entry and the page change are both present, and the picture's text matches the page's sections.
- #1143: both blocks are WebPage with an existing picture route and no invented date.
- #1572: address, site name, type and picture description are set. The description is cut at a word within 200 characters. Another caller of shareMetadata sees no change unless it passes imageAlt.
- No description was changed in code, and no title beyond the five in #1146.

## Checks

- vitest on the 4 test files: 49 passed. eslint on the unit's main files: clean (guides, Free Agent Finder, the Brief page and the guide picture route were not linted).
- tsc: two errors, both outside this unit (components/admin/brief-desk/edition-review.tsx 1148, lib/league-relay/post.ts 64).

## Not checked

- Nothing was opened in a browser: the byline spacing and the new guide picture were read from code only.
- app/tools/trade-calculator/v/[shareId]/page.tsx also holds another builder's turn-off link (madeByViewer, TurnOffLink). It was not reviewed here.
