# MD-T115 audit: how the computer drafts

Audit only. No project code changed, no database writes, no rooms created.
Covers plan 21.4 items 13 and 14.

## Short answer

- Every team fills its lineup, and a healthy bargain is taken almost at once. Those parts work.
- Injuries are ignored. No line of the engine reads the injury data that is already in the pool. Teams take 1.1 to 1.5 players listed IR, Out or PUP in their first 10 rounds with rookie picks off, and 0.8 to 1.1 with them on.
- Bench building is weak. The position maximum acts as the target: 25 round one quarterback drafts with rookie picks off end with 3 quarterbacks on every team and 4 tight ends on nearly every team. A rebuild team with rookie picks on ends with 2.5 running backs.
- The three modes do differ in a room of mixed modes. Win now is too mild, and balanced ends up with the most hurt players.
- A random mode per team, set by the owner per team, already exists and needs no migration. It is dealt unevenly.
- Modes are not modular. Adding one means editing the engine, types, settings, admin page, labels and two database checks.
- I built a prototype of the fixes in scratch and ran it on the same pools. Its numbers are given beside the live ones.

## How this was measured

- Pools: built with the project's own loaders (createPoolLoaders, the dynasty kind's buildPool, readPlayerInjuries) on 2026-12-31. 600 players and 48 rookie picks per format, 2026 projections from the sleeper source.
- Live engine: chooseCpuPick with default weights. The stored override is empty, so defaults are what a room uses.
- Main run: 960 drafts, 12 teams, snake. One quarterback and superflex, 20 and 25 rounds, rookie picks on and off, four rooms (all win now, all balanced, all rebuild, four teams of each), 30 drafts per combination.
- Extra run: 240 mixed drafts in the two tight end premium formats. Same pattern of results.
- "Projected points" is the best lineup by 2026 season projected points, the same data behind the engine's production figure. "Points per game" is the same lineup by the pool's stored points per game, a second check that does not use projections.
- "Out" means status IR, Out or PUP. "Severe" is my label for an out player whose body part contains ACL, Achilles, patellar, Lisfranc, spine or neck.

## 1. How a pick is chosen today

Code: lib/mock-draft/cpu.ts, cpu-plans.ts, cpu-weights.ts; defaults in kinds/dynasty-startup.ts.

Order of decisions:
1. A person's queue, then their chosen ranking (choose-pick.ts). Computer teams skip this.
2. Remove what the team may not take: position maximums (QB 3 or 4 in superflex, TE 4, any position half the rounds), rookie pick limits, kickers and defenses before the last 2 rounds.
3. If the lineup must be finished now (its size plus 3 rounds, or picks have run out), only starters are considered. A superflex team is also made to reach 2 quarterbacks.
4. Consider the 30 best players left by FF Beacon rank, plus the next rookie pick.
5. Score each:
   - While a starting spot is open: 0.55 value + 0.30 need + 0.10 production - 0.15 reach.
   - Lineup full: 0.80 value + 0.10 production + 0.10 depth - 0.15 reach.
   - Value is the share of the best value on the board. Need is 1.0 for an open spot, 0.7 for a flex, 0.25 for the bench. It is raised 1.25 times for a superflex quarterback and 1.15 times for a premium tight end.
   - Production is a percentile among the 30, from points above replacement.
6. If a bench player is worth 12 percent more than the best starter option, take him.
7. Drop anyone under 80 percent of the best option's value (85 for win now).
8. Draw from the top three at 70, 20 and 10.

What a mode changes:
- Win now: production weight 0.25. Older players (28, or 26 for RB) worth 7.5 percent more. Rookie picks at 70 percent.
- Rebuild: adds 0.20 youth. Older players worth 15 percent less. Rookie picks at 120 percent. May hold 2 rookie picks before the lineup is full, not 1.
- Balanced: the base numbers. Rookie picks stop at 20 percent of rounds, 30 for the other two.

Randomness: only the draw in step 8, and which mode a random team gets. Both are seeded from the room, so a room replays exactly.

