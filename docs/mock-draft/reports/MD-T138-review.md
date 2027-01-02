# MD-T138 review: computer teams wait on quarterbacks and tight ends

Reviewed against the code, not the build report. Simulations ran on the real pool saved on 2027-01-01,
12 teams, 20 rounds, snake, modes dealt as a real room deals them, 200 drafts a setup unless a line says
otherwise. "Old" is the engine at commit 0c64217e. Tested fixes ran on a scratch copy. No project file
was changed.

There is no crash, rule break or security problem. Two behavior findings must be fixed before the owner
sees this: 1 and 2.

## High

### 1. The quarterback run is a herd, and it comes on time in every draft. MUST FIX

Where: lib/mock-draft/patience.ts:38 (RUN_FULL 2), :40 (RUN_PULL 0.6), :133 (joined), :142 (hold).

What is wrong: each quarterback taken lowers the patience of every later team, and nothing lowers the
pull again. Two picks past its trigger a team is fully in. The run feeds itself until the teams that
need one run out.

Measured, longest run of quarterbacks in a row in the first 10 rounds:

| Setup | 5 or more | 6 or more | 7 or more |
|---|---|---|---|
| SF old | 6.5% | 2.5% | 0.5% |
| SF now | 38% | 19% | 13.5% |
| SF TEP now | not noted | 17.5% | 9.5% |
| SF TEP, third round reversal, rookie picks, 15 rounds (80 drafts), old | 11.3% | 3.8% | 0% |
| The same, now | 35% | 21.3% | 16.3% |

- The last setup is the one the owner's own four finished rooms used.
- 7 or more quarterbacks inside 8 picks: 28.5 percent of SF drafts, 2 percent before. Runs of 9 and 10
  in a row happen.
- Round 4 is the heaviest quarterback round in 64 percent of SF drafts, with 6.3 taken on average. So
  the run is in the same place in most mocks. This is the sameness a person would notice.

Concrete case: about one SF draft in seven has 7 or more teams in a row take a quarterback, mostly in
round 4. People do run on quarterbacks, in bursts of 3 to 5, with someone passing for a back or a receiver.

Fix, tested. Three parts, all in patience.ts:
- RUN_PULL 0.4 and RUN_FULL 4, so a run draws teams in more slowly.
- A run that has gone on turns teams off. Count the latest picks in a row at the position (streak).
  turned = within((streak - 3 + 1) / 2). Use joined * (1 - turned) in hold, and multiply the returned
  share of a player who is no star by 1 - 0.25 * turned.
- A patience factor for the whole room, drawn once for each room and position, 0.7 to 1.3, multiplied
  into calm. Some rooms then run early and some late.

Results with all three, plus the changes in finding 2 (star share 0.85 in these runs):

| | SF now | SF fixed | SF TEP fixed |
|---|---|---|---|
| QBs in rounds 1 and 2 | 4.21 | 4.29 | 4.19 |
| drafts with 3 to 5 | 94% | 94.5% | 96.5% |
| 5 or more in a row | 38% | 6% | 3.5% |
| 6 or more in a row | 19% | 2.5% | 0.5% |
| 7 or more in 8 picks | 28.5% | 6% | 3% |
| QBs in round 4 | 6.3 | 4.4 | 4.5 |
| round 4 is the heaviest | 64% | 28% | 31% |
| second QB by round 8 | 75% | 75% | 74.4% |
| teams short of a full lineup | 0 | 0 | 0 |

Most runs are then 3 or 4 long (77 percent of SF drafts). It holds elsewhere: 10 teams SF none of 6 or more,
14 teams none, linear none, third round reversal with rookie picks none. One quarterback: QBs in rounds
1 and 2 stay at 1.0, none of 6 or more.

If a slightly longer run is wanted, STREAK 3 over 3 picks with 0.15 in place of 0.25, and RUN_SPREAD 2.5,
gives 5 or more in 11 percent and 6 or more in 2 percent.

