Investigation: shown availability rate after the projection accuracy regrade
2026-12-26. Read only: no code changed, nothing written to the database, no script run.

VERDICT
The stored figures are right. The runbook's expected numbers belong to a different row.
0.67, 0.67 and 0.65 are the blended rows (season is null, source sleeper), and those rows hold
exactly that. The 2026 rows (0.3571, 0.3571, 0.2857) are also right: the unweighted share for 2026
alone, and no page reads them. Ruled-out weeks are counted the right way round. The error is in
RELEASE-RUNBOOK.md lines 624 to 627: step d says "for 2026", its query does not pick a row, and
"the season the page shows" is wrong because the page shows no single season.

A separate fault turned up on the league Lineups page. See OTHER FINDINGS, 1.

STORED ROWS (pts_ppr, computed 2026-12-26 22:09:59 UTC)
Shown rate, with the old availability_rate in brackets:
- Jalen Hurts: blended sleeper 0.6707 (1); 2026 0.3571 (1); 2025 1 (1); blended ffbeacon 0.2195 (1)
- Lamar Jackson: blended sleeper 0.6659 (1); 2026 0.3571 (1); 2025 1 (1); blended ffbeacon 0.2405 (1)
- A.J. Brown: blended sleeper 0.6456 (0.961); 2026 0.2857 (1); 2025 0.9375 (0.9375); blended ffbeacon 0.2363 (1)
The 2026 row is the same for both sources.
So 0.67 and 0.65 match only the blended sleeper row. They are not 2025, not availability_rate, and
not 1 minus anything.

HOW IT IS COMPUTED (lib/calculate-projection-accuracy.ts)
- accumulate(), lines 822 to 872. A week with a projection above zero and a stat row goes in the
  denominator, and in the numerator when gp is above 0. A week with no projection and availability
  'out' (2026 on, week finished) goes in the denominator, and in the numerator only when gp is
  above 0.
- toInsert(), lines 929 to 937: (played + ruled out but played) / (projected + ruled out).
  weeks_ruled_out is the plain count of ruled-out weeks.
- The design is that ruled-out weeks stay IN this denominator (migration 0411's column comment,
  build-M-DATA-03-1.md). They leave only availability_rate, beat_rate and the multiplier.
- Season rows weigh every week 1. The blended row weighs 2026 at 1, 2025 at 0.45, 2024 at 0.2, and
  halves a 2026 week for every 8 weeks before the last played week (16). The live settings row does
  not override these.
- Week 16 is not finished: its last kickoff is 2026-12-29 01:15 UTC. Ruled-out weeks 16 to 18 are
  not counted. Byes have no projection row.

WEEK BY WEEK, 2026 (same weeks for both sources)
Jalen Hurts, bye 10
- Played (projected, gp 1): 1, 2, 3, 4, 5
- Ruled out (projection 0, 'out', gp 0): 6, 7, 8, 9, 11, 12, 13, 14, 15. That is 9.
- Not counted yet: 16, 17, 18, all 'out'
- 2026 row: 5 / (5 + 9) = 0.3571
Lamar Jackson, bye 13
- Played: 1, 2, 3, 4, 8. Week 8 is a real appearance: one snap, one pass, no points stored.
- Ruled out: 5, 6, 7 (no stat row), 9, 10, 11, 12, 14, 15 (gp 0). That is 9.
- Not counted yet: 16, 17, 18, all 'out'
- 2026 row: 5 / (5 + 9) = 0.3571
A.J. Brown, bye 11
- Played: 1, 6, 7, 10
- Ruled out: 2, 3, 4, 5 (gp 0), 8, 9 (no stat row), 12, 13, 14, 15 (gp 0). That is 10.
- Not counted yet: 16, 17, 18, all 'out'
- 2026 row: 4 / (4 + 10) = 0.2857
No week is both played and ruled out for these three.

BLENDED SLEEPER ROW, recomputed in SQL from the live rows
Weights: 2024 at 0.2 a week, 2025 at 0.45 a week, 2026 decayed.
- Hurts: played 15 x 0.2 + 16 x 0.45 + 1.633 = 11.833. Ruled out 5.809.
  11.833 / 17.642 = 0.6707. Matches.
