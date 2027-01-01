# MD-T115 fix, round 3: the computer drafter

Every finding of MD-T115-review2.md is fixed. Where I went further than the review, or differ, it says so. Live players read 2026-12-31. Points order is Competitor / Balanced / Rebuilder.

## Still short of the owner's words

1. Two tight end lineups: 6 to 9 percent of teams still have no top 18 tight end (12 teams, 30 drafts a format). It was 16.5 percent in the review. The review says zero cannot be reached, because some teams rightly take two good ones. In a 16 team room, 4 to 7 percent have none in the top 24.
2. Replaying the browser test's two tight end room on the final code, 2 of 12 teams still end without a decent one: team 7 (best is TE26) and team 9 (best is TE20), both Competitors. In the browser it was 4 teams.
3. Rooms where every team has the same mode still look alike: 4.2 to 6.4 different first choices among 12 teams. Mixed rooms, the default, have 6.4 to 6.9. The review said to stop there.
4. A spare quarterback is still taken with a starting spot open 0.60 to 0.67 times a mixed 1QB draft (1.10 to 1.17 in all-Competitor rooms), always as a bargain at least 24 picks past price. In TE premium a spare tight end is taken 1.2 to 2.4 times a draft, because he can start at flex there.
5. Matthew Golden still goes near pick 10. Our own rank for him is 14 and the market says 95. That is data, and the review said to leave it.
6. In an all-Competitor 1QB room, one late quarterback of the made up test pool (ranked past 120) goes undrafted in 23 of 200 drafts. In mixed rooms nobody in the top 150 was left in 800 drafts.
7. Rooms already started keep the numbers they started with. Only new rooms get these.

## What was done, by finding

1. Reaches (high). reachRounds 1.5 in all modes, with the admin rule. Unforced reaches are 0.00 a draft in every format, room type and size. They were 10.8 (1QB) and 8.6 (superflex). Extra: in round 1 the limit is half that, because a 9 pick jump there is what reads as odd.
2. Spare quarterbacks and tight ends. Both parts as written. Extra: the value rule for a spare needs a fall of at least 24 picks while a spot is open. Early second tight ends (by round 6) are 0.00 a draft in 1QB and superflex, and at most 0.27 with premium (0.42 in a 16 team room).
3. Last call. lastCall 0.6 as written. Extra, for lineups with two tight end spots: it also covers the second spot, it starts a little sooner, and a last call player may enter the draw at 0.7 of the usual least score. It is never on before the first tight end is taken. The script prints the best tight end.
4. Neck. Always "out", never severe and never short term. Barkley now averages 107 (mixed 1QB). He was 148.
5. Kicker and defense floors. Both changes as written. No team under 4 backs or receivers in any of 2,880 rosters across the 16 setups.
6. Sameness. Taste 0.24 and lean 0.14, then stopped. Two numbers moved with it: the same NFL team markdown went from 0.75 to 0.6, because the larger taste brought back three at one position from one team, and the Competitor long injury numbers went from 0.6 to 0.5 (older players 0.5 to 0.42). A team's own opinion can no longer raise a player with a long injury.
7. The 200 draft rule. Written as ruled for mixed rooms: late 1QB quarterbacks only, at most two, in at most 1 percent of drafts. One-mode rooms keep the older allowance of one and the same late quarterback (item 6 above).
8. Migration 0477. Applied with the reviewer's SQL. Checked live, read only: the takeoverMode check is in the function, the 'balanced' fallback is gone, and only postgres can run it. No type change. The begin and rollback trial of a start without takeoverMode was not run.
9. Numbers that vary by draft kind now sit in a rules object on the draft kind (kinds/dynasty-startup.ts), with admin rules under "Draft length and season".
10. The script has --parts=print and --parts=checks.

New beyond the review, from the browser notes:
- topFall 0.4: a healthy first round player does not fall more than 0.4 rounds past his FF Beacon rank (about pick 8 for the top three in a 12 team room).
- longFall 3: any other healthy quarterback, back, receiver or tight end does not fall more than 3 rounds past the later of our rank and ADP. An open spot that must be filled still comes first.
- Both are in the mode files and on the admin page.

## The browser faults (MD-T091-browser.md)

1. Two tight end premium room, no decent tight end. Better, not gone. See items 1 and 2 above.
2. Back to back early tight ends in 1QB. Fixed. In the replay of room A, team 2 takes Bowers in round 1 and its next tight end in round 10.
3. Odd early picks.
   - Lamb was taken at pick 11 by team 11 in that room. The tester then changed that pick to Nacua, which put Lamb back on the board until 15.
   - He reached 11 because several teams' personal opinion of him was 0.83 to 0.91 and nothing stopped a star falling. His "repeat injuries" flag costs only 2 to 6 percent. The level (2 games missed in 2024 and 3 in 2025) is an admin setting from plan 12.16, and I left it alone.
   - On the final code he goes 7th in the replay. In every 12 team room type, the best three healthy players went no later than picks 6, 7 and 8.
   - McCaffrey at 14 is close to market: our rank is 34 and his ADP is 18. Walker (rank 5), Bowers (rank 6) and Purdy (superflex rank about 12) are players we rate far above the market.
   - Picks 12 or more ahead of our rank in the first 15 went from 0.50 to 0.27 a mixed 1QB draft and from 0.55 to 0.22 in superflex.
   - A fixed-seed test holds the top three to pick 8 in a 12 team room.

## Does the simulation match a real room?

Yes. For a real room (0e4b80be, superflex TE premium, 600 players) the stored pool and the script's fresh pool have the same hash for ids, values, ranks, ADP, production and injuries, in the same order. Both use the same pool builder, projection source and injury read, and the admin has no number overrides set. One difference: the script always builds with rookie picks and filters them out when they are off.

## Tests changed, and why

- New fixed-seed tests: reaches, spares, last call, neck, kicker and defense floors, top of the draft, long falls, opinion limits, first choices (at least 6.3, at most 30 percent shared), kind rules. The first choices test counts boards where no overdue star must be taken, since there every team rightly names the same player.
- The pin test of the first engine's picks still passes.
- Drift bounds reset from 200 drafts at 1.2 times the measured figure or tighter. Three got tighter. One got looser: the worst case in an all-Balanced room, 20.5 to 28.5 (measured 23.7), because of the spare and last call rules.
- "Takes tight ends sooner" with two spots: now 24 drafts. The bound by pick 144 went down from 2 to 1.5, because the spare rule holds third tight ends back. The bound by pick 96 went up from 0.5 to 2, and a new one by pick 168 is 4.

## Checks

- tsc clean (8 GB). eslint clean on lib/mock-draft and the script.
- vitest on lib/mock-draft, the admin and API mock draft folders, and every guard, naming and migration test: 75 files, 1,904 passed, 8 skipped (opt-in runs).
- The 200 draft run was cut short at the lead's time cap. Done at 200: how the board falls in all 10 rooms, what a format changes, and 13 of 16 format and team count rule groups, with 0 rule problems. Not done at 200: 1QB TE premium at 12, 14 and 16 teams in the rule group, and the rookie picks on group. Those pass at the normal count.
- Not checked: no browser or live room was played on the final code. The real rooms were replayed by script.

## Files

lib/mock-draft: types.ts, cpu.ts, cpu-worth.ts, cpu-weights.ts, starter-need.ts, roster-shape.ts, availability.ts, pool-loader.ts, server/start-room.ts, kinds/dynasty-startup.ts, cpu-modes (types, competitor, balanced, rebuilder, tuning, first-numbers-fixture), and their tests. scripts/mock-draft-cpu-sim.ts. supabase/migrations/0477_mock_draft_start_needs_takeover_mode.sql.

## Tables: 12 teams, 30 drafts a setup

"SHAPE" lines list only the exceptions: three single slot picks in a row, or the same single slot position twice in a row past a backup, out of 120 teams a mode. Setups not named had none. No roster went over the quarterback or tight end caps, past the back and receiver balance, or under 4 of either.

Dynasty PPR 1QB, 20 rounds, rookie picks off
  Competitor: QB 2.0 (2 to 2), RB 6.4 (5 to 8), WR 8.8 (7 to 10), TE 2.8 (2 to 3), rookie picks 0.0; age 28.1, projected 2235, per game 143.6; long injuries in 10 rounds 0.00, in all 0.00; short in 10 rounds 0.89, in all 2.28; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.0
  Balanced: QB 2.0 (2 to 2), RB 6.5 (5 to 8), WR 8.9 (7 to 10), TE 2.6 (2 to 3), rookie picks 0.0; age 26.3, projected 1933, per game 132.2; long injuries in 10 rounds 0.14, in all 0.28; short in 10 rounds 1.37, in all 3.41; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.0
  Rebuilder: QB 2.0 (2 to 2), RB 5.7 (5 to 7), WR 9.8 (9 to 10), TE 2.4 (2 to 3), rookie picks 0.0; age 24.1, projected 1571, per game 114.5; long injuries in 10 rounds 0.34, in all 0.72; short in 10 rounds 1.37, in all 2.95; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.1

Dynasty PPR 1QB, 20 rounds, rookie picks on
  Competitor: QB 2.0 (2 to 2), RB 6.2 (5 to 7), WR 8.4 (8 to 9), TE 2.0 (2 to 2), rookie picks 1.5; age 27.6, projected 2252, per game 144.8; long injuries in 10 rounds 0.00, in all 0.00; short in 10 rounds 0.61, in all 2.29; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.0
  Balanced: QB 2.0 (2 to 2), RB 5.0 (4 to 5), WR 7.0 (7 to 8), TE 2.0 (2 to 2), rookie picks 4.0; age 26.3, projected 1892, per game 132.1; long injuries in 10 rounds 0.16, in all 0.23; short in 10 rounds 1.16, in all 2.84; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.0
  Rebuilder: QB 2.0 (2 to 2), RB 4.3 (4 to 5), WR 5.8 (5 to 7), TE 2.0 (2 to 2), rookie picks 5.9; age 23.9, projected 1485, per game 110.1; long injuries in 10 rounds 0.34, in all 0.54; short in 10 rounds 0.98, in all 1.89; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.0

Dynasty PPR 1QB, 25 rounds, rookie picks off
  Competitor: QB 2.0 (2 to 2), RB 8.8 (8 to 10), WR 11.2 (10 to 12), TE 3.0 (3 to 3), rookie picks 0.0; age 27.9, projected 2231, per game 142.5; long injuries in 10 rounds 0.00, in all 0.00; short in 10 rounds 0.83, in all 3.15; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.0
  Balanced: QB 2.0 (2 to 2), RB 8.1 (8 to 9), WR 11.9 (11 to 12), TE 3.0 (3 to 3), rookie picks 0.0; age 26.5, projected 1935, per game 133.8; long injuries in 10 rounds 0.09, in all 0.17; short in 10 rounds 1.43, in all 4.05; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.0
  Rebuilder: QB 2.0 (2 to 2), RB 8.0 (8 to 8), WR 12.0 (12 to 12), TE 3.0 (3 to 3), rookie picks 0.0; age 24.0, projected 1565, per game 115.3; long injuries in 10 rounds 0.39, in all 0.83; short in 10 rounds 1.34, in all 4.02; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.0

Dynasty PPR 1QB, 25 rounds, rookie picks on
  Competitor: QB 2.0 (2 to 2), RB 8.3 (7 to 10), WR 11.3 (10 to 12), TE 3.0 (3 to 3), rookie picks 0.5; age 27.6, projected 2263, per game 144.2; long injuries in 10 rounds 0.00, in all 0.00; short in 10 rounds 0.66, in all 2.91; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.0
  Balanced: QB 2.0 (2 to 2), RB 6.4 (5 to 8), WR 9.2 (7 to 11), TE 2.8 (2 to 3), rookie picks 4.6; age 26.3, projected 1888, per game 132.1; long injuries in 10 rounds 0.14, in all 0.28; short in 10 rounds 1.11, in all 3.56; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.1
  Rebuilder: QB 2.0 (2 to 2), RB 5.0 (5 to 6), WR 8.3 (7 to 10), TE 2.7 (2 to 3), rookie picks 6.9; age 23.9, projected 1496, per game 111.4; long injuries in 10 rounds 0.33, in all 0.72; short in 10 rounds 0.96, in all 2.50; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.0
SHAPE PPR 1QB, 20 rounds, rookie picks off, Balanced:  runs 1 (Chig Okonkwo at 204, 37 past price)
SHAPE PPR 1QB, 25 rounds, rookie picks off, Competitor: 3 single-slot picks in a row 1 runs 1 (Dallas Goedert at 239, 34 past price)
SHAPE PPR 1QB, 25 rounds, rookie picks off, Balanced: 3 single-slot picks in a row 1 runs 1 (Dallas Goedert at 231, 26 past price)
SHAPE PPR 1QB, 25 rounds, rookie picks on, Balanced: 3 single-slot picks in a row 1 runs 0

Dynasty PPR 1QB, 20 rounds, rookie picks off, counts for each draft
  Mixed: unforced reaches past 18 picks 0.00, forced 0.00; with a spot open: spare quarterbacks 0.67, spare tight ends 0.00, of these by the value rule 0.67; spare tight ends in 6 rounds 0.00; same NFL team 0.00; latest pick of Jahmyr Gibbs 6, CeeDee Lamb 7, Jaxon Smith-Njigba 8
  Competitor: unforced reaches past 18 picks 0.00, forced 0.03; with a spot open: spare quarterbacks 1.10, spare tight ends 0.00, of these by the value rule 1.10; spare tight ends in 6 rounds 0.00; same NFL team 0.03; latest pick of Jahmyr Gibbs 6, CeeDee Lamb 7, Jaxon Smith-Njigba 5
  Balanced: unforced reaches past 18 picks 0.00, forced 0.00; with a spot open: spare quarterbacks 0.03, spare tight ends 0.00, of these by the value rule 0.03; spare tight ends in 6 rounds 0.00; same NFL team 0.03; latest pick of Jahmyr Gibbs 6, CeeDee Lamb 7, Jaxon Smith-Njigba 8
  Rebuilder: unforced reaches past 18 picks 0.00, forced 0.00; with a spot open: spare quarterbacks 0.33, spare tight ends 0.00, of these by the value rule 0.33; spare tight ends in 6 rounds 0.00; same NFL team 0.03; latest pick of Jahmyr Gibbs 6, CeeDee Lamb 7, Jaxon Smith-Njigba 8

Dynasty PPR 1QB, unusual lineups, rookie picks off, 20 rounds unless said
  usual lineup, 360 teams: full lineup 100%; best tight end 2.2% past TE14, 0.8% past TE18; decent last starter QB 100%, RB 95%, WR 99%, TE 99%; first, second and third tight end at pick 60, 147, 223; tight ends gone by pick 48, 96 and 144: 4.5, 9.9, 17.9
  two tight ends, 360 teams: full lineup 100%; best tight end 11.1% past TE14, 6.1% past TE18, 0.0% past TE36; decent last starter QB 100%, RB 94%, WR 99%, TE 100%; first, second and third tight end at pick 57, 118, 194; tight ends gone by pick 48, 96 and 144: 6.6, 12.8, 20.8
  three flex, 360 teams: full lineup 100%; best tight end 1.4% past TE14, 0.3% past TE18; decent last starter QB 100%, RB 90%, WR 98%, TE 100%; first, second and third tight end at pick 61, 149, 224; tight ends gone by pick 48, 96 and 144: 4.5, 9.9, 16.5
  two quarterbacks, 360 teams: full lineup 100%; best tight end 3.1% past TE14, 0.8% past TE18; decent last starter QB 100%, RB 93%, WR 99%, TE 99%; first, second and third tight end at pick 65, 152, 227; tight ends gone by pick 48, 96 and 144: 3.9, 9.4, 17.1
  30 rounds, 360 teams: full lineup 100%; best tight end 1.9% past TE14, 0.6% past TE18; decent last starter QB 100%, RB 95%, WR 99%, TE 99%; first, second and third tight end at pick 60, 152, 197; tight ends gone by pick 48, 96 and 144: 4.5, 9.9, 17.9

