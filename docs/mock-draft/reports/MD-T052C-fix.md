MD-T052C fix: all nine review findings resolved

No database access, no migration, no route added. Nothing was run in a browser.

FIXED

- M1: the setup page no longer reads ADP dates. They travel in the GET /api/mock-draft/boards answer (lib/mock-draft/server/board-choices.ts), from one paged rankings read per format and one snapshot read per ADP key list. While waiting, no date sentence. A failed read, or a failed request, says it did not load. The route file, its order and routes.test.ts are unchanged.
- M2 and M3: the sentence names only what was carried, then the usual settings, then the missing format sentence when it applies. With no format list at all, no format is called gone.
- L1: both sources are in the cache key.
- L2: setup says "Has not changed since at least {date}." when no different day was found. A room pool stores no date in that case (see below).
- L3: "The picture could not be copied. Try again, or use another browser."
- L4: the three copy button cases, plus the refused clipboard with the prop off.
- L5: the four lib/ files are checked, and the full set of files linking to the results page and the landing page is compared.
- L6: the sign-in path keeps the five keys only, through safeRedirectPath.

DECISIONS

- The boards answer carries the dates for the room's board picker too, which does not use them. They are kept for one hour.
- adp_as_of is a date column with no room for a "since at least" flag, so a new room with no change found shows no date sentence, never the oldest date. Showing the "since at least" sentence in a room needs a new column. Rooms already stored keep their value.
- "Filled in from your last draft" is the review's wording. It is also shown when an older draft is run again.

CHECKS

- New tests before the fix: 26 failed across 8 files. The link tests passed at once, because no link was wrong.
- npx vitest on the mock draft folders, the copy and share strip tests, lib/site.test.ts and the guard and naming tests: 119 files, 2112 passed, 8 skipped.
- npx tsc --noEmit -p . and npx eslint on the touched folders and files: clean.

UNVERIFIED

- No browser, screen reader or phone width check. No load time was measured.

FILES

New: app/mock-draft/new/new-room-form.test.tsx
Changed: app/mock-draft/new/page.tsx, new-room-form.tsx, page.test.tsx; app/api/mock-draft/snapshot-privacy.test.ts; lib/mock-draft/pool-loader.ts and test, server/board-choices.ts, server/cards.test.ts, run-again.ts and test, page-links.test.ts, types.ts; components/mock-draft/setup/setup-form.tsx and test, draft/order-control.tsx; components/copy-image-button.tsx and test; docs/mock-draft/design-spec.md
