# MD-T015 to MD-T018 review

Findings only. Widths marked "estimate" come from the font sizes and padding in
the code, not from a browser.

## 1. Implementation

### I1. Low: the wiring of badges into both leaderboards has no test

- Where: lib/signal-scout/leaderboards.ts 343, 409, 524 to 530;
  lib/long-shot/leaderboards.ts 209, 283 to 288. Neither leaderboards.test.ts
  nor the Signal Scout route test mentions a badge.
- Wrong: the new badges argument is optional and defaults to an empty map, so
  a caller that forgets it compiles and passes every test.
  loadLeaderboardPreview (line 577, unused today) already leaves it out.
- Failure case: someone drops the argument from the mapRows call in
  loadLeaderboardView. All badges vanish and nothing fails.
- Fix: make badges a required argument (the preview resolves them or passes an
  empty map on purpose). Add one test per library that a listed member and the
  your-rank row carry their badge, and one that the board still loads with null
  badges when the user_roles read fails.

### I2. Low: the header comment is out of date

- Where: lib/signal-scout/leaderboards.ts 21 to 23, "every row returned carries
  only rank, display name, a signed avatar URL, isYou, and stats".
- Wrong: rows now carry a badge too, and this comment is the module's privacy
  statement.
- Fix: add the badge to the list, and say it is read outside the 60 second
  cache.

## 2. Security

### S1. Medium: the internal role name is sent to every leaderboard reader

- Where: lib/permissions/check.ts 120 (toBadge),
  lib/permissions/badge-styles.ts 22, and so both leaderboard payloads.
- Wrong: badge.roleName is roles.name, which sits in a service role only table
  and is shown only on the admin screens. Nothing prints it, and spec section 1
  says never to print it. It still reaches the browser in the page props and
  the leaderboards JSON.
- Failure case: the owner names a role "Trial moderators" with the badge text
  "Mod". The board shows "Mod", but the network response says "Trial
  moderators" beside that member's name.
- Fix: remove roleName from MemberBadge and toBadge. No component or mock draft
  module reads it; only tests do (check.test.ts, member-name.test.tsx,
  member-badge.test.tsx, leaderboard-panel.test.tsx). Do it now, before MD-T020
  onward stores the same object on seat rows.

## 3. Accessibility and layout

### A1. Medium: a long badge text can run over the score on a phone

- Where: components/member-name.tsx 19, with .ss-tag white-space: nowrap
  (app/globals.css 411), inside app/games/signal-scout/leaderboard-panel.tsx
  137 to 139.
- Wrong: badge text may be 20 characters (migration 0454, line 35). A tag that
  long is about 165 to 180 px wide (estimate) and cannot wrap or shrink. The
  Signal Scout name column is about 110 to 165 px at 360 px and in the desktop
  rail (estimate). The old name span clipped its content; the new wrapper does
  not, so the tag spills out.
- Failure case: a role with the badge text "Community Moderator" as a violet
  tag. On a 360 px screen the tag is drawn across the "You" tag or the points.
- Fix: let the tag wrap inside its box: add max-w-full and whitespace-normal
  with break-words to the tag in MemberName. Do not clip the badge text. Check
  a 20 character label at 360 px in the browser pass.

### A2. Low: the mark can be split from its label

- Where: components/member-name.tsx 22 to 36.
- Wrong: the image and the label are separate items in a wrapping flex row, so
  the row can break between them.
- Failure case: the reader's own row at 360 px, "Michael, Admin". Name, mark
  and label need about 124 px and the column has about 110 to 120 (estimate).
  The mark stays beside the name and "ADMIN" drops below it alone.
- Fix: wrap the image and label in one inline-flex max-w-full items-center
  gap-x-1.5 span, so they move down together. The spec lists the two as direct
  children, so note the change in the spec.

### A3. Low, needs a screen reader check: the comma may be its own stop

- Where: components/member-name.tsx 53 to 61 (the markup the spec asks for).
- Wrong: the children of a flex container become block level, the sr-only comma
  included. In NVDA browse mode, block level pieces usually read as separate
  lines, so arrowing may give "Michael", then ",", then "Admin" instead of
  "Michael, Admin". The tests strip the tags, so they cannot show this.
  Not tested with a screen reader.
- Fix: check with NVDA in the browser pass. If confirmed, use normal inline
  layout for the name, comma and badge where the name does not truncate, or at
  least move the comma inside the name's span so it is not a stop of its own.

### A4. Low: a violet tag has no edge on the reader's own violet row

- Where: components/member-name.tsx 11 with .ss-row-mine (app/globals.css 717).
- Wrong: tag fill, tag border and row fill are all the same violet. The text is
  still white on violet and readable, so this is not a contrast failure, but
  the badge no longer looks like one.
- Failure case: a member with a tag_violet role sees plain white text after
  their name on their own row, and a tag on everyone else's.
- Fix: in app/globals.css, give .ss-row-mine .ss-tag-violet a border of
  rgb(var(--c-on-violet)). Mock draft rows get the same fix.

## Checks run

- npx tsc --noEmit -p . : FAILS with 3 errors, none in the files under review:
  lib/mock-draft/cpu.test.ts 52, lib/mock-draft/pool-loader.ts 27 and
  lib/mock-draft/test-fixtures.ts 127 (projectedPoints and FINISH_SEASONS
  missing). They look like another agent's work in progress; the lead should
  confirm they clear.
- npx eslint on the files under review: clean.
- npx vitest run on the touched tests, both leaderboard libraries, the Signal
  Scout and Long Shot game folders and film-room-guard: 15 files, 125 tests
  passed. There is no guard.test.ts or naming.test.ts in those folders;
  film-room-guard.test.ts is the only guard there.
- Cache question: no key bump is needed. Badges are read on every request,
  outside unstable_cache, and the cached objects kept their shape.
- Not done: no browser or screen reader check.
