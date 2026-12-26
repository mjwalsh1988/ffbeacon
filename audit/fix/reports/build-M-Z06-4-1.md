Build report, batch M-Z06-4-1 (issues 111, 52, 50, 110, 112, 51)

League Pulse engines changed. The orchestrator must run npm run verify:idp-invariant.
Power Pulse model version goes from pp-14 to pp-15, so every league rescores on its next
view. The Positional WAR version stays war-5. No cached shape changed.

#111, built
- One shared rule for "a roster with no players is not a team": hasPlayers in
  lib/power-pulse/what-if.ts, now used by the engine too. whatIfRosters builds the list a
  what-if simulates.
- lib/positional-war/upgrade.ts and lib/trade-impact/evaluate.ts use that list for both the
  coverage check and the simulation.
- One difference from the engine's rule: the team being asked about (the viewer, or either
  trade team) stays in even when it is empty. The tool projects that team itself, and it
  got an answer before this change.
- A team with players and no saved projection still refuses (existing test kept, and a new
  one for trades).
- Rival fixtures in upgrade.test.ts were given players, as the verifier said they needed.

#52, built. The version scheme:
- The effective Positional WAR version is the code version, plus the admin's own text when
  there is any: "war-5", or "war-5+bump".
- The code part always comes from the code. On every read the leading code version is taken
  off the stored text and the current one is put on. The form loads "war-5+bump", saves it
  back, and it still reads "war-5+bump". It never grows. When the code moves to war-6 it
  reads "war-6+bump", so every league rebuilds.
- Typing any other text in the admin field is still a manual bump, so the form's hint stays
  true. Text over 20 characters becomes a short fingerprint, so the saved value always fits
  the 32 character limit.
- A Positional WAR bump alone does not rescore Power Pulse.
- One limit: once a bump exists, changing only the leading number downward ("war-6+x" to
  "war-5+x") does nothing. Change the part after the plus sign.
- Checked the live row (SELECT only): it holds no war section and no modelVersion, so
  nothing is pinned today and no league rebuilds because of this change.
- Files: lib/power-pulse/default-settings.ts (effectiveWarModelVersion). No change to
  lib/power-pulse/settings.ts or the admin page.

#50, built
- lib/power-pulse/engine.ts calls winProbability from ./math. The private erf copy is gone.
- Tested with two finished lineups: 100% and 0%, and 50% each on a tie.

#110, built
- loadLiveWeek also returns finishedTeams. No final whistle is stored, so a game counts as
  over 4 hours after kickoff, the constant the Schedule page uses (GAME_LENGTH_MS).
- liveWeekLineup uses sideState from lib/league-schedule/win-chance.ts. A starter still
  playing keeps his points plus what is left of his projection, with a reduced spread. His
  slot stays spent.
- Shorter cache life: POWER_PULSE_LIVE_TTL_MS, 1 hour, while a game is going or when the row
  was scored during one. Otherwise 12 hours as before. It goes through powerPulseRowAgedOut,
  so Trade Ideas and the upgrade check use the same rule. Kickoffs are read by the new
  lib/power-pulse/live-window.ts, held 5 minutes. A failed kickoff read returns null, is
  logged, and keeps the 12 hours.
- FOR THE OWNER: game-day odds will visibly change. The 1 hour is my pick. Each rescore
  re-reads the league's matchups from Sleeper. Rescores happen when a league is viewed, and
  also on the community league relay, which can now rescore each community league about once
  an hour during games. During games Trade Ideas and the upgrade check can show their
  existing "out of date" sentence when a league was last scored over an hour ago.

#112, already fixed by commit cbbbfc4d. Nothing changed.
- lib/power-pulse/engine.ts, the block after "if (liveWeek) simWeeks.set(currentWeek,
  liveWeek)": each playoff week before the current one gets the real score with a spread of
  zero, in simWeeks only.
- Scores come from loadCompletedResults, which reads is_final rows only.
- Covered by "a two-week final with leg 1 played" in engine.playoffs.test.ts, which passes.

#51, built
- leagueSimOptions and the LeagueSimOptions type in lib/power-pulse/simulate.ts. The type
  requires round type, median game, seed type and divisions. SimOptions stays optional.
- Used by the engine, the upgrade check, trade evaluation, the FAAB bid tool and the player
  comparison. simulateWithReplacements only accepts the full type.
- buildSimTeams carries division. lib/breakdown/league-impact.ts dropped its own copy and
  uses buildSimTeams.
- An unset seed type now means a fixed bracket, the default loadLeague already fills.
- Live counts (SELECT only): of 2,299 stored leagues, 160 use divisions and 357 reseed, so
  most leagues were simulated as reseeded when their bracket is fixed.
- Playoff and title odds in these tools will move. FAAB bids use those odds, so a bid can
  move with them.

Visitor-facing text: none in the first build. The review fixes changed some: see Review fixes.

DATABASE STEP: none.
DASHBOARD STEP: none.

Checks
- npx tsc --noEmit -p . : clean.
- eslint on every file changed: zero errors, zero warnings.
- vitest on Power Pulse, Positional WAR, trade impact, breakdown, FAAB, chopped, schedule,
  relay, start-sit and the league pages: 170 files, 2,613 tests, all pass. The engine golden
  files did not change.
- Not checked in a browser or with a screen reader. The invariant script and the build were
  not run.