Ignored although the pool holds it: injury status, body part, injury level, games missed, ADP, points per game, beat rate, bye or NFL team, and whether a player is a rookie. Not in the pool at all: upside, depth chart role, contract.

Wrong wording: the admin help says production is "last season's scoring". It is the season's projected points above replacement (draft_value_targets).

## 2. Roster results

### Mixed rooms, live engine (average, then lowest to highest)

One quarterback, 20 rounds, no rookie picks:
- Win now: QB 2.9 (1-3), RB 6.5 (5-9), WR 7.4 (5-9), TE 3.2 (1-4)
- Balanced: QB 2.7 (1-3), RB 6.5 (5-9), WR 8.0 (6-10), TE 2.8 (1-4)
- Rebuild: QB 2.8 (2-3), RB 4.1 (3-7), WR 9.7 (8-10), TE 3.4 (2-4)

One quarterback, 20 rounds, rookie picks on:
- Win now: QB 2.9, RB 6.4 (5-9), WR 7.4, TE 2.6, rookie picks 0.7 (0-3), first one about round 11
- Balanced: QB 2.2, RB 5.0 (3-7), WR 6.8, TE 2.0 (1-4), rookie picks 4.0 (always 4), first about round 5
- Rebuild: QB 2.1, RB 2.5 (2-4), WR 6.9, TE 2.5, rookie picks 6.0 (always 6), first about round 5

One quarterback, 25 rounds, no rookie picks:
- All modes: QB 3.0 on every team, TE 4 on 95 to 100 percent of teams.

Superflex, 20 rounds, rookie picks on:
- Win now: QB 3.9 (3-4), RB 5.8 (3-9), WR 6.8, TE 2.5, rookie picks 1.0
- Balanced: QB 3.1 (2-4), RB 4.5 (2-7), WR 6.4, TE 2.0, rookie picks 3.9
- Rebuild: QB 2.5 (2-4), RB 2.4 (2-5), WR 6.6, TE 2.4, rookie picks 6.0

Superflex, 25 rounds, no rookie picks: QB 4 on every team, TE 4 on 85 to 97 percent.

### Can every team field a lineup

- Yes, 100 percent of teams in every combination, by round 13 at the latest.
- With players listed out removed, it falls to 61 percent for rebuild with rookie picks on in one quarterback, and 59 percent in superflex. Two running backs and no backup is the cause.

### Worst patterns

- 3 or fewer running backs: 97 percent of rebuild teams with rookie picks on (one quarterback, 20 rounds), 94 percent in superflex.
- 10 or more receivers: 70 percent of rebuild teams with rookie picks off, 20 rounds.
- A third quarterback in one quarterback leagues: 71 to 92 percent of teams at 20 rounds with rookie picks off.
- One tight end only: 24 percent of balanced teams with rookie picks on.
- Two or more out players in the first 10 rounds: 34 to 49 percent of teams in mixed one quarterback rooms with rookie picks off.
- Eleven running backs were seen at 25 rounds (win now).
- No team had zero tight ends. Kickers and defenses are off by default and were not simulated.

Worst simulated roster (all win now room, one quarterback): Josh Allen, Puka Nacua (IR), George Pickens, De'Von Achane (IR, ACL), Breece Hall, George Kittle, Saquon Barkley (IR), Tucker Kraft (IR), Khalil Shakir, Davante Adams (IR), then Worthy (Out), Reed (IR), Ferguson (IR), Willis (IR) and Aiyuk (Out). Ten out players on a team meant to win now.

### Against rank and ADP, first 120 picks

- Median distance from FF Beacon rank: 3 to 5 picks in mixed rooms, 8 when every team is rebuild. Furthest reach 29, furthest fall 40.
- Median distance from ADP: 19 to 28 picks. One reach in ten is 50 to 90 picks ahead of ADP. This is FF Beacon rank disagreeing with ADP, not randomness: the engine never reads ADP.

### Predictable or random

- The first pick was one of 2 to 5 players over 30 drafts, pick 50 one of 6 to 14.
- A top 100 player's pick varies by only 1.8 picks (standard deviation) in one mode rooms and 2.9 in mixed rooms. That is too predictable: a person who drafts twice learns where everyone goes.
- The same seat shares 2.3 of its first 10 players between two runs in one mode rooms, 1.0 in mixed rooms.

