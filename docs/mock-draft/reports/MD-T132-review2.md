# MD-T132 second review: the draft tray after two fix passes

Read from the code. No browser was used, so sizes are worked out from the classes or quoted from the
builder's measurements. Verdict: no high finding. Fix 1 before the push. 2 is one class and can go with it.

## Findings

### 1. MEDIUM, fix before the push. Filters, Order and Supply open out of sight once the list is scrolled
`board/draft-tray.tsx` (the scroller, about line 584, and the FiltersButton, about 606),
`board/tray-toolbar.tsx:19` (UNSTICK).

The search line sticks to the top of the scroller, but what its buttons open stands at the top of the
list and scrolls away.
- Side, wide, phone: scroll down a few players and press Filters. The chips open above the view. The
  button turns dark and nothing else changes on screen.
- Bottom and tablet: press Order or Supply after scrolling. UNSTICK makes the whole line static, so the
  search, the pressed button and the panel all go out of view, with focus on the hidden button.

Before this task these tools were not sticky, so the fault is new. No test covers it. A screen reader
user still reaches the parts in order. A sighted customer sees a dead or vanishing button.

Fix, one handler on the scroller div (`id={bodyId}`), which covers all three buttons:

    onClickCapture={(event) => {
      // What these open is at the top of the list, and the line they are on stays in view.
      const opener = (event.target as HTMLElement).closest?.('button[aria-expanded="false"]');
      if (opener && toolbarRef.current?.contains(opener) && bodyRef.current) bodyRef.current.scrollTop = 0;
    }}

The attribute still says "false" at that moment, so closing does not move the list. Add a test: set the
body's scrollTop to 300, press Filters, expect 0; set 300 again, press it again, expect 300. The same
for Order in the bottom state. Then look at it once in the browser.

### 2. LOW. The injury flag's press area runs 6 px into the name's in the wide and bottom tables
`board/tray-table-row.tsx:68`. The flag reaches 14 px past its picture and the gap is 8.
Fix: on that line change `gap-x-2` to `gap-x-3.5`. Nothing else: the right side meets a cell with no control.
The older card (`tray-row.tsx:37`) needs no change. The position tag stands between the name and the
flag there, so the 6 px fall on the tag, which cannot be pressed. The builder's note is wrong on that.

### 3. LOW. Typing in the search box while scrolled can leave the first matches above the view
`board/draft-tray.tsx`. The box is sticky and the list goes back to 10 rows, but the scroller stays put.
Fix: `useLayoutEffect(() => { if (list.search && bodyRef.current) bodyRef.current.scrollTop = 0; }, [list.search]);`

### 4. LOW. On a phone, Escape inside the open Filters closes the whole tray
`board/draft-tray.tsx:245`. The file's own rule is one press, one thing. Can wait.
Fix: in `closeOnEscape`, if `filtersOpen` and focus is inside `filtersId`, close Filters, focus its button
and return. Order already closes itself first.

### 5. LOW. A refusal longer than two lines still moves the list, once
The space keeps two lines and a refusal is narrower than the turn lines by its bar. From the sizes about
70 characters fit at side 500. The space then stays that tall. No change needed now.

### 6. LOW. The last choice saved in a tab beats a newer one from another device
`room/use-tray-layout.ts:46`. Only until that tab is loaded again, and a press still saves rightly. Accept.

## 1. Rows

- Order read in the compact row: order, name, injury, position, team, age, ADP, beat rate, value, finish,
  PPG, next pick mark, Draft, Queue. All facts come before the buttons. Each figure is one text node with
  its label after it. Tab order is name, injury, N/A, Draft, Queue. N/A is drawn under the
  buttons and comes before them, which is sound as it belongs to the facts.
- "No finish" is in words in the compact row. In the other rows it is an N/A button with the reason.
- The N/A press area is under the photo, 44 by 44, and meets no control. Draft is 76 by 44 and Queue 98 by
  44, with 6 px between them.
