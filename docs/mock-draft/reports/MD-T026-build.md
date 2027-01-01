# MD-T026 build report: full-draft simulations

## Files

- Created: lib/mock-draft/simulation.test.ts (32 tests).
- Scratchpad only: md-t026-smoke.ts (read only live smoke).
- No engine code changed. No bound failed.

## What the tests cover

- 4 dynasty format shapes x 10, 12, 14, 16 teams: no duplicate pick, every
  starting spot filled by round min(rounds, lineup size + 3), position limits,
  rookie pick share limit, at most 3 rookie picks in a row, no null from
  chooseCpuPick (the draft would stop short). Rookie picks alternate on and off.
- 1QB and superflex at 10, 20 and 30 rounds, 10 and 16 teams, rookie picks on
  and off.
- Top 150 average pick against FF Beacon rank, and early quarterbacks.
- Same room gives the same draft. Full drafts in snake, 3RR and linear, with
  seat order written out for rounds 1 to 5 and checked through round 20.
- Every seat is on "mix", weights and plans frozen through resolveRoomCpu.

## Decisions where the plan was silent

- Default run: 6 drafts per combination, 30 per format for the averages (11 s).
  MOCK_DRAFT_SIM_FULL=1 runs 500 and prints the measured numbers.
- Rookie pick entries of a class share one entry id by design, so duplicates are
  checked on players, and rookie picks against the number on offer.
- At 10 rounds with rookie picks on, the test does not require a rookie pick to
  be taken: a 10 spot lineup leaves no room for one.
- The averages use 12 teams, 20 rounds, rookie picks off (they push every player
  back by up to 48 picks).
- The made up pool has no TE premium values. Those formats differ only by the
  computer's need nudge.

## Full run (500 drafts per combination)

416 s, 32 of 32 pass, 0 rule problems in all 16 combinations (8,000 drafts).

| Format | median | p90 | worst | early QBs (r1-3) |
|---|---|---|---|---|
| 1QB | 3.3 | 10.8 | 22.3 | 3.19 |
| superflex | 4.0 | 11.5 | 21.1 | 13.33 |
| superflex TEP | 4.3 | 11.7 | 22.7 | 13.33 |
| 1QB TEP | 3.3 | 10.3 | 22.3 | 3.17 |

Every top 150 player was taken in every draft. Superflex takes 10.1 to 10.2 more
quarterbacks in rounds 1 to 3.

Bounds set from these: median 6, p90 16, worst 30 picks; extra quarterbacks 7 to
13. The full run used looser placeholder bounds; the measured numbers above are
inside the final ones, and the default run passes with the final ones.

## Live smoke (read only, 20 drafts per format, 12 teams, 20 rounds, rookie 4)

Pool: 602 players and 48 rookie picks (class 2027), projection source sleeper,
ADP as of 2026-12-01. Code default weights (the stored admin override was not
read). No null returns in either format. No null value drafted, no player
without an NFL team drafted. Injury figures are not loaded by the pool loader, so
nothing about injuries was checked.

### First two rounds, superflex (smoke draft 0)

1. Allen, Burrow, Smith-Njigba, Chase, Gibbs, Lamb, Bijan Robinson, Purdy, Love,
   St. Brown, Jefferson, Kenneth Walker.
2. Mahomes, Stroud, Prescott, James Cook, Caleb Williams, Lawrence, Bowers,
   Maye, Nabers, Golden, McMillan, McBride.

### First two rounds, 1QB (smoke draft 0)

1. Smith-Njigba, Bowers, St. Brown, Gibbs, Lamb, Chase, Golden, Walker,
   Jefferson, Nabers, Bijan Robinson, James Cook.
2. Jeanty, McMillan, Nacua, Allen, McBride, Tate, London, Burden, Olave, Watson,
   Love, Parker Washington.

### Numbers

| | superflex | 1QB |
|---|---|---|
| QBs per team (240 teams) | 2: 56, 3: 91, 4: 93 | 1: 17, 2: 118, 3: 105 |
| TEs per team | 1: 26, 2: 132, 3: 67, 4: 15 | 1: 25, 2: 125, 3: 76, 4: 14 |
| First QB round | 1: 108, 2: 83, 3: 46, 4: 3 | median 4 to 5, latest 11 |
| QBs in rounds 1-3 per draft (of 36) | 13.25 | 2.05 |
| Lineup full by round | 10: 52, 11: 29, 12: 16, 13: 143 | 9: 65, 10: 26, 11: 10, 12: 139 |

| Plan: rookie picks avg (max), average age | superflex | 1QB |
|---|---|---|
| Win now | 0.09 (1), 28.3 | 0.54 (3), 28.0 |
| Balanced | 5.16 (6), 26.3 | 5.12 (6), 26.4 |
| Rebuild | 5.91 (6), 23.9 | 5.92 (6), 23.8 |

Top 150 drift, counting player picks only: superflex median 4.8, p90 13.3, max
24.8; 1QB median 4.1, p90 14.8, max 27.2. Counting all picks (rookie picks push
players back): median about 10, p90 36 to 40, max 52 to 67.

## What a fantasy player might call wrong

Not test failures. For the lead or owner to judge.

1. The last starting spot waits for the deadline. 143 of 240 superflex teams and
   139 of 240 1QB teams fill their lineup only in round 13 or 12. It is nearly
   always a FLEX spot (132 and 128 teams one round before), so late FLEX picks
   are forced ones.
2. Rookie picks go early and to the limit. 140 of 240 superflex teams and 143 of
   240 1QB teams have 2 or 3 rookie picks by round 10. Balanced teams average
   over 5 of a possible 6, nearly the same as Rebuild.
3. Quarterback hoarding: 93 of 240 superflex teams take 4 (the cap), and 105 of
   240 1QB teams take 3.
4. Win now reaches for old players: Dak Prescott (rank 36) at picks 15 to 18,
   McCaffrey (rank 49) at 31, Goff (rank 53) at 35.
5. Some players always slide in player order: Jalen Hurts (superflex rank 48 goes
   about 65th, 1QB 96 about 123rd), De'Von Achane (superflex 43, about 58th).
6. 15 and 14 teams of 240 take 4 tight ends.

## Checks

- npx vitest run lib/mock-draft/simulation.test.ts: 32 pass, 11 s.
- MOCK_DRAFT_SIM_FULL=1, same file: 32 pass, 416 s.
- npx eslint lib/mock-draft/simulation.test.ts: clean.
- npx tsc --noEmit -p .: fails, with no error in this file. Errors are in
  components/mock-draft/chat/use-chat-toasts.test.tsx and
  lib/mock-draft/announce-lines.test.ts (other agents' work in progress).

## Waiting for the owner

- Nothing.