- Jackson: played 17 x 0.2 + 13 x 0.45 + 1.748 = 10.998. Ruled out 5.518.
  10.998 / 16.516 = 0.6659. Matches.
- Brown: played 13 x 0.2 + 15 x 0.45 + 1.746 = 11.096. Projected 11.546 (one 2025 week missed).
  Ruled out 5.642. 11.096 / 17.188 = 0.6456. Matches.

SIX MORE PLAYERS (sleeper; 2026 row, then blended row; all recomputed and matching)
- Josh Allen: played all 15 weeks he was projected for, week 16 included. 1 and 1.
- Kirk Cousins: played weeks 1 to 15 with no bye, because he was traded. 1 and 1.
- Bijan Robinson: played all 14, bye 11. 1 and 1. He is 'out' for week 16, which is not finished.
  Once it is, his 2026 row becomes 14 / 15 = 0.933.
- Jahmyr Gibbs: played 13, out in week 14. 13 / 14 = 0.9286, blended 0.955.
- Ja'Marr Chase: played 13, marked out in week 4 but played it (gp 1, 5.7 points). Counted as
  played, as designed: 14 / 14 = 1. Blended 1.
- Puka Nacua: played 7, out in 3, 10, 12, 13, 14, 15. 7 / 13 = 0.5385, blended 0.748. See OTHER
  FINDINGS, 2.

WHAT A READER SEES
lib/projections/shown-availability.ts line 46 reads season is null, for the projection source the
page uses. Our own engine is off (the live settings have no beaconProjections entry and the default
is off), so that source is sleeper.
Read from the code and data, not opened in a browser. "Share of weeks played" is 67% for Hurts, 67%
for Jackson and 65% for Brown on:
- /tools/who-should-i-start: the player cards and the Reliability tab. The tab adds "Ruled out for 9
  more weeks." The rate also feeds the "Safer floor" call and the comparison meters.
- the player window on league matchup pages.
Nobody sees 36% or 29%.

FIX
None to the code or the data. In RELEASE-RUNBOOK.md, line 624 should say "Check the shown rate on
the blended row, the one the pages read", the query should add
  and a.season is null and a.source='sleeper' and a.scoring='pts_ppr'
and line 627 should drop "for the season the page shows".

OTHER FINDINGS, not caused by the regrade
1. The league Lineups page (/leagues/[id]/lineups) still shows the old rate. Its player window is the
   same component and prints "Share of weeks played", but lib/league-lineups/build.ts line 284 fills
   it from accuracy.availabilityRate. For Hurts it reads "Played 100% of the weeks he was projected
   for", while the matchup page says 67%. build-M-DATA-03-1.md says this file does not print the
   rate. It does, through components/league-lineups/lineup-board.tsx line 524.
   Smallest fix, copying lib/league-schedule:
   - lib/league-lineups/data.ts: call loadShownAvailability beside loadAccuracy at line 454, and at
     line 904 for free agents, with the same ids, scoring keys and source. Pass the map into the
     build input, and merge it for free agents as line 921 does for accuracy.
   - lib/league-lineups/build.ts: add an optional shownAvailability map to BuildLineupInput. At line
     284 use its rate first and fall back to accuracy.availabilityRate. Set availabilityRuledOut
     from its weeksRuledOut, as lib/league-schedule/matchup.ts lines 322 and 323 do.
   - lib/league-lineups/build.test.ts: one case with the map (rate 0.67, 9 weeks) and one without
     (the old rate). Check that projected points are the same in both.
2. A finished week with a projection but no stat row is skipped (line 841), not counted as missed.
   In 2026 weeks 1 to 15 that is 4 player-weeks among QB, RB, WR and TE, one each for 4 players.
   Nacua's week 2 is one: his 2026 share would be 7 / 14 = 0.50, not 0.5385. Too small to act on now.
3. If our own engine is switched on, these figures drop at once to about 22%, 24% and 24%, because
   its blended row holds 2026 only. That is worth knowing before the switch.
