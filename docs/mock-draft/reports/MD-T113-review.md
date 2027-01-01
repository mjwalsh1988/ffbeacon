# MD-T113 review: tools registration and mock draft bars

Counts: 0 high, 6 medium, 9 low.

## Medium

M1. An unreadable switch can keep the bars and listings on.
- Where: lib/mock-draft/listed.ts, `isMockDraftListed` (every bar, header menu, footer, search, /tools, home cards, about, dashboard).
- Wrong: the header comment and the bar's comment say a failed read means "not listed". That is only so when nothing is cached. After 5 minutes Next serves the stale value and refreshes behind it; when that refresh throws, it is swallowed and the old value stays (node_modules/next/dist/server/web/spec-extension/unstable-cache.js, the `isStale` branch). The test in lib/listed-tools.test.ts replaces `unstable_cache` with a pass-through, so it cannot see this.
- Failure case: the switch was on, then the settings table cannot be read. Bars and menus stay, while the uncached /tools/mock-draft is a 404.
- Fix: cache `{ on, readAt: Date.now() }`, raise the cache key to `mock-draft-listed-2`, and return false when `readAt` is more than 15 minutes old. Cost: after 15 quiet minutes the first reader sees no listing once. If the lead prefers the last known answer in an outage, keep the code and correct both comments. Add a test whose cache mock returns an old entry.

M2. Three gates have no off and on test at the place that applies them.
- components/site-search.tsx: no test renders `SiteSearch` with `mockDraft` true or false, and none checks that components/site-header-controls.tsx passes it. mock-draft-nav-flag.test.tsx checks `buildNavTree` only. Dropping `mockDraft={mockDraftOn}` from either search box passes every test.
- components/site-footer.tsx: the test sets the prop on `SiteFooter`. Nothing tests that `SiteFooterWithLayout` reads the switch and passes it.
- app/about/page.tsx: the tool count has only a source text check for a forbidden function name.
- Fix: in components/site-search.test.tsx type "mock" with the prop off and on, and expect 0 and 1 links; in the nav flag test check the prop on both search boxes; call `SiteFooterWithLayout()` with the switch off and on and check the prop; test the about count off and on.

M3. The stubs leave no page test that draws a bar.
- Where: page.test.tsx of on-the-clock, manager-pulse and the draft guide, and cockpit-home.test.tsx.
- The stated cause is right: `renderToStaticMarkup` cannot wait for an async component. No real failure was found behind the stubs. But "sits on its page once" in mock-draft-bar.test.tsx only looks for `placement="..."` in the source, so it does not check "once" or the position, and a bar in the wrong branch passes.
- Fix: in those four tests remove the stub, mock `isMockDraftListed`, and draw with `renderToReadableStream`, which four League Pulse tests already use. Assert no /tools/mock-draft link in the bar while off and exactly one bar heading while on, in both Manager Pulse branches.

M4. "No draft to track yet?" is untrue for many readers of its page.
- Where: lib/mock-draft/bar-copy.ts, `draft-tracker`; app/my-beacon/draft-tracker/page.tsx line 109.
- Failure case: a member with three saved drafts reads "3 saved drafts", then "No draft to track yet?".
- Fix: heading `Practice before your next draft`. Keep the line.

M5. "Start a superflex mock draft" does not do that.
- Where: bar-copy.ts, `guide-superflex`. The link opens /tools/mock-draft with nothing set, and /mock-draft/new then starts from the reader's saved format, which may be 1QB. A screen reader user picking from a links list is told something untrue.
- Fix: button `Start a mock draft`. Heading and line stay.

M6. The rankings bar claims a link to "these rankings" that does not exist.
- Where: bar-copy.ts, `rankings`; app/rankings/page.tsx line 145.
- /rankings is a list of formats, redraft included, and the boards follow the reader's chosen source. The room is dynasty only and always uses FF Beacon values. "Where other people want the same players" is also untrue for someone drafting alone against the computer.
- Fix: heading `Practice a dynasty startup draft`; line `Draft in a live room. The computer picks for any team nobody takes.`

## Low

L1. `guide-dynasty` line: "Pick a lane, build a core and see the grade" is a group of three. A free account is needed and is not mentioned. Fix: `Pick a lane and see how your team grades. It is free with an account, and no league is on the line.`

L2. `guide-rookie`: "a new league" should say dynasty, because a redraft league has no startup. "Every player is available" is not always true, since some startups hold rookies back for a separate draft. The heading is also a question used as an opener, which the copy rules forbid. Fix: heading `For a new dynasty league`; line `The first draft is a startup, where teams build their whole roster. Practice one now. Rookie drafts are coming soon.`

L3. `trade-calculator` heading "Starting a new dynasty league?" is the same question form. Fix: `For a new dynasty league`. The line is true: Signal Check always prices on FF Beacon values, whatever source the reader chose, and so does the room. Clearer line: `Practice the startup draft first. The room uses the same FF Beacon values as this calculator.`

L4. `on-the-clock` line: "the same scale you see here" is unclear, because a guest or anyone without a graded draft sees no scale on that page. Fix: `The Mock Draft Room runs a dynasty startup draft on a clock. Its grades use the same scale as On The Clock grades.` The claim itself is true in this working tree: both call `gradeDraft` in lib/draft-grading. It must ship in the same release.

