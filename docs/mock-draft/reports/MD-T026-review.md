# MD-T026 review: full-draft simulations and how the computer drafts

Findings: 0 high, 6 medium, 6 low. No project code was edited.

How it was measured. The live pools (12 teams, class 2027) were read once, GET
only, into a scratch file. Drafts ran on a scratch copy of cpu.ts with switches.
Unless a line says otherwise, live figures are 40 drafts (480 teams) per format,
12 teams, 20 rounds, every seat on mix, code default weights. "Drift" counts
player picks only. Whole drafts were also read by name, one per format, with
rookie picks on and off. That is a small sample for the by-name judgments.

## Proposed changes to the drafter, tried together

Three small rules (D1, D2, D3 below). Before and after, live pool:

| | superflex before | after | 1QB before | after |
|---|---|---|---|---|
| Rookie picks on: lineup full only at the deadline | 58% | 9% | 58% | 12% |
| Rookie picks on: average for win now, balanced, rebuild | 0.22, 4.93, 5.88 | 0.89, 3.82, 5.93 | 0.59, 5.12, 5.89 | 1.34, 3.87, 5.96 |
| Rookie picks taken per draft, of 48 | 45.6 | 43.6 | 45.9 | 44.1 |
| Win now reaches of 15 or more in the first 60 picks, per draft (rookies on) | 0.88 | 0.20 | 0.42 | 0.15 |
| Drift median, p90, worst (rookies off) | 4.6, 12.2, 17.7 | 3.8, 11.0, 16.0 | 3.6, 12.7, 21.6 | 3.5, 12.1, 20.9 |
| QBs in rounds 1 to 3 | 13.1 | 13.2 | 2.0 | 2.0 |
| Average age: win now, balanced, rebuild (rookies on) | 28.3, 26.5, 23.9 | 28.3, 26.5, 24.0 | 28.0, 26.3, 23.8 | 28.0, 26.3, 23.9 |

9.4 check on the made up pool with all three rules: 40 drafts per format at 12
teams and 20 at 10 and 16 teams, rookie picks on and off. No duplicate, no short
draft, no late lineup, no QB or TE limit passed, no run over 3. Drift, rookie
picks off: median at most 3.8, p90 at most 12.3, worst 24.3, all inside the
bounds. Extra early QBs 10.4 at 12 teams (bounds 7 to 13). Not tried: 14 teams,
10 and 30 rounds, TE premium, the 500 draft run.

## Medium

### D1. Rookie picks, not FLEX choices, delay the lineup
- Where: lib/mock-draft/cpu.ts line 296 (the allowed filter) and lines 401 to 404
  (the value override).
- Cause: with rookie picks off, only 1 percent (superflex) and 2 percent (1QB) of
  teams reach the deadline with a spot open, and most are full in exactly 10 or 9
  rounds. With them on it is 58 percent. In superflex, 882 of the 953 non-starters
  taken while a spot was open were rookie picks, 803 of them through the 12
  percent override. The next rookie pick is worth 12 percent more than the best FLEX
  left for many rounds, so the override wins until the deadline forces a starter.
- Would a real drafter object: yes for balanced and win now teams, and it breaks
  the owner's "fills the starting lineup first". Example, superflex seat 2,
  balanced: rookie picks at 47, 74 and 98, then four forced picks in a row, with
  the second quarterback (Mayfield) not taken until 119. One or two early rookie
  picks on a rebuilding team is normal.
- Fix: while a starting spot is open, a team may hold at most 1 rookie pick, or 2
  on rebuild. Next to the rookieRun check:
  `if (entry.kind === "rookie_pick" && openStarters > 0 && roster.rookiePicks.length >= (plan === "rebuild" ? 2 : 1)) return false;`
  This narrows plan 9.3 item 10, so note it there. The numbers belong in
  RoomCpuWeights if they are to be admin settings.
- Tried and not enough alone: rookiePickMaxOpenStarters 0 gives 54 percent,
  valueOverrideRatio 0.25 gives 48 percent (30 drafts, superflex). Allowing
  rebuild 3 gives 36 percent. Holding all rookie picks until the lineup is full
  gives 1 percent, but then no team can take the 1.01 before about round 10,
  which is wrong. With the proposed rule the 1.01 still goes at about pick 46.

