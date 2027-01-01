MD-T052 review: room shell, live connection, two pages

Found by reading the code. No browser and no real Supabase channel was used. No code was changed.
Checks: npx tsc --noEmit exit 0. eslint on the T052 files clean. vitest on app/mock-draft, components/mock-draft and lib/mock-draft: 89 files, 1405 tests, all passed.
Short paths: room/ is components/mock-draft/room/, session is lib/mock-draft/room-session.ts.

HIGH

H1. Undo stops working after a changed pick. room/room-shell.tsx line 107.
Wrong: last = latestPick(picks) takes the highest seq. Migration 0471 gives a changed pick a new seq, and says the browser cannot work out the last pick. That is why the server sends room.lastPickNo. The store keeps it (room-store.ts lines 150, 181, 206) but the shell never reads it.
Case: at pick 40 the owner changes pick 3, then presses Undo. The dialog names pick 3's player and sends pickNo 3. The server refuses with pick_moved and the owner hears that another pick was just made. This repeats until a new pick is made. The board also marks pick 3 as the latest (line 386).
Fix: const last = picks.find((p) => p.pickNo === room.lastPickNo) ?? null; and drop the latestPick import from the shell. Leave latestPick in use-room-voice, where it is right.
Test: picks 1 and 2, pick 1 changed so it has the highest seq, lastPickNo 2. Undo must name pick 2 and post pickNo 2.

MEDIUM

M1. "Take back control" loses focus outside the Draft view. room/room-shell.tsx lines 240-249.
Wrong: openView("draft") and focusAvailable() run together, while the Draft box is still hidden. A hidden heading takes no focus, and the pressed button has gone.
Case: a member on Board presses Take back control. Focus drops to the page body in the middle of their turn.
Fix: set a flag (focusDraft) instead of calling focusAvailable. In an effect, when the flag is set and shown === "draft", call focusAvailable and clear the flag.
Test: the same press starting from Board. The present test starts on Draft.

M2. Focus drops to the body when a control goes for other reasons. room/room-shell.tsx lines 271-289.
Wrong: focus is rescued only when the draft ends or the seat is lost.
Cases: the owner hands over the room, so the controls dialog closes and its opener, Room controls, is gone. Someone else takes the last computer team while focus is on Take a team. The owner turns off a member's autopick while focus is on its notice button. The acting banner goes while it has focus.
Fix: a general rescue in the shell. Remember the last focused element with onFocusCapture on the room box. In the effect that runs after every render: if document.activeElement is the body, no dialog is open, and the remembered element is no longer connected or is inside a hidden box, call focusView(). Clear the memory on pointerdown outside a control. use-kept-focus.ts already does this for the board. It never steals focus, because it acts only when focus was lost.
Test: hand over the room; take the last team from another browser.

M3. Focus is lost on the player pool's "Try again". room/room-shell.tsx, PoolWait (drawn at line 564).
Wrong: pressing it clears poolFailed, which removes the button being pressed. An automatic retry that succeeds does the same.
Fix: keep the button mounted while loading, with aria-disabled and the text "Loading players". When the pool arrives and the button had focus, move to the view heading. M2's rescue covers that last step.

M4. A take back control, header Pause or Resume, or queue save that fails is spoken once and never shown. room/room-shell.tsx lines 240-249, 636, 667.
Wrong: owner.problem is drawn only inside the two owner dialogs.
Case: a sighted owner presses Pause, it fails, and nothing on the page changes. A screen reader user who misses the line cannot go back to it.
Fix: draw owner.problem as a text line under ConnectionLine when dialog is null, and keep the take back and queue failures in the same line. It must not be a second live region, because the announcer already says it. Clear it on the next action.

M5. The Log tab counts as an open chat. room/room-client.tsx line 65, room-shell.tsx line 118.
Wrong: chatOpen looks only at view=chat, but the Chat or Log tab is state inside the shell. MD-T071-fix says chat is open only when the Chat view is open on its Chat tab.
Case: a member picks "Only when chat is closed", then opens Log. New messages are neither on screen nor read aloud, and waiting lines are dropped.
Fix: lift tab and setTab into Room and pass them to the shell. chatOpen = inDraft && view === "chat" && tab === "chat" && chat is on.
Test: when_closed, Log tab open, a message arrives, and it is read.

