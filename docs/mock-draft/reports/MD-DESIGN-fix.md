# MD-DESIGN: fixes to the design specification

Changed `docs/mock-draft/design-spec.md` only, plus this report. No code. Every
finding is applied. Where the applied text differs from the reviewer's, the
line says so. Section numbers are the spec's.

## Findings

A. High
- A1: 12.2, 6.1, 5.2, 13.2. Picking mode starts by itself for an empty team, with
  no Cancel. Following your ruling of no dialog per pick, Choose also skips the
  "Ask before I draft" confirm in this mode; "Undo last pick" takes it back.
- A2: 13.3, 11.5. Default is "All messages". The middle choice is defined.
- A3: 13.1, 13.2. The turn message carries the last pick. Changed further: only
  the two turn messages clear waiting pick lines, and nothing clears chat. A "30
  seconds left" warning would otherwise have dropped picks and messages.
- A4: 7, 7.3, 6.3. "Go to the draft tray", "Back to the board" and "Go to your
  queue". In the list layout "Back to the board" focuses the h2, since there is
  no scroll box.
- A5: new 13.5, new rows in 13.2, 0.7 now points at both sections.
- A6: 0.7. Top-layer check and overflow fix. Given to MD-T057, not MD-T052: it
  runs earlier and already edits `ConfirmDialog` for B15.

B. Accessibility
- B1, B2: 0.8 and 0.7 rewritten as the reviewer wrote them.
- B3: 13.1, 13.2. One line per pick, first match wins.
- B4: 13.3, 13.4. Shortcut setting.
- B5: 12.1. Plain text rows while live, controls while paused.
- B6: 9. The bubble moves with the flag. Second ref in `useTooltipDismiss`.
- B7: 3.3, 0.5, 12.1. Time words with no sr-only copy, from one helper,
  `lib/mock-draft/clock-words.ts`.
- B8: 6.4. One `tbody` per tier, `scope="rowgroup"`.
- B9: 6.4. `abbr`, and the "Details" column fallback for MD-T092.
- B10: 6.4. The word is always "Queue".
- B11: 7.1. `scroll-pl-20`, and the Round head cell is sticky.
- B12: 5.2, 17. Not sticky under 480 px high; 400 percent added to the checks.
- B13, B14, B15: 13.1, 6.4. Outlet rules, longer gap, `announcer` prop.
- B16: 3.5. An error link opens its step and `details` first.
- B17: 8. The summary holds the seat number and team name only.
- B18: 7.2. An h3, then its own `ol`, per round.
- B19: 6.5. Board rows are plain buttons; h3 headings in setup.
- B20: 11.1, 11.2. "More" states, Escape, focus return, one stop in Chat.
- B21: 5.2. Pulses for 4 seconds. Written as one animation value, because a
  separate count class can be reset by `animate-pulse`.

C. Fidelity
- C1: 9. "Listed this week." from `startedOn` within 7 days. Older dates read
  "Listed since Dec 3.", which the reviewer did not cover. Null leaves it out.
  Also noted: the bare date prints a day early in Eastern time, with the fix.
- C2: 9, 10.1. Order fixed, three arguments, non-injury statuses named.
- C3: 6.5. Format and scope on every board line.
- C4: 7.3. "TE1 in 2026".
- C5: 13.2. "picks first". Checked against `lib/mock-draft/order.ts`.
- C6: 3.3. 3RR help text.
- C7: 5.2, 7.1, 8, 12.3, 6.5, 17. All five states added.
- C8: 12.1, 22. Only the team on the clock.

D. Signal Sheet and code facts
- D1: 0.2. D2: 16. D3: 7.1. D4: 3.3. D5: 6.5. D6: 4. D7: 19. All as written.
- D8: 14. Copy for every `ShareStrip` prop and the `CopyTextButton` name. The
  names start with the visible label, as `share-strip.tsx` asks, so "Copy the
  draft results as text" became "Copy results: the draft as plain text".
- D9: 16, 20.2. The files named, plus four the review missed: `app/page.tsx` (a
  type error without its card), `lib/breadcrumbs.ts`, `lib/bookmarks/icon.ts` and
  `lib/sitemap/sections.ts`. `parse.test.ts` needs its shipped order updated; it
  is an ordinary test, not a guard test.

E. Copy
- E1: 0.5, 6.4. E2: 7.2, 11.4. E3: 6.6. All as written.
- E4: 14. "Reader" is unclear for an image route, so the address carries the
  seat (`?seat={n}`) and the rule is applied to the member in that seat. A reader
  with no team gets the page link only.

F. Buildability
- F1: 5.3, 6.6, 11.2. Draft text, scroll place and unread count live in the shell.
- F2: 6.1, 7.3. `useId`, one reason line in each place.
- F3: 0.6, 4. `/mock-draft/new` mounts its own provider; the room shell's covers
  the lobby.
- F4, F5: 20, 23. One owner per file, as you ruled.
- F6: 18.1, 18.2, 20. Described as built, from the code.
- F7: 21, 1. Data list redone against the types.
- F8: 3.3. F9: 2, the callback is removed. F10: 10.1. All as written.

## Ownership choices

- Later tasks only import, so `room-client.tsx` has to come after the views.
  MD-T052 therefore runs near the end, alone, and fills named slots.
- MD-T101, MD-T103, MD-T069 and MD-T068 run before the task that imports their
  file, out of number order. T015, T072, T057, T054, T056 keep your order.
- New files the review did not list: `card-host.tsx` (MD-T054),
  `clock-words.ts` (MD-T057), `three-rr-tag.tsx` and `board/round-arrow.tsx`
  (MD-T069), `injury-section.tsx` (MD-T101), `plan-tag.tsx` (MD-T103),
  `chat/moderation-confirm.tsx` (MD-T073).
- `lib/nav-tree.ts` has one owner, MD-T062, which adds the admin entry too.

## Gaps other tasks must close (spec section 21)

- Nothing records that a room paused itself because nobody was there.
- The shortcut setting has no column in `mock_draft_member_views`. It needs an
  additive migration.
- Neither the room types nor the `chat` event carries a watcher's member key.
- The player slug, the photo id for results, and the count of projected weeks
  are not in the types.

## Checks

- No character outside printable ASCII in the spec (script).
- Every `ss-`, `otc-` and `beacon-` class named exists in `app/globals.css`.
- Every code path named exists or is listed as a new file. No file has two
  owners, and every owner task is in the build order.
- Read the whole spec once after the main edits; the last small edits were
  checked by script only.

## Unverified

- Nothing was rendered and no screen reader was run. B9, B13, B14 and the stacked
  dialogs need the MD-T092 pass.

## Waiting for the owner

Nothing.