### D2. Balanced teams take too many rookie picks
- Where: lib/mock-draft/cpu-weights.ts line 25, used in cpu.ts line 246.
- Wrong: 4.93 and 5.12 of 20 picks, against 5.9 for rebuild, so the two plans look
  alike. Sensible number: 3 to 4. There are 48 rookie picks for 12 teams, so 4 is
  an even share. Balanced should sit there, rebuild at 5 to 6, win now at 1 to 2.
- Cause: win now passes on them at 70 percent value, so the other teams split
  nearly all 48. In a room of only balanced teams the average is already 4.0.
- Fix: a share per plan. 0.2 (4 of 20) for balanced, 0.3 for the others. D1 alone
  leaves balanced at 4.64 and 4.85, so the limit is needed. TAKEOVER_CPU_PLAN is
  balanced, so timeout picks for a person get the lower limit too.
- Side effect: about 4 of the 48 rookie picks go undrafted instead of 2.
- Optional: winNow.rookiePickMultiplier 0.85 moves win now from 0.2 to 0.8
  (superflex) by itself. Plan 12.17 sets 0.7 with the owner's approval, so that
  needs the owner. D1 and D2 already bring win now to 0.9 and 1.3.

### D3. Win now reaches, because the reach penalty never applies early
- Where: cpu.ts line 362, and maxReachTierBreak in kinds/dynasty-startup.ts.
- Wrong: on the live boards tier 1 runs from rank 1 to 114. The penalty needs a
  drop of two tiers below the best player left at the position, so it is 0 for
  every top 114 player. Nothing then offsets win now's 0.25 production weight.
  The builder's run has Prescott (rank 36) at 15 to 18 and McCaffrey (49) at 31.
  In the superflex draft I read by name McCaffrey went at 28.
- Would a real drafter object: yes to a full round or more on a 33 year old
  quarterback. Half a round early is what a win now team does.
- Worse in one case: an owner may set every team to Win now (plan 12.17). 20 live
  drafts, superflex, rookies off: 4.6 such reaches per draft and drift median 8.4,
  p90 23.8, worst 33.8, all outside the test's bounds of 6, 16 and 30. See T2.
- Fix: before the draw (cpu.ts line 407), drop any player whose value score is
  under 80 percent of the best lineup-filling candidate's (or of the best
  candidate once the lineup is full). All win now after the fix: 0.1 reaches,
  drift 5.2, 17.5, 26.6. That p90 is still a little over 16.
- Alternative: winNow.production 0.15 gives 0.30 reaches in superflex, but plan
  12.17 sets 0.25 with the owner's approval. The 80 percent rule keeps it.

### T1. A broken "lineup first" rule passes the simulation
- Where: simulation.test.ts lines 110 to 120.
- I ran the file against broken copies of the engine. These pass all 32 tests:
  need weight 0, need weight -0.3 (avoids starters), no value override, no
  superflex QB nudge, no variety, every plan ignored, rookie pick hold off,
  rebuild rookie value 3. The forced deadline rescues every lineup, so the test
  proves only that rule. The unit tests (cpu, cpu-plans, cpu-weights) do catch
  every one of them, which is why this is medium. No whole-draft test guards the
  owner's requirement.
- Fix: assert how soon lineups fill, not only the latest round. With rookie picks
  off, at least 85 percent of teams full by lineup size + 1. Measured on the made
  up pool, 20 drafts: 97 percent superflex and 92.5 percent 1QB now, 37 and 26
  percent with need 0. After D1, also assert with rookie picks on that at most 25
  percent are full only at the deadline (measured 4 and 11 percent).

### T2. Only mix rooms are simulated
- Where: simulation.test.ts line 83.
- Failure case: the all win now room in D3 passes nothing the test asks for on
  drift, and no test shows it.
- Fix: run the rule checks with all 12 seats on each plan. For drift, use a
  separate, measured bound for one-plan rooms.