Tested and not enough alone: FEAR 0.4 (6 or more still 17.5 percent). RUN_PULL 0.3 alone gives 8 percent
and RUN_PULL 0 gives 5 percent, but then no run draws anyone in.

Where the next tier lands now, SF: Purdy 21.3 mean (round 1 16 percent, round 2 51.5 percent), Maye 26.9
(round 2 27 percent), Lawrence 40.1, Mahomes 37.0 (round 2 11 percent). This fits the owner's "sometimes
Purdy or Maye further down in round 2". The fix leaves it: Purdy 21.9, Maye 26.9, Lawrence 40.8.

### 2. Bowers is still a top 3 pick in about one tight end premium draft in three, and otherwise piles up on one pick. MUST FIX

Where: lib/mock-draft/kinds/dynasty-startup.ts:51 (tePremiumStarShare 0.92), lib/mock-draft/cpu.ts:556
(the topFall wall), lib/mock-draft/cpu-modes/rebuilder.ts (youth and upside weights, topFall at :33).

Measured, 1000 drafts to pick 24:

| | first overall | top 3 | mean | latest |
|---|---|---|---|---|
| SF TEP old | 12.6% | 37.1% | 5.5 | 11 |
| SF TEP now | 9.8% | 30.0% | 6.1 | 11 |
| 1QB TEP old | 18.8% | 55.8% | 4.0 | 9 |
| 1QB TEP now | 11.5% | 35.7% | 5.5 | 9 |
| SF old | 4.5% | 18.6% | 8.9 | 14 |
| SF now | 7.6% | 28.0% | 7.0 | 15 |

Why the owner sees him first: it is the Rebuilder.
- With every team a Rebuilder he went first in 34 percent of SF TEP and 55 percent of TEP drafts before,
  and still goes first in 24 and 37 percent, top 3 in 65 and 75 percent. He is young with low points,
  and that mode pays for youth and upside.
- Balanced rooms now take him first under 1 percent of the time. Competitor rooms never do.
- In the owner's four finished rooms (SF TEP) he went 6, 3, 6 and 2, each time to a Rebuilder seat. He
  was never first there, so "almost always going first" most likely means the first name or two, or other rooms.

Second problem, the wall. A first round player must be taken once he is 0.4 rounds past his rank. That
is the same pick in every draft. He goes at exactly pick 9 in 36 percent of TEP drafts and pick 11 in
22 percent of SF TEP drafts, and in every draft of an all Competitor room. He can never reach round 2
there, which the owner said is fine now and then. Lowering the star share alone makes the pile up worse:
at 0.85 it is 52 percent at pick 9 and 39 percent at pick 11.

Fix, tested, 600 drafts. Do both:
- tePremiumStarShare 0.88.
- Spread the wall for each player in each room: topFall * teams * (0.6 + 1.4 * r), with r from
  textRandom(roomId + ":fall:" + entryId). That is 3 to 10 picks past his rank at 12 teams.

| | first overall | top 3 | round 1 | mean | latest | most at one pick |
|---|---|---|---|---|---|---|
| SF TEP, 0.88 and spread | 7.2% | 23.2% | 84.7% | 7.4 | 16 | 8% |
| TEP, 0.88 and spread | 9.5% | 29.2% | 92.7% | 6.5 | 14 | 12% |
| SF TEP, 0.85 and spread | 5.7% | 19.7% | 81.5% | 8.0 | 16 | 8% |
| TEP, 0.85 and spread | 8.7% | 24.2% | 90.7% | 7.1 | 14 | 13% |

0.88 is the pick because the owner asked for a slight mute. 0.85 is also inside the target if the owner
wants more. Do not go under 0.82 (round 1 pile up, mean 8.3). Tight ends in rounds 1 and 2 stay at 2.0
in both.

