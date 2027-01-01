# MD-T133 fix: review findings for the Chat view

## Findings
1. Done. The name line in the pick log does not wrap, the name can shrink and
   break, and the Steal or Reach mark goes under the words where the log is narrow.
2. Done. A member's name and badge are text (MemberName). One button per row.
3. Done. A ResizeObserver on the chat list goes back to the end when pinned and
   focus is not on a line.
4. Done. lg:scroll-pt-10 on the log's scroller.
5. Done in code, not checked in Safari. New file chat/use-hold-place.ts runs only
   where CSS.supports("overflow-anchor", "auto") is false.
6. Done. The scroller is role="group"; the section is the one "Pick log" region.
   This is a small change to spec 3.5.
7. Done. Only the reader's own rows have a left border.
8. Done. The New messages rules are borders.
9. Done. Nothing is marked seen while the chat list is off screen, and the New
   line is drawn for what came.
10. Done. The "other three views" test now needs the chat and the log on one page,
    and a new test counts announcements with both drawn.

## Decisions
- Finding 9: the review suggested passing the on screen state from useChatToasts.
  ChatPanel watches its own list with an IntersectionObserver, so no room file
  had to change while the tray agent works in room-shell.tsx.
- Finding 9: the scroll event made by following the list to its end marks nothing
  either while the list is off screen.
- No code edit was made to room-client.tsx or room-shell.tsx in this fix pass.

## Files for the whole MD-T133 task (build plus fix)
Created
- components/mock-draft/chat/chat-and-log.tsx
- components/mock-draft/chat/chat-and-log.test.tsx
- components/mock-draft/chat/chat-hosts.test.tsx
- components/mock-draft/chat/group-messages.ts
- components/mock-draft/chat/group-messages.test.ts
- components/mock-draft/chat/use-hold-place.ts

Changed
- components/mock-draft/chat/chat-line.tsx
- components/mock-draft/chat/chat-panel.tsx
- components/mock-draft/chat/chat-panel.test.tsx
- components/mock-draft/chat/message-actions.tsx
- components/mock-draft/chat/log-panel.tsx
- components/mock-draft/chat/log-panel.test.tsx
- components/mock-draft/room/room-client.tsx (also edited by the tray task)
- components/mock-draft/room/room-client.test.tsx
- components/mock-draft/room/room-shell.tsx (also edited by the tray task)
- components/mock-draft/room/lobby-chat.tsx
- components/mock-draft/results/results-chat.test.tsx

Deleted
- components/mock-draft/chat/chat-tabs.tsx
- components/mock-draft/chat/chat-tabs.test.tsx

## Checks
- npm run typecheck: exit 2. Three errors, all from the tray work in progress:
  app/mock-draft/page-data.ts(74) trayLayout, and the DOCKED_TRAY import in
  board/draft-tray.tsx(35) and room/room-shell.tsx(52).
- npx eslint components/mock-draft/chat components/mock-draft/room
  --max-warnings 0: exit 0.
- npx vitest run on chat, room, results, app/mock-draft, guard, naming: exit 0,
  46 files, 502 tests.

## Not verified
- Nothing was looked at in a browser: Safari log shift, 360 and 1024 px rows,
  phone keyboard, forced colors, both editions. No real screen reader pass.
- The new tests were not each run against the old code.
