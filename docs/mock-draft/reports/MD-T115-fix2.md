# MD-T115 fix, round 2: the computer drafter

Resolves MD-T115-review.md and plan 21.4 items 13 to 16. No database change.

## Findings

1. HIGH, short injuries. A short injury is its own class. From week 15 until the next season's week 1 it is marked "minor", and a short-term player is judged on points when healthy. Without that last part Competitor still dropped Maye to pick 79. "Personal", "Illness", rest and suspension are not injuries. A long injury counts more from age 27, or 25 for a back.
2. HIGH, sameness. Each team has a fixed taste (0.16) and a lean by position (0.08), held within a quarter either way. A round 1 pick must be inside 2.5 rounds by our rank or ADP (added here: Dak Prescott went in round 1 in superflex 9 times in 60 drafts).
3. MEDIUM, top scorers. Competitor takes a faller only for an open spot and only when he scores more than 70 percent of the options. Its bonus is 0.4, not the reviewer's 0.2, which gave only 64 percent in 1QB.
4. MEDIUM, missing injury data. A player whose row or source object is missing is unknown, not healthy.
5. MEDIUM, 16 teams and 30 rounds. Third 1QB quarterback at 28 players and 12 teams, one more hurt player for each 5 rounds past 20, and healthy players first when limits give way. The test exception is gone.
6. LOW. Backs and receivers together have a floor: their spots, flex and two more.
7. LOW. A third player at one position from one NFL team is marked down to 0.75. The reviewer's 0.92 left 5.2 percent of teams with three.
8. MEDIUM. Tests no longer break when a fourth mode is added.
9. MEDIUM. Each mode gets its own copy of its numbers.
10. MEDIUM. The engine, room start and takeover take the draft kind.
11. LOW. A new guard, kind-calls.test.ts, catches the missed ways to name a mode.
12. LOW. A mode no longer offered becomes Random when the room starts.
13. MEDIUM. Limits are written out in tests. The three breakages that used to pass now fail.
14. MEDIUM. 200 drafts, bounds reset, a hurt pool in the rules part. See "Still open" 1.
15 and 16. LOW. The Run it again note counts modes kept, and modes lost to fewer teams.
17. LOW. Admin numbers sit in closed groups under each mode's heading, and open on an error.
18. LOW. The script's overlap part uses one draft length.
19. LOW. The explainer's fall and injury lines come from the registry.
20. LOW. Not done. It needs a migration, and this round was to have none.

## Bench rules (item 15)

All are numbers in each mode's profile and on the admin page.

- A bench quarterback or tight end right after another one is worth half, halved again for each more in a row and once more for the same position. A third tight end counts as a spare even with a flex spot open.
- That is dropped when he has fallen 2 rounds (24 picks with 12 teams) past both his rank and ADP.
- A bench pick never leaves more than 2 backs for each receiver, or the reverse.
- Kickers and defenses go in the last 2 rounds only, as many as the lineup starts.
- Rookie picks never take the last 4 bench spots.

## Any lineup (item 16)

- starter-need.ts works out starters per position from the room's lineup. A flex spot is split 45 to 55 between backs and receivers. Two quarterback spots count as superflex.
- Starters running out: a player who fills an open spot scores more the worse the last starter left at his position will be, once every team fills its own open spots there. Weight 0.15. At 0.3 and 0.5 tight ends moved little more and teams became more alike.
- Quarterback and tight end maximums rise by one for each extra starting spot. Tight end premium makes room for a third tight end from 20 players, not 24.

## Numbers, 12 teams, live players, 30 drafts a setup

Order is Competitor / Balanced / Rebuilder.

1QB, 20 rounds, rookie picks off
- QB 2 / 2 / 2. RB 6.5 (5 to 7) / 6.6 (6 to 7) / 5.6 (5 to 6). WR 8.8 (8 to 10) / 8.9 (8 to 9) / 10.0 (9 to 10). TE 2.8 / 2.4 / 2.4 (2 to 3)
- Age 28.2 / 26.5 / 23.8. Projected starter points 2243 / 1960 / 1531
- Out in the first 10 rounds, long 0.00 / 0.18 / 0.40, short 0.65 / 1.13 / 1.20

