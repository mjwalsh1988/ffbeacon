Build R5-FAAB: manual bids after week 14, and knocked-out rivals in redraft

Design: audit/fix/reports/investigate-R5-FAAB.md. Both items built. Checked 2026-12-30, NFL week 17.
DATABASE STEP: none. DASHBOARD STEP: none. OWNER QUESTION: none.

==============================
ITEM 1. Manual bids after week 14
==============================

WHAT CHANGED
- lib/faab/outlook.ts: new lastPricedWeek. After the last regular week (14) a bid counts through
  week 17; week 18 counts alone; after week 18 no week is left. Regular season bids are unchanged.
  The engine lookup, the position curve, the player's own weeks and the week filter all use it.
  Kickers and team defenses are scored from the stored points, no longer from a map with no rule
  for them. Defenders still use idp123 on the stat line, never a stored column. The curve cache
  key is now faab-position-projections-v2, and the projection source is still part of it.
- app/tools/faab/manual-result.tsx: season-over sentences, on screen and in the live region.
- components/faab/impact-grid.tsx: manual label. app/admin/faab/faab-settings-manager.tsx: hint.
- lib/faab/manual.ts: one comment.

NEW OR CHANGED SENTENCES
- "Most fantasy playoffs have started, so this bid counts weeks 15 to 17." (real weeks)
- "Most fantasy playoffs have started, so this bid counts week 17 only."
- "The NFL regular season is over, so there are no weeks left to project. This is priced on ranking and market value, and there is no chance-to-win figure."
- "The NFL regular season is over, so there are no weeks left to project. No value source ranks defenders, so there is no bid to show."
- Label "Weeks left" is now "Weeks counted"; its unseen text " regular season weeks" is now " in this bid".
- Admin hint: "What manual mode assumes when there is no league to read a playoff start from. After it, manual mode prices the three playoff weeks that follow. 10 to 18."
- Removed, never visible: "The regular season is over, so there are no weeks left to project. This bid is based on market value alone."

BEFORE AND AFTER ON REAL DATA
33 players, through the real loader and the real result component. Redraft PPR, 12 teams, 9 starters,
100 of 100 FAAB, medium need, typical style. The reads were GET only.
Sentence A: "No weekly projections for this player right now, so this is priced on ranking and market value, and there is no chance-to-win figure."
Sentence B: "No weekly projections are published for this defender right now, and no value source ranks defenders, so there is no bid to show."
- Malik Willis, QB, projection 0.
  Before: refusal sentence, no bid.
  After: same refusal sentence, no bid.
- Justin Jefferson, WR, projection 16.26.
  Before: Recommended bid 75 to 95 FAAB. Sentence A.
  After: Empty the clip. Bid 18 FAAB, 62 percent chance to win, walk away above 86. Make sure bid 41.
- Jonah Coleman, RB, projection 13.04.
  Before: Recommended bid 75 to 95 FAAB. Sentence A.
  After: Worth a real bid. Bid 9 FAAB, 63 percent chance to win, walk away above 24. Make sure bid 26.
- Travis Kelce, TE, projection 12.28.
  Before: Recommended bid 24 to 38 FAAB. Sentence A.
  After: Worth a real bid. Bid 9 FAAB, 63 percent chance to win, walk away above 36. Make sure bid 26.
- Devaughn Vele, WR, projection 8.91.
  Before: Recommended bid 11 to 20 FAAB. Sentence A.
  After: Not an upgrade. Bid 0 FAAB, 66 percent chance to win, walk away above 0. Make sure bid 0.
- Konata Mumpfield, WR, projection 12.6.
  Before: Recommended bid 6 to 11 FAAB. Sentence A.
  After: Worth a real bid. Bid 9 FAAB, 63 percent chance to win, walk away above 35. Make sure bid 26.
- Justin Herbert, QB, projection 13.83.
  Before: Recommended bid 3 to 6 FAAB. Sentence A.
  After: Not an upgrade. Bid 0 FAAB, 61 percent chance to win, walk away above 0. Make sure bid 0.
- Mike Gesicki, TE, projection 8.4.
  Before: Recommended bid 6 to 11 FAAB. Sentence A.
  After: Not an upgrade. Bid 0 FAAB, 61 percent chance to win, walk away above 0. Make sure bid 0.
