# MD-T138 fix: answers to the review

Author: fix agent, 2027-01-02. Nothing was committed or pushed. Database access was two SELECT statements.

Three places differ from the lead's rulings. All are explained below: the run numbers (finding 1),
the best three players (finding 2), and the later backup round, which was left as it was (finding 5).

## What was done, by finding

1. Run is a herd. Fixed.
   - After 3 in a row teams let the run go by. Over the next 2 picks the run loses its pull, and a team
     takes up to 25 percent off one who is no star.
   - One patience factor for each room and position, 0.7 to 1.3. The room also takes the position up to
     1.5 rounds sooner or later, so the heavy round moves from draft to draft.
   - Different from the ruling: RUN_PULL is 0.2, not 0.4. Patience in each mode is 0.65, not 0.6. The pull
     of fear (good ones running out) is 0.4, not 0.7. With the ruled numbers round 4 was still the heaviest
     of the first 10 rounds in 46 to 55 percent of drafts. The reviewer's lower figure counted round 11,
     where the backups go, and that hid it. RUN_FULL is 4 as ruled.
   - Result: 6 or more in a row in 0.3 percent (SF) and 0.5 percent (SF TEP), from 19.3 and 22.5. Round 4
     is the heaviest of the first 10 in 34 percent (SF) and 38 percent (SF TEP), from 69 and 75. The target
     was under about a third, so SF is at the line and SF TEP is a little over it.
2. Bowers in tight end premium. Fixed.
   - tePremiumStarShare is 0.88. The longest fall of a first round player runs from 0.6 to 2 times topFall,
     by player and room.
   - Different from the ruling: the best three by FF Beacon rank vary from 0.6 to 1 only. With 2 times, a
     top 3 player fell past pick 8 in up to a third of cases in the made up pool, as far as pick 13. The
     existing test "never lets a healthy top 3 player past pick 8" caught it. That test is unchanged.
   - Others in round 1: average picks move by about half a pick. Gibbs is never later than pick 6, as
     before, and the share at one pick falls from 49 to 52 percent down to 27 to 32.
   - Bowers is still always inside the first 20 picks. In tight end premium his latest was pick 16 with 12
     teams and 17 with 14. In plain superflex it was 19 and 20, at the far end of a few drafts.
3. Patience cap. Fixed. A team holds back at most 90 percent. The help now says "on average" and "up to 90".
4. Room in progress. Fixed, see the next section.
5. Backup quarterbacks in round 11 (SF) and round 10 (1QB). Tried, then removed. About 6 still go there, as
   before MD-T138. Giving each team 0 to 3 extra rounds cut it to 2.6. But teams then passed on a spare
   worth far more than the player they took, and two existing tests failed. Protecting against that left
   4.4 in the round and broke the usual split of backs and receivers on the bench. Not small, so it is left.
6. Tests. Added, see below.
7. Full simulation bound. Changed as ruled: 2 names across drafts, at most 1 in any draft, reason in a comment.
8. Shared first 24 names. No change asked for. Numbers in the table.
9. A falling quarterback waits longer than a back. No change asked for, none made.
10. Distance from rank. Quarterbacks and tight ends now have their own bounds, and backs and receivers have
    tight ones again. Both were measured again over 100 drafts.
11. Star share ignores the size of the premium. Every stored format pays 0.5, so no change. Scale it if a
    format with a larger bonus is added.
12. Small items. The marks were measured and changed (below), the script has --order, the comment is wrapped.

## How a room that has started is told apart from admin settings

- start-room.ts writes the room's cpu_weights as every weight plus takeoverMode. Admin settings store only
  the changed numbers and never hold takeoverMode.
- frozenCpuWeights in cpu-weights.ts treats an object as an old room only when it has its own takeoverMode
  and has no starLead. starLead is a key every room frozen from now on has.
- An old room gets patience 0 in every mode, the old nudges (1.25 and 1.15), star share 1 and no fall
  spread. Its own stored numbers then go on top.
