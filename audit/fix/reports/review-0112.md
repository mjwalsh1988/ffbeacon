REVIEW OF ISSUE 112: real leg 1 scores in two-week playoff rounds

VERDICT
Safe to ship. No high or medium findings. Four low findings; finding 1 (the zero rule) is worth fixing first because its stated reason is not true of the stored data. The builder's worry about the other simulator users does not hold: none of them can redraw a played leg.

Checks run: vitest on lib/power-pulse, 24 files and 259 tests passed. Typecheck passed. Read-only counts on production league_matchups. Bracket shapes were checked by tracing the code, not by running extra simulations. I did not run npm run verify:idp-invariant, which CLAUDE.md asks for after an engine change.

FINDINGS

1. Low. A real zero is replaced by an average score, and the reason given for it does not occur.
File: lib/power-pulse/engine.ts lines 575 to 586. Test: lib/power-pulse/engine.playoffs.test.ts, "never counts a missing leg 1 score as zero".
The comment says a final 0 is how a score Sleeper never gave is stored. The sync would do that, but the original Sleeper object is kept in metadata, and none of the 534,020 stored rows has null points there. Every stored 0 is a 0 Sleeper sent.
Scenario: a finalist with a full roster starts nobody in leg 1 and scores 0 while the opponent scores 130. The page draws the finalist's leg 1 from its average, about 110, so a nearly lost final looks close.
How often: see THE ZERO CHOICE below. It is rare, so this does not block shipping.
Exact change: let the loader separate the two cases.
- lib/power-pulse/load.ts, loadCompletedResults: add raw_points:metadata->points to the select, and skip a row when raw_points is null. No stored row is null, so the form figures do not change.
- lib/power-pulse/engine.ts: change "if (played && result.points > 0)" to "if (played)". Replace the last sentence of the comment with "A score Sleeper never gave is left out by loadCompletedResults, so a 0 here is a real 0."
- Test: keep the missing row case comparing with the average, and assert that a stored 0 against 120 lowers roster 3's title odds. Add a loader test that a null raw score is left out.
If the rule stays as built, correct the comment, because it states something the data does not show.

2. Low. The model version covers this fix only if it goes out with issue 13.
File: lib/power-pulse/default-settings.ts lines 381 to 384.
HEAD has pp-13. The uncommitted pp-14 was raised for issue 13 and its note does not mention issue 112. Shipped together, every row rescores and nothing is wrong.
Scenario: issue 13 is deployed first and this later, both as pp-14. A row already stamped pp-14 keeps the redrawn leg 1 until something else makes it stale, up to 12 hours.
Exact change: if both ship in one deploy, add to the pp-14 note: "Also, a playoff week already played enters the simulation as its real score." If they ship separately, raise this one to pp-15 with its own note.

3. Low. The new tests are real but cover only a two-team final.
File: lib/power-pulse/engine.playoffs.test.ts lines 138 to 181.
By reading: without the fix, the first test fails because before and after are equal. Without the currentWeek limit, the second fails. Without the zero check, the third fails. The week 14 case proves little, since the simulator never reads a regular season week before the current one.
Not covered: a four-team bracket with two weeks in every round, a settled earlier round, and a chopped league.
Exact change: add two tests.
- Round type 2, four teams, playoffs from week 15, current week 18, a stored bracket with both semifinals won. Give a semifinal loser huge real scores in weeks 15 and 16 and assert its title odds are 0. Give one finalist a big week 17 lead and assert title odds above 0.95. This pins both the week arithmetic and the stored bracket winning over scores.
- A chopped league with a final result in a playoff-numbered week gives the same output as one without it.

4. Low, wider than this issue. A commissioner's score override is ignored.
File: lib/league-matchups.ts line 506, which stores m.points and never reads custom_points.
Scenario: a commissioner corrects a leg 1 score from 137.72 to 166. We use 137.72 as certain. Of the final rows, 43 carry an override, and 2 of those are in playoff weeks, both in one-week-round leagues.
This was already true of every page that reads stored scores. Do not fix it here. If wanted, make it a separate issue at the sync, after confirming how Sleeper applies the override.

Comment only: the note on TeamWork.simWeeks (engine.ts lines 270 to 274) still says it matches the lineup totals except in the live week. Add "and a playoff week already played, which holds its real score".

WHAT I CHECKED AND FOUND CORRECT

