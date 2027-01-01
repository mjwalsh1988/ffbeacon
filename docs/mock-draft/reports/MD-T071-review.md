# MD-T071 chat and log: review findings

Scope: components/mock-draft/chat/, the announcer queue it depends on, and the
contract for MD-T070 and MD-T052. Findings come from reading the code. No browser
or screen reader was used. Paths are under components/mock-draft/chat/ unless
they start with another folder.

Checks: npx tsc --noEmit -p . clean. npx eslint components/mock-draft/chat clean.
npx vitest run components/mock-draft/chat: 4 files, 30 tests passed.

## High

### H1. A chat burst queues minutes of speech
lib/mock-draft/announce-queue.ts:78 to 86, 124 to 131, 152 to 156.
Waiting pick lines are summed up. Waiting chat lines are not, and nothing caps them.
Each line holds the queue for 700 ms plus 60 ms per character.
- Failure: the room limit allows 40 lines in 30 seconds. At about 44 characters
  each that is about 2 minutes of speech for every 30 seconds of chat. At the full
  280 characters it is almost 12 minutes. One member alone (8 lines) can queue over
  2 minutes. The lines are then far behind the draft, and "off" is the only way out.
- Fix, in the queue (the shell cannot do it, the waiting list is private): give a
  chat SpokenLine a field chat: { messageId, senderKey, name, text, count }. When
  more than 2 chat lines wait, replace them with one line at the newest place:
  "{6} new messages. Latest, {Jo}: {text}". Keep the oldest waiting time (since),
  so the 20 second rule still lets it through during fast picks. Backlog is then
  one line being read and at most two waiting.
- Spec 13.1 says "Chat lines are dropped only when the reader turns chat off".
  Change it to "summed up when more than two wait", and test 40 long lines.

### H2. Mute and "own" are tied to a seat number, not a person
chat-panel.tsx:104, 144 to 147, 280, 346; chat-line.tsx:120.
memberKeyOf defaults to the seat number stored on an old message. Seats change
hands, and the owner can reorder teams in the lobby.
- Failure: Jo writes from team 2 and leaves. Sam takes team 2. The owner presses
  "Mute Jo" on the old line. The confirm says Jo, and onMute("2") mutes Sam. Sam's
  lines are hidden and Jo's name opens Sam's card. In the same way, a reader who
  takes Jo's old team has Jo's lines treated as their own, with no Report.
- Watchers have no key at all, so they can never be muted from chat, although any
  signed-in person with the link may chat by default.
- Fix: carry the sender's per-room key. mock_draft_messages.sender_key already
  stores it. Add senderKey: string | null to the chat event payload
  (lib/mock-draft/types.ts, the mock_draft_post_message event, a new migration
  that waits for the owner) and to RoomChatLine in lib/mock-draft/server/read-room.ts.
  Then: delete the memberKeyOf prop and its default, use message.senderKey for the
  card and mutedKeys, and change onMute to onMute(messageId), so the server derives
  the person from the message as Report does. isOwn is senderKey equal to
  me.view.memberKey. Never compare seats. Change the tests, which use seats.

### H3. Up to three tab stops per message, all before the message field
chat-line.tsx:120, 132; message-actions.tsx:53; chat-panel.tsx:312 to 371.
Ruling on the pattern: not acceptable. The More panel is a sound disclosure, but
each line adds the name button and "More" to the tab order. The list comes before
the form.
- Failure: with the 100 lines the snapshot loads, a keyboard reader presses Tab
  about 200 times from the list to the Message field, and Shift and Tab out of the
  field lands in the last line's buttons.
- Fix: a roving tab stop.
  - Keep activeId in the panel, by default the newest line. Only that line's
    controls have tabIndex 0. Every other name, player, More, Show and Hide button
    has tabIndex -1. MemberNameButton and PlayerNameButton need a tabIndex prop.
  - The log keeps tabIndex 0. On the log or a line, Up and Down focus the previous
    or next li, and Home and End the first or last. Ignore keys with Alt, Ctrl or
    Meta. Focus or a press inside a line makes it the active one.
  - Tab from a line goes to its own controls, then to the field.
  - Describe the log: "Use the up and down arrow keys to move between messages."
  - Buttons with tabIndex -1 are still found and pressed in a screen reader's
    browse mode, so nothing is lost there.
