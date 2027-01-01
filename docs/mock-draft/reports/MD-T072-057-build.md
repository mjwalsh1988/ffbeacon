# MD-T072 toast and MD-T057 announcer: build report

## Created

- components/toast.tsx: ToastProvider, useToast
- components/toast.test.tsx
- components/mock-draft/chat/use-chat-toasts.ts and .test.tsx (spec 20.1 gives
  it to MD-T072)
- components/mock-draft/room-announcer.tsx: RoomAnnouncerProvider,
  AnnouncerOutlet, useRoomAnnouncer, and room-announcer.test.tsx
- components/mock-draft/read-the-room.tsx
- components/mock-draft/announce-settings-dialog.tsx
- components/dialog-stack.test.tsx
- lib/mock-draft/clock-words.ts
- lib/mock-draft/announce-settings.ts: settings types and defaults
- lib/mock-draft/announce-lines.ts: line builder and clock warnings, with
  announce-lines.test.ts (also covers clock words and Read the room)
- lib/mock-draft/announce-queue.ts: queue rules, no React
- lib/mock-draft/room-summary-text.ts

The last four announce and summary lib files are not in the spec 20.1 table.
They keep the pure code out of the components.

## Changed

- components/slide-up-dialog.tsx: top-layer check copied from bottom-sheet.
- components/confirm-dialog.tsx: restores the earlier body overflow; optional
  announcer prop beside the description.

## For the tasks that use this

- The provider draws the room's own outlet as its first child. The shell must
  not add another. Dialogs add <AnnouncerOutlet /> as their first child;
  ConfirmDialog takes it as announcer={<AnnouncerOutlet />}.
- useRoomAnnouncer(): polite, assertive, say(lines), now(text).
- Shell: say(linesForEvent(event, context)) and clockWarningLine(...). For a
  seat event, context.mySeat is the seat before the event.
- The builder speaks "You drafted X. You pick again in N picks." and "Time ran
  out. X was drafted for you." The Draft view (MD-T054) must not say them again.
- System chat lines (name null) are how every 12.4 line is spoken: paused,
  resumed, changed, removed, clock and autopick changes, closed. state,
  pick_changed and pick_removed add none of their own, because they carry no
  actor name. The server tasks must write each of these as a system line, also
  when chat is off. A pick with madeBy "owner" gets no pick line for the same
  reason.
- The autopick notice line (12.4, "You missed two picks...") is left to
  MD-T058.
- useChatToasts({ messages, listRef, view, renderTitle, isOwn, ready }):
  isOwn and ready are additions. Pass ready false until history is loaded.

## Choices where the spec was silent

- The assertive channel is paced like the polite one, so two urgent lines do
  not overwrite each other.
- Read the room jumps the polite queue.
- "Time ran out" is kept even when a turn message follows it.
- The turn message is also said on resume, if the pick is the reader's.
- Singular forms: "in 1 pick", "Last pick:", "Last two picks:". Times of a
  minute or more read "1 minute 5 seconds left."
- Read the room adds "The draft has not started.", "The room is closed." and
  "The draft is finished."
- A toast shown again with the same id restarts its time.

## Types defined locally (not in lib/mock-draft/types.ts)

AnnounceSettings, AnnouncePicks, AnnounceChat, SpokenLine, SpokenPick,
AnnounceContext, AnnounceChannel, RoomSummaryInput, RoomAnnouncer,
ChatMessage, ToastInput, ToastApi.

## Open points

- There is no column for the Shift and R setting (spec 21.5). The type has
  shortcut; storing it needs an additive column on mock_draft_member_views.
- The top-layer check reads where focus is, as the spec asks. If focus falls to
  the page body while two dialogs are open (a click on plain text), Escape
  closes both. bottom-sheet behaves the same.
- Overflow restore depends on close order. If a dialog and a ConfirmDialog over
  it unmount in the same commit and the confirm is a later sibling of the
  dialog, the page can stay locked. Draw the confirm inside the dialog's
  children, or close it first. SlideUpDialog already had this trait.

## Checks

- npx tsc --noEmit -p .: clean.
- npx eslint on the files above: clean.
- vitest, new tests plus bottom-sheet and sheet-rotation: 7 files, 60 passed.
- vitest, tests of the existing users of both dialogs: 51 files, 545 passed.
  Run after both dialog edits. It includes Signal Scout tests, which another
  agent is editing.
- vitest guard.test and naming.test: 11 files, 71 passed.

## Unverified

No browser or screen reader check: nothing is mounted until the room shell.
Toast placement, reduced motion and the settings dialog's looks are untested in
a real browser.
