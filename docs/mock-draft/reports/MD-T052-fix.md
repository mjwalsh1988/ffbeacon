MD-T052 fix report

All 24 findings in MD-T052-review.md are fixed. Launch gaps G1 and G2 are left for the lead, with reasons below. No database access, no migration, no route added. Nothing was run in a browser or against a real channel.

WHERE THE FIX DIFFERS FROM THE REVIEW

- M9: the review counts from the version held when the tick's answer arrives. The pick's event usually beats that answer, so that would still read once per pick. The count now starts from the version held when the tick was sent, plus one per pick made. The same wait is used after a refusal that shows the room moved on.
- M11: "This room is for drafters only" is shown only to someone with no team who is not the owner or staff. The review's rule would also have shown it to a drafter whose room was closed while their connection was down. They get the general notice instead.
- L11: window.history.replaceState, not router.replace. The shell already changes its address this way, and router.replace would make the server draw the page again.
- L12 (optional) was done. Coming back to the tab ends the longer wait, but not a wait the server asked for with a 429.
- M2: focus is watched on a wrapper with no box of its own (class "contents"), because the shell had no single box. The rescue waits while the reader's own take back, take a team or pick is running, since those move focus themselves.
- L8: InviteNotice got an optional line for this. The review did not name that file.

WHAT CHANGED FOR A SCREEN READER

- Focus goes to the open view's heading when a control goes away: room handed over, last team taken, autopick turned off by the owner, or Back hiding the view that had focus. It acts only when focus was already lost. A press on plain text cancels it.
- Take back control lands on "Available players" from any view.
- "Try again" for the player list stays as "Loading players" while it loads. Then focus moves to the view heading.
- A failed Pause, Resume, take back or queue save is also a line of plain text under the connection line, until the next action. It is not a live region, so it is said once. A failure already shown in a dialog is not repeated on the page.
- With "Only when chat is closed", messages are read while the Log tab is open.
- The lobby shows and says a lost connection, and does not say it again when the draft starts. A dropout under 3 seconds is silent.
- Names in the lobby open member cards. Player names in a finished room are plain text.

FILES

New:
- components/mock-draft/room/use-focus-rescue.ts, use-connection-news.ts, pool-wait.tsx
- app/mock-draft/page-data.test.ts

Changed:
- app/mock-draft/actions.ts, page-data.ts
- components/mock-draft/room/: room-shell.tsx, room-client.tsx, lobby-room.tsx, room-notices.tsx, connection-line.tsx, finished-view-links.tsx, use-own-view.ts
- components/mock-draft/: card-host.tsx, player-parts.tsx, invite-notice.tsx, board/board-table.tsx, chat/chat-line.tsx, draft/draft-view.tsx
- lib/mock-draft/: room-session.ts, room-store.ts, server/choose-pick.ts (the one export)
- docs/mock-draft/design-spec.md section 5.4
- Tests: actions, room-client, room-wiring, room-session, room-store, md-t053-test-dom.ts

The results page (other agent) uses RoomGone with no props and now gets the new visitor wording. No edit was needed there.

CHECKS

- npx vitest run app/mock-draft components/mock-draft lib/mock-draft plus the guard and naming tests: 105 files, 1544 tests, all passed.
- npx tsc --noEmit -p . and npx eslint on app/mock-draft, components/mock-draft and lib/mock-draft: clean.
- Each finding's old behavior was put back one at a time, and its test failed each time. The files were restored after each.
- The strict mode test the review suggested was added: opening twice makes one channel join.

LEFT FOR THE LEAD

1. G1, the ADP date on the setup page. The review's fix would show a false date. The page says "Last changed {date}", and pool-loader.ts notes that snapshots arrive every night whether or not the numbers move. The real date needs the player board and the ADP history, and it changes with the format chosen in the form. Needs: a function exported from lib/mock-draft/pool-loader.ts that answers the date for one format, cached, then a date per format passed to the form. Until then the sentence is left out, which is correct.
2. G2, setup from a league (/mock-draft/new?league={id}). The review does not say which check decides whether the reader may open a league, how lineup spots outside our limits are handled, what rounds to use, or what a redraft league gets. Needs those four answers, then a server read in new/page.tsx that passes prefill to SetupForm. No route or migration. A search found no link to that address today, so the league Draft Room button must wait for it.
3. G3, the three links into the results page and /tools/mock-draft, once the other agent is done. Checked so far: a finished room's results name the source from the same FF Beacon row, so M10 and the results page agree.

CANNOT BE VERIFIED UNTIL THE MORNING

After migrations 0471 to 0474 are applied and the types regenerated:
1. Undo after a changed pick, against the real database (H1).
2. A real channel dropping for under and over 3 seconds, in the lobby and the draft, and one read or none after each computer pick with several tabs open (M9).
3. An owner opening a member's team in a drafters only room: the right notice, and a real 429 on a first read.

In a browser with a screen reader:
4. Every focus move above. The tests use a stand-in page that copies how a browser drops focus from removed and hidden controls.
5. The sticky clock band inside the new wrapper, and the failure line at 360 px in both editions.