Dynasty PPR 1QB, average pick less FF Beacon rank, top 150, in rooms of mixed modes and of one mode
  Mixed: long injury 36.7, short injury 6.9, high risk 6.6, repeat 0.5, healthy -0.5
    Puka Nacua (rank 10, Knee - MCL) 8; De'Von Achane (rank 30, Knee - ACL) 75; Drake Maye (rank 42, Ankle) 33; Lamar Jackson (rank 56, Thumb) 72; Bucky Irving (rank 63, Personal) 57; Jadarian Price (rank 77, Knee - ACL) 100; Michael Wilson (rank 81, Neck) 99; Kyle Monangai (rank 83, Knee) 83; A.J. Brown (rank 90, Hamstring) 100; Saquon Barkley (rank 91, Neck) 107; Jaxson Dart (rank 94, Knee - Meniscus) 111; Tucker Kraft (rank 95, Knee - MCL) 92; Jalen Hurts (rank 96, Calf) 114
  Competitor: long injury 92.4, short injury 12.1, high risk 12.4, repeat -0.0, healthy -1.3
    Puka Nacua (rank 10, Knee - MCL) 6; De'Von Achane (rank 30, Knee - ACL) 144; Drake Maye (rank 42, Ankle) 46; Lamar Jackson (rank 56, Thumb) 81; Bucky Irving (rank 63, Personal) 50; Jadarian Price (rank 77, Knee - ACL) 182; Michael Wilson (rank 81, Neck) 104; Kyle Monangai (rank 83, Knee) 81; A.J. Brown (rank 90, Hamstring) 98; Saquon Barkley (rank 91, Neck) 92; Jaxson Dart (rank 94, Knee - Meniscus) 127; Tucker Kraft (rank 95, Knee - MCL) 85; Jalen Hurts (rank 96, Calf) 113
  Balanced: long injury 45.7, short injury 4.7, high risk 4.5, repeat -1.2, healthy -0.7
    Puka Nacua (rank 10, Knee - MCL) 8; De'Von Achane (rank 30, Knee - ACL) 69; Drake Maye (rank 42, Ankle) 45; Lamar Jackson (rank 56, Thumb) 64; Bucky Irving (rank 63, Personal) 58; Jadarian Price (rank 77, Knee - ACL) 122; Michael Wilson (rank 81, Neck) 94; Kyle Monangai (rank 83, Knee) 78; A.J. Brown (rank 90, Hamstring) 93; Saquon Barkley (rank 91, Neck) 99; Jaxson Dart (rank 94, Knee - Meniscus) 112; Tucker Kraft (rank 95, Knee - MCL) 90; Jalen Hurts (rank 96, Calf) 109
  Rebuilder: long injury 22.9, short injury 0.7, high risk 5.8, repeat 2.1, healthy 0.7
    Puka Nacua (rank 10, Knee - MCL) 9; De'Von Achane (rank 30, Knee - ACL) 67; Drake Maye (rank 42, Ankle) 28; Lamar Jackson (rank 56, Thumb) 76; Bucky Irving (rank 63, Personal) 61; Jadarian Price (rank 77, Knee - ACL) 86; Michael Wilson (rank 81, Neck) 80; Kyle Monangai (rank 83, Knee) 76; A.J. Brown (rank 90, Hamstring) 101; Saquon Barkley (rank 91, Neck) 117; Jaxson Dart (rank 94, Knee - Meniscus) 98; Tucker Kraft (rank 95, Knee - MCL) 85; Jalen Hurts (rank 96, Calf) 114

Dynasty PPR 1QB, a healthy player 12 picks past his rank and ADP, 87 tries: the next team takes him 57%, longest wait 8 picks. Chance on each turn: Competitor 53%, Balanced 61%, Rebuilder 52%
  Balanced, bench, low scorer: 0% of 17
  Balanced, bench, top scorer: 0% of 4
  Balanced, open spot, low scorer: 78% of 18
  Balanced, open spot, middle scorer: 71% of 68
  Balanced, open spot, top scorer: 82% of 241
  Competitor, bench, low scorer: 0% of 8
  Competitor, bench, top scorer: 0% of 2
  Competitor, open spot, low scorer: 0% of 23
  Competitor, open spot, middle scorer: 31% of 71
  Competitor, open spot, top scorer: 72% of 244
  Rebuilder, bench, low scorer: 0% of 11
  Rebuilder, bench, top scorer: 0% of 8
  Rebuilder, open spot, low scorer: 63% of 16
  Rebuilder, open spot, middle scorer: 67% of 61
  Rebuilder, open spot, top scorer: 64% of 252

Dynasty PPR 1QB, a healthy player 24 picks past his rank and ADP, 87 tries: the next team takes him 82%, longest wait 2 picks. Chance on each turn: Competitor 76%, Balanced 89%, Rebuilder 83%
  Balanced, bench, low scorer: 0% of 20
  Balanced, bench, middle scorer: 100% of 2
  Balanced, bench, top scorer: 92% of 13
  Balanced, open spot, low scorer: 100% of 12
  Balanced, open spot, middle scorer: 96% of 45
  Balanced, open spot, top scorer: 92% of 256
  Competitor, bench, low scorer: 0% of 18
  Competitor, bench, middle scorer: 67% of 6
  Competitor, bench, top scorer: 76% of 17
  Competitor, open spot, low scorer: 14% of 14
  Competitor, open spot, middle scorer: 43% of 46
  Competitor, open spot, top scorer: 91% of 247
  Rebuilder, bench, low scorer: 0% of 18
  Rebuilder, bench, top scorer: 90% of 20
  Rebuilder, open spot, low scorer: 100% of 12
  Rebuilder, open spot, middle scorer: 95% of 39
  Rebuilder, open spot, top scorer: 87% of 259
Dynasty PPR 1QB, mixed modes: first choices 6.42, would take 6.49, top three shared 27%
Dynasty PPR 1QB, all Competitor: first choices 4.24, would take 5.51, top three shared 47%
Dynasty PPR 1QB, all Balanced: first choices 6.17, would take 6.64, top three shared 34%
Dynasty PPR 1QB, all Rebuilder: first choices 4.47, would take 4.96, top three shared 44%

Dynasty PPR SF, 20 rounds, rookie picks off
  Competitor: QB 3.0 (3 to 3), RB 6.5 (5 to 7), WR 7.9 (7 to 9), TE 2.6 (2 to 3), rookie picks 0.0; age 27.9, projected 2489, per game 159.1; long injuries in 10 rounds 0.00, in all 0.00; short in 10 rounds 0.90, in all 2.44; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.9
  Balanced: QB 3.0 (3 to 3), RB 5.7 (5 to 6), WR 8.9 (8 to 10), TE 2.4 (2 to 3), rookie picks 0.0; age 26.4, projected 2148, per game 149.1; long injuries in 10 rounds 0.11, in all 0.28; short in 10 rounds 1.43, in all 3.64; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.9
  Rebuilder: QB 3.0 (3 to 3), RB 5.5 (5 to 6), WR 8.9 (8 to 10), TE 2.5 (2 to 3), rookie picks 0.0; age 24.0, projected 1715, per game 129.4; long injuries in 10 rounds 0.34, in all 0.72; short in 10 rounds 1.20, in all 3.07; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.8

Dynasty PPR SF, 20 rounds, rookie picks on
  Competitor: QB 3.0 (3 to 3), RB 5.9 (5 to 7), WR 7.7 (7 to 9), TE 2.0 (2 to 3), rookie picks 1.4; age 27.7, projected 2514, per game 160.9; long injuries in 10 rounds 0.00, in all 0.00; short in 10 rounds 1.02, in all 2.72; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 2.0
  Balanced: QB 3.0 (3 to 3), RB 4.8 (4 to 6), WR 6.2 (6 to 7), TE 2.0 (2 to 3), rookie picks 4.0; age 26.1, projected 2094, per game 147.5; long injuries in 10 rounds 0.13, in all 0.14; short in 10 rounds 1.06, in all 2.79; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.8
  Rebuilder: QB 3.0 (3 to 3), RB 4.4 (4 to 6), WR 5.1 (5 to 6), TE 1.8 (1 to 2), rookie picks 5.8; age 23.9, projected 1641, per game 124.9; long injuries in 10 rounds 0.18, in all 0.36; short in 10 rounds 0.78, in all 1.95; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.9

Dynasty PPR SF, 25 rounds, rookie picks off
  Competitor: QB 3.9 (3 to 4), RB 7.5 (6 to 9), WR 10.7 (9 to 12), TE 3.0 (3 to 3), rookie picks 0.0; age 28.1, projected 2488, per game 159.8; long injuries in 10 rounds 0.00, in all 0.00; short in 10 rounds 0.97, in all 2.88; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.9
  Balanced: QB 3.9 (3 to 4), RB 7.5 (7 to 9), WR 10.6 (9 to 12), TE 3.0 (3 to 3), rookie picks 0.0; age 26.4, projected 2133, per game 148.4; long injuries in 10 rounds 0.12, in all 0.27; short in 10 rounds 1.47, in all 4.47; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.8
  Rebuilder: QB 3.9 (3 to 4), RB 6.7 (6 to 8), WR 11.3 (10 to 12), TE 3.0 (3 to 3), rookie picks 0.0; age 24.0, projected 1745, per game 129.6; long injuries in 10 rounds 0.34, in all 0.73; short in 10 rounds 1.19, in all 3.51; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.9

Dynasty PPR SF, 25 rounds, rookie picks on
  Competitor: QB 3.7 (3 to 4), RB 7.4 (6 to 9), WR 10.4 (9 to 12), TE 3.0 (2 to 3), rookie picks 0.6; age 27.7, projected 2521, per game 162.3; long injuries in 10 rounds 0.00, in all 0.00; short in 10 rounds 0.87, in all 3.12; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.9
  Balanced: QB 3.0 (3 to 3), RB 5.9 (5 to 7), WR 9.0 (8 to 11), TE 2.5 (2 to 3), rookie picks 4.6; age 26.1, projected 2087, per game 146.4; long injuries in 10 rounds 0.15, in all 0.37; short in 10 rounds 1.11, in all 3.63; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.9
  Rebuilder: QB 3.0 (3 to 3), RB 4.7 (4 to 6), WR 7.9 (6 to 9), TE 2.5 (2 to 3), rookie picks 6.9; age 23.9, projected 1648, per game 125.3; long injuries in 10 rounds 0.17, in all 0.63; short in 10 rounds 0.88, in all 2.73; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.9
SHAPE PPR SF, 20 rounds, rookie picks off, Balanced:  runs 1 (AJ Barner at 210, 36 past price)
SHAPE PPR SF, 25 rounds, rookie picks off, Competitor:  runs 1 (Daniel Jones at 212, 36 past price)
SHAPE PPR SF, 25 rounds, rookie picks on, Balanced:  runs 1 (Oronde Gadsden at 275, 85 past price)

Dynasty PPR SF, 20 rounds, rookie picks off, counts for each draft
  Mixed: unforced reaches past 18 picks 0.00, forced 0.00; with a spot open: spare quarterbacks 0.00, spare tight ends 0.10, of these by the value rule 0.03; spare tight ends in 6 rounds 0.00; same NFL team 0.00; latest pick of Jahmyr Gibbs 6, Josh Allen 7, Jaxon Smith-Njigba 8
  Competitor: unforced reaches past 18 picks 0.00, forced 0.00; with a spot open: spare quarterbacks 0.00, spare tight ends 0.17, of these by the value rule 0.07; spare tight ends in 6 rounds 0.00; same NFL team 0.00; latest pick of Jahmyr Gibbs 6, Josh Allen 3, Jaxon Smith-Njigba 7
  Balanced: unforced reaches past 18 picks 0.00, forced 0.00; with a spot open: spare quarterbacks 0.00, spare tight ends 0.07, of these by the value rule 0.03; spare tight ends in 6 rounds 0.00; same NFL team 0.00; latest pick of Jahmyr Gibbs 6, Josh Allen 7, Jaxon Smith-Njigba 8
  Rebuilder: unforced reaches past 18 picks 0.00, forced 0.00; with a spot open: spare quarterbacks 0.00, spare tight ends 0.00, of these by the value rule 0.00; spare tight ends in 6 rounds 0.00; same NFL team 0.00; latest pick of Jahmyr Gibbs 6, Josh Allen 7, Jaxon Smith-Njigba 8

Dynasty PPR SF, unusual lineups, rookie picks off, 20 rounds unless said
  usual lineup, 360 teams: full lineup 100%; best tight end 1.4% past TE14, 0.3% past TE18; decent last starter QB 100%, RB 96%, WR 98%, TE 100%; first, second and third tight end at pick 68, 153, 226; tight ends gone by pick 48, 96 and 144: 3.0, 9.3, 15.9
  two tight ends, 360 teams: full lineup 100%; best tight end 11.1% past TE14, 7.2% past TE18, 0.0% past TE36; decent last starter QB 100%, RB 91%, WR 97%, TE 100%; first, second and third tight end at pick 66, 126, 200; tight ends gone by pick 48, 96 and 144: 4.2, 12.5, 19.4
  three flex, 360 teams: full lineup 100%; best tight end 2.8% past TE14, 0.0% past TE18; decent last starter QB 100%, RB 93%, WR 97%, TE 100%; first, second and third tight end at pick 69, 158, 226; tight ends gone by pick 48, 96 and 144: 3.0, 9.0, 15.8
  two quarterbacks, 360 teams: full lineup 100%; best tight end 1.7% past TE14, 0.0% past TE18; decent last starter QB 100%, RB 95%, WR 97%, TE 100%; first, second and third tight end at pick 69, 152, 226; tight ends gone by pick 48, 96 and 144: 3.1, 9.2, 16.1
  30 rounds, 360 teams: full lineup 100%; best tight end 1.4% past TE14, 0.3% past TE18; decent last starter QB 99%, RB 96%, WR 98%, TE 100%; first, second and third tight end at pick 68, 162, 207; tight ends gone by pick 48, 96 and 144: 3.0, 9.3, 15.6

Dynasty PPR SF, average pick less FF Beacon rank, top 150, in rooms of mixed modes and of one mode
  Mixed: long injury 35.2, short injury 5.5, high risk 10.8, repeat 2.0, healthy -2.1
    Puka Nacua (rank 14, Knee - MCL) 14; Drake Maye (rank 19, Ankle) 14; Lamar Jackson (rank 23, Thumb) 32; De'Von Achane (rank 43, Knee - ACL) 86; Jaxson Dart (rank 46, Knee - Meniscus) 46; Jalen Hurts (rank 48, Calf) 56; Tyler Shough (rank 66, Shoulder - AC Joint) 74; Bucky Irving (rank 76, Personal) 69; Michael Wilson (rank 88, Neck) 114; Jadarian Price (rank 90, Knee - ACL) 117; Kyle Monangai (rank 92, Knee) 97; Tucker Kraft (rank 95, Knee - MCL) 99; A.J. Brown (rank 98, Hamstring) 107; Saquon Barkley (rank 114, Neck) 128
  Competitor: long injury 108.8, short injury 7.9, high risk 10.2, repeat 2.4, healthy -1.4
    Puka Nacua (rank 14, Knee - MCL) 12; Drake Maye (rank 19, Ankle) 12; Lamar Jackson (rank 23, Thumb) 33; De'Von Achane (rank 43, Knee - ACL) 162; Jaxson Dart (rank 46, Knee - Meniscus) 56; Jalen Hurts (rank 48, Calf) 48; Tyler Shough (rank 66, Shoulder - AC Joint) 68; Bucky Irving (rank 76, Personal) 63; Michael Wilson (rank 88, Neck) 114; Jadarian Price (rank 90, Knee - ACL) 202; Kyle Monangai (rank 92, Knee) 93; Tucker Kraft (rank 95, Knee - MCL) 95; A.J. Brown (rank 98, Hamstring) 108; Saquon Barkley (rank 114, Neck) 110
  Balanced: long injury 48.1, short injury 4.1, high risk 3.8, repeat 0.8, healthy -1.7
    Puka Nacua (rank 14, Knee - MCL) 13; Drake Maye (rank 19, Ankle) 16; Lamar Jackson (rank 23, Thumb) 26; De'Von Achane (rank 43, Knee - ACL) 84; Jaxson Dart (rank 46, Knee - Meniscus) 52; Jalen Hurts (rank 48, Calf) 54; Tyler Shough (rank 66, Shoulder - AC Joint) 73; Bucky Irving (rank 76, Personal) 72; Michael Wilson (rank 88, Neck) 106; Jadarian Price (rank 90, Knee - ACL) 139; Kyle Monangai (rank 92, Knee) 93; Tucker Kraft (rank 95, Knee - MCL) 95; A.J. Brown (rank 98, Hamstring) 102; Saquon Barkley (rank 114, Neck) 121
  Rebuilder: long injury 18.9, short injury -0.0, high risk 13.9, repeat 3.2, healthy -0.5
    Puka Nacua (rank 14, Knee - MCL) 16; Drake Maye (rank 19, Ankle) 8; Lamar Jackson (rank 23, Thumb) 36; De'Von Achane (rank 43, Knee - ACL) 80; Jaxson Dart (rank 46, Knee - Meniscus) 37; Jalen Hurts (rank 48, Calf) 61; Tyler Shough (rank 66, Shoulder - AC Joint) 68; Bucky Irving (rank 76, Personal) 75; Michael Wilson (rank 88, Neck) 92; Jadarian Price (rank 90, Knee - ACL) 101; Kyle Monangai (rank 92, Knee) 88; Tucker Kraft (rank 95, Knee - MCL) 89; A.J. Brown (rank 98, Hamstring) 111; Saquon Barkley (rank 114, Neck) 137

