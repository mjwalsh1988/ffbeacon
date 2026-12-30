Review R5-FAAB: manual bids after week 14, and knocked-out rivals in redraft

VERDICT: the arithmetic of both items is right and does what the design and the owner's rule ask. Fix findings 1 and 2 before release: they are sentences that are false or contradict each other on real leagues today. 0 high, 2 medium, 4 low.
Checked 2026-12-30, NFL week 17, on the working tree and on live data (reads only).

FINDINGS

1. MEDIUM. When playoff results are missing, the card contradicts itself and calls unknown teams "still in the playoffs".
   Where: lib/faab/league-faab.ts:803-826 and 1740-1746, lib/faab/playoff-weights.ts:231-237, and every new "still in the playoffs" sentence (reasons.ts, ladder.ts describe, market.ts playoffRivalSentence, rival-table.tsx, market-card.tsx).
   What: outRivals is filled while the reader's own situation is still "unknown", and teams that are "unknown" stay as rivals. The words treat every kept team as confirmed alive.
   Real case: league 03d497aa, 12 teams, one-week rounds from week 15, last synced December 17. Week 17 is the final, so at most two teams are alive. For Justin Jefferson the card says all of these:
   - "We do not have the results of the last playoff round yet, so this bid is not priced for the playoffs."
   - "5 rivals still in the playoffs would start him too, so expect company."
   - "6 teams are out of the playoffs. They can still bid, but this price and the chance to win do not count them."
   The second is impossible, and the first and third disagree.
   How common: 78 of the 171 redraft bids I priced, in 26 of 57 leagues. These are the stored rows. A pick of an already stored league did not look to be resynced in the part of actions.ts I read, so readers should be able to reach it.
   Fix: keep the price rule. Return from eliminatedRivalIds whether any kept rival is unknown. When one is, use words that hold, such as "5 teams that may still be in the playoffs would start him." When teams were left out and the reader is unknown, drop "so this bid is not priced for the playoffs" and say only that it counts the lineup for week 17. Add tests for both. The current tie and missing-score tests check the rivals and the notice, not these sentences.

2. MEDIUM. The one sentence that makes a 0 or 1 bid honest is hidden on a phone and missing from what is announced and copied.
   Where: lib/faab/league-faab.ts:1740; components/faab/bid-result.tsx:147-173 draws notices inside the "More detail" disclosure, which is closed below 1024 px. components/faab/bid-view.ts liveMessage and copyText do not carry it.
   Real case: league 143973ec, Tyrone Tracy Jr., 81 of 300 FAAB left. The value bid goes from 66 to 0. The open part of the card says "Bid 0 FAAB", "65% chance to win" and "0 should win him." Ten teams, one of them holding 300, are left out of that 65 percent. With all eleven counted, a 0 bid wins 20 percent. A phone or screen reader user hears the 65 percent with no caveat.
   The bid follows the approved rule. The placement is the problem.
   Fix: put the caveat in the explanation, which is always visible, and add a short clause to liveMessage when rivalsOut is above 0, for example "not counting 10 teams out of the playoffs". Do not repeat it in the notices.

3. LOW. "Nobody else needs him" is still the signal label when teams were left out (lib/faab/market.ts:213-217).
   Case: league 08afd83c, Tyrone Tracy Jr. Eight of the eleven other teams would start him; the ten knocked-out ones are no longer checked. The label says nobody needs him. 102 of the 171 bids carry the label with teams left out. The ladder headline of the same name (ladder.ts:731) can do the same, though no bid in my run showed it.
   Fix: with rivalsOut above 0 use "No playoff team needs him" (subject to finding 1), and the same for the headline.

4. LOW. The new notice is not true of the minimum bid shown to a reader who is out (league-faab.ts:1740, situation "eliminated").
   Case: league 046b63d3 says "Bid the minimum" and then "this price and the chance to win do not count them." The price there is the league minimum whoever is counted. Only the chance to win depends on the rival model.
   Fix: for seasonDone, say only "9 teams are out of the playoffs. They can still bid, but the chance to win does not count them." The test "get the notice beside the minimum bid" needs the new words.

5. LOW. The week 18 notice is out of date (lib/faab/outlook.ts:389-397). In week 18 it says "Most fantasy playoffs have started, so this bid counts week 18 only." By this code's own rule the three playoff weeks end at week 17.
   Fix: when currentWeek is past lastRegularWeek + 3, say "Most fantasy playoffs are over, so this bid counts week 18 only."

6. LOW. The admin hint is wrong for part of the range it allows (app/admin/faab/faab-settings-manager.tsx:945). With the setting at 16, 17 or 18 there are two, one or no weeks left, not three, and week 18 on its own is not mentioned.
   Fix: "After it, manual mode prices up to three more weeks, ending at week 18."

BEFORE THIS CHANGE, WORTH KNOWING
- In week 14 the manual window is week 14 alone, so a player on a bye that week still gets "No weekly projections for this player right now" and the old rank estimate. Seen with Javonte Williams and the week set to 14. Next season's week 14 will show it.
- The market card prints "0 regular season weeks left." in the playoffs.

