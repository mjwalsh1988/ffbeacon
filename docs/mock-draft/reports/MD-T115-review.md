# MD-T115 review: the computer drafter, and Run it again

Findings only. No project code changed, no database writes, no rooms created.
Totals: 2 high, 8 medium, 10 low.

## Measured numbers

Live players read 2026-12-31, 12 teams unless said. Mode order is Competitor / Balanced / Rebuilder.

The fix report's numbers
- `npm run sim:mock-draft-cpu -- --drafts=30` in all four formats, 20 and 25 rounds, rookie picks on and off: every figure I compared matches the fix report's "now" figures. "Before" figures were not run again.
- Every lineup was full in every setup.
- `MOCK_DRAFT_SIM_FULL=60` on simulation.test.ts gives the same highs as its comment. It takes 3.5 minutes, so 500 drafts would take about 30.

Who the out players in the first 10 rounds are (20 mixed drafts, 80 teams a mode, no rookie picks)
- 1QB, per team: 0.44 / 0.79 / 0.95. Share aged 26 or more: 69 / 37 / 3 percent.
- Superflex, per team: 0.35 / 0.89 / 0.97. Share aged 26 or more: 57 / 66 / 8 percent.
- Rebuilder, 1QB: Drake Maye (24, ankle, rank 42) 19 times at pick 46. De'Von Achane (25, ACL, rank 30) 14 times at 62. Jadarian Price (23, ACL, rank 77) 13 times at 94. Puka Nacua (25, MCL, rank 10) 9 times at 22.
- Balanced, 1QB: Bucky Irving ("Personal", rank 63) 15 times at 75. Nacua 11 at 21. Tucker Kraft (MCL, rank 95) 11 at 111. Achane 6 at 65.
- Competitor, 1QB: Lamar Jackson (29, thumb, rank 56) 15 times at 89. Kyle Monangai (knee, rank 83) 8 at 101.
- In the top 250 of the 1QB list, 41 players are out. Only 7 have a long injury (4 ACL, 3 neck). One is "Personal" and one is "Illness".

High risk (level 3) and repeat injury (level 2) players who are not out, first 10 rounds, pick less rank
- Level 3, 1QB: 8.9 / 4.4 / 13.0 later. Per team 0.21 / 0.51 / 0.01. This is sensible.
- Level 2, 1QB: 0.8 earlier / 2.1 later / 1.9 earlier. A normal drafter would not mind level 2 either.

How alike the teams are
- The kept script gives 4.6 (1QB) and 4.8 (superflex) different first choices, with 41 and 32 percent of the top three shared. It is wrong in one detail (finding 18).
- Measured on 20 round drafts: 5.5 and 5.6 different first choices, 32 and 28 percent shared. On average 4.8 of 12 teams want the same player. Before round 2 in 1QB there are only 3.3 different choices.
- The same seat in two rooms shares 1.0 of its first 10 players.
- How far a player's pick moves from room to room (standard deviation), 1QB: 3.3 at ranks 13 to 24, 4.6 at 25 to 48, 6.2 at 73 to 96. In our stored real 1QB startups: 9.5, 19.2 and 34.3. In superflex startups: 6.6, 9.1 and 17.3. The real figures cover several months, so they overstate one evening.
- What 12 people would do: I modeled 12 drafters with their own rankings, set so their picks vary as much as in those startups. They name 8.9 (1QB) and 8.4 (superflex) different first choices and share 25 and 23 percent. Treat that as an upper limit.

Competitor and a healthy player who falls 12 picks past rank and ADP
- He fills an open spot and is a top 30 percent scorer among the options: taken 61 percent of the time in 1QB, 71 in superflex.
- He fills an open spot and is a middling scorer: 7 and 14 percent. Low scorer: 0 and 25 percent (14 and 12 tries).
- So the 37 percent is mostly the mode refusing players who score little now, which is right.
- For the top scorers, 27 of 68 passes in 1QB, and 31 of 42 in superflex, went to someone who adds fewer points now. Those are wrong.
- At 24 past: 66 and 73 percent for top scorers.

Mode strength
- Projected points, 1QB: 2264 / 1990 / 1499. Superflex: 2523 / 2186 / 1644. Ages about 28, 26 and 24. The modes are clearly different.

