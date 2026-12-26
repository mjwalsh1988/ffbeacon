Verifier notes for COPY-05. All 60 quoted Before texts were read at their cited lines. The test files were searched for a distinctive fragment of the quoted texts; the only pinned one is COPY-05-50. Paths are relative to the project root. "otc" below means app/tools/on-the-clock.

### COPY-05-01
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes
- Reason: otc/player-spotlight.tsx:49 and 55 hold "Pure Value" and "Roster Need", and line 296 uses them as the spoken heading prefix whenever the card has no title of its own. The intro at on-the-clock-client.tsx:3505 and 3508, page.tsx:193 and written-sections.tsx:37 all say Best Available and Team Need. recommend.ts:949 to 954 sets a title only in the compete and rebuild modes, as the finding says.
- Fix check: safe as proposed. No test pins either label. In compete and rebuild modes the first card still will not say Best Available, so the mismatch is only partly closed there. The title "Best value for a contender" is pinned in lib/on-the-clock/recommend-points.test.ts:216 and 231, so leave it.
- Duplicate of: none

### COPY-05-02
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: wizardSteps in lib/draft-tracker/wizard.ts:62 always returns five steps and draft-wizard.tsx:327 prints "Step 1 of 5". The page says four. The save claim stays true: draft-wizard.tsx:148 to 157 stores answers in the browser on every change.
- Fix check: safe as proposed. Correct the page description at app/my-beacon/draft-tracker/new/page.tsx:14 ("four short questions") at the same time.
- Duplicate of: none

### COPY-05-03
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: otc/available-list.tsx:200 starts on "recommended" when an ordering exists, so the helper is wrong in the normal case. Lines 248 to 251 build a summary that states the live sort order, and it is visible above the table.
- Fix check: safe as proposed.
- Duplicate of: none

### COPY-05-04
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: otc/rosters-rankings.tsx:177 depends only on showMine, while lines 132 to 141 reorder the teams by Draft Pulse when that button is on. The text is then wrong. The pressed buttons at lines 186 to 225 state the view and the order.
- Fix check: safe as proposed.
- Duplicate of: none

### COPY-05-05
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The text is at on-the-clock-client.tsx:3503 to 3510 and is longer than two definitions need. It sits above both cards for the whole live draft.
- Fix check: safe with this change: write "Best Available is the highest FF Beacon value left." because "the best value left" can be heard as the best bargain. Keep the two names in their existing emphasized spans, and apply COPY-05-01 with it.
- Duplicate of: none

### COPY-05-06
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The text is at on-the-clock-client.tsx:2557 and lists the stages that the picker groups already name. "Look up a username" is the real button label (components/sleeper-handle/identity-card.tsx:56).
- Fix check: safe as proposed. Tests press the button by that name but do not pin this sentence.
- Duplicate of: none

### COPY-05-07
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The text is at on-the-clock-client.tsx:2558. The After line keeps the action and all three stages.
- Fix check: safe as proposed.
- Duplicate of: none

### COPY-05-08
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The text is at on-the-clock-client.tsx:2729 to 2731. The groups in league-picker.tsx:53 to 69 have their own headings and hints, and the completed hint already lists results, grades, trades and awards.
- Fix check: safe as proposed.
- Duplicate of: none

### COPY-05-09
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The text is at username-gate.tsx:122 to 125. On the connect step it repeats the paragraph above it. The same form also opens inside the saved username card, where that paragraph is absent, so keeping a short version is right.
- Fix check: safe as proposed. Keep the element id otc-username-help.
- Duplicate of: none

### COPY-05-10
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The text is at league-picker.tsx:172. The flag is set in app/api/on-the-clock/leagues/route.ts:234 to 236 when a stage passes its cap and leagues are dropped, so "Not every league is listed" is accurate and clearer.
- Fix check: safe as proposed.
- Duplicate of: none

