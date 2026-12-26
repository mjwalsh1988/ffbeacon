Review, batch M-Z06-4-1 (issues 111, 52, 50, 110, 112, 51)

VERDICT: pass, with one medium finding to fix before commit. High 0, medium 1, low 5.
The 1 hour game-day figure needs the owner's yes; I recommend keeping it.

FINDINGS

1. Medium. components/league-war/upgrade-panel.tsx:201 and lib/trade-impact/reasons.ts:772,
   reached through lib/league-power-pulse.ts powerPulseRowAgedOut.
   What is wrong: the 1 hour life also applies to the upgrade check and Trade Ideas, which
   refuse an old row and never rescore. Only a page load rescores.
   Failure case: a member opens Positional WAR at 1:05 pm on a Sunday and presses the
   upgrade check at 2:10 pm. The slot is claimed first (positional-war/actions.ts gate 3),
   then the answer is "The projections for the rest of this league are out of date, so the
   odds figures are unavailable for now." Every further press costs another of the five
   tries. Nothing says that a reload fixes it. This is the complaint of #111 again. The
   refusal existed before, but needed a row 12 hours old, so it was rare.
   Fix: add "Reload the page to update them." to both sentences (true: both pages run
   pulseLeagueDerived on load). Better still, also check the row age before the slot is
   claimed.

2. Low. lib/faab/league-faab.ts (simulateWithReplacements call) and
   lib/breakdown/league-impact.ts:353, 451, 467.
   Both still simulate a team with no players as a team scoring 0, which the engine leaves
   out. So #51's "same league everywhere" is not complete there. The builder reports this.
   Failure case: a league with an empty roster. Its opponents get a near-certain win in
   these two tools and no game on the Power Pulse page.
   Live count: 8 of 1,106 non-chopped 2026 leagues with playoffs have an empty roster beside
   filled ones. Neither brief names it, and it can move a bid.
   Fix: pass whatIfRosters(rosters, [mine.sleeperRosterId]) in both, as its own small issue.

3. Low. lib/power-pulse/default-settings.ts:663 with the hint at
   app/admin/power-pulse/power-pulse-settings-manager.tsx:831.
   The hint says "Bump this by hand to force every league to recompute". An edit to the
   number before the plus sign, downward, does nothing: with code war-5, "war-5+x" changed
   to "war-4+x" still reads "war-5+x". Bumping upward works.
   Fix: say in the hint that the part after the plus sign is the admin's to change.

4. Low. lib/league-relay/relay.ts:82. The header comment still says "12h Power Pulse". It is
   now 1 hour during games. Update the comment.

5. Low. lib/faab/league-faab.ts:50-51. Two import lines from the same module. Merge them.

6. Low, for the owner's information. FAAB runs 2,000 simulated seasons, and title odds feed
   the bid. Changing the bracket rule reshuffles the random draws, so a single bid can move
   by several dollars from noise alone (figures under #51). Not introduced here. If steadier
   bids are wanted, raise marginal.simulationRuns as a separate decision.

#51, WHICH BIDS MOVE
How odds reach a bid (lib/faab/ladder.ts upgradeStrengthOf): playoff odds gain and title odds
gain feed the worth, and playoff odds also weight the playoff weeks and set the "already out"
test at 5%.
- Leagues where nothing moves: chopped leagues (no season simulation), and every league whose
  playoffs have started. With no regular season week left, simulateWithReplacements returns
  null, so no odds enter the bid. The owner's e22db31b rules (alive, eliminated redraft,
  eliminated dynasty, minimum above the money left) run on that path and are untouched. No
  line of ladder.ts or playoff-weights.ts changed.
- Leagues where bids can move: regular season only, FAAB leagues with a fixed bracket of more
  than 4 teams, or with divisions. That is 640 of the stored 2026 leagues. Today only 1 stored
  2026 league has a playoff start after week 16, so almost no bid moves until next season.
- A fixed bracket changes title odds only. Divisions change playoff odds too.

Two real leagues, worked from stored rows (SELECT only). Records and points are rebuilt from
league_matchups through week 9, weeks 10 to 14 are the stored schedule, and each team's mean
and spread come from its stored Power Pulse row. The old and new options were run through the
real simulator and upgradeStrengthOf, in a scratch script. This is worth from points and
odds, before dynasty blend, player signals and the auction, so it is not the exact card.
- League 003becde: 12 teams, 6 in the playoffs, fixed, no divisions, budget 200.
  At the real 2,000 runs, a 3 point a week add moved between down 12 (team 8, 69 to 57) and
  up 6 (team 1, 52 to 58); 5 teams did not move. A 6 point add: down 10 to up 9.
  At 60,000 runs, where noise is nearly gone: never more than 2 dollars either way.
- League 42d334ad: 12 teams, 6 in the playoffs, fixed, two divisions, budget 100.
  At 2,000 runs: down 3 to up 7 across both adds. At 60,000 runs: down 2 (team 11, 33 to 31)
  to up 1 on the 3 point add, and no change on the 6 point add.
  Both division leaders were already in on record, so playoff odds were the same.
- So the real rule change is about 1% to 2% of the budget in these leagues. The larger moves
  are simulation noise.
