# MD-T071 chat and log: fixes

All 28 findings (H1 to H4, M1 to M11, L1 to L13) are resolved on the browser
side. Parts of H2 and M11 need the server and the shell, listed below.

## Files

- components/mock-draft/chat/: chat-panel.tsx, chat-line.tsx,
  message-actions.tsx, moderation-confirm.tsx, chat-tabs.tsx, log-panel.tsx,
  use-chat-toasts.ts, and their tests
- lib/mock-draft/announce-queue.ts, announce-lines.ts, announce-lines.test.ts,
  announce-queue.test.ts (new)
- components/mock-draft/room-announcer.tsx: one method, dropChat (needed to
  take a removed or muted line out of a waiting chat summary)
- docs/mock-draft/design-spec.md: 11.1 to 11.3 and 13

## Where the fix differs from the review

- H1: the summary is "{n} new chat messages." (lead ruling, no "Latest").
  Also, a pick or notice no longer waits out the pause after a chat line. It is
  written at once and the screen reader queues it after the chat line.
- H3: the line is the one tab stop. The log itself is a stop only when it has no
  lines (the review kept it at 0, which made two). Enter on a line opens a
  role="menu" with every action, including Show, Hide and the member card.
- M10: each line has aria-labelledby (sender, time, text), so a line reached
  with the arrows does not read as only "list item".
- L11: lib/datetime.ts was not in my file list, so there is no
  formatEasternTime. chatTime matches the time out of formatEastern and puts
  formatEasternShortDate in front for a line not from today.

## For MD-T070

lib/mock-draft/server/chat.ts already has most of this. The UI expects:

    interface ChatMessage {        // the chat event and each snapshot line
      messageId: string;
      seat: number | null;         // display only, never identity
      senderKey: string | null;    // per room key; null for a system line
      name: string | null;         // null means a system line
      badge: MemberBadge | null;
      text: string;
      sentAt: string;              // ISO
    }

- The live chat event must carry senderKey (a migration if the database
  function does not send it yet; check 0468 and later). types.ts
  RoomEventPayloads["chat"] does not have it yet.
- Snapshot: me.view.memberKey (the reader's own key, which must equal the
  senderKey on their lines), me.muted, canModerate, and mutedKeys for owners and
  moderators only. Heartbeat: muted.
- chat_removed: { v, messageId }.

Callbacks:

    onSend(text, messageId): Promise<true | ChatRefusal | { problem: string }>
      ChatRefusal = "rate_limited" | "filtered" | "muted" | "closed" | "failed"
    onReport(messageId), onRemove(messageId), onMute(messageId),
    onUnmute(messageId): Promise<true | false | { problem: string }>

Code mapping for onSend: rate_limited, muted, failed as they are; room_closed
to "closed"; name_not_allowed to "filtered"; chat_off, not_in_room,
invalid_input and message_not_found to { problem: message }. The "failed" words
shown are the panel's own, so a server "failed" with its own sentence (word
list unreadable) should be passed as { problem } instead. A send must settle
within 15 seconds, "failed" on a timeout.

## For the room shell (MD-T052)

ChatPanel props that changed:

- compose and onComposeChange replace draft and onDraftChange. Hold
  useState<ChatCompose>(EMPTY_COMPOSE) and pass the setter.
- view starts as { scrollTop: null, seenId: null, seenAt: null }.
- myKey (me.view.memberKey) replaces isOwn and memberKeyOf.
- mutedKeys holds sender keys. canDraft: the reader has a team and the room is
  not complete. onUnmute is new. onMute takes a message id.
- onListChange is required: keep the node in state and give it to useChatToasts
  as list. onAtEndChange is optional.
- isOwn for useChatToasts: m.senderKey !== null && m.senderKey === myKey.

Behavior:

- Pass myKey and mutedKeys in the AnnounceRoom given to linesForEvent.
- While polling, or after any state read, say
  chatLinesForSnapshot(heldBefore, linesRead, room) through announcer.say. Pass
  null for heldBefore on the first read.
- On chat_removed: announcer.dropChat((i) => i.messageId === id). After a mute:
  announcer.dropChat((i) => i.senderKey === key), where key is the senderKey of
  the muted message. Add that key to mutedKeys, and remove it after an unmute.
- Add messageId to ownMessageIds inside onSend, before sending.
- Set blocked from me.muted and each heartbeat, and say the change once.
- Dedupe by messageId. Leave removed and muted lines out of what useChatToasts
  gets.
- chatViewOpen is true only when Chat is the open view and its tab is Chat.
  Under "Only when chat is closed", drop waiting chat lines when it opens.
- If chat is switched off with focus in the panel, focus the h2 "Log" and say
  "Chat is off in this room."

## Checks

- npx vitest run components/mock-draft/chat, announce-queue.test.ts,
  announce-lines.test.ts, room-announcer.test.tsx: 7 files, 144 tests pass.
- npx eslint on the files above: clean.
- npx tsc --noEmit -p .: one error, in lib/mock-draft/server/chat.ts line 385,
  which another agent is editing. None in these files.

## Unverified

- The new tests were written after the fixes and were not run against the old
  code, so "fails before the fix" is not demonstrated.
- No browser or screen reader. Check with NVDA: whether arrow keys reach the
  page when Tab lands on a line (NVDA may stay in browse mode, where the arrows
  read and the More buttons still work), what a focused line reads, the menu,
  and that a pick written during a chat line does not cut it off.
- Scroll behavior is tested with hand-set sizes only.

## Waiting for the morning

Nothing from this task. No SQL written, no database access.