Dynasty PPR SF, a healthy player 12 picks past his rank and ADP, 87 tries: the next team takes him 57%, longest wait 8 picks. Chance on each turn: Competitor 41%, Balanced 58%, Rebuilder 39%
  Balanced, bench, low scorer: 0% of 20
  Balanced, bench, middle scorer: 0% of 2
  Balanced, bench, top scorer: 0% of 21
  Balanced, open spot, low scorer: 71% of 17
  Balanced, open spot, middle scorer: 70% of 79
  Balanced, open spot, top scorer: 90% of 209
  Competitor, bench, low scorer: 0% of 24
  Competitor, bench, middle scorer: 0% of 1
  Competitor, bench, top scorer: 0% of 33
  Competitor, open spot, low scorer: 6% of 17
  Competitor, open spot, middle scorer: 31% of 84
  Competitor, open spot, top scorer: 86% of 189
  Rebuilder, bench, low scorer: 0% of 19
  Rebuilder, bench, top scorer: 0% of 27
  Rebuilder, open spot, low scorer: 94% of 16
  Rebuilder, open spot, middle scorer: 60% of 67
  Rebuilder, open spot, top scorer: 66% of 219

Dynasty PPR SF, a healthy player 24 picks past his rank and ADP, 87 tries: the next team takes him 90%, longest wait 2 picks. Chance on each turn: Competitor 82%, Balanced 97%, Rebuilder 88%
  Balanced, bench, low scorer: 64% of 14
  Balanced, bench, middle scorer: 100% of 2
  Balanced, bench, top scorer: 81% of 42
  Balanced, open spot, low scorer: 100% of 15
  Balanced, open spot, middle scorer: 98% of 45
  Balanced, open spot, top scorer: 96% of 230
  Competitor, bench, low scorer: 58% of 19
  Competitor, bench, top scorer: 62% of 60
  Competitor, open spot, low scorer: 0% of 13
  Competitor, open spot, middle scorer: 73% of 52
  Competitor, open spot, top scorer: 90% of 204
  Rebuilder, bench, low scorer: 56% of 18
  Rebuilder, bench, middle scorer: 50% of 2
  Rebuilder, bench, top scorer: 75% of 44
  Rebuilder, open spot, low scorer: 93% of 14
  Rebuilder, open spot, middle scorer: 97% of 35
  Rebuilder, open spot, top scorer: 89% of 235
Dynasty PPR SF, mixed modes: first choices 6.85, would take 6.56, top three shared 23%
Dynasty PPR SF, all Competitor: first choices 5.14, would take 4.88, top three shared 41%
Dynasty PPR SF, all Balanced: first choices 6.07, would take 6.33, top three shared 32%
Dynasty PPR SF, all Rebuilder: first choices 5.44, would take 5.81, top three shared 35%

Dynasty PPR 1QB TEP, 20 rounds, rookie picks off
  Competitor: QB 2.0 (2 to 2), RB 6.7 (6 to 8), WR 8.3 (7 to 9), TE 3.0 (3 to 3), rookie picks 0.0; age 28.0, projected 2281, per game 145.5; long injuries in 10 rounds 0.00, in all 0.00; short in 10 rounds 0.71, in all 1.94; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.0
  Balanced: QB 2.0 (2 to 2), RB 5.9 (5 to 7), WR 9.1 (8 to 10), TE 3.0 (2 to 3), rookie picks 0.0; age 26.5, projected 1976, per game 135.7; long injuries in 10 rounds 0.12, in all 0.28; short in 10 rounds 1.62, in all 3.83; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.1
  Rebuilder: QB 2.0 (2 to 2), RB 5.7 (5 to 6), WR 9.3 (9 to 10), TE 3.0 (2 to 3), rookie picks 0.0; age 24.0, projected 1626, per game 117.6; long injuries in 10 rounds 0.33, in all 0.72; short in 10 rounds 1.23, in all 2.74; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.0

Dynasty PPR 1QB TEP, 20 rounds, rookie picks on
  Competitor: QB 2.0 (2 to 2), RB 6.2 (5 to 7), WR 8.4 (8 to 9), TE 2.0 (2 to 2), rookie picks 1.4; age 27.6, projected 2308, per game 147.3; long injuries in 10 rounds 0.00, in all 0.00; short in 10 rounds 0.67, in all 2.29; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.0
  Balanced: QB 2.0 (2 to 2), RB 5.0 (4 to 5), WR 7.0 (7 to 8), TE 2.0 (2 to 2), rookie picks 4.0; age 26.2, projected 1920, per game 133.5; long injuries in 10 rounds 0.19, in all 0.24; short in 10 rounds 1.06, in all 2.83; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.0
  Rebuilder: QB 2.0 (2 to 2), RB 4.3 (4 to 5), WR 5.7 (5 to 6), TE 2.0 (2 to 2), rookie picks 5.9; age 23.9, projected 1548, per game 114.0; long injuries in 10 rounds 0.28, in all 0.54; short in 10 rounds 0.88, in all 1.88; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.0

Dynasty PPR 1QB TEP, 25 rounds, rookie picks off
  Competitor: QB 2.0 (2 to 2), RB 8.8 (8 to 10), WR 11.2 (10 to 12), TE 3.0 (3 to 3), rookie picks 0.0; age 27.9, projected 2283, per game 146.1; long injuries in 10 rounds 0.00, in all 0.00; short in 10 rounds 0.88, in all 3.23; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.0
  Balanced: QB 2.0 (2 to 2), RB 8.1 (8 to 10), WR 11.9 (10 to 12), TE 3.0 (3 to 3), rookie picks 0.0; age 26.5, projected 1997, per game 135.7; long injuries in 10 rounds 0.14, in all 0.23; short in 10 rounds 1.38, in all 3.97; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.1
  Rebuilder: QB 2.0 (2 to 2), RB 8.0 (8 to 8), WR 12.0 (12 to 12), TE 3.0 (3 to 3), rookie picks 0.0; age 24.0, projected 1614, per game 116.7; long injuries in 10 rounds 0.33, in all 0.78; short in 10 rounds 1.43, in all 4.05; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.0

Dynasty PPR 1QB TEP, 25 rounds, rookie picks on
  Competitor: QB 2.0 (2 to 2), RB 8.3 (7 to 10), WR 11.2 (9 to 12), TE 3.0 (3 to 3), rookie picks 0.5; age 27.6, projected 2307, per game 147.9; long injuries in 10 rounds 0.00, in all 0.00; short in 10 rounds 0.55, in all 2.78; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 0.9
  Balanced: QB 2.0 (2 to 2), RB 6.2 (5 to 8), WR 9.2 (8 to 11), TE 3.0 (3 to 3), rookie picks 4.6; age 26.3, projected 1935, per game 133.2; long injuries in 10 rounds 0.13, in all 0.27; short in 10 rounds 1.11, in all 3.58; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.1
  Rebuilder: QB 2.0 (2 to 2), RB 5.1 (5 to 6), WR 8.4 (7 to 9), TE 2.6 (2 to 3), rookie picks 6.9; age 23.9, projected 1554, per game 114.1; long injuries in 10 rounds 0.33, in all 0.73; short in 10 rounds 0.89, in all 2.52; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.0
SHAPE PPR 1QB TEP, 20 rounds, rookie picks off, Competitor: 3 single-slot picks in a row 1 runs 0
SHAPE PPR 1QB TEP, 20 rounds, rookie picks off, Rebuilder: 3 single-slot picks in a row 1 runs 0
SHAPE PPR 1QB TEP, 20 rounds, rookie picks on, Competitor: 3 single-slot picks in a row 1 runs 0
SHAPE PPR 1QB TEP, 25 rounds, rookie picks off, Balanced:  runs 1 (Dallas Goedert at 238, 32 past price)
SHAPE PPR 1QB TEP, 25 rounds, rookie picks off, Rebuilder: 3 single-slot picks in a row 3 runs 0
SHAPE PPR 1QB TEP, 25 rounds, rookie picks on, Competitor: 3 single-slot picks in a row 1 runs 0
SHAPE PPR 1QB TEP, 25 rounds, rookie picks on, Balanced: 3 single-slot picks in a row 5 runs 0
SHAPE PPR 1QB TEP, 25 rounds, rookie picks on, Rebuilder: 3 single-slot picks in a row 2 runs 1 (Dallas Goedert at 286, 80 past price)

Dynasty PPR 1QB TEP, 20 rounds, rookie picks off, counts for each draft
  Mixed: unforced reaches past 18 picks 0.00, forced 0.00; with a spot open: spare quarterbacks 0.60, spare tight ends 1.80, of these by the value rule 0.60; spare tight ends in 6 rounds 0.27; same NFL team 0.00; latest pick of Jahmyr Gibbs 6, CeeDee Lamb 7, Jaxon Smith-Njigba 8
  Competitor: unforced reaches past 18 picks 0.00, forced 0.07; with a spot open: spare quarterbacks 1.17, spare tight ends 1.63, of these by the value rule 1.17; spare tight ends in 6 rounds 0.27; same NFL team 0.00; latest pick of Jahmyr Gibbs 6, CeeDee Lamb 7, Jaxon Smith-Njigba 6
  Balanced: unforced reaches past 18 picks 0.00, forced 0.03; with a spot open: spare quarterbacks 0.00, spare tight ends 1.23, of these by the value rule 0.00; spare tight ends in 6 rounds 0.17; same NFL team 0.00; latest pick of Jahmyr Gibbs 6, CeeDee Lamb 7, Jaxon Smith-Njigba 8
  Rebuilder: unforced reaches past 18 picks 0.00, forced 0.10; with a spot open: spare quarterbacks 0.20, spare tight ends 1.57, of these by the value rule 0.20; spare tight ends in 6 rounds 0.20; same NFL team 0.00; latest pick of Jahmyr Gibbs 6, CeeDee Lamb 7, Jaxon Smith-Njigba 8

Dynasty PPR 1QB TEP, unusual lineups, rookie picks off, 20 rounds unless said
  usual lineup, 360 teams: full lineup 100%; best tight end 3.3% past TE14, 0.8% past TE18; decent last starter QB 100%, RB 96%, WR 99%, TE 99%; first, second and third tight end at pick 54, 146, 190; tight ends gone by pick 48, 96 and 144: 5.9, 11.6, 18.7
  two tight ends, 360 teams: full lineup 100%; best tight end 11.9% past TE14, 9.2% past TE18, 0.0% past TE36; decent last starter QB 100%, RB 93%, WR 99%, TE 100%; first, second and third tight end at pick 54, 115, 192; tight ends gone by pick 48, 96 and 144: 7.1, 13.0, 21.2
  three flex, 360 teams: full lineup 100%; best tight end 5.6% past TE14, 1.7% past TE18; decent last starter QB 100%, RB 91%, WR 97%, TE 98%; first, second and third tight end at pick 55, 145, 192; tight ends gone by pick 48, 96 and 144: 6.0, 11.7, 17.6
  two quarterbacks, 360 teams: full lineup 100%; best tight end 5.3% past TE14, 1.1% past TE18; decent last starter QB 100%, RB 94%, WR 100%, TE 99%; first, second and third tight end at pick 59, 150, 191; tight ends gone by pick 48, 96 and 144: 4.9, 11.1, 18.4
  30 rounds, 360 teams: full lineup 100%; best tight end 3.1% past TE14, 0.8% past TE18; decent last starter QB 100%, RB 96%, WR 99%, TE 99%; first, second and third tight end at pick 54, 147, 193; tight ends gone by pick 48, 96 and 144: 5.9, 11.6, 18.5

Dynasty PPR 1QB TEP, average pick less FF Beacon rank, top 150, in rooms of mixed modes and of one mode
  Mixed: long injury 36.5, short injury 7.1, high risk 3.6, repeat 0.9, healthy -0.6
    Puka Nacua (rank 10, Knee - MCL) 10; De'Von Achane (rank 30, Knee - ACL) 73; Drake Maye (rank 43, Ankle) 40; Lamar Jackson (rank 57, Thumb) 72; Bucky Irving (rank 63, Personal) 57; Jadarian Price (rank 77, Knee - ACL) 98; Michael Wilson (rank 81, Neck) 99; Tucker Kraft (rank 82, Knee - MCL) 80; Kyle Monangai (rank 84, Knee) 84; A.J. Brown (rank 92, Hamstring) 99; Saquon Barkley (rank 93, Neck) 108; Jaxson Dart (rank 96, Knee - Meniscus) 112; Jalen Hurts (rank 98, Calf) 115
  Competitor: long injury 104.7, short injury 13.6, high risk 9.0, repeat 0.2, healthy -1.3
    Puka Nacua (rank 10, Knee - MCL) 7; De'Von Achane (rank 30, Knee - ACL) 145; Drake Maye (rank 43, Ankle) 48; Lamar Jackson (rank 57, Thumb) 83; Bucky Irving (rank 63, Personal) 51; Jadarian Price (rank 77, Knee - ACL) 196; Michael Wilson (rank 81, Neck) 106; Tucker Kraft (rank 82, Knee - MCL) 72; Kyle Monangai (rank 84, Knee) 80; A.J. Brown (rank 92, Hamstring) 100; Saquon Barkley (rank 93, Neck) 94; Jaxson Dart (rank 96, Knee - Meniscus) 127; Jalen Hurts (rank 98, Calf) 113
  Balanced: long injury 49.4, short injury 5.2, high risk 1.7, repeat -0.8, healthy -0.9
    Puka Nacua (rank 10, Knee - MCL) 8; De'Von Achane (rank 30, Knee - ACL) 74; Drake Maye (rank 43, Ankle) 45; Lamar Jackson (rank 57, Thumb) 65; Bucky Irving (rank 63, Personal) 58; Jadarian Price (rank 77, Knee - ACL) 125; Michael Wilson (rank 81, Neck) 93; Tucker Kraft (rank 82, Knee - MCL) 79; Kyle Monangai (rank 84, Knee) 82; A.J. Brown (rank 92, Hamstring) 92; Saquon Barkley (rank 93, Neck) 100; Jaxson Dart (rank 96, Knee - Meniscus) 112; Jalen Hurts (rank 98, Calf) 112
  Rebuilder: long injury 22.5, short injury 1.7, high risk 4.6, repeat 1.1, healthy 0.7
    Puka Nacua (rank 10, Knee - MCL) 10; De'Von Achane (rank 30, Knee - ACL) 66; Drake Maye (rank 43, Ankle) 29; Lamar Jackson (rank 57, Thumb) 76; Bucky Irving (rank 63, Personal) 62; Jadarian Price (rank 77, Knee - ACL) 86; Michael Wilson (rank 81, Neck) 85; Tucker Kraft (rank 82, Knee - MCL) 73; Kyle Monangai (rank 84, Knee) 78; A.J. Brown (rank 92, Hamstring) 103; Saquon Barkley (rank 93, Neck) 120; Jaxson Dart (rank 96, Knee - Meniscus) 99; Jalen Hurts (rank 98, Calf) 115

Dynasty PPR 1QB TEP, a healthy player 12 picks past his rank and ADP, 87 tries: the next team takes him 69%, longest wait 5 picks. Chance on each turn: Competitor 55%, Balanced 79%, Rebuilder 63%
  Balanced, bench, low scorer: 0% of 13
  Balanced, bench, top scorer: 0% of 5
  Balanced, open spot, low scorer: 67% of 18
  Balanced, open spot, middle scorer: 77% of 65
  Balanced, open spot, top scorer: 87% of 247
  Competitor, bench, low scorer: 0% of 8
  Competitor, bench, middle scorer: 0% of 1
  Competitor, bench, top scorer: 0% of 2
  Competitor, open spot, low scorer: 0% of 20
  Competitor, open spot, middle scorer: 29% of 70
  Competitor, open spot, top scorer: 74% of 247
  Rebuilder, bench, low scorer: 0% of 14
  Rebuilder, bench, top scorer: 0% of 5
  Rebuilder, open spot, low scorer: 67% of 15
  Rebuilder, open spot, middle scorer: 73% of 56
  Rebuilder, open spot, top scorer: 68% of 258

