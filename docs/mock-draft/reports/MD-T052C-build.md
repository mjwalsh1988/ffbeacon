MD-T052C build: small items left by the shell and results fix rounds

No database access, no migration, no route added. Nothing was run in a browser.

DONE

1. G1, ADP date on setup. readPoolAdpDate(db, formatSlug) is exported from lib/mock-draft/pool-loader.ts (the brief said lib/mock-draft/server/pool-loader.ts, which does not exist). It shares the pool's sampling code, so it gives the date a new room would show. Cached for one hour per format. app/mock-draft/new/page.tsx reads one date per offered format. SetupForm takes adpDates by format slug and follows the format chosen. A format with no ADP gets no sentence. A failed read says "The date it last changed did not load."
2. G3, links. No link differed. lib/mock-draft/page-links.test.ts checks that every quoted mock draft address in components/mock-draft, app/mock-draft and app/tools/mock-draft has a page or route, and pins the links into the results page, the room, setup and /tools/mock-draft.
3. "Run it again" is back. It carries teams, rounds, format, clock and draft order in the address (lib/mock-draft/run-again.ts). The setup page reads them again against the offered values and drops anything else. Setup says "Filled in from that draft. Check each step before you create the room."
4. Invite notice line is now "You will come back to this page after you sign in."
5. CopyImageButton has linkFallback (default true, so other pages are unchanged). ShareStrip passes it as imageLinkFallback, and the mock draft results set it to false. The button then reads "Picture not copied" and says "The picture could not be copied on this browser." No address is copied or shown.
6. design-spec.md sections 14, 15 and 16 updated to the built copy, plus the failed date sentence in the ADP row of section 6.5.

DECISIONS

- SetupPrefill: leagueName, formatSlug and nearestFormat are now optional, and it gained pickTimerSeconds and draftOrder.
- The results view prop newDraftHref is now runAgainHref. The finished page has no separate "start a fresh draft" link, as the spec has none. An unfinished draft still has "Start a new mock draft".

NOT CARRIED BY RUN IT AGAIN

The brief named five settings. Left at their defaults: starting lineup, team order, computer picking, computer speed, rookie picks and rookie rounds, who can watch, chat. The room name is left out on purpose. The stored room has all of these, so they can be added to the query later.

If the sign-in has lapsed on /mock-draft/new, the sign-in link returns to the plain form without the carried settings.

FILES

New: lib/mock-draft/run-again.ts, run-again.test.ts, page-links.test.ts, components/copy-image-button.test.tsx, components/mock-draft/results/results-share.test.tsx
Changed: lib/mock-draft/pool-loader.ts and test; app/mock-draft/new/page.tsx, new-room-form.tsx, page.test.tsx; app/mock-draft/[code]/results/page.tsx and test; components/mock-draft/setup/setup-form.tsx and test; draft/order-control.tsx and test; results/results-view.tsx, its test and results-fixtures.ts; invite-notice.tsx and test; components/copy-image-button.tsx; components/share-strip.tsx and test; docs/mock-draft/design-spec.md

CHECKS

- New tests run before the change: 15 failed and run-again.test.ts did not load. page-links.test.ts passed at once, because no link was wrong.
- npx vitest on app/mock-draft, app/tools/mock-draft, components/mock-draft, lib/mock-draft and the copy image, copy link and share strip tests: 103 files, 1521 passed.
- npx vitest on the guard and naming tests, lib/site.test.ts and the other callers of the button (team card, who should I start, leagues, leaderboards): 60 files, 475 passed.
- npx tsc --noEmit -p . and npx eslint on the touched folders and files: clean.

UNVERIFIED

- No browser, screen reader or phone width check.
- How long the setup page takes on a cold server: it now loads the player board once per offered format before drawing.
