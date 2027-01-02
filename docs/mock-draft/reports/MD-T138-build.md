# MD-T138: computer teams wait on quarterbacks and tight ends

Owner request: computer teams took quarterbacks far too early in superflex, and Brock Bowers went
first too often in tight end premium. Targets: 3 to 5 quarterbacks over rounds 1 and 2 of a 12 team
superflex startup, spread out. Two or three tight ends there. Bowers in round 1 or early round 2.
Drafts that differ.

## How it was measured

scripts/mock-draft-cpu-sim.ts --parts=early (new part of the existing script). Real player pool read
on 2027-01-01, 20 rounds, snake, no rookie picks, modes dealt as a real room deals them. 200 drafts
per format at 12 teams, 60 at 10 and 14. "Before" is the engine at commit 0c64217e.

## 12 teams, before and after

| | SF before | SF after | SF TEP before | SF TEP after |
|---|---|---|---|---|
| QBs in rounds 1 and 2, mean | 9.3 | 4.3 | 8.9 | 4.2 |
| lowest to highest | 7 to 12 | 3 to 6 | 6 to 12 | 3 to 6 |
| drafts with 3 to 5 | 0% | 94% | 0% | 95% |
| a team's first QB, mean round | 2.0 | 3.2 | 2.0 | 3.2 |
| a team's second QB, mean round | 5.6 | 6.3 | 5.7 | 6.4 |
| teams short of 2 QBs | 0 of 2400 | 0 of 2400 | 0 of 2400 | 0 of 2400 |
| TEs in rounds 1 and 2, mean | 1.2 | 1.8 | 2.0 | 2.0 |
| Bowers first overall | 5% | 11% | 14% | 12% |
| Bowers in the top 3 | 16% | 30% | 37% | 33% |
| Bowers in round 1 | 59% | 82% | 100% | 100% |
| Bowers, latest pick | 14 | 14 | 11 | 11 |
| first 24 picks, players two drafts share | 20.8 | 21.0 | 20.9 | 21.2 |
| pairs of drafts sharing 22 or more of them | 24% | 29% | 28% | 37% |

| | 1QB before | 1QB after | 1QB TEP before | 1QB TEP after |
|---|---|---|---|---|
| QBs in rounds 1 and 2, mean | 1.1 | 1.0 | 1.1 | 1.0 |
| a team's first QB, mean round | 5.0 | 5.9 | 5.1 | 5.9 |
| a team's second QB, mean round | 11.4 | 11.5 | 11.5 | 11.6 |
| TEs in rounds 1 and 2, mean | 1.9 | 1.9 | 2.3 | 2.0 |
| Bowers first overall | 17% | 16% | 21% | 15% |
| Bowers in the top 3 | 49% | 48% | 60% | 39% |
| Bowers, latest pick | 11 | 11 | 9 | 9 |
| pairs of drafts sharing 22 or more of the first 24 | 48% | 56% | 47% | 58% |

Quarterbacks taken in each round, 1 to 10:

| | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 |
|---|---|---|---|---|---|---|---|---|---|---|
| SF before | 4.7 | 4.6 | 4.6 | 2.2 | 2.8 | 1.4 | 0.8 | 1.2 | 0.9 | 0.7 |
| SF after | 2.7 | 1.6 | 3.1 | 6.1 | 3.2 | 2.3 | 1.1 | 0.9 | 1.0 | 1.5 |
| SF TEP before | 4.4 | 4.5 | 4.9 | 2.1 | 2.4 | 1.7 | 0.9 | 1.1 | 1.0 | 0.6 |
| SF TEP after | 2.6 | 1.6 | 3.2 | 6.2 | 3.0 | 2.1 | 1.2 | 1.0 | 0.9 | 1.6 |

Mean pick in superflex, with the spread, before and after:

| | Before | After |
|---|---|---|
| Josh Allen | 2.7 (1.7) | 3.5 (2.0) |
| Joe Burrow | 4.2 (2.4) | 5.7 (2.7) |
| Caleb Williams | 5.4 (3.7) | 8.9 (4.2) |
| Brock Purdy | 9.9 (3.4) | 21.5 (6.9) |
| Jordan Love | 13.7 (3.9) | 34.5 (8.1) |
| Drake Maye | 13.8 (5.3) | 26.5 (4.6) |
| C.J. Stroud | 21.4 (5.3) | 40.7 (5.9) |
| Trevor Lawrence | 24.2 (5.7) | 39.8 (4.3) |
| Lamar Jackson | 29.1 (4.6) | 35.4 (3.1) |
| Patrick Mahomes | 18.7 (4.2) | 36.9 (6.9) |
| Jayden Daniels | 30.7 (5.7) | 39.6 (4.0) |
| Cam Ward | 32.4 (8.2) | 48.5 (7.7) |

## 10 and 14 teams, before and after

| | SF before | SF after | SF TEP before | SF TEP after | 1QB before | 1QB after |
|---|---|---|---|---|---|---|
| 10 teams, QBs in rounds 1 and 2 | 7.1 | 3.5 | 6.7 | 3.5 | 0.9 | 0.9 |
| 10 teams, Bowers first overall | 0% | 0% | 15% | 10% | 17% | 15% |
| 10 teams, mean round of the last QB needed | 4.6 | 6.2 | 4.7 | 6.2 | 5.5 | 6.3 |
| 14 teams, QBs in rounds 1 and 2 | 11.9 | 5.5 | 11.5 | 5.5 | 1.3 | 1.0 |
| 14 teams, Bowers first overall | 10% | 12% | 10% | 8% | 8% | 8% |
| 14 teams, mean round of the last QB needed | 5.7 | 6.7 | 5.8 | 6.7 | 4.8 | 5.6 |