- Oronde Gadsden, TE, projection 2.42.
  Before: Recommended bid 1 to 3 FAAB. Sentence A.
  After: Not an upgrade. Bid 0 FAAB, 61 percent chance to win, walk away above 0. Make sure bid 0.
- Ka'imi Fairbairn, K, projection 8.32.
  Before: Recommended bid 1 to 3 FAAB. Sentence A.
  After: Cheap upgrade. Bid 0 FAAB, 64 percent chance to win, walk away above 2. Make sure bid 3.
- Cam Little, K, projection 9.55.
  Before: Recommended bid 1 to 3 FAAB. Sentence A.
  After: Cheap upgrade. Bid 6 FAAB, 63 percent chance to win, walk away above 14. Make sure bid 18.
- Jason Myers, K, projection 8.88.
  Before: Recommended bid 1 to 3 FAAB. Sentence A.
  After: Cheap upgrade. Bid 0 FAAB, 64 percent chance to win, walk away above 7. Make sure bid 5.
- Minnesota Vikings, DEF, projection 8.86.
  Before: Recommended bid 1 to 3 FAAB. Sentence A.
  After: Cheap upgrade. Bid 6 FAAB, 63 percent chance to win, walk away above 15. Make sure bid 19.
- Pittsburgh Steelers, DEF, projection 8.39.
  Before: Recommended bid 1 to 3 FAAB. Sentence A.
  After: Cheap upgrade. Bid 6 FAAB, 63 percent chance to win, walk away above 11. Make sure bid 14.
- Seattle Seahawks, DEF, projection 7.08.
  Before: Recommended bid 1 to 3 FAAB. Sentence A.
  After: Not an upgrade. Bid 0 FAAB, 59 percent chance to win, walk away above 0. Make sure bid 0.
- Caleb Williams, QB, projection 20.41.
  Before: Recommended bid 42 to 69 FAAB. Sentence A.
  After: Worth a real bid. Bid 9 FAAB, 63 percent chance to win, walk away above 35. Make sure bid 26.
- Geno Smith, QB, projection 0.
  Before: Recommended bid 3 to 6 FAAB. Sentence A.
  After: Not an upgrade. Bid 0 FAAB, 61 percent chance to win, walk away above 0. Make sure bid 0.
- Tommy DeVito, QB, projection 12.93.
  Before: Recommended bid 0 to 2 FAAB. Sentence A.
  After: Not an upgrade. Bid 0 FAAB, 61 percent chance to win, walk away above 0. Make sure bid 0.
- Javonte Williams, RB, projection 14.69.
  Before: Recommended bid 75 to 95 FAAB. Sentence A.
  After: Worth a real bid. Bid 9 FAAB, 63 percent chance to win, walk away above 43. Make sure bid 26.
- Jordan Mason, RB, projection 8.85.
  Before: Recommended bid 11 to 20 FAAB. Sentence A.
  After: Not an upgrade. Bid 0 FAAB, 53 percent chance to win, walk away above 0. Make sure bid 0.
- Demond Claiborne, RB, projection 0.
  Before: refusal sentence, no bid.
  After: same refusal sentence, no bid.
- Drake London, WR, projection 15.69.
  Before: Recommended bid 75 to 95 FAAB. Sentence A.
  After: Priority add. Bid 18 FAAB, 62 percent chance to win, walk away above 52. Make sure bid 41.
- Ryan Flournoy, WR, projection 8.67.
  Before: Recommended bid 3 to 6 FAAB. Sentence A.
  After: Not an upgrade. Bid 0 FAAB, 66 percent chance to win, walk away above 0. Make sure bid 0.
- Deion Burks, WR, projection 3.47.
  Before: Recommended bid 0 to 2 FAAB. Sentence A.
  After: Not an upgrade. Bid 0 FAAB, 66 percent chance to win, walk away above 0. Make sure bid 0.
- Harold Fannin Jr., TE, projection 12.49.
  Before: Recommended bid 40 to 65 FAAB. Sentence A.
  After: Worth a real bid. Bid 9 FAAB, 63 percent chance to win, walk away above 40. Make sure bid 26.