Dynasty PPR 1QB TEP, a healthy player 24 picks past his rank and ADP, 87 tries: the next team takes him 90%, longest wait 1 picks. Chance on each turn: Competitor 90%, Balanced 94%, Rebuilder 87%
  Balanced, bench, low scorer: 0% of 20
  Balanced, bench, middle scorer: 50% of 2
  Balanced, bench, top scorer: 86% of 14
  Balanced, open spot, low scorer: 92% of 13
  Balanced, open spot, middle scorer: 96% of 46
  Balanced, open spot, top scorer: 98% of 253
  Competitor, bench, low scorer: 0% of 20
  Competitor, bench, middle scorer: 33% of 3
  Competitor, bench, top scorer: 80% of 10
  Competitor, open spot, low scorer: 7% of 15
  Competitor, open spot, middle scorer: 56% of 48
  Competitor, open spot, top scorer: 96% of 252
  Rebuilder, bench, low scorer: 0% of 23
  Rebuilder, bench, top scorer: 88% of 17
  Rebuilder, open spot, low scorer: 100% of 13
  Rebuilder, open spot, middle scorer: 89% of 27
  Rebuilder, open spot, top scorer: 93% of 268
Dynasty PPR 1QB TEP, mixed modes: first choices 6.68, would take 6.64, top three shared 26%
Dynasty PPR 1QB TEP, all Competitor: first choices 4.31, would take 5.46, top three shared 45%
Dynasty PPR 1QB TEP, all Balanced: first choices 6.07, would take 6.14, top three shared 36%
Dynasty PPR 1QB TEP, all Rebuilder: first choices 4.53, would take 4.75, top three shared 45%

Dynasty PPR SF TEP, 20 rounds, rookie picks off
  Competitor: QB 3.0 (3 to 3), RB 6.0 (5 to 7), WR 8.0 (7 to 9), TE 3.0 (2 to 3), rookie picks 0.0; age 28.2, projected 2546, per game 162.6; long injuries in 10 rounds 0.00, in all 0.00; short in 10 rounds 0.88, in all 2.40; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.9
  Balanced: QB 3.0 (3 to 3), RB 6.0 (6 to 7), WR 8.0 (7 to 9), TE 3.0 (2 to 3), rookie picks 0.0; age 26.5, projected 2204, per game 151.2; long injuries in 10 rounds 0.07, in all 0.18; short in 10 rounds 1.35, in all 3.61; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.8
  Rebuilder: QB 3.0 (3 to 3), RB 5.0 (5 to 6), WR 9.0 (8 to 10), TE 3.0 (2 to 3), rookie picks 0.0; age 24.0, projected 1773, per game 131.8; long injuries in 10 rounds 0.32, in all 0.82; short in 10 rounds 1.30, in all 3.00; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.8

Dynasty PPR SF TEP, 20 rounds, rookie picks on
  Competitor: QB 3.0 (3 to 3), RB 5.9 (5 to 7), WR 7.7 (7 to 9), TE 2.0 (2 to 3), rookie picks 1.3; age 27.7, projected 2573, per game 164.2; long injuries in 10 rounds 0.00, in all 0.00; short in 10 rounds 0.87, in all 2.56; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.9
  Balanced: QB 3.0 (3 to 3), RB 4.9 (4 to 5), WR 6.1 (6 to 7), TE 2.0 (2 to 3), rookie picks 4.0; age 26.2, projected 2128, per game 149.8; long injuries in 10 rounds 0.09, in all 0.10; short in 10 rounds 1.05, in all 3.01; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.8
  Rebuilder: QB 3.0 (3 to 3), RB 4.4 (4 to 6), WR 5.1 (5 to 6), TE 1.8 (1 to 2), rookie picks 5.7; age 23.9, projected 1698, per game 128.2; long injuries in 10 rounds 0.19, in all 0.40; short in 10 rounds 0.78, in all 1.82; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.9

Dynasty PPR SF TEP, 25 rounds, rookie picks off
  Competitor: QB 3.9 (3 to 4), RB 7.4 (6 to 9), WR 10.7 (9 to 12), TE 3.0 (3 to 3), rookie picks 0.0; age 28.2, projected 2536, per game 161.4; long injuries in 10 rounds 0.00, in all 0.00; short in 10 rounds 0.83, in all 2.92; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.9
  Balanced: QB 3.9 (3 to 4), RB 7.5 (6 to 9), WR 10.6 (9 to 12), TE 3.0 (3 to 3), rookie picks 0.0; age 26.4, projected 2193, per game 152.2; long injuries in 10 rounds 0.09, in all 0.21; short in 10 rounds 1.42, in all 4.37; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.9
  Rebuilder: QB 4.0 (3 to 4), RB 6.7 (6 to 8), WR 11.3 (10 to 12), TE 3.0 (3 to 3), rookie picks 0.0; age 24.0, projected 1791, per game 133.0; long injuries in 10 rounds 0.34, in all 0.79; short in 10 rounds 1.23, in all 3.54; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.7

Dynasty PPR SF TEP, 25 rounds, rookie picks on
  Competitor: QB 3.7 (3 to 4), RB 7.5 (6 to 9), WR 10.3 (9 to 12), TE 3.0 (3 to 3), rookie picks 0.6; age 27.6, projected 2564, per game 164.5; long injuries in 10 rounds 0.00, in all 0.00; short in 10 rounds 0.83, in all 3.11; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.9
  Balanced: QB 3.0 (3 to 4), RB 5.9 (5 to 7), WR 8.6 (7 to 11), TE 3.0 (3 to 3), rookie picks 4.5; age 26.3, projected 2142, per game 149.7; long injuries in 10 rounds 0.12, in all 0.23; short in 10 rounds 1.08, in all 3.65; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.9
  Rebuilder: QB 3.0 (3 to 3), RB 4.8 (4 to 6), WR 8.0 (7 to 9), TE 2.3 (2 to 3), rookie picks 7.0; age 23.9, projected 1693, per game 127.9; long injuries in 10 rounds 0.24, in all 0.77; short in 10 rounds 0.74, in all 2.63; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.9
SHAPE PPR SF TEP, 25 rounds, rookie picks off, Balanced:  runs 1 (Dallas Goedert at 246, 33 past price)
SHAPE PPR SF TEP, 25 rounds, rookie picks on, Balanced:  runs 4 (Jake Ferguson at 262, 78 past price; Dallas Goedert at 287, 74 past price; Dallas Goedert at 287, 74 past price; Dallas Goedert at 287, 74 past price)
SHAPE PPR SF TEP, 25 rounds, rookie picks on, Rebuilder:  runs 1 (Cade Otton at 298, 76 past price)

Dynasty PPR SF TEP, 20 rounds, rookie picks off, counts for each draft
  Mixed: unforced reaches past 18 picks 0.00, forced 0.07; with a spot open: spare quarterbacks 0.00, spare tight ends 2.37, of these by the value rule 0.00; spare tight ends in 6 rounds 0.20; same NFL team 0.00; latest pick of Jahmyr Gibbs 6, Josh Allen 7, Jaxon Smith-Njigba 8
  Competitor: unforced reaches past 18 picks 0.00, forced 0.00; with a spot open: spare quarterbacks 0.00, spare tight ends 2.00, of these by the value rule 0.10; spare tight ends in 6 rounds 0.07; same NFL team 0.00; latest pick of Jahmyr Gibbs 6, Josh Allen 5, Jaxon Smith-Njigba 8
  Balanced: unforced reaches past 18 picks 0.00, forced 0.00; with a spot open: spare quarterbacks 0.00, spare tight ends 1.70, of these by the value rule 0.00; spare tight ends in 6 rounds 0.03; same NFL team 0.00; latest pick of Jahmyr Gibbs 6, Josh Allen 7, Jaxon Smith-Njigba 8
  Rebuilder: unforced reaches past 18 picks 0.00, forced 0.00; with a spot open: spare quarterbacks 0.03, spare tight ends 2.33, of these by the value rule 0.03; spare tight ends in 6 rounds 0.17; same NFL team 0.00; latest pick of Jahmyr Gibbs 6, Josh Allen 7, Jaxon Smith-Njigba 8

Dynasty PPR SF TEP, unusual lineups, rookie picks off, 20 rounds unless said
  usual lineup, 360 teams: full lineup 100%; best tight end 4.2% past TE14, 0.6% past TE18; decent last starter QB 100%, RB 97%, WR 98%, TE 99%; first, second and third tight end at pick 63, 149, 196; tight ends gone by pick 48, 96 and 144: 4.1, 11.0, 16.7
  two tight ends, 360 teams: full lineup 100%; best tight end 8.9% past TE14, 7.8% past TE18, 0.0% past TE36; decent last starter QB 100%, RB 92%, WR 98%, TE 100%; first, second and third tight end at pick 59, 122, 198; tight ends gone by pick 48, 96 and 144: 5.7, 12.8, 20.1
  three flex, 360 teams: full lineup 100%; best tight end 3.9% past TE14, 0.6% past TE18; decent last starter QB 100%, RB 95%, WR 97%, TE 99%; first, second and third tight end at pick 63, 153, 196; tight ends gone by pick 48, 96 and 144: 3.9, 10.9, 16.9
  two quarterbacks, 360 teams: full lineup 100%; best tight end 3.6% past TE14, 1.1% past TE18; decent last starter QB 100%, RB 96%, WR 98%, TE 99%; first, second and third tight end at pick 64, 151, 195; tight ends gone by pick 48, 96 and 144: 3.9, 10.7, 16.8
  30 rounds, 360 teams: full lineup 100%; best tight end 3.9% past TE14, 1.1% past TE18; decent last starter QB 99%, RB 97%, WR 98%, TE 99%; first, second and third tight end at pick 63, 154, 203; tight ends gone by pick 48, 96 and 144: 4.1, 11.0, 16.5

Dynasty PPR SF TEP, average pick less FF Beacon rank, top 150, in rooms of mixed modes and of one mode
  Mixed: long injury 33.9, short injury 5.2, high risk 10.4, repeat 2.4, healthy -2.1
    Puka Nacua (rank 14, Knee - MCL) 15; Drake Maye (rank 20, Ankle) 14; Lamar Jackson (rank 24, Thumb) 32; De'Von Achane (rank 44, Knee - ACL) 87; Jaxson Dart (rank 47, Knee - Meniscus) 50; Jalen Hurts (rank 49, Calf) 60; Tyler Shough (rank 67, Shoulder - AC Joint) 72; Bucky Irving (rank 76, Personal) 72; Tucker Kraft (rank 83, Knee - MCL) 87; Michael Wilson (rank 90, Neck) 110; Jadarian Price (rank 93, Knee - ACL) 117; Kyle Monangai (rank 95, Knee) 98; A.J. Brown (rank 100, Hamstring) 111; Saquon Barkley (rank 114, Neck) 129
  Competitor: long injury 112.9, short injury 8.3, high risk 10.1, repeat 3.1, healthy -1.7
    Puka Nacua (rank 14, Knee - MCL) 12; Drake Maye (rank 20, Ankle) 15; Lamar Jackson (rank 24, Thumb) 34; De'Von Achane (rank 44, Knee - ACL) 167; Jaxson Dart (rank 47, Knee - Meniscus) 57; Jalen Hurts (rank 49, Calf) 49; Tyler Shough (rank 67, Shoulder - AC Joint) 69; Bucky Irving (rank 76, Personal) 66; Tucker Kraft (rank 83, Knee - MCL) 86; Michael Wilson (rank 90, Neck) 115; Jadarian Price (rank 93, Knee - ACL) 213; Kyle Monangai (rank 95, Knee) 94; A.J. Brown (rank 100, Hamstring) 109; Saquon Barkley (rank 114, Neck) 110
  Balanced: long injury 50.4, short injury 4.2, high risk 4.3, repeat 0.9, healthy -1.8
    Puka Nacua (rank 14, Knee - MCL) 14; Drake Maye (rank 20, Ankle) 17; Lamar Jackson (rank 24, Thumb) 27; De'Von Achane (rank 44, Knee - ACL) 86; Jaxson Dart (rank 47, Knee - Meniscus) 56; Jalen Hurts (rank 49, Calf) 56; Tyler Shough (rank 67, Shoulder - AC Joint) 74; Bucky Irving (rank 76, Personal) 73; Tucker Kraft (rank 83, Knee - MCL) 85; Michael Wilson (rank 90, Neck) 103; Jadarian Price (rank 93, Knee - ACL) 143; Kyle Monangai (rank 95, Knee) 94; A.J. Brown (rank 100, Hamstring) 104; Saquon Barkley (rank 114, Neck) 118
  Rebuilder: long injury 18.3, short injury 0.6, high risk 14.5, repeat 2.3, healthy -0.6
    Puka Nacua (rank 14, Knee - MCL) 16; Drake Maye (rank 20, Ankle) 9; Lamar Jackson (rank 24, Thumb) 38; De'Von Achane (rank 44, Knee - ACL) 80; Jaxson Dart (rank 47, Knee - Meniscus) 37; Jalen Hurts (rank 49, Calf) 61; Tyler Shough (rank 67, Shoulder - AC Joint) 68; Bucky Irving (rank 76, Personal) 76; Tucker Kraft (rank 83, Knee - MCL) 83; Michael Wilson (rank 90, Neck) 97; Jadarian Price (rank 93, Knee - ACL) 102; Kyle Monangai (rank 95, Knee) 90; A.J. Brown (rank 100, Hamstring) 113; Saquon Barkley (rank 114, Neck) 141

Dynasty PPR SF TEP, a healthy player 12 picks past his rank and ADP, 90 tries: the next team takes him 62%, longest wait 8 picks. Chance on each turn: Competitor 50%, Balanced 65%, Rebuilder 52%
  Balanced, bench, low scorer: 0% of 17
  Balanced, bench, middle scorer: 0% of 1
  Balanced, bench, top scorer: 0% of 20
  Balanced, open spot, low scorer: 58% of 19
  Balanced, open spot, middle scorer: 83% of 60
  Balanced, open spot, top scorer: 86% of 243
  Competitor, bench, low scorer: 0% of 29
  Competitor, bench, middle scorer: 0% of 1
  Competitor, bench, top scorer: 0% of 20
  Competitor, open spot, low scorer: 33% of 18
  Competitor, open spot, middle scorer: 37% of 67
  Competitor, open spot, top scorer: 81% of 225
  Rebuilder, bench, low scorer: 0% of 15
  Rebuilder, bench, top scorer: 0% of 31
  Rebuilder, open spot, low scorer: 90% of 20
  Rebuilder, open spot, middle scorer: 77% of 52
  Rebuilder, open spot, top scorer: 64% of 242

Dynasty PPR SF TEP, a healthy player 24 picks past his rank and ADP, 90 tries: the next team takes him 80%, longest wait 2 picks. Chance on each turn: Competitor 61%, Balanced 98%, Rebuilder 84%
  Balanced, bench, low scorer: 79% of 14
  Balanced, bench, middle scorer: 0% of 2
  Balanced, bench, top scorer: 84% of 44
  Balanced, open spot, low scorer: 100% of 13
  Balanced, open spot, middle scorer: 98% of 46
  Balanced, open spot, top scorer: 97% of 241
  Competitor, bench, low scorer: 55% of 20
  Competitor, bench, middle scorer: 0% of 3
  Competitor, bench, top scorer: 65% of 57
  Competitor, open spot, low scorer: 0% of 13
  Competitor, open spot, middle scorer: 63% of 46
  Competitor, open spot, top scorer: 92% of 221
  Rebuilder, bench, low scorer: 73% of 11
  Rebuilder, bench, middle scorer: 33% of 3
  Rebuilder, bench, top scorer: 82% of 45
  Rebuilder, open spot, low scorer: 67% of 15
  Rebuilder, open spot, middle scorer: 100% of 26
  Rebuilder, open spot, top scorer: 92% of 260
Dynasty PPR SF TEP, mixed modes: first choices 6.89, would take 6.96, top three shared 22%
Dynasty PPR SF TEP, all Competitor: first choices 4.94, would take 5.36, top three shared 42%
Dynasty PPR SF TEP, all Balanced: first choices 6.42, would take 6.53, top three shared 29%
Dynasty PPR SF TEP, all Rebuilder: first choices 5.46, would take 5.72, top three shared 35%


## Tables: 16 teams, 30 rounds, 12 drafts a setup

Dynasty PPR 1QB, 30 rounds, rookie picks off
  Competitor: QB 3.0 (3 to 3), RB 10.9 (10 to 14), WR 13.1 (10 to 14), TE 3.0 (3 to 3), rookie picks 0.0; age 28.3, projected 2058, per game 132.5; long injuries in 10 rounds 0.00, in all 0.00; short in 10 rounds 1.17, in all 3.53; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.0
  Balanced: QB 3.0 (3 to 3), RB 11.3 (9 to 13), WR 12.7 (11 to 15), TE 3.0 (3 to 3), rookie picks 0.0; age 26.5, projected 1746, per game 121.1; long injuries in 10 rounds 0.11, in all 0.25; short in 10 rounds 1.58, in all 4.94; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.0
  Rebuilder: QB 3.0 (3 to 3), RB 10.7 (10 to 12), WR 13.3 (12 to 14), TE 3.0 (3 to 3), rookie picks 0.0; age 24.0, projected 1395, per game 103.5; long injuries in 10 rounds 0.33, in all 0.55; short in 10 rounds 1.52, in all 5.28; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.1