## 3. Injuries

Top 200, one quarterback: 34 players out now, 5 more at level 3, 30 more at level 2.

Average pick compared with FF Beacon rank, every team on one mode (positive means later):
- Out now: win now 6.7 later, balanced 5.0, rebuild 3.5
- Level 3, not out: win now 2.8 later, balanced 1.4 earlier, rebuild 3.4 later
- Level 2, not out: win now 1.9 earlier, balanced 1.2 earlier, rebuild 0.9 later
- Healthy: win now 0.9 earlier, balanced 0.8 earlier, rebuild 0.7 earlier

So a competitor lets an out player fall about 3 picks further than a rebuilder. That is not "much further". The small fall comes only from lower season projections, not from the injury. In superflex the figures are 7.0, 5.1 and 2.2.

Who drafts out players in mixed rooms: balanced 47 percent, rebuild 32, win now 22.

Examples, one quarterback (rank, ADP, then pick for win now, balanced, rebuild):
- Puka Nacua, IR, knee MCL, level 2: rank 10, ADP 6, picks 16, 16, 13
- De'Von Achane, IR, ACL: rank 30, ADP 13, picks 41, 40, 38
- Lamar Jackson, IR, thumb, level 2: rank 56, ADP 33, picks 67, 67, 89
- Jadarian Price, IR, ACL: rank 77, ADP 55, picks 93, 87, 75
- A.J. Brown, IR, hamstring, level 3: rank 90, ADP 34, picks 94, 102, 118
- Saquon Barkley, IR, neck: rank 91, ADP 26, picks 81, 90, 111
- Tucker Kraft, IR, MCL, level 2: rank 95, ADP 60, picks 87, 82, 81
- Tee Higgins, level 3, healthy: rank 27, ADP 52, picks 31, 25, 30
- Rashee Rice, level 3, healthy: rank 88, ADP 38, picks 80, 77, 78

Would a normal drafter do this? A win now drafter would not take an ACL tear in round 4, or Barkley on IR ahead of his rank. A rebuilder might take Achane near his price. A normal drafter would not mind level 2.

Limits of the data:
- Status is today's status. In late December a calf or hamstring listing says little about next season, while an ACL or Achilles tear does. The fix separates the two.
- The injury start date is empty for all 142 out players, so it cannot be used.
- FF Beacon value and ADP already include some of the injury. That is why the proposed discounts are partial.

## 4. Do the modes differ

Mixed rooms, one quarterback, 20 rounds, no rookie picks (win now, balanced, rebuild):
- Average age, first 10 rounds: 27.7, 26.6, 23.9
- Players under 24: 0.8, 2.5, 10.9
- Players 28 or older: 10.1, 3.8, 0.0
- Projected points: 2182, 1950, 1666
- Points per game: 140.9, 132.8, 117.2
- Rookie picks when on: 0.7, 4.0, 6.0

Superflex projected points: 2415, 2201, 1798.

Where they do not differ enough:
- Injuries: see section 3.
- When every team has the same mode, results are nearly identical. Age is 26.2, 26.1 and 25.7. A whole room wants the same players, so nobody gets them.
- Rookie pick counts are the limit, not a choice. Balanced takes exactly 4 and rebuild exactly 6 in 20 rounds.
- Nothing measures upside. Rebuild means "young" and nothing more.
- Win now still leans on dynasty value: 0.55 value against 0.25 production.

## 5. Value and overlap (plan 21.4 item 14)

### Grabbing a falling player

30 healthy players were each held off the board until 12 or 24 picks past both rank and ADP, 90 trials per case, mixed rooms.

- 12 picks past: the very next team takes him 72 percent of the time (87 in superflex). Longest wait 2 picks.
- 24 picks past: 94 percent (97 in superflex).
- Chance per turn at 12 past, one quarterback: win now 74, balanced 85, rebuild 72.
- Superflex: win now 94, balanced 89, rebuild 74.

So bargains are taken. Win now grabs them about as readily as the others, which is the opposite of "stays focused on production".

