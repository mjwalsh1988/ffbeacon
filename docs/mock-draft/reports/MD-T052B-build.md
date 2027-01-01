MD-T052B build report: results page, landing page, share picture and listings

No database access, no migrations. Nothing was run in a browser.

FILES

New
- app/mock-draft/[code]/results/: page.tsx, signed-out-results.tsx, load-players.ts, page.test.tsx, image/route.tsx, image/route.test.tsx
- app/tools/mock-draft/: page.tsx, join-form.tsx, page.test.tsx
- lib/mock-draft/listing.ts (name, text and order for listings), listed.ts (cached switch), listing.test.ts

Changed
- app/api/og/page/[key]/route.tsx: card "mock-draft", 404 while the switch is off
- lib/sitemap/sections.ts, app/tools/page.tsx, lib/llms/llms-txt.ts, lib/llms/llms-full-txt.ts, app/llms.txt/route.ts, app/llms-full.txt/route.ts
- components/site-header-controls.tsx, components/app-shell/section-subnav-slot.tsx: third buildNavTree argument
- lib/breadcrumbs.ts, lib/bookmarks/icon.ts

DECISIONS TO CHECK

- The share picture has the same access rule as the results page: a signed-in member who may open the room. It is never cached. So "Copy image" works, but "Copy image link" and a pasted link preview show nothing to a signed-out person. The spec does not say who may draw it. Making it public would expose grades of drafters only rooms. Owner decision.
- The picture replaces any default-style room name ("X's mock draft") with "Mock draft" unless X is the name in the seat drawn.
- Signed-out visitors to the results get their own notice with next= the results page. InviteNotice returns to the room and says "join".
- Who may see results is openRoom's rule. A missing room and a drafters only room show the same closed room notice.
- The mock draft is not added to TOOLS_NAV or TOOL_CATALOG, which are static and have no switch. Each listing adds it when the switch is on.
- The menu and tools page read a cached flag (5 minutes, tag "mock-draft-listed"), because an uncached read on prerendered pages would be wrong. The sitemap reads strictly and fails on a failed read.
- With no stored source name (nothing stored), the masthead says "Values from the source used for this draft."

CHANGES NEEDED IN OTHER FILES

1. app/admin/mock-draft/actions.ts: inside "if (saved.ok)" add revalidateTag(MOCK_DRAFT_LISTED_CACHE_TAG), importing it from "@/lib/mock-draft/listed" and revalidateTag from "next/cache". Until then the menu and tools page can list the tool for up to 5 minutes after it is switched off. Its test may need next/cache revalidateTag mocked.
2. lib/site.test.ts fails: "finds no second map from position codes to English nouns" names components/mock-draft/results/lineup-chart.tsx. That file was built earlier; use the shared noun map in lib/site.ts.
3. "Run it again" goes to /mock-draft/new, which reads no settings from the address, so it does not fill the same settings. Either setup reads them (app/mock-draft/new) or the label and spec change.
4. components/mock-draft/results/results-view.tsx: no change required.

LEFT FOR THE LEAD (not built)

- "Your mock drafts" on the landing page: no route or service lists a member's rooms. It needs a service in lib/mock-draft/server and a GET route. RoomGone's link "My mock drafts" points at this page.
- Spec 16 ways in: the League Draft Room button, the On The Clock button, the home card, footer Tools column, search palette, about page tool count, and site layout order. These read the static lists, so each needs a switch check.
- llms-full.txt says which tools need a free account and does not name the mock draft there. The cost sentence already says mock drafts are free with an account.

NEW SENTENCES

Results
- "Sign in to see these results"
- "Mock draft results are shown to FF Beacon members. Sign in or create a free account."
- "You come straight back here after." (from the invite notice)
- "These results did not load", "Try again"
- "Back to the room", "Start a new mock draft"
- "the source used for this draft"

Picture
- "Mock draft, {12} teams, {format}. Values from {source}", "Draft grade", "No grade for this draft", "Empty", "and {n} more starters"

Picture card for the landing page
- "Mock draft room", "Draft together,", "or on your own", "A live dynasty startup mock draft. The computer drafts for any team nobody takes.", "Free account", "Up to 16 teams", "Screen reader ready", "Mock Draft"

Landing page (beyond the spec's final copy)
- "Join a room", "Room code", "Join room", "The code is the last part of the room link."
- "A room code is 10 letters and numbers. Check the code and try again."
- "3RR means third round reversal. Round 3 runs the same way as round 2, then the draft goes back and forth as usual."
- "The average spot where a player is drafted."
- "How often a player scored at least what he was projected to score."
- "A starting spot that takes a QB, RB, WR or TE."

Listings
- "Mock drafts", "Mock Draft Room", "Run a dynasty startup draft with friends in a live room. The computer drafts for any team nobody takes.", "Invite friends with one link", "Practice on your own against computer teams", "A grade for every team when the draft ends", "Start a mock draft"

CHECKS

- npx tsc --noEmit -p .: clean.
- npx eslint on the files above: clean.
- vitest on the new tests, llms, sitemap, bookmarks, nav tree, og, results components: 28 files, 348 passed.
- vitest on guard and naming tests, seo-metadata, site, site-layout, mock draft api and app tests, suspension coverage, membership: 1250 passed, 7 skipped, 1 failed (item 2 above, not from this task).

UNVERIFIED

- No browser, screen reader, width or edition pass.
- The share picture was tested as markup with a stand-in renderer. Its layout with 10 starters, a long name and "C minus" has not been seen as a real PNG.
- Nothing against the live tables, since 0471 to 0474 are not applied.