- A larger real move is possible in a division league where a leader has a poor record. The
  new what-if test shows playoff odds going from 0% to 100% there, which also lifts the
  "already out" test.
- Judgment: every systematic move is the correction the brief asks for ("Odds in these tools
  will move slightly, which is the correction"). None changes the owner's rule.

#110 AND THE 1 HOUR LIFE
- Does the brief ask for it: yes for a shorter life ("Also use a much shorter cache life while
  a week has games in progress"). The figure is not given. A verifier says how often to
  recalculate on game days is the owner's cost decision. So 1 hour is the builder's pick and
  needs the owner's yes.
- Calls per rescore: 3 Sleeper calls in weeks 1 to 16 (current week and two ahead), 2 in week
  17, 1 in week 18, plus one for each past week not settled. NFL state is memoised.
- Busy league page: at most about 12 rescores over a Sunday (1 pm to about 12:20 am Eastern),
  so about 36 calls for the league, however many people view it. Viewers in one server
  process share a pass; two processes can overlap once. The projection syncs already force
  up to 4 of those rescores, so fewer are new.
- Relay: 1 active community league today, at most 5 a run. That is 3 more calls an hour, or 15
  at the cap. The relay already re-reads the whole league every 15 minutes, which by my count
  of the code is about 8 to 10 calls a tick, so this adds under 10%.
- Budget: 600 a minute, burst 120. Even 160 leagues all rescoring hourly is 8 calls a minute.
  It holds.
- Failed is kept apart from empty: getSleeperMatchups null goes to failedWeeks, the run stops
  as "skipped", nothing is written and the old rows stay. A failed kickoff read is null, is not
  memoised, and falls back to 12 hours. An empty kickoff list is a real answer.
- Is 1 hour right: yes. The league itself is re-read from Sleeper at most once an hour on page
  views (LEAGUE_PULSE_TTL_MS), so 1 hour matches it. 30 minutes would double the calls, and
  finding 1 would bite sooner. 2 hours would leave a 1 pm snapshot up for most of a game.
- No cron iterates leagues. The relay is the one allowed exception.

WORKED EXAMPLES
- #50: both lineups finished, 30 against 20. Old: 100% and 50%. New: 100% and 0%. 30 against
  30: 50% each. A missing opponent stays null, and pulse-detail.tsx has words for null and
  prints "0% win" for a true 0, which is a real figure.
- #110: a back projected 16 with spread 8. At kickoff with 0 points the old model gave 0 and
  no spread; now 16 and 8. With 12 scored: 16 and 4. With 20 scored: 20 and 0. Game over with
  12: 12 and 0. His slot stays spent and he cannot be used twice. No projection: only the
  points he has scored count.

CONFIRMED
- #111: engine, upgrade check and trade evaluation share hasPlayers. The filter covers both the
  coverage check and the simulation. A filled roster with no cached row still refuses.
- #52: survives a save and does not grow (war-5+bump saved any number of times is the same
  text); a code change gives war-6+bump; new admin text gives a new version; text over 20
  characters becomes a stable fingerprint, inside the 32 limit. A plain stored "war-5" reads
  "war-6+war-5" once the code moves, so it still rebuilds, and stays that length. The live row
  has no war section and no modelVersion, so nothing is pinned.
- pp-15: in model_version through resolvePowerPulseCacheVersion, used by the staleness gate and
  both what-if readers; the writer builds the same string. The row shape did not change, so a
  pp-14 or older row is readable. Display-only readers show the old numbers until the league's
  next view, as with every bump. The Breakdown data cache holds 5 minutes and its shape is the
  same.
- #112: already fixed in cbbbfc4d. engine.ts puts the final score with a spread of 0 into
  simWeeks only, from loadCompletedResults, which reads is_final rows.
- WAR names only Positional WAR. Defenders are projected through the same candidates as before;
  no stored pts column is read.
- eslint on the batch files: clean. vitest on 129 files, 2,045 tests: all pass. tsc: errors only
  in components/admin/membership-settings-form.tsx and lib/admin-number-setting.test.ts, both
  outside this batch. No guard test or allow list touched.

FILES WHERE TWO BATCHES SIT TOGETHER
- lib/league-power-pulse.ts: choppedPerWeek in leagueResultFingerprint and its comment are
  M-Z06-2-1. The rest is this batch.
- lib/league-power-pulse.test.ts: the choppedPerWeek assertions are M-Z06-2-1.
- Not mixed: lib/faab/league-faab.ts, lib/breakdown/league-impact.ts, lib/trade-impact/load.ts
  and evaluate.ts hold only this batch's hunks.
- Next to it but another batch's: lib/power-pulse/settings.ts, lib/trade-impact/reasons.ts,
  lib/positional-war/table.ts, lib/league-positional-war.ts, lib/breakdown/league-mode.ts.

NOT CHECKED
- A browser, a screen reader, the build, and npm run verify:idp-invariant (still to be run).
- Exact FAAB cards: the two leagues' playoffs have started, so the full bid could not be run as
  of week 10.
- Live Sleeper traffic. Call counts come from the code.