Players past their ADP but not past FF Beacon rank are not seen as bargains. Players with an ADP up to 100 go 10 picks after it on average, and one in ten goes about 50 after. Barkley (ADP 26, pick 81 to 111) is the clear case.

### Do teams chase the same players

Asked at six points of each draft what all 12 teams would take next from the same board:
- All balanced: 2.0 different first choices among 12 teams. Two teams share 72 percent of their top three.
- Random modes: 3.9 different first choices, 46 percent shared.

Modes help, but two teams on the same mode with the same needs have no taste of their own.

### How a mode is assigned today

- Per team, not one setting for the room. Column mock_draft_seats.cpu_plan, default 'mix', which means random. Every new team is therefore random already.
- The owner changes it per team in the lobby (PlanSelect in seat-row.tsx, setSeatPlan in server/seats.ts). The setup form has no control for it, and it is locked once the draft starts, in the server code and the database function.
- At the start, mock_draft_int_start writes resolved_cpu_plan on the seat. A team set by hand keeps its mode. A random one takes the seeded result. A team's chosen mode moves with it when seats are shuffled.
- It is fixed for the whole draft. The only functions that write it are the start, seat moves, a person taking the team, and the trigger for a person leaving. Undo, rewind, remove and owner pick changes do not touch it.
- After an undo the same team, pick number and board give the same player again. That is by design.
- A person who leaves mid-draft hands over a Balanced team, set in the trigger mock_draft_seats_forget_member. Keep this: the roster was not built to a mode.
- Shown to everyone as a tag: "Mix" in the lobby, then the actual mode on the board, team view and results. The clock band does not name it.
- No migration is needed for any of this.

Gaps:
- Random is an independent roll per team. With 11 computer teams, one mode gets 7 or more of them in 12 percent of rooms, and some mode gets 1 or none in 22 percent (20,000 rooms).
- The labels are "Win now", "Rebuild" and "Mix". The owner says competitor, rebuilder and random.
- run-again.ts carries no team modes.

## 6. Is a mode one profile

No. Every place that names a mode by hand:

- lib/mock-draft/types.ts: CPU_PLANS, ResolvedCpuPlan, winNow and rebuild inside CpuWeights
- lib/mock-draft/cpu-plans.ts: RESOLVED_PLANS, TAKEOVER_CPU_PLAN, and branches in planScoring, isAged and planValue. Win now reads rebuild.agedDiscount, so tuning rebuild changes win now.
- lib/mock-draft/cpu.ts: branches in rookiePickLimit (balanced, rebuild) and minShare (win_now)
- lib/mock-draft/cpu-weights.ts: five fields and ten rules named for a mode, plus GROUP_LABELS
- lib/mock-draft/kinds/dynasty-startup.ts: winNow and rebuild numbers
- app/admin/mock-draft/cpu-help.ts (PLAN_GROUPS, help text) and mock-draft-settings-manager.tsx (section wording)
- components/mock-draft/plan-tag.tsx (labels and looks), lobby/plan-select.tsx (order and meanings), computer-explainer.tsx (sentence)
- app/api/mock-draft/schemas.ts and server/seats.ts: through CPU_PLANS
- Database: checks on cpu_plan and resolved_cpu_plan, and the word 'balanced' in mock_draft_int_start and mock_draft_seats_forget_member
- Tests: cpu.test, cpu-plans.test, cpu-weights.test, simulation.test, plan-select.test, computer-explainer.test, seat-row.test, teams-view.test, board-view.test, grade-list.test, room-wiring.test, routes.test, snapshot-privacy.test
- Announcer lines and the setup form name no mode.

Could redraft, chopped or rookie modes be added with one file? Not today.

### Target shape

New folder lib/mock-draft/cpu-modes/: types.ts, index.ts (the registry), one file per mode, tuning.ts (admin overrides).

