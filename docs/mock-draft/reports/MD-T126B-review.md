# MD-T126B review: likely gone, running thin, queue alerts, win now meter

No high findings. 9 medium, 8 low. "Proven" means I made it happen in a throwaway test or a
simulation outside the project. The rest is from reading the code. Nothing was seen in a browser.

## 1. The computer drafts exactly as before

Yes. Compared with the copy of the engine saved on 2026-12-31 at 22:12, before this work:
- I ran the old and the new `chooseCpuPick` on the same rooms: 96 drafts, 23,040 picks, four
  formats, three lineups (usual, two TE, two QB), snake and linear, all three modes. 0 different
  players and 0 different reasons.
- `cpu.ts` is the same file, byte for byte. In `starter-need.ts` the body of `runningOutOf` moved
  into `supplyAt` unchanged, and `lastCallOf` and `scarcityOf` now count with `heldBySeat` (the
  MD-T093 fix). No exported function the engine calls changed behavior.
- The pool changes in the same period (player card work) only add fields. The engine does not
  read them.
- The fixed-seed engine tests and cpu-rules.test.ts pass.

## 2. Likely gone: fresh measurement

New seeds and modes dealt at random, which the builder's script does not do. Half snake, half linear.

| Rooms | Drafts | "Likely gone" went | "Could go" went | "Should be there" stayed |
| --- | --- | --- | --- | --- |
| All computers | 60 | 84% | 48% | 74% |
| Half drafting by ADP | 40 | 83% | 45% | 77% |
| All computers, rounds 1 to 5 | 60 | 84% | 43% | 84% |
| All computers, rounds 6 to 10 | 60 | 88% | 55% | 66% |
| All computers, rounds 11 to 20 | 60 | 82% | 50% | 72% |

The measurement is sound and not overfit in any way that matters: 84 against the reported 87, the
other figures within 2 points. The worst single draft was 70 percent for "Likely gone". One limit:
the same four player pools, and no rooms of real people. Cost in Node: marks 0.2 ms, supply
0.2 ms, ages 0.1 ms a pick. It is worked out on a new pick, not on a clock tick or a chat line.

## Medium

M1. "Should be there" claims more than it can in the middle rounds.
- Where: `lib/mock-draft/gone-before.ts`, GONE_RULE.
- In rounds 6 to 10 one in three of these players goes (66 percent stayed).
- Fix: set `maybe: 2.5`. Measured on the same fresh drafts: 78 percent stayed over the whole
  draft, 72 percent in rounds 6 to 10, 76 percent after. "Could go" then went 41 percent of the
  time. "Likely gone" does not change. Update the figures in the test comment.

M2. "Only likely gone" leaves an empty list on your own turn. Proven.
- Where: `draft/draft-view.tsx`, `goneOnly`, and the empty text in `available-table.tsx`.
- The button stays on from turn to turn. With under 3 picks to wait nobody is marked. In a 12
  team snake, seats 1, 2, 11 and 12 meet that on every second turn. They see "No players match.
  Clear the search or choose All." with the clock running, and All does not help.
- Fix: `goneOnly = hasTeam && onlyGone && read.marks.size > 0`, so the whole list shows when there
  is nothing to mark. When marks exist but none match, say "No one here is likely gone. Press Only
  likely gone to see everyone."

M3. With that filter on, a pick by someone else moves focus to another player's button. Proven.
- Where: the same filter with `useRowFocusKeeper` in `available-table.tsx`.
- Focus on "Queue Player 2". A pick lands, his mark goes from "Likely gone" to "Could go", his row
  leaves, and focus is on "Queue Player 3" with nothing said. The next press queues someone else.
- Fix: hold the set of ids from the moment the filter is pressed, and drop a row only when the
  player is drafted. Renew the set when the reader's turn starts or the button is pressed again.

M4. The spoken count is wrong while that filter is on. Proven.
- Where: `setFilter` and `setSearch` in `draft/use-available-list.ts`.
- With one row on screen, pressing QB said "Showing 14 quarterbacks."
- Fix: pass the "only these ids" set into `useAvailableList`, so `matching`, `total` and both
  spoken counts use it. This is also the clean place for M2 and M3.