- Tommy Tremble, TE, projection 7.58.
  Before: Recommended bid 3 to 6 FAAB. Sentence A.
  After: Not an upgrade. Bid 0 FAAB, 61 percent chance to win, walk away above 0. Make sure bid 0.
- Dawson Knox, TE, projection 3.26.
  Before: Recommended bid 0 to 2 FAAB. Sentence A.
  After: Not an upgrade. Bid 0 FAAB, 61 percent chance to win, walk away above 0. Make sure bid 0.
- Devin Bush, LB, projection 0.
  Before: refusal sentence, no bid.
  After: same refusal sentence, no bid.
- Bryce Boettcher, LB, projection 5.9.
  Before: no bid. Sentence B.
  After: Not an upgrade. Bid 0 FAAB, 60 percent chance to win, walk away above 0. Make sure bid 0.
- Durval Queiroz Neto, DL, projection none.
  Before: no bid. Sentence B.
  After: no bid. Sentence B (true for him, no stored projection).
- Tim Keenan III, DL, projection 0.
  Before: refusal sentence, no bid.
  After: same refusal sentence, no bid.
- Tony Jefferson, DB, projection 7.39.
  Before: no bid. Sentence B.
  After: Not an upgrade. Bid 0 FAAB, 60 percent chance to win, walk away above 0. Make sure bid 0.
- Ameer Speed, DB, projection 1.17.
  Before: no bid. Sentence B.
  After: Not an upgrade. Bid 0 FAAB, 60 percent chance to win, walk away above 0. Make sure bid 0.
Kickers and defenses: all six project above 0. A 0 bid among them comes from comparing him with the
last startable player at his position, not from a missing projection.
The same players with the week forced to 16, 18 and 19: week 16 says "weeks 16 to 17", week 18 says
"week 18 only", and week 19 shows the season-over sentences, for a defender too. Weeks 18 and 19
ran before the sort order change under DEPARTURES; weeks 16 and 17 ran twice each after it, and
week 17 matched the list above exactly.

==============================
ITEM 2. Knocked-out rivals, redraft only
==============================

WHAT CHANGED
- lib/faab/playoff-weights.ts: new eliminatedRivalIds. It calls the existing playoffSituation for
  each other team, so there is no second test of who is out.
- lib/faab/league-faab.ts: in a playoff week of a redraft league those teams leave the interest
  count, the auction and the rival table. Unknown and bye teams stay. Their money still counts.
  Stored scores are read at most once, only when a result is late; a failed read throws.
- lib/faab/types.ts, market.ts: new rivalsOut, 0 in every other case.
- lib/faab/ladder.ts: the contested bar counts rivalsChecked plus rivalsOut, so it does not drop.
- lib/faab/reasons.ts, components/faab/market-card.tsx, rival-table.tsx, bid-result.tsx: words.
- scripts/faab-calibrate.ts: rivalsOut: 0. Without it the bar in that script would become NaN.

NEW SENTENCES (only when a team is left out)
- "5 teams are out of the playoffs. They can still bid, but this price and the chance to win do not count them."
- "1 team is out of the playoffs. It can still bid, but this price and the chance to win do not count it."
- "No other team still in the playoffs would start him."
- "1 team still in the playoffs would start him."
- "2 teams still in the playoffs would start him."
- "2 teams still in the playoffs would start him, 1 of them with a starter out."
- "No other team still in the playoffs would start him, so expect little competition."
- "2 rivals still in the playoffs would start him too, so expect company."
- "2 of the 5 other teams still in the playoffs would start him. Expect company."
- "1 of the 5 other teams still in the playoffs would start him. Light competition."
- "None of the 5 other teams still in the playoffs would start him."
- "The one other team still in the playoffs would start him."
- "The one other team still in the playoffs would not start him."
- "Nobody else still in the playoffs would start him."
- "3 other teams still in the playoffs would not start him." and "1 other team still in the playoffs would not start him."
The market card uses the "of the 5", "None" and "The one other team" sentences without the second sentence.