M6. The lobby never shows or says that live updates are down. room/lobby-room.tsx (none drawn), room-shell.tsx line 555.
Case: the connection drops in the lobby. The seat list is stale, a member waits for a start, and nothing tells them.
Fix: draw ConnectionLine in LobbyRoom with view.connection. Keep its "already told" memory in Room so the line is not repeated when the draft starts.
Test: the channel fails in the lobby.

M7. Member names in the lobby cannot be opened. room/room-client.tsx line 154.
Wrong: spec section 4 puts the lobby inside the card host. MemberNameButton falls back to plain text without one, so nobody can open a member card or mute a person before the draft starts.
Fix: wrap LobbyRoom in CardHostProvider with the member card the shell uses, and no player card.
Test: press a name in the lobby and the card opens.

M8. Player names are dead buttons when there is no pool. components/mock-draft/player-parts.tsx line 102, room-shell.tsx line 441.
Wrong: a name is a button whenever a card host exists. After a reload of a finished room the pool is null, so nothing opens. With the pool still held, the player route answers only while live or paused, so the card always fails.
Case: a screen reader user hears a button that opens a dialog on every name, and pressing does nothing.
Fix: add canOpenPlayer to the card host value. Set it false when the pool is missing or the status is complete. PlayerNameButton then draws its plain text, as it does with no host. board-table.tsx line 100 (arrows) must use it too.
Test: a finished room with no pool has no player buttons.

M9. Every pick can cause a full room read in every tab. session lines 477-485.
Wrong: after a tick, readSoon(CATCH_UP_MS) is set whenever picksMade > 0 or dueAt is not the deadline held. The read is not cancelled when the live event arrives first. dueAt is also compared as text: advance.ts sends toISOString() and the room may hold the database's form of the same time, so equal times can look different.
Case: 16 tabs and 3 second computer picks. Several full reads per pick, for changes the channel already delivered.
Fix: with the channel up, keep the version held when the answer came. When the timer fires, read only if version() has not moved. Compare the times with Date.parse. Keep the unconditional read when the channel is down.
Test: a tick that made a pick, followed by its event, does no read. The same tick with no event does one.

M10. The value source is named from the wrong setting. app/mock-draft/page-data.ts line 46.
Wrong: it names the site's default source. The pool, ranks and pick values always come from FF Beacon (FFBEACON_SOURCE_SLUG in the pool loader).
Case: an admin makes another source the default. Every mock room then credits FF Beacon's numbers to that source.
Fix: describeSource(sources, FFBEACON_SOURCE_SLUG), imported from lib/signal-check/format.ts. Drop pickDefaultSource. Check that the new results page names it the same way.
Test: default source set to another slug, and the FF Beacon display name is still returned.

M11. The shared "This room is closed" notice is untrue for drafters-only rooms. room/room-notices.tsx lines 57-63.
Case: in a drafters-only room the owner opens a member's team. The member hears "You are watching now", then the follow-up read is refused and they see that the room is closed or the link is wrong. The room is open. A late visitor with a good link is told the same.
Fix: see ruling 2.

LOW

L1. The "Available players" heading is found by its text. room/room-shell.tsx lines 122-126. A wording change breaks focus with no error.
Fix, in components/mock-draft/draft/draft-view.tsx: export const AVAILABLE_PLAYERS_ID = "md-available-players"; and on the h3 at about line 215, which has ref={availableRef}, add id={AVAILABLE_PLAYERS_ID}. In the shell: const heading = document.getElementById(AVAILABLE_PLAYERS_ID) ?? headingRef.current; heading?.focus(); Only one DraftView is mounted, so the id is unique.

L2. app/mock-draft/actions.ts lines 16 and 45-46 copy readFormatRanks from lib/mock-draft/server/choose-pick.ts line 57. The loader and arguments match but the cache key does not, so the reader's list and the computer's picks can use ranks loaded up to 30 minutes apart.
Fix: export readFormatRanks and call const ranks = [...(await readFormatRanks(admin, formatSlug))]; in the action. Remove RANKS_TTL_MS and the memoTtl, loadRankedBoard and currentNflSeason imports.

L3. A second tab of the same member keeps saying they are watching after they take a team in the first. lib/mock-draft/room-store.ts line 219. The event's version equals the heartbeat's, so nothing corrects it.
Fix: in the seat case, also ask for a read when action === "take" and held.me.seat === null.

