Review of issue 20: a week the player already missed shown as his next game

VERDICT
No regression that blocks shipping, and it fixes the finished-week case correctly. But apply findings 1, 2 and 3 before the commit. Finding 1 breaks a CLAUDE.md rule in the component this diff edits. Finding 2 means the headline bug is still visible today on well known players. Finding 3 brings the bug back for part of the player pool next summer.

FINDINGS, MOST SEVERE FIRST

1. Medium. A missing projection is shown as a 0.0 total.
Where: components/player-profile/weekly-projections.tsx lines 118, 124 and 180.
Scenario: the summary and week buttons are gated on cards.length, but a card exists for any upcoming row, including one with no points. When every upcoming row has null points, the card reads "Rest of season pts 0.0", "Per game -", "Weeks left 0", then a grid of buttons showing "-". CLAUDE.md says a null projection is never shown as zero.
Scale (read-only query, week 16 on, Sleeper source, PPR): 474 of the 1,120 offensive players with 2026 rows have upcoming rows and no points in any of them. Mostly older than this diff, but the diff's new empty state was meant to cover it and misses it. 127 of the 474 had points in earlier weeks, and the cutoff now removes those weeks.
Exact change: replace cards.length > 0 with upcomingWeeks > 0 in all three places. upcomingWeeks already counts only weeks with points in the active scoring. The opponents stay visible in the game log lower on the tab, so nothing is lost.
Test to add in weekly-projections.test.tsx: cards with points null, upcomingWeeks 0 and totalPoints 0; expect the "No upcoming projections" sentence and neither "0.0" nor "Weeks left".
Issue 1243 (approved) covers the dashes only, not the 0.0 total.

2. Medium. In the live week, a player who sat out a finished game still shows it as next.
Where: lib/player-profile.ts line 684, called from overview-tab.tsx line 189 and stats-tab.tsx lines 100 and 111.
Scenario: true in the data now. For the Thursday week 16 game (HOU and PHI), 17 players have a stored projection and did not play, 16 of them at 0. They include Saquon Barkley, Jalen Hurts and David Montgomery. By the code, their pages say "Next game, Week 16, 0.0" until Tuesday 12:00 AM Eastern, and week 16 counts in the rest of season total, per game and weeks left.
Approved issue: none found that covers it. 584 is the same idea on the lineup upgrade what-if, 125 is byes in the comparison tool, 19 is the projection rebuild. It belongs here. The defender profile already handles it with his team's last played week (lib/player-profile/defender.ts, lastPlayedWeek).
Exact change:
a. In lib/player-profile/game-log.ts, which already imports kickoffKey, add a pure helper finishedGameWeeks(rows, schedule, nowMs) returning a Set of weeks. A week is in the set when schedule.kickoffs[kickoffKey(r.week, r.team)] exists, is not a placeholder, and nowMs is at or past kickoff plus GAME_LENGTH_MS (4 hours, exported from lib/league-schedule/win-chance.ts).
b. Treat a kickoff at exactly 12:00 AM Eastern as a placeholder and ignore it. All 16 week 18 games are stored that way today (2027-01-10 00:00 Eastern). Without this rule, week 18 would vanish at 4 AM on game day.
c. Add an optional finishedWeeks set to ProjectionClock, and in upcomingProjectionRows also require !clock?.finishedWeeks?.has(r.week).
d. In stats-tab.tsx, build the set from the schedule already loaded at line 95. In overview-tab.tsx, call loadSeasonScheduleCached(projections.season) after the wave (hourly cache, already read by the game log below it). Pass { ...seasonClock, finishedWeeks } in both, only when projections.season equals the clock's season.
Tests: Thursday game over and not played gives week 17 as next; Sunday game not started stays week 16; a midnight kickoff drops nothing; an unknown team drops nothing.
A player who did play but whose stats have not landed is also dropped after 4 hours, which is right.

3. Medium. Weeks of an earlier season still count as upcoming.
Where: lib/player-profile.ts lines 670 to 672, pinned by lib/player-profile-projections.test.ts lines 163 to 173.
Scenario: today 18 players (12 from 2024, 6 from 2025). It grows on its own. The clock's season becomes 2027 when the first 2027 projections are stored. From then, any player with no 2027 rows and a missed 2026 week goes back to "Next game, Week 5" of 2026.
The verifier note says to drop nothing when the clock names another season. That is right for a later projection season and wrong for an earlier one, which is over by definition. This departs from the note's literal wording.
Exact change:
function firstOpenWeek(proj, clock) {
  if (!clock || clock.season === null || proj.season === null || proj.season > clock.season) return 1;
  return proj.season < clock.season ? Number.POSITIVE_INFINITY : clock.currentWeek;
}
seasonStarted then becomes true for those players, which is correct.
Tests: change the "names another season" case from 2027 to 2025, and add one where the clock says 2027 and the 2026 rows give an empty list.

