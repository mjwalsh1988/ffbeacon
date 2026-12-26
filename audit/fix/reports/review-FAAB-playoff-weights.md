VERDICT: do not ship as it is. Fix findings 1 to 5 first. 2 high, 3 medium, 5 low. The weight math, the bracket reading and the regular season gate are right.

FINDINGS

1. HIGH. On the day most claims are filed, no team in any league with a finished playoff round gets the new rule.
   lib/faab/playoff-weights.ts:76-80; the week comes from lib/faab/league-faab.ts:409.
   Our week rolls over at midnight Eastern after Monday night. Sleeper fills in the bracket winners later. In
   production, all 8 stored week 15 leagues last synced between 2026-12-22 06:24 and 2026-12-23 00:22 UTC still had round one
   unscored. The first scored one was synced at 08:00 UTC on 2026-12-23, 3 AM Eastern on Wednesday. So through Tuesday
   "behind" is true and everyone is told "We could not read this league's playoff bracket".
   Scenario: Tuesday Dec 22, a redraft team that missed the playoffs. It is certainly out, but it gets a normal week 16 bid
   and a false sentence. We did read the bracket; the winners were not in it yet.
   Fix, all three parts:
   a. Settle what is certain before the "behind" test. Once openingSet is true, a team whose status is "missed" or
      "eliminated" returns eliminated even when the bracket is behind.
   b. When the bracket is behind, work out the finished round from stored scores. All 8 of those leagues hold final,
      scored week 15 rows in league_matchups. Read points and is_final for the round's weeks, add both weeks of a
      two-week round, and fill w and l on a copy of the bracket. Leave a tie or a row that is not final as unknown.
      A failed read must throw or stay unknown. A bye team in round one is alive in round two without any score.
   c. Split unknown into two reasons. For the one that is left when winners are missing: "Sleeper has not posted the
      results of the last playoff round yet, so this bid is not priced for the playoffs. It counts ..."
   Tests: behind plus missed the field; behind plus lost an earlier round; behind plus a bye; behind plus final scores.
   The existing "a bracket behind the week" test asserts today's behavior and has to change with the rule.

2. HIGH. An eliminated dynasty or keeper team is still priced mostly on this week's lineup, and can be told to empty its budget.
   lib/faab/league-faab.ts:1542-1584, lib/faab/ladder.ts:321-359 and 408.
   Question B, which the owner approved, says such a team "pays only for the player's long-term value". The code only
   skips minimumOnly for it. The dynasty share is 0.15 to 0.6 by default, so 40 to 85 percent of his worth is one dead week.
   The dump is not blocked: with no playoff odds, 7 points this week sets a walk-away of at least 70 percent of
   the budget under "Empty the clip". The superflex quarterback emergency can do the same.
   The opposite also fails. If he would not start this week, isBenchOnly makes the bid the minimum and the headline
   "Not an upgrade", under a sentence that says "The bid counts his dynasty value". The test at
   league-faab.calculation.test.ts "still pays for dynasty value" checks only that walk-away is above zero.
   Fix: add assetOnly to LadderInput, true for a keeper league whose situation is eliminated or over. When set,
   worthPct is dynastyValuePct, isDumpCandidate is false, and benchOnly does not force the minimum. Give it its own
   explanation without points a week. If dynastyValuePct is null, use the minimum and say so.
   Sentences: "Your team is out of the playoffs. This bid counts his dynasty value only." and "Your team is out of the
   playoffs and we have no dynasty value for him. Bid the league minimum if you still want him."
   Tests: a 40 point week does not change the bid; no dump; a valued bench player gets a bid above the minimum.

3. MEDIUM. On a bye, the skipped week still decides several things.
   lib/faab/league-faab.ts:778-784 and 1326; lib/faab/marginal.ts:504-595.
   Only the averages use weekWeights. weeksConsidered, weeksStarting, isBenchOnly and the choice of who to cut
   (scoreRemovals takes a plain mean) use every week. A bye team reads "this week does not count" and then "Adds about
   X points a week over 3 weeks". A player who starts only in the skipped week is not called bench only. A bench player
   who fills in only this week looks costly to cut, so a more useful one can be named.
   Fix: for the alive case build the swap on allWeeks filtered to a weight above zero, and keep that same argument object
   for the breakout rebuild at 1326. The quarterback emergency test at 1487 can then read marginal.weeks[0].
   Test: a bye team reports 2 weeks, and a player who starts only in the bye week is bench only.

4. MEDIUM. The "could not read" sentence is false for a league that has no bracket.
   lib/faab/playoff-weights.ts:67-70; lib/power-pulse/load.ts:341-342.
   loadLeague turns playoff_week_start 0 into week 15. Leagues of Sleeper type 3 with elimination switched off are not
   "chopped" in our model, so they reach this code, and so do a few redraft leagues with 0 stored. From week 15 each is
   told we could not read a bracket that does not exist. The default start week is older than this change; the sentence is new.
   Fix: carry hasPlayoffs on LeagueRow (raw playoff_week_start above zero, the rule in bracketStartWeekOf). When false,
   say "This league has no playoffs set in Sleeper. This bid counts your lineup for week N only."

