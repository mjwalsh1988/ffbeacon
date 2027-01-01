# MD-T133 build: the Chat view (design spec 4, sections 3 and 5)

## Built
- Chat view: no tabs. Chat then pick log in the page at every width. From 1024 px
  they stand side by side, 3 to 2, chat on the left. Under 1024 px they stack, with
  "Go to the pick log" in the chat's heading row. Chat off shows the log alone.
- Messages: square bubbles, own on the right in violet under "You", others on the
  left with tile and name, time in the bubble, grouping under five minutes,
  centered system lines, dashed removed and muted boxes, "New messages" line,
  "Jump to latest" or "3 new messages" over the list, form at the foot.
- Pick log: rounds as named lists, new row layout, the reader's picks marked.
- Lobby chat held to reading width. Draft side column and results page use the
  same bubbles in one column.

## Files
Created
- components/mock-draft/chat/chat-and-log.tsx
- components/mock-draft/chat/chat-and-log.test.tsx
- components/mock-draft/chat/chat-hosts.test.tsx
- components/mock-draft/chat/group-messages.ts
- components/mock-draft/chat/group-messages.test.ts

Changed
- components/mock-draft/chat/chat-line.tsx
- components/mock-draft/chat/chat-panel.tsx
- components/mock-draft/chat/chat-panel.test.tsx
- components/mock-draft/chat/message-actions.tsx
- components/mock-draft/chat/log-panel.tsx
- components/mock-draft/chat/log-panel.test.tsx
- components/mock-draft/room/room-client.tsx (tab state removed)
- components/mock-draft/room/room-client.test.tsx
- components/mock-draft/room/room-shell.tsx (ChatAndLog, fill, mySeat)
- components/mock-draft/room/lobby-chat.tsx
- components/mock-draft/results/results-chat.test.tsx

Deleted (spec 5.1)
- components/mock-draft/chat/chat-tabs.tsx
- components/mock-draft/chat/chat-tabs.test.tsx

## Decisions where the spec was silent or could not be met
- Log rows are 60 px only for computer teams. A member's name is a button and
  needs its own 44 px, so those rows are about 104 px.
- LogPanel is memoized. It is now on the page beside the chat, and without this
  every chat line redrew every pick row (an existing draw count test caught it).
- If focus is on the jump button when scrolling reaches the end, focus moves to a
  message line, so it does not fall to the page.
- The New line needs a last seen message. A reader who has never opened the chat
  in this visit gets none.
- room-client.tsx and room-shell.tsx are also in the tray build list. The tray
  agent must build on these edits.

## Checks
- npm run typecheck: exit 0
- npx eslint on the chat folder and the other changed files, --max-warnings 0: exit 0
- npx vitest run components/mock-draft app/mock-draft guard naming: exit 0,
  92 files, 1091 tests
- The new tests were not each run against the old code.

## Not verified
- Nothing was looked at in a browser: column widths and heights, both editions,
  contrast, forced colors, 360 px wrapping, menu placement, the phone keyboard.
- No real screen reader pass.