4. Low. The wider card now appears for players whose projections ended years ago.
Where: components/player-profile/stats-tab.tsx line 103.
Scenario: 104 offensive players have nothing newer than 2024 or 2025. Before, only the 18 with an unplayed week could show the card. The other 86 now gain a "2024 Outlook" or "2025 Outlook" section saying "actual overlays as games play". Their game log has the same season.
Exact change: const hasProjections = projections.rows.length > 0 && (seasonClock.season === null || projections.season === null || projections.season >= seasonClock.season);
With finding 3 applied this also hides the card for the 18.

5. Low. After week 18 the kept card uses in-season wording.
Where: weekly-projections.tsx lines 160 and 164; accuracy-stat-cards.tsx lines 72 to 95.
Scenario: a player who played 5 games still gets a "Pace total" stretched over every projected week, and "actual overlays as games play", for a season that is over.
Exact change: pass a seasonOver prop (clock season equals projections.season and currentWeek above 18). When true, use mode="historical" on AccuracyStatCards, which shows the actual total against the projected total, and drop the line at 160. This can be a follow-up before week 18 ends.

6. Low. The beat rate uses Sleeper's week and the cutoff uses the calendar.
Where: stats-tab.tsx lines 202 and 440 to 457.
Effect: lib/projection-run-window.ts records that Sleeper's week moves later than the calendar. In that gap a missed week has left the upcoming list but is not yet counted as a miss. The rate is briefly one week short and corrects itself. Nothing false is shown. Safe to leave.
If wanted: when seasonClock.season equals currentSeason, use { season: currentSeason, lastCompletedWeek: seasonClock.currentWeek - 1 }, and keep liveWindow as the fallback.

7. Low. Test gaps.
The tests are real: they run the actual functions and render the actual component, and the missed-week test would fail on the old code. Nothing tests that either tab passes the clock, so removing that argument would go unnoticed. The null-points case in finding 1 is also untested.

8. Note. Wording.
"No upcoming projections on file for this player." matches the overview text, but approved issue 757 removes "on file" and does not list this new copy. Use "No upcoming projections for this player." here and update the test, or add this line to 757. ASCII and tone are otherwise fine.

WHAT WAS CHECKED AND IS RIGHT

Cutoff timing, apart from finding 2: a week stays current until 12:00 AM Eastern after its last kickoff.
- Before Thursday, between games and on Monday night: the live week stays.
- Tuesday 12:00 AM: it goes.
- Preseason: currentWeek is 1, so nothing drops and the label is "Full season".
- Playoffs and offseason: 19, so every week drops, until next season's projections arrive (finding 3).
- The 2026 calendar has a kickoff for every game in all 18 weeks, so the calendar path answers. Week 18's placeholder still rolls over correctly, after Sunday January 10.

Caching and rendering: no harm. app/players/[slug]/page.tsx is already force-dynamic, so there was no static page to lose. The clock is cached per request only (React cache), not across requests. It adds three small reads in sequence, run beside the existing wave. I timed two of them at about 0.1 ms each in the database; the third reads one season of kickoffs. The projection rows stay in the day-long cache, and the cutoff is applied outside it. Sleeper is called only if the calendar is empty or has a gap.
If the clock's season read fails, nothing is dropped, so the old behavior returns for that one view. If the calendar read fails, it falls back to Sleeper.

Projection source: the resolved source is still named in the read and the cache key. The clock reads Sleeper rows only to learn the season, which its own comment explains. Reader format and tight end premium still apply. The cached row shape did not change, so no key bump is needed. The v1 to v2 bump in player-profile-cache.ts is for the defender profile and belongs to another task.

Other consumers: the only callers of this summarizeProjections and upcomingProjectionRows are the two tabs. lib/league-projections.ts has an unrelated function of the same name. The player share image contains no projection. A search of app found no use of these functions or of nextGame in the llms routes. Who Should I Start and Beacon Breakdown do not use these rows; Breakdown reads from the same clock's current week. Neither appears to handle finding 2's case: Breakdown starts at the current week, and the start/sit loader has no kickoff check. I did not trace those two further.

Deviation 1, the card shows whenever there are rows: sound for the current season, because the accuracy chart and beat rate would otherwise vanish after week 18. Limit it as in finding 4.
Deviation 2, the overview panel hides with no weeks left: sound. The panel already hid itself when there was nothing upcoming, the summary sentence drops its clause, and the statistics tab says it in words.
The gradedWeeks change is correct: it keeps the old behavior now that seasonStarted can be true for a player who has not played.

Accessibility of the changed parts: the h2 and its section label are unchanged, each figure is one text node, nothing is hidden at a small width, no empty list or empty dl is left behind, and buttons keep their 44 px height and names. The new sentence is plain static text, which is right for a server-rendered state.

CHECKS RUN
- vitest on lib/player-profile-projections.test.ts and components/player-profile: 4 files, 56 tests, all passed.
- npm run typecheck: clean.
- Read-only selects only. Not checked in a browser. Lint, the full test suite and the build were not run.
