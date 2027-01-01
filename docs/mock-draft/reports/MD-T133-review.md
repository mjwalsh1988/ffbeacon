# MD-T133 review: the Chat view

Read from the code. Nothing was looked at in a browser or with a real screen reader.
Widths below are worked out from the classes and are estimates.

Checks: typecheck exit 0. eslint on chat and room, zero warnings, exit 0. vitest on chat,
room, results, app/mock-draft, guard and naming: 46 files, 493 tests, all passed.

## Must be fixed before launch

1. HIGH. components/mock-draft/chat/log-panel.tsx:84-90. In the pick log the position tag and
   the line under it are drawn on top of each other.
   The name line is `flex flex-wrap`, and the line under it is pulled up 20 px (`-mt-5`) into
   the button's `pb-5`. That works only while the tag is beside the name. When the tag wraps to
   a second line (about 23 px tall, no padding under it) the pulled up line covers it.
   Case: a computer team's pick with a Steal or Reach tag. The name column is about 105 px at
   360 px and about 103 px at 1024 px, so "Bijan Robinson" plus its tag wraps. Long names
   without a mark are close too (about 184 px).
   Fix, both parts:
   - Line 84: `flex items-start gap-x-2 text-[15px]` (no wrap), and give PlayerNameButton
     `min-w-0 break-words inline-flex items-start pb-5`. EntryTag is already shrink-0.
   - Give the name the room: put the mark under the words where the log is narrow. Row grid
     `grid-cols-[64px_32px_minmax(0,1fr)] sm:grid-cols-[64px_32px_minmax(0,1fr)_auto]
     lg:grid-cols-[64px_32px_minmax(0,1fr)] xl:grid-cols-[64px_32px_minmax(0,1fr)_auto]`.
     Draw the mark's span only when there is a mark, with `col-start-3 row-start-2
     sm:col-start-4 sm:row-start-1 lg:col-start-3 lg:row-start-2 xl:col-start-4
     xl:row-start-1`. One element, so the figure is still one text node.

2. MEDIUM. log-panel.tsx:89-96. Ruling: the member's name in the log is plain text, not a button.
   The 44 px button makes a member's row about 104 px against 60, and adds a second tab stop to
   each pick. With 12 people and 16 rounds that is 192 extra stops and about 8,400 px of extra
   height. The same card opens from the Teams view and the board's column names
   (teams-view.tsx:162, board-table.tsx:229), and a sender's from their chat message.
   Fix: for a member draw `<MemberName name={label} badge={seat.badge} />` from
   components/member-name.tsx and use the one class `pointer-events-none -mt-5` on that line for
   every row. Change the test "opens the card from a member's name, by the seat" to: the name and
   badge are there as text, and the row's only button is the player. Do this with finding 1.

3. MEDIUM. components/mock-draft/chat/chat-panel.tsx:308-321. With `fill`, the newest message can
   slip under the message box for a reader who is at the end.
   The list now gets shorter without a scroll event: a refusal line opens in the form, the
   clock band grows, or a phone's address bar comes back (the height uses 100dvh). scrollTop
   stays, `view.scrollTop` is still null, so the newest line is cut off and no "Jump to latest"
   button shows. It stays so until the next message. The old list had a max height and did not
   do this.
   Case: muted or rate limited while at the end: the refusal takes about 28 px and covers the
   last line of the newest message.
   Fix: an effect with a ResizeObserver on the list (guard `typeof ResizeObserver`). On a size
   change, if pinned (read from a ref) and focus is not on a line inside the list, set
   `list.scrollTop = list.scrollHeight`. Test with a stub observer: pinned goes to the end,
   scrolled up stays, focus on a line stays.

4. MEDIUM. components/mock-draft/chat/chat-and-log.tsx:89. Focus goes under the sticky round line.
   From 1024 px the 32 px "Round N" line sticks over the log's scroller. Moving up with Shift and
   Tab, the browser puts the focused name at the scroller's top edge, and the name's text is at
   the top of its 44 px, so the text is covered (WCAG 2.4.11 in spirit: only the empty foot shows).
   Fix: add `lg:scroll-pt-10` to that scroller.

## Can follow launch

5. MEDIUM. log-panel.tsx:128-141. A new pick can move the log under someone reading older picks.
   New rows go in at the top. Chrome, Edge and Firefox hold the place by scroll anchoring.
   Safari is not known to do so (not verified here), so on an iPhone, where the log scrolls with
   the page, each computer pick would push the rows down by one. The phone had this before in the
   Log tab; the desktop scroller is new. Focus never moves. Fix 2 makes the jump smaller.
   Fix: check on Safari. If it moves, keep the top visible row's offset before the new pick and
   add the difference to the scroller (or to the page under 1024 px) in a layout effect, only
   where `CSS.supports("overflow-anchor", "auto")` is false.

6. LOW. chat-and-log.tsx:72-86. From 1024 px there are two nested regions both named "Pick log",
   so a screen reader says the name twice on the way in and lists two landmarks.
   Fix: `role="group"` on the scroller, keep the name and tabIndex. Update the two tests that
   look for role region. Spec 3.5 asked for region, so this is a small change to the spec.

7. LOW. log-panel.tsx:72-74. In forced colors `border-l-transparent` becomes a visible edge, so
   every pick has the 4 px edge that marks your own. "(You)" still says it.
   Fix: no left border on the others, and `pl-3` in place of `pl-2` to keep the line.

8. LOW. chat-panel.tsx:624-626. In forced colors the two rules beside "New messages" vanish, as
   they are backgrounds. The words stay. Fix: `h-0 flex-1 border-t border-accent`.

9. LOW. chat-panel.tsx:308-321. On a phone, someone at the end of the chat who scrolls down to
   the log has each new message marked as seen, though it was not on screen. The unread count is
   right, but there is no New line when they go back. Nothing is lost.
   Fix: pass the list's on screen state from useChatToasts, and do not move seenId while false.

10. LOW. Tests.
   - room-client.test.tsx "reads nothing in the Chat view, and reads it in the other three" also
     passes on the old code (the old view opened on the Chat tab). It guards the rule, not the
     change.
   - No test has both the chat and the log drawn and counts what is said. Add to
     room-client.test.tsx, in `view=chat` with chat "all": one pick and one chat line are each
     heard once, and neither the log nor the chat list is a live region.
   - group "New line", "Jump to latest", the "You" name, the fill height and the round lists
     would fail on the old code.

## Rulings on the questions asked

- Said twice: no. The chat list is `role="log"` with `aria-live="off"`, the pick log has no live
  role, toasts are not live, and the room announcer is the one voice. The settings are All, Only
  when chat is closed, and Off; there is no mentions setting. "Only when closed" is silent for the
  whole Chat view. On a phone that now includes reading the log below the chat, where the old Log
  tab read messages aloud. Spec 3.1 and 3.7 chose this. The toast and count still show there.
- Focus: a new message or pick does not take focus. Sending puts focus in the message box and
  keeps it there. The jump button takes focus to a line, which is read once.
- One message reads as sender, time, text. Your own says "You". A grouped message keeps its
  sender as hidden text. The report, remove, mute and unmute names have not changed.
- LogPanel memo: cannot go stale. Picks, seats and marks are replaced and never changed in place,
  and the card host comes by context, which passes through a memo.
- No New line for someone who never opened the chat: accept.
- No reference to the old tabs is left, and no shortcut or address used them. The unread count
  points at the Chat view and still works.
- Order, columns, tokens, corners, headings and times follow the spec. The colors used are pairs
  with measured contrast in app/globals.css.

## Still to check in a browser

1366 by 768 (the chat falls to about its 420 px floor), 360 and 390 px with the phone keyboard
open, both editions, forced colors, and the menu on the last message.
