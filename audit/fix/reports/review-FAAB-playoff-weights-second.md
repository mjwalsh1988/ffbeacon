VERDICT: close, but fix findings 1 to 4 before it ships. 0 high, 4 medium, 4 low. Both high findings from the first review are fixed. The bracket and score logic is right.

FINDINGS

1. MEDIUM. "Sleeper has not posted the results" is said when our own copy is old.
   lib/faab/playoff-weights.ts:201-206.
   68 of the 204 stored 2026 leagues with playoffs from week 15 and one-week opening rounds were last synced before
   Tuesday Dec 22. Their round one has no winner and no final week 15 score in our data, though Sleeper posted both days
   ago. Picking a league syncs it first, but pricing a bid does not (runLeagueBid, app/tools/faab/actions.ts:734), and
   the every-league check prices the stored copy when a refresh fails.
   Scenario: the tool is left open from Sunday, or the refresh fails. A team that played in round one is told Sleeper is
   late. That is false.
   Fix: change the reason to "We do not have the results of the last playoff round yet". It is also true for a tie and
   for a score that is missing. Update the test string.

2. MEDIUM. An eliminated dynasty or keeper team can be told to bid below the league's minimum.
   lib/faab/ladder.ts:379 and 500.
   The minimum is applied only when he starts this week or his worth already rounds above zero. Run by hand: minimum 1,
   dynasty worth 0, not a starter this week gives "Bid the minimum" and "Bid 0 FAAB". The same player as a starter
   gives 1, so this week's lineup still changes the bid. Minimum 5 with worth 0.3 percent also gives 0. Worth is 0
   whenever the player to cut has at least as much dynasty value, so this is common. 49 of the 531 stored 2026 dynasty
   and keeper FAAB leagues have a minimum above zero, and Sleeper refuses a lower bid.
   Fix: if (assetOnly) walkAwayDollars = Math.max(walkAwayDollars, Math.min(minBid, budget)); and leave assetOnly out of the
   condition on line 379.
   Test: minimum 1 with worth 0 gives 1, for a starter and for a bench player.

3. MEDIUM. The dynasty-only bid can be more than any rival is able to pay.
   lib/faab/ladder.ts:417-419. This is the choice the builder marked "(check)".
   The bid is his whole dynasty worth, up to all the money left. On every other bid that figure is the walk-away and the
   recommended bid is lower. Dropping the win chance is sound, because rivals are judged on this week's lineups. Budgets do
   not depend on lineups, though.
   Scenario: worth 40, the team holds 100, the richest rival holds 12. The card says "Bid 40 FAAB". Lower down,
   "The money in the room" says nobody can take him past 12. 13 wins him.
   Fix: when market.richestRivalBudget is known, set both bids to
   Math.min(walkAwayDollars, Math.max(minBid, market.richestRivalBudget + 1)). Leave the walk-away at his worth.
   Test: worth 40 against a richest rival with 12 gives a bid of 13 and a walk-away of 40.
   Owner's choice: with richer rivals the bid is still his full worth. That fits "pays only for the player's long-term
   value", and the card says it has no rival estimate, so I would leave it.

4. MEDIUM. The dynasty-only card contradicts itself about rivals.
   lib/faab/ladder.ts:505, components/faab/bid-result.tsx:124-130.
   The explanation says "We have no estimate of what rivals will pay for that." The table under it, "Who else wants him",
   still has a "Likely bid" range for each rival, taken from this week's lineups. With no rival listed it says
   "Nobody else would start him", which reads as a reason to bid nothing.
   Fix: do not draw RivalTable when view.oneBid is true. Add a render test.

5. LOW. "Worth up to" is wrong when the money left is the limit.
   lib/faab/ladder.ts:505. Worth 40 with 12 left prints "On dynasty value he is worth up to 12 FAAB to you."
   Fix: when the uncapped worth is above the budget, say "On dynasty value he is worth more than the 12 FAAB you have left."
   Use the team words for a looked-up team.

6. LOW. The one-figure card still draws the other goal and the lineup gain.
   components/faab/win-chance-chart.tsx:86-106, components/faab/bid-result.tsx:118 and 134.
   First review finding 6 asked for the other goal to go. A redraft team that is out still gets the chart with "To be sure 0"
   next to "Your bid 0". Both kinds of finished team still get "What he adds to your team" with points a week.
   Fix: skip WinChanceChart and ImpactGrid when view.oneBid is true.

