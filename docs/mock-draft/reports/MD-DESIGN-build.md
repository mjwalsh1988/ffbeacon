# MD-DESIGN: design specification

## Files

- Created `docs/mock-draft/design-spec.md`.
- Created this report. No code touched.

## Decisions where the plan was silent or changed

- The clock band is sticky at every width, so the right rail has no second
  clock (12.3 item 4 listed one).
- The room's phone bar replaces the site tab bar while drafting. This needs a
  small change to `components/app-shell/sidebar-state.tsx` and
  `components/mobile-tab-bar.tsx`, which MD-T060's brief must name.
- `use-row-handoff` is typed for the Draft Tracker and cannot be reused. The
  spec asks for a new hook on the same principle.
- Live regions outside a modal dialog may go silent, so each room dialog holds
  its own announcer outlet. Only the newest one speaks.
- Injury flags are a square, a diamond and an octagon.
- The tray is sticky and in the page flow, which replaces bottom padding on the
  board.
- Chat is read aloud only when it is closed, by default. Plan 12.5 names no
  default.
- Plan 21.2 replaced the 90 day limit on results, so the page states no end
  date.
- "Mock draft" in the league Draft Room is a button beside the view links.
- "Listed this week" in the injury sentence is left out: no date is stored.

## Data gaps for the lead to assign (spec section 21)

- `Seat.badge` needs style and label. A watcher needs a per-room key.
- `RoomPick` needs a "changed" mark.
- Names, positions, teams and slugs must be saved with the picks, because the
  pool is deleted when the draft ends and results stay for good.
- The pool snapshot needs the date ADP last changed.
- The player card route must return the slug and the count of projected weeks.

## Build order note

`player-parts.tsx` (T054), the announcer provider (T057) and the roster panel
(T056) are used by other screens. Build those three pieces first.

## Checks

- Searched the spec for non-ASCII characters and the banned words: none.
- Compared the copy and rules with plan sections 10 to 12 and 21.
- Early in the research a few read-only shell calls were chained, which the
  agent rules ban. Nothing was changed by them.

## Unverified

- Nothing was rendered. Sizes, sticky behavior, both editions and the announcer
  outlets need the browser and screen reader pass.

## Waiting for the owner

Nothing.