BEFORE AND AFTER ON REAL LEAGUES (the investigation's read-only harness)
- Redraft: 57 leagues, 171 bids. 19 changed, all downward. No value, make sure or walk-away figure rose.
- Keeper: 4 leagues, 12 bids. Every recorded field identical.
- Dynasty: 6 leagues, 16 bids. Every recorded field identical.
Every redraft bid that changed:
- 08afd83c, 12 teams, 10 out, Tyrone Tracy Jr., budget 3 of 100: value 3 to 0, make sure 3 to 0, walk away 3 to 3, rivals counted 11 to 1
- 1243db08, 12 teams, 6 out, Tyrone Tracy Jr., budget 157 of 200: value 76 to 51, make sure 95 to 95, walk away 76 to 76, rivals counted 11 to 3
- 143973ec, 12 teams, 10 out, Tyrone Tracy Jr., budget 81 of 300: value 66 to 0, make sure 81 to 1, walk away 66 to 66, rivals counted 11 to 1
- 1b88938d, 12 teams, 10 out, Shedeur Sanders, budget 5 of 200: value 5 to 0, make sure 5 to 0, walk away 5 to 5, rivals counted 11 to 1
- 1b88938d, 12 teams, 10 out, Tyrone Tracy Jr., budget 5 of 200: value 5 to 0, make sure 5 to 1, walk away 5 to 5, rivals counted 11 to 1
- 1d615217, 12 teams, 6 out, Justice Hill, budget 25 of 100: value 25 to 14, make sure 25 to 22, walk away 25 to 25, rivals counted 11 to 5
- 1d615217, 12 teams, 6 out, Harrison Wallace III, budget 25 of 100: value 21 to 0, make sure 25 to 1, walk away 25 to 25, rivals counted 11 to 5
- 3d7e4e8e, 12 teams, 8 out, Shedeur Sanders, budget 3 of 100: value 3 to 0, make sure 3 to 1, walk away 3 to 3, rivals counted 11 to 3
- 59d85d4b, 12 teams, 8 out, Shedeur Sanders, budget 90 of 200: value 19 to 0, make sure 31 to 1, walk away 64 to 64, rivals counted 11 to 3
- 47e6561f, 10 teams, 6 out, Audric Estime, budget 30 of 100: value 8 to 0, make sure 10 to 1, walk away 8 to 8, rivals counted 9 to 1
- 59d85d4b, 12 teams, 8 out, Rico Dowdle, budget 90 of 200: value 5 to 0, make sure 6 to 1, walk away 5 to 5, rivals counted 11 to 3
- 6c93e622, 12 teams, 10 out, Rico Dowdle, budget 10 of 300: value 10 to 0, make sure 10 to 0, walk away 10 to 10, rivals counted 11 to 1
- 881ea6aa, 10 teams, 4 out, Shedeur Sanders, budget 200 of 200: value 151 to 116, make sure 200 to 196, walk away 162 to 162, rivals counted 9 to 5
- 881ea6aa, 10 teams, 4 out, Sean Tucker, budget 200 of 200: value 106 to 91, make sure 133 to 133, walk away 106 to 106, rivals counted 9 to 5
- a8ba1608, 10 teams, 6 out, Jameis Winston, budget 992 of 1000: value 98 to 1, make sure 123 to 1, walk away 98 to 98, rivals counted 9 to 3
- d08f4950, 10 teams, 4 out, Jameis Winston, budget 65 of 100: value 22 to 12, make sure 28 to 24, walk away 22 to 22, rivals counted 9 to 5
- d08f4950, 10 teams, 4 out, Justice Hill, budget 65 of 100: value 40 to 34, make sure 50 to 50, walk away 40 to 40, rivals counted 9 to 5
- d08f4950, 10 teams, 4 out, Konata Mumpfield, budget 65 of 100: value 23 to 21, make sure 29 to 29, walk away 23 to 23, rivals counted 9 to 5
- e285c690, 12 teams, 6 out, Tyrone Tracy Jr., budget 84 of 100: value 28 to 11, make sure 38 to 12, walk away 32 to 32, rivals counted 11 to 5
Every keeper and dynasty bid:
- 34bcc32b, 12 teams, 6 out, Fernando Mendoza, budget 37 of 100: value 34 to 34, make sure 37 to 37, walk away 37 to 37, rivals counted 11 to 11
- 42d334ad, 12 teams, 10 out, Shedeur Sanders, budget 0 of 100: value 0 to 0, make sure 0 to 0, walk away 0 to 0, rivals counted 11 to 11
- 85f58237, 10 teams, 6 out, Shedeur Sanders, budget 60 of 100: value 0 to 0, make sure 0 to 0, walk away 0 to 0, rivals counted 9 to 9
- 34bcc32b, 12 teams, 6 out, Sean Tucker, budget 37 of 100: value 31 to 31, make sure 37 to 37, walk away 37 to 37, rivals counted 11 to 11
- 42d334ad, 12 teams, 10 out, Emari Demercado, budget 0 of 100: value 0 to 0, make sure 0 to 0, walk away 0 to 0, rivals counted 11 to 11
- 85f58237, 10 teams, 6 out, Justice Hill, budget 60 of 100: value 12 to 12, make sure 15 to 15, walk away 12 to 12, rivals counted 9 to 9
- 34bcc32b, 12 teams, 6 out, Harrison Wallace III, budget 37 of 100: value 13 to 13, make sure 18 to 18, walk away 16 to 16, rivals counted 11 to 11
- 42d334ad, 12 teams, 10 out, Stefon Diggs, budget 0 of 100: value 0 to 0, make sure 0 to 0, walk away 0 to 0, rivals counted 11 to 11
- 9d9feaf8, 12 teams, 8 out, Jameis Winston, budget 66 of 103: value 8 to 8, make sure 10 to 10, walk away 8 to 8, rivals counted 11 to 11
- 003becde, 12 teams, 10 out, Jameis Winston, budget 25 of 200: value 0 to 0, make sure 0 to 0, walk away 0 to 0, rivals counted 11 to 11
- 85f58237, 10 teams, 6 out, Harrison Wallace III, budget 60 of 100: value 0 to 0, make sure 0 to 0, walk away 0 to 0, rivals counted 9 to 9
- 01ce9304, 12 teams, 10 out, Jacoby Brissett, budget 0 of 100: value 0 to 0, make sure 0 to 0, walk away 0 to 0, rivals counted 11 to 11
- 028ce2fa, 12 teams, 8 out, A.J. Dillon, budget 22 of 500: value 0 to 0, make sure 0 to 0, walk away 0 to 0, rivals counted 11 to 11
- 9d9feaf8, 12 teams, 8 out, Tyrone Tracy Jr., budget 66 of 103: value 0 to 0, make sure 0 to 0, walk away 0 to 0, rivals counted 11 to 11
- 003becde, 12 teams, 10 out, Emari Demercado, budget 25 of 200: value 0 to 0, make sure 0 to 0, walk away 0 to 0, rivals counted 11 to 11
- 05c3a08f, 12 teams, 8 out, Emari Demercado, budget 22 of 200: value 0 to 0, make sure 0 to 0, walk away 0 to 0, rivals counted 11 to 11
- 9d9feaf8, 12 teams, 8 out, Antonio Williams, budget 66 of 103: value 0 to 0, make sure 0 to 0, walk away 1 to 1, rivals counted 11 to 11
- 01ce9304, 12 teams, 10 out, Emari Demercado, budget 0 of 100: value 0 to 0, make sure 0 to 0, walk away 0 to 0, rivals counted 11 to 11
- 028ce2fa, 12 teams, 8 out, Xavier Smith, budget 22 of 500: value 0 to 0, make sure 0 to 0, walk away 0 to 0, rivals counted 11 to 11
- 003becde, 12 teams, 10 out, Jahan Dotson, budget 25 of 200: value 0 to 0, make sure 0 to 0, walk away 0 to 0, rivals counted 11 to 11
- 05c3a08f, 12 teams, 8 out, Cooper Kupp, budget 22 of 200: value 0 to 0, make sure 0 to 0, walk away 0 to 0, rivals counted 11 to 11
- 01ce9304, 12 teams, 10 out, Mack Hollins, budget 0 of 100: value 0 to 0, make sure 0 to 0, walk away 0 to 0, rivals counted 11 to 11
- 0a2387f5, 10 teams, 6 out, Jameis Winston, budget 86 of 100: value 0 to 0, make sure 0 to 0, walk away 0 to 0, rivals counted 9 to 9
- 0a32ad68, 10 teams, 6 out, Tanner McKee, budget 47 of 200: value 0 to 0, make sure 0 to 0, walk away 0 to 0, rivals counted 9 to 9
- 0a2387f5, 10 teams, 6 out, Tyrone Tracy Jr., budget 86 of 100: value 0 to 0, make sure 0 to 0, walk away 0 to 0, rivals counted 9 to 9
- 0a32ad68, 10 teams, 6 out, Emari Demercado, budget 47 of 200: value 0 to 0, make sure 0 to 0, walk away 0 to 0, rivals counted 9 to 9
- 0a32ad68, 10 teams, 6 out, Jahan Dotson, budget 47 of 200: value 0 to 0, make sure 0 to 0, walk away 0 to 0, rivals counted 9 to 9
- 0a2387f5, 10 teams, 6 out, Jahan Dotson, budget 86 of 100: value 0 to 0, make sure 0 to 0, walk away 0 to 0, rivals counted 9 to 9

==============================
TESTS AND CHECKS
==============================
- New: lib/faab/outlook-window.test.ts, app/tools/faab/manual-result-season-over.test.tsx,
  components/faab/playoff-rivals.test.tsx.
- Added to: league-faab.calculation, ladder (contested bar guard), market, reasons.
  Fixture updates: reserve-bid (curve reads mocked, expected answers unchanged), looked-up-team.
- npx vitest run lib/faab components/faab app/tools/faab: 55 files, 788 tests, all pass.
- The new tests were also run against the committed code. The behavior tests fail there, and the
  keeper case gives the same 42, 69 and 55, so that expected answer is the old one.
- npx tsc --noEmit -p . : no errors. npx eslint on the changed files: no errors or warnings.
- npm run verify:idp-invariant: "RESULT: every sampled ordinary league is identical."
  It ran before the sort order change under DEPARTURES, which is in no League Pulse loader.

DEPARTURES
- One change the design does not have. The read that lists every player at a position
  (playerIdsAtPosition in lib/faab/outlook.ts) now sorts by week, player_id, id instead of id. In
  week 16 the new window made wide receivers hit the database time limit: the page's read failed in
  all 3 harness runs, and 2 of 12 direct reads failed. With fewer than 1,000 matches and an id sort,
  the query plan walks the whole table. The new sort follows an existing index: 0 of 12 failed beside
  those 2, and 2 of 2 harness runs pass. It returns the same set of ids. No migration.
- In the live region the season-over sentence follows "Recommended bid 3 to 6 FAAB." The report's
  test list asks for it there; its build steps name only the defender form.
- With one team checked, the rival signal is the single sentence, with no "Light competition." after it.

NOTICED, NOT FIXED
- When the reader is out as well, "2 teams are out of the playoffs" counts the other teams only.
- The manual playoff notice also shows for a chopped league, as the report's rule has it.

NOT CHECKED: the live page in a browser, or a screen reader.

## Review fixes (review-R5-FAAB.md, all six findings)

These sentences replace the ones quoted earlier in this report. No bid rule was changed.
Words shown when no team is left out are as they were.

1. A team we cannot place
- eliminatedRivalIds also returns unsure: a kept team has no known result. The market read
  carries it as rivalsUnsure. Then "still in the playoffs" becomes "that may still be in the playoffs":
  - Reasons: "5 teams that may still be in the playoffs would start him." (with ", 2 of them with a
    starter out." when it applies) and "No other team that may still be in the playoffs would start him."
  - Explanation: "4 rivals that may still be in the playoffs would start him too, so expect company."
    and "No other team that may still be in the playoffs would start him, so expect little competition."
  - Signal and market card: "4 of the 5 other teams that may still be in the playoffs would start him.",
    "None of the 5 other teams that may still be in the playoffs would start him.", "The one other team
    that may still be in the playoffs would start him." (or "would not start him.")
  - Rival table: "Nobody else who may still be in the playoffs would start him." and "1 other team that
    may still be in the playoffs would not start him."
- Reader unknown and teams left out: "We do not have the results of the last playoff round yet. This bid
  counts your lineup for week 17 only." With no team left out the old sentence stays.

2. The caveat on the bid
- Moved from the notices to the explanation, which is always open: "10 teams are out of the playoffs.
  They can still bid, but this price and the chance to win do not count them." For one: "1 team is out of
  the playoffs. It can still bid, but this price and the chance to win do not count it."
- "0 should win him." is "0 should win him against the teams we count." when teams are left out.
- Live region: "Bid 0 FAAB, 65 percent chance to win, not counting 10 teams out of the playoffs, walk
  away above 66." Copied text: "(65% to win, not counting 10 teams out of the playoffs)".
- Beyond the review: the all-leagues list had the same bare chance, so a row now says "65% to win, not
  counting 10 teams out of the playoffs".

3. Labels and headline
- Label: "No playoff team needs him" or "No possible playoff team needs him". Beyond the review, for one
  interested team: "One playoff team might want him" or "One possible playoff team might want him".
- Headline: the same two "No ..." forms. When a counted team would start him but almost never bids,
  the headline is "Little competition", since "no playoff team needs him" would be false there.

4. Reader out too: "9 other teams are out of the playoffs. They can still bid, but the chance to win does
   not count them." I added "other" to the review's words, because the reader's team is out as well.
5. Week 18, manual mode: "Most fantasy playoffs are over, so this bid counts week 18 only."
6. Admin hint: "After it, manual mode prices up to three more weeks, ending at week 18."

CHECKS
- FAAB tests (lib, components, app/tools, app/admin): 55 files, 806 tests, all pass. tsc: no errors.
  eslint: no errors or warnings. verify:idp-invariant: "RESULT: every sampled ordinary league is identical."
- Real league bids against the last build: 199 rows. The value bid, sure bid and walk-away are the same in
  all 199. 194 match on every compared field. The other 5 are in leagues 127d34fa and 05c3a08f, whose stored
  playoff results changed between the runs (4 teams with no known result before, none now), so their win
  chance and rival figures, and which team the harness picked, moved with the data. The old build was not
  rerun on the new data.
- Manual mode, week 17: the output file is identical to the last build's.
- Every sentence on those cards was scanned, and again with a knocked-out reader: 342 cards with teams left
  out (171 in each run). None says both things, none calls an unplaced team still in the playoffs, none
  says "Nobody else". The 6 without the caveat are "Not enough FAAB left" cards, which show no bid.
- Read in full: league 143973ec (Tyrone Tracy Jr.) and league 03d497aa. Justin Jefferson was not one of the
  three players the harness prices in 03d497aa, so his own card was not reproduced; the three that were
  read correctly.

OPEN
- Not checked: a browser or a screen reader.

Share image (/api/og/faab), added after the pass above
- Under "65% chance to win" the picture now says "not counting 10 teams out of the playoffs" ("not counting
  1 team out of the playoffs" for one). Same words as the copied text and the live region, from one function.
  It shows on every bid whose chance leaves teams out, not only bids of 0 or 1, as on the page.
- The link carries the count in a new optional parameter, out (0 to 99), checked last, before the request
  limit is claimed. A bad value gets the usual 400: "Invalid teams out". Without it the link and picture
  are as they were. The request limit, the order of the older checks and the failed-read handling are unchanged.
- This route has no canonical redirect, and no page shows the picture, so there is no alt text to change:
  "Share image" only copies a link.
- route.test.ts pins the list of accepted parameters so that none can name a league or a team. I added
  "out" to that list: it is a count, never which teams.
- New win-caveat.test.tsx draws the picture from the page's own link. A real picture with the longest
  figures was rendered and looked at: the line fits.

Second review (review2-R5-FAAB.md), both findings
- With teams left out, the bid card and the chart both say "The top bid from the teams we count is most likely
  between 0 and 4 FAAB." Otherwise each keeps its old sentence. No figure changed.
- The share link refuses out above 0 with k=chopped: 400, "Invalid teams out". A chopped league has no
  playoffs, and the page never writes that pair.
- Tests added for both, in playoff-rivals.test.tsx and route.test.ts.