7. LOW. "We have no dynasty value for him" is false if an admin turns the dynasty value setting off.
   lib/faab/league-faab.ts:1512 and 1562. dynastyValuePct is null then, whatever he is worth. The setting is on by default.
   Fix: when settings.dynastyValue.enabled is false, pass keeper: false to playoffNote. The redraft wording is true there.

8. LOW. Two of the tests in components/faab/one-bid.test.ts match source text with a pattern, so they would pass if the page
   drew the wrong thing. The waivers-panel assertion does the same, in line with that file's existing style.
   Fix: render BidResult with oneBid true and check that no goal choice appears.

WHAT WAS CHECKED AND IS RIGHT

Finding 1 of the first review, winners from stored scores. I ran playoffSituation on real brackets with the winners removed.
- AFG, six teams, fixed bracket, week 16. From scores 138.22 to 137.40 and 134.38 to 112.80: rosters 6 and 3 advance, 5 and
  12 had byes, 7 and 8 are out. This matches what Sleeper posted later.
- Harlem Globetrotters, six teams, reseeded bracket: 12 and 4 advance, 1 and 3 had byes, 5 and 10 are out. Also a match.
- Gig 'em, four teams, two-week rounds from week 13: 397.04 to 303.20 and 344.68 to 251.48. Rosters 6 and 8 advance. During
  week 14 all four are still alive. With one of the two weeks missing, only the teams in that game are unknown.
- Two rounds late at once in a fixed bracket: week 17 comes out right, and the fifth and third place games never revive a team.
- All stored leagues, 2023 to 2026: 1,308 opening round games have both a posted winner and final scores. The higher score
  matches the winner in every one. The 8 leagues synced on Tuesday Dec 22 all have final scores, so all 8 now resolve.
- Ties: the code declines to guess and does not read a tiebreak setting. Only the two tied teams are unknown. Two ties are
  stored, both from 2023.
- With no scores at all, bye teams stay alive and teams that missed stay out.
- All 210 stored 2026 brackets name every playoff team, byes included, so "missed" comes from the bracket and not the standings.

Stale or missing scores. Only rows marked final with a real Sleeper score are used, so a Sunday snapshot counts as missing. A
failed read throws. A posted winner always beats a score. A stat correction can flip a very close game until the
bracket is next synced. No bid is cached, so nothing built on the old answer lasts.

Finding 2. No win chance, no "Empty the clip" on the card, never above the budget, and the player's own week does not change the
bid. With no dynasty value the bid is the minimum and the sentence says so. "Empty the Clip" is still set in the
unused aggressionLabel field when the bid is 60 percent or more of the money left, but no component shows it.

Findings 3 to 9. 3, 4, 5, 7, 8 and 9 are done as specified. 6 is partly done (finding 6 above).

Regular season. The pinned bids for weeks 10 and 14 pass. I also read every changed line: each new branch needs the playoff start
week to have arrived. marginal.weeks[0] is always the current week there, so the quarterback test is the same. I did not
run the old code beside the new.

lib/power-pulse/load.ts. The change adds one optional field, hasPlayoffs, because loadLeague turns a missing start week into 15
and the FAAB tool could not tell the difference. Only lib/faab reads it, and it is not part of any cache key. Power Pulse
results do not change. npm run verify:idp-invariant: "every sampled ordinary league is identical" (20 leagues). The
lib/power-pulse/settings.ts change in the tree belongs to other work and was not reviewed.

Sentences. Apart from findings 1, 5 and 7, each is true where it shows. The FAAB tool and League Waivers both announce the
sentence, and every row of the every-league list includes it. The copy is within the CLAUDE.md rules.

WHAT REAL TEAMS WOULD BE TOLD TODAY, WEEK 16
- AFG, redraft: 3, 5, 6 and 12 are "still in the playoffs", with week 16 in full and week 17 at half. The other eight are "out of the
  playoffs, so this claim cannot win you the title", minimum bid 0.
- Harlem Globetrotters, dynasty: 1, 3, 4 and 12 are still in, with the same weights. The other eight get dynasty value only.
- Gig 'em, dynasty: 6 and 8 are "in the last playoff round", week 16 in full. The other eight, including 7 and 9 who play for
  third, get dynasty value only.

TESTS
vitest on lib/faab, components/faab, app/tools/faab and lib/power-pulse: 71 files, 924 passed. No guard.test.ts or naming.test.ts was
edited. I did not run tsc or eslint. Not checked in a browser or with a screen reader. No database writes.