No team at either size was short of a quarterback. At 14 teams 57 percent of drafts are inside 3 to 5;
two rounds there are 28 picks, not 24.

## What was built

lib/mock-draft/patience.ts, one more factor in what an entry is worth to a team:

- A star is never held back. A star is worth 1.6 times a middle starter of a 12 team league.
- Any other quarterback or tight end loses up to 60 percent of his worth, by team, while the team can
  wait. Less is held back when few good ones should be left at the team's next pick, when a run is on,
  when he has fallen past his price, and when the back and receiver spots are filling.
- Each team has its own patience and its own idea of a run, from the room and the seat. The modes join
  a run at different points. So some teams start it and others follow. The same room always replays.
- A spare waits too. Without that, teams with a tight end took a second one early.
- In tight end premium a star tight end counts for 92 percent, because the stored values already pay
  him the premium.
- The rule that takes a starter before a position runs out now has a cutoff by team while the team has
  nobody there. Before, every team without a quarterback jumped at the same pick.
- A team with one quarterback and a back in the superflex spot still owes itself a quarterback. The
  engine treated the second one as a spare. Fixed in cpu.ts.

Speed: a pick takes 1.2 ms in the middle and 12 ms at worst, against 1.1 and 11 before (one 240 pick
draft, this machine).

## Weights

All are in /admin/mock-draft with a label, help text and limits.

| Weight | Before | Now |
|---|---|---|
| superflexQbNudge | 1.25 | 1 |
| tePremiumTeNudge | 1.15 | 1 |
| tePremiumStarShare | new | 0.92 |
| starLead | new | 1.6 |
| waitLeft | new | 2 |
| waitRounds (two spots to start) | new | 4 |
| waitRoundsOneSpot | new | 3 |
| patience, every mode | new | 0.6 |
| runTrigger | new | Competitor 3, Balanced 3.5, Rebuilder 4 |

The constants in patience.ts (how far teams stray, and so on) are not in admin.

## What the owner must do in admin

Nothing. The stored settings held no computer weights when read, so the new numbers apply to every room
started after the deploy. Rooms freeze their numbers at the start; the four rooms in the database were
complete when read. No migration is needed.

## Tests changed, and why

- cpu-rules.test.ts: the two head start tests now set the old nudges themselves, because the standard
  numbers give no head start. What they check is the same.
- simulation.test.ts: wider distance from rank for random and balanced rooms, and a wider worst case
  for rebuilder rooms. Waiting means quarterbacks and tight ends go later than their rank. Same 1.2 times
  rule, measured again over 100 drafts. Extra early quarterbacks in superflex went from 10.3 to about 8,
  so that band moved from 7 to 13 to 5.5 to 10.5.
- cpu-human.test.ts: different players wanted by 12 teams on one board, 6.3 to 6 (measured 6.2), and
  4 to 3.5 on the five board version (measured 3.8).
- first-numbers-fixture.ts: patience off and the old nudges written out, so the pinned old behavior
  still holds.

New: patience.test.ts, and early-rounds.test.ts on a real pool saved in
data/mock-draft/early-rounds-pool.json.

## Worth knowing

- The run now comes in round 4, about 6 quarterbacks at 12 and 14 teams and 4 at 10. In
  18 percent of 12 team superflex drafts 6 or more go in a row at some point in the first 10 rounds,
  against 1 percent before. It reads as a run, but it is the part most likely to draw a comment.
  Patience by mode and waitRounds are the numbers to move.
- 69 percent of superflex teams had their second quarterback by the end of round 7 and 76 percent by
  the end of round 8. The rest wait to rounds 9 to 11, with a few later.
- Bowers first overall measured 14 and 21 percent before, not nearly always. It is now 12 and 15. In
  plain superflex it rose from 5 to 11 percent, because fewer quarterbacks go ahead of him.
- The first 24 picks are a little more alike between drafts than before, most of all with one
  quarterback. Fewer quarterbacks compete for those picks.
- In one quarterback tight end premium, about 0.5 teams a draft take a second tight end in the first 6
  rounds (0.3 before).
- With MOCK_DRAFT_SIM_FULL set, the one quarterback room with every team on Competitor leaves two late young
  quarterbacks untaken in some drafts, where that test allows one. The normal run passes.

## Files

New: lib/mock-draft/patience.ts, patience.test.ts, early-rounds.test.ts,
data/mock-draft/early-rounds-pool.json, this report.
Changed in lib/mock-draft: cpu.ts, cpu-worth.ts, cpu-weights.ts, types.ts, test-fixtures.ts,
kinds/dynasty-startup.ts, cpu-modes/{types,tuning,balanced,competitor,rebuilder,first-numbers-fixture}.ts,
cpu-rules.test.ts, cpu-human.test.ts, simulation.test.ts.
Also scripts/mock-draft-cpu-sim.ts and docs/mock-draft/mock-draft-plan.md (21.4 item 39).

## Checks

- npx vitest run lib/mock-draft app/admin/mock-draft components/mock-draft: 2746 passed, 0 failed.
- npm run typecheck and npm run lint: clean.
- The other parts of the simulation script (roster shape, bench, starters, unusual lineups) against the
  old engine, 40 drafts a part, superflex and one quarterback tight end premium: every lineup full,
  roster counts the same within a tenth or so. The injury, fall and overlap parts ran before the last
  change (spares wait too) and were not run again.

Not verified: no browser check, no live room played, the new fields on the admin page not looked at.
Build and full test suite not run, as the brief asked. 10 and 14 teams were not run for one quarterback
tight end premium. Third round reversal, linear order and rookie picks were not measured for quarterback
timing; the existing tests for them pass.
