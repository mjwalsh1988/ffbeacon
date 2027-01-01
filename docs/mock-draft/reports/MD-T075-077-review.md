MD-T075 and MD-T077 review: findings

1. THE HARD RULE AND CACHES

H1. High. app/admin/mock-draft/actions.ts:18. The llms files keep the mock draft sentence after the switch goes off.
What is cached, checked in the code and the last local build (.next/prerender-manifest.json):
- /llms.txt and /llms-full.txt are static files rebuilt at most once an hour (revalidate = 3600). They are the only two of the five surfaces in the prerender manifest. After the hour, the next visitor still gets the old copy while a new one is made, so on a quiet file the sentence can last longer than an hour.
- Both also send "s-maxage=3600, stale-while-revalidate=86400". A shared cache that honors it may serve the old text for up to a further day. I did not test how Vercel treats this header on these files.
- /plus, /about and /contact are NOT cached. The root layout reads cookies, so all three are built per request, and "revalidate" on them does not cache the page. Next 15 does not store a database fetch with no cache setting (patch-fetch.js, "auto no cache"), and the mock draft setting has no memo or tagged cache. They follow the switch on the next request. The build report is wrong about /contact and /about.
Dangerous direction: on to off. Example: the owner turns the switch on to try the feature, a file is rebuilt, the owner turns it off, and both files go on saying "Mock drafts are free." A deploy made while the switch is on bakes it in the same way. Off to on only shows the line late, which is harmless.
Fix:
- app/admin/mock-draft/actions.ts: when saved.ok, also call revalidatePath("/llms.txt") and revalidatePath("/llms-full.txt"). No call is needed for the other three pages. A new cache tag is not needed.
- app/llms.txt/route.ts and app/llms-full.txt/route.ts: change Cache-Control to "public, max-age=0, must-revalidate", so no cache outside Next keeps a copy that the call cannot clear. The hourly rebuild stays.
- Do NOT switch these routes to force-dynamic while that header stays: the header alone would then allow a CDN copy that revalidatePath cannot reach.
- Add a test beside the action: a good save calls revalidatePath for both files, a refused save does not.
- Changing the switch by SQL skips all this. Use the admin page.

M1. Medium. app/admin/membership/settings/actions.ts:100. The same two files print the date and the state of the ranking boards switch, and this save does not refresh them, though its message says "The change shows everywhere within a minute."
Failure: the owner moves the paywall date or turns the boards switch off, and the files give the old terms for an hour or more.
Fix: revalidatePath for both files here too. The membership settings are held in memory for a minute per server, so a rebuild on another server can store the old value for another hour. In both llms routes, read the row without the memo (a small uncached strict read passed to loadMembershipCost as "load"). loadBoardCost in /llms.txt needs the same.

