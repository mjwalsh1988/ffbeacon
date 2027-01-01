# MD-T117 fix: all 8 review findings resolved

## Applied to the database

Nothing. The refusal behind H1 was only in the server code. One read-only query of the
triggers on mock_draft_member_views confirmed none of them refuses a finished room. No
migration, no type change.

## Fixed

- H1. lib/mock-draft/server/member-view.ts: setViewSettings takes a complete room and marks
  nobody back there. setQueue and setOrder are unchanged. use-own-view.ts: someone with no
  view of their own keeps the choice in the browser (new `view` on the hook, used by the room
  and the results page). results-chat.tsx has "Your room settings" beside the Chat heading.
- M1. canReadChat in room-store.ts, used by use-unread-chat.tsx and use-room-voice.ts.
  Two additions the review's fix needed: use-chat-toasts.ts forgets what it saw while not
  ready, and applyEvent reads the room when a state event opens chat to this reader (during a
  live draft it applied chat "on" with an empty list, so the next read played the history).
- L1. use-room-chat.ts: words left in the box at the lock add "Your message was not sent."
- L2. room-session.ts polls every 10 seconds (15 hidden) while a finished draft's chat is
  open, then every 60. results-chat.tsx draws the connection line.
- L3. lobby.tsx sets --md-tray-h to the start bar's height.
- L4. results-chat.tsx passes only chat and chat_removed events to the voice.
- L5. draft-view.tsx: the finished column is named "Chat".
- L6. app/privacy: the added sentence, and a new app/privacy/page.test.tsx (off, unreadable
  settings, on).

## Decision to note

The review's L2 fix reuses the room's connection words, which talk about new picks. In a
finished draft (results page and room) they now say "Live updates are down. Chat may be up to
a minute late." and, for a reader who cannot listen live, "Chat may be up to a minute late."
With 10 second polling that is an upper limit, not the usual wait.

## Checks

- A test for each code finding, seen failing before the fix (16 failures). Two of the new
  tests were then corrected in how they pick the radio button and move focus.
- npx tsc --noEmit -p . : clean. npx eslint on the touched folders and files: clean.
- npx vitest run on the server, api, components, pages, privacy, guard, naming and migration
  tests: 102 files, 1922 passed, 8 skipped.

## Next browser pass

- Finished room and results page, screen reader: turn "Read chat aloud" off, send a message
  from a second account, hear nothing. Repeat signed in as someone who was not in the draft.
- Drafters only lobby with old messages: take a team, and turn chat off then on. No speech,
  toasts or "new" count for old lines.
- Type without sending and let chat close.
- Phone lobby as owner: chat toasts sit above "Start the draft".
- Drop the connection on the results page and read the line.
