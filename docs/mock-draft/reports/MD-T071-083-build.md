# MD-T071 chat and log, MD-T083 staff boards

## Files created (components/mock-draft/chat/)

- chat-panel.tsx, chat-line.tsx, log-panel.tsx, chat-tabs.tsx
- message-actions.tsx, moderation-confirm.tsx: section 20 gives these two to
  MD-T073. They did not exist and the brief asked for Report and Mute here, so
  they are built. MD-T073 should use them and keep only the admin reports page.
- Tests: chat-panel.test.tsx, log-panel.test.tsx, chat-tabs.test.tsx

## MD-T083

No change to board-picker.tsx. It already draws scope, player count, mismatch
and the publisher beside the label, and its tests cover that. The staff row data
is already in lib/mock-draft/server/board-choices.ts (another builder, with
app/api/mock-draft/boards/route.ts), so I did not touch it.

One thing for the setup wiring: setup-form.tsx (SetupBoardRow) expects mismatch
to hold the scope note only, plus a formatSlug per row. readBoardChoices returns
the format note inside mismatch and no formatSlug. Passed straight through, the
notes go stale when the reader changes the format. Either read again on a format
change or have the loader return formatSlug and the scope note alone.

## Choices where the spec was silent

- Own lines: no Report, no Mute. An owner or moderator can still remove them.
- A muted member's lines say "Message from {Jo} hidden. {Jo} is muted." with
  Show and Hide.
- The limit is always shown ("Up to 280 characters.") and is spoken on passing
  under 40, 10 and 0.
- An empty send says "Type a message first." A closed room says "This room is
  closed. No new messages can be sent."
- A failed report, removal or mute says "That did not work. Nothing changed."
- A "failed" send that is tried again with the same text reuses the message id.
- The time is cut from formatEastern, since lib/datetime.ts has no time-only form.

## For the room shell (MD-T052)

- ChatTabs: chatEnabled, tab, onTabChange, chat, log, headingRef?. Only the
  selected panel is drawn.
- ChatPanel: messages (ChatMessage[] oldest first, null while loading),
  problem?, draft, onDraftChange, view ({scrollTop, seenId}, start with both
  null), onViewChange (pass a state setter), compact?, isOwn, memberKeyOf?
  (default is the seat number; supply it for watchers), blocked? ("muted" or
  "closed"), canModerate?, mutedKeys?, removedIds?, reportedIds?, onSend(text,
  messageId), onReport(messageId), onRemove?(messageId), onMute?(memberKey),
  systemPlayer?(message) returning {entry, number?}.
- onSend resolves true, a ChatRefusal ("rate_limited", "filtered", "muted",
  "closed", "failed") or {problem}. The others resolve true, false or
  {problem}. After true, put the id in removedIds, reportedIds or mutedKeys.
- The panel speaks "Sent.", refusals, "Reported. Thank you.", "Message
  removed." and "{Jo} is muted in this room." Do not say them again. For a mute
  made on the member card the shell still speaks.
- Add messageId to the announcer's ownMessageIds inside onSend, before sending.
- Leave removed and muted members' lines out of what useChatToasts and the
  announcer get, or they are still toasted and spoken.
- LogPanel: seats, picks, entries, order.

## For MD-T070

- The browser sends the message id. A repeat of an id already stored by the same
  sender must answer success and insert nothing.
- Refusals must map to the five ChatRefusal codes, or send {problem} words.
- Refuse reporting or muting your own message or seat on the server.
- The input limit counts UTF-16 units up to 280. Do not count more strictly.
- The chat event has no watcher member key, so a watcher's line cannot offer
  Mute until one is carried (spec 21.1).

## Checks

- npx vitest run components/mock-draft/chat and board-picker.test.tsx: 5 files,
  42 tests pass.
- npx eslint components/mock-draft/chat: clean.
- npx tsc --noEmit -p .: clean on the last run.

## Unverified

No browser or screen reader. Scroll behavior is tested with hand-set sizes only.
Worth checking live: focus after Remove and Mute, the More panel on a phone, and
what NVDA reads line by line in the log.

## Waiting for the morning

Nothing. No database access.