M2. Medium. app/editorial-policy/page.tsx:218 and app/terms/page.tsx:353 (another task's edits, found while sweeping). Both describe the injury history, and the first says it is "on player cards". Only components/mock-draft uses that card, so once deployed they describe an unreleased screen with no gate. Neither says "mock draft".
Fix: gate both on isMockDraftEnabled, or hold them until launch. The CC BY credit must be up when the data is shown.

L1. Low. There is no test that joins the real switch to the llms files. app/llms.txt/route.test.ts mocks the whole cost sentence.
Fix: in app/llms.txt/settings-read-failure.test.ts, mock isMockDraftEnabled and check both files with it off, failing and on.

L2. Low. The switch is the only gate, so testing on the live site with it on publishes every line, and a search engine or chat app may keep a copy we cannot clear. Test on a preview that does not share the live settings row, or accept this for a short time.

Every new line has a gate that hides it when the setting is unreadable. getMockDraftSettings returns defaults with the feature off, and both callers also catch a throw. The sitemap, page JSON-LD, share image and nav carry no ungated product line. The glossary and guide uses of "mock draft" are general terms.

2. TRUTH OF THE COPY
How the date works: before 2027-02-01 00:00 Eastern isFeaturePremium is false, so any signed-in account can use boards in a mock. From then a free account is refused. A visitor before the date is told so in the /plus notice, the /plus section, the FAQ, and the about, contact and llms sentence. The masthead and the meta description do not say it.
Sentence numbers are from the build report.

M3. Medium. Sentence 1, before the date (lib/membership/plus-page.ts:110, used by the masthead and app/plus/page.tsx). It sells as a Beacon Plus benefit something every account has today. The meta description stands alone in search results, with no date and no word that mock drafts are free.
Fix: leave mock drafts out of the meta description. It is already long, the line pushes the price to the end, and search engines keep it after the switch goes off. Remove loadMockBoardsSold and its tests. In the masthead, use the state:
- Before: "From DATE, using your own rankings or a staff member's in a mock draft is part of Beacon Plus too."
- After: "With Beacon Plus you can also use your own rankings, or a staff member's, in a mock draft."

M4. Medium. Sentences 4, 6, 9 and 10 say "Mock drafts are free." Every mock draft route needs a signed-in account (app/api/mock-draft/route-kit.ts). The site says "free with an account" for the Game Plan.
Fix, "Mock drafts are free with an account." in all of them:
- 4: "A mock draft is a practice draft that does not count. Mock drafts are free with an account. With Beacon Plus you can use your own rankings, or a staff member's, as your player list." This also explains the term, as 12.18 asks.
- 9: "Mock drafts are free with an account. Until DATE, everyone can use their own rankings, or a staff member's, in them. From that date you need Beacon Plus to do that."
- 10: "Mock drafts are free with an account. You need Beacon Plus to use your own rankings, or a staff member's, in them."

M5. Medium. "A staff member's" (sentences 1, 2, 4, 7, 8, 9, 10) is true only while at least one staff board is offered. With none, a buyer finds an empty list.
Fix: make one offered staff board a launch check, and again before 2027-02-01. I did not read the database, so I do not know if one exists.

L3. Low. Sentences 6, 7 and 8 ("What stays free?"). Mock drafts come after the paid items, "themselves" adds nothing, and "in one" is hard to follow when heard.
Fix: add "mock drafts" to the free list ("Rankings, the trade calculator, the draft room, mock drafts, the other league pages, the games and the guides."), drop sentence 6, and end with:
- Before: "From DATE you need Beacon Plus to use your own rankings, or a staff member's, in a mock draft."
- After: "You need Beacon Plus to use your own rankings, or a staff member's, in a mock draft."

L4. Low. Sentence 5, "Until DATE, everyone can.", is a clipped fragment. Rewrite: "Until DATE, every account can do this."

Sentences 2 and 3 pass. All ten pass the punctuation, stock word, contrast frame, group of three and American English checks.

3. COMPLETENESS
The owner's rule (21.3 item 5) is that the copy ships before the paywall date, so nothing here blocks launch except the new tool's own page. Each needs the isMockDraftEnabled gate and a test for off and on.

M6. Medium. Required before 2027-02-01:
- lib/membership/ad-state.ts (HomeAd, loadHomeAd), components/membership/plus-home-offer.tsx and plus-home-strip.tsx: add a mock boards field and the sentence after the ranking boards one. home-game-plan-strip.tsx only passes the fields on and needs no edit.
- components/membership/plus-cockpit-line.tsx: both states. Before the date use sentence 9, after it the M3 "after" line.
- components/membership/member-status-panel.tsx, with app/my-beacon/membership/page.tsx: beside the boardLimit sentence.
- components/membership/locked-game-plan.tsx: beside the boardLimit sentence. It shows only after the date.
- lib/llms/llms-txt.ts:148: add " and lets you use your own rankings in mock drafts" when sold, passed in from app/llms.txt/route.ts. Today's text is incomplete, not false.
- app/terms/page.tsx and lib/legal/membership-facts.ts: owner's decision, below.

Not needed:
- components/membership/plus-overview-block.tsx: an ad for one league's Game Plan, with no ranking boards line either. Plan 12.19 names it, so the lead should record leaving it out.
- lib/email/membership-emails.ts and the other membership emails: none lists benefits. The ended email says only what happens to saved boards, which mock drafts do not change.
- The admin buyer view: already fed from the registry.
- The /plus share image: Game Plan only.

Proposed terms sentences for the owner, under "What a member can open", shown only while mock drafts are on and the ranking boards switch is on:
- Before the date: "Mock drafts are free with an account. Until DATE, any account can use its own ranking boards, or one offered by our staff, in a mock draft. From that date this is part of Beacon Plus."
- After the date: "Mock drafts are free with an account. Using your own ranking boards, or one offered by our staff, in a mock draft is part of Beacon Plus."
- Both: "If your membership ends during a mock draft, the rankings you already chose stay in that draft until it ends."
- When the settings cannot be read, say nothing about mock drafts.
The third sentence matches lib/mock-draft/server/member-view.ts, which keeps a copied board and checks access only on a new choice.

4. MD-T075, SERVER RULE

Suspended holder of publish_board: confirmed safe today. readBoardAccess has two callers, setOrder and readBoardChoices. Each is reached only from its route (order/route.ts, boards/route.ts), and route-kit.ts admit() runs suspendedJson before either. No fix is needed there. The suspension list fails open by design, so an unread list lets a suspended account through, as everywhere on the site.

L5. Low. The setup and room pages do not exist yet. If one calls readBoardChoices directly instead of through the route, nothing refuses a suspended member. Fix: that page must return suspendedPage() first. Put this in its brief.

M7. Medium. lib/mock-draft/server/board-access.test.ts does not cover the whole table. Missing:
- suspended free or paid account: "no". h.suspended is declared but never set to true.
- suspended publisher: "yes", with a comment that the route refuses first.
- the exact start: 2027-02-01T04:59:59Z is "yes" and 05:00:00Z is "no". features.test.ts checks this for other features only.
- sales off: still "no" after the date.
- membership order pending: "no". The picker's wording for it is covered in cards.test.ts.
- a failed permission read. The mock never fails, and hasPermissionForUser turns a failure into false.
Fix: add these six rows.

L6. Low. board-access.test.ts:91 tests something that cannot happen: loadMembershipSettings never throws. On a failed read it uses the last good copy, or defaults with the paywall already started. So on a server that has never read the row, before the date, a free account gets "no", not "unknown", and is told boards are part of Beacon Plus. The picker offers nothing to buy, because the default has sales off.
Fix: replace the settingsFail case with one that runs the real loader on a failed read and expects "no". Accept the behavior, since every gated feature fails closed this way.

CHECKS
- npx eslint on the eleven files (six code, five test): clean.
- npx vitest run on lib/membership, lib/llms, board-access.test.ts, components/membership, app/plus, app/llms.txt, app/about, app/contact: 71 files, 1511 tests passed.
- npx tsc --noEmit -p . : 8 errors, none in the reviewed files. All are in tests under lib/mock-draft that expect fields not in the code yet (projectionWindow, ownChange, resultsLost): draft-results.test.ts, which is outside lib/mock-draft/server, and server/advance.test.ts, server/cleanup.test.ts and server/room-projections.test.ts. They look like another agent's work in progress. The lead should confirm they clear.
- Not checked: the live site's cache behavior, and anything in a browser.
