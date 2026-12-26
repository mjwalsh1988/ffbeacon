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
