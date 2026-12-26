VERDICT: safe once findings 1, 2 and 3 are fixed. Blockers 0, high 1, medium 3, low 6.

How it was checked: every hunk of the batch read against the briefs; 44 test files (582 tests) in
lib/faab, components/league-lineups, lib/league-waivers and app/tools/faab pass; eslint on the batch
is clean; examples run through the real calculateLeagueFaab with the batch's own test league in a
scratch file outside the repository (deleted after); read-only selects on the live database. Not
checked in a browser or with a screen reader. Typecheck was not rerun.

WORKED EXAMPLES (four teams, 100 budget, one QB slot plus superflex; the reader holds an 18 point
quarterback, QB1, and a 14 point one)

- Nobody hurt, claim a 16 point QB: adds 2.0 a week, bid 8, walk away 43. Sensible.
- QB1 out one week, claim the 16 point QB: adds 4.6, playoff odds 37 to 57, bid 8, walk away 87.
  Defensible: the odds route already empties the budget at this size.
- QB1 out one week, claim a 12 point QB: adds 2.2, bid 0, walk away 80, "Empty the clip".
- QB1 out one week, claim a 5 point QB: adds 0.9 a week, starts 1 of 6 weeks, bid 0, walk away 74,
  headline "Empty the clip", text "Spend. 0 gets it done; 74 is where even this stops being worth it."
  Not sensible.
- QB1 on reserve three weeks, reader also holds a 15 point third QB, claim a 5 or 12 point QB: adds 0,
  starts 0 weeks, bid 0, walk away 70, headline "Not an upgrade", label "Empty the Clip". Contradicts itself.