The whole package (finding 1 plus 0.88 and the spread) was also run over full 20 round drafts at 12 teams,
200 a format. SF TEP: 4.21 quarterbacks in rounds 1 and 2, 94.5 percent in 3 to 5, 6 or more in a row 0.5
percent, Bowers first 7.5, top 3 24.5, round 1 86, latest 16. TEP: first 10.5, top 3 30, round 1 91, latest 14.
No team short of a full lineup. The 10 and 14 team, linear and third round reversal runs in finding 1 used 0.85.

The spread also cuts players taken at the same spot in two drafts from about 2.45 to 2.2 of 24 in SF
and SF TEP, and from 2.76 to 2.09 in TEP.

The SF rise (7.6 percent first, 28 percent top 3) is acceptable. Fewer quarterbacks go ahead of him, he
ranks inside the first 12, and round 1 is 79 percent. The star share does not apply there, and no change
is needed.

Tested and not worth it: youth weight for the Rebuilder 0.25 to 0.18 with 0.88 adds under 1 point.

## Medium

### 3. The admin help and the build report say "up to 60 percent off". It can be all of it.

Where: lib/mock-draft/patience.ts:33 (PATIENCE_SPREAD 0.8) and :142, lib/mock-draft/cpu-modes/tuning.ts:78.

What is wrong: patience 0.6 times calm (0.2 to 1.8) reaches 1.08, held at 1. Measured on Jordan Love at
pick 13 for an average Balanced team over 4800 room and seat pairs: the worth kept has a median of 0.41,
49 percent of teams take more than 60 percent off, 10 percent keep 0.02 or less, and 8 percent keep nothing.

Concrete case: the owner sets patience to 0.6 expecting at most 60 percent off, and one team in 12 treats
a good quarterback as worth 0.

Fix: hold at most 0.9 (Math.min(0.9, ...) on line 142, not tested), and change the help to "0.6 takes
about 60 percent off one who is not a star, on average, while good ones should be left later. Each team
strays a lot from it. 0 never waits."

### 4. A room started before the deploy changes engine in the middle of the draft

Where: lib/mock-draft/server/choose-pick.ts:128, lib/mock-draft/cpu-weights.ts:207.

What is wrong: cpu-weights.ts:11 promises that a room keeps the weights it started with. A frozen object
from before has no patience, runTrigger, starLead or star share, so the merge fills in the new defaults
on top of its frozen old nudges (1.25 and 1.15). That mix was never measured.

Concrete case: a 12 team SF room is at pick 30 when the deploy lands. Its teams start to wait at pick 31.

When read, no room was in progress: four were complete and one was in the lobby with no weights. So this
is not a blocker today. Check again right before the push.

Fix: in choose-pick.ts, when room.cpu_weights has no starLead, use patience 0 in every mode and
tePremiumStarShare 1. Add one test with an old frozen object. If that is not done, push only while no
room is active.

### 5. A full quarterback lineup bunches in one later round (already there before MD-T138)

Where: lib/mock-draft/cpu.ts:661 (isSpare), which opens for every team once its lineup is full.

Measured: about 6 quarterbacks go in round 11 in SF and in round 10 in 1QB, old and new. In 1QB it is the
heaviest quarterback round in about 9 of 10 drafts.

Concrete case: every 1QB mock has half the league take a backup quarterback in round 10.

Fix, not tested: give each team its own number of extra rounds (0 to 3, from the room and the seat)
before the backup opens up. Not part of the owner's request, so this is a separate task.

### 6. Tests do not cover what this task changed most

Where: lib/mock-draft/early-rounds.test.ts:72 and :95, lib/mock-draft/patience.test.ts.

- "spread them out" looks at rounds 1 and 2 only. The round 4 herd passes it. Add: over 40 SF drafts,
  6 or more quarterbacks in a row in the first 10 rounds in at most 10 percent. Now it is about 19, and
  2.5 after the fix.
- The Bowers bound allows him first in 30 percent of drafts. The old engine measured 12.6 and 18.8, so
  the test passes on the behavior the owner complained about. Use at most 20 percent first, and at most
  45 percent in the top 3 for TEP. After the fix, also assert that no single pick holds more than 30 percent.