ITEM 1, CONFIRMED
- Windows with the live setting of 14: week 13 counts 13 to 14; week 14 counts 14; week 15 counts 15 to 17; week 16 counts 16 to 17; week 17 counts 17; week 18 counts 18; week 19 and after count none. After week 18 the calendar answers 19, and its Sleeper fallback answers past week 18 in the postseason, so the season-over branch is reached.
- Bids as value / make sure / walk away, redraft PPR, 12 teams, 9 starters, 100 of 100. I ran the real loader with the week forced, then the bid code directly:
    Player              week 14       week 15       week 17       week 18
    Justin Jefferson    18/41/90      18/41/89      18/41/86      18/41/88
    Harold Fannin Jr.   9/26/27       9/26/44       9/26/40       9/26/41
    Travis Kelce        18/41/56      9/26/41       9/26/36       9/26/45
    Jonah Coleman       18/41/49      9/26/39       9/26/24       18/41/48
    Drake London        18/41/51      6/21/17       18/41/52      9/26/42
    Caleb Williams      6/21/21       6/21/23       9/26/35       0/0/0
    Konata Mumpfield    6/15/12       6/16/13       9/26/35       6/18/14
    Cam Little, K       6/11/9        6/19/15       6/18/14       0/5/5
    Vikings, DEF        6/13/10       6/14/11       6/19/15       0/0/0
    Justin Herbert      0/0/0         0/0/0         0/0/0         0/0/0
  I see no jump that comes from the window alone. Each move follows a change in his average or in replacement level. London's week 15 to 17 average is 11.3, against 14.6 in week 14. Kelce and Coleman drop a step because the "let us guess" competition setting moves in steps with the size of the upgrade, as it did before.
- Against a real league (03d497aa, budget set to 100, week 17), 16 players tried. Jefferson 12/15/12, Fannin 16/20/16, Javonte Williams 32/56/46, Coleman 21/31/28, Caleb Williams 13/16/13, London 6/8/6; Kelce, Mumpfield, Herbert, Vele, Mason, both kickers and both defenses 0. The large gaps come from the roster: Jefferson adds 1.3 points a week to that lineup and 7.4 over the last startable receiver, which is what manual mode measures. The two defender rows could not be priced there. In the other two leagues I tried, the team priced was out of the playoffs and every bid was the minimum.
- Kickers and defenses use the stored points. In weeks 15 to 18 those are the same in all three scorings for both sources (0 differences in 648 rows). A kicker row with no points stays null and is not counted.
- Defenders are scored with idp123 on the stat line through lib/league-scoring.ts. A stored column is never used.
- A null projection stays null and is shown in words. The season-over sentences reach the screen and the live region, for a normal player and a defender.
- Each read of player_weekly_projections in outlook.ts names one source. The player id read is fixed to Sleeper on purpose, as before. The resolved source, both week bounds and the scoring are in the curve cache key. Version v2 covers the kicker and defense figures; the cached shape did not change, and old entries sit under the old key.
- The manual scoring base comes from the format slug the form passes in. This diff does not touch how that slug or the value source is chosen.

THE SORT CHANGE, CONFIRMED
- The order is week, player_id, id, and id is the primary key, so pages cannot skip or repeat rows. The filters are the same, so the set of ids is the same.
- Paging is really used: receivers in weeks 15 to 17 are 1,263 rows, and page two returned 263.
- In the lateral join shape I believe PostgREST sends, the plan for the old id sort walks the primary key of the whole table. The new sort uses idx_player_weekly_projections_source_lookup and page two took 45 ms. No new index is needed.

ITEM 2, CONFIRMED
- Elimination is read through playoffSituation and playoffStates. No second test was written. In all 239 stored brackets this season the field size matches the league's setting, so "missed the playoffs" is not a guess there.
- Redraft means not dynasty format and not Sleeper type 1 or 2. All 1,780 leagues stored this season have a type, so the unknown case does not occur today. A league with neither would be treated as redraft. A failed read of the league row throws. The board comes from resolveLeagueContext.
- I ran the comparison again with the rule switched off in memory: 57 redraft leagues, 171 bids, 19 changed, all down. No value, make sure or walk-away figure rose. One bid lost its "empty the clip" mark and none gained it. Every recorded field was identical in 12 keeper and 16 dynasty bids.
- The contested bar counts rivalsChecked plus rivalsOut, and the test shows the guard matters.
- Budget sentences still count every team, so "nobody left in the league can outbid you" stays true.
- Two low bids, defensible under the approved rule once finding 2 is fixed:
  - 6c93e622, Rico Dowdle, 10 to 0. He adds 0.6 points a week, the one other finalist would not start him, 96 percent at 0.
  - a8ba1608, Jameis Winston, 98 to 1. He adds 1.1 points a week, 1 of 3 kept rivals would start him, 97 percent at 1.
- By code and tests: a reader who is out still gets the minimum; no playoffs, no bracket, playoffs over, chopped, and the regular season all leave nobody out.

ADMIN AND SCRIPT
- One hint changed in the admin screen. The stored setting still means the last regular season week. scripts/faab-calibrate.ts gained rivalsOut: 0, which it needs or the contested bar would be NaN. No default setting changed.

ACCESSIBILITY
- The rival table keeps its caption, column headers and row headers. Each figure is one text node, and nothing was removed at a breakpoint. "Weeks counted" with the unseen words "in this bid" reads correctly. The caveat in finding 2 can be reached on a phone, but only by opening "More detail".

CHECKS
- npx vitest run lib/faab components/faab app/tools/faab: 55 files, 788 tests, all pass.
- npm run verify:idp-invariant: "RESULT: every sampled ordinary league is identical."
- npx eslint on lib/faab, components/faab, app/tools/faab, app/admin/faab and the script: clean.
- npx tsc --noEmit: one error, outside this piece, lib/league-bulk-sync.test.ts:188.
- No guard or naming test changed. No test was weakened: reserve-bid now mocks the curve reads and keeps its two expected answers.

NOT CHECKED
- The live page in a browser or with a screen reader.
- How each FAAB entry point decides to resync a league that is already stored.
- Weeks 13 to 16 used today's stored projection rows and injury tags, not the ones readers had in those weeks.