- Running back, own starter out three weeks (the emergency does not apply): adds 11.3, bid 21, walk away 90. Sensible.
- Week 15, running back who adds 5.0: bid 33, walk away 47. Sensible.
- Breakout (#145): with a blend weight of zero the rebuilt figure matches the first one, so playoff
  weeks are now counted by the chance of reaching them. Correct direction: down for weak teams.

FINDINGS

1. HIGH. #146, lib/faab/league-faab.ts:1394-1397. The quarterback emergency has no quality check.
   Scenario: examples four and five above. A quarterback who never starts for the reader is shown as
   worth 70 of 100, and one who adds 0.9 points a week as worth 74. The recommended bid usually stays
   at the market price, but the bid is capped by the walk-away figure, so in a room that pays up the
   advice follows the room to 70 or more. The "Make sure I win" cap rises with it.
   Is it what the verifier specified? The trigger starting to fire is. Both verifiers said it would
   raise bids and that the owner should see that first. Paying it for a player who does not help is
   not something either verifier asked for: it is an old gap in the trigger, exposed by this change.
   Every other dump route tests the size of the upgrade.
   Fix (smallest guard):
     const superflexQbEmergency =
       superflex &&
       candidate.position === "QB" &&
       swap.weeks[0]?.startsForYou === true &&
       marginal.netPointsPerWeek >= 3 &&
       injuredStarters.some((s) => s.position === "QB" && s.name !== candidate.name);
   (compare by player id if injuredStartersOn returns it, which is better than the name). The 3 should
   be a named constant or setting. The first test covers a quarterback who does not start this week;
   the last stops a rostered, hurt quarterback counting as his own emergency. Tests: 5 point QB and
   third-QB case give no dump; 16 point QB with QB1 out still does.
   The 3 is my number, and whether to keep the emergency at all is owner question A.

2. MEDIUM. #146, lib/faab/league-faab.ts:1346-1355 with app/tools/faab/league-panel.tsx:1023 and
   components/faab/waivers-panel.tsx:334. The common real case is still missed and the page then says
   "No starters out."
   Evidence: the live projections mark Jalen Hurts, Lamar Jackson, Jaxson Dart (IR) and Tyler Shough
   (Out) "out" in every week from 16 to 18, so none has a projected week to average. They fall to the
   stored lineup, which holds them only if the manager has not reacted. In the superflex leagues we
   store (chopped excluded), Hurts is in a stored lineup on 174 of 467 rosters and on the reserve
   list on 231. Some of the rest are true backups, so the exact miss rate is not known.
   The verifier offered "recent scoring" as a basis; the build does not use it.
   Fix: for a player with no usable week, use his season scoring average under the league's own
   scoring as his typical points and let him compete in the same lineup, with the stored lineup as the
   last resort. Read the averages in one batch, paged, and score a defender from his stat line through
   lib/idp, never a stored pts column. If that is deferred, at least change the sentence to one that
   is true: "We found no injured starters in the projections. We read your need off your lineup."
   Do finding 1 first: this makes the emergency fire more often.

3. MEDIUM. #148, lib/faab/league-faab.ts:1573-1578. The new notice is false in a dynasty or keeper
   league. It says the bid "is priced on your lineup points for week N only", but there 15 to 60
   percent of the worth is the player's dynasty value (default-settings.ts:347).
   Fix: when dynastyValuePct is not null, say: "The fantasy regular season is over, so there are no
   playoff odds. This bid is priced on your lineup points for week N and his dynasty value." Add a test.

4. MEDIUM, already there, schedule it (item e). Chopped league, bid on a defender, substitute count
   always zero. lib/faab/league-faab.ts:933-943 ranks loadLeagueFreeAgents, which walks a value
   universe that holds no defender, and :952 calls loadPlayers with no positions option, which keeps
   offense only. Both must change.
   Effect: rivals are never discounted for having somewhere else to spend, so the modeled competition
   and the bid run high (three real substitutes would cut participation to 40 percent), and the
   survival card (components/faab/chopped-card.tsx:53) states as fact "Nobody else on waivers projects
   close to him at his position." Whether the IDP switch is on live was not checked. Offense is right. Reach is
   small: 10 stored 2026 chopped leagues start defenders.
   Fix: for a defender candidate take the pool from loadIdpFreeAgents (lib/idp/free-agents.ts:157)
   with the season, currentWeek, projectionSource and scoring already in hand and
   startableIdpPositions(slots, idpReads.slotMap); pass { positions: idpReads.candidatePositions } to
   loadPlayers at :952. Also carry "not counted" as null, since the catch at :993 prints a failed
   read as zero too.

5. LOW. lib/faab/league-faab.ts:1367-1369. A starter tagged IR whom the source projects this week is
   listed as "out this week" and can set off the emergency. Seven players hold such a tag and a week
   16 projected row now, none of them a quarterback, and the only one with a stored offensive
   projection is TreVeyon Henderson at 3.37. Fix: skip a player whose availability this week is
   "projected" unless his status is DOUBTFUL (league-faab.idp.test.ts expects a doubtful one listed).

6. LOW, accessibility and copy. The same line now prints reserve players as "(ir)" in lower case,
   which a screen reader may say as a word. Fix: word the status ("injured reserve") in both panels.

7. LOW. lib/league-waivers/faab-budget.ts:1-18. The new function was put between the old comment and
   leagueUsesFaab, so the comment now describes the wrong function. Fix: move it below.

8. LOW. components/league-lineups/slot-swap-dialog.tsx, app/tools/faab/faab-form.tsx: no
   accessibility defect found. The spoken change is right in all three places. The player list error
   uses role="alert" but is in the first page load, so it is read in order and not announced. No
   change needed.

9. LOW. app/tools/faab/actions.ts:769 and :327. A failed leagues read is still told to the reader as
   "That league did not finish syncing." Outside the lines #304 names. Fix: check the error and use
   "Something went wrong reading that league. Try again."

10. LOW. #305: when every league fails, the live region still says "Checked N leagues." Each row does
    say it could not be read. Optional: announce how many could not be read.

PER ISSUE

- #149 done. #304 done: all five named reads throw, both uncaught callers were given a catch.
- #66 done: ordinary, defender, chopped and breakout cases on direction, not dollars.
- #145 done. Note that during the playoffs a breakout player's later weeks now count zero as well,
  so that bid does change. That is #145, not #148.
- #146 partly done: findings 1 and 2.
- #148 no bid changed by it. Before and after, playoff weeks weigh zero when there are no odds; the two
  old branches were merged with the same result. Notice needs finding 3.
- #147 done. Refused wording is plain and correct. A failed league read throws before the waiver type
  is looked at, so it cannot be read as "no budget" or "waiver order"; a missing type or budget behaves
  as before. 262 of 1,776 stored 2026 leagues state a type other than 2, all with a leftover budget.
- #212 done: off by default, single view still prices a rostered player.
- #305 done. #303 done: neither failure is cached.

INVARIANTS: defenders are scored from the stat line; the projection source is named on each read;
league format still comes from resolveLeagueContext; no cached shape changed, so no key needed a bump;
nothing built on a failure is cached. No guard or naming test was edited and no test was weakened.
The full-season and reserve examples are not covered by tests beyond the names listed.

THE PROPOSED PLAYOFF WEIGHT RULE (#148)

Sound in outline, with three corrections.
- A team with a first-round bye plays nothing this week. The rule gives this week full weight, which
  is backwards: this week should count zero, next week in full, then one half.
- The weights go into an average, not a sum. A player who helps equally every week gets the same bid.
  Only a player who is better in later weeks goes up, and one who is better now goes down.
- The proposed sentence for eliminated teams, "Spend nothing you would want to keep", is unclear.
  Better: "Your team is out of the playoffs, so this claim cannot change your season. Bid the league
  minimum if you still want him."

OWNER QUESTIONS

A. When one of your starting quarterbacks is hurt in a superflex league, the bid tool now tells you a
   replacement quarterback is worth 70 to 90 percent of your budget. Today it does that even for a
   quarterback who barely helps you. Choices: (1) keep it, but only for a quarterback who would start
   for you this week and adds at least 3 points a week; (2) keep it for any quarterback; (3) turn it
   off and price him like anyone else. My pick: 1.

B. In the fantasy playoffs the tool prices a claim on this week alone. The proposal: if your team is
   still alive, also count next week at half and the week after at a quarter, since you may not get
   there; if you have a bye, skip this week and count next week in full. If your team is out, a
   redraft league is told to bid the minimum, and a dynasty or keeper league pays only for the
   player's long-term value. Choices: approve with those corrections, or leave it at this week only.
   My pick: approve, built as its own later change.