- The share that keeps him in round 1 (0.7) still fits the fix (0.85 and 0.93).
- Nothing tests third round reversal, linear, rookie picks or 10 and 14 teams for quarterback timing. I
  measured them and they are fine (see the numbers below), so one linear and one third round reversal case
  is enough.
- Nothing tests that the next pick distance in patience.ts:110 follows the draft order, or a room with an
  old frozen object (finding 4).

The tests are not flaky. Every draw comes from a fixed room id.

### 7. The full simulation fails one case. The bound is wrong, not the engine.

Where: lib/mock-draft/simulation.test.ts:386.

Rerun with MOCK_DRAFT_SIM_FULL=100: 1QB, every team on Competitor, fails with "expected 2 to be less than
or equal to 1". The other 9 rooms in that group pass.

The build report says two late young quarterbacks are left in some drafts. That is not right. Over 200
drafts I never saw more than one left in a draft. Across drafts it is one of two players: the QB20, rank
133, age 27.1 (24 drafts), or the QB22, rank 136, age 27.4 (2 drafts). The old engine left the same QB20
in 15 of 200. Twelve teams hold two each, 24 quarterbacks in all, in both engines, and every other mode
leaves none.

Fix: allow 2 names across drafts and assert at most 1 in any one draft, as the mix branch does with
leftOver at :382. Then run the full set once more.

## Low

### 8. Drafts share a few more of the first 24 names. Mild, and mostly not worth chasing.

Pairs of drafts that share 22 or more of the first 24, old to new, 200 drafts: SF 25 to 29 percent,
SF TEP 27 to 38, 1QB 51.5 to 56, TEP 47 to 59. But two drafts share only 0.1 to 0.3 more players on
average, they agree on the exact pick for the same 2.3 to 2.8 players, and picks 25 to 72 are unchanged
(41 of 48 shared). The cause is fewer quarterbacks competing for those 24 spots. The list of names is
close to the consensus first 24, as it is in real startups.

What a person would notice is the round 4 run and the fixed wall pick, and findings 1 and 2 fix both.
With both, SF goes to 25.4 percent, level with the old engine. SF TEP stays at 36.8 and TEP does not
improve, but the same player at the same pick drops (finding 2).

Tested: taste 0.28 for every mode takes TEP from 59 to 55 and 1QB from 56 to 53. PATIENCE_SPREAD 1 takes
SF to 24 but drops drafts with 3 to 5 quarterbacks to 82 percent. Neither is worth it.

### 9. A quarterback who falls 12 to 18 picks waits longer than a back or receiver

Where: lib/mock-draft/patience.ts:159, waitRounds 4.

I held a player off the board and put him back later, 40 drafts for each of 5 players. Purdy's tier, 18
picks past rank: the next team takes him 27 percent of the time, within 6 picks 84 percent, longest wait
21 picks. A back or receiver of that tier: 75 and 100 percent. At 24 picks it is 54 and 95 percent. The
star tier (Burrow, Williams) goes at once.

This follows the owner's "wait as long as possible" and the value rule still wins by two rounds. If a
faster rule is wanted, try waitRounds 3 (not tested). No change asked for.

### 10. The distance from rank bounds were loosened for a good reason, but hide a problem if they grow

Where: lib/mock-draft/simulation.test.ts:57, lib/mock-draft/cpu-human.test.ts:531 and :541.

The drift is the change that was asked for: mean drift of quarterbacks in the made up pool, mix, went from
3.6 to 10.7 picks in SF and 7.5 to 12.2 in 1QB, and tight ends 0 to 5.9 and 2.6 to 7.2. Backs and receivers
moved 2 to 3 picks sooner. The new bounds are within 1.2 times what I measured. Two are tight: rebuilder
worst, 27.5 measured against 33, and Competitor worst, 36.7 against 44. The own mind bounds (6.3 to 6 and
4 to 3.5) are small and explained.