1QB, 25 rounds, rookie picks on
- RB 8.3 (6 to 9) / 6.5 (5 to 8) / 5.0 (5 to 6). WR 11.4 / 9.2 / 8.6. TE 3.0 / 2.6 / 2.4. Rookie picks 0.3 / 4.7 / 7.0
- Points 2283 / 1892 / 1449. Long 0.00 / 0.22 / 0.28, short 0.53 / 1.02 / 0.68

Superflex, 20 rounds, rookie picks off
- QB 3 / 3 / 3. RB 6.5 (5 to 7) / 5.8 (5 to 6) / 5.4 (5 to 6). WR 7.9 (7 to 9) / 8.9 (8 to 10) / 9.0 (8 to 10). TE 2.6 / 2.3 / 2.6 (2 to 3)
- Age 28.4 / 26.5 / 23.8. Points 2524 / 2138 / 1705
- Long 0.00 / 0.19 / 0.28, short 0.60 / 1.52 / 0.92

Superflex, 25 rounds, rookie picks off
- QB 3.8 / 3.6 / 4.0 (3 to 4). RB 7.4 (6 to 8) / 7.8 (7 to 8) / 6.7 (6 to 7). WR 10.8 / 10.6 / 11.3. TE 3
- Points 2504 / 2165 / 1687. Long 0.00 / 0.17 / 0.33, short 0.80 / 1.16 / 1.13

1QB tight end premium, 20 rounds, rookie picks off
- QB 2. RB 6.7 / 6.0 / 5.6. WR 8.3 / 9.0 / 9.4. TE 3.0 (2 to 3). Points 2295 / 1997 / 1598
- Long 0.00 / 0.22 / 0.38, short 0.53 / 1.44 / 1.11

Average pick, mixed room, then rooms all on one mode
- Achane, ACL: 1QB rank 30, pick 69, then 111 / 66 / 64. Superflex rank 43, pick 83, then 131 / 81 / 78
- Maye, ankle: 1QB rank 42, pick 38, then 46 / 46 / 30. Superflex rank 19, pick 13, then 13 / 15 / 6

Falling healthy player with an open spot who is a top scorer, chance on each turn
- 12 picks past his price: 1QB 78 / 91 / 64 percent. Superflex 84 / 94 / 60
- 24 picks past: 1QB 95 / 99 / 92. Superflex 99 / 100 / 95
- A low scorer, Competitor: 0 and 10 percent at 12 past, 7 and 0 at 24 past
- The next team takes a player 24 past 89 percent of the time in 1QB, 90 in superflex

Different first choices among 12 teams on the same board, and shared top three
- Mixed: 1QB 6.5 and 28 percent. Superflex 6.2 and 27 percent
- All on one mode: 1QB 4.8 / 6.0 / 4.9, superflex 5.0 / 5.8 / 4.9, sharing 37 to 45 percent
- Round 1 picks past pick 30 by both rank and ADP: 0 of 1,440. Teams with three at one position from one NFL team: 1 of 1,440 (60 drafts in each format)

## Numbers, 16 teams by 30 rounds, 12 drafts a setup

- 1QB, rookie picks off: QB 3. RB 10.7 (10 to 13) / 11.4 (10 to 12) / 10.9 (10 to 12). WR 13.3 (11 to 14) / 12.6 (12 to 14) / 13.1 (12 to 14). TE 3. Points 2078 / 1738 / 1362. Long injuries in 10 rounds 0.02 / 0.39 / 0.39, short 1.02 / 1.48 / 1.14
- Superflex, rookie picks off: QB 4. RB 10.1 / 10.6 / 9.8. WR 12.9 / 12.4 / 13.2. TE 3. Points 2289 / 1917 / 1481. Long 0.00 / 0.28 / 0.34, short 1.00 / 1.56 / 1.23
- Mixed rooms name 7.4 and 7.6 first choices. Achane 73 and 87, Maye 40 and 13 (1QB, superflex)

## Bench counts

Teams that break each rule. 12 teams, usual lineup: 5,760 teams (30 drafts in each of 16 setups: four formats, 20 and 25 rounds, rookie picks on and off). With a kicker and defense: the same setups, 15 drafts, 2,880 teams.

