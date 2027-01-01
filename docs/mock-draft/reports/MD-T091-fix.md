MD-T091 fix round: interface faults (computer picks and grade letters belong to other agents)

FAULTS AND FIXES

4. Lobby said you left the team you just took. seatChangeLines (lobby.tsx) now matches unchanged rows before leaving out the reader, and the effect treats a pending claim as the reader's seat.
5. "0 seconds left" on autopick. No turn call is made while the computer picks for the reader's team ("X was drafted for you." still speaks). No turn message says zero seconds; Read the room says "The time has run out." Turning autopick off on your own pick now gives the turn message.
6. Breadcrumb 404. "Mock Draft" now links to /tools/mock-draft (lib/breadcrumbs.ts).
7. Tap targets. Injury markers are 44 by 44 (a negative vertical margin keeps row height). The "Public draft card" label is 44 tall; the switch already has a 48 px hit area from a pseudo element, so a script that measures the button box still reads 48 by 28. Player name links and buttons have a 44 px minimum width.
8. Focus on the body after Create the room, See results and Run it again. New components/mock-draft/arrival-focus.ts: the button asks, the arriving page focuses its h1.
9. Old status text left on the setup page (and the last turn call after a draft). The announcer now empties a region 14 seconds after writing it.
10. Own actions in the third person. Now "You paused the draft.", "You turned on autopick.", "You closed the room." and so on. Screen-only chat system lines are unchanged, since everyone reads them.
11. "No projections for this format". Now "There are no projections right now, so lineups are not graded." (lib/mock-draft/grade-words.ts, one line). The computer explainer adds "With no games left to project, it picks without them."
Lead item. tsc error for app/mock-draft/new/page.tsx: the default export no longer has a default props object and searchParams is required. The other mock draft, draft card and admin pages already had the right shape.

NOT CHANGED

12. No lobby chat: the design spec leaves it out. Owner decision.
The one results 500 ("__webpack_modules__[moduleId] is not a function"): that message is a stale dev server module map after files changed mid-run, and a retry gave 200. The report holds no other server output. Treated as a mid-edit reload; recheck on a fresh build.
The 18 second computer picks and slow /tick calls (report, SPEED) were not investigated; they were measured in dev mode during edits and compiles.
Console errors: the browser report saw none.

CHECKS

npx tsc --noEmit -p . clean (includes .next/types). npx eslint on touched files clean. vitest over components/mock-draft, app/mock-draft, app/tools/mock-draft, room-store, announce, grade, draft-card, breadcrumbs, guard and naming: 973 passed, 3 failed on the first run (the old 28 px assertion and a missing fake timer in the new test); both files fixed and rerun, 15 passed. New tests failed before the fixes. The tap target tests for the share label and name width were not added (class-only changes). No browser check by this agent. No database writes.

RECHECK IN THE NEXT BROWSER PASS

- Take a team: only "You have team N."
- Autopick on: no "on the clock" calls for your picks, never "0 seconds".
- Focus lands on the h1 after Create the room, See results, Run it again.
- Breadcrumb from setup, room and results.
- 360 px: injury marker rows (spacing and overlap with the name), share label, "Bo Nix".
- Own pause, autopick and close read as "You".
- Production build: results page loads; computer pick timing at 3 and 8 seconds.
