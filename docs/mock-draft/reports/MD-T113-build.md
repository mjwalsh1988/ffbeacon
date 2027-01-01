# MD-T113 build: tools registration and mock draft bars

## What changed

Registry (design spec 2, B1)
- lib/listed-tools.ts (new): MOCK_DRAFT_HREF and listedTools.
- The mock draft is now in TOOLS_NAV, SEARCHABLE_TOOLS, ToolHref and TOOL_CATALOG, the default tool orders and home cards, TOOL_CARD_CONTENT, TOOL_ICONS (menu and tools page).
- Passed through listedTools: menu (lib/nav-tree.ts), footer, search (new mockDraft prop from site-header-controls), tools page, home cards, about tool count, llms.txt, llms-full.txt, core sitemap.
- Site layout cache key shape-5 to shape-6. The admin layout form always lists the tool, with "Hidden on the site while mock drafts are off".
- lib/mock-draft/listing.ts and listing.test.ts deleted. Their checks are in lib/listed-tools.test.ts.
- /my-beacon quick action tile: "Mock Draft Room", "Practice a startup draft".

Bar (B2): components/mock-draft/mock-draft-bar.tsx, words in lib/mock-draft/bar-copy.ts (STARTUP_SEASON = 2027). Every bar links to /tools/mock-draft and is null while the switch is off or unreadable. In the thin bar the focus token is set to on-violet, because the day focus color is violet.

## Placements and words (kicker "Mock drafts" on all)

- home (thin, under the hero): "Get ready for your 2027 dynasty startup" / "Draft a full dynasty roster with friends or against the computer. Redraft and rookie drafts are coming soon." / Start a mock draft
- my-signal (cockpit home, after "No league needed"): "Practice your next startup draft" / "Open a room, send friends the link, and the computer drafts for every team left over. Each team gets a grade at the end." / Start a mock draft
- on-the-clock (after the feature list): "Practice before the real draft" / "The Mock Draft Room runs a dynasty startup draft on a clock, and grades it on the same scale you see here." / Start a mock draft
- custom-rankings (before the written sections): "Try your plan in a draft" / "Ranking players is one half of the work. A mock draft shows you who is still there at your pick." / Open the Mock Draft Room
- manager-pulse (both branches of the tool page, not reports): "Now see how you draft" / "Run a dynasty startup draft and get a grade with the reasons behind it." / Start a mock draft
- trade-calculator (after the written sections): "Starting a new dynasty league?" / "Practice the startup draft first. The values in the room are the ones used here." / Start a mock draft
- draft-tracker (after saved drafts): "No draft to track yet?" / "Run a practice startup draft with friends or against the computer." / Start a mock draft
- rankings (end of page): "Put these rankings to work" / "Draft a dynasty team in a live room where other people want the same players." / Start a mock draft
- guide-dynasty (h3, after the On The Clock Try it): "Draft a startup today" / "Pick a lane, build a core and see the grade. It costs nothing and no league is on the line." / Start a mock draft
- guide-superflex (before the closing section): "See how fast quarterbacks go" / "Set a mock draft to superflex and watch the first two rounds." / Start a superflex mock draft
- guide-draft (before the closing section): "Practice with a clock running" / "The Mock Draft Room is for dynasty startup drafts today. Redraft is coming soon." / Open the Mock Draft Room
- guide-rookie (after Questions): "Joining a new league this year?" / "Its first draft is a startup, where every player is available. Practice one now. Rookie drafts are coming soon." / Start a mock draft

## Copy claims (B3), checked in code; no sentence changed

- Trade calculator and room use the same default values: true. Both read FF Beacon values (pool-loader.ts filters on FFBEACON_SOURCE_SLUG). A member can reorder their own list in a room; values stay FF Beacon.
- The room offers superflex: true (dynasty superflex formats and the Superflex lineup spot). The superflex button opens the landing page; it does not preset superflex.
- A room is free with an account: true. createRoom checks the switch, rate limits and the open room limit, no plan.
- Also: "same scale you see here" is true in the working tree (both call lib/draft-grading), so it depends on the grading work shipping in the same release.

## The "component suspended" test failures

Cause: MockDraftBar is an async server component, as the spec requires, and renderToStaticMarkup cannot render one nested in a tree. This is a limit of that test renderer; Next renders it normally and the read is the cached one the header already makes. The bar is stubbed in the four page tests that render a whole page (on-the-clock, manager-pulse, draft guide, cockpit home); its own off and on tests are beside it. All placement page tests pass.

## Checks

- tsc --noEmit: clean. eslint on touched files: clean.
- vitest (components, app pages and admin, tools, layout, llms, sitemap, nav, guard and naming): 492 files, 4225 tests pass.
- Not done: no browser pass, so the 4.5 to 1 and 360 px checks in both editions are not verified by eye. Token math only: white and lamp on violet are above 4.5 to 1. No build.

## For the lead

- A saved site layout row does not know the new tool, so on release it sits last in the menu, footer, tools page and home cards. Open /admin/site-layout once, move Mock Draft after On The Clock in all three lists, and save.
- No database writes. No switch was changed.