### COPY-05-11
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: league-picker.tsx:207 is titled "No leagues with a draft found." and the body at 208 starts by saying it again. A failed lookup takes the separate error branch at line 200, so the After text does not hide a failure.
- Fix check: safe as proposed.
- Duplicate of: none

### COPY-05-12
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The text is at pool-notice.tsx:171 and 172, inside the dialog's spoken description. The heading and the message line above it already say which pool is shown.
- Fix check: safe as proposed. Keep the emphasized span around the format label.
- Duplicate of: none

### COPY-05-13
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: feature-off-notice.tsx:12 says the tool is switched off and line 15 says the room is closed. The component is used at otc/page.tsx:162 and in app/leagues/[league_id]/draft/page.tsx:255, and the After text reads correctly in both.
- Fix check: safe as proposed.
- Duplicate of: none

### COPY-05-14
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The caption at available-list.tsx:348 names overall rank as sortable, but no header button sorts by it (lines 359 to 408). It also leaves out our order and projected points. Each sort button has its own spoken name.
- Fix check: safe as proposed.
- Duplicate of: none

### COPY-05-15
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: available-list.tsx:138 states the same percent twice and refers to a position on screen ("the number to his left"). The projection is shown above the chip, not to its left, at lines 525 to 537, so the direction is wrong too.
- Fix check: safe as proposed. Keep the leading space inside the sample text.
- Duplicate of: none

### COPY-05-16
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The text is the spoken part of a dash at player-spotlight.tsx:429, under the label "Projected". The glossary (T3) sets "No projection".
- Fix check: safe as proposed.
- Duplicate of: none

### COPY-05-17
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The text is at player-spotlight.tsx:443. The full label "Beats projection" is always spoken (lines 144 to 153), so the short reason is still understood.
- Fix check: safe as proposed.
- Duplicate of: none

### COPY-05-18
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: player-spotlight.tsx:338 prints this under the label "Market ADP" when we have no pick of our own to compare. The After text spells the abbreviation out, which helps a listener.
- Fix check: safe as proposed. It appears only when beaconPick is missing, so ADP stays unexplained on cards that show "We take him at" plus a pick.
- Duplicate of: none

### COPY-05-19
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The text is there, but the problem is bigger than wording. In lib/on-the-clock/recommend.ts a missing team still returns a player (lines 963 to 989). A card is empty only when the pool has no available players (line 696) or when Team Need is switched off in admin (line 709). So "once we can detect your team" is untrue in every empty state, and the After text repeats that untrue promise.
- Fix check: safe with this change: do not use the proposed After. Show the reason the engine already supplies, {data.reason}, in the empty branch at player-spotlight.tsx:379. It reads "No ranked players are available in this pool yet." or "Team Need is turned off. Best Available is your signal."
- Duplicate of: none

### COPY-05-20
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The sentence is at draft-radar.tsx:203 and is awkward. The After line starts with a bare "est:" and never says it means estimated, so a listener is no better off.
- Fix check: safe with this change: "Est means estimated: the player has no Sleeper ADP, so he is placed by FF Beacon rank."
- Duplicate of: none

### COPY-05-21
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: draft-pulse-board.tsx:254 to 256 says "expected wins". The project rule and glossary T1 set "projected wins". The After text keeps the lineup, the scoring, the weeks and the reason there are no odds.
- Fix check: safe as proposed.
- Duplicate of: none

### COPY-05-22
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The text is at draft-pulse-board.tsx:261 and shows when the league's scoring settings are empty (lib/on-the-clock/pulse-service.ts:225). It is technical. Every figure here is a projection, so "these points are estimates" loses the real warning, that the league's own scoring was not used.
- Fix check: safe with this change: "We do not have this league's scoring settings yet, so these points may not match your league's scoring."
- Duplicate of: none

### COPY-05-23
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The text is at draft-pulse-board.tsx:284 and 285. The column is titled "Thinnest slot" (line 514), so "the slot column" does not match it.
- Fix check: safe as proposed. COPY-05-28 adds a sentence to the same paragraph, so edit both together.
- Duplicate of: none

