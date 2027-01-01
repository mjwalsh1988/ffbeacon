MD-T091 browser pass 2, 2026-12-31 about 8:00 to 9:00 PM EST, local dev server (http://localhost:3000, development mode), signed in as admin

No project code edited. Only this report written. Mock draft switch was already ON. Edition back to night. Dev server left running.

Dev server note: the server left by pass 1 (PID 10816) grew to 13.5 GB of memory and Next restarted it by itself at 8:47 PM (new PID 28116, same parent 20064). I did not start or stop any server. While it was large, single requests took 8 to 30 s and some timed out. Treat the timing faults below as possibly caused by this and recheck on a production build.

FAULTS, by severity

High

1. A 2 tight end TE premium room still ends with teams holding no decent tight end. Room C (k97z7gwk84), 1QB TEP, TE 2, 12 teams, 20 rounds.
   - T5 (competitor): first TE in round 12. Hunter Henry r12 (1256), Pat Freiermuth r13 (1623), Cade Otton r19 (897).
   - T4 (rebuilder): first TE in round 12. Terrance Ferguson (1904), Mason Taylor r13 (1320), Oscar Delp r19 (719).
   - T10 (balanced): Eli Raridon r10 (2024), Gunnar Helm r13 (1257), Colby Parkinson r19 (544).
   Meanwhile T6, T2, T3, T7 and T9 took four tight ends each. Kincaid, Kraft, Pitts and Hockenson (2556 to 3049) were all gone by round 8. Owner rule: at least one decent TE in a 2 TE league.

Medium

2. Large reaches past much higher value early in round 1. A human drafter would call these strange.
   - Room B (SF): Drake Maye (7160, currently Out, ankle) at 1.02 by a rebuilder, ahead of Josh Allen (10000), Gibbs (10000), Chase (9927).
   - Room C: Malik Nabers (8861) at 1.02 by a rebuilder, ahead of Gibbs (10000), Bowers (10000 in TE premium), Chase (9927).
   - Room A: Matthew Golden (8513) at 1.08 by a rebuilder, ahead of Chase (9927) and Jefferson (9613).
   - Room B: Brock Bowers (8553) at 1.07 by a rebuilder, ahead of Bijan Robinson (9341) and Chase.

3. Sending a chat message during a live draft turns your own autopick off, with no notice that it did. Reproduce: room B, turn on "Autopick for you" in Room controls, send a chat message. At your next pick the draft stops and waits (No timer room: forever). The seat row showed autopick false; picks 1, 24, 25, 48, 49 were computer picks, pick 72 waited. Cause: lib/mock-draft/server/chat.ts:254 calls markBack (member-view.ts:186). Plan line 389-390 describes this for autopick set by two timeouts; it also undoes autopick you chose on purpose. Owner decision.

4. Start, Take this team and Pause failed or stalled (dev server).
   - Room A first Start: POST /start 503 after 6.5 s, "That did not work. Nothing changed. Try again." Second press worked (200, 5 s). Server log not available to me.
   - Room C: seat/take and start both timed out at 15 s ("Check your connection and try again"). After a reload both worked in 1 to 4 s.
   - Room D: Pause took more than 30 s to apply.
   - Room B results: turning the public card off said "We could not confirm that change" although it had turned off (all three addresses 404).
   All while the server was bloated. Recheck on a production build.

Low

5. "Copy image" on the public card stayed on "Building image" and ignored further presses after the picture request passed its 20 s limit (first, cold compile, request status 0). A reload fixed it; later copies settled in a few seconds. Shared component components/copy-image-button.tsx. May be an automation clipboard effect.
6. With a timer on, a computer team's clock shows "Time left 0:00" while it picks at 3 s speed.
7. Paused banner says "mjwalsh picks when it resumes." to mjwalsh.
8. Room shapes are very uniform. Every team in room B took exactly 3 QB, every team in A and C exactly 2, and all 10 teams in room D ended QB3 RB4 WR5 TE2 (9 of them plus exactly 1 rookie pick). Real rooms vary more.
9. No running back until round 8 for three teams in room B (T1 my autopick, T7 and T12 rebuilders; T1 starts Monangai and Skattebo) and one in room C (T7 balanced). Plausible for a rebuilder, odd for a balanced or default team.
10. "You turned on autopick." appeared twice about half a second apart in live regions in room A (seen once, not reproduced).

RECHECK OF PASS 1 FAULTS AND FIX LISTS

- Take a team: only "You have team N." PASS (also no old chat lines replayed).
- Autopick on: no "on the clock" calls, no "0 seconds". PASS.
- Focus on h1 after Create the room, Run it again. PASS. See results from a finished room: finish moved focus to "See results"; focus on the results h1 after pressing it could not be read (browser extension error). NOT VERIFIED.
- Breadcrumb "Mock Draft" goes to /tools/mock-draft. PASS.
- Own actions read as "You" (turned on autopick). PASS. Pause text not captured; resume read "The draft is on again."
- Phone width 390 (popup, measured): no sideways overflow on tools page, setup, results, room draft/board/teams/chat. Small looking boxes (3RR info 28x28, Public draft card switch 48x28) both have 44+ hit areas. PASS.
- Results page loads. PASS (dev).
- Pass 1 CPU faults: back to back single slot positions not seen in 1QB (2 or 3 TE per team). CeeDee Lamb went 1.07 (A). 2TE rule still fails (fault 1).
- MD-T117: taking a team and turning chat off then on gave no speech for old lines (own messages only). Chat lock with unsent text: "Chat is closed. Your message was not sent." PASS (room A, 8:38:58 PM; form removed, focus stayed on the button). "Read chat aloud" Off saves in a finished room; that it stays silent for another person's message NOT TESTED.
- Grades: results "C-" style with one role=img named "B minus", "A plus", "C plus" etc, read once; On The Clock (Latherin' Up) "B-" named "B minus"; public card page, its title, both pictures show "B-". PASS.
- Share card (rooms A, D, B): on, page and both pictures 200 with no cookies, noindex, Cache-Control private no-store; off, page and both pictures 404. Copy link announced; Copy image worked (see fault 5). PASS.
- Run it again (room D): format, 10 teams, 15 rounds, lineup, 2 min clock, Instant (changed during the draft), 3RR, rookie picks and rounds, random order, drafters only, chat, and the two hand set modes (Competitor, Rebuilder) all carried, and said so once. PASS. Modes follow the team to its shuffled seat (8 and 9). The room name is not carried (default name).
- Entry points: signed out (no cookies) home, /tools, superflex guide, rankings, On The Clock, trade calculator and footer link to /tools/mock-draft; signed in home bar and search "mock" (1 result). PASS.
- Day edition: no text contrast failures on results (3258 text nodes), a finished room, setup. PASS.
- Desktop width 1366 (popup, measured, not pictured): no overflow, one h1, no skipped headings on results, setup, lobby, board. The main window would not go wider than 929 px, so no desktop screenshots.
- Names and headings: one h1, no skipped levels, no unnamed controls on results. No console errors on the tabs checked.

SPEED (development mode)

Seconds between computer picks, from mock_draft_picks.picked_at:

| Room | Speed | Picks | Median | 95th | Over 3 s |
| A 12 teams | Instant | 238 | 0.54 | 0.88 | 5 |
| B 12 teams | Instant | 239 | 0.51 | 0.75 | 4 |
| C 12 teams | Instant | 239 | 0.54 | 0.73 | 3 |
| D 10 teams | 3 s, then Instant | 149 | 0.54 | 3.49 | 11 |

Room A first 24 computer gaps: 1.05 0.59 0.51 0.49 0.51 0.49 0.53 0.46 0.49 0.49 0.52 0.50 0.48 0.54 0.54 0.51 0.75 0.86 0.55 0.49 0.28 0.61 0.50 0.54. Large maximums are waits on my own turn and pauses. Room D at 3 s: 3.51 3.41 3.40 3.45 3.93 3.72.
Network (browser): /tick usually 0.6 to 0.9 s, worst 12.4 s; my pick POST 4.0 s; start 3.6 to 6.5 s; live-settings 11 s, resume 8 s, chat send 5.3 s (bloated server). Room C 240 picks took 2 min 44 s. No speed fault. The 18 s picks of pass 1 did not recur. 8 s speed not timed.

COMPUTER DRAFTS, first eight rounds (pick, team, mode, player, position, value)
Modes: B balanced, R rebuilder, C competitor, me = my seat on autopick (A pick 2 was my own manual pick).

Room A, 1QB, 12 teams
1 T1B Smith-Njigba WR 10000; 2 me Gibbs RB 10000; 3 T3C B.Robinson RB 9341; 4 T4R Bowers TE 9810; 5 T5C Nacua WR 9205; 6 T6B Jeanty RB 8853; 7 T7R Lamb WR 10000; 8 T8R Golden WR 8513; 9 T9C Chase WR 9927; 10 T10B St. Brown WR 9605; 11 T11B Nabers WR 8861; 12 T12R Jefferson WR 9613;
13 T12R Tate WR 7358; 14 T11B J.Allen QB 8592; 15 T10B Watson WR 6624; 16 T9C J.Cook RB 8058; 17 T8R Love RB 7350; 18 T7R P.Washington WR 6855; 19 T6B K.Walker RB 9884; 20 T5C J.Taylor RB 5932; 21 T4R Burden WR 6545; 22 T3C Olave WR 7013; 23 me McMillan WR 8419; 24 T1B McBride TE 7246;
25 T1B Flowers WR 6525; 26 me Tuten RB 6264; 27 T3C Hubbard RB 6016; 28 T4R C.Williams QB 5359; 29 T5C McCaffrey RB 5726; 30 T6B London WR 6883; 31 T7R Loveland TE 4721; 32 T8R Maye QB 5137; 33 T9C Ja.Williams RB 5121; 34 T10B G.Wilson WR 5962; 35 T11B Pickens WR 5783; 36 T12R Concepcion WR 4878;
37 T12R Fannin TE 5289; 38 T11B Odunze WR 5356; 39 T10B N.Collins WR 5517; 40 T9C Burrow QB 6153; 41 T8R J.Coleman RB 5105; 42 T7R Hampton RB 4803; 43 T6B T.Warren TE 4399; 44 T5C Higgins WR 6211; 45 T4R Tyson WR 4543; 46 T3C Swift RB 4553; 47 me Jam.Williams WR 4712; 48 T1B D.Smith WR 5292;
49 T1B Corum RB 5447; 50 me Likely TE 4734; 51 T3C Moore WR 3472; 52 T4R Judkins RB 3858; 53 T5C Irving RB 3868; 54 T6B Purdy QB 5430; 55 T7R Egbuka WR 4497; 56 T8R McConkey WR 4007; 57 T9C LaPorta TE 4054; 58 T10B Stroud QB 4142; 59 T11B Hall RB 4447; 60 T12R Mendoza QB 3205;
61 T12R Charbonnet RB 3489; 62 T11B Lemon WR 3765; 63 T10B K.Williams RB 3497; 64 T9C C.Brown RB 3296; 65 T8R Boston WR 3696; 66 T7R J.Daniels QB 3947; 67 T6B Rice WR 2872; 68 T5C Lawrence QB 3999; 69 T4R Bryant WR 3085; 70 T3C J.Love QB 4474; 71 me Coker WR 3342; 72 T1B L.Jackson QB 4208;
73 T1B Skattebo RB 3081; 74 me Mahomes QB 3950; 75 T3C Kittle TE 3158; 76 T4R Cooper WR 3273; 77 T5C Henry RB 2408; 78 T6B Achane RB 6012; 79 T7R Em.Johnson RB 2993; 80 T8R B.Allen RB 2907; 81 T9C Stevenson RB 2645; 82 T10B An.Williams WR 3083; 83 T11B Monangai RB 3006; 84 T12R Price RB 3146;
85 T12R B.Thomas WR 2098; 86 T11B J.Warren RB 2939; 87 T10B Pollard RB 3165; 88 T9C Shakir WR 2534; 89 T8R Addison WR 2625; 90 T7R Douglas WR 2658; 91 T6B Downs WR 2593; 92 T5C Waddle WR 2438; 93 T4R Henderson RB 2624; 94 T3C Metcalf WR 2123; 95 me A.J.Brown WR 2815; 96 T1B M.Wilson WR 3057

Room B, superflex, 12 teams
1 me Smith-Njigba WR 10000; 2 T2R Maye QB 7160; 3 T3C J.Allen QB 10000; 4 T4B Burrow QB 9690; 5 T5B Gibbs RB 10000; 6 T6C St. Brown WR 8314; 7 T7R Bowers TE 8553; 8 T8C B.Robinson RB 9341; 9 T9R Chase WR 9927; 10 T10B Nacua WR 7762; 11 T11C Lamb WR 9361; 12 T12R C.Williams QB 8801;
13 T12R Nabers WR 7426; 14 T11C J.Love QB 7441; 15 T10B Purdy QB 8252; 16 T9R Golden WR 7181; 17 T8C Jefferson WR 8290; 18 T7R Tate WR 6079; 19 T6C J.Cook RB 6503; 20 T5B Stroud QB 6923; 21 T4B Mahomes QB 6375; 22 T3C McBride TE 6401; 23 T2R Mendoza QB 5309; 24 me Lawrence QB 6629;
25 me McMillan WR 7081; 26 T2R Love RB 5892; 27 T3C K.Walker RB 7994; 28 T4B Olave WR 5612; 29 T5B Jeanty RB 7259; 30 T6C Prescott QB 5489; 31 T7R Burden WR 5289; 32 T8C L.Jackson QB 6549; 33 T9R Ward QB 5675; 34 T10B London WR 5648; 35 T11C McCaffrey RB 4669; 36 T12R P.Washington WR 5742;
37 T12R Flowers WR 5673; 38 T11C J.Taylor RB 4656; 39 T10B J.Daniels QB 6081; 40 T9R Odunze WR 4383; 41 T8C Watson WR 5560; 42 T7R B.Young QB 5467; 43 T6C Hubbard RB 4844; 44 T5B G.Wilson WR 4892; 45 T4B Pickens WR 5228; 46 T3C Ja.Williams RB 4018; 47 T2R Fannin TE 4523; 48 me N.Collins WR 4473;
49 me Goff QB 4445; 50 T2R Jam.Williams WR 4026; 51 T3C Higgins WR 5389; 52 T4B Likely TE 4126; 53 T5B Tuten RB 4966; 54 T6C Nix QB 3838; 55 T7R Concepcion WR 3949; 56 T8C Hurts QB 4662; 57 T9R Loveland TE 4025; 58 T10B J.Coleman RB 4063; 59 T11C Swift RB 3708; 60 T12R Dart QB 4673;
61 T12R T.Warren TE 3884; 62 T11C Herbert QB 4459; 63 T10B Corum RB 4254; 64 T9R Tyson WR 3828; 65 T8C Hampton RB 3718; 66 T7R McConkey WR 3374; 67 T6C C.Brown RB 2626; 68 T5B D.Smith WR 4394; 69 T4B Boston WR 3178; 70 T3C K.Williams RB 2718; 71 T2R Lemon WR 3204; 72 me Egbuka WR 3673;
73 me LaPorta TE 3490; 74 T2R Cooper WR 2808; 75 T3C Moore WR 2818; 76 T4B Irving RB 3151; 77 T5B Shough QB 3730; 78 T6C Kittle TE 2791; 79 T7R An.Williams WR 2615; 80 T8C Waddle WR 2114; 81 T9R Judkins RB 3182; 82 T10B Hall RB 3610; 83 T11C Coker WR 2849; 84 T12R Bryant WR 2688;
85 T12R Achane RB 4935; 86 T11C Pollard RB 2605; 87 T10B M.Wilson WR 2556; 88 T9R B.Allen RB 2425; 89 T8C Kraft TE 2462; 90 T7R Charbonnet RB 2874; 91 T6C J.Warren RB 2410; 92 T5B Em.Johnson RB 2464; 93 T4B Stevenson RB 2193; 94 T3C Darnold QB 2776; 95 T2R Price RB 2503; 96 me Skattebo RB 2463

Room C, 1QB TE premium, TE 2, 12 teams
1 T1C Smith-Njigba WR 10000; 2 T2R Nabers WR 8861; 3 T3B Chase WR 9927; 4 T4R Gibbs RB 10000; 5 T5C St. Brown WR 9605; 6 me B.Robinson RB 9341; 7 T7B Lamb WR 10000; 8 T8R Jeanty RB 8853; 9 T9C Bowers TE 10000; 10 T10B Jefferson WR 9613; 11 T11C McBride TE 8125; 12 T12B Nacua WR 9205;
13 T12B K.Walker RB 9884; 14 T11C J.Cook RB 8058; 15 T10B Golden WR 8513; 16 T9C Olave WR 7013; 17 T8R Tate WR 7358; 18 T7B McMillan WR 8419; 19 me J.Allen QB 8592; 20 T5C J.Taylor RB 5932; 21 T4R Love RB 7350; 22 T3B London WR 6883; 23 T2R Tuten RB 6264; 24 T1C Flowers WR 6525;
25 T1C McCaffrey RB 5726; 26 T2R Likely TE 5187; 27 T3B Fannin TE 5859; 28 T4R P.Washington WR 6855; 29 T5C Watson WR 6624; 30 me Ja.Williams RB 5121; 31 T7B Pickens WR 5783; 32 T8R C.Williams QB 5359; 33 T9C Hubbard RB 6016; 34 T10B Burrow QB 6153; 35 T11C G.Wilson WR 5962; 36 T12B Loveland TE 4721;
37 T12B Burden WR 6545; 38 T11C N.Collins WR 5517; 39 T10B J.Coleman RB 5105; 40 T9C Corum RB 5447; 41 T8R T.Warren TE 4952; 42 T7B Higgins WR 6211; 43 me Concepcion WR 4878; 44 T5C Swift RB 4553; 45 T4R Maye QB 5137; 46 T3B Hampton RB 4803; 47 T2R Tyson WR 4543; 48 T1C Odunze WR 5356;
49 T1C LaPorta TE 4501; 50 T2R Purdy QB 5430; 51 T3B McConkey WR 4007; 52 T4R Jam.Williams WR 4712; 53 T5C Irving RB 3868; 54 me Judkins RB 3858; 55 T7B D.Smith WR 5292; 56 T8R Egbuka WR 4497; 57 T9C Kittle TE 3418; 58 T10B Hall RB 4447; 59 T11C K.Williams RB 3497; 60 T12B Lawrence QB 3999;
61 T12B Boston WR 3696; 62 T11C J.Love QB 4474; 63 T10B Lemon WR 3765; 64 T9C C.Brown RB 3296; 65 T8R Cooper WR 3273; 66 T7B Kraft TE 3049; 67 me Kincaid TE 2914; 68 T5C Moore WR 3472; 69 T4R An.Williams WR 3083; 70 T3B L.Jackson QB 4208; 71 T2R Charbonnet RB 3489; 72 T1C J.Warren RB 2939;
73 T1C Prescott QB 3319; 74 T2R Sadiq TE 2859; 75 T3B Pitts TE 2556; 76 T4R Em.Johnson RB 2993; 77 T5C Henry RB 2408; 78 me Coker WR 3342; 79 T7B J.Daniels QB 3947; 80 T8R Achane RB 6012; 81 T9C Mahomes QB 3950; 82 T10B Skattebo RB 3081; 83 T11C Pollard RB 3165; 84 T12B Hockenson TE 2712;
85 T12B Henderson RB 2624; 86 T11C Stevenson RB 2645; 87 T10B Rice WR 2872; 88 T9C Downs WR 2593; 89 T8R Monangai RB 3006; 90 T7B B.Allen RB 2907; 91 me Douglas WR 2658; 92 T5C Stroud QB 4142; 93 T4R Bryant WR 3085; 94 T3B Croskey-Merritt RB 2301; 95 T2R Stribling WR 2445; 96 T1C Waddle WR 2438

Rosters, QB RB WR TE

| Team | Room A | Room B | Room C |
| T1 | B 2 7 8 3 | me 3 5 9 3 | C 2 6 9 3 |
| T2 | me 2 6 9 3 | R 3 6 9 2 | R 2 5 9 4 |
| T3 | C 2 7 9 2 | C 3 6 8 3 | B 2 6 8 4 |
| T4 | R 2 6 9 3 | B 3 5 9 3 | R 2 5 10 3 |
| T5 | C 2 6 9 3 | B 3 6 8 3 | C 2 6 9 3 |
| T6 | B 2 7 9 2 | C 3 7 8 2 | me 2 6 8 4 |
| T7 | R 2 6 10 2 | R 3 5 9 3 | B 2 6 8 4 |
| T8 | R 2 5 10 3 | C 3 6 8 3 | R 2 5 10 3 |
| T9 | C 2 7 9 2 | R 3 6 9 2 | C 2 6 8 4 |
| T10 | B 2 5 10 3 | B 3 6 9 2 | B 2 7 8 3 |
| T11 | B 2 7 9 2 | C 3 7 8 2 | C 2 6 9 3 |
| T12 | R 2 5 10 3 | R 3 5 9 3 | B 2 7 8 3 |

Judgment: teams go after different players, no quarterback or tight end hoarding in 1QB or SF, and no back to back runs of a single slot position that look wrong. RB to WR splits lean receiver (often 5 to 9 or 10) but are playable. Injuries: long term knee cases (Achane, Charbonnet type) slid several rounds; Nacua (IR) still went 1.05 to a competitor in A, and McCaffrey (age 30, Doubtful) went in round 3. Weak points are faults 1, 2, 8 and 9.

ROWS IN PRODUCTION (nothing deleted). Owner is the admin account.

| Room | Code | id | State | Picks | Chat messages |
| MDT91B2 A 1QB | 8m54xgkgf1 | ea6fcc61-0ed1-4b55-8540-9c80c3c8c719 | complete, 12 seats | 240 | 2 |
| MDT91B2 B SF | 2j5mwcfurv | 01920238-7fb3-4d3a-88b7-1e2f91a5491f | complete, 12 seats | 240 | 1 |
| MDT91B2 C 2TE TEP | k97z7gwk84 | 0ee1237c-8a2f-404b-b036-1c5f54fe7075 | complete, 12 seats | 240 | 0 |
| MDT91B2 D again | cypxczknn8 | 95b12588-76ac-46ec-8780-326275ee3639 | complete, 10 seats | 150 | 1 |
| mjwalsh's mock draft (from Run it again) | wktjqy3982 | cb7aaf1c-307b-4903-9d5e-3d9604f84e05 | lobby, 10 seats, OPEN | 0 | 0 |

Each also has its events and member view rows. Share cards were created and turned off on A, B and D (no share rows remain). Pools are gone for the finished rooms.
Still present from pass 1: 956mb5u3nd, n13ex1wjg5, 8jvdom1o3s (closed), qgqfpguiiw (paused with its pool, counts toward the open room limit). wktjqy3982 also counts toward it until closed.

NOT TESTED

- Anything needing a second person. Only one Chrome profile is connected. So: chat from others, toasts (including the phone lobby over "Start the draft"), unread counts, "Read chat aloud" actually silent, drafters only for a non drafter, mute, report, remove.
- Dropped connection line on the results page (MD-T117).
- MD-T111: switch off returning 404 for a finished room (I did not turn the site switch off), analytics referrer (production only).
- Lineup chart and projected points (no projections this time of year).
- A real screen reader. Announcements were read from live regions by script.
- Signed out view used requests with no cookies, not a signed out browser.
- 8 s computer speed, pasted clipboard contents, desktop screenshots.