Large rooms, 30 rounds, no rookie picks
- The live 1QB list has 600 players: 394 backs and receivers, 100 quarterbacks, 106 tight ends. 101 are listed out, 62 of them backs and receivers.
- 16 teams, 1QB, 48 teams: 15 took a third quarterback, 3 a fourth tight end, and all 48 passed the limit of hurt players (up to 6). No back or receiver was left.
- 16 teams, superflex: nobody passed a position cap, 36 of 48 passed the hurt limit, 26 backs and receivers left.
- 14 teams, 1QB: position caps held, 20 of 42 passed the hurt limit. 16 teams and 25 rounds, or 12 teams and 30 rounds: no problem.

Worst rosters still produced (1,440 teams)
- Rebuilder, superflex, 20 rounds, rookie picks on: 4 healthy backs, 4 healthy receivers and 6 rookie picks, for 7 back, receiver and flex spots. Example: Smith-Njigba, Maye (out), Golden, Loveland, Concepcion, 2 rookie picks, Sadiq, Simpson, E. Johnson, Price (out), Lane, 2 rookie picks, Washington Jr., Singleton, M. Jones, J. Wright, 2 rookie picks.
- Competitor, 1QB, 25 rounds: Mahomes and a hurt Lamar Jackson as the only quarterbacks, and four players at one position from one NFL team.
- 63 of 1,440 teams hold three or more players at one position from one NFL team.
- No team had under 4 backs, or no backup quarterback at all.

Checks
- tsc clean. eslint on the named folders and the script clean.
- vitest on the mock draft folders plus guard, naming and migration tests: 130 files, 2467 passed, 8 skipped.
- Migration 0476, live and read only: both format checks are in place, the columns are text so no citext cast is needed, both functions have a fixed search path, and anon and authenticated cannot run them. mock_draft_int_start is postgres only and the trigger function adds service_role, as the file says. The service role policy is the only one and anon cannot read the table. Nothing in the database lists the three slugs. Two functions hold the word 'balanced' as a last fallback (finding 20).

## Findings: how it drafts

### 1. HIGH. A sprained ankle is treated almost like a torn ACL
- Where: lib/mock-draft/availability.ts, injuryClass and isOutNow, and maxOut in the three mode files.
- Wrong: any IR, Out or PUP listing gets the "out" discount, counts toward the limit of hurt players, and loses the bonus for falling. In late December that is nearly every bruise in the league, with eight months to heal. "Personal" and "Illness" count as injuries too.
- Case: with every team on Competitor, Drake Maye (ankle) goes at pick 100 from rank 42 in 1QB, and at 46 from rank 19 in superflex. Lamar Jackson (thumb) goes at 64 from rank 23. No person does that in a startup draft now.
- Is about one hurt player for each Rebuilder human? Yes. They are nearly all 25 or younger and bought at a discount. The rule needs to know which injury it is. It does not need to forbid them.
- Fix, in availability.ts:
  - A body part matching /personal|illness|rest|coach|suspen/i is class null.
  - From week 15 until the next season's week 1, an out listing that is not a long injury is class "minor". Work the date out once at the start, from the site's season clock, and freeze it on the entry (for example injury.shortTerm: true), so the engine stays pure and replays.
  - isOutNow, maxOut and the roster floors then count only what is left.
  - Add availability.severeOlder to the profile, used for a long injury from age 27, or 25 for a running back: 0.5 / 0.6 / 0.6. Keep severe at 0.6 / 0.7 / 0.8 for younger players.
  - Keep maxOut.early at 1.
- Tried on live players without the age part: long injuries per team in 10 rounds fall to 0.00 / 0.09 / 0.49 in 1QB and 0.00 / 0.05 / 0.38 in superflex. Points hold: 2263 / 1964 / 1487. In mixed 1QB rooms Achane still goes at 62 and Price at 98, while Maye goes at 33 and Nacua at 16.
- Tests: "Personal" is null. An ankle on IR in January is minor, and in October is out. A 29 year old with an ACL is marked down more than a 23 year old in every mode. A top 50 player with a short injury in January goes within 15 picks of his rank in an all Competitor room.

