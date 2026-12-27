# Live check of https://ffbeacon.com, 2026-12-26

Signed in as the owner, Chrome viewport about 929 px wide. A narrower phone width was not tested.

- Step 1, Singleton badge save: PASS. Status badge set to "Expected to miss time" with "Save badge"; page said "Badge saved."; select returned availability = sidelined.
- Step 2, Amon-Ra St. Brown practice relay: PASS. Badge "Did not practice". The later report card under it reads "Questionable, week 16" and "Update".
- Step 2, Jeremiyah Love activation relay: PASS. Badges "Activated to roster" and "Update".
- Step 3, vrabel-titans redirect: PASS. Landed on /brief/relay/vrabel-patriots-not-seeking-qb-help, report shown.
- Step 3, micah-parsons redirect: PASS. Landed on /brief/relay/micah-parsons-active-packers-rams, report shown.
- Step 3, jalin-hyatt redirect: PASS. Landed on /brief/relay/jaxon-smith-njigba-11th-100-yard-game-nfl-record, report shown.
- Step 4, /waiver-wire: PASS. Percentages show ("of the 1742 leagues we track"). Sentence: "Counted across the dynasty Sleeper leagues synced to FF Beacon."
- Step 5, league overview (Price Check Army - Alpha Squad, 1312224160876863488): PASS. Loads, no console errors.
- Step 5, Draft: PASS. Results listed; a "Showing rookies only" notice opens on arrival.
- Step 5, Waivers: PASS.
- Step 5, Power Pulse: PASS. Tables filled.
- Step 5, Positional WAR: PASS. Tables filled. Stamp reads "Last projection, week 14, calculated Dec 13, 2026".
- Step 5, Game Plan: PASS.
- Step 5, Lineups: FAIL. Week 16 (in progress) shows "0.0 points scored" and a negative difference for players whose game has not been played. Example: Sam LaPorta (DET vs NYG, Monday night) reads 0.0, 13.7 proj, -13.7. Same for Egbuka, Tucker, Dulcich and others. Seen on two loads. The uncommitted changes in lib/league-lineups cover availability, not this.
- Step 5, My Beacon: PASS.
- Step 5, ranking board (existing, eb74bbe9): PASS. 49 players, nothing created.
- Step 5, /admin: PASS.
- Step 5, Relays manager: PASS. 9 waiting for review, none mentions Davis Allen.
- Step 5, Moderation: PASS. "Nothing needs your attention right now", no Davis Allen item.
- Step 5, linebacker page (Fred Warner): PASS. Finishes LB10, LB76, LB13; game log has Team and Opp; unplayed weeks read "Not played yet".
- Step 5, offensive player page (Josh Allen): PASS. Finishes QB1, QB1, QB2; game log has Team and Opp. Week 16 snap share shows "-".
- Step 5, week 15 Brief: PASS. Loads, no console errors.
- Step 5, /brief: PASS.
- Step 6, depth chart (Davante Adams, injured reserve): PASS. His row shows "IR" only, no role label; no sideways scroll (scroll width equals client width).
- Step 7, Stripe live webhook "FF Beacon orders" (/api/orders/webhook): PASS. Active, 14 events, all 14 requested are present, none missing. Nothing changed; signing secret not revealed.
- Step 8, client_error_reports since 2026-12-26 19:57 UTC: PASS. No rows.

## Second deploy 9838caa

Checked about 23:00 to 23:15 UTC, league Price Check Army - Alpha Squad, week 16.

- 1, Lineups unplayed players: PASS. LaPorta, Egbuka, Dulcich, Tucker, Prescott read "Not played yet", no 0.0 and no difference. Finished players show points. Scored total 62.2 matches the played starters. Chase Brown reads "0.0 points scored", "-15.1 under his projection"; his game (CIN at IND, 21:30 UTC) had kicked off and was in progress.
- 2, share of weeks played: PASS. Hurts and Lamar Jackson: "Played 67% of the weeks he was projected or ruled out for."
- 3, matchup page /matchups/16/1: PASS. Unplayed players read "Not played yet".
- 4, Who Should I Start, Hurts v Prescott: PASS. Hurts "Share of weeks played" 67% (Prescott 100%).
- 5, /, /brief, /waiver-wire, /tools, /players/josh-allen-4984, /plus: PASS. All 200, no error text found (fetched HTML, not viewed).
- 6, client_error_reports, last 30 minutes: FAIL. One row, 23:08:35 UTC, path /leagues/1312224160876863488/lineups: "Uncaught Error: Minified React error #418; visit https://react.dev/errors/418?args[]=HTML&args[]= for the full message or use the non-minified dev environment for full errors and additional helpful warnings." (hydration mismatch; written during this check).
- FOUND, outside the checklist: FAIL. Players with no projection show "(BYE)" or "on a bye" although all 32 teams play week 16. Seen: Hurts ("Jalen Hurts, QB, PHI, on a bye, scored 0.0", "NFL OPPONENT (BYE)"; PHI played HOU), Lamar Jackson (BAL plays CLE), and on the owner's roster Kraft, Pierce, McLaurin, Whittington, Deshaun Watson, Deebo Samuel, Bateman, Haynes King, J'Mari Taylor. Also shown as (BYE) on Who Should I Start. components/league-schedule/format.ts prints "(BYE)" for any missing opponent. Whether this predates the deploy was not checked.

## Third deploy 9b43ead

Vercel: Ready, built in 2m 53s. Ready about 00:37 UTC on 12-27. League Price Check Army - Alpha Squad, week 16.

- a, Lineups: PASS. No "bye" or "(BYE)" text. 19 "Not played yet". Deebo Samuel Sr. reads "SF (@ KC)", "Out". Haynes King "CAR (@ PIT)", J'Mari Taylor "JAX (@ DAL)". Hurts is not on this page.
- b, matchup /matchups/16/1: PASS. No bye text, 14 "Not played yet".
- c, Who Should I Start league tab, Hurts v Prescott (no answer recorded): PASS. Hurts "Ruled out", "PHI opponent (vs HOU)", no bye. The matchup tab says "Jalen Hurts: No game projected this week".
- d, FAAB "Misses time" line for Malik Willis: NOT CHECKED. Every league tried where he is free and can be priced has the owner out of the playoffs or chopped, and those cards show no signals (12 Angry Men, Brooklyn 99 Redraft, Vampire 2). Manual setup shows only the rough estimate. Data: shown availability 0.64, model rate 1. Seen in passing: manual setup says "No weekly projections for this player right now" although week 16 to 18 projections exist for him.
- e, league page at 304 px inner width: PASS. No sideways scroll (289 of 289). League select radius 0px, 48 px tall. Open league, copy and save buttons on one line, 48 px. Sections: one row of 7, scrolls (780 in 257).
- f, slide-out menu: PASS. Inactive icons have transparent borders; the two active icons are solid filled chips. Items are separated by muted rules (58,57,69), sections by brighter rules (108,109,120). Escape closes it and focus returns to Menu. Measured, not seen as a picture.
- g, /login (fetched without cookies): PASS. Column "mx-auto w-full max-w-md" present.
- h, /, /rankings, /players/josh-allen-4984, /tools: PASS. All 200, no error text (fetched HTML).
- client_error_reports since Ready: FAIL. One row, 00:45:47 UTC, path /season/weather (not visited by this check): "Uncaught Error: Minified React error #418; visit https://react.dev/errors/418?args[]=HTML&args[]= for the full message or use the non-minified dev environment for full errors and additional helpful warnings." An earlier row at 00:30:56, /login, is from before this commit and its stack is http://localhost:3000.