- Anything else (null, an empty object, an admin override, a new room) gets today's defaults.
- choose-pick.ts is the only reader of room.cpu_weights and calls it.
- Proof: 220 whole drafts with a real old frozen object give the same picks as the engine before this task
  (four 12 team formats with rookie picks, two 14 team formats with third round reversal). A test pins one
  whole 240 pick draft of the old engine.
- Production on 2027-01-02: no room was live or paused. Five were complete, one was in the lobby with no
  weights, and the admin settings hold no computer weights.

## "Gone by your next pick" marks

- "Likely gone" was right 85 percent of the time in SF on the old engine and 74 on the new one. For
  superflex quarterbacks it was 61 to 63.
- gone-before.ts has one new step, waits 0.3, added for a quarterback or tight end.
- Now: likely gone is right 84 (SF), 93 (1QB), 92 (1QB TEP) and 85 (SF TEP) percent in snake order, and
  79 to 93 over all orders. Superflex quarterbacks are at 73 and remain the least sure.
- "Should be there" stayed 73 to 76 percent, from 74 to 78.
- supply-level.ts and team-window.ts were measured again and not changed. draft-read.ts and pick-marks.ts
  hold no measured numbers.

## Numbers, 12 teams, 400 drafts a format

Before the task / first build / after the fixes.

| | SF | SF TEP | 1QB | 1QB TEP |
|---|---|---|---|---|
| QBs in rounds 1 and 2 | 9.40 / 4.32 / 4.29 | 8.89 / 4.20 / 4.18 | 1.09 / 0.99 / 1.00 | 1.09 / 1.00 / 1.00 |
| Drafts with 3 to 5 | 0 / 91.5 / 90.8% | 0 / 94.8 / 94.8% | n/a | n/a |
| 6 or more QBs in a row | 0.8 / 19.3 / 0.3% | 2.3 / 22.5 / 0.5% | 2.5 / 2.0 / 0.3% | 5.3 / 8.3 / 0.5% |
| 7 or more | 0.3 / 9.5 / 0% | 0.3 / 8.3 / 0% | 0.3 / 0.3 / 0% | 1.0 / 1.8 / 0% |
| Round 4 heaviest of the first 10 | 0 / 69 / 34% | 1 / 75 / 38% | round 10: 94 / 83 / 92% | round 10: 92 / 88 / 94% |
| First QB, round | 2.00 / 3.18 / 3.57 | 2.06 / 3.21 / 3.61 | 5.01 / 5.89 / 5.97 | 5.10 / 5.92 / 6.00 |
| Second QB, round | 5.56 / 6.33 / 6.53 | 5.66 / 6.40 / 6.57 | n/a | n/a |
| Teams short of two QBs | 0 / 0 / 0 | 0 / 0 / 0 | n/a | n/a |
| TEs in rounds 1 and 2 | 1.19 / 1.78 / 1.77 | 2.00 / 2.00 / 2.00 | 1.96 / 1.91 / 1.91 | 2.29 / 1.99 / 2.00 |
| Bowers first overall | 5.5 / 6.5 / 6.8% | 11.3 / 10.3 / 8.3% | 16.8 / 16.5 / 16.5% | 20.5 / 13.3 / 10.8% |
| Bowers top 3 | 20.5 / 25.5 / 26.0% | 36.3 / 33.5 / 27.8% | 47.5 / 46.8 / 46.8% | 55.3 / 38.0 / 30.8% |
| Bowers round 1 | 58.5 / 76.3 / 78.3% | 100 / 100 / 84.8% | 100 / 100 / 93.0% | 100 / 100 / 89.5% |
| Bowers latest pick | 14 / 15 / 19 | 11 / 11 / 16 | 11 / 11 / 16 | 9 / 9 / 14 |
| Bowers, most at one pick | n/a | 16 / 25 / 12% | n/a / n/a / 17% | 21 / 35 / 12% |
| Pairs sharing 22 of the first 24 | 26.4 / 28.9 / 27.9% | 28.3 / 38.2 / 35.8% | 50.7 / 53.1 / 54.3% | 46.5 / 56.1 / 56.6% |
| Same player at the same pick | 2.44 / 2.48 / 2.30 | 2.36 / 2.50 / 2.28 | 2.75 / 2.77 / 2.30 | 2.76 / 2.73 / 2.25 |
| Allen, mean pick | 2.9 / 3.6 / 3.6 | 2.8 / 3.8 / 3.8 | 15.9 / 16.0 / 16.3 | 16.7 / 16.4 / 16.2 |
| Burrow | 4.1 / 5.6 / 5.7 | 4.2 / 5.6 / 5.7 | 34.0 / 45.1 / 45.0 | 34.2 / 45.6 / 45.2 |
| Williams | 5.5 / 8.8 / 9.1 | 6.1 / 9.2 / 9.2 | 40.2 / 57.0 / 56.5 | 40.9 / 57.4 / 56.9 |
| Purdy | 9.5 / 21.0 / 21.5 | 10.0 / 21.3 / 22.1 | 46.0 / 59.4 / 61.4 | 47.6 / 60.9 / 62.1 |
| Maye | 13.8 / 26.5 / 26.8 | 15.4 / 27.0 / 27.1 | 41.4 / 50.0 / 50.9 | 42.4 / 50.8 / 51.1 |
| Lawrence | 23.5 / 39.6 / 41.4 | 25.0 / 39.7 / 41.7 | 73.4 / 87.8 / 87.3 | 73.4 / 86.5 / 86.5 |

