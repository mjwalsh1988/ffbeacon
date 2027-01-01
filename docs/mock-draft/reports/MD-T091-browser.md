MD-T091 browser pass, 2026-12-31, local dev server (http://localhost:3000), signed in as admin

Feature switch: turned ON in /admin/mock-draft, saved, and still ON at the end. Edition restored to night.

Read first: other work was changing files while this ran. At 7:01 PM the grade files changed (draft-grades.tsx, lib/draft-grading/scale.ts): results went from "A MINUS" to "A-" (accessible name "A minus", plan 21.4 items 17 and 17a). The brief's "grades show in words" is replaced by that rule. The dev server also did full reloads, and one results request returned 500 "__webpack_modules__[moduleId] is not a function" (a retry gave 200). I take that to be hot reload, but recheck on a fresh build.

FAULTS, by severity

High

1. Computer teams can finish a 2 tight end TE premium room with no decent tight end.
   Room B (n13ex1wjg5): Superflex TE premium, 2 TE slots, 12 teams, 20 rounds, me on autopick.
   Team 10 (rebuilder): Mason Taylor r13 (value 1234), Gunnar Helm r14 (1257), Chig Okonkwo r16 (1334).
   Team 4 (competitor): Juwan Johnson r13 (1185), Hunter Henry r14 (1170), Mark Andrews r17 (825), Mike Gesicki r19 (766).
   Team 3 (balanced): Kelce r11 (1875), Stowers r12 (1689), Washington r18 (850).
   Team 7 (competitor): Freiermuth r12 (1545), Barner r14 (1443), Otton r18 (835).
   Owner rule: in a 2 TE league a team gets at least one decent tight end.

2. Single slot position taken in back to back early rounds in 1QB, 1 TE (room A, 956mb5u3nd).
   Team 2 (rebuilder): Brock Bowers at 1.02, then Harold Fannin Jr. (value 5289) at pick 23, with Chris Olave (7013) and Zay Flowers (6525) still there. It ended with 3 tight ends.
   Teams 3, 5, 7, 8, 10 and 11 also ended with 3 tight ends.

3. Picks a person would find strange (room A).
   - CeeDee Lamb (value 10000, rank 2, "repeat injuries" flag, 5 games missed in 3 seasons) lasted to pick 15.
   - Christian McCaffrey, age 30, value 5726, went at pick 14 (competitor) ahead of Lamb (10000) and Justin Jefferson (9613).
   - Matthew Golden (8513) at pick 9 (rebuilder) ahead of Ja'Marr Chase (9927) and Lamb.
   - Kenneth Walker III at 1.01 ahead of Gibbs, Chase and Smith-Njigba.
   - Brock Bowers at 1.02 in a 1QB league with no TE premium.
   Room B: Brock Purdy (8252) at 1.05 ahead of Smith-Njigba (10000).
   Check whether the injury flag is what pushes Lamb down. 5 games in 3 seasons seems low for "repeat injuries".

Medium

4. Lobby announces that you left the team you just took.
   Steps: create a room, press "Take this team" (team 5). Polite region says "mjwalsh took team 5.", "You have team 5.", then about 2 s later "mjwalsh left team 5.". The seat is still yours. Reproduced twice.
   Likely cause: components/mock-draft/lobby/lobby.tsx seatChangeLines. The seat list changes before me.seat, so the new row reads as another member, then is filtered out as "me" and reads as gone.

5. With autopick on, every turn of yours is announced assertively as "You are on the clock. Pick 45. 0 seconds left. Last pick: ...". Seen at picks 45, 69, 93, 189, 213, 237, with instant computer speed. Expected: nothing, or that the computer is picking for you. The last one also stays in the page text after the draft finishes.

6. Breadcrumb "Mock Draft" links to /mock-draft, which is 404. Seen on /mock-draft/new, room and results pages.

7. Tap targets under 44 by 44 at 360 px:
   - Injury marker buttons in the player list and board: 28 by 28.
   - "Public draft card" switch and its label on results: 146 by 28.
   - One player name link on results ("Bo Nix"): 41 by 44.

Low

8. Focus lands on the page body after "Create the room" (new room), after "See results" (results page) and after "Run it again" (setup page, though its status line is announced). Room state changes inside a page handled focus well.
9. Setup form keeps old status text after changing step: "3 is the most for this spot" and "Tight end, 2" stay readable above the step list.
10. Your own actions are named in the third person: "mjwalsh turned on autopick for you.", "mjwalsh closed the room.", "mjwalsh paused the draft.".
11. Results say "No projections for this format, so lineups are not graded." The reason is the time of year (no weeks left before next season), not the format. No lineup chart or table shows, so that could not be tested. It also affects the setup text saying the computer weighs current season points.
12. The lobby has no chat. Design spec section 4 leaves it out, but the brief listed it. Owner may want it. The connection line shows only on a connection problem, so it was not seen.

PASSED

- Switch on: Mock Draft in the nav, on /tools ("Mock Draft Room"), home card "Start a mock draft", bars on the signed-in home, trade calculator, superflex guide, On The Clock and rankings builder.
- /tools/mock-draft: one h1, no skipped headings, no unnamed controls. Empty code and bad code give clear errors with focus handled. "Your mock drafts" listed rooms A, B and D correctly and left out closed room C.
- Setup by keyboard: Tab order matches the page, radios work by arrow keys, focus moves to each step heading, lineup limits are announced, empty name gives a focused error summary with the field tied to it.
- Lobby: all seats Random by default, mode change announced, settings edit (no change and change), copy link announced, team name save, start confirmation.
- Draft: own pick with confirm, timeout pick ("Time ran out. Bijan Robinson was drafted for you."), queue add, player card (focus returns), lineup panel, pause, resume, live clock settings, undo, Fix a pick then change player, chat send, board, autopick switch. Incoming picks never moved focus from the search box. Finish is announced and focus goes to "See results".
- Run it again carried every setting (format, teams, rounds, lineup, clock 30, autopick, speed instant, order, rookies, team order, watching, chat, modes) and said so once.
- Share card: on, public page and both pictures load with no session (fetched with no cookies), text correct; off, page and both pictures give 404.
- Close room from lobby: confirm dialog, "This room is closed", focus on the h1.
- Admin settings page and reports page: one h1, headings in order, no unnamed controls, no overflow. Reports shows "No reports waiting".
- 360 px (script-opened popup, measured, not pictured): no sideways overflow and no real text overlap on tools page, setup steps, lobby, live room (draft, board, teams, chat, lineup, queue, room controls, player card), results, On The Clock grades. Day edition: no text contrast failures found on tools, setup, room views and results.
- On The Clock (Latherin' Up, redraft SF): grades list reads cleanly at desktop and 360 px. Checked partly before and partly after the 7:01 PM grade change: 360 px showed "B-" and "C+". Recheck the spoken form there after the change is finished.
- No browser console errors seen.

SPEED (dev mode)

- First load of a route compiles for 10 to 28 s.
- Computer picks at 3 and 8 s speed sometimes took 18 s, with the clock showing 0:00 while waiting.
- Instant speed: about 2 picks a second, so 240 picks take about 2 minutes.
- /tick usually 0.6 to 1.5 s, once 8.5 s and once 15 s. One /queue took 11.8 s.
- One "[mock draft] POST route failed, aborted, ECONNRESET" during a reload.

COMPUTER DRAFT LOG, room A, Dynasty PPR 1QB, 12 teams, snake, first six rounds

Modes: T1 balanced, T2 rebuilder, T3 competitor, T4 me, T5 competitor, T6 balanced, T7 rebuilder, T8 competitor, T9 rebuilder, T10 balanced, T11 competitor (set by hand in the lobby), T12 rebuilder.
Format: pick, team and mode letter (B balanced, R rebuilder, C competitor), player, position, value.
My edits: pick 4 was my timeout, pick 11 was changed by me from CeeDee Lamb to Puka Nacua, pick 12 was undone once and came back the same, picks 21, 28, 45, 52, 69 are mine.

Round 1: 1 T1B Walker RB 9884; 2 T2R Bowers TE 9810; 3 T3C Smith-Njigba WR 10000; 4 me B.Robinson RB 9341; 5 T5C Gibbs RB 10000; 6 T6B St. Brown WR 9605; 7 T7R Jeanty RB 8853; 8 T8C J.Cook RB 8058; 9 T9R Golden WR 8513; 10 T10B Chase WR 9927; 11 T11C (edited) Nacua WR 9205, IR (it first took Lamb); 12 T12R Tate WR 7358
Round 2: 13 T12R Nabers WR 8861; 14 T11C McCaffrey RB 5726; 15 T10B Lamb WR 10000; 16 T9R McMillan WR 8419; 17 T8C Jefferson WR 9613; 18 T7R Love RB 7350; 19 T6B J.Allen QB 8592; 20 T5C Watson WR 6624; 21 me McBride TE 7246; 22 T3C London WR 6883; 23 T2R Fannin TE 5289; 24 T1B Olave WR 7013
Round 3: 25 T1B Flowers WR 6525; 26 T2R Concepcion WR 4878; 27 T3C Hubbard RB 6016; 28 me Burden WR 6545; 29 T5C J.Taylor RB 5932; 30 T6B P.Washington WR 6855; 31 T7R G.Wilson WR 5962; 32 T8C Ja.Williams RB 5121; 33 T9R Loveland TE 4721; 34 T10B Pickens WR 5783; 35 T11C N.Collins WR 5517; 36 T12R Maye QB 5137
Round 4: 37 T12R Tyson WR 4543; 38 T11C Burrow QB 6153; 39 T10B Likely TE 4734; 40 T9R Odunze WR 5356; 41 T8C Higgins WR 6211; 42 T7R T.Warren TE 4399; 43 T6B Corum RB 5447; 44 T5C Swift RB 4553; 45 me Tuten RB 6264; 46 T3C Jam.Williams WR 4712; 47 T2R Purdy QB 5430; 48 T1B C.Williams QB 5359
Round 5: 49 T1B D.Smith WR 5292; 50 T2R Egbuka WR 4497; 51 T3C Hampton RB 4803; 52 me Stroud QB 4142; 53 T5C K.Williams RB 3497; 54 T6B Hall RB 4447; 55 T7R J.Coleman RB 5105; 56 T8C Mahomes QB 3950; 57 T9R Lemon WR 3765; 58 T10B Irving RB 3868; 59 T11C C.Brown RB 3296; 60 T12R LaPorta TE 4054
Round 6: 61 T12R Judkins RB 3858; 62 T11C Coker WR 3342; 63 T10B McConkey WR 4007; 64 T9R Boston WR 3696; 65 T8C Moore WR 3472; 66 T7R Sadiq TE 2859; 67 T6B J.Love QB 4474; 68 T5C Kittle TE 3158; 69 me An.Williams WR 3083; 70 T3C J.Warren RB 2939; 71 T2R Achane RB 6012, IR; 72 T1B Pollard RB 3165

Full room A shapes (QB/RB/WR/TE): T1 2/7/9/2, T2 2/5/10/3, T3 2/6/9/3, T4 2/6/9/3, T5 2/7/8/3, T6 2/7/9/2, T7 2/5/10/3, T8 2/7/8/3, T9 2/6/10/2, T10 2/6/9/3, T11 2/6/9/3, T12 2/6/10/2. No team hoarded quarterbacks. Average age: competitors 27.2 to 29.4, balanced 25.9 to 27.1, rebuilders 23.7 to 23.9.
Grades room A: balanced teams took 1st, 2nd and 4th; competitors took 10th, 11th and 12th (values against draft price only, no projections).
Room B shapes: every team took 3 QB (superflex) and 3 or 4 TE.

ROWS CREATED IN PRODUCTION (nothing deleted)

Rooms (mock_draft_rooms, owner is the admin account), each with 12 mock_draft_seats rows, plus their picks, events, pool snapshot, member view/queue rows:
- 956mb5u3nd, id 0b66e69a-2fc1-4d1d-9683-f0c80ba3b660, "MDT91 room A 1QB", complete, 240 picks, 1 chat message ("MDT91 test line, hello room"), 1 share card created then turned off (token 293acf61646dc865125b20603ad57bf5)
- n13ex1wjg5, id c2b7f456-ff24-4cdd-894b-17745686a232, "MDT91 room B SF 2TE", complete, 240 picks
- 8jvdom1o3s, id 52f8e326-377c-405b-aba6-eec12bac00c4, "MDT91 room C close me", closed in the lobby (closed_at set, status column still "lobby")
- qgqfpguiiw, id 0e4b80be-15c6-4bbe-a7c7-7db17856c7c9, "MDT91 room D phone", PAUSED at pick 10, 9 picks. It counts toward the open room limit until closed.
Settings row: mock draft settings saved (switch on, then one save with no value change while testing an invalid entry).
The admin account's edition cookie was switched to day and back to night.

NOT TESTED

- Anything needing a second person: joining, drafter-only rooms, watchers, chat toasts from others, chat remove, mute, report (so the reports page was only seen empty), hand over, open a seat.
- Rookie picks, third round reversal, linear order, the Wait option, By hand team order, Remove this pick, Rewind, Pick for a team, Let the computer pick, other list orders (ADP, A to Z, boards), Read the room, clipboard copy of images and results text, grade detail wording on mock results.
- Lineup chart and table (no projections this time of year).
- A real screen reader. Announcements were read from live regions by script.
- Signed-out card check used plain HTTP with no cookies, not a signed-out browser.
- Admin server-side range errors (typing letters left the old number in place and saved it).

The dev server is NOT running any more. It was left running at handback, then the background task ended with exit code 1. The log shows no error before it, and nothing answers on port 3000. I did not restart it, because a build may be in progress (both use .next). Start it with npm run dev. The log also shows requests for a room that is not mine (uxkq99hs2y), so someone else used the server after my pass.