```ts
export interface CpuMode {
  slug: string;            // stored on the seat; never renamed
  label: string;           // "Competitor"
  meaning: string;         // one plain sentence for the lobby
  look: PlanTagLook;       // tag class key
  kinds: readonly DraftKindSlug[];   // which draft kinds offer it
  inRandomDeal: boolean;
  profile: CpuModeProfile;
}

export interface CpuModeProfile {
  /** Weights while starting spots are open, and once full. A 0 switches a signal off. */
  scoring: Record<"open" | "filled", Record<SignalId, number>>;
  availability: { severe: number; out: number; minor: number; highRisk: number; repeat: number };
  age: { from: number; fromRb: number; factor: number };   // factor 0.85 marks down, 1.075 marks up
  rookiePicks: { factor: number; maxShare: number; maxWhileOpen: number };
  fallBonus: number;
  marketShare: number;     // 0 = FF Beacon value only
  taste: number;
  minShareOfBest: number;
  roster: { floors: PositionTable; rbShare: number; surplusFactor: number };
}
```

- Signals live in cpu-signals.ts as a table: value, need, production, youth, depth, reach, and later bye, survival or rookie grade. Each is a pure function from 0 to 1. The engine sums weight times signal and never names a mode.
- DraftKind gains cpuModes (slugs in display order) and takeoverMode. The kind decides what is offered. PlanSelect, PlanExplainer, PlanTag, the API check and the explainer all read the registry.
- 'mix' stays the stored word for random. It is not a mode and has no profile.
- Position maximums stay on the kind (cpuProfile), because settings.ts accepts lineups on the strength of them.
- Admin tuning: stored as cpuWeights.modes.{slug}.{path}, only changed numbers, checked by one shared rule list. The admin page draws one section per registered mode.
- Stored settings: no migration. The live row holds an empty cpuWeights object. Still read the old paths once: winNow.* to modes.win_now, rebuild.* to modes.rebuild, and the two "Balanced", "WinNow" and "Rebuild" suffixed fields to their modes.
- Rooms: freeze every offered profile in mock_draft_rooms.cpu_weights at the start, as now. A frozen object without "modes" goes through the same reader, so a draft under way continues.
- One migration is needed before a FOURTH mode, not for this work: the two checks list three slugs, so a new slug is refused. Replace them with a pattern check, and have the start function and trigger take the takeover mode from the room. This drops two constraints, so the lead should schedule it. Doing it before launch makes later modes code only.

## 7. Prototype results

The prototype is a copy of cpu.ts with findings 1 to 5 below applied, except the limit on hurt players, on the same pools, 30 mixed drafts per setup. The live figures here come from the live engine rerun with the prototype's room ids, so they differ slightly from sections 2 and 4.

One quarterback, 20 rounds, live then prototype:
- Out players in the first 10 rounds: win now 1.27 to 0.17, balanced 1.59 to 0.88, rebuild 1.18 to 2.09
- Win now projected points 2192 to 2267, age 27.8 to 28.4
- Tight ends: win now 1-4 to always 3, balanced 1-4 to 2-3
- Rebuild running backs, rookie picks on: 2.5 to 4.0. Lineup still full without out players: 63 to 78 percent
- 12 picks past rank and ADP, chance per turn: win now 74 to 43, balanced 85 to 95, rebuild 72 to 77
- Different first choices among 12 teams on random modes: 3.9 to 5.5. Shared top three: 46 to 34 percent

Average fall of out players in one mode rooms, severe then other:
- Win now 58 and 44 picks, balanced 32 and 14, rebuild 14 and 7
- Achane goes at 103, 59 and 44. Nacua at 36, 17 and 10.

All lineups were complete in every setup.

Where the prototype is worse or no better:
- Rebuild teams collect the discounted hurt players (2.09 each, above). Finding 1 includes a limit for it, which I did not simulate.
- Rebuild projected points fall from 1646 to 1506.
- Bargains 12 picks past can wait longer: up to 4 picks in one quarterback, against 2 live. In superflex the next team takes them 72 percent of the time, down from 87, and rebuild's chance per turn falls from 74 to 64.
- Bargains 24 picks past go to the next team 84 percent of the time in one quarterback, down from 94, and 86 in superflex, down from 97. Win now passing on them is the main cause.
- At 25 rounds with rookie picks off, one quarterback teams still end with 3 quarterbacks and 3 or 4 tight ends. The surplus factor is too weak that late, or the maximums need lowering.