L4. "You have team ." can be spoken. room/room-shell.tsx line 234. It happens when the take works but the read after it fails.
Fix: use the seat number that was asked for.

L5. FinishedViewLinks leaves out the unread chat count that desktop shows, so phone readers miss it. room/room-shell.tsx line 538.
Fix: pass unreadChat and draw "{n} new" in the Chat link, as ViewLinks does.

L6. A finished room with no live channel polls every 3 seconds for as long as the tab is open. session line 346.
Fix: once status is complete, poll every 60 seconds.

L7. An older answer can end the catch-up. session lines 253-256 return without the check that line 274 makes.
Fix: add if (version() < wantedVersion) readLater(); before that return.

L8. A signed-out member mid-draft sees only "You are invited to a mock draft". room/room-client.tsx line 99.
Fix: when the browser already held the room, add and announce "You were signed out. Sign in to go back to your draft."

L9. A first read refused for too many requests says to check the connection. room/room-notices.tsx line 43.
Fix: pass the server's message to RoomFailed and show it when the answer was a 429.

L10. A dropout of a second or two speaks "down" and then "back". room/connection-line.tsx line 22.
Fix: wait 3 seconds before showing or saying it is down. Say it is back only if down was said.

L11. ?order=failed stays in the address, so a reload repeats the old warning.
Fix: remove it with router.replace after the notice is first drawn.

L12. Failed ticks repeat every 2 to 3 seconds for a whole outage. This is inside the plan's rule.
Fix, optional: after 5 failures in a row, wait 10 seconds between tries. Reset on success or on becoming visible.

TICK RULES

1. Server clock: met.
2. Random wait of 0 to 500 ms, on every page: met, also for a deadline already past.
3. Repeat every 2 to 3 seconds until the deadline moves: met.
4. Wait 10 seconds after a 429: met.
5. Tick at once on becoming visible or rejoining: met.
6. Tick with computer autopick off: met.
7. No tick without a deadline or when not live: met.
8. Heartbeat every 30 seconds in hidden tabs: met. Browsers may stretch it to about 60 seconds, still under the 2 minute limit.
The only storm risk found is the reads after ticks (M9).

SECURITY AND PRIVACY

No finding. Checked: the server render does not read the room, a guest causes no room request, both pages return not found with the feature off, both are noindex, the client imports server modules as types only, and creation goes through the validated route.

RULINGS ON THE BUILDER'S TWO DECISIONS

1. The room bar replaces the site bar only while live or paused: accepted. Spec 17 says the lobby, notices and results keep the site bar. FinishedViewLinks is a fair addition, with L5 fixed.

2. One notice for closed, wrong code and drafters only: one server answer is right, because it does not reveal which rooms exist. The wording is not accepted, because it is false for drafters-only rooms (M11).
Fix for a visitor: h1 "You cannot open this room". Text: "It may be closed, it may be for drafters only, or the link may be wrong. Ask the person who invited you." Keep both links, Start a mock draft and My mock drafts. They are the way forward for a visitor without a seat.
Fix for someone already in the room: if the browser held a room with watch "seated" and no close event came, show spec 5.4's "This room is for drafters only" text. This reveals nothing new to them. If a close event came, say the owner closed it.
Update spec 5.4 to match.

GAPS BEFORE LAUNCH

G1. The setup page never shows the ADP date. app/mock-draft/new/new-room-form.tsx line 60 passes adpAsOf={null}. Fix: read the latest ADP snapshot date for the format in page-data.ts and pass it.
G2. Setup from a league is not wired. Spec 16's /mock-draft/new?league={id} is ignored, though SetupForm accepts a prefill. Fix: read the id in new/page.tsx, check that the reader may open that league, resolve its format with resolveLeagueContext, and pass prefill. If it is left for later, no link may point to it yet.
G3. /tools/mock-draft and /mock-draft/{code}/results now exist in the tree from another agent. They were not reviewed here. Once that work is done, check the three links into them: Check your rooms, My mock drafts, and See results.

TESTS WORTH ADDING

The tests named in H1, M1, M2 and M5 to M10, and React strict mode's double mount making one channel join.

NOT CHECKED, NEEDS A BROWSER PASS

A real channel dropping and rejoining, phone widths, and focus with a real screen reader.