### 2. HIGH. Teams still chase the same few players
- Where: taste in the three mode files, tasteFactor and teamWorth in cpu-worth.ts.
- Wrong: 5.5 different first choices, against about 8.5 in the model of people. Up to 12 teams want one of 3 players early in 1QB.
- Fix, all inside the profile:
  - taste 0.16 in all three modes, from 0.08.
  - A new number positionLean, 0.08. Each team gets a seeded lean for each position from `${roomId}:lean:${seat}`: four rolls, less their average, times 2 times positionLean, plus 1. Multiply it into teamWorth. It never changes during a draft.
  - Hold taste times lean between 0.75 and 1.25, so no pick looks silly. The two numbers get admin rules in tuning.ts. first-numbers-fixture.ts needs positionLean 0, so the pin test still holds.
  - Do not add favorite teams. A 5 percent liking for one NFL team changed nothing I could measure.
- Tried on live players (12 drafts), without the 0.75 to 1.25 hold:
  - Different first choices 6.3 in 1QB and 6.7 in superflex, top three shared 26 and 24 percent.
  - Projected points within about 2 percent of now in every mode, and no team under 4 backs.
  - 95 percent of early picks are within 23 picks of the better of rank and ADP, the same as now.
  - Without the hold, a rank 36 quarterback once went 9th in superflex. That is why the hold is needed.
  - taste 0.20 alone gives 7.0 in both, but strays more in round 1.
- Tests: over 24 seeded drafts at least 6 different first choices on average, and at most 30 percent of the top three shared. No pick in round 1 is ranked past 30 by both rank and ADP. The same seat and player always give the same factor, and it is never outside 0.75 to 1.25.

### 3. MEDIUM. Competitor lets top scorers go by
- Where: cpu-modes/competitor.ts and fallFactor in cpu-worth.ts.
- Wrong: see the measured numbers. minShareOfBest 0.6 leaves two weaker options in the 70, 20, 10 draw, so even the best option is taken at most about 70 percent of the time.
- Fix: a new profile number fallNeedsProduction, 0 for Balanced and Rebuilder and 0.7 for Competitor. The fall bonus applies only when the player's production signal is at least that and he fills an open spot. Set Competitor's fallBonus to 0.2.
- Tried: a plain fallBonus of 0.12 for everyone lifts top scorers from 61 to 67 percent (1QB) and 71 to 73 (superflex) at 12 past, and to 80 in both at 24 past. The version with the production test was not simulated.
- Test: a healthy top 30 percent scorer 12 past his price who fills an open spot is taken on at least 70 percent of turns, and a player in the lower half on at most 20.

### 4. MEDIUM. Missing injury data is read as healthy
- Where: lib/injury-history/read.ts, the final loop, with withInjuries in server/start-room.ts.
- Wrong: readPlayerInjuries sets an entry for every id it was asked for. A player whose row did not come back, or who has no Sleeper object, gets status null. injuries.get(id) is therefore never empty and "unknown" can never happen. The unit test passes only because its fake reader leaves a player out.
- Case: a player missing from the players answer drafts at full price, which is what the fix report says cannot happen.
- Fix: do not set an entry when the player's row or its Sleeper object is missing. Check the player card and other readers of this function treat a missing entry as "not known". Limited history alone stays as it is (116 of 600 players, all rookies within the top 200).
- Test: a read that leaves out one player gives no entry for him, and startRoom saves him as injuryUnknown.
- The unknown case itself works: with every player unknown, a draft finishes with a median distance from rank of 5.

### 5. MEDIUM. 16 teams and 30 rounds break the limits
- Cause: not a short list. The list already holds every quarterback, back, receiver and tight end FF Beacon ranks. The caps are the cause. 1QB teams may hold 2 quarterbacks and 3 tight ends, so 16 teams need 400 backs and receivers and there are 394. The limit of 2 hurt players then removes 62 of those.
- Fix, no cap on rounds:
  - roster-shape.ts: in 1QB, 28 or more players allows a third quarterback (extra 1). People carry three in leagues that deep.
  - maxOut.total grows by 1 for each 5 rounds past 20. A stash in round 27 is normal.
  - cpu.ts pastLimits: prefer healthy players when limits give way.
- Finding 1 removes most of the hurt players from the count in the offseason. With a total of 6, only 2 of 48 teams passed the limit in 1QB and none in superflex.
- Test: 16 teams and 30 rounds, 1QB and superflex, on a pool with injuries: no team past its caps or its limit.

### 6. LOW. Rebuilder ends with exactly 4 receivers for 3 spots and 2 flex
- Where: roster-shape.ts. benchFloor is counted from the fixed spots and ignores flex.
- Fix: backs and receivers together must reach their starting spots plus flex plus 2 when the roster has 14 or more players. Lower the floor in a short draft as now.
- Test: Rebuilder, superflex, 20 rounds, rookie picks on: at least 9 healthy backs and receivers.