### T3. The rules are read from the code under test
- Where: simulation.test.ts lines 110, 111, 124 and 137.
- Wrong: the deadline, position limits, rookie limit and run limit are imported.
  Setting LINEUP_GRACE_ROUNDS to 8, the run limit to 10, or the QB and TE limits
  to 9 passes all 32 tests, though plan 9.4 says "plus three" and 9.3 says 3, 4
  and 4.
- Fix: write the plan's numbers in the test: 3 rounds, 3 QBs in 1QB, 4 in
  superflex, 4 TEs, half the roster, 3 in a row, and the rookie limits.

## Low

### D4. 1QB teams take a second quarterback while a FLEX is open
- Where: cpu.ts lines 401 to 404.
- With rookie picks off, 28 percent of 1QB teams (134 of 480) have two
  quarterbacks by round 9. Example with them on: Mahomes at 68, then Lawrence at
  77. A real 1QB drafter waits, though the owner did ask for value when a player
  falls.
- Fix, optional: outside superflex, do not allow a quarterback who would sit while
  a starting spot is open. That takes it to 0, but quarterbacks slide: worst drift
  goes from 21.6 to 33.0 alone, or 26.6 with D3. My pick is to leave it.

### T4. "Superflex takes at least 2 quarterbacks" is not checked
- Setting MIN_QB_SUPERFLEX to 0 passes the simulation. The unit tests catch it.
- Fix: in problemsIn, a superflex team with under 2 quarterbacks after 20 or more
  rounds is a problem.

### T5. The upper bounds are loose
- Where: lines 42 to 50. Median 6 against 3.3 to 4.3 measured, p90 16 against 11.7
  at most, worst 30 against 22.7. About 1.3 to 1.8 times the measured numbers.
- Fix: median 5 and p90 14 leave room. Set them after D1 to D3, from a new full
  run. Keep 7 to 13 for quarterbacks.

### T6. The full run that set the bounds did not use them
- The build report says the 500 draft run used looser placeholder bounds. Its
  numbers sit inside the final ones, but the final file has not run in full mode.
- Fix: one MOCK_DRAFT_SIM_FULL=1 run after the drafter changes, about 7 minutes.

### T7. The room size tests play very few drafts
- Where: lines 170 to 189. 10 and 30 rounds run one draft per combination and only
  at 10 and 16 teams, so a rule broken in 1 draft of 20 would be missed.
- Fix: 3 drafts per combination.

### T8. The TE premium formats prove little
- Where: lines 52 to 57. The made up pool has no TE premium values, as the header
  says. Turning the TE nudge off passes the simulation (the unit tests catch it).
- Fix: assert that TE premium drafts take at least as many tight ends in the first
  6 rounds as plain ones, once measured.

## The builder's other flags, judged

- 4 quarterbacks on 39 percent of superflex teams: not wrong. The fourth comes at a
  median of round 17 and the third at 14. About 38 quarterbacks a draft is normal
  for superflex. A limit of 3 changes nothing else. Leave it.
- 3 quarterbacks on 44 percent of 1QB teams: not wrong. The third comes at a median
  of round 17, a bench stash. A limit of 2 is safe but not needed.
- Late FLEX: wrong, caused by rookie picks (D1).

## Asked, with no finding

- Stable: every seed comes from a fixed room id, so the default run gives the same
  result each time. No flakiness from seeds. Time limits are 60 seconds a test.
- The determinism test compares whole pick rows in order, and swapping the seeded
  draw for Math.random fails it. Breaking the deadline rule or the position limits
  fails 25 and 21 tests.

## Checks

- npx eslint lib/mock-draft/simulation.test.ts: clean.
- npx vitest run lib/mock-draft/simulation.test.ts: 32 pass, 11 seconds.
- 18 broken engine copies plus an unbroken control, in the scratchpad only.
- Not run: the 500 draft mode.

## Waiting for the owner

- Nothing, unless the lead wants to change the win now numbers approved in plan
  12.17 (production 0.25, rookie pick value 0.7). The fixes above do not need it.