Dynasty PPR 1QB, 30 rounds, rookie picks on
  Competitor: QB 3.0 (2 to 3), RB 9.8 (8 to 12), WR 13.2 (11 to 15), TE 3.0 (3 to 3), rookie picks 1.1; age 27.9, projected 2092, per game 134.4; long injuries in 10 rounds 0.00, in all 0.00; short in 10 rounds 0.75, in all 3.48; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 0.9
  Balanced: QB 2.0 (2 to 3), RB 8.4 (8 to 10), WR 11.9 (11 to 13), TE 3.0 (3 to 3), rookie picks 4.7; age 26.3, projected 1682, per game 120.6; long injuries in 10 rounds 0.13, in all 0.23; short in 10 rounds 1.72, in all 4.95; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.1
  Rebuilder: QB 2.0 (2 to 2), RB 7.0 (6 to 8), WR 11.8 (10 to 13), TE 3.0 (3 to 3), rookie picks 6.2; age 23.7, projected 1298, per game 97.0; long injuries in 10 rounds 0.38, in all 0.52; short in 10 rounds 0.94, in all 4.50; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.1
SHAPE PPR 1QB, 30 rounds, rookie picks on, Competitor: 3 single-slot picks in a row 1 runs 0
SHAPE PPR 1QB, 30 rounds, rookie picks on, Rebuilder:  runs 1 (David Njoku at 381, 109 past price)

Dynasty PPR 1QB, 20 rounds, rookie picks off, counts for each draft
  Mixed: unforced reaches past 24 picks 0.00, forced 0.00; with a spot open: spare quarterbacks 1.67, spare tight ends 0.00, of these by the value rule 1.67; spare tight ends in 6 rounds 0.00; same NFL team 0.08; latest pick of Jahmyr Gibbs 8, CeeDee Lamb 9, Jaxon Smith-Njigba 10
  Competitor: unforced reaches past 24 picks 0.00, forced 0.00; with a spot open: spare quarterbacks 0.83, spare tight ends 0.00, of these by the value rule 0.83; spare tight ends in 6 rounds 0.00; same NFL team 0.17; latest pick of Jahmyr Gibbs 8, CeeDee Lamb 9, Jaxon Smith-Njigba 5
  Balanced: unforced reaches past 24 picks 0.00, forced 0.00; with a spot open: spare quarterbacks 1.00, spare tight ends 0.00, of these by the value rule 1.00; spare tight ends in 6 rounds 0.00; same NFL team 0.00; latest pick of Jahmyr Gibbs 8, CeeDee Lamb 9, Jaxon Smith-Njigba 6
  Rebuilder: unforced reaches past 24 picks 0.00, forced 0.00; with a spot open: spare quarterbacks 1.08, spare tight ends 0.00, of these by the value rule 1.08; spare tight ends in 6 rounds 0.00; same NFL team 0.00; latest pick of Jahmyr Gibbs 8, CeeDee Lamb 9, Jaxon Smith-Njigba 10

Dynasty PPR 1QB, unusual lineups, rookie picks off, 20 rounds unless said
  usual lineup, 192 teams: full lineup 100%; best tight end 1.6% past TE19, 0.5% past TE24; decent last starter QB 100%, RB 94%, WR 99%, TE 99%; first, second and third tight end at pick 77, 182, 284; tight ends gone by pick 48, 96 and 144: 4.9, 9.8, 15.8
  two tight ends, 192 teams: full lineup 100%; best tight end 12.0% past TE19, 7.3% past TE24, 0.0% past TE48; decent last starter QB 100%, RB 93%, WR 99%, TE 100%; first, second and third tight end at pick 75, 150, 251; tight ends gone by pick 48, 96 and 144: 6.5, 12.8, 20.2
  three flex, 192 teams: full lineup 100%; best tight end 1.6% past TE19, 0.0% past TE24; decent last starter QB 100%, RB 92%, WR 99%, TE 100%; first, second and third tight end at pick 78, 190, 282; tight ends gone by pick 48, 96 and 144: 4.8, 9.8, 15.1
  two quarterbacks, 192 teams: full lineup 100%; best tight end 1.0% past TE19, 0.0% past TE24; decent last starter QB 100%, RB 93%, WR 99%, TE 100%; first, second and third tight end at pick 82, 192, 289; tight ends gone by pick 48, 96 and 144: 4.0, 9.1, 15.1
  30 rounds, 192 teams: full lineup 100%; best tight end 1.6% past TE19, 0.5% past TE24; decent last starter QB 100%, RB 94%, WR 99%, TE 99%; first, second and third tight end at pick 77, 190, 250; tight ends gone by pick 48, 96 and 144: 4.9, 9.8, 15.8

Dynasty PPR 1QB, average pick less FF Beacon rank, top 150, in rooms of mixed modes and of one mode
  Mixed: long injury 43.9, short injury 9.6, high risk 7.4, repeat 0.8, healthy -1.7
    Puka Nacua (rank 10, Knee - MCL) 11; De'Von Achane (rank 30, Knee - ACL) 81; Drake Maye (rank 42, Ankle) 41; Lamar Jackson (rank 56, Thumb) 73; Bucky Irving (rank 63, Personal) 58; Jadarian Price (rank 77, Knee - ACL) 101; Michael Wilson (rank 81, Neck) 100; Kyle Monangai (rank 83, Knee) 88; A.J. Brown (rank 90, Hamstring) 100; Saquon Barkley (rank 91, Neck) 107; Jaxson Dart (rank 94, Knee - Meniscus) 124; Tucker Kraft (rank 95, Knee - MCL) 98; Jalen Hurts (rank 96, Calf) 124
  Competitor: long injury 105.5, short injury 12.7, high risk 16.8, repeat 0.0, healthy -1.1
    Puka Nacua (rank 10, Knee - MCL) 5; De'Von Achane (rank 30, Knee - ACL) 138; Drake Maye (rank 42, Ankle) 47; Lamar Jackson (rank 56, Thumb) 80; Bucky Irving (rank 63, Personal) 49; Jadarian Price (rank 77, Knee - ACL) 195; Michael Wilson (rank 81, Neck) 107; Kyle Monangai (rank 83, Knee) 79; A.J. Brown (rank 90, Hamstring) 99; Saquon Barkley (rank 91, Neck) 92; Jaxson Dart (rank 94, Knee - Meniscus) 141; Tucker Kraft (rank 95, Knee - MCL) 88; Jalen Hurts (rank 96, Calf) 117
  Balanced: long injury 52.8, short injury 6.7, high risk 4.9, repeat -0.8, healthy -0.9
    Puka Nacua (rank 10, Knee - MCL) 8; De'Von Achane (rank 30, Knee - ACL) 72; Drake Maye (rank 42, Ankle) 44; Lamar Jackson (rank 56, Thumb) 65; Bucky Irving (rank 63, Personal) 60; Jadarian Price (rank 77, Knee - ACL) 120; Michael Wilson (rank 81, Neck) 98; Kyle Monangai (rank 83, Knee) 79; A.J. Brown (rank 90, Hamstring) 91; Saquon Barkley (rank 91, Neck) 104; Jaxson Dart (rank 94, Knee - Meniscus) 122; Tucker Kraft (rank 95, Knee - MCL) 92; Jalen Hurts (rank 96, Calf) 117
  Rebuilder: long injury 21.5, short injury 3.4, high risk 5.5, repeat 2.6, healthy -0.1
    Puka Nacua (rank 10, Knee - MCL) 11; De'Von Achane (rank 30, Knee - ACL) 70; Drake Maye (rank 42, Ankle) 29; Lamar Jackson (rank 56, Thumb) 74; Bucky Irving (rank 63, Personal) 61; Jadarian Price (rank 77, Knee - ACL) 90; Michael Wilson (rank 81, Neck) 86; Kyle Monangai (rank 83, Knee) 80; A.J. Brown (rank 90, Hamstring) 106; Saquon Barkley (rank 91, Neck) 125; Jaxson Dart (rank 94, Knee - Meniscus) 87; Tucker Kraft (rank 95, Knee - MCL) 87; Jalen Hurts (rank 96, Calf) 123
Dynasty PPR 1QB, mixed modes: first choices 7.71, would take 8.28, top three shared 27%
Dynasty PPR 1QB, all Competitor: first choices 5.40, would take 6.44, top three shared 43%
Dynasty PPR 1QB, all Balanced: first choices 6.47, would take 7.14, top three shared 35%
Dynasty PPR 1QB, all Rebuilder: first choices 5.76, would take 6.57, top three shared 39%

Dynasty PPR SF, 30 rounds, rookie picks off
  Competitor: QB 4.0 (4 to 4), RB 10.2 (9 to 12), WR 12.8 (11 to 14), TE 3.0 (3 to 3), rookie picks 0.0; age 28.4, projected 2259, per game 146.2; long injuries in 10 rounds 0.00, in all 0.00; short in 10 rounds 1.38, in all 4.19; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 2.0
  Balanced: QB 4.0 (4 to 4), RB 10.6 (10 to 11), WR 12.4 (12 to 13), TE 3.0 (3 to 3), rookie picks 0.0; age 26.8, projected 1926, per game 136.1; long injuries in 10 rounds 0.16, in all 0.45; short in 10 rounds 1.53, in all 4.95; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.7
  Rebuilder: QB 4.0 (4 to 4), RB 9.6 (9 to 11), WR 13.4 (12 to 14), TE 3.0 (3 to 3), rookie picks 0.0; age 23.9, projected 1504, per game 116.8; long injuries in 10 rounds 0.28, in all 0.48; short in 10 rounds 1.33, in all 4.88; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.8

Dynasty PPR SF, 30 rounds, rookie picks on
  Competitor: QB 4.0 (4 to 4), RB 9.6 (8 to 10), WR 12.3 (11 to 14), TE 3.0 (3 to 3), rookie picks 1.1; age 28.2, projected 2331, per game 149.5; long injuries in 10 rounds 0.00, in all 0.02; short in 10 rounds 1.11, in all 4.25; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.9
  Balanced: QB 3.9 (3 to 4), RB 7.2 (6 to 9), WR 10.9 (10 to 12), TE 3.0 (3 to 3), rookie picks 5.0; age 26.5, projected 1842, per game 135.2; long injuries in 10 rounds 0.16, in all 0.45; short in 10 rounds 1.45, in all 4.67; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.6
  Rebuilder: QB 3.7 (3 to 4), RB 6.5 (6 to 7), WR 10.9 (10 to 12), TE 3.0 (3 to 3), rookie picks 5.9; age 23.9, projected 1440, per game 109.7; long injuries in 10 rounds 0.22, in all 0.47; short in 10 rounds 1.09, in all 4.16; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.8
SHAPE PPR SF, 30 rounds, rookie picks off, Balanced:  runs 4 (Tyler Higbee at 367, 51 past price; Deshaun Watson at 284, 56 past price; Deshaun Watson at 277, 49 past price; Deshaun Watson at 278, 50 past price)
SHAPE PPR SF, 30 rounds, rookie picks off, Rebuilder:  runs 1 (David Njoku at 309, 35 past price)
SHAPE PPR SF, 30 rounds, rookie picks on, Competitor:  runs 2 (Justin Fields at 383, 110 past price; Tua Tagovailoa at 406, 102 past price)

Dynasty PPR SF, 20 rounds, rookie picks off, counts for each draft
  Mixed: unforced reaches past 24 picks 0.00, forced 0.00; with a spot open: spare quarterbacks 0.00, spare tight ends 0.08, of these by the value rule 0.00; spare tight ends in 6 rounds 0.00; same NFL team 0.00; latest pick of Jahmyr Gibbs 8, Josh Allen 8, Jaxon Smith-Njigba 8
  Competitor: unforced reaches past 24 picks 0.00, forced 0.00; with a spot open: spare quarterbacks 0.00, spare tight ends 0.08, of these by the value rule 0.00; spare tight ends in 6 rounds 0.00; same NFL team 0.00; latest pick of Jahmyr Gibbs 6, Josh Allen 3, Jaxon Smith-Njigba 7
  Balanced: unforced reaches past 24 picks 0.00, forced 0.00; with a spot open: spare quarterbacks 0.00, spare tight ends 0.00, of these by the value rule 0.00; spare tight ends in 6 rounds 0.00; same NFL team 0.00; latest pick of Jahmyr Gibbs 8, Josh Allen 8, Jaxon Smith-Njigba 10
  Rebuilder: unforced reaches past 24 picks 0.00, forced 0.00; with a spot open: spare quarterbacks 0.00, spare tight ends 0.00, of these by the value rule 0.00; spare tight ends in 6 rounds 0.00; same NFL team 0.00; latest pick of Jahmyr Gibbs 8, Josh Allen 9, Jaxon Smith-Njigba 6

Dynasty PPR SF, unusual lineups, rookie picks off, 20 rounds unless said
  usual lineup, 192 teams: full lineup 100%; best tight end 2.1% past TE19, 0.5% past TE24; decent last starter QB 100%, RB 98%, WR 99%, TE 99%; first, second and third tight end at pick 87, 190, 288; tight ends gone by pick 48, 96 and 144: 2.8, 9.3, 14.4
  two tight ends, 192 teams: full lineup 100%; best tight end 6.3% past TE19, 4.2% past TE24, 0.0% past TE48; decent last starter QB 100%, RB 96%, WR 99%, TE 100%; first, second and third tight end at pick 78, 159, 260; tight ends gone by pick 48, 96 and 144: 3.9, 12.3, 19.6
  three flex, 192 teams: full lineup 100%; best tight end 2.1% past TE19, 1.0% past TE24; decent last starter QB 100%, RB 88%, WR 96%, TE 99%; first, second and third tight end at pick 88, 197, 289; tight ends gone by pick 48, 96 and 144: 2.9, 8.8, 14.6
  two quarterbacks, 192 teams: full lineup 100%; best tight end 1.6% past TE19, 0.0% past TE24; decent last starter QB 100%, RB 100%, WR 100%, TE 100%; first, second and third tight end at pick 87, 188, 289; tight ends gone by pick 48, 96 and 144: 2.8, 8.8, 15.2
  30 rounds, 192 teams: full lineup 100%; best tight end 2.1% past TE19, 0.5% past TE24; decent last starter QB 99%, RB 98%, WR 99%, TE 99%; first, second and third tight end at pick 87, 200, 259; tight ends gone by pick 48, 96 and 144: 2.8, 9.3, 14.4

Dynasty PPR SF, average pick less FF Beacon rank, top 150, in rooms of mixed modes and of one mode
  Mixed: long injury 38.1, short injury 7.2, high risk 11.5, repeat 2.4, healthy -2.8
    Puka Nacua (rank 14, Knee - MCL) 15; Drake Maye (rank 19, Ankle) 14; Lamar Jackson (rank 23, Thumb) 35; De'Von Achane (rank 43, Knee - ACL) 94; Jaxson Dart (rank 46, Knee - Meniscus) 46; Jalen Hurts (rank 48, Calf) 52; Tyler Shough (rank 66, Shoulder - AC Joint) 66; Bucky Irving (rank 76, Personal) 72; Michael Wilson (rank 88, Neck) 116; Jadarian Price (rank 90, Knee - ACL) 122; Kyle Monangai (rank 92, Knee) 99; Tucker Kraft (rank 95, Knee - MCL) 100; A.J. Brown (rank 98, Hamstring) 111; Saquon Barkley (rank 114, Neck) 132
  Competitor: long injury 112.7, short injury 7.9, high risk 7.3, repeat 3.7, healthy -2.0
    Puka Nacua (rank 14, Knee - MCL) 12; Drake Maye (rank 19, Ankle) 11; Lamar Jackson (rank 23, Thumb) 33; De'Von Achane (rank 43, Knee - ACL) 155; Jaxson Dart (rank 46, Knee - Meniscus) 56; Jalen Hurts (rank 48, Calf) 45; Tyler Shough (rank 66, Shoulder - AC Joint) 63; Bucky Irving (rank 76, Personal) 66; Michael Wilson (rank 88, Neck) 120; Jadarian Price (rank 90, Knee - ACL) 208; Kyle Monangai (rank 92, Knee) 95; Tucker Kraft (rank 95, Knee - MCL) 95; A.J. Brown (rank 98, Hamstring) 110; Saquon Barkley (rank 114, Neck) 121
  Balanced: long injury 52.8, short injury 5.7, high risk 5.8, repeat 0.9, healthy -2.0
    Puka Nacua (rank 14, Knee - MCL) 16; Drake Maye (rank 19, Ankle) 14; Lamar Jackson (rank 23, Thumb) 24; De'Von Achane (rank 43, Knee - ACL) 85; Jaxson Dart (rank 46, Knee - Meniscus) 52; Jalen Hurts (rank 48, Calf) 48; Tyler Shough (rank 66, Shoulder - AC Joint) 65; Bucky Irving (rank 76, Personal) 73; Michael Wilson (rank 88, Neck) 107; Jadarian Price (rank 90, Knee - ACL) 142; Kyle Monangai (rank 92, Knee) 93; Tucker Kraft (rank 95, Knee - MCL) 95; A.J. Brown (rank 98, Hamstring) 104; Saquon Barkley (rank 114, Neck) 124
  Rebuilder: long injury 19.5, short injury 0.4, high risk 13.5, repeat 4.5, healthy -0.9
    Puka Nacua (rank 14, Knee - MCL) 17; Drake Maye (rank 19, Ankle) 7; Lamar Jackson (rank 23, Thumb) 36; De'Von Achane (rank 43, Knee - ACL) 83; Jaxson Dart (rank 46, Knee - Meniscus) 33; Jalen Hurts (rank 48, Calf) 55; Tyler Shough (rank 66, Shoulder - AC Joint) 62; Bucky Irving (rank 76, Personal) 79; Michael Wilson (rank 88, Neck) 101; Jadarian Price (rank 90, Knee - ACL) 109; Kyle Monangai (rank 92, Knee) 91; Tucker Kraft (rank 95, Knee - MCL) 94; A.J. Brown (rank 98, Hamstring) 115; Saquon Barkley (rank 114, Neck) 145