- 13 px is the smallest reading size in the tokens (`xs` in tailwind.config.ts). Only tags and labels are
  11 px. Figures are in ink, and labels in muted ink on the tray's fill: about 9.4 to 1 at night and
  about 7.5 to 1 by day. Muted Draft is about 6.7 and 5.2.

Fields of the Draft tab, by tray state:

| Field | Where it is |
|---|---|
| Name, photo, position, injury, team, age, value, ADP, finish, PPG, beat rate, next pick mark | every state. The photo, which is decoration, is left out of wide under 1366 px |
| Small beat by week line | wide and bottom. In side 500, side 400 and phone: the player card only |
| Value bar | wide and bottom. Elsewhere the same value is the figure |
| Line where the value drops | Draft tab only, in no tray state. The values it comes from are in every row |

The beat line is acceptable: the card is one press on the name, in the same row, and has it as a chart,
words and a table. On the Draft tab too the line is hidden from screen readers.

## 2. Filters and the header

- aria-expanded, aria-controls and the name "Filters, 2 on" are right. Focus stays on the button, and the
  panel is next in the tab order. Apart from finding 1 this holds.
- A filter is never silent: the count is on the button in the sticky line, and the count includes the order.
- Search keeps the name "Search players", and the switch keeps "Players" and "Queue 2 players".
- The turn lines are plain text, not a live region. The room announcer is still the only speaker, and the
  Draft buttons still point at the same line by id. Nothing is said twice.
- Two lines are kept, and the "Your turn" tag is 19 px in a 20 px line, so a turn start does not change the
  height from 360 px up. Under 360 px the tag may wrap to a line of its own.

## 3. Plan items 22, 23 and 38: hold

- One `QueueButton`, 98 px, with its words untouched. Queue presses go through the same `changeQueue`.
- Off the clock the shared `DraftButton` is muted, `aria-disabled`, described by the reason, and says it.
- The confirm step and the pick call are unchanged. Nothing under lib/mock-draft or app/api that existed
  before is in the diff, so nothing the auto pick engine calls changed.

## 4. The stored choice and the restart: hold

- The key is the room code and the account id, both plain strings from the server page. A token refresh, a
  refocused tab or a page refresh gives the same strings, so the room is not restarted and cannot loop.
- It restarts only for another account, where the old session had to end. A pick already sent is still
  decided by the server.
- A guest or a suspended member gets a notice page and never the room or the tray. If the session ends
  during a draft, a tray press still works on screen and one line says it was not saved.

## 5. The tray in view without scrolling

Not a small change. About 872 px of site header, room header, clock band, view links and Board heading
stand over the tray at the top of the page. Filling the screen under the clock would mean folding the
room header and the Board heading away during a draft, and testing the sticky parts again. Recommend it
as a follow-up for the owner to decide, not for tonight. Until then "Go to the draft tray" is the way
there.

## 6. Tests

Six judged by reading. Each would fail without its change: every field in all six states; N/A in the first
columns of the compact row; the Filters button holding every tool, with its count; the turn in the header
and not in the list; another member not starting from the last choice; the pressed button staying the same
element with one line said.
- Gap: no test that the room restarts when `memberId` changes. Only the hook is tested.
- Existing tray tests changed only for intended changes: table rows, the new half height, the longer
  explainer, place passed as a prop. Figures lost their joined labels ("24.8 PPG") there, and
  tray-rows.test.tsx checks the labels of the compact row.
- No guard or naming test is in the diff.

## The 11 findings of the first review

All fixed by reading. 6 is replaced by the new card. 7 remains in the older card with its narrower gap.
9 has the small gap in finding 4 above. 1 and 2 brought in finding 1 above.

## Checks run

- `npm run typecheck`: exit 0.
- The eslint command of the brief, no warnings allowed: exit 0.
- vitest on the brief's folders with the guard and naming tests: exit 0.
- Not run: build, browser.