M5. A pressed position button shows no keyboard focus.
- Where: `draft/supply-strip.tsx`, the pressed classes `outline outline-2 -outline-offset-2
  outline-accent`.
- These classes come after the site's `:focus-visible` rule and have the same weight, so they
  replace it. A pressed button looks the same with and without focus (WCAG 2.4.7).
- Fix: mark the pressed state without an outline, for example the filled look of `.ss-seg`
  (`bg-ink text-ground`, with the small text in the same color), or `shadow-none` and a 2 px
  `border-accent`. Leave `outline` for focus.

M6. Queue losses pile up as separate spoken lines.
- Where: `madePickLine` in `lib/mock-draft/announce-lines.ts`, and `announce-queue.ts`.
- Each lost player is a "notice". Notices are never summed up and a turn message does not clear
  them. In an Instant room, four queued players gone in a row are four lines of about 4 seconds
  each, which go on after "You are on the clock".
- Fix: add a kind "lost" that carries the name. When two or more wait, join them as the snapshot
  path already does ("Taken from your queue: A, B and C."), and let a turn message do the same in
  place of reading each old pick line.

M7. The box of players at risk has no limit.
- Where: `draft/risk-line.tsx`, rows from `riskRows` in `draft-view.tsx`.
- Someone who queues 12 top players gets 12 rows of 44 px over the list at the start of each
  turn, which pushes the list down most of a phone screen.
- Fix: show the first 3 in queue order, then "and 9 more in your queue." as text. Keep the full
  count in the heading.

M8. A phone has two position choosers, one above the other.
- Where: `draft-view.tsx`, SupplyStrip and ListFilters.
- The spec puts the strip in place of the QB, RB, WR and TE chips on a phone. Both are there, so
  the strip, its three line note, the search, the chips and the filter button all come before the
  first player. By the class sizes that is about 500 px (not measured on a screen). A screen
  reader meets the four positions twice, as "Good starters left" and as "Show".
- Fix: below lg, leave those four chips out of ListFilters when `read.supply` has them. All,
  Rookies, Rookie picks, K and DEF stay. Put "Show only" in the strip's group name: "Good starters
  left. Press one to show only that position."

M9. The room still redraws the whole list on every event (MD-T125 M9), and the strip's memo never works.
- Where: `available-table.tsx` rows, and `setFilter` in `use-available-list.ts`.
- `setFilter` is a new function on each draw, so `memo(SupplyStrip)` always redraws. A chat line
  redraws DraftView, every row, its new mark and the strip. The sums are cheap. The drawing is not
  measured, as the builder says.
- Fix: `useCallback` for `setFilter` (it can read `latest.current`). Move a row into a memo
  component with plain props (row, mark, wanted, allowed, busy), and wrap DraftView in memo with
  stable handlers from the shell.

## Low

L1. The win now meter says its words twice. `visuals/window-meter.tsx`: the picture is named "Win
now or later: leaning win now." and the next line reads "Leaning win now." In Teams that is 12
times. Fix: move the bold words inside the role img box, and leave only "Team age 28.0, room
average 26.0." outside it. They are still seen, and read once.

L2. The meter starts a little early. After 3 picks 47 percent of Balanced teams read as a lean, and
37 percent after 5. At 8 it is 23 percent. It does not swing to an extreme: 2 to 3 percent of teams
are at an end, and one pick moves the needle 0.13 of the scale at most in nine of ten cases. The
pick that is a team's fourth changes the word 14 percent of the time. Fix: MIN_COUNTED 5 in
`team-window.ts`. The cut of 1 year and the 8 pick note are right for all three modes (after 8:
Competitor 75 percent win now, Rebuilder 90 percent build).

L3. A queued player taken with the last pick of a round never shows in the "Taken" list. Proven.
`sameRound` in `draft-read.ts` is already false when the draft moves to the next round. Fix: keep
him until `teams` picks have passed: `currentPickNo - pickNo <= teams`. Also take ids out of
`wanted` in `use-draft-read.ts` when their pick is undone. Otherwise a player you later remove from
your queue can come back as "Taken from your queue".

L4. Blank means "safest", and nothing says so. A player further down has an empty "Next pick" cell,
while a nearer one says "Should be there". Fix: add to GONE_EXPLAINER "No words means he is further
down the list." Show the explainer in the board tray too, which has the marks and no note.