Used once, and only when final. loadCompletedResults reads is_final rows only. The engine keeps weeks from playoffWeekStart to currentWeek - 1, so the live week cannot be overwritten, even if a row was already final and the current week later resolved lower. Weeks are map keys and each round reads its own weeks, so a leg cannot count twice. In leagues that play every round over two weeks, all 255 scored final rows from the playoff start week on equal that week's starter points, so Sleeper's second leg is not a running total. A sigma of 0 returns the score exactly.

Points per week, spread, position output, form and the weekly preview are unchanged. The preview shows only weeks from the current one on.

Bracket shapes, with S as the first playoff week:
- Type 0: four teams play S and S+1. Six and eight teams play S, S+1 and S+2.
- Type 1: four teams play S, then a final over S+1 and S+2. Six and eight teams play S, S+1, then a final over S+2 and S+3.
- Type 2: four teams play S and S+1, then S+2 and S+3. Six and eight teams add S+4 and S+5.
- Leg 1 played: real leg 1 plus the live or projected leg 2.
- Round fully played but the stored bracket is behind: the real totals decide it. This improves on the old redraw, and it applies to one-week rounds too.
- Byes: a team on a bye can have a real score for round one, but no round one game reads it. True for fixed and reseeded brackets.
- Reseeding changes who meets, not which weeks a round reads.

Settled rounds. The simulator checks the stored winner, then the eliminated list, before it reads any score, so a real bracket result always wins. Stored production brackets agree: one league past its two-week first round has winners filled in, and one last synced during leg 2 of its first round has none.

Caching. A failed matchup sync, unanswered weeks, no schedule and no rosters all return before the engine runs. A failed results read throws, and refreshPowerPulse records the error without writing rows. The results read is far below the 1,000 row cap. If one leg 1 row is simply absent, that team falls back to its average, as before.

THE ZERO CHOICE
Final rows with exactly 0 in playoff weeks:
- One-week-round leagues: 259 of 23,624.
- Two-week-final leagues: 0 of 420.
- Two weeks every round: 25 of 138, and 24 of those had no players. The other one was not paired in a game.
Across all leagues, 74 of the playoff zeros were in a paired game, and all 74 had no starters set. Only 6 of them had players on the roster, in 2 leagues from 2024 with one-week rounds. The engine already leaves out rosters with no players. So no stored two-week playoff game has a case where this rule would change a title contender's odds. The choice is harmless today, but the real 0 is the case that can happen and the missing score has not been seen.

OTHER USERS OF THE SIMULATOR
None is affected. Each simulates only when a regular season week is still unplayed: week at or after currentWeek and before playoffWeekStart. A leg has been played only when currentWeek is past playoffWeekStart. Both cannot be true, so these tools show no simulated odds in the playoffs.

- FAAB tool, lib/faab/league-faab.ts lines 669 to 698. The shared what-if returns null on an empty list (lib/power-pulse/what-if.ts line 122). Not affected. The visible playoff problem there is the false schedule notice and zero-weighted later weeks, covered by approved issue 148. The owner wants to approve the weighting rule first.
- Trade evaluation, lib/trade-impact/evaluate.ts lines 737 to 763. Same guard, and the gap is reported as season over. Not affected.
- Positional WAR upgrade, lib/positional-war/upgrade.ts lines 505 to 523. Same guard, and it refuses with no-season-left. Not affected.
- League breakdown and start/sit impact, lib/breakdown/league-impact.ts lines 368 to 385 and 476 to 503. It calls simulateSeason directly, but only when upcoming.length > 0. Not affected. Its unclear playoff message is approved issue 1215.

Approved issue 51 covers a different fault in the same four tools: they ignore fixed brackets and division seeding.

Recommendation: change nothing in these four now. A shared helper would have one real caller. If issue 148 or later work makes a tool simulate during the playoffs, move the engine's loop at that point into lib/power-pulse/what-if.ts as:

export function playedPlayoffWeeks(
  results: readonly { week: number; points: number }[],
  playoffWeekStart: number,
  currentWeek: number,
): WeeklyDistribution {
  const out: WeeklyDistribution = new Map();
  for (const r of results) {
    if (r.week >= playoffWeekStart && r.week < currentWeek) {
      out.set(r.week, { mean: r.points, sigma: 0 });
    }
  }
  return out;
}

That version assumes finding 1 is done. The new caller must also pass the stored bracket facts, as the engine does. It must add these weeks after working out the team's average, because buildSimTeams averages every week in the map and a real score would skew it.

TIMING
Six-team leagues that start in week 14 with a two-week final play leg 1 in week 16 and leg 2 in week 17. Fifteen stored 2026 leagues that have drafted have that shape, so the fix is most visible if it is live before week 17 begins.