Every team filled its lineup in every draft. Speed is about 1.3 ms a pick on average with other runs going
on beside it, and about 1.05 in a quieter run.

## Numbers, other rooms, 200 drafts each

| Room | QBs in rounds 1 and 2 | 3 to 5 | 6 or more in a row | Round 4 heaviest of 10 | Bowers first / round 1 / latest |
|---|---|---|---|---|---|
| SF, 10 teams | 7.11 / 3.53 / 3.60 | 1 / 98 / 96.5% | 18.5 / 6.0 / 1.0% | 41 / 37 / 20% | 0% / 76% / 17 |
| SF TEP, 10 teams | 6.70 / 3.42 / 3.44 | 14.5 / 98 / 99.5% | 20.5 / 3.5 / 0% | 39 / 35 / 26% | 11.5% / 80% / 14 |
| SF, 14 teams | 11.76 / 5.55 / 5.43 | 0 / 52.5 / 55.5% | 7.0 / 20.0 / 0.5% | 7 / 54 / 24% | 8.5% / 85% / 20 |
| SF TEP, 14 teams | 11.46 / 5.43 / 5.29 | 0 / 57 / 65% | 7.0 / 24.0 / 0% | 7 / 53 / 19% | 8.0% / 91.5% / 17 |
| SF, third round reversal | 9.37 / 4.28 / 4.32 | 0 / 91 / 89% | 1.0 / 21.0 / 1.0% | 1 / 67 / 39% | 7.0% / 80.5% / 19 |
| SF TEP, third round reversal | 8.80 / 4.16 / 4.17 | 0 / 95 / 95.5% | 1.0 / 17.0 / 0.5% | 0 / 71 / 43% | 8.5% / 87% / 16 |
| SF, linear | 9.60 / 4.33 / 4.41 | 0 / 92 / 90% | 2.5 / 13.5 / 0% | 0 / 65 / 30% | 7.0% / 80.5% / 18 |
| SF TEP, linear | 9.16 / 4.30 / 4.28 | 0 / 92 / 94.5% | 1.5 / 14.0 / 0.5% | 1 / 68 / 35% | 8.5% / 87% / 16 |
| SF, rookie picks | 9.37 / 4.29 / 4.32 | 0 / 91.5 / 89.5% | 0.5 / 23.0 / 0.5% | 0 / 71 / 36% | 7.0% / 80.5% / 19 |
| SF TEP, rookie picks | 8.80 / 4.16 / 4.18 | 0 / 94.5 / 95.5% | 2.5 / 17.0 / 0% | 1 / 74 / 42% | 8.5% / 87% / 16 |