L5. A spoken warning can repeat. `supplyWarning` joins positions in one key, so "RB-thin-TE-thin"
after a reconnect does not stop "TE-thin" later. Fix: one key for each position and level, checked
before the lines are joined.

L6. One toast stack, two names. With a chat message and a queue toast together the region is "New
messages". Fix: "New messages and draft news" when both are there. The change to `toast.tsx` is
otherwise safe: the only other caller is the chat (`use-chat-toasts.ts`), which does not pass
`news` and gets the same words as before. Its tests pass.

L7. When the "next best" player under a taken one is drafted from under focus, focus goes to the
queue heading with nothing said. `taken-targets.tsx` passes no `onRowGone`. Fix: say "X was just
drafted." unless the room read it, as the other lists do.

L8. `draft-tray.tsx` line 555 gives GoneMark the class `block`, which loses to its own
`inline-flex`, so the mark sits beside the name and not under it. Fix: wrap it in a `div`.

## The phone list row at 360 px

It is full but not broken, by the class sizes: about 125 px are left for the name, and the longest
mark needs about 118 px on one line. Nothing is hidden. Keep it at one mark line and add nothing
more to this row. Needs a look in the browser at 360 px with a long name and an injury flag.

## The builder's two calls

**"Queue" or "Target": keep "Queue".** Sleeper and most draft rooms use the word, it is what
autopick follows, and every spoken line already says "from your queue". "Target" also means a pass
thrown to a receiver in fantasy football. If the owner prefers it, only words change, no data:
- Button "Queue" to "Target", and its name "Target X": `player-parts.tsx`.
- "Your queue" to "Your targets", "Go to your queue" to "Go to your targets", "Queue (3)" to
  "Targets (3)", tag "Queued" to "Target": `queue-panel.tsx`, `draft-view.tsx`, `phone-sheets.tsx`,
  `board/draft-tray.tsx`.
- "Your queue is empty. Press Queue on a player to line him up." to "You have no targets. Press
  Target on a player to add him.": `queue-panel.tsx`, and the short form in `draft-tray.tsx`.
- "added to your queue, number 2" to "added to your targets, number 2", and the same for removed
  and moved: `draft-view.tsx`, `queue-panel.tsx`, `draft-tray.tsx`.
- "in your queue" and "from your queue" to "one of your targets": `risk-line.tsx`,
  `taken-targets.tsx`, `use-draft-read.ts`, `lib/mock-draft/announce-lines.ts`.
- "Your queue was not saved." and the autopick note: `room/use-own-view.ts`,
  `computer-explainer.tsx`. Tests that check these words change with them.

**"If you wait" in the player card: add it.** The card has a Draft button, so it is where many
people decide. On your own turn, when he is likely gone: "If you wait, Malik Nabers is likely gone."
(the same words as the Best available card). On your turn when he could go: "If you wait, Malik
Nabers could go." Nothing at any other time or for a drafted player. Files: a `gone` prop in
`player-card.tsx`, drawn above the Draft button as plain text, and in `room/room-shell.tsx` pass
`read.turn?.onClock ? read.marks.get(entryId) : undefined`. `room-cards.tsx` passes it on already.

## Files saved by two agents

`draft-view.tsx` and `room-shell.tsx` are whole. Compare, lineup preview, stacks, `team`, `teams`,
`mine` and `lineup` from the player card work are wired, and so are `read`, `window`, the risk box
and the strip. No duplicate props.

## Rules checked with nothing to report

Queue changes do not touch autopick. The queue's Draft button is always drawn and keeps
`ss-btn-waiting`. Warnings respect the "Off" setting. No hex colors, rgb, gradients, rounded classes
or non-ASCII characters in the files searched. The order rule is right for snake, linear and third
round reversal, and gives no marks when no pick is left. There are no trades in a mock room, and the
order is fixed once the draft starts.

## Checks

- npm run typecheck: no errors.
- eslint on lib/mock-draft, components/mock-draft, components/toast.tsx and the script: clean.
- vitest on the three mock draft folders, the toast, and the guard and naming tests: 155 files,
  2,482 passed.
- Not checked: anything in a browser or with a screen reader, drawing time, the layout at 360 px,
  and both editions on screen.