### COPY-05-24
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The text is at draft-pulse-board.tsx:298 and 299, and "the one above" depends on position on the page. Naming Draft Pulse is clearer.
- Fix check: safe with this change: "so this order can differ from Draft Pulse", since the two orders may match.
- Duplicate of: none

### COPY-05-25
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The text is at draft-pulse-board.tsx:313 and 314 and needs a second read. The After text keeps both directions and the usual cause.
- Fix check: safe as proposed.
- Duplicate of: none

### COPY-05-26
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: draft-pulse-board.tsx:674 to 676 gives both ranks and then the difference between them. The quote leaves out that the same paragraph goes on at lines 677 to 679 with a plain reason for the gap.
- Fix check: safe with this change: keep the {" "} and the sentence at lines 677 to 679, which carries the direction in words. Remove the places variable at line 653. Keep startsBetter, which is still used.
- Duplicate of: none

### COPY-05-27
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes, the text is on line 508 inside the header that opens on 507
- Reason: The header has no full term in its cell, and the glossary (T10) sets "Pts/wk" for a column title. The hidden caption at line 494 gives the full term once, but not on each cell.
- Fix check: safe as proposed. The pattern is already in available-list.tsx:399 and 400.
- Duplicate of: none

### COPY-05-28
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The header is at draft-pulse-board.tsx:517, does not wrap (line 479) and is the widest title in a scrolling table. "Beats proj" is the glossary short form.
- Fix check: safe as proposed, as long as all three parts go in: short visible text, hidden full name, and the added note at line 284 for sighted readers. Edit with COPY-05-23.
- Duplicate of: none

### COPY-05-29
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The column prints startersFilled to one decimal (line 545), which is an average over the remaining weeks (lib/on-the-clock/draft-pulse.ts:460). Only the hidden caption explains it. The header alone does not.
- Fix check: safe as proposed. Sighted readers still get no explanation, because only the spoken name changes.
- Duplicate of: none

### COPY-05-30
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The text is at draft-pulse-board.tsx:402 to 404 and is roundabout. The next sentence, at lines 406 to 408, covers defensive picks separately and is not touched.
- Fix check: safe as proposed. Keep the closing template quote and the leading space of the sentence that follows.
- Duplicate of: none

### COPY-05-31
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The text is at draft-grades.tsx:94 to 97 and defends the method. Each row already says "ranked X of Y in this draft".
- Fix check: safe with this change: "Curved against the other teams in this league." The score also blends in a fixed scale (absoluteBlend, lib/on-the-clock/draft-grade.ts:467 and 468), so "against this league only" overstates it. Keep the leading space in the in progress sentence.
- Duplicate of: none

### COPY-05-32
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The text is at draft-grades.tsx:101 and 102. The After line keeps which two parts are missing and why. The footnote at line 199 still explains that the other parts take the weight.
- Fix check: safe as proposed.
- Duplicate of: none

### COPY-05-33
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The text is at draft-grades.tsx:199 to 201. The rule and both examples are kept, and they match draft-grade.ts:395 and 420 and the reweighting at lines 537 to 541.
- Fix check: safe as proposed.
- Duplicate of: none

### COPY-05-34
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: draft-grades.tsx:55 opens with a fragment. The After line says what is awaited and matches the card title above it.
- Fix check: safe as proposed.
- Duplicate of: none

### COPY-05-35
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The text is at on-the-clock-client.tsx:3949 and is stiff. It shows only for snapshots older than version 2 (line 3946). Newer drafts are locked too and do have grades, so the general After sentence "Locked drafts are not graded later" can mislead.
- Fix check: safe with this change: "It will not be graded now. New drafts are graded automatically."
- Duplicate of: none

### COPY-05-36
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The text is at on-the-clock-client.tsx:3979 to 3982. The After text keeps what is listed, which values are used and what to look for.
- Fix check: safe as proposed.
- Duplicate of: none