### 7. LOW. Nothing notices three receivers from one NFL team
- Fix: in teamWorth, times 0.92 for each player past the second at the same position and NFL team. One number in the profile, sameTeamFactor.
- Test: under 2 percent of teams hold three.

## Findings: modes as profiles

Adding a fourth dynasty mode on paper: its file, the import and list line in index.ts, and nothing else in the app. The setup form, lobby, tags, admin page, API check, explainer, database and Run it again all pick it up. plan-tag.tsx changes only for a new tag look. I then added one for real, in memory, and ran the tests. These are what stood in the way.

### 8. MEDIUM. A fourth mode breaks 44 tests
- simulation.test.ts line with `{ win_now: [1, 0], balanced: [2, 1], rebuild: [3, 2] }[plan]!` throws for any other mode (39 failures). cpu-plans.test.ts, plan-select.test.tsx, room-service.test.ts and settings-store.test.ts also fail (5), the last because of finding 9.
- Fix: read rookie limits from the mode's own profile for a mode the table does not list, and keep the written numbers for the three known ones. In the others use CPU_MODES.length and the registry's labels. Add a test that runs the simulation rules with a made up fourth mode in the deal.

### 9. MEDIUM. Two modes can share one set of numbers
- Where: cpuModeProfiles in cpu-modes/index.ts, with structuredClone in validateCpuWeights.
- Wrong: a clone keeps shared objects shared. A new mode written as `profile: { ...balanced.profile, taste: 0 }` shares its roster and scoring with Balanced.
- Case, reproduced: an admin sets Balanced's bench floor to 4 and the new mode's becomes 4 too. tuning.ts promises this cannot happen.
- Fix: `modes.map((mode) => [mode.slug, structuredClone(mode.profile)])`.
- Test: with a mode that spreads another, a change to one leaves the other alone.

### 10. MEDIUM. Other draft kinds are not ready to have their own modes
- validateCpuWeights and readWeight use the dynasty weights as the base. The admin page draws boxes for every registered mode, but a redraft only mode would show 0 in each, and saving would drop the change and still say "Settings saved." Reproduced: no error, change gone.
- cpu.ts calls takeoverCpuMode() with no kind, so a redraft room falls back to the dynasty takeover mode. The kind has a default value there, in resolveRoomCpu and in several tests, so a forgotten argument goes unnoticed.
- ComputerExplainer lists CPU_MODES, so the dynasty page would describe redraft modes.
- Fix: the admin base is the shared numbers plus cpuModeProfiles() of every mode. Pass the kind to chooseCpuPick and remove the default values. Use offeredCpuModes(kind) in the explainer.
- Test: register a mode for a second kind, save a number for it, read it back.
- Not needed for launch, but the owner asked for exactly this.

### 11. LOW. The guard misses three ways to name a mode
- Caught: 'plan === "win_now"'. Missed: weights.modes.win_now, `<p>Competitor</p>`, and "A Competitor team" inside a sentence. No file does any of these today.
- Fix: in a new guard test beside it, also match `\.(slug)\b` and the labels Competitor and Rebuilder as whole words outside comments. "Balanced" is an ordinary word, so match it only in quotes or JSX text.

### 12. LOW. A mode that stops being offered stays on the team
- Changing the format in the lobby, or removing a mode, leaves cpu_plan as it was. The select then shows Random, the start copies the old mode, and the engine quietly drafts as Balanced.
- Fix: in startOptions send the offered slugs and have the start treat any other as random, or reset those teams in editLobby. No effect with today's modes.

## Findings: tests

### 13. MEDIUM. Bounds that can be loosened without a failure
The new bounds describe the new behavior and are not simply loosened. Random and Balanced are tight and most breakages are caught. I broke the engine in eight ways. These three passed every test:
- Rebuilder allowed 3 hurt players early and 5 in all. cpu-human.test.ts reads the limit from the profile it is testing. Write 1, and 1 or 2, in the test.
- Balanced taste 0.30. The test always passes in 0.08. Read the profile's number, and add the test in finding 2.
- Balanced surplusFactor 1, which switches off the bench markdown. Add: Balanced, 1QB, 25 rounds, no rookie picks: 8 to 9 backs, 11 to 12 receivers.
Caught: Competitor ignoring value, a lower draw cut, no injury markdown, no fall bonus, no taste.

