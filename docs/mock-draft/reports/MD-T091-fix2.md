MD-T091 fix 2: faults from browser pass 2, except who the computer drafts

FIXED

Fault 3, chat turned autopick off.
- lib/mock-draft/server/member-view.ts now has ENDS_AUTOPICK, one place that says which actions turn autopick off: chat, queue, list order, settings, team name. All are false. Flip one to true to change it. No action ever turns autopick on.
- A pick (in the database) and "Take back control" still turn it off.
- These actions still reset the count of missed picks when autopick is already off.
- Autopick notice copy is now "The computer is picking for you. Draft a player, or take back control here."
- Tests: chat.test.ts, room-service.test.ts.

Fault 4, start limit.
- The browser gave up on every request after 15 s, while the start route may run 120 s and builds the whole player list. Start now waits 60 s (lib/mock-draft/room-api.ts, with a test). Other requests keep 15 s.

Fault 5, picture stuck on "Building image".
- The picture download had a limit but the clipboard calls had none. A write that never settles left the button working forever and ignoring presses.
- components/copy-image-button.tsx now limits the picture write (25 s), the retry (5 s) and the link copy (5 s). It ends in words and can be pressed again. With link fallback it ends on the selected link. This component is shared with the league share buttons.
- Tests: copy-image-button.test.tsx.

Fault 6, computer clock at 0:00.
- A computer pick now says "Picking" once its time is spent. Paused with no time left shows no clock. Test: clock-band.test.tsx.

Fault 7, paused banner named the reader.
- Now "You pick when it resumes.", or "Autopick picks for you when it resumes." with autopick on. Test: clock-band.test.tsx.

NOT CHANGED

Fault 10, "You turned on autopick." in two live regions. This matches the announcer's designed repeat: a line said inside a dialog (Room controls) that closes within 1 s is said again on the page, because screen readers can lose it with the dialog (lib/mock-draft/announce-queue.ts, sayAgain). Not reproduced here.

Fault 4, the rest (code read, nothing reproduced).
- Start and take: no retry loop or unbounded wait found in the service code. The one repeat is a single rebuild when settings move during a start, and one resend after a database deadlock.
- Take reads the room and seats, claims a limit, reads the name and badge, then makes one database call. The 15 s timeout was most likely the bloated dev server.
- Start builds the pool in the request: many reads in parallel, plus an ADP history walk of a few pages when the server is cold. It is the slowest request and is now covered by the longer limit.
- The one 503 after 6.5 s: cause unknown. It means a read or write threw, and the server log was not available.
- Pause over 30 s and "We could not confirm that change" on share off: put down to the dev server. The message is accurate when no answer arrives.

Faults 1, 2, 8, 9: computer drafting, left to the other agent.

CHECKS

- npx tsc --noEmit -p .: clean.
- npx eslint on the 13 touched files: clean.
- npx vitest run on lib/mock-draft/server, app/api/mock-draft, components/mock-draft, app/mock-draft, app/draft-card, the copy button, room-api, guard and naming tests: 98 files, 1786 passed, 8 skipped, with 2 unhandled rejections from the new copy button test. Fixed with a catch in the component; the copy button, room-api and picture-description tests then passed (23), no errors. The larger run was not repeated after that one line.

LEFT

- Owner question: should chat ever change autopick? Default built: never.
- The same default also stops queue, list order, settings and team name changes turning autopick off. Plan 8.4 says "their next action in the room switches it back", and design-spec line 1352 has the old notice copy. Neither document was edited.
- Recheck timings (fault 4) on a production build.
- No browser check of these fixes.
