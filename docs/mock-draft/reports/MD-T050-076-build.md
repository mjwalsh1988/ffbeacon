# MD-T050 setup form and MD-T076 Beacon Plus offer

## Files created (no existing file was edited)

- components/mock-draft/setup/setup-form.tsx
- components/mock-draft/setup/step-rail.tsx
- components/mock-draft/setup/choice-tiles.tsx
- components/mock-draft/setup/lineup-stepper.tsx
- components/mock-draft/setup/room-summary.tsx
- components/mock-draft/draft/plus-order-offer.tsx
- a .test.tsx beside each of the six

## Left for the page task (app/mock-draft/new/page.tsx)

- Not built, as the brief asked. PageBody, PageMasthead (eyebrow "Mock draft",
  title "Start a mock draft", description "Every choice is already filled in.
  Change what you like, then create the room."), then RoomAnnouncerProvider
  around SetupForm. Pass the h1 id as labelledBy, or the form names itself
  "Start a mock draft".
- SetupForm props: kindSlug, cpuProfile (with admin weights), formats,
  memberName, savedFormatSlug, prefill (leagueName, formatSlug, nearestFormat,
  teams, rounds, lineup), rookieClassYear, sourceName, adpAsOf, boardAccess,
  myBoards, staffBoards, boardsProblem, onSubmit.
- boardAccess must be the server answer the order route uses (setting, plan or
  mock_draft.publish_board). Staff with that permission then never see the offer.
- onSubmit(settings, ordering) returns { ok: true } or the createRoom refusal
  (message, errors, openRooms). The action calls createRoom(settings), then
  saves ordering for the new room when it is not { id: "values", formatSlug:
  null }, then navigates. createRoom does not take an ordering. The form stays
  busy after { ok: true }.
- Board rows carry mismatch text computed by the server for one format. The
  form does not tell the page when the format changes, so pass mismatch as
  computed for the default format or null. A board chosen at setup reports no
  skipped player count.

## Needs an existing file (not edited)

- lib/page-width.ts: add "/mock-draft" to WIDE_PREFIXES (design spec 0.9 and
  20.2, listed under MD-T050).
- components/membership/get-plus-link.tsx: design spec 6.5 asks for a newTab
  prop. Until it exists, plus-order-offer.tsx sets target, rel and
  aria-describedby on the rendered link in an effect, and shows "Get Beacon
  Plus opens in a new tab." When the prop lands (target="_blank"
  rel="noopener", sr-only " (opens in a new tab)"), replace the effect and that
  line with <GetPlusLink newTab />.

## Decisions where the plan was silent

- Room settings are checked with validateRoomSettings before onSubmit.
- A failed submit focuses the error summary (spec 3.5), whose links go to the
  fields. A server failure or the three room limit uses the same focused block.
- Radio groups are fieldset role="radiogroup" so aria-invalid is allowed on
  them.
- Enter on a radio does not submit the form.
- "Creating the room." is announced when the request starts.
- Two formats that would share a short tile name show their display names.
- The offer takes boardAccess and draws nothing when it is true.

## Checks

- npx tsc --noEmit -p . : clean
- npx eslint on the new files: clean
- npx vitest run components/mock-draft/setup
  components/mock-draft/draft/plus-order-offer: 6 files, 26 tests, all pass

## Unverified

- Nothing viewed in a browser or with a screen reader: layout at any width,
  both editions, focus outlines, the lg step behavior and the new tab link.

## Waiting for the morning

- Nothing. No database access, no migration.