### COPY-05-37
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The text is at draft-extras.tsx:24 and 25, and "rarer than it sounds" has no figure behind it. The panel shows whenever the list is empty, which also happens before the reader's first pick and when a pick has no value (lib/on-the-clock/draft-recap.ts:73 to 86), so both versions can be untrue then.
- Fix check: safe with this change: "None of your picks passed on a player with a higher FF Beacon value." That stays true in the empty cases as well.
- Duplicate of: none

### COPY-05-38
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The text is at rankings-awards.tsx:162 and 163 and uses two figures of speech. The After line keeps the fact.
- Fix check: safe as proposed. The same line shows on a finished, locked draft, where nothing updates. That was already so.
- Duplicate of: none

### COPY-05-39
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: draft-complete.tsx:417 says "Draft complete" and 423 says "Your draft is in the books", so the last sentence is a third statement of the same thing.
- Fix check: safe as proposed. otc/draft-complete.test.tsx checks the grades line and the onward link, not this text.
- Duplicate of: none

### COPY-05-40
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The text is at draft-complete.tsx:474. It is also inaccurate: the best and worst pick tiles measure against the Sleeper ADP market (lib/on-the-clock/surplus.ts), not the other teams. "Grades and ranks" is narrower and closer to the truth.
- Fix check: safe with this change: "Grades and ranks compare you with the other teams in this league." This drops "only", for the reason given in COPY-05-31.
- Duplicate of: none

### COPY-05-41
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: draft-complete.tsx:354 and 366 are as quoted. Surplus is the player's value minus the market value of that slot (surplus.ts:118), so "worth more" and "worth less than that slot usually brings" are both right. The label "Your steepest reach" helps a little, but "above the market price" can still be heard as praise.
- Fix check: safe as proposed.
- Duplicate of: none

### COPY-05-42
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The two versions are at draft-complete.tsx:396 and 397 and are wordy. The After for line 396 drops the plain statement that the reader's defensive picks are among those left out, which is the reason that version exists.
- Fix check: safe with this change: line 396 "Your players with a weekly projection. The rest are not in your lineup score. That includes defensive picks, because Draft Pulse covers offense only." Line 397 as proposed.
- Duplicate of: none

### COPY-05-43
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: draft-complete.tsx:504 states a length nobody measured, and slow drafts run for days. LOOK_BACK has exactly four entries (lines 264 to 288), so "Four ways" is right.
- Fix check: safe as proposed. The number has to change if a view is added.
- Duplicate of: none

### COPY-05-44
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The text is at draft-complete.tsx:569 to 572 and is number 19 on the glossary's longest list. The After line keeps the three benefits and uses "projected wins".
- Fix check: safe as proposed.
- Duplicate of: none

### COPY-05-45
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: draft-complete.tsx:560 uses "journey", which is on the owner's banned list. It is a small label above the heading "League Pulse", so "Next up" reads correctly before it.
- Fix check: safe as proposed.
- Duplicate of: none

### COPY-05-46
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The text is at draft-complete.tsx:234. The After line keeps what the page shows.
- Fix check: safe as proposed.
- Duplicate of: none

### COPY-05-47
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The text is at draft-complete.tsx:239. The After line keeps the action and the two grades and drops an unsupported "routinely".
- Fix check: safe as proposed.
- Duplicate of: none

### COPY-05-48
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The text is at trade-analyzer.tsx:82. All three pricing rules survive in the After line, and it agrees with the rookie version at line 74.
- Fix check: safe as proposed.
- Duplicate of: none

### COPY-05-49
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The text is at trade-analyzer.tsx:444 to 446. The After line keeps choosing, picking a side, removing, and how placed picks are marked.
- Fix check: safe as proposed.
- Duplicate of: none

