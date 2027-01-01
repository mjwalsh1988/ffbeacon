# MD-T115 fix 4: required starters before they run out

## Result

Better, not perfect. No first starter now waits past round 13, and no team stacks two
spares while another team has nobody. In the replay of Room C teams 4 and
5 are fixed, team 10 is unchanged (first tight end in round 10) and team 7 is worse off
(round 6 before, round 10 now). The share of teams with a second tight end still missing
after round 10 did not improve in two tight end rooms.

## Cause

Replayed with the same room id, lineup, format and modes. The old code gave the rosters
of the real room. The cause below comes from reading the code, not from logged scores.

- The last call for a starter only added a small bonus, which value and production beat.
- It switched off once the good players were gone, so a team that missed them waited
  until the round 12 lineup deadline.
- Other teams took spare tight ends in the meantime.

## Changes

- lib/mock-draft/starter-need.ts: requiredStarters, runningOutOf and someTeamShort. A
  position is running out when the good players left are no more than the spots teams still
  have to fill, and at most half of the number the league starts. It is called sooner for a
  team with nobody at a position that starts two or more, and for the positions that
  superflex and TE premium pay more.
- lib/mock-draft/cpu.ts: such a player is picked ahead of a better one elsewhere if he is
  worth enough at that pick and is not a reach. The pick reason is "need". A spare
  quarterback or tight end past the first waits while any team is short of starters there.
- lib/mock-draft/cpu-worth.ts and roster-shape.ts: the seeded team taste now changes the
  roster shape. A strong taste means one more spare superflex quarterback, or one tight end
  more or fewer where the lineup starts one. One quarterback leagues always keep two.
- scripts/mock-draft-cpu-sim.ts: new starters part, and --lineup and --seats for replays.
- No rule names a lineup. There is no new profile field, because rooms freeze their numbers
  at the start. Rooms already in progress get the new rule from their next pick.
- No database change.

## Room C replay, first tight end

| Team | Before | Now |
| --- | --- | --- |
| 4, Rebuilder | TE17, round 12 | TE11, round 7 |
| 5, Competitor | TE28, round 12 | TE9, round 5 |
| 10, Balanced | TE14, round 10 | TE14, round 10 |
| 7, Balanced | TE9, round 6 | TE16, round 10 |

Teams 7 and 10 missed the run in rounds 5 to 7. TE14 was ranked 126, so taking him in
round 8 would have been a reach of more than two rounds.

## Required starters, 30 drafts a setup (360 teams), before to now

Mixed modes, 20 rounds. "Empty" is a team with any required spot open after round 10.

| Format and lineup | Empty after round 10 | Latest first TE | Worst best TE |
| --- | --- | --- | --- |
| 1QB TEP, usual | 3.6% to 0.0% | 12 to 10 | TE27 to TE16 |
| 1QB TEP, two TE | 48.6% to 52.8% | 12 to 12 | TE28 to TE21 |
| 1QB TEP, two QB | 30.3% to 29.7% | 13 to 10 | TE24 to TE15 |
| 1QB, usual | 1.4% to 0.6% | 12 to 11 | TE21 to TE16 |
| 1QB, two TE | 55.6% to 62.5% | 12 to 11 | TE27 to TE19 |
| 1QB, two QB | 28.1% to 29.4% | 12 to 11 | TE18 to TE17 |
| SF, usual | 5.0% to 2.5% | 12 to 10 | TE19 to TE12 |
| SF, two TE | 72.8% to 71.4% | 13 to 13 | TE27 to TE24 |
| SF, two QB | 1.1% to 0.0% | 12 to 10 | TE18 to TE12 |
| SF TEP, usual | 8.9% to 4.2% | 13 to 10 | TE20 to TE14 |
| SF TEP, two TE | 70.3% to 65.0% | 13 to 11 | TE27 to TE18 |
| SF TEP, two QB | 4.7% to 0.0% | 13 to 10 | TE21 to TE14 |

- The usual lineup already starts three receivers.
- Two TE rooms: the empty spot is nearly always the second tight end, filled in round 10.3
  to 11.1 on average. Teams with no tight end at all after round 10: 0.3% (1QB TEP), 1.7%
  (1QB), 3.3% (SF), 0.6% (SF TEP).
- All required spots are filled by round 7.8 to 9.0 on average in the usual lineup, 10.9 to
  11.6 with two TE, 8.9 to 9.9 with two QB. The latest single team was round 16 (SF, two TE).
- Two spares while a team had none: up to 12 before, 0 now in all 20 setups.

Smallest and largest count, usual lineup:

| Format | QB | RB | WR | TE |
| --- | --- | --- | --- | --- |
| 1QB TEP | 2 to 2 | 5 to 8 | 7 to 10 | 2 to 3 |
| 1QB | 2 to 2 | 5 to 9 | 7 to 10 | 1 to 3 |
| SF | 3 to 4 | 5 to 8 | 7 to 10 | 1 to 3 |
| SF TEP | 3 to 4 | 5 to 7 | 7 to 10 | 2 to 3 |

## No running back until round 8

A sane receiver-heavy build, and now rarer. Share of teams with none in seven rounds, usual
lineup: 1QB TEP 5.3% to 0.3%, 1QB 2.5% to 0.3%, SF 10.6% to 6.9%, SF TEP 12.8% to 10.0%.
In superflex it is mostly Rebuilders (18% and 24%), then Balanced (3% and 6%), and never a
Competitor. Every team still ends with at least 5 backs in that lineup.

## Small reaches

Left alone. Maye, Nabers and Golden went about one round early, per the browser report,
which is normal for people.

## Roster shapes

The bench rules had made teams too alike in some formats. Different shapes in a room of 12,
usual lineup: 1QB TEP 3.0 to 4.1, 1QB 5.2 to 5.5, SF 4.9 to 6.3, SF TEP 2.4 to 5.1.

## Earlier measures on the final code

- Checks, 15 drafts a setup, four formats, mixed and single mode rooms: 0.00 unforced
  reaches, and the three top players printed were always gone by pick 8.
- Shape, bench, lineups and injury, 8 drafts a setup, 1QB and SF TEP only. Every lineup was
  full. Age at 20 rounds without rookie picks: Competitor 28.1, Balanced 26.3, Rebuilder
  24.1 in 1QB. Projected points: 2236, 1933, 1579. Competitors took no long injuries.
- The fall and overlap parts were not run again.

## Checks

- npx tsc --noEmit -p . and the eslint command: clean.
- lib/mock-draft, app/admin/mock-draft, guard, naming and migration tests: 72 files, 1,419
  tests passed. No existing test was changed.
- New fixed-seed tests are in starter-need.test.ts and cpu-lineups.test.ts. They were not
  run against the old code, so it is not shown that each would have failed there.
- No browser check.
