MD-T052B fix report: results page, landing page, share picture and listings

No migrations and no database writes. One read-only check against the live API: it accepts both queries behind the new list (made with an id nobody has, so both answered with no rows). Nothing was run in a browser.

FINDINGS

- H1 fixed. lineup-chart.tsx uses positionNounMap. DEF now reads "Team defense". lib/site.test.ts was not edited and passes.
- M1 fixed. The save action clears the menu flag, both llms files and /sitemaps/core.xml, and keeps the earlier calls. The core sitemap is sent with "public, max-age=0, must-revalidate". The other two sitemap files keep their header.
- M2 fixed. The landing page's preview picture has the same header. Every other card keeps its own.
- M3 fixed. New off and on tests: the preview picture, the tools page entry and count, the core sitemap's own read and its failure, and both callers that pass the flag to the menu.
- M4 fixed. The button is "Start another mock draft", and the second "Start a new mock draft" is gone from the finished page. The prop is now newDraftHref.
- M5 fixed. The copied text says "grade did not load" when the read failed.
- M6 fixed as ruled. "Copy image link" is gone. The route stays, for members only. One part is left, see Left for the lead, item 2.
- M7 fixed by building the list.
- M8 fixed.
- L1 to L10 fixed with the reviewer's fixes. A stored format name also keeps the page open after its format is removed. With no stored results and no format, the page still says it did not load.
- Copy: all 10 rewrites applied. One of them has a second place that is not mine to edit, see Left for the lead, item 3.

No finding was wrong.

YOUR MOCK DRAFTS

- lib/mock-draft/server/my-rooms.ts: rooms the member owns or has a team in, each once. Open rooms first, then finished ones, the latest 10 of each, with the room id settling ties. Closed rooms are left out, because nobody can open them. It joins no room. A failed read is "failed", never an empty list. The answer has no account id or email.
- GET /api/mock-draft/mine uses the shared route kit: switch, session, suspension, header, then the service, which claims the rate limit slot. Private and no-store. It is in routes.test.ts and the privacy walker, with an extra privacy test for a room somebody else owns.
- app/tools/mock-draft/my-drafts.tsx: asked for by the browser only, for a signed-in account that is not suspended. Each link is named with the room and its state, such as "Friday draft, Live". Finished rooms open their results.
- It uses only columns that are live now. It needs none from migrations 0471 to 0474.

DECISIONS

- The list shares the "read" rate limit (120 a minute) with the room page, so limits.ts did not change.
- Each open row also says when it was last active, because default room names can be the same. The spec has no time there.
- Finished rows show the date and time with the zone label. The spec shows only the date.
- When there are more than 10 open or finished rooms, a line says so.
- "Try again" moves focus to the list's heading, because the button goes away.
- With no value source stored, the picks table caption leaves the source name out too.

FILES

New
- lib/mock-draft/server/my-rooms.ts, my-rooms.test.ts
- app/api/mock-draft/mine/route.ts
- app/tools/mock-draft/my-drafts.tsx, my-drafts.test.tsx, join-form.test.tsx
- app/tools/page.test.tsx
- app/api/og/page/[key]/route.test.ts
- lib/sitemap/mock-draft-switch.test.ts
- components/app-shell/mock-draft-nav-flag.test.tsx

Changed
- app/admin/mock-draft/actions.ts, actions.test.ts
- app/mock-draft/[code]/results/: page.tsx, page.test.tsx, signed-out-results.tsx, image/route.tsx, image/route.test.tsx
- app/tools/mock-draft/: page.tsx, page.test.tsx, join-form.tsx
- app/api/og/page/[key]/route.tsx, app/sitemaps/core.xml/route.ts, lib/sitemap/sections.ts
- lib/llms/llms-full-txt.ts, lib/mock-draft/listing.ts, listing.test.ts
- components/mock-draft/results/: lineup-chart.tsx, results-view.tsx, grade-list.tsx, results-fixtures.ts, results-view.test.tsx, grade-list.test.tsx
- app/api/mock-draft/routes.test.ts, snapshot-privacy.test.ts

Changed, and not named in the brief's file list. The reviewer's fixes for M6 and L2 name them:
- components/share-strip.tsx and its test: the image link is left out when it is given no label. Every other page still passes one, so nothing else changes.
- lib/mock-draft/server/read-results.ts, and finish-room.test.ts for its tests: formatName in place of format.