Suggested: bound quarterbacks and tight ends apart from backs and receivers, so the old tight numbers
still guard the backs and receivers.

### 11. The star share ignores how big the premium is

Where: lib/mock-draft/patience.ts:102 uses the yes or no isTePremium. Every stored format pays 0.5 extra
for now, so nothing is wrong today. Scale it by the bonus if a format with a larger one is added.

### 12. Small items

- lib/mock-draft/gone-before.ts: the "gone by your next pick" marks were set on the old engine. They read
  rank and ADP only, so for quarterbacks in superflex they are now likely too early. The measuring script
  (scripts/mock-draft-reads-sim.ts) was not rerun by the build or by me. Rerun it after findings 1 and 2.
- scripts/mock-draft-cpu-sim.ts plays the early part in snake order only, so the owner's own room type
  (third round reversal) cannot be measured with it. Add an order option.
- lib/mock-draft/simulation.test.ts:53: the comment line runs far past the others. Wrap it.

## Checked and right

- Next pick distance is right for snake, third round reversal and linear: it uses nextPickNoForSeat with the
  room's draft order and skips picks already made.
- Rookie picks are left out of price math (playerPickNo) and get no patience. Timing with them on is 4.22
  quarterbacks in rounds 1 and 2, 95 percent inside 3 to 5.
- The second quarterback with a back in the superflex spot is owed, not spare (cpu.ts:394, :518, :610,
  :666). No SF team in any run was short of two quarterbacks.
- The queue comes first and patience never touches it. For a person who is out of time the order is queue,
  then the list they chose, then the computer drafter. Patience applies only in that last step, on
  Balanced. That fits plan item 22 and is the sane choice: the team should draft like the others.
- Patience turns off when the lineup must be filled (cpu.ts:494), so the deadline rule is safe.
- Missing keys in an admin override take defaults and validation ranges hold. The new admin fields show
  up under the right headings without a page change.
- Same room, same draft: every draw uses the room, seat, position or pick number.
- Speed: 1.1 ms a pick on average against 0.95, worst 20 to 50 ms in both engines.

## Numbers, rerun

The build report's numbers hold within sampling noise, apart from the claim in finding 7.

| | old | now |
|---|---|---|
| SF QBs in rounds 1 and 2 (1000 drafts now) | 9.43 | 4.29, 92% in 3 to 5 |
| SF TEP the same | 8.90 | 4.20, 95% in 3 to 5 |
| 1QB and 1QB TEP | 1.1, 1.1 | 1.0, 1.0 |
| TEs in rounds 1 and 2: SF, SF TEP, 1QB, TEP | 1.2, 2.0, 1.9, 2.3 | 1.8, 2.0, 1.9, 2.0 |
| SF, 10 teams | 7.1 (build report) | 3.46, 97.5% in 3 to 5 |
| SF, 14 teams | 11.9 (build report) | 5.54, 54% in 3 to 5 (28 picks) |
| SF third round reversal | not run | 4.19, 96% in 3 to 5 |
| SF linear | not run | 4.36, 89% in 3 to 5 |
| SF first QB, mean round | 2.0 (build report) | 3.2 |
| Top 150 left per draft: SF, 1QB, TEP | not noted, 0.48, 0.56 | 0.04, 0.52, 0.56 |

Nobody good goes undrafted because of this change. At 10 teams about 1.7 are left in both engines (200
picks, mostly ranks past 105). In the 15 round setup 5.1 are left in both, led by De'Von Achane, who is out
with a torn ACL.

## Checks run

- npx vitest run lib/mock-draft app/admin/mock-draft components/mock-draft: 160 files, 2746 tests, all pass.
- npm run typecheck: clean. npm run lint: clean.
- MOCK_DRAFT_SIM_FULL=100, "how the board falls": 19 pass, 1 fails (finding 7).
- Build not run, as asked. No browser check.