L5. `custom-rankings` line: "Ranking players is one half of the work" is filler and an invented measure. Fix: `A mock draft shows you which players are still there at your pick.`

L6. `my-signal`, `manager-pulse` and `guide-dynasty` promise a grade. An admin can turn grades off alone (`settings.grades.enabled`, lib/mock-draft/server/read-results.ts), and the results page then says they are switched off. True with grades on. Fix: add to the launch checklist that the grades switch stays on, or drop the grade sentences when it is turned off.

L7. A bar sits under a live draft. On The Clock opens its room on the same page, so app/tools/on-the-clock/page.tsx line 176 shows the bar below an open draft, while spec B3 says no bar on a live draft. The spec also names this exact position, and the feature list is there too. Fix if the lead wants the rule kept: draw the bar only when `parseRoomTarget(params.league, params.view)` names no room. A room opened by click without an address change would still have it.

L8. The methodology link now falls under the bar's heading for heading navigation, on On The Clock (line 177) and the trade calculator (after line 292). Fix: put each bar after that paragraph.

L9. Already open tabs and direct database changes do not follow a save at once.
- The header, footer and search sit in the root layout, which a click between pages does not fetch again. An open tab keeps the old listing until a reload. A click then gives the 404, so access is safe. No change needed; do not promise "at once" for open tabs.
- Setting the switch with SQL skips the save action: up to 5 minutes for the lists, plus one stale view, and up to an hour for the llms files and the sitemap. Fix: at launch turn it on with the form at /admin/mock-draft. It is off in the database now.

## Placement by placement: how it is drawn and how a save reaches it

`isMockDraftListed` caches under the tag `mock-draft-listed`. saveMockDraftSettings calls `revalidateTag` on that tag, so the next request reads the new value. "Per request" below means the page is drawn for each visit and only that one read is cached.

- Home bar and home cards: per request (force-dynamic). Tag.
- My Signal bar: per request, same route. Tag.
- On The Clock, custom rankings, Manager Pulse, trade calculator, rankings: per request (force-dynamic). Tag.
- Draft tracker and the /my-beacon tile: per request (session read). Tag.
- Dynasty, superflex and draft guides: per request (force-dynamic). Rookie guide: per request (reads searchParams). Tag.
- /tools and /about: per request. Tag.
- Header menu, section menu, search, footer: per request, in the root layout. Tag.
- /llms.txt, /llms-full.txt, /sitemaps/core.xml: stored for an hour, uncached switch read, each cleared by `revalidatePath` in the save, with no outside cache allowed. An unreadable switch gives no mention in the llms files. The sitemap fails on purpose, so Next may keep serving its last copy.

No page changed rendering mode. The root layout already reads cookies, and the last build's prerender manifest holds only the text, feed, manifest and sitemap files. Spec B4's "prerendered guides" is out of date. The cost is one shared cached read that the header already makes.

The bar is imported only by server components. A settings read that throws with nothing cached is caught and hides the bar.

## Checked against the design and accessibility rules

- Each bar is a section named by its heading: h2 everywhere, h3 in the dynasty guide under its h2. No second h1 and no skipped level found in the source.
- The home bar follows the hero and its h1. The My Signal bar follows the reader's leagues.
- The link is at least 44 px tall. In the thin bar the focus outline is white on violet. By token math, white is about 7 to 1 and lamp about 6 to 1 on violet. Tokens only, no radius, no gradient, nothing hidden on a phone.
- One bar per page in the source. On the home page the bar and the card both say "Start a mock draft" and go to the same place, which is allowed.
- Not checked by eye: no browser pass at 360 px or in either edition.

## Copy that passes

- `home`: true, including "Redraft and rookie drafts are coming soon", which the owner asked for.
- `my-signal` and `manager-pulse`: true while grades are on (L6).
- `guide-draft`: true. A timer is a room setting; "No timer" is also a choice.
- Superflex is offered in setup. Making a room has no membership check, only sign-in, rate limits and an open room limit.
- All bar copy is plain ASCII and American English.

## Registry and layout

- The entry registers like the others: menu, search terms, catalog, home card, icon, and the footer Tools column through TOOLS_NAV.
- A layout with no saved row already puts Mock Draft after On The Clock, from the code defaults.
- The live saved row (read only query) predates the tool, so it is added at the end. In the menu, footer and /tools that is after Free Agent Finder. In the home cards On The Clock is already last, so Mock Draft already lands right after it. The builder's "all three lists" is one too many.
- Admin step: at /admin/site-layout move Mock Draft up two places in "Main menu tools" and two in "All tools page", then save. Do not use the match button on the homepage cards: it would reorder the owner's cards.
- Code option: `normalizeOrder` in lib/site-layout/order.ts could insert a missing entry after its nearest earlier neighbor in the default order. That changes the rule for every future tool and the test "comes last on a saved order that predates it", so the admin step is the smaller choice.

## Limits of this review

lib/mock-draft/listing.ts and its test were never committed, so they could not be compared line by line. From the MD-T052B reports, the places they covered (menu, tools page, llms files, sitemap) each still have a gate and an off and on test.

## Checks run

- npx tsc --noEmit -p . : clean.
- npx eslint on the reviewed files: clean.
- npx vitest run on the bar, listing, page, layout, llms, sitemap, guard and naming tests: 180 files, 1543 tests pass.
- One read only database query. No writes, no code edits.