- Test: with 100 lines, at most 4 tab stops lie between the tabs and the field.

### H4. The shell cannot tell the toast hook that chat is on screen
chat-panel.tsx:64 to 92 and 113; use-chat-toasts.ts:32.
useChatToasts needs the log element. ChatPanel keeps it in a private ref and has
no prop to hand it out.
- Failure: list stays null, so every line shows a toast while the reader is in the
  chat, and the unread count never clears.
- Fix: add onListChange: (node: HTMLElement | null) => void as a required prop, and
  call it from the log's ref callback beside listRef. Test node on mount and null on
  unmount.

## Medium

### M1. A second confirm during a slow request leaves an invisible modal dialog
chat-panel.tsx:269 to 272.
act() returns early when acting.current is true, before setConfirm(null).
ConfirmDialog has already played its exit, so it is transparent but still mounted.
- Failure: report one message on a slow connection, then confirm a second report.
  Nothing is sent or said, focus stays inside an unseen aria-modal dialog, and the
  page stays locked until Escape or Cancel.
- Fix: call setConfirm(null) first, always. If a request is running, say "Still
  working on the last one. Try again in a moment." Test two confirms with the first
  request unresolved.

### M2. Closing the panel during a send can send the message twice
chat-panel.tsx:120 to 123, 244 to 262.
sending, retry, busy and error live in the panel, which unmounts on a change of tab
or view. The unsent text survives in the shell.
- Failure 1: press Send, open Log, come back before the answer. The text is there
  and Send is ready again with a new id, so the message goes out twice.
- Failure 2: come back and type something new. The first panel's draftRef still
  holds the old text, so its answer clears the new text.
- Failure 3: a failed send loses its id on a tab change, so a retry of a message
  that did arrive makes a second one.
- Fix: replace draft and onDraftChange with one shell-held object
  { text, sending, attempt: { text, messageId } | null, problem } and a functional
  setter. Clear the text only if it still equals the sent text at that moment.

### M3. A message can be spoken twice, and a removed one is still spoken
lib/mock-draft/announce-lines.ts:414 to 423; announce-queue.ts:72.
Chat lines carry no once key. The queue can drop whole kinds only.
- Failure: a repeated event is read twice. An abusive line that the owner removes,
  or a muted member's line, is still read out if it was waiting.
- Fix: set once to "chat:" plus messageId. Add dropChat(test) to the announcer, and
  have the shell call it on chat_removed (that id) and after a mute (that
  senderKey). It must also adjust a summed line from H1.

### M4. Chat is never spoken while live updates are down
lib/mock-draft/announce-lines.ts, linesForSnapshot. It knows nothing about chat.
- Failure: the reader chose "All messages" and the room falls back to polling. New
  lines appear in silence.
- Fix: a chatLinesForSnapshot(newLines, context) with the same setting, own and
  muted rules. One new line is read as normal. More are read as the H1 summary. The
  once key of M3 stops a line the event already spoke. Say nothing on first read.

### M5. "Sent." and refusals wait behind the chat line being read
chat-panel.tsx:223, 229, 266, 288, 292, 350.
announcer.polite waits for the current line's full time, up to about 17 seconds.
"You are sending messages quickly" arrives long after the press, and "10 characters
left" is out of date.
- Fix: use announcer.now for answers to the reader's own actions, as 13.4 does for
  Read the room.

### M6. "New messages" fails after a change of view in the side column
chat-panel.tsx:132, 137 to 142, 164 to 169, 210 to 216.
The full panel and the side column share one view (spec 5.3), but held starts null,
so the compact panel draws only the last 20 lines, with a scroll place measured in
a list of 100.
- Failure: move up in the Chat view, open Draft after 25 new lines arrive, press
  "25 new messages". The first new line is not drawn, so nothing gets focus, all 25
  are marked read, the button goes and focus falls to the page body.