Bowers is after the fixes only. With 14 teams there are 28 picks in two rounds, so 5 or 6 quarterbacks is
the same pace. 1QB at 10 and 14 teams: 0.84 and 1.00 quarterbacks in two rounds, no run of 6.

The third round reversal figures and SF TEP with rookie picks are over a third in round 4. I left it
there: the heavy round still differs from draft to draft, with round 6 next at 22 to 31 percent.

## Weights added or changed

All are in the admin page. Judging players, for every mode:
- tePremiumStarShare 0.88 (first build 0.92)
- runPull 0.2 (new), how much a run draws teams in
- runTurnsAt 3 (new), picks in a row before teams let a run go by
- roomPatienceSpread 0.3 (new), how much patience differs between rooms
- topFallSpread 1 (new), how much a first round player's longest fall differs

Each mode: patience 0.65 (first build 0.6).

Named constants with comments in patience.ts: RUN_FULL 4, TURN_OVER 2, TURN_OFF 0.25, MOST_HELD 0.9,
FEAR 0.4, ROOM_ROUNDS 5. In cpu.ts: TOP_FALL_RANGE 0.6 to 2, TOP_FEW 3. In gone-before.ts: waits 0.3.

## Tests

- early-rounds.test.ts: run length, heaviest round and the 3 to 5 share in SF and SF TEP snake, SF linear
  and SF TEP third round reversal. Bowers at most 20 percent first, 45 percent top 3 and 30 percent at any
  one pick, and never pinned to round 1. More early tight ends in tight end premium. The pinned old draft.
- I ran this file with the old numbers in place: 13 of its then 19 tests fail, both Bowers cases and all
  four run cases among them. I did not run it on the first build. The run bound of 10 percent is far under
  the 19 to 23 measured there.
- patience.test.ts: the turn of a run, the 90 percent cap, draft order, and the room factor.
- cpu-weights.test.ts and the new server/choose-pick.test.ts: old room, new room, admin settings.
- Changed to fit, with the reason in a comment: the last call rule test now sets patience 0, as the head
  start tests do. The review text test accepts "tied for". The synthetic tight end premium test allows a
  tie in a short run, because the made up values hold no premium. The real value test above covers it.

## Files touched

- lib/mock-draft: patience.ts, patience.test.ts, cpu.ts, cpu-weights.ts, cpu-weights.test.ts, types.ts,
  gone-before.ts, gone-before.test.ts, early-rounds.test.ts, simulation.test.ts, cpu-rules.test.ts,
  draft-results.test.ts
- lib/mock-draft/cpu-modes: balanced.ts, competitor.ts, rebuilder.ts, tuning.ts, types.ts,
  first-numbers-fixture.ts
- lib/mock-draft/kinds/dynasty-startup.ts
- lib/mock-draft/server: choose-pick.ts, choose-pick.test.ts (new)
- data/mock-draft/frozen-weights-before-patience.json (new)
- scripts: mock-draft-cpu-sim.ts, mock-draft-reads-sim.ts
- docs/mock-draft/mock-draft-plan.md, item 39 only

## Checks

- vitest on lib/mock-draft, app/admin/mock-draft and components/mock-draft: 161 files, 2766 tests pass.
- Full simulation with MOCK_DRAFT_SIM_FULL=100: 58 of 58 pass.
- npm run typecheck and npm run lint: clean.
- Not run, as told: the build and the whole test suite.

## Not verified, and follow-ups

- Nothing was looked at in a browser.
- 1QB TEP was not measured at 10 and 14 teams. There is no player file for it.
- All measurements use computer teams only. The marks were not measured with people in the room.
- Follow-up if wanted: the backup quarterback round (finding 5).
- Check again right before the push that no room is live. The switch is safe either way.
