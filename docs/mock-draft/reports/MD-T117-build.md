# MD-T117 build: chat from the lobby to 30 minutes after the finish

## Applied to the database

Migration 0478_mock_draft_chat_window.sql, applied with apply_migration. No table, row or policy changed.

- New internal function mock_draft_int_chat_closes_at(room). Finish time plus chat.chatAfterFinishMinutes from the settings row. 30 when the setting is missing or is not a whole number from 1 to 1440. Nobody may call it directly.
- mock_draft_post_message replaced, same arguments and grants (service_role only). In a finished room it answers chat_closed from the closing time on, for members, the owner and lines from the room itself. It uses clock_timestamp() after the room row is locked.
- mock_draft_topic_open and the Realtime policy were not changed. They already allow the lobby and finished rooms. The topic stays open after the chat closes, so removals still reach the screens.
- lib/database.types.ts regenerated. The only difference is the new function.

Tested on the live database in one rolled back transaction: 43 checks, 0 failed. They cover the lobby, both sides of the boundary for 5, 30 and 1440 minutes, bad settings, system lines, owner and stranger after the lock, mute, report and remove after the lock, the removal event, who may listen in each state, and grants. Afterwards no test room was left and the stored settings were as before. The admin setting has not been stored, so the default of 30 applies.

## Built

- Lobby: a Chat section after Teams, a "Go to chat" button near the top with the count of new messages, toasts, and the "Your room settings" button. That button is an addition: without it nobody in the lobby could turn off chat being read aloud.
- Service: sendMessage refuses early once the close is 5 seconds past by the server clock. The database decides inside those 5 seconds. A retry of a message that was already saved still answers with the saved line.
- Finished room: the chat is beside the results link, now on phones too. It says until when it is open. When it closes, the form becomes one line. If focus was in the form it moves to that line, which reads it; otherwise the line is announced once. Someone who arrives later sees the messages read only and hears nothing.
- Results page: the same chat at the bottom, with a "Go to chat" link at the top.
- Admin: the setting is in the Limits section.
- Cleanup: all lines of a room go chatDays after the finish or close, late ones included. Before, a late line waited until it was that old itself.

## Behavior to know

- Messages from people who were not in the draft are refused after the finish, as before. They now see that in words in place of the form.
- In a drafters only room, a lobby visitor with no team sees words in place of the form, because the server gives them no messages and takes none.
- A change of the setting reaches drafts that have already finished, because the closing time is worked out at each send.
- Opening the results page now also opens the room's live channel.

## New copy

- Chat is open until 8:42 PM EST.
- Chat is closed.
- Chat is closed. Your message was not sent.
- Chat is closed for this draft. Your message was not sent.
- Only people with a team can write in this room. (existing words, new place)
- Only people who were in this draft can write here. (existing words, new place)
- No messages to show.
- Go to chat / Go to chat, 2 new
- The chat did not load. Check your connection and try again.
- You cannot open this chat right now. Reload the page to check again.
- Admin label: Chat stays open after the draft (minutes). Help: How long people can keep writing once a draft finishes. After that the chat can only be read.

Privacy page, before: "Chat messages, and reports about them, are deleted about 30 days after the draft finishes or its room closes. A message sent after the finish is deleted when it is about 30 days old."

Privacy page, after: "People can keep writing in the chat for 30 minutes after the draft finishes. All chat messages, and reports about them, are deleted about 30 days after the draft finishes or its room closes." Both figures come from the admin settings, and the text is still shown only while mock drafts are on.

## Checks

- Type check: clean. Lint on the changed folders: clean.
- Tests named in the brief, with the guard, naming and migration tests: all pass.
- A wider run over all of lib/mock-draft had two failures in the computer pick tests: cpu-lineups.test.ts (takes tight ends sooner when the lineup starts two) and simulation.test.ts (takes the top 150 near their FF Beacon rank). Those files belong to the other agent and were not touched here. The cause was not looked into.

## Not verified

- No browser or screen reader pass. Lobby chat, the finished room on a phone, the closing line and the results page chat have only been tested in the fake page.
- No live message was sent between two signed in browsers in a lobby or a finished room.

## Waiting for the owner

Nothing.