- More than 3 quarterbacks in 1QB, more than 4 in superflex, more than 3 tight ends, or a back to receiver ratio past 1 to 2: 0 everywhere, 16 by 30 included. Before the rules, up to 19 of 60 Rebuilder teams broke the ratio.
- Fewer than 4 backs or receivers at 20 rounds: 0 with the usual lineup. With a kicker, a defense and rookie picks on: Rebuilder 3, 7, 5 and 7 of 60 teams in the four formats, Balanced 1 of 60. Those teams hold 3 backs beside their rookie picks.
- Same single-slot position back to back past a backup: before, up to 14 of 60 teams, mostly with no fall. Now 8 of 5,760, every one a player 27 to 75 picks past his price (Goedert, Tremble, Delp). With a kicker and defense, 2 of 2,880 (Goedert twice, 26 and 29 past). At 16 by 30, 8 of 768; every one the script named was 46 or more past, and it names at most four in a row, so 2 of the 8 are unnamed.
- Three single-slot picks in a row, any mix of quarterback and tight end: at most 6 of 120 teams in a setup, mostly Rebuilder in 1QB.
- K and DEF: one of each on every team, always in the last 2 rounds.

## Unusual lineups, 12 teams, 15 drafts each, mixed modes

Every team filled the lineup in every case. "Decent" means a team's last starter at a position is inside the top teams x spots x 1.5 there by FF Beacon rank (top 18 for one tight end, 36 for two). Flex spots are not judged, only filled.

Share of teams with decent starters, 1QB format (QB, RB, WR, TE)
- Usual lineup: 100, 94, 98, 95
- Two tight ends: 100, 94, 99, 100
- Three flex: 100, 89, 98, 94
- Two quarterbacks: 100, 89, 99, 96
- Kicker and defense: 100, 94, 98, 95
- 30 rounds: 100, 94, 99, 94
- Tight end premium, usual lineup: 100, 94, 99, 97. With two tight ends: 100, 91, 98, 100
- Superflex and superflex premium: between 91 and 100 everywhere

When tight ends go, 1QB, usual lineup against two tight end spots
- Average pick of a team's first: 64 and 69. Second: 135 and 115. Third: 211 and 182
- Tight ends gone by pick 48, 96 and 144: 4.7, 11.1, 18.1 against 5.8, 13.3, 21.5
- The first one averages slightly later because some teams take their second before others take their first. More are gone at every point.
- Tight end premium, usual lineup: first 58, second 136, third 180

Roster shape: tight ends average 2.0 with one spot and 3.0 with two (4 at most, in premium). Two quarterback spots give 2.9 quarterbacks against 2.0. 30 rounds gives 3 QB, 8.7 RB, 13.3 WR and 3 TE.

## Tests

- New: cpu-lineups.test.ts, starter-need.test.ts, availability.test.ts, cpu-modes/new-mode.test.tsx, cpu-modes/kind-calls.test.ts, and "the last draw" in cpu-human.test.ts.
- Changed meaning: bounds in simulation.test.ts are from 200 drafts and every one is the same or tighter. Position maximums take the lineup. The two long test files have a 60 second limit, because they timed out at 5 seconds on a busy computer.
- Deliberate breakages: 19 tried, all 19 now fail a test, the three from the review included. Two passed at first (a lower draw cut, and no floor for backs and receivers) and a third, no back to receiver balance, was caught only by chance. Each now has its own test.

## Still open

1. The optional 200 draft run has 1 failure of 58. In 1 of 200 all-Competitor 1QB drafts, two quarterbacks ranked 133 and 136 went undrafted, and the test allows one. I did not loosen it. The normal run passes. Allowing a second late quarterback in 1 percent of drafts would be fair, but that is the lead's call. That run came before the last test edits; the engine has not changed since.
2. Finding 20, for the next migration: mock_draft_int_start should raise an error when takeoverMode is missing.
3. When every team is on one mode, 12 teams still name only about 5 to 6 first choices.
4. Rebuilder still takes about 0.3 to 0.4 long-injury players in 10 rounds, and Balanced about 0.2. Competitor takes none.
5. Modes-guard calls functions without a kind and may not be edited, so the kind stays optional there. The new guard requires it in app code.
6. Not checked: a browser, a screen reader or a live room.

## Checks

tsc and eslint are clean. The mock draft folders with the guard, naming and migration tests: 2,716 passed, 8 skipped (the opt-in runs). With a made up fourth mode registered: 2,500 passed, 8 skipped. Build, full test run and full lint were left to the lead.
