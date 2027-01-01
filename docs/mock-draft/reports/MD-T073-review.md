# MD-T073 review: admin chat reports

Findings only. RT is app/admin/mock-draft/reports/reports-table.tsx, MOD is
lib/mock-draft/server/moderation.ts. Nothing was opened in a browser or run with a
screen reader. No high findings.

## Medium

M1. RT:198-211. The account link does not lead to the account.
- Wrong: it opens /admin/system/accounts, which has no search or account filter for
  the list. The list shows 100 at a time, ranked by suspicion, and leaves out
  accounts from before 2026-11-28 unless "older" is chosen.
- Failure: the author signed up in October. The admin follows the link and the
  account is not in the list at all, so the printed email does not help.
- Fix: in app/admin/system/accounts/page.tsx accept ?account={uuid}. Validate it as a
  uuid, read that one record in lib/account-tracking/store.ts, and draw only that
  entry with AccountsTable plus a "Show all accounts" link. If it has no record, say
  so. Link from RT with report.senderId, link text "Account of {name}". Then do L1.

M2. RT:173-195 and MOD:250-254. A removal that half worked leaves no way to do what
the message says.
- Failure: the message is removed but closing its reports fails. The admin hears
  "The message was removed, but its reports were not closed. Try again." The page has
  refreshed, report.removed is true, so "Remove message" is gone. Only Dismiss is
  left, one report at a time, saved as no_action. The same row appears when the room
  owner removed the message first.
- Fix: when report.open and report.removed, show one button "Close reports" that calls
  removeChatMessage (it already skips the database function for a removed message and
  closes all open reports as "removed"). No confirm is needed. Name it "Close reports
  of the removed message from {about}", give it the remove button's id so focus
  returns to it, and announce "Closed the reports of the message from {about}."

M3. MOD:204 and RT:59-81. Dismiss closes one report, not the message.
- Wrong: spec 18.4 has one row per message with "Reported by {n} people" and one
  "No action". The build has one row per report.
- Failure: 12 people report one harmless line. The admin sees the same text 12 times
  and dismisses it 12 times.
- Fix, smallest: make dismissReport look up message_id and close every open report of
  that message as no_action, as removal does. In RT let both kinds leave by messageId.
  Update the test "closes that report only". Grouping the rows by message can wait.

M4. RT:147-168. Removal uses an inline confirm that puts focus on "Yes, remove".
- Failure: Enter held or pressed twice on "Remove message" removes it, and there is no
  undo. Escape does not cancel.
- Fix: use components/confirm-dialog.tsx, as spec 11.3 does for the same action:
  title "Remove this message?", description "Everyone in the room stops seeing it.
  This cannot be undone." plus the author and text, confirmLabel "Remove",
  tone="danger", focusCancel. The dialog restores focus to its opener on unmount, so
  set the next focus target after it closes, not in the same step.

M5. RT:176-191. Two rows can have buttons with the same name.
- Failure: Jo reports two lines by Sam in one room. Both buttons read "Remove message
  from Sam in room Friday Mock, reported by Jo".
- Fix: add the message's sent time to the name (read created_at in readMessages and
  format it with formatEastern), or describe each button by the message text with
  aria-describedby. Do both if two lines can share a minute.

M6. "Mute in that room" is not built. Spec 18.4 lists it, and STATE_WORDS already has
"Member muted", which nothing on this page can produce. See the ruling below.

M7. app/admin/mock-draft/page.tsx has no link to this page. Spec 18.3 requires it.
- Fix: under the intro add a Link to /admin/mock-draft/reports, class
  "inline-flex min-h-11 items-center underline underline-offset-4", text "Chat reports".

## Low

L1. MOD:134-138 and RT:206-210. Email is printed in every row, at one auth call per
author, and one failed call fails the whole page. Drop senderEmail, accountEmail and
the text once M1 is in.

L2. RT:142-145. The time sits under the state, so "Dismissed / Dec 31, 1:00 AM EST"
reads as when it was dismissed. It is when it was reported. Fix: move it to the Report
cell as "Reported {time}". In Handled also read resolved_at and show "Handled {time}".

L3. page.tsx:75. Switching Waiting and Handled, or paging, changes only the query
string and nothing is announced. The accounts page uses role="status" for this. Here a
plain role="status" would also speak after each action, so announce heading, count and
page from a small client component only when view or page changes.