- Fix: keep a line id and offset in place of scrollTop, or one view per mode. When
  view is not at the newest line, start held at the first unseen line. In showNew,
  fall back to the first drawn unseen line, then the log itself, and mark lines seen
  only when a target took focus.

### M7. The unread count jumps to the whole history when the last seen line is gone
chat-panel.tsx:154 to 161.
If seenId is not found, seenAt is -1 and every line counts as new.
- Failure: the reader is up in the list, the last seen line is removed, and a state
  read leaves removed lines out. The button says "87 new messages".
- Fix: keep seenAt (the sentAt time) beside seenId and count later lines when the id
  is missing. If both are null, count none.

### M8. New lines can scroll away from a focused line
chat-panel.tsx:172 to 177.
A reader at the newest line, or in a list too short to scroll, counts as pinned even
with focus on a message or its open More panel.
- Failure: the reader tabs to "More" on the first of six lines. New lines fill the
  box, and each one scrolls the focused button out of view.
- Fix: when focus is inside the list and not on the log itself, do not scroll. Set
  scrollTop to its present value, so the New messages button shows.

### M9. Mute has no undo in the chat, and the hidden line loses the way to it
chat-line.tsx:101 to 109; message-actions.tsx:84.
After a mute the item disappears. The hidden line has no name button and no More, so
undo needs Show, then the name, then the card. The confirm does not say it can be
undone.
- Fix: add onUnmute(messageId). For canModerate, draw "Unmute {Jo}" on the hidden
  line and in the More panel in place of Mute. No confirm. Say "{Jo} can send
  messages again." Focus stays on the line. Add to the confirm: "You can undo this."

### M10. Each message reads in about four separate steps
chat-line.tsx:93, 119 to 125.
The header is a flex row, so name and time become blocks of their own. In browse
mode a line is likely to read as name button, time, text, More, one arrow press
each. More also has the whole message as its description, so tabbing reads the text
again.
- Fix: make the header a normal p with inline children and a real space between name
  and time. Put More's description on the panel's Report, Remove and Mute buttons,
  and name More "More about {Jo}'s message, 8:42 PM EST". Update the test that
  expects "Jo8:42 PM EST".
- Check in the browser pass: what NVDA reads when focus lands on an li (new message,
  removed line). If it reads only "list item", point aria-labelledby at the text.

### M11. A muted member is never told, and never released
chat-panel.tsx:79, 236. There is no mute event, and a set block stops every send in
the browser.
- Failure: once blocked is "muted", an unmuted member cannot send until the page is
  read again, because the panel never asks the server.
- Fix: return muted: boolean from the heartbeat and in the snapshot under me. The
  shell sets or clears blocked from it and says the change once. Do not broadcast
  who is muted: spec 10.2 shows that to the owner and moderators only.

## Low

- L1. chat-tabs.tsx:48. Arrow keys with Alt are taken, so Alt and Left (browser
  back) switches the tab. Return early on altKey, ctrlKey, metaKey or shiftKey.
- L2. chat-panel.tsx:396. Enter sends, but no text says so. Use "Press Enter to
  send. Up to 280 characters. One line only."
- L3. chat-panel.tsx:376 to 386. The field has no aria-invalid after a refused text.
  Set it for an empty or filtered message, not for a rate limit or lost connection.
- L4. chat-panel.tsx:330. problem hides messages that are already loaded. Draw it
  above the list and keep the lines.
- L5. chat-panel.tsx:39. "Your message was not sent" can be wrong after a timeout.
  Say "We could not confirm that your message was sent. Try again." If the attempt's
  id then appears in messages, clear the text and the error.
- L6. chat-panel.tsx:37. "You can still draft." is wrong for a watcher or in a
  finished room. Say only "You are muted in this room." there.
- L7. chat-panel.tsx:180 to 182. A confirm closes in silence when someone else
  removes the message. Say "That message was already removed."
- L8. chat-panel.tsx:322 to 325. Opening a confirm blurs the list, which drops held.
  In the compact panel the line can leave the 20 shown, and focus is lost on close.
  Keep held while confirm is set.
- L9. message-actions.tsx:78 to 88. Remove and Mute show without onRemove or onMute
  and then fail. Draw each only when its callback is given.