Dynasty PPR SF, mixed modes: first choices 8.14, would take 8.51, top three shared 23%
Dynasty PPR SF, all Competitor: first choices 5.39, would take 6.35, top three shared 40%
Dynasty PPR SF, all Balanced: first choices 7.46, would take 8.04, top three shared 28%
Dynasty PPR SF, all Rebuilder: first choices 6.25, would take 6.35, top three shared 35%

Dynasty PPR 1QB TEP, 30 rounds, rookie picks off
  Competitor: QB 3.0 (3 to 3), RB 10.7 (10 to 13), WR 13.3 (11 to 14), TE 3.0 (3 to 3), rookie picks 0.0; age 28.2, projected 2107, per game 135.9; long injuries in 10 rounds 0.00, in all 0.00; short in 10 rounds 1.14, in all 3.70; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.0
  Balanced: QB 3.0 (3 to 3), RB 11.4 (10 to 13), WR 12.6 (11 to 14), TE 3.0 (3 to 3), rookie picks 0.0; age 26.5, projected 1784, per game 123.3; long injuries in 10 rounds 0.05, in all 0.23; short in 10 rounds 1.69, in all 5.02; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.0
  Rebuilder: QB 3.0 (3 to 3), RB 10.9 (10 to 12), WR 13.1 (12 to 14), TE 3.0 (3 to 3), rookie picks 0.0; age 24.0, projected 1426, per game 105.2; long injuries in 10 rounds 0.38, in all 0.61; short in 10 rounds 1.44, in all 5.02; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.1

Dynasty PPR 1QB TEP, 30 rounds, rookie picks on
  Competitor: QB 3.0 (2 to 3), RB 9.7 (8 to 12), WR 13.1 (12 to 15), TE 3.0 (3 to 3), rookie picks 1.2; age 27.9, projected 2154, per game 136.9; long injuries in 10 rounds 0.00, in all 0.00; short in 10 rounds 0.84, in all 3.36; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 0.9
  Balanced: QB 2.0 (2 to 2), RB 8.3 (8 to 9), WR 11.8 (11 to 13), TE 3.0 (3 to 3), rookie picks 5.0; age 26.2, projected 1738, per game 123.0; long injuries in 10 rounds 0.11, in all 0.25; short in 10 rounds 1.61, in all 4.77; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.0
  Rebuilder: QB 2.0 (2 to 2), RB 7.2 (7 to 9), WR 12.0 (10 to 13), TE 3.0 (3 to 3), rookie picks 5.9; age 23.8, projected 1349, per game 100.4; long injuries in 10 rounds 0.33, in all 0.50; short in 10 rounds 0.98, in all 4.83; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.1
SHAPE PPR 1QB TEP, 30 rounds, rookie picks off, Competitor: 3 single-slot picks in a row 2 runs 0
SHAPE PPR 1QB TEP, 30 rounds, rookie picks off, Rebuilder: 3 single-slot picks in a row 2 runs 0
SHAPE PPR 1QB TEP, 30 rounds, rookie picks on, Competitor: 3 single-slot picks in a row 1 runs 0

Dynasty PPR 1QB TEP, 20 rounds, rookie picks off, counts for each draft
  Mixed: unforced reaches past 24 picks 0.00, forced 0.00; with a spot open: spare quarterbacks 1.42, spare tight ends 3.08, of these by the value rule 1.42; spare tight ends in 6 rounds 0.25; same NFL team 0.00; latest pick of Jahmyr Gibbs 8, CeeDee Lamb 9, Jaxon Smith-Njigba 5
  Competitor: unforced reaches past 24 picks 0.00, forced 0.00; with a spot open: spare quarterbacks 0.67, spare tight ends 2.58, of these by the value rule 0.67; spare tight ends in 6 rounds 0.25; same NFL team 0.00; latest pick of Jahmyr Gibbs 7, CeeDee Lamb 9, Jaxon Smith-Njigba 5
  Balanced: unforced reaches past 24 picks 0.00, forced 0.00; with a spot open: spare quarterbacks 0.83, spare tight ends 2.42, of these by the value rule 0.83; spare tight ends in 6 rounds 0.00; same NFL team 0.00; latest pick of Jahmyr Gibbs 8, CeeDee Lamb 9, Jaxon Smith-Njigba 10
  Rebuilder: unforced reaches past 24 picks 0.00, forced 0.00; with a spot open: spare quarterbacks 1.25, spare tight ends 3.25, of these by the value rule 1.25; spare tight ends in 6 rounds 0.42; same NFL team 0.00; latest pick of Jahmyr Gibbs 8, CeeDee Lamb 9, Jaxon Smith-Njigba 10

Dynasty PPR 1QB TEP, unusual lineups, rookie picks off, 20 rounds unless said
  usual lineup, 192 teams: full lineup 100%; best tight end 3.1% past TE19, 0.5% past TE24; decent last starter QB 100%, RB 98%, WR 100%, TE 99%; first, second and third tight end at pick 70, 180, 243; tight ends gone by pick 48, 96 and 144: 5.8, 12.1, 18.7
  two tight ends, 192 teams: full lineup 100%; best tight end 9.9% past TE19, 6.8% past TE24, 0.0% past TE48; decent last starter QB 100%, RB 93%, WR 99%, TE 100%; first, second and third tight end at pick 69, 147, 253; tight ends gone by pick 48, 96 and 144: 7.3, 13.2, 21.6
  three flex, 192 teams: full lineup 100%; best tight end 5.7% past TE19, 0.5% past TE24; decent last starter QB 100%, RB 93%, WR 97%, TE 99%; first, second and third tight end at pick 73, 183, 243; tight ends gone by pick 48, 96 and 144: 5.6, 11.7, 18.3
  two quarterbacks, 192 teams: full lineup 100%; best tight end 4.2% past TE19, 0.0% past TE24; decent last starter QB 100%, RB 94%, WR 100%, TE 100%; first, second and third tight end at pick 76, 188, 246; tight ends gone by pick 48, 96 and 144: 4.7, 11.6, 17.4
  30 rounds, 192 teams: full lineup 100%; best tight end 3.1% past TE19, 0.0% past TE24; decent last starter QB 100%, RB 98%, WR 100%, TE 100%; first, second and third tight end at pick 70, 181, 249; tight ends gone by pick 48, 96 and 144: 5.8, 12.1, 18.7

Dynasty PPR 1QB TEP, average pick less FF Beacon rank, top 150, in rooms of mixed modes and of one mode
  Mixed: long injury 43.9, short injury 8.5, high risk 2.7, repeat 0.6, healthy -1.6
    Puka Nacua (rank 10, Knee - MCL) 10; De'Von Achane (rank 30, Knee - ACL) 80; Drake Maye (rank 43, Ankle) 41; Lamar Jackson (rank 57, Thumb) 75; Bucky Irving (rank 63, Personal) 55; Jadarian Price (rank 77, Knee - ACL) 105; Michael Wilson (rank 81, Neck) 110; Tucker Kraft (rank 82, Knee - MCL) 78; Kyle Monangai (rank 84, Knee) 86; A.J. Brown (rank 92, Hamstring) 103; Saquon Barkley (rank 93, Neck) 107; Jaxson Dart (rank 96, Knee - Meniscus) 118; Jalen Hurts (rank 98, Calf) 126
  Competitor: long injury 107.2, short injury 14.0, high risk 12.2, repeat 0.2, healthy -1.5
    Puka Nacua (rank 10, Knee - MCL) 8; De'Von Achane (rank 30, Knee - ACL) 140; Drake Maye (rank 43, Ankle) 47; Lamar Jackson (rank 57, Thumb) 85; Bucky Irving (rank 63, Personal) 52; Jadarian Price (rank 77, Knee - ACL) 200; Michael Wilson (rank 81, Neck) 109; Tucker Kraft (rank 82, Knee - MCL) 74; Kyle Monangai (rank 84, Knee) 81; A.J. Brown (rank 92, Hamstring) 99; Saquon Barkley (rank 93, Neck) 91; Jaxson Dart (rank 96, Knee - Meniscus) 137; Jalen Hurts (rank 98, Calf) 117
  Balanced: long injury 53.0, short injury 7.1, high risk 2.0, repeat -1.7, healthy -0.6
    Puka Nacua (rank 10, Knee - MCL) 10; De'Von Achane (rank 30, Knee - ACL) 74; Drake Maye (rank 43, Ankle) 47; Lamar Jackson (rank 57, Thumb) 64; Bucky Irving (rank 63, Personal) 58; Jadarian Price (rank 77, Knee - ACL) 122; Michael Wilson (rank 81, Neck) 100; Tucker Kraft (rank 82, Knee - MCL) 80; Kyle Monangai (rank 84, Knee) 83; A.J. Brown (rank 92, Hamstring) 96; Saquon Barkley (rank 93, Neck) 105; Jaxson Dart (rank 96, Knee - Meniscus) 123; Jalen Hurts (rank 98, Calf) 114
  Rebuilder: long injury 25.1, short injury 4.1, high risk 5.5, repeat 3.0, healthy -0.7
    Puka Nacua (rank 10, Knee - MCL) 11; De'Von Achane (rank 30, Knee - ACL) 73; Drake Maye (rank 43, Ankle) 29; Lamar Jackson (rank 57, Thumb) 75; Bucky Irving (rank 63, Personal) 61; Jadarian Price (rank 77, Knee - ACL) 92; Michael Wilson (rank 81, Neck) 93; Tucker Kraft (rank 82, Knee - MCL) 73; Kyle Monangai (rank 84, Knee) 81; A.J. Brown (rank 92, Hamstring) 108; Saquon Barkley (rank 93, Neck) 127; Jaxson Dart (rank 96, Knee - Meniscus) 85; Jalen Hurts (rank 98, Calf) 132
Dynasty PPR 1QB TEP, mixed modes: first choices 7.60, would take 7.97, top three shared 27%
Dynasty PPR 1QB TEP, all Competitor: first choices 5.63, would take 6.04, top three shared 43%
Dynasty PPR 1QB TEP, all Balanced: first choices 6.35, would take 6.88, top three shared 37%
Dynasty PPR 1QB TEP, all Rebuilder: first choices 5.89, would take 6.57, top three shared 39%

Dynasty PPR SF TEP, 30 rounds, rookie picks off
  Competitor: QB 4.0 (4 to 4), RB 10.3 (9 to 11), WR 12.7 (12 to 14), TE 3.0 (3 to 3), rookie picks 0.0; age 28.6, projected 2345, per game 149.7; long injuries in 10 rounds 0.00, in all 0.00; short in 10 rounds 1.13, in all 4.00; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.9
  Balanced: QB 4.0 (4 to 4), RB 10.6 (10 to 12), WR 12.4 (11 to 13), TE 3.0 (3 to 3), rookie picks 0.0; age 26.6, projected 1951, per game 139.6; long injuries in 10 rounds 0.09, in all 0.38; short in 10 rounds 2.03, in all 5.34; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.6
  Rebuilder: QB 4.0 (4 to 4), RB 9.6 (9 to 11), WR 13.4 (12 to 14), TE 3.0 (3 to 3), rookie picks 0.0; age 23.9, projected 1541, per game 118.2; long injuries in 10 rounds 0.33, in all 0.56; short in 10 rounds 1.11, in all 4.55; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.8

Dynasty PPR SF TEP, 30 rounds, rookie picks on
  Competitor: QB 4.0 (4 to 4), RB 9.7 (8 to 11), WR 12.4 (11 to 14), TE 3.0 (3 to 3), rookie picks 0.9; age 28.3, projected 2389, per game 153.0; long injuries in 10 rounds 0.00, in all 0.03; short in 10 rounds 1.02, in all 3.92; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.9
  Balanced: QB 3.9 (3 to 4), RB 7.3 (6 to 9), WR 10.8 (10 to 12), TE 3.0 (3 to 3), rookie picks 5.0; age 26.2, projected 1901, per game 137.2; long injuries in 10 rounds 0.09, in all 0.36; short in 10 rounds 1.69, in all 4.98; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.6
  Rebuilder: QB 3.6 (3 to 4), RB 6.3 (6 to 7), WR 11.0 (10 to 12), TE 3.0 (3 to 3), rookie picks 6.1; age 23.9, projected 1444, per game 112.8; long injuries in 10 rounds 0.27, in all 0.55; short in 10 rounds 1.05, in all 4.20; lineup full 100%, without hurt players 100%; quarterbacks in 8 rounds 1.8
SHAPE PPR SF TEP, 30 rounds, rookie picks off, Balanced:  runs 4 (Deshaun Watson at 276, 48 past price; David Njoku at 326, 52 past price; Deshaun Watson at 284, 56 past price; Deshaun Watson at 273, 45 past price)
SHAPE PPR SF TEP, 30 rounds, rookie picks off, Rebuilder:  runs 1 (Kyler Murray at 178, 32 past price)
SHAPE PPR SF TEP, 30 rounds, rookie picks on, Competitor:  runs 2 (Deshaun Watson at 363, 135 past price; Justin Fields at 369, 96 past price)
SHAPE PPR SF TEP, 30 rounds, rookie picks on, Balanced:  runs 3 (Deshaun Watson at 369, 141 past price; Elijah Arroyo at 379, 96 past price; Elijah Arroyo at 383, 100 past price)

Dynasty PPR SF TEP, 20 rounds, rookie picks off, counts for each draft
  Mixed: unforced reaches past 24 picks 0.00, forced 0.00; with a spot open: spare quarterbacks 0.00, spare tight ends 3.50, of these by the value rule 0.00; spare tight ends in 6 rounds 0.17; same NFL team 0.00; latest pick of Jahmyr Gibbs 8, Josh Allen 9, Jaxon Smith-Njigba 9
  Competitor: unforced reaches past 24 picks 0.00, forced 0.00; with a spot open: spare quarterbacks 0.00, spare tight ends 3.67, of these by the value rule 0.00; spare tight ends in 6 rounds 0.17; same NFL team 0.08; latest pick of Jahmyr Gibbs 7, Josh Allen 4, Jaxon Smith-Njigba 8
  Balanced: unforced reaches past 24 picks 0.00, forced 0.00; with a spot open: spare quarterbacks 0.00, spare tight ends 3.33, of these by the value rule 0.00; spare tight ends in 6 rounds 0.08; same NFL team 0.00; latest pick of Jahmyr Gibbs 8, Josh Allen 7, Jaxon Smith-Njigba 7
  Rebuilder: unforced reaches past 24 picks 0.00, forced 0.00; with a spot open: spare quarterbacks 0.08, spare tight ends 4.83, of these by the value rule 0.08; spare tight ends in 6 rounds 0.17; same NFL team 0.00; latest pick of Jahmyr Gibbs 8, Josh Allen 9, Jaxon Smith-Njigba 10

