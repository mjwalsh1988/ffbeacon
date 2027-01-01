# MD-T117 review: chat from the lobby to 30 minutes after the finish

1 high, 1 medium, 6 low. The findings come from reading the code. No browser or screen
reader was used. Paths under components/mock-draft unless they start with another folder.

## High

H1. Reading chat aloud cannot be turned off once the draft is finished.
- Where: lib/mock-draft/server/member-view.ts, setViewSettings:
  refuseUnless(access.data.room, OPEN), and OPEN has no "complete".
  room/room-header.tsx draws "Settings" in a finished room. results/results-chat.tsx has no
  settings button.
- Case: the draft ends and people keep writing. A screen reader user opens Settings and
  picks "Read chat aloud: Off". The server refuses, the choice jumps back, and they hear
  "That did not work. Nothing changed." On the results page there is nothing to press. With
  the admin maximum this lasts 24 hours. The refusal is older than this task, but the chat
  window after the finish is what makes it matter.
- Fix, server: in setViewSettings use refuseUnless(access.data.room, [...OPEN, "complete"]).
  Leave setQueue and setOrder as they are. Call markBack only when the room is not complete,
  or it logs a refused autopick change. saveView makes no row for a finished room, so
  someone who was never in it still gets not_in_room.
- Fix, browser, for that person (view.memberKey is null): in use-own-view.ts changeSettings,
  do not post. Keep the choice in state in the hook, lay it over view.announce, and return
  true. A plain session.editView is not enough: the next read of the room replaces it.
- Fix, results page: add the "Your room settings" button and AnnounceSettingsDialog beside
  the Chat heading, as in room/lobby-chat.tsx. Chat can call useOwnView with active false.
- Tests: save chat "off" in a finished room with a row; the same with memberKey null; the
  button on the results page.

## Medium

M1. Taking a team in a drafters only lobby plays back the whole chat history as new.
- Where: room/use-unread-chat.tsx (no `ready` is passed to useChatToasts) and
  room/use-room-voice.ts onRead (chatLinesForSnapshot(before?.chat ?? null, ...)).
- Why: a visitor with no team is sent an empty list, not "unknown". After "Take", the next
  read brings up to 100 old lines. Both places compare with the empty list.
- Case: 40 messages are in the lobby. Sam opens the link and takes a team. Sam hears
  "40 new chat messages." next to "You have team 3.", gets three toasts of old messages, and
  the button says "Go to chat, 40 new". The same happens to anyone who came while chat was
  off when the owner turns it on again.
- Fix: one helper in lib/mock-draft/room-store.ts, the same rule as mayRead on the server:

```ts
/** Whether the server sends this reader the chat. Without it an empty list means unknown. */
export const canReadChat = ({ room, me }: RoomState) =>
  room.settings.chat && (me.channel !== null || me.canManage || me.canModerate);
```

  In useUnreadChat pass ready: canReadChat(state). In onRead pass
  before && canReadChat(before) ? before.chat : null.
- Test both: take a team in a "seated" lobby with 5 old lines, and chat off then on. Expect
  no toast, no count and no chat speech. Then one new line gives one of each.
- Traced in the code, not run.

## Low

L1. Text being typed at the lock disappears without a word.
- Where: room/use-room-chat.ts lockedWords.
- Case: the reader is in the middle of a message when the time runs out. The form goes, and
  they hear only "Chat is closed."
- Fix: const unsent = compose.problem === NOT_SENT || (!compose.sending && compose.text.trim() !== "");
  and use `${CHAT_CLOSED} ${NOT_SENT}` when unsent. Keep the !compose.sending part: a message
  on its way may still be saved.

L2. Without the live channel, chat after the finish can be a minute late, and the results
page does not say so.
- Where: lib/mock-draft/room-session.ts POLL_FINISHED_MS (60 seconds). results-chat.tsx
  draws no ConnectionLine.
- Case: a phone loses its live connection in the closing minutes. Replies come up to 60
  seconds late in a window of 30 minutes. In the room a line explains it. On the results page
  nothing does. Staff who may not listen live are always in this state.
- Fix: in poll(), while the room is complete and its chat is still open
  (chatClosesAt(completedAt, chatAfterFinishMinutes) is later than the server time), use
  10 seconds, or POLL_HIDDEN_MS when hidden. Use 60 seconds after that. In results-chat.tsx
  draw <ConnectionLine connection={useConnectionNews(view.connection, phase === "ready")} />
  above the panel.

L3. Chat toasts cover "Start the draft".
- Where: components/toast.tsx places the stack above --tab-bar-h and --md-tray-h. The lobby's
  sticky owner bar sets neither. Toasts in the lobby are new with this task.
- Case: on a phone, two people write. Up to three toasts lie over the owner's Start button
  for 6 seconds each, and longer while one has focus.