L4. page.tsx:46-49. "To stop an account using league pages, suspend it" is out of
date: every mock draft route also calls suspendedJson. Fix: "Suspending an account
also stops it using mock drafts and league pages." The intro in
app/admin/system/accounts/page.tsx says a suspension closes league pages "and nothing
else", which is now wrong too.

L5. RT:123. Message text has no direction or quotes. Fix: dir="auto" on the paragraph,
and quotes around the text as in spec 18.4, so it reads apart from the name.

L6. RT:119-124. The row header holds the whole message, up to 280 characters, which a
screen reader may repeat as the row's header. Fix: put the author in the row header
and the text in its own cell.

L7. actions.ts has no test. Add actions.test.ts: a bad id never reaches requireAdmin
or the admin client, a refused admin check never reaches moderation.ts, and the actor
id comes from the session.

L8. page.tsx:69-96. If the read fails in the refresh after an action, the table and its
live region are replaced by the error, so the result is not heard and focus is lost.
Fix: keep ReportsTable mounted and draw the error in place of its rows.

## Rulings asked for

Bypassing chat.removeMessage: right. The service refuses a closed room, a switched off
feature and a caller who is not the owner or a moderator. Requiring admin replaces
those checks, and staff must be able to act after a room closes.

The removal function is not in 0474. mock_draft_remove_message(p_room_id,
p_message_id, p_actor_id) was created by 0468, which is applied, and is replaced by
0472, which is not. The live database has it with these arguments. Both versions work
in a closed room. Only 0472 also deletes the stored live event, which can otherwise be
replayed with the text for up to 72 hours. Apply 0472 before the feature is turned on.

Sender email: acceptable for admins only, since the accounts page shows it to the same
people, but not needed. Patterns by id already exist: /admin/membership/{user_id},
/admin/system/accounts/{user_id}/delete and /admin/signal-scout/users?user={id}. None
of them suspends an account, so M1 is the fix.

Reporter name: keep it, admin only. It shows one person filing false reports. It must
never reach the room or the author. Spec 18.4 shows only a count, so record this as a
deliberate difference.

Mute in that room: build it before launch. It can only work once 0474 is applied.
- moderation.ts: muteReportedSender(admin, reportId, actorId). Read the report, then
  the message (room_id, sender_id). Refuse a null sender: "This account was deleted."
  Refuse sender_id equal to actorId: "You cannot mute yourself." The database function
  raises an error for that case, so check first.
- Call callRoom(admin, "mock_draft_set_mute", { p_room_id, p_message_id, p_muted: true,
  p_actor_id }) with { not_owner: "The room owner cannot be muted." }. Treat
  "unchanged" as done. Show other refusals in their own words.
- On success close the open reports of that message as "muted".
- 0474 refuses a closed room. Read closed_at in readRooms and show "Room closed"
  in place of the button.
- Confirm: "Mute {name}?", "They can still draft but cannot send messages in this
  room. The message stays unless you remove it.", "Mute", danger. Button name: "Mute
  {name} in room {room}". Announce "Muted {name} in room {room}."
- Muting closes the report, so to do both the admin mutes first and then removes from
  Handled. Handled already offers Remove message.
- Undo from this page can wait. The room owner and moderators can unmute in the room.

Required for launch: M1 to M7, and 0472 and 0474 applied.
Can wait: a waiting count beside the settings page link (nothing else tells an admin
that a report came in, so do it soon), grouping rows by message, unmute from admin,
and the low findings except L1, L2 and L4, which are small enough to do now.

Before 0474: the builder says the page shows a read error. With no reports, which is
the case now (0 rows), the page skips the read and correctly says "No reports
waiting." With any report it shows "The reports could not be read. Reload the page to
try again." That is plain and leaks nothing. The Handled view behaves the same way. No
other admin page reads the new column.

## Checks

- npx tsc --noEmit -p .: no errors
- npx eslint on the reports folder, moderation.ts, its test and lib/nav-tree.ts: clean
- npx vitest run (moderation, nav tree, lost connection, all guard and naming tests):
  20 files, 128 tests passed
- Read-only query of the live database: 0468 applied, 0471 to 0474 not, reason column
  absent, mock_draft_set_mute absent
