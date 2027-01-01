MD-T052 build report: the room shell, the live connection and the two pages (with MD-T057 part 2)

Built and passing its targeted checks. No existing file was edited, no database access was used and there is no migration. Nothing has run in a browser or against a real channel.

FILES (all new)

- lib/mock-draft/room-store.ts: the room state and how each event changes it. Pure.
- lib/mock-draft/room-api.ts: every request to the room routes. Never throws. A lost answer is the code "no_answer".
- lib/mock-draft/room-channel.ts: the private channel, its token and rejoining.
- lib/mock-draft/room-session.ts: reads, events, heartbeat, polling and the clock nudge.
- lib/mock-draft/room-fixtures.ts: test support, imported by tests only.
- components/mock-draft/room/: room-client.tsx, room-shell.tsx, lobby-room.tsx, board-slot.tsx, room-cards.tsx, room-notices.tsx, connection-line.tsx, clock-voice.tsx, finished-view-links.tsx, use-room-channel.ts, use-room-voice.ts, use-own-view.ts, use-room-chat.ts, use-owner-actions.ts, use-draft-turn.ts
- app/mock-draft/: actions.ts, page-data.ts, [code]/page.tsx, new/page.tsx, new/new-room-form.tsx
- Tests: room-store, room-api, room-channel, room-session, room-client, room-wiring, actions and both pages.

HOW IT STAYS UP TO DATE

- The next version is applied. An older one is ignored. A gap causes one read of the room, and events that arrive during a read are kept and applied after it.
- Lobby start, lobby settings and lobby seat edits are always read, never patched. The two events of a swap cause one read (tested).
- Heartbeat every 30 seconds, also in a hidden tab. A newer version there causes a read.
- With the channel down, or for a watcher who may not listen, the room is read every 3 seconds (15 in a hidden tab, up to 30 after failures).
- The clock nudge follows the tick rules and uses the server's clock.

DECISIONS TO CHECK

- One bottom bar: the room's bar replaces the site's only while the draft is live or paused. The lobby, the notices and a finished draft keep the site bar (design spec 17). A finished draft on a phone gets a row of view links, so every view can still be reached. Tested in the lobby, live and finished states.
- A closed room, a wrong code and a drafters only room all show the same notice, because the server answers them the same way.
- Focus never moves on a normal page load or because of someone else's event, except when the reader's control goes away. When the draft ends, focus goes to See results if it was on a control that went.
- After a pick request gets no answer, the room is read before anything is said. If the pick was made, nothing is said to have failed.
- The reason for an automatic pause is known only from the live event. After a page reload the room says only that it is paused.

BUGS FOUND BY THE TESTS, FIXED

- After a failed player list load, each room read could start another load at once and the retry could stall. There is now one retry timer.
- A deadline already past when the room was read skipped the random wait, so every open tab would have nudged the server at the same moment.

CHANGES NEEDED IN OTHER FILES (none block this task)

- lib/mock-draft/server/choose-pick.ts: export readFormatRanks. app/mock-draft/actions.ts repeats it today because it is private. Then the action can call it.
- components/mock-draft/draft/draft-view.tsx, the Available players heading (line 215): add id="md-available-players". The shell now finds the heading by its text, so a copy change there would silently lose the focus move. Then change the lookup in room-shell.tsx (line 124) to use the id.
- components/mobile-tab-bar.tsx: no change needed. It already follows tabsReplaced.

NOT BUILT

- The results page. See results links to /mock-draft/{code}/results, which is a 404 until that task is done. The room snapshot has no results in it. MD-T059B-fix.md has notes for the results page and nothing for this shell.
- /tools/mock-draft, which some room links point to, the share image and the sitemap entries.
- On the setup page: the ADP date is empty (no cheap way to read it), and filling the form from one of the reader's leagues is not wired.

CHECKS

- npx vitest run on components/mock-draft, app/mock-draft, lib/mock-draft/room- and the suspension coverage test: 648 passed. After that only an unused test import was removed.
- npx vitest run on the guard and naming tests plus all the new tests: 288 passed.
- npx tsc --noEmit -p . and npx eslint on the new files: clean.
- Not run, as told: the build, the full test run, the full lint.

NOT COVERED BY A TEST OF ITS OWN

- The player and member cards as the shell opens them (room-cards.tsx), and the board tray slot (board-slot.tsx) beyond the edit and change player path.
- The tests stub server-only. A search found only type imports of server modules in client files, but the build is the real proof.
- The fake page used in tests has no layout, so 44 px targets, sticky parts and what shows at each width are unchecked.

CANNOT BE VERIFIED UNTIL THE MORNING

After migrations 0471 to 0474 are applied and the types regenerated:

1. A real private channel join, with a member's token, for a drafter and for a watcher. A drafters only room must refuse the channel to someone without a team.
2. A token refresh during a long draft, and signing out in another tab.
3. Two browsers in one draft: picks, pause, undo, fix a pick, a team taken over, and the owner leaving.
4. A lost connection and a sleeping laptop, then coming back.
5. The whole draft with a screen reader: each thing said once, and focus at lobby, start, pause and the end.
6. 360 px, 500 px and desktop widths, in both editions.