- L10. chat-line.tsx:123. whitespace-pre-wrap lets 280 line breaks make one very
  tall message if the server lets them through. Use whitespace-normal, and add
  dir="auto" so right-to-left text does not disturb the line.
- L11. chat-line.tsx:22. The time is cut out of a full date by splitting text. Add
  formatEasternTime to lib/datetime.ts. A room can stay paused for 72 hours, so
  also show the date on a line that is not from today.
- L12. chat-line.tsx:114. Every tile is violet. Spec 11.2 gives violet to the
  reader's own. Use a line border and ink text for others.
- L13. log-panel.tsx:70. The member name in the log is plain text. Plan section
  12 says every member name in the room, the log included, opens the card. Use
  MemberNameButton with the seat, which is right here because the log shows the
  present holder of the team.

## Contract for MD-T070 and MD-T052

### Events (server to browser)
- chat: { v, messageId, seat, senderKey, name, badge, text, sentAt }. name null
  means a system line: display only, no toast, no speech, senderKey null. senderKey
  is the per-room key and never the account id.
- chat_removed: { v, messageId }. Never the text or who removed it.
- Snapshot: chat (last 100, oldest first, same fields plus own), me.view.memberKey,
  me.muted, and for owners and moderators only, mutedKeys.
- Heartbeat answer: muted.

### Panel callbacks
- onSend(text, messageId): true, a ChatRefusal or { problem }. Must settle within 15
  seconds, "failed" on a timeout.
- onReport(messageId), onRemove(messageId), onMute(messageId), onUnmute(messageId):
  true, false or { problem }. All name a message. None names a person.
- onListChange(node), view and onViewChange, and the send state of M2.

### What the server must do, in order
1. Request header, session, suspension, feature switch, room access.
2. Clean the text: normalize, strip control, zero width and direction override
   characters, turn line breaks into spaces, trim. Refuse an empty text or one over
   280 (UTF-16 units, the same count as the field). Refuse an id that is not a uuid.
3. Refuse: chat off; room closed; a muted sender; a sender with no team in a drafters
   only room, unless they are the owner; and every message while the blocked words
   list could not be read.
4. An id already stored in this room by this sender answers success and inserts
   nothing. The same id from another sender or room answers "failed" and tells
   nothing. Do this before the rate limit, so a retry costs no slot.
5. Claim 8 per member, then 40 per room, per 30 seconds, from the admin settings.
   Refuse with rate_limited.
6. Word filter. Refuse with filtered. Never return or log to the browser the word
   that matched or any part of the list.
7. Insert through mock_draft_post_message. Name, badge, seat and key come from the
   server, never the request.
- Code mapping: rate_limited, muted and failed as they are; room_closed to closed;
  the filter to filtered; chat_off, not_in_room and drafters_only as { problem }
  with the sentence in results.ts.
- Report: must be able to read the chat. Refuse an own message, a system line and a
  message of another room. A repeat answers success. Rate limit it.
- Remove: owner or mock_draft.moderate_chat only. Refuse a message of another room.
  message_not_found counts as success for the panel.
- Mute and unmute: the same people. Derive the member from the message. Refuse a
  self-mute, a system line, a message whose account is gone, and a moderator muting
  the room owner. Both are safe to repeat and are logged.

### What the shell must do
- Dedupe by messageId. On a successful send add the line from the answer if the
  event has not come. On a state read, keep held lines and mark those missing inside
  the window it covers as removed. Cap the held list at 200 lines, but never cut
  while the reader is up in it.
- Add an own id to ownMessageIds before sending.
- chatViewOpen is true only when Chat is the open view and its tab is Chat, not Log.
  When the setting is "Only when chat is closed" and that view opens, drop waiting
  chat lines.
- Leave muted and removed lines out of useChatToasts and the announcer.
- Give mutedKeys only to the owner and moderators.
- If chat is switched off while focus is in the panel, focus the h2 "Log" and say
  "Chat is off in this room."

## Not verified
- H3, M8 and M10 need a keyboard and NVDA pass after the fix.
- M1 and M2 were traced in the code, not reproduced in a test.