Dynasty PPR SF TEP, unusual lineups, rookie picks off, 20 rounds unless said
  usual lineup, 192 teams: full lineup 100%; best tight end 5.2% past TE19, 2.6% past TE24; decent last starter QB 100%, RB 97%, WR 100%, TE 97%; first, second and third tight end at pick 80, 189, 252; tight ends gone by pick 48, 96 and 144: 3.6, 10.7, 16.0
  two tight ends, 192 teams: full lineup 100%; best tight end 7.3% past TE19, 4.2% past TE24, 0.0% past TE48; decent last starter QB 100%, RB 93%, WR 98%, TE 100%; first, second and third tight end at pick 74, 156, 257; tight ends gone by pick 48, 96 and 144: 4.5, 13.0, 21.4
  three flex, 192 teams: full lineup 100%; best tight end 5.7% past TE19, 2.1% past TE24; decent last starter QB 100%, RB 92%, WR 97%, TE 98%; first, second and third tight end at pick 79, 192, 251; tight ends gone by pick 48, 96 and 144: 3.3, 10.9, 15.7
  two quarterbacks, 192 teams: full lineup 100%; best tight end 3.1% past TE19, 1.0% past TE24; decent last starter QB 100%, RB 97%, WR 100%, TE 99%; first, second and third tight end at pick 80, 192, 248; tight ends gone by pick 48, 96 and 144: 3.3, 10.8, 16.3
  30 rounds, 192 teams: full lineup 100%; best tight end 5.2% past TE19, 2.6% past TE24; decent last starter QB 97%, RB 97%, WR 100%, TE 97%; first, second and third tight end at pick 80, 194, 256; tight ends gone by pick 48, 96 and 144: 3.6, 10.7, 16.0

Dynasty PPR SF TEP, average pick less FF Beacon rank, top 150, in rooms of mixed modes and of one mode
  Mixed: long injury 38.8, short injury 6.8, high risk 12.5, repeat 3.4, healthy -3.1
    Puka Nacua (rank 14, Knee - MCL) 16; Drake Maye (rank 20, Ankle) 13; Lamar Jackson (rank 24, Thumb) 32; De'Von Achane (rank 44, Knee - ACL) 92; Jaxson Dart (rank 47, Knee - Meniscus) 45; Jalen Hurts (rank 49, Calf) 52; Tyler Shough (rank 67, Shoulder - AC Joint) 72; Bucky Irving (rank 76, Personal) 73; Tucker Kraft (rank 83, Knee - MCL) 90; Michael Wilson (rank 90, Neck) 119; Jadarian Price (rank 93, Knee - ACL) 125; Kyle Monangai (rank 95, Knee) 101; A.J. Brown (rank 100, Hamstring) 113; Saquon Barkley (rank 114, Neck) 134
  Competitor: long injury 117.0, short injury 7.0, high risk 7.6, repeat 4.2, healthy -2.0
    Puka Nacua (rank 14, Knee - MCL) 14; Drake Maye (rank 20, Ankle) 13; Lamar Jackson (rank 24, Thumb) 31; De'Von Achane (rank 44, Knee - ACL) 166; Jaxson Dart (rank 47, Knee - Meniscus) 54; Jalen Hurts (rank 49, Calf) 44; Tyler Shough (rank 67, Shoulder - AC Joint) 65; Bucky Irving (rank 76, Personal) 66; Tucker Kraft (rank 83, Knee - MCL) 85; Michael Wilson (rank 90, Neck) 118; Jadarian Price (rank 93, Knee - ACL) 212; Kyle Monangai (rank 95, Knee) 95; A.J. Brown (rank 100, Hamstring) 112; Saquon Barkley (rank 114, Neck) 106
  Balanced: long injury 52.3, short injury 4.3, high risk 6.8, repeat 0.5, healthy -1.8
    Puka Nacua (rank 14, Knee - MCL) 17; Drake Maye (rank 20, Ankle) 16; Lamar Jackson (rank 24, Thumb) 26; De'Von Achane (rank 44, Knee - ACL) 91; Jaxson Dart (rank 47, Knee - Meniscus) 53; Jalen Hurts (rank 49, Calf) 48; Tyler Shough (rank 67, Shoulder - AC Joint) 69; Bucky Irving (rank 76, Personal) 74; Tucker Kraft (rank 83, Knee - MCL) 87; Michael Wilson (rank 90, Neck) 105; Jadarian Price (rank 93, Knee - ACL) 142; Kyle Monangai (rank 95, Knee) 97; A.J. Brown (rank 100, Hamstring) 103; Saquon Barkley (rank 114, Neck) 121
  Rebuilder: long injury 20.9, short injury 0.2, high risk 14.4, repeat 3.6, healthy -1.0
    Puka Nacua (rank 14, Knee - MCL) 19; Drake Maye (rank 20, Ankle) 10; Lamar Jackson (rank 24, Thumb) 37; De'Von Achane (rank 44, Knee - ACL) 84; Jaxson Dart (rank 47, Knee - Meniscus) 36; Jalen Hurts (rank 49, Calf) 58; Tyler Shough (rank 67, Shoulder - AC Joint) 65; Bucky Irving (rank 76, Personal) 77; Tucker Kraft (rank 83, Knee - MCL) 80; Michael Wilson (rank 90, Neck) 101; Jadarian Price (rank 93, Knee - ACL) 112; Kyle Monangai (rank 95, Knee) 87; A.J. Brown (rank 100, Hamstring) 116; Saquon Barkley (rank 114, Neck) 145
Dynasty PPR SF TEP, mixed modes: first choices 8.47, would take 8.69, top three shared 22%
Dynasty PPR SF TEP, all Competitor: first choices 5.53, would take 6.51, top three shared 41%
Dynasty PPR SF TEP, all Balanced: first choices 7.44, would take 8.10, top three shared 27%
Dynasty PPR SF TEP, all Rebuilder: first choices 6.74, would take 6.93, top three shared 33%


## Kicker and defense on, 15 drafts a setup

Every team has exactly one of each, in the last two rounds, and at least 4 backs and 4 receivers. Exceptions of the kind above, out of 60 teams a mode:
SHAPE PPR 1QB, 25 rounds, rookie picks off, Competitor: 3 single-slot picks in a row 1 runs 0
SHAPE PPR 1QB, 25 rounds, rookie picks off, Balanced: 3 single-slot picks in a row 1 runs 0
SHAPE PPR SF, 20 rounds, rookie picks off, Balanced:  runs 1 (AJ Barner at 210, 36 past price)
SHAPE PPR 1QB TEP, 20 rounds, rookie picks on, Competitor: 3 single-slot picks in a row 1 runs 0
SHAPE PPR 1QB TEP, 25 rounds, rookie picks off, Balanced:  runs 1 (Dallas Goedert at 238, 32 past price)
SHAPE PPR 1QB TEP, 25 rounds, rookie picks off, Rebuilder: 3 single-slot picks in a row 3 runs 0
SHAPE PPR 1QB TEP, 25 rounds, rookie picks on, Competitor: 3 single-slot picks in a row 1 runs 0
SHAPE PPR 1QB TEP, 25 rounds, rookie picks on, Balanced: 3 single-slot picks in a row 5 runs 0
SHAPE PPR 1QB TEP, 25 rounds, rookie picks on, Rebuilder: 3 single-slot picks in a row 1 runs 0

## One full random mixed draft

Dynasty PPR 1QB, 12 teams, 20 rounds, room id print-1. "Waited too long" is the new fall rule.

Dynasty PPR 1QB, room print-1, one draft pick by pick
  Team 1: Rebuilder
  Team 2: Balanced
  Team 3: Competitor
  Team 4: Rebuilder
  Team 5: Balanced
  Team 6: Competitor
  Team 7: Competitor
  Team 8: Balanced
  Team 9: Rebuilder
  Team 10: Balanced
  Team 11: Competitor
  Team 12: Rebuilder

Round 1
1. Team 1, Rebuilder: Ashton Jeanty, RB4, age 23, rank 12, ADP 9
2. Team 2, Balanced: Amon-Ra St. Brown, WR5, age 27, rank 8, ADP 6
3. Team 3, Competitor: Jaxon Smith-Njigba, WR2, age 24, rank 3, ADP 4
4. Team 4, Rebuilder: Brock Bowers, TE1, age 24, rank 6, ADP 13
5. Team 5, Balanced: Ja'Marr Chase, WR3, age 26, rank 4, ADP 4
6. Team 6, Competitor: Jahmyr Gibbs, RB1, age 24, rank 1, ADP 1 (minor injury, Ankle; waited too long)
7. Team 7, Competitor: CeeDee Lamb, WR1, age 27, rank 2, ADP 9 (minor injury, Shoulder; waited too long)
8. Team 8, Balanced: Bijan Robinson, RB3, age 24, rank 9, ADP 3
9. Team 9, Rebuilder: Justin Jefferson, WR4, age 27, rank 7, ADP 7
10. Team 10, Balanced: Matthew Golden, WR8, age 23, rank 14, ADP 95
11. Team 11, Competitor: Kenneth Walker III, RB2, age 26, rank 5, ADP 24
12. Team 12, Rebuilder: Puka Nacua, WR6, age 25, rank 10, ADP 6 (minor injury, Knee - MCL)

Round 2
13. Team 12, Rebuilder: Jeremiyah Love, RB6, age 21, rank 18, ADP 18
14. Team 11, Competitor: James Cook III, RB5, age 27, rank 16, ADP 15
15. Team 10, Balanced: Malik Nabers, WR7, age 23, rank 11, ADP 13
16. Team 9, Rebuilder: Luther Burden III, WR15, age 23, rank 24, ADP 49
17. Team 8, Balanced: Tetairoa McMillan, WR9, age 23, rank 15, ADP 25
18. Team 7, Competitor: Josh Allen, QB1, age 30, rank 13, ADP 12
19. Team 6, Competitor: Chris Olave, WR11, age 26, rank 20, ADP 29
20. Team 5, Balanced: Trey McBride, TE2, age 27, rank 19, ADP 20 (minor injury, Knee)
21. Team 4, Rebuilder: Carnell Tate, WR10, age 21, rank 17, ADP 41 (minor injury, Ankle)
22. Team 3, Competitor: Jonathan Taylor, RB10, age 27, rank 32, ADP 10
23. Team 2, Balanced: Chuba Hubbard, RB8, age 27, rank 29, ADP 88
24. Team 1, Rebuilder: Caleb Williams, QB4, age 25, rank 38, ADP 51

Round 3
25. Team 1, Rebuilder: Zay Flowers, WR16, age 26, rank 25, ADP 47
26. Team 2, Balanced: Joe Burrow, QB2, age 30, rank 28, ADP 46
27. Team 3, Competitor: Drake London, WR12, age 25, rank 21, ADP 20 (minor injury, Concussion)
28. Team 4, Rebuilder: KC Concepcion Jr., WR23, age 22, rank 45, ADP 76
29. Team 5, Balanced: Parker Washington, WR13, age 24, rank 22, ADP 76
30. Team 6, Competitor: Javonte Williams, RB13, age 26, rank 43, ADP 49
31. Team 7, Competitor: Christian Watson, WR14, age 27, rank 23, ADP 72
32. Team 8, Balanced: Tee Higgins, WR17, age 27, rank 27, ADP 52
33. Team 9, Rebuilder: Harold Fannin Jr., TE3, age 22, rank 41, ADP 58
34. Team 10, Balanced: George Pickens, WR19, age 25, rank 33, ADP 20
35. Team 11, Competitor: Garrett Wilson, WR18, age 26, rank 31, ADP 35
36. Team 12, Rebuilder: Drake Maye, QB5, age 24, rank 42, ADP 27 (minor injury, Ankle)

Round 4
37. Team 12, Rebuilder: Colston Loveland, TE5, age 22, rank 48, ADP 31
38. Team 11, Competitor: Christian McCaffrey, RB11, age 30, rank 34, ADP 18 (minor injury, Abdomen)
39. Team 10, Balanced: Brock Purdy, QB3, age 27, rank 37, ADP 110
40. Team 9, Rebuilder: Rome Odunze, WR21, age 24, rank 39, ADP 54
41. Team 8, Balanced: Bhayshul Tuten, RB7, age 23, rank 26, ADP 63
42. Team 7, Competitor: D'Andre Swift, RB16, age 27, rank 50, ADP 64
43. Team 6, Competitor: Isaiah Likely, TE4, age 26, rank 47, ADP 93
44. Team 5, Balanced: Blake Corum, RB12, age 26, rank 36, ADP 90
45. Team 4, Rebuilder: Jordyn Tyson, WR25, age 22, rank 51, ADP 73
46. Team 3, Competitor: Nico Collins, WR20, age 27, rank 35, ADP 28
47. Team 2, Balanced: Jonah Coleman, RB14, age 23, rank 44, ADP 115
48. Team 1, Rebuilder: Emeka Egbuka, WR26, age 24, rank 52, ADP 26

Round 5
49. Team 1, Rebuilder: Jameson Williams, WR24, age 25, rank 49, ADP 62
50. Team 2, Balanced: Tyler Warren, TE6, age 24, rank 55, ADP 37
51. Team 3, Competitor: Bucky Irving, RB18, age 24, rank 63, ADP 44
52. Team 4, Rebuilder: Makai Lemon, WR28, age 22, rank 65, ADP 69
53. Team 5, Balanced: DeVonta Smith, WR22, age 28, rank 40, ADP 46 (minor injury, Calf)
54. Team 6, Competitor: Jordan Love, QB6, age 28, rank 53, ADP 131
55. Team 7, Competitor: Omarion Hampton, RB15, age 23, rank 46, ADP 17
56. Team 8, Balanced: Lamar Jackson, QB7, age 29, rank 56, ADP 33 (minor injury, Thumb)
57. Team 9, Rebuilder: C.J. Stroud, QB8, age 25, rank 57, ADP 189
58. Team 10, Balanced: Sam LaPorta, TE7, age 25, rank 58, ADP 56
59. Team 11, Competitor: DJ Moore, WR30, age 29, rank 69, ADP 69 (minor injury, Knee)
60. Team 12, Rebuilder: Denzel Boston, WR29, age 23, rank 66, ADP 106 (minor injury, Hamstring)

Round 6
61. Team 12, Rebuilder: Ladd McConkey, WR27, age 25, rank 59, ADP 31
62. Team 11, Competitor: Kyren Williams, RB20, age 26, rank 67, ADP 40
63. Team 10, Balanced: Breece Hall, RB17, age 25, rank 54, ADP 34
64. Team 9, Rebuilder: Quinshon Judkins, RB19, age 23, rank 64, ADP 41
65. Team 8, Balanced: Zach Charbonnet, RB21, age 25, rank 68, ADP 122 (minor injury, Concussion)
66. Team 7, Competitor: Jalen Coker, WR31, age 25, rank 70, ADP 125
67. Team 6, Competitor: Chase Brown, RB22, age 26, rank 72, ADP 22
68. Team 5, Balanced: Trevor Lawrence, QB9, age 27, rank 60, ADP 94
69. Team 4, Rebuilder: Antonio Williams, WR34, age 22, rank 79, ADP 165
70. Team 3, Competitor: George Kittle, TE8, age 33, rank 76, ADP 102
71. Team 2, Balanced: Cam Skattebo, RB25, age 24, rank 80, ADP 45
72. Team 1, Rebuilder: De'Von Achane, RB9, age 25, rank 30, ADP 13 (severe injury, Knee - ACL; FELL 42 past)

Round 7
73. Team 1, Rebuilder: Kenyon Sadiq, TE9, age 21, rank 89, ADP 95
74. Team 2, Balanced: Jaylen Warren, RB28, age 28, rank 86, ADP 82
75. Team 3, Competitor: Patrick Mahomes, QB10, age 31, rank 61, ADP 86
76. Team 4, Rebuilder: Fernando Mendoza, QB13, age 23, rank 74, ADP 117
77. Team 5, Balanced: Tony Pollard, RB23, age 29, rank 75, ADP 118
78. Team 6, Competitor: Jaylen Waddle, WR44, age 28, rank 107, ADP 56
79. Team 7, Competitor: Tucker Kraft, TE10, age 26, rank 95, ADP 60 (minor injury, Knee - MCL)
80. Team 8, Balanced: Omar Cooper Jr., WR32, age 23, rank 73, ADP 104
81. Team 9, Rebuilder: Caleb Douglas, WR38, age 23, rank 97, ADP 198
82. Team 10, Balanced: Kyle Monangai, RB26, age 24, rank 83, ADP 82 (minor injury, Knee)
83. Team 11, Competitor: Dak Prescott, QB12, age 33, rank 71, ADP 104
84. Team 12, Rebuilder: Braelon Allen, RB29, age 22, rank 87, ADP 152