Tests added or updated
- New: lib/power-pulse/live-window.test.ts, lib/trade-impact/evaluate-simulation.test.ts.
- Updated: engine.playoffs, model-version and what-if tests in lib/power-pulse;
  lib/positional-war/upgrade.test.ts; lib/league-power-pulse.test.ts;
  lib/trade-impact/load.cached-weekly.test.ts; lib/breakdown/league-impact.test.ts;
  lib/faab/league-faab.calculation.test.ts.
- engine.playoffs.test.ts: the old live-week cases now say the game is finished. Their
  expected numbers are the same.

Files changed (besides tests)
- lib/power-pulse/engine.ts, load.ts, simulate.ts, what-if.ts, default-settings.ts,
  live-window.ts (new)
- lib/league-power-pulse.ts
- lib/positional-war/upgrade.ts
- lib/trade-impact/evaluate.ts, lib/trade-impact/load.ts
- lib/faab/league-faab.ts
- lib/breakdown/league-impact.ts

For the commit split
- lib/league-power-pulse.ts also holds another builder's change: choppedPerWeek in
  leagueResultFingerprint and its comment. That part is not from this batch.

Noticed, not fixed
- The FAAB bid tool and the player comparison simulated empty rosters as teams scoring zero.
  Fixed since: see Review fixes, finding 2.
- The player comparison caches its answer for 5 minutes (lib/breakdown/league-mode.ts, being
  edited by another batch). The shape is the same, so old odds clear within 5 minutes of a
  deploy. The key was not bumped.

Review fixes (review-M-Z06-4-1.md)

1. Medium, fixed.
- The upgrade check now reads the age of the other teams' rows before it claims one of the
  member's five tries. New gate 2c in app/leagues/[league_id]/positional-war/actions.ts calls
  loadUpgradeBaseline, new in lib/positional-war/upgrade.ts. runUpgradeWhatIf uses the same
  function and takes its result, so there is one rule and nothing is read twice.
- These refusals no longer use a try either: no projections built yet, week unknown.
- Trade Ideas: message only. The slot order there is unchanged, on purpose. A trade with an
  old row still gets its lineup and value figures and only the odds are held back, so the try
  buys a real answer. Refusing before the claim would take that answer away.
- Upgrade check, components/league-war/upgrade-panel.tsx.
  Old: "The projections for the rest of this league are out of date, so the odds figures are
  unavailable for now."
  New: "The projections for the rest of this league are out of date, so the odds figures are
  unavailable for now. Reload this league's Power Pulse page to refresh them, then try again."
- Trade Ideas, lib/trade-impact/reasons.ts.
  Old: the same old sentence.
  New: "The projections for the rest of this league are out of date, so the odds figures are
  unavailable for now. Reload this league's Power Pulse page to refresh them, then check the
  trade again."
- The Discord relay has its own sentence ("This league's projections are out of date, so the
  odds are not modeled yet." in lib/league-relay/trade-writeup.ts). Not changed.
- The 1 hour life is kept.

2. Low, fixed. lib/faab/league-faab.ts and lib/breakdown/league-impact.ts leave a team with no
  players out of the season simulation, through whatIfRosters. The reader's own team stays in.
  In a league with an empty team, bids and odds in these tools can move.

3. Low, fixed. Admin hint, app/admin/power-pulse/power-pulse-settings-manager.tsx.
  Old: "Bump this by hand to force every league to recompute, for a change the fields above do
  not otherwise capture."
  New: "Change this by hand to force every league to recompute, for a change the fields above do
  not otherwise capture. The part after the plus sign is yours to change. The part before it is
  set by the code. If there is no plus sign, add one and any short text."

4. Low, fixed. The header comment in lib/league-relay/relay.ts now says "12h Power Pulse or 1h
  during games".

5. Low, fixed. The two imports from lib/power-pulse/simulate in lib/faab/league-faab.ts are one.

6. Low, FOR THE OWNER, no code change. The FAAB tool plays 2,000 simulated seasons, and title
  odds feed the bid. Any change to the bracket rule reshuffles the random draws, so one bid can
  move by several dollars from noise alone. The reviewer measured up to 12 dollars on a 200
  budget, and at most 2 at 60,000 runs. Raising marginal.simulationRuns would steady the bids
  and cost more time per bid. That is a separate decision.

Chopped wording, lib/power-pulse/engine.ts (from another batch's reviews)
- Old: "A {x}% chance of being the lowest score in the league and going out."
- Old: "A {x}% chance of being the lowest score in the league."
- New, both: "A {x}% chance of being chopped this week."
- The first still shows whole percents and the second one decimal.
- lib/power-pulse/golden/power-pulse-chopped.json pinned the first sentence twice. Only those
  two strings were changed, by hand. No number in it moved.

Tests added: an out-of-date row refuses with no try used; a current row is checked once and
answered; the Trade Ideas sentence names the reload; an empty team is left out of FAAB and of
the player comparison.

Checks after the fixes
- npx tsc --noEmit -p . : clean.
- eslint on the changed files, --max-warnings 0: clean.
- vitest on Power Pulse, Positional WAR, trade impact, breakdown, FAAB, chopped, relay, the
  league pages, their components and the Power Pulse admin: 156 files, 2,217 tests, all pass.
- Not run: the build, npm run verify:idp-invariant (still needed), a browser, a screen reader.

Files these fixes share with other batches, for the commit split
- lib/trade-impact/reasons.ts: the chopped sentence is another batch's. The out-of-date one is
  mine.
- app/admin/power-pulse/power-pulse-settings-manager.tsx: only the war-model-version-hint lines
  are mine.
- lib/league-power-pulse.ts and its test: not touched in this round.