These weights come from two tuning rounds. Treat them as starting numbers.

I also tried mixing 30 percent ADP into value. Players then go 7.6 picks after ADP, not 11.4. But balanced teams take 1.28 out players early, not 0.88, because ADP last moved on 2026-12-01 and predates many injuries. Keep it as an input at 0 for launch.

## 8. Findings, in working order

Do finding 6 first if one agent does everything. The numbers below then go straight into the profiles.

### 1. HIGH: injuries are ignored

- Where: cpu.ts, worth of a candidate (lines 344 and 352) and the value override (line 396).
- Fix: new pure file lib/mock-draft/availability.ts.
  - injuryClass(entry): severe when status is IR, Out or PUP and the body part matches ACL, Achilles, patellar, Lisfranc, spine or neck. Out for any other IR, Out or PUP. Minor for Questionable or Doubtful. Reuse isMissedGameStatus from lib/injury-history/levels.ts.
  - Multiply the player's worth by the lower of the status factor and the history factor.
  - Win now: severe 0.60, out 0.82, minor 0.95, level 3 0.80, level 2 0.94.
  - Balanced: 0.72, 0.88, 0.98, 0.86, 0.97.
  - Rebuild: 0.86, 0.95, 1.00, 0.88, 0.98.
  - Use the adjusted worth for bestOnBoard, value, the override and the draw cut.
  - No team takes a third severe or out player in its first 10 rounds unless nothing else is allowed (not simulated).
- Neck is a judgment call: the data cannot tell a stinger from surgery. It decides how far Barkley falls.
- Tests: two equal players, one with an ACL, for each mode. Over 24 seeded drafts, a severe player ranked 20 to 60 goes at least 25 picks later in win now rooms than in rebuild rooms. Win now teams average under 0.5 out players in 10 rounds. test-fixtures.ts needs injuries on about 15 percent of its players; today it sets them all to null.

### 2. HIGH: benches are built to the maximum, and rebuild runs out of running backs

- Where: cpu.ts countAndLimit, the depth score (line 367) and picksToFinish.
- Fix, three parts:
  - Targets for player picks (rounds minus expected rookie picks): QB 2 (3 in superflex), TE 2, RB a share of the rest (win now 0.45, balanced 0.42, rebuild 0.35, at least 4), WR what remains. Worth is multiplied by 0.6 for each player at or past the target, compounding.
  - Floors by the end: QB 2 (3 in superflex), RB 4, WR 5, TE 2. When picks left are no more than what the floors still need plus 1, only those positions are considered. Extend picksToFinish so this and MIN_QB_SUPERFLEX become one rule, with the lineup still first.
  - Floors must shrink for short drafts or large lineups. The sum of floors may not exceed rounds minus the rookie pick limit. I tested 20 and 25 rounds only.
- Keep the maximums as the last guard.
- Tests: over 24 seeded drafts per mode with rookie picks on and off, no team under a floor, none over target plus 1 at QB or TE in 20 rounds. Run 10 to 30 rounds.

### 3. HIGH: win now is not a hard competitor

- Where: kinds/dynasty-startup.ts and planScoring.
- Fix: win now open weights value 0.35, need 0.30, production 0.40. Filled value 0.45, production 0.45. Lowest share of best value 0.60, not 0.85. No fall bonus. Rebuild: production 0, youth 0.25, lowest share 0.75. Balanced keeps its numbers.
- Tests: in mixed seeded rooms win now projects at least 12 percent above balanced, and balanced at least 12 percent above rebuild. Average ages at least 1.2 years apart each step.

### 4. MEDIUM: teams on one mode have no opinions of their own

- Where: cpu.ts, and seed.ts (roomRandom needs a "taste" purpose and a text key).
- Fix: multiply each player's worth by 1 plus or minus up to about 10 percent, usually within 4, seeded from room, seat and entry id, so it holds for the whole draft and survives an undo. Prototype: 1 + 0.06 * (r1 + r2 + r3 - 1.5) * 1.15. Keep the 70, 20, 10 draw.
- Pick the 30 candidates by this team's worth from the best 60 by rank, not by rank alone.
- Tests: same seat and player always give the same factor. Over 12 seeded drafts, 12 random teams name at least 4.5 different first choices on average.