Round 8
85. Team 12, Rebuilder: Pat Bryant, WR33, age 24, rank 78, ADP 219
86. Team 11, Competitor: Jayden Daniels, QB11, age 26, rank 62, ADP 50 (taken for value; FELL 24 past)
87. Team 10, Balanced: Khalil Shakir, WR42, age 26, rank 105, ADP 135
88. Team 9, Rebuilder: Emmett Johnson, RB27, age 23, rank 85, ADP 142
89. Team 8, Balanced: Travis Etienne Jr., RB34, age 27, rank 102, ADP 57
90. Team 7, Competitor: Rhamondre Stevenson, RB32, age 28, rank 99, ADP 100 (minor injury, Knee)
91. Team 6, Competitor: DK Metcalf, WR49, age 29, rank 119, ADP 90
92. Team 5, Balanced: Josh Jacobs, RB31, age 28, rank 93, ADP 65 (minor injury, Quadriceps)
93. Team 4, Rebuilder: RJ Harvey, RB36, age 25, rank 110, ADP 74
94. Team 3, Competitor: Derrick Henry, RB35, age 32, rank 109, ADP 42
95. Team 2, Balanced: Josh Downs, WR40, age 25, rank 103, ADP 114
96. Team 1, Rebuilder: TreVeyon Henderson, RB33, age 24, rank 101, ADP 37

Round 9
97. Team 1, Rebuilder: Marvin Harrison Jr., WR41, age 24, rank 104, ADP 60
98. Team 2, Balanced: Rashee Rice, WR36, age 26, rank 88, ADP 38
99. Team 3, Competitor: Mike Evans, WR45, age 33, rank 111, ADP 89 (minor injury, Achilles)
100. Team 4, Rebuilder: Ollie Gordon II, RB38, age 22, rank 117, ADP 235
101. Team 5, Balanced: Michael Wilson, WR35, age 26, rank 81, ADP 80 (out injury, Neck)
102. Team 6, Competitor: Saquon Barkley, RB30, age 29, rank 91, ADP 26 (out injury, Neck)
103. Team 7, Competitor: Davante Adams, WR47, age 34, rank 113, ADP 76 (minor injury, Hamstring)
104. Team 8, Balanced: Jacory Croskey-Merritt, RB37, age 25, rank 115, ADP 105
105. Team 9, Rebuilder: Jordan Addison, WR39, age 24, rank 100, ADP 86
106. Team 10, Balanced: A.J. Brown, WR37, age 29, rank 90, ADP 34 (minor injury, Hamstring)
107. Team 11, Competitor: T.J. Hockenson, TE12, age 29, rank 108, ADP 162
108. Team 12, Rebuilder: De'Zhaun Stribling, WR43, age 24, rank 106, ADP 124 (minor injury, Ankle)

Round 10
109. Team 12, Rebuilder: Cam Ward, QB14, age 24, rank 82, ADP 189
110. Team 11, Competitor: Germie Bernard, WR46, age 23, rank 112, ADP 137
111. Team 10, Balanced: Bryce Young, QB15, age 25, rank 84, ADP 229
112. Team 9, Rebuilder: Dalton Kincaid, TE11, age 27, rank 98, ADP 83 (minor injury, Leg)
113. Team 8, Balanced: Eli Raridon, TE14, age 22, rank 126, ADP 237
114. Team 7, Competitor: Bo Nix, QB20, age 26, rank 120, ADP 83
115. Team 6, Competitor: Jared Goff, QB16, age 32, rank 92, ADP 147
116. Team 5, Balanced: Jaxson Dart, QB17, age 23, rank 94, ADP 79 (minor injury, Knee - Meniscus)
117. Team 4, Rebuilder: Kyle Pitts Sr., TE13, age 26, rank 114, ADP 67 (minor injury, Foot)
118. Team 3, Competitor: Travis Kelce, TE16, age 37, rank 134, ADP 126
119. Team 2, Balanced: Jalen Hurts, QB18, age 28, rank 96, ADP 63 (minor injury, Calf)
120. Team 1, Rebuilder: Eli Stowers, TE17, age 23, rank 137, ADP 133

Round 11
121. Team 1, Rebuilder: Jadarian Price, RB24, age 23, rank 77, ADP 55 (severe injury, Knee - ACL; FELL 44 past)
122. Team 2, Balanced: Tyler Allgeier, RB40, age 26, rank 127, ADP 127
123. Team 3, Competitor: Tre Tucker, WR59, age 25, rank 141, ADP 208
124. Team 4, Rebuilder: Mike Washington Jr., RB42, age 23, rank 133, ADP 148 (minor injury, Concussion)
125. Team 5, Balanced: Alec Pierce, WR48, age 26, rank 116, ADP 89 (minor injury, Heel)
126. Team 6, Competitor: Stefon Diggs, WR63, age 33, rank 148, ADP 139
127. Team 7, Competitor: Jakobi Meyers, WR56, age 30, rank 135, ADP 139
128. Team 8, Balanced: Adonai Mitchell, WR52, age 24, rank 125, ADP 221
129. Team 9, Rebuilder: Dylan Sampson, RB41, age 22, rank 129, ADP 158
130. Team 10, Balanced: Kaelon Black, RB39, age 25, rank 122, ADP 164
131. Team 11, Competitor: Malachi Fields, WR51, age 23, rank 123, ADP 157
132. Team 12, Rebuilder: Jonathon Brooks, RB43, age 23, rank 136, ADP 98

Round 12
133. Team 12, Rebuilder: Chris Bell, WR54, age 22, rank 130, ADP 152
134. Team 11, Competitor: David Montgomery, RB48, age 29, rank 157, ADP 69 (minor injury, Foot)
135. Team 10, Balanced: Brian Thomas Jr., WR50, age 24, rank 121, ADP 66 (minor injury, Hamstring)
136. Team 9, Rebuilder: Xavier Worthy, WR70, age 23, rank 160, ADP 112 (minor injury, Shoulder)
137. Team 8, Balanced: Justin Herbert, QB19, age 28, rank 118, ADP 74
138. Team 7, Competitor: Ryan Flournoy, WR68, age 27, rank 155, ADP 237
139. Team 6, Competitor: Brenton Strange, TE19, age 26, rank 143, ADP 119
140. Team 5, Balanced: Ted Hurst III, WR53, age 22, rank 128, ADP 210
141. Team 4, Rebuilder: Tre' Harris, WR65, age 24, rank 151, ADP 175 (minor injury, Back)
142. Team 3, Competitor: Deebo Samuel Sr., WR58, age 30, rank 139, ADP 155 (minor injury, Shoulder)
143. Team 2, Balanced: Woody Marks, RB44, age 26, rank 147, ADP 124 (minor injury, Ankle)
144. Team 1, Rebuilder: Ja'Kobi Lane, WR57, age 22, rank 138, ADP 143

Round 13
145. Team 1, Rebuilder: Tyler Shough, QB21, age 27, rank 124, ADP 153 (minor injury, Shoulder - AC Joint)
146. Team 2, Balanced: Terrance Ferguson, TE15, age 23, rank 131, ADP 175 (minor injury, Ankle)
147. Team 3, Competitor: Aaron Jones Sr., RB47, age 32, rank 156, ADP 154
148. Team 4, Rebuilder: Ty Simpson, QB23, age 24, rank 158, ADP 201
149. Team 5, Balanced: AJ Barner, TE22, age 24, rank 172, ADP 137
150. Team 6, Competitor: Rico Dowdle, RB49, age 28, rank 169, ADP 97
151. Team 7, Competitor: Juwan Johnson, TE27, age 30, rank 197, ADP 165
152. Team 8, Balanced: Jordan Mason, RB46, age 27, rank 152, ADP 121
153. Team 9, Rebuilder: Seth McGowan, RB51, age 25, rank 171, ADP 251
154. Team 10, Balanced: Michael Mayer, TE18, age 25, rank 140, ADP 309 (minor injury, Knee)
155. Team 11, Competitor: Hunter Henry, TE28, age 32, rank 198, ADP 171
156. Team 12, Rebuilder: Sean Tucker, RB45, age 25, rank 149, ADP 268

Round 14
157. Team 12, Rebuilder: Ricky Pearsall, WR61, age 26, rank 145, ADP 204 (minor injury, Knee - PCL)
158. Team 11, Competitor: Quentin Johnston, WR71, age 25, rank 162, ADP 108
159. Team 10, Balanced: Tank Bigsby, RB53, age 24, rank 187, ADP 160
160. Team 9, Rebuilder: Isaac TeSlaa, WR72, age 24, rank 165, ADP 172
161. Team 8, Balanced: Terry McLaurin, WR60, age 31, rank 144, ADP 79 (minor injury, Knee)
162. Team 7, Competitor: Kenny Gainwell, RB54, age 27, rank 191, ADP 123 (minor injury, Shoulder)
163. Team 6, Competitor: Elic Ayomanor, WR66, age 23, rank 153, ADP 270
164. Team 5, Balanced: Nicholas Singleton, RB52, age 22, rank 179, ADP 132
165. Team 4, Rebuilder: Tyjae Spears, RB62, age 25, rank 215, ADP 156 (minor injury, Knee)
166. Team 3, Competitor: Wan'Dale Robinson, WR67, age 25, rank 154, ADP 96 (minor injury, Ankle)
167. Team 2, Balanced: Romeo Doubs, WR74, age 26, rank 168, ADP 128
168. Team 1, Rebuilder: Harrison Wallace III, WR78, age 23, rank 182, ADP none

Round 15
169. Team 1, Rebuilder: Josh Cameron, WR75, age 23, rank 173, ADP 334
170. Team 2, Balanced: Konata Mumpfield, WR76, age 24, rank 175, ADP 700
171. Team 3, Competitor: Matthew Stafford, QB28, age 38, rank 180, ADP 129
172. Team 4, Rebuilder: Jayden Higgins, WR55, age 24, rank 132, ADP 145 (severe injury, Knee - ACL; FELL 27 past)
173. Team 5, Balanced: Jayden Reed, WR69, age 26, rank 159, ADP 116 (out injury, Neck)
174. Team 6, Competitor: Keon Coleman, WR81, age 23, rank 190, ADP 219
175. Team 7, Competitor: Jaylin Noel, WR77, age 24, rank 178, ADP 246 (minor injury, Toe)
176. Team 8, Balanced: Chig Okonkwo, TE21, age 27, rank 167, ADP 168
177. Team 9, Rebuilder: J.J. McCarthy, QB26, age 23, rank 174, ADP 321 (minor injury, Thumb)
178. Team 10, Balanced: Michael Pittman Jr., WR73, age 29, rank 166, ADP 111
179. Team 11, Competitor: Devaughn Vele, WR83, age 29, rank 194, ADP 265
180. Team 12, Rebuilder: Mason Taylor, TE23, age 22, rank 177, ADP 217

Round 16
181. Team 12, Rebuilder: Zachariah Branch, WR86, age 22, rank 202, ADP 144
182. Team 11, Competitor: Rachaad White, RB64, age 27, rank 221, ADP 140
183. Team 10, Balanced: Tank Dell, WR64, age 27, rank 150, ADP 170 (minor injury, Abdomen)
184. Team 9, Rebuilder: Xavier Hutchinson, WR80, age 26, rank 189, ADP 665
185. Team 8, Balanced: Cyrus Allen, WR82, age 23, rank 192, ADP 195
186. Team 7, Competitor: Keenan Allen, WR87, age 34, rank 204, ADP 260
187. Team 6, Competitor: DeMario Douglas, WR84, age 26, rank 195, ADP 326
188. Team 5, Balanced: Travis Hunter, WR79, age 23, rank 188, ADP 119 (minor injury, Thumb)
189. Team 4, Rebuilder: Dontayvion Wicks, WR85, age 25, rank 201, ADP 232 (minor injury, Ankle)
190. Team 3, Competitor: Chris Rodriguez Jr., RB57, age 27, rank 200, ADP 160
191. Team 2, Balanced: Emanuel Wilson, RB55, age 27, rank 196, ADP 280 (minor injury, Shoulder)
192. Team 1, Rebuilder: Jack Bech, WR89, age 24, rank 208, ADP 279

Round 17
193. Team 1, Rebuilder: Audric Estime, RB58, age 23, rank 203, ADP 699
194. Team 2, Balanced: Chimere Dike, WR88, age 25, rank 207, ADP 248 (minor injury, Shoulder)
195. Team 3, Competitor: Justice Hill, RB56, age 29, rank 199, ADP 263
196. Team 4, Rebuilder: Raheim Sanders, RB61, age 24, rank 213, ADP 629
197. Team 5, Balanced: Brian Robinson Jr., RB50, age 27, rank 170, ADP 207
198. Team 6, Competitor: Courtland Sutton, WR93, age 31, rank 222, ADP 109
199. Team 7, Competitor: Samaje Perine, RB59, age 31, rank 206, ADP 298
200. Team 8, Balanced: Malik Washington, WR62, age 25, rank 146, ADP 202 (severe injury, Knee - ACL)
201. Team 9, Rebuilder: Keaton Mitchell, RB65, age 24, rank 229, ADP 167
202. Team 10, Balanced: Tyrone Tracy Jr., RB60, age 27, rank 211, ADP 149
203. Team 11, Competitor: J.K. Dobbins, RB63, age 28, rank 217, ADP 110
204. Team 12, Rebuilder: Kaleb Johnson, RB67, age 23, rank 231, ADP 211

Round 18
205. Team 12, Rebuilder: Jalen McMillan, WR90, age 25, rank 210, ADP 161
206. Team 11, Competitor: Rashid Shaheed, WR96, age 28, rank 226, ADP 151
207. Team 10, Balanced: Brandon Aiyuk, WR91, age 28, rank 218, ADP 248 (minor injury, Lower Body)
208. Team 9, Rebuilder: Chris Brazzell II, WR94, age 23, rank 223, ADP 266 (minor injury, Knee)
209. Team 8, Balanced: Kayshon Boutte, WR97, age 24, rank 228, ADP 170
210. Team 7, Competitor: Jerry Jeudy, WR98, age 27, rank 237, ADP 213
211. Team 6, Competitor: Chris Godwin Jr., WR95, age 30, rank 225, ADP 131
212. Team 5, Balanced: Adam Randall, RB66, age 22, rank 230, ADP 242
213. Team 4, Rebuilder: Roman Wilson, WR92, age 25, rank 220, ADP 537
214. Team 3, Competitor: Pat Freiermuth, TE20, age 28, rank 164, ADP 244 (minor injury, Knee)
215. Team 2, Balanced: Oronde Gadsden, TE25, age 23, rank 185, ADP 102 (FELL 30 past)
216. Team 1, Rebuilder: Troy Franklin, WR110, age 23, rank 258, ADP 223

Round 19
217. Team 1, Rebuilder: Jaylen Wright, RB70, age 23, rank 244, ADP 238 (had to fill a spot; REACH, 21 ahead)
218. Team 2, Balanced: Elijah Sarratt, WR105, age 23, rank 251, ADP 167
219. Team 3, Competitor: Sione Vaki, RB68, age 25, rank 235, ADP 573 (minor injury, Ribs)
220. Team 4, Rebuilder: Jake Ferguson, TE24, age 27, rank 184, ADP 99 (minor injury, Knee - MCL; waited too long; FELL 36 past)
221. Team 5, Balanced: Kimani Vidal, RB69, age 25, rank 241, ADP 214
222. Team 6, Competitor: Mark Andrews, TE33, age 31, rank 216, ADP 144
223. Team 7, Competitor: Gunnar Helm, TE26, age 24, rank 186, ADP 212
224. Team 8, Balanced: Savion Williams, WR100, age 25, rank 240, ADP 666
225. Team 9, Rebuilder: Kevin Coleman Jr., WR99, age 23, rank 239, ADP 277
226. Team 10, Balanced: Ray Davis, RB71, age 27, rank 259, ADP 240
227. Team 11, Competitor: Tyreek Hill, WR107, age 32, rank 254, ADP 240
228. Team 12, Rebuilder: Tommy Tremble, TE30, age 26, rank 209, ADP 533

Round 20
229. Team 12, Rebuilder: Kyle Williams, WR101, age 24, rank 247, ADP 284 (minor injury, Knee)
230. Team 11, Competitor: Treylon Burks, WR102, age 26, rank 248, ADP none (minor injury, Quadriceps)
231. Team 10, Balanced: Cade Otton, TE34, age 27, rank 219, ADP 245
232. Team 9, Rebuilder: Max Klare, TE32, age 23, rank 214, ADP 243
233. Team 8, Balanced: Alvin Kamara, RB76, age 31, rank 267, ADP 174
234. Team 7, Competitor: Rashod Bateman, WR103, age 27, rank 249, ADP 270
235. Team 6, Competitor: MarShawn Lloyd, RB75, age 25, rank 266, ADP 185
236. Team 5, Balanced: Reggie Virgil, WR106, age 22, rank 252, ADP 690
237. Team 4, Rebuilder: Zavion Thomas, WR104, age 22, rank 250, ADP 254
238. Team 3, Competitor: Tory Horton, WR108, age 24, rank 255, ADP 268
239. Team 2, Balanced: Bryce Lance, WR109, age 24, rank 256, ADP 307
240. Team 1, Rebuilder: Skyler Bell, WR112, age 24, rank 262, ADP 217