WAITING FOR THE OWNER

Who may see the share picture. Until the owner decides, only members who may open the room can see it, and there is no link button.
- Choice A, as built: a drafter pastes the picture itself.
- Choice B, a safe public version, turned on by a drafter for their own team. It shows the grade, the place, the number of teams, the format, the value source and the starters' names. It never shows the room name, a member or team name, or the room code. It has its own random address, which the drafter can switch off. A wrong address is the same 404, and it stops when the mock draft switch is off. It needs a new table or column.
- Reviewer's pick: A for launch, B later if people ask.

LEFT FOR THE LEAD

1. "Run it again" with the same settings: /mock-draft/new?from={code}, the code shape check, a read of the settings through openRoom that joins nobody, and a wider SetupPrefill. Without access to the room, show the plain form.
2. When a browser refuses the picture, "Copy image" still copies the picture's address, which a signed-out friend cannot open. That is inside the shared components/copy-image-button.tsx, which no fix or file list names. The fix is an optional address to copy in its place, here the results page, with matching words.
3. components/mock-draft/invite-notice.tsx still says "You come straight back here after." The rewrite is "You will come back to this page after you sign in." Its test holds the old line too. It is a shell component, so it was not touched.
4. design-spec.md sections 14, 15 and 16 still hold the old copy, the image link label, "Run it again" and the row format of the list.

CAN WAIT

- The League Draft Room and On The Clock buttons, the home card with the About page tool count, the footer, and search. The reviewer would do search first.

FINAL SENTENCES

Results page
- "Start another mock draft"
- "Copy a picture of your draft, or a link to this page. People need a free account to open the link."
- "Draft grades are switched off right now."
- "These results did not load", "Check your connection and try again."
- "You need an FF Beacon account to see mock draft results. Sign in or create a free account."
- "You will come back to this page after you sign in."
- "Team defense" (lineup table)
- Copied text: "Team 1, Jo (grade did not load)"
- Read out after Copy image: "{Room name}. Draft grade {B plus}, {3rd} of {12}. Starting lineup: QB, {name}; RB, {name}; and {2} more starters." Without a grade: "No grade for this draft". An open spot: "empty".

Landing page
- "Most teams in a room", "16"
- "Every team gets a grade. Yours comes with a picture to share."
- "Dynasty startup": "The first draft of a dynasty league, where you keep your players from one season to the next."
- "3RR": "Third round reversal. Round 3 runs in the same order as round 2, then the draft goes back and forth as usual."
- "ADP": "Average draft position: the average spot where a player is drafted."
- "Superflex": "A starting spot that takes a quarterback, running back, wide receiver or tight end."
- "Paste the room link, or type the code at the end of it."

Your mock drafts
- "Your mock drafts", "Loading your mock drafts.", "You have no mock drafts yet."
- "Your mock drafts did not load. Check your connection and try again.", "Try again"
- "Live", "Paused", "Lobby", "Finished"
- "{Superflex}, {12} teams. Round {4}, pick {3}. Last active {Dec 30, 2026, 9:05 PM EST}."
- "{Superflex}, {12} teams. Not started. Last active {time}."
- "{Superflex}, {12} teams. Finished {time}."
- "Only your latest open drafts are listed.", "Only your latest finished drafts are listed."

Listings
- "Practice a dynasty startup draft with friends in a live room. The computer drafts for any team nobody takes."
- "Works with screen readers"
- "The On The Clock draft helper, Manager Pulse, the Free Agent Finder and the Mock Draft Room need a free account."

CHECKS

- npx tsc --noEmit -p .: clean.
- npx eslint on the touched files: clean.
- vitest on the touched areas, app/api/mock-draft, lib/mock-draft/server and lib/site.test.ts: 44 files, 1035 passed, 8 skipped.
- vitest on the guard and naming tests, llms, pictures, nav tree and suspension coverage: 29 files, 321 passed.
- The new tests were run before the fixes and failed for each code finding. The M3 tests for the tools page, the menu callers, the 404 and the sitemap read passed at once: that code was right and only its tests were missing.

UNVERIFIED

- No browser, screen reader, phone width or edition check, including the new list.
- The share picture has not been drawn as a real PNG.
- The list was not read with a real member's rooms.