### 5. MEDIUM: a falling player is not treated as a bargain by mode

- Fix: past = pick number minus the larger of rank and ADP (rank when there is no ADP). Worth times 1 + bonus * clamp((past - 4) / 12, 0, 1). Bonus 0.20 for balanced and rebuild, 0 for win now, none for severe or out players.
- Tests: hold a healthy top 60 player until 12 past. Over 60 seeded trials balanced takes him on at least 85 percent of its turns, win now on fewer, and rebuild on at least 60.

### 6. MEDIUM: modes are not modular

- Fix: section 6. Move code first with no behavior change, prove it, then change numbers.
- Tests: before the move, save the picks of six seeded drafts and compare them pick for pick after it. Then register a test-only mode and draft with it, with no engine change. A guard test fails if cpu.ts contains any mode slug.

### 7. MEDIUM: random modes are dealt unevenly

- Where: resolveRoomCpu in cpu-plans.ts. start-room.ts already passes every seat as random.
- Fix: deal, do not roll. Repeat the kind's modes to cover all seats, shuffle once with the room seed, hand out by seat. With 12 seats that is 4 of each. No migration. The start passes all seats because the database shuffles them afterward, so seats held by people or set by hand use up part of the deal. Computer teams are only guaranteed even when nearly every seat is random. A strict deal needs the start function changed.
- Tests: over 500 room ids, no mode has more than one seat more than another across all seats. Same room, same deal.

### 8. MEDIUM: names, setup and run it again

- Rename labels to Competitor, Balanced, Rebuilder and Random. Keep the stored words. Files: plan-tag.tsx, plan-select.tsx, computer-explainer.tsx, admin wording and their tests.
- Add one line to setup: "Each computer team gets a random mode. You can change any of them in the lobby."
- run-again.ts: carry each computer team's chosen mode by seat. Plan 21.4 item 8 says every setting carries.
- Add the mode tag to the clock band beside "Computer" (clock-band.tsx line 164).

### 9. LOW: wording and guards

- Admin help and labels: "last season's scoring" should read "projected points this season".
- Win now reads rebuild.agedDiscount. The per-mode age factor in section 6 ends this.
- Plan 12.16 still says the computer does not use injury level. The lead should mark it replaced by 21.4 item 13.
- simulation.test.ts DRIFT_BOUNDS will fail once findings 1 to 5 land. Measure again with MOCK_DRAFT_SIM_FULL. Exclude injured players from the drift check. Do not only widen the bounds.
- The database pattern check for a fourth mode, described in section 6.

### Keeping the statistical tests steady

- Fixed room ids, so results never vary between runs. A failure always means the code changed.
- Set each bound from a 500 draft run with about 20 percent room, and write the measured figure in a comment, as simulation.test.ts does now.
- Compare modes with each other in the same rooms, not with absolute numbers.
- Also run once per release on the live pool. The scratch scripts can become a script under scripts/.

## 9. Not verified

- No draft was played in a browser or through the server. The seat and undo facts come from the live function source and the code.
- Whether these picks match real people's drafts. I compared with ADP and rank, not with recorded rooms.
- 10, 14 and 16 teams, third round reversal, custom lineups, kickers and defenses, and rounds other than 20 and 25.
- The prototype in tight end premium formats, its speed, how much a player's pick now varies, and the limit on hurt players in finding 1.
- Upside. No upside figure is in the pool, so rebuild can only use age. Rookie pedigree or value trend would need a new loader.
- "Projected points" and the engine's production figure share a source, so that measure favors win now. Points per game agrees with it.

Scripts and raw output: C:\Users\mjwal\AppData\Local\Temp\claude\s\327477766575\scratchpad\cpu-audit (pools.ts, sim.ts, compare.ts, make-proto.mjs, profiles.ts, cpu-proto.ts, base.txt). A temp folder: copy anything the fix agent needs.