5. MEDIUM. The League Waivers panel does not announce the sentence. This must be fixed.
   components/faab/waivers-panel.tsx:311-318.
   A screen reader hears "Bid the minimum. Bid 0 FAAB" with no reason, while the FAAB tool gives it. The text is in the
   page, so nothing is lost, but the two panels should say the same thing.
   Fix, keeping the string that waivers-panel.test.tsx looks for:
     ? [`${report.player.name}: ${liveMessage(view, activeGoal)}`, report.playoffNote].filter(Boolean).join(" ")
   Add an assertion for playoffNote to that test.

6. LOW. The minimum bid card contradicts itself.
   components/faab/bid-hero.tsx:72-76, lib/faab/ladder.ts:532, lib/faab/league-faab.ts:1678-1682.
   With a contested player it can say "To make sure of him: 0 FAAB, 12% chance to win." It can also add "so the range is
   deliberately wide" to a single figure, or "The bid below is priced on the roster upgrade alone".
   Fix: carry minimumOnly on the report and view, hide the other-goal line and the goal choice, and skip those two notices.

7. LOW. The every-league list drops the sentence for a bench only player.
   app/tools/faab/league-panel.tsx:1110-1118. The note sits inside the second half of the ternary, so the builder's "each
   row" is not true. Fix: put the note after the ternary, for both halves.

8. LOW. "This claim cannot change the season" is not always true.
   lib/faab/playoff-weights.ts:143. A semifinal loser still plays for third place, which pays in some leagues, and other
   teams may be in a consolation or toilet bowl bracket. Treating them as out is the approved rule; only the sentence overreaches.
   Fix: "so this claim cannot win you the title" ("cannot win it the title" for a looked-up team).

9. LOW. An admin setting can break the approved half and quarter.
   lib/faab/playoff-weights.ts:101. Both are multiplied by playoffWeekWeight, which accepts 0 to 3. At 3, next round
   counts 1.5 and "gives later rounds less weight" is false. Production has no saved value, so it is 1 today.
   Fix: drop the laterWeight argument.

10. LOW, owner's choice, not part of the approved rule. Rivals are judged on this week alone, including rivals who are out
   and, for a reader on a bye, the week that reader skips (lib/faab/league-faab.ts:829-849). The expected price can
   be too high late in the playoffs. Leave it unless the owner asks.

WHAT WAS CHECKED AND IS RIGHT

Math, by hand. P is the points he adds in a week.
- Six teams, weeks 15 to 17, week 15. Seeds 3 to 6: (P15 + 0.5 P16 + 0.25 P17) / 1.75. Seeds 1 and 2 on a bye: (P16 + 0.5 P17) / 1.5.
- Round one of three with eight teams: the same 1, 0.5, 0.25. It is an average, so a player who helps equally every week
  gets the same bid as before.
- Championship week: that week only. In a two-week final both weeks count in full.
- Two-week rounds: each week carries its round's weight, so four teams over weeks 13 to 16 weigh 1, 1, 0.5, 0.5. This is
  right for an average, because the weight stands for the chance of playing that week. A two-week final after one-week
  rounds weighs 1, 0.5, 0.25, 0.25.
- Third place, fifth place and losers bracket games never make a team alive.
- No playoff settings: six teams from week 15 are assumed. A bracket with a different number of rounds gives unknown.

Regular season. The new code runs only when the week is at or past the playoff start. Before that, situation is null,
minimumOnly is false, the weights are built as before, and the quarterback test picks the current week as before. The
pinned figures for weeks 10 and 14 pass. I did not run them against the old code; the builder says they were captured there.

Sources. Settings and bracket come from the stored Sleeper league through loadLeague. A failed league or roster read
throws. A failed bracket request leaves the stored bracket alone and is not written as empty. This path caches no bid.
Format still comes from resolveLeagueContext.

Other cases. Chopped leagues skip the rule. Waiver order leagues return before it. The 3 point quarterback floor still
applies and works on a bye. The hurt starter code is unchanged. The every-league check uses the same calculation.
A league minimum of zero gives "Bid 0 FAAB", which Sleeper accepts, so "bid the league minimum" is right. Of the 169
post-season FAAB leagues stored, 12 have a minimum above zero. If the budget left is below the minimum the card shows a
bid Sleeper will refuse; that is older than this change.

REAL LEAGUES, WEEK 16 (read from stored brackets and worked by hand, not run through the tool)
- AFG, redraft, six teams, weeks 15 to 17. Rosters 3, 5, 6 and 12 are alive: week 16 in full, week 17 at half. Rosters 7
  and 8 lost, and 1, 2, 4, 9, 10 and 11 missed: bid the minimum, which is 0.
- GDK, dynasty, six teams, weeks 15 to 17. Rosters 2, 5, 6 and 7 are alive with the same weights. Rosters 1 and 4 lost and
  the other six missed: told the bid counts dynasty value and the week 16 lineup, which is finding 2.
- League a64528b9, dynasty, four teams, two-week rounds from week 13. Rosters 6 and 8 are in the last round and week 16
  counts in full. Rosters 7 and 9 play for third and are treated as out.

TESTS
vitest on lib/faab, app/tools/faab, components/faab and lib/power-pulse/playoffs.test.ts: 47 files, 656 passed. eslint on
the six files is clean. I did not run tsc. No guard or naming test under these paths was edited. The new tests assert
behavior. Not checked in a browser or with a screen reader.
