MD-T091 browser pass 4 (2027-01-01, local dev server on port 3000, signed in)

Short look at the newest changes. No code edited. Nothing deleted.

Server: the brief asked for a restart. It was NOT done: this agent did not start the process on port 3000 (PID 27964) and may only stop programs it started. Testing ran against it as it was. It is still running.

Method: desktop viewport 1524 x 871. Phone = same-origin popup 376 px wide; 1366 and 1280 = popup resized. Popup results are DOM measurements, not pictures. Speech was read from live regions and names from aria-label and the find tool.

FAULTS, by severity

No high or medium faults.

1. Low. Phone: the Drafted stamp covers two turn-order squares.
Steps: 10 team snake, seat 10, 376 px, draft the first of two picks in a row (pick 30 then 31, and 50 then 51).
Measured (px): stamp x 212-330, y 110-156. Square "4" x 208-232, square "3" x 236-260, both y 131-155. So most of "4" and all of "3" are covered. Clock digits (y 45-87) and the progress bar (y 163-169) are not covered.
Desktop: covers nothing of the clock, digits or squares (stamp x 1128-1246, y 74-120).

2. Low. Results: "Best steal of the draft" reads as contradicted further down.
Steps: /mock-draft/uxkq99hs2y/results, Value by pick and Steals of the draft.
Seen: headline De'Von Achane, "26 places past his rank"; the list below has Tyler Shough, "Steal, 35 places". Probably ranked by a round or ADP weighting (not checked in code), but the page does not say so.

3. Low, observation. Desktop: the search box and player table moved 47 px down and back twice (search top 817 to 864 and back, table 1005 to 1052) while computer teams were picking (picks 12-29, queued players present, "Available players" heading still). Not at the start of a turn. The element causing it was not identified.

Notes
- Phone, after your own pick at a back to back turn (pick 30 to 31), the "Available players" heading moved 39 px (576 to 615 in the viewport). The Best available card above it had changed player. Not the computer-to-you turn start.
- The queue announcement says "added to your queue, number 1." from a list row and "added to your queue." from the player card.
- Right after a mouse or keyboard press the button shows "Remove" (pointer or focus still on it); "Queued" shows once it leaves.
- Dev-only, likely slowness: "Your mock drafts did not load" once on first landing load (Try again worked). One Resume failed with "That did not work. Check your connection and try again."; the retry worked.

PASSED

1. Create: setup form to loading page (three steps, Working / Done / Next, focus on h1) to lobby; 10 teams present; appears once in My drafts. "Create the room now" at 376 px: same loading steps, lobby with 12 teams, no sideways overflow.

2. Queue button (spotlight, list row, player card, phone list, phone card sheet):
- Not queued: "+ Queue", name "Add [player] to queue" (no plus sign in it).
- Queued: check mark and "Queued", name exactly "Queued. Press to remove [player] from queue."
- Mouse hover and keyboard focus: "Remove", white on red (rgb 185 45 20), name unchanged. Hover was desktop only; phone focus and press checked.
- Widths identical in every state: spotlight and card 105.56 x 44, list row 94 x 44, phone card 105.6 x 44, phone spotlight 289 x 44. x position and row size unchanged.
- Focus stayed on the button after each press. One announcement per change.
- Day edition (list row): same labels, widths and behavior; back to night.

3. Draft: computers at Instant, own picks at 10, 11, 30, 31, 50, 51, 70, 71, then autopick to pick 150.
- "You drafted X" spoken once for each own pick, including back to back turns.
- Turn start, computers to you: phone search box held (422 to 423 px); desktop with the table in view, heading moved 1 px, search and table 0 px.
- Queue warning box: "3 players in your queue may not last to pick 30." with three names and Draft buttons.
- "Should be there": 21.3 px clear of the next figure at 1524, 1366 and 1280 (9 rows measured at each).

4. Results: your review has no best pick sentence that disagrees with Best picks. Old room mpb33k8qlo no longer says Walker, and reads "Tied for 1st of 12 teams" in headline, review, award and grade list. New room shows "Tied for 7th of 10" twice. No "points of value" text. Breadcrumb "Mock Draft / Draft room / Results", no code. My drafts shows grade and place; no "No grade to show."

5. Landing at 376 px: sample pause and play work; document height 13475 before, paused, playing and after it ended ("Play again"). "Likely gone" art fits (text x 61-132 in box 16-144) and is not clipped at 1524. The new copy read normally.

6. Nice Pick panel (own pick, Justin Herbert): role=group named "Nice pick", photo hidden, button "Close Nice pick"; focus not taken; spoken once inside the "You drafted" line; Escape closed it and focus stayed where it was.

NOT TESTED
- A steal panel for another team's pick (none appeared).
- Real screen reader, real phone, phone pictures.
- Sign-out views, removal and multi-person paths.

ROOMS
- Created uxkq99hs2y "MDT91B4 A", 10 teams, 15 rounds, finished (150 picks).
- Created lfi65aqfih at phone width (default name "mjwalsh's mock draft"), then closed through the room's own Close the room.
- Not touched: 8ukwjxximv open lobby.

SETTINGS CHANGED
- Read chat aloud restored: room mpb33k8qlo, Off to All messages, confirmed after reload. The setting is per room; new rooms already default to All messages.
- Edition switched to day and back to night.
- Autopick switched on for your own team in uxkq99hs2y (now finished).
- Queue adds and removes in uxkq99hs2y.