- Fix: in lobby/lobby.tsx, in the effect that measures the bar, also set --md-tray-h on the
  root to the bar's height (0px when it is not sticky), and set it to 0px on cleanup, as
  board/draft-tray.tsx does. Nothing else in the lobby uses it.

L4. The results page can speak room news with nothing around it.
- Where: results/results-chat.tsx passes voice.onEvent and voice.onRead whole.
- Case: the room owner's account is deleted after the finish and the room passes to a
  drafter. If that sends an event, a reader of the grades hears "Jo is now the room owner."
  Not confirmed that it does for a finished room.
- Fix: in onEvent, pass on only "chat" and "chat_removed". In onRead, call voice.onRead only
  when before is not null, as now. What it can still say there is small.

L5. The side column is called "Your team and chat" on a phone, where the team is hidden.
- Where: draft/draft-view.tsx, the aside's aria-label with chatOnPhone. The roster inside is
  "hidden lg:block". The team itself can be reached in the Teams view.
- Fix: when chatOnPhone, use aria-label="Chat and your team" only if the roster is drawn.
  The simplest true name at both sizes is aria-label="Chat" on a finished draft, with the
  roster keeping its own heading.

L6. One privacy sentence is too wide.
- Where: app/privacy/page.tsx, Mock drafts: "Anyone who can open a room can read its chat."
- Why: in a room for people with a team only, someone with the link can open the lobby, but
  the server sends them no chat.
- Fix: "Anyone who can open a room can read its chat. In a room set to people with a team
  only, someone who has not taken a team cannot."
  Staff can, and the sentence before it already says staff can open any room.

## Rulings the brief asked for

1. The lock.
- mock_draft_post_message is the only function that inserts a chat line, and no route or lib
  file inserts one directly. Members, the owner, watchers and system lines all pass the same
  check. It uses clock_timestamp() after the room row is locked, so a send that waited for
  the lock is judged by the time it got it.
- Live check, read only: both function bodies match 0478 exactly (md5 and length). Execute is
  postgres and service_role on mock_draft_post_message, and postgres only on the helper.
- Setting: missing, not a number, a fraction or outside 1 to 1440 counts as 30 in the
  database and in the code. The live row has no value, so 30 applies.
- If the settings row cannot be read, mock drafts count as switched off for that request. The
  send is refused and the pages do not open. So an outage can close chat early while it
  lasts. It can never hold it open.
- A table rule makes completed_at present in every finished room, so the closing time cannot
  be empty. Both rooms that finished before this change are judged by their old finish time.
- Lobby and paused rooms: open. Closed and abandoned rooms: room_closed. A finished room
  cannot be closed by its owner.
- Mute, report and remove do not look at the closing time, so they work during and after.
2. The live channel.
- Who can join a finished room's channel: any signed-in member who is not suspended and has
  the room id, when watching is open to anyone. Otherwise the drafters and the owner. There
  is no end date. That is right, because a removal has to reach the screens, and no new chat
  can be sent on it.
- A signed-out visitor gets SignedOutResults with no chat and no channel. The public share
  card does not use ResultsChat or the room read. A stranger to a drafters only room gets
  RoomGone first. The policy gives anon nothing.
- ResultsChat uses the same session as the room: private channel, the member's own token, no
  presence, started in an effect and so never on the server, closed on leaving. A newcomer to
  a finished room gets no row made for them.
3. Lobby chat. It uses the same sendMessage as the draft, so the chat setting, team rule,
   mute, rate limits and word filter all apply. Suspended members are stopped at the route.
   Someone signed out sees only the invite notice. A signed-in visitor could already get the
   lines from the room read before this task, and gets none in a drafters only lobby.
4. Screen reader and keyboard. Headings are in order, the buttons have names and are at least
   44 px, focus in the form moves to the closed line, and that line is then not announced as
   well. The time goes through lib/datetime.ts with the zone.
5. Cleanup deletes every line of a room that ended chatDays ago, late ones included. The
   privacy figures come from the settings and show only while mock drafts are on. The page is
   drawn per request, because the root layout reads a cookie, so a changed setting shows at
   once.
6. The two additions.
- "Your room settings" in the lobby: keep. Chat is read aloud there, so there must be a way
  to stop it.
- The live channel on the results page: keep, with H1 and L2. The grades are where people
  land after the draft, and without the channel the chat there would be a minute behind.

## Checks

- npx tsc --noEmit -p . : clean.
- npx eslint on lib/mock-draft/chat-window.ts, settings-rules.ts, lib/mock-draft/server,
  components/mock-draft, app/mock-draft, app/api/mock-draft, app/admin/mock-draft and
  app/privacy: clean.
- npx vitest run on the folders in the brief, settings-store.test.ts and the guard, naming
  and migration tests: 103 files passed, 1834 tests passed, 8 skipped. app/privacy has no
  test of its own.
- Live database: three read-only queries. Nothing was written.

## Not verified

- No browser, phone or NVDA pass, and no message sent between two signed-in browsers.
- The builder's 43 rolled back database checks were not run again.