### COPY-05-50
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: trade-analyzer.tsx:422 says "Click", which the glossary rules out, next to "Choose from a list" at line 421. A search of app, components, lib, supabase and scripts found no other use except the test.
- Fix check: safe with this change: update the button name at otc/signed-out-callbacks.test.tsx:86 in the same commit, or that test fails. The id "board" must stay.
- Duplicate of: none

### COPY-05-51
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The text is at add-asset-dialog.tsx:133 and 134 and is roundabout. The After line is wrong in some cases: this message also shows for a pick already made whose player has no value (lib/on-the-clock/trade-assets.ts:216), and for a pick past the end of the board (line 230). Nobody is "expected there" in either.
- Fix check: safe with this change: "This pick cannot be added. There is no player with an FF Beacon value for it."
- Duplicate of: none

### COPY-05-52
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The text is at add-asset-dialog.tsx:126 and 127. The report does list the estimated assets (signal-check-report.tsx:137 to 141), so the promise holds.
- Fix check: safe with this change: show it only when the pick can be priced (asset.simulated && !unresolvable). A pick past the end of the board is marked simulated and has no price (trade-assets.ts:226 to 232), so today it shows this line and the cannot be added line together, and "it is priced as" would contradict the second one.
- Duplicate of: none

### COPY-05-53
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: report-format-dialog.tsx:162 is the fallback when the server sends no message of its own, and 166 is the network failure text. Both break the glossary's error rules.
- Fix check: safe as proposed. The server's own rate limit text (app/api/on-the-clock/report-format/route.ts:133) also has "Please" and can lose it at the same time.
- Duplicate of: none

### COPY-05-54
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The text is at app/my-beacon/draft-tracker/page.tsx:66 to 69 and says "Tap". "Yours or gone" matches the row buttons Mine and Gone (available-players.tsx:410 and 424).
- Fix check: safe with this change: end with "so it works in person or on any other site." The formats and team counts are limited, so "works for any draft" claims slightly too much.
- Duplicate of: none

### COPY-05-55
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: available-players.tsx:92 says "No value" on a phone and 389 speaks "No value from" plus the source on a wide screen. The project rule and glossary T4 set "No market value". It is one fact with two wordings.
- Fix check: safe as proposed. The source is still named in the ordering line and the settings card.
- Duplicate of: none

### COPY-05-56
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The caption is at available-players.tsx:257 to 259. Each row's buttons already have full spoken names with the player and the action (lines 406 and 416 to 420).
- Fix check: safe as proposed.
- Duplicate of: none

### COPY-05-57
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: draft-room.tsx:588 says "Start the board over" and the confirm button at 714 says "Clear the board" for the same action. No other code or test uses the first wording.
- Fix check: safe as proposed. The confirm box still explains that the picks are cleared and the draft is kept.
- Duplicate of: none

### COPY-05-58
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The text is at draft-wizard.tsx:355 to 357 and is read with the select through aria-describedby. The After line keeps what changes and where the values come from.
- Fix check: safe as proposed. Keep the paragraph id.
- Duplicate of: none

### COPY-05-59
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The text is at draft-wizard.tsx:447 to 449 and is read with the number field. The example kept in the After line is right: with 12 teams, pick 13 is 2.01.
- Fix check: safe as proposed. Keep the paragraph id.
- Duplicate of: none

### COPY-05-60
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The text is at saved-drafts-list.tsx:76 to 85. Saved drafts are stored on the account, so "continue on any device" stays true.
- Fix check: safe as proposed, keeping the link on "Set up a draft".
- Duplicate of: none

## Not checked
- The live site and any rendered page. No finding depends on a live response, so no request was sent.
- Text stored in the database, including Signal Guide text that may quote the old labels ("Pure Value", "Click the draft board", "Start the board over").
- No test was run. Tests were searched by text fragment only.
- The headings and descriptions in the file's "Flagged for SEO" list, except app/my-beacon/draft-tracker/new/page.tsx:14, which was read and does say four questions.
