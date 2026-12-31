Build report L-SEO-04-1 (issues 1040, 1039, 1041, 1038, 1542)

1040 Share picture uses the visitor's settings: built
- New lib/og/share-picture-settings.ts: format and source come from the address, else the site defaults; both are always passed to the loader, so preferences and cookies are never read. Unknown format or malformed source gets the default. An unreadable source list throws. Breakdown answers with the no-store "Comparison unavailable" card; start-sit draws its existing fallback card, which is kept for 60 seconds (rule unchanged by this work).
- app/api/og/breakdown/[a]/[b]/route.tsx and app/api/og/start-sit/route.tsx use it (sibling fixed per verifier). loadBreakdownCore and loadStartSitBoard unchanged. Both routes keep the cookie-bound client, so middleware and its test are unchanged. Rate limits and no-cache rules kept.
- Tests: lib/og/share-picture-settings.test.ts (new, 4). Both route tests mock the helper; the "ignores an unknown league" expectation changed on purpose from undefined to the default.

1039 Smaller first load: built. Bundle size NOT measured (no build).
- components/donate/donate-launcher.tsx: DonateForm is lazy, fetched on hover, focus, touch or open. Trigger, dialog and heading stay. While loading: role="status" "Loading the donation form". On failure: role="alert" "The donation form could not load.", buttons "Try again" and "Open the donation page" (/donate).
- components/site-search.tsx: only the result rows moved out (new site-search-results.tsx and site-search-types.ts). Trigger, dialog, field, shortcut and live region stay in the first load. Rows are fetched on hover, focus, touch or open. Until they arrive the status says "Searching" and no listbox is referenced. A failed download says "Search is not answering right now. Try again." (existing sentence).
- The search saving is likely small (rows only; SEARCHABLE_TOOLS stays for matching).
- Not tested with a real screen reader or browser.
- Tests: donate-launcher.test.tsx (new); site-search.test.tsx preloads the rows chunk. No test of either download-failure path.

1041 Headline shift: built
- app/globals.css: @font-face "Big Shoulders Fallback" (Arial Bold and metric twins), size-adjust 69.5%, ascent 141.8%, descent 30.9%, line gap 0. Added to the three stacks there and tailwind.config.ts; comment in app/layout.tsx updated.
- Measured from assets/og-fonts/BigShoulders-Black.ttf (900) against Windows arialbd.ttf, English letter frequencies: capitals 0.4261 vs 0.6135 (0.695), lowercase 0.841. Capitals used because headlines are uppercase.
- Phones with none of the listed local fonts (many Android) still fall to Arial Narrow or sans-serif. Not checked in a browser.

1038 Pages waiting on Discord: built, both the full and the interim step
- New components/discord-cta-slot.tsx and member-hero-cta-slot.tsx: Suspense boundaries. The fallback is an invisible copy of the same size, not focusable and not read, so no focused control is replaced.
- components/rankings/rankings-view.tsx and all 14 guide pages (13 guides and the index) use them; none awaits Discord in the page body.
- lib/discord-membership.ts: timeout 8 s to 1.5 s; "unknown" is kept 1 minute (still in process). Two tests in lib/discord-membership.test.ts updated on purpose, as the verifier expected.
- Without JavaScript the invitation may stay invisible if the answer is not ready when the first HTML is sent.

1542 Storage time for /img: built
- next.config.ts headers(): /img/:path* "public, max-age=86400, stale-while-revalidate=604800". Added only; the other builder's redirects untouched. Live header not checked.

Shared files
- The guide pages, rankings-view.tsx and app/layout.tsx also carry other builders' uncommitted edits. Mine are additive or limited to the invitation block; nothing was reverted.

Checks
- eslint on my files: clean.
- vitest (guard, naming, app/guides, components, discord-membership, og, app/rankings): 260 files, 2108 tests passed. Earlier targeted run of lib/seo, lib/breakdown, middleware and who-should-i-start passed apart from the search test since fixed.
- tsc: no errors in my files. Errors elsewhere (not mine): lib/commerce/deliverables.test.ts, lib/league-relay/post.ts, lib/would-you-rather/discord-ingest.test.ts.

DATABASE STEP: none. DASHBOARD STEP: none. OWNER TEXT: none. OWNER QUESTION: none.

New visitor-facing sentences (quoted above): "Loading the donation form", "The donation form could not load.", "Try again", "Open the donation page".

Noticed, not fixed
- Home, tools, about and other pages still await isDiscordMember() in the page body (now capped at 1.5 s).
- components/discord-cta-section.tsx is also used on many of those pages and could move to the slot.

Review fixes
- 1 (donate): Try again focuses the panel heading (tabIndex -1) before it goes away. Opening the panel after a failed download makes a new lazy form, including when the failure landed after the panel was closed.
- 2 (search): Arrow keys and Enter act only when the result rows are drawn.
- 3 (tests): breakdown route asserts the site format and source reach the loader; donate covers a failed download, Try again and focus; search covers keys while the rows are not drawn. 3 files, 14 tests passed; eslint and tsc clean.
- Corrected the 1040 sentence about the start-sit card.