### 14. MEDIUM. Sample size and the two exceptions
- 60 drafts is enough for the medians and 90th percentiles. It is thin for "worst". Use 200 drafts (about 12 minutes) once findings 1 to 5 are in, and set each bound at 1.2 times the highest format, rounded up to a half. Drop 500 from the file's comment and update the plan.
- Keep 24 and 8 drafts in the normal run.
- Today's bounds are right for today's engine: random 6.5, 16.5, 32.5. Competitor 15, 37.5, 72. Balanced 4, 10, 20.5 is tight enough that 1.2 times 19.3 would be 23.5, so expect it to need moving. Rebuilder 11.5, 24, 38 is loose at the end: 1.2 times the measured 17.1 and 27.8 gives 13, 21, 33.5.
- The leftover quarterback: the exception covers any quarterback in the top 150. In 60 drafts none was left over. Limit it to one player, ranked 120 or later.
- One over the cap when a room runs dry: it applies only to 16 teams, 30 rounds, 1QB, and is honest today. Remove it with finding 5.
- simulation.test.ts uses a pool with no injuries at all. Run the rules part with injuries: true as well.

## Findings: Run it again

No high or medium findings. By code and tests, the read joins nobody. A stranger, a watcher, staff, a bad code and an unfinished room all get the plain form with no hint. The slot is claimed before the lookup. Values are checked again against today's limits and formats, and modes again when the room is made. No name, person, code or id is carried. The button is hidden from watchers. The note is said once on arrival, through a region that is already on the page, and focus is left alone.

### 15. LOW. The arrival note can claim modes that were lost
- setup-form.tsx, runAgainNote: "computer team modes" is added whenever the old room had any, even when none is offered now. The real story is on step 3 only.
- Fix: add the words only when fillCpuPlans leaves at least one mode, and add the "cannot be used here" sentence to the arrival note.

### 16. LOW. Modes past the new team count vanish without a word
- lostCpuPlans counts only the new room's teams. Going from 14 teams to 10 drops up to four modes silently.
- Fix: count set modes past the new size too.

## Findings: screens and script

Labels come from the registry on the setup form, lobby, clock line, board, teams, results and admin page. "Computer mode:" is read before each tag, each lobby select is named with its team, and every admin box has its label and help text.

### 17. LOW. 102 mode boxes in one flat list on the admin page
- 34 boxes for each mode under one h3. A screen reader user must pass all of them to reach Injury flags.
- Fix: one closed details for each mode, with the mode name as its summary, opened when it holds an error so focus can land.

### 18. LOW. The script's overlap part mixes two draft lengths
- scripts/mock-draft-cpu-sim.ts, overlapReport: it plays 12 round drafts, then asks for the next pick with rounds 20. The rosters were built to another plan, and the result reads about one choice too low.
- Fix: play with rounds 20 and stop with until at 12 rounds.

### 19. LOW. The explainer promises too much
- "A good player who falls past his rank and ADP gets more tempting" is not true of Competitor. "Nobody ends up with four tight ends" is not true at 16 teams and 30 rounds.
- Fix: "Most teams also reach for a good player who falls. A Competitor does so only if he scores now.", with the label read from the registry. The second line becomes true with finding 5.

### 20. LOW. 'balanced' as a last fallback in two database functions
- It is used only when the room's weights hold no takeoverMode, which the start always writes. In a redraft room a missing value would be hidden, not reported.
- Fix with the next migration that touches them: raise an error in mock_draft_int_start when takeoverMode is missing. Leave the trigger's fallback, because a person leaving must never fail.

## Not verified

- No browser, screen reader or phone width check, and no live room.
- Whether real drafters pass on hurt players as finding 1 assumes. The stored startups are nearly all from before September.
- The combined effect of findings 1, 2, 3 and 5. Each was tried alone. Run the script again after they are in.
- The age part of finding 1, the 0.75 to 1.25 hold in finding 2, the production test in finding 3, and findings 6 and 7 were not simulated.

Scripts: C:\Users\mjwal\AppData\Local\Temp\claude\s\327477766575\scratchpad\cpu-review (m.ts, big2.ts, alias.ts, fourth.config.mts, mutant.config.mts, sim12.txt). A temp folder.
