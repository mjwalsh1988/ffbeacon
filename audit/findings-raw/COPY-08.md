Covered: helper text, labels, notices, errors and spoken labels in Signal Scout, Long Shot, Would You Rather?, the games page, the Brief feed and edition chrome, Ask BEAM, the Signal Guide panel and its question form, and the guide contents list. Code reading only.

Text in curly braces stands for a value the page fills in. Before text that spans several code lines is joined with single spaces, and HTML codes are shown as the character they print.

### COPY-08-01
- Category: Microcopy
- Severity: Medium
- Title: The sign-in message says nothing else needs an account, which is not true
- Before: "Nothing else on FF Beacon is behind a sign-in. The rankings, the tools and the other game stay open."
- After: "Most of FF Beacon works without an account."
- What is wrong: A guest who runs out of free votes is told nothing else on the site needs a sign-in. Long Shot needs an account for every round, and the same page's side panel says some parts need a free account. "The other game" is also out of date, because there are now three games.
- Location: app/games/would-you-rather/sign-in-gate.tsx:73-74 (/games/would-you-rather)
- Evidence: app/games/long-shot/page.tsx:84 shows only a demo and a sign-in button when nobody is signed in. app/games/page.tsx:94 says "Long Shot needs one for every round". app/games/would-you-rather/page.tsx:257 says "Some parts need a free one."
- How checked: code trace only
- Proposed fix: Replace the paragraph with the After text.
- What the fix could break: Nothing found. A search of the test files for this wording found no match.
- Needs database change: no
- Effort: small
- Confidence: high, the two statements contradict each other in the code

### COPY-08-02
- Category: Microcopy
- Severity: Low
- Title: Games page says "Both are free" above three games
- Before: "Both are free, both run on the same data behind the rankings board."
- After: "All free, and built on the same data as our rankings."
- What is wrong: The list under this line now holds three games, so "both" is wrong. A visitor may wonder which one is not free.
- Location: app/games/page.tsx:133 (/games)
- Evidence: lib/games-catalog.ts:42, 50 and 58 list Signal Scout, Would You Rather? and Long Shot, each with a call to action.
- How checked: code trace only
- Proposed fix: Change the helper prop.
- What the fix could break: Nothing found. A search of the test files for this wording found no match.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-03
- Category: Microcopy
- Severity: Low
- Title: "The other game" is out of date now there are three
- Before: "The other game. A hidden player, a handful of clues."
- After: "Name a hidden player from a few clues."
- What is wrong: The Would You Rather? side panel calls Signal Scout "the other game". Long Shot also exists, so the line is wrong as well as longer than it needs to be.
- Location: app/games/would-you-rather/page.tsx:289 (/games/would-you-rather)
- Evidence: lib/games-catalog.ts:58 lists Long Shot as a third game.
- How checked: code trace only
- Proposed fix: Change the tile body.
- What the fix could break: Nothing found. A search of the test files for this wording found no match.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-04
- Category: Microcopy
- Severity: Low
- Title: BEAM's spoken message names a button that does not exist by that name
- Before: "Matched {names} from what you typed. If that is wrong, this answer has a correct-the-name button."
- After: "Matched {names} from what you typed. If that is wrong, use the "Not who you meant?" button."
- What is wrong: A screen reader user is told to find a "correct-the-name button", but the button is called "Not who you meant?". Searching the page for the spoken name finds nothing. When BEAM guessed two players there is no button at all, so the message sends the listener after something that is not there.
- Location: components/beam/beam-chat.tsx:527
- Evidence: components/beam/beam-answer-card.tsx:266-272 draws the button only when inferred.length is 1, and its text is "Not who you meant?".
- How checked: code trace only
- Proposed fix: Use the After text when one name was guessed. When two were guessed, end with "If that is wrong, ask again with full names."
- What the fix could break: Nothing found. A search of the test files for this wording found no match.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-05
- Category: Microcopy
- Severity: Low
- Title: Would You Rather? loses its question mark
- Before: "Would You Rather"
- After: "Would You Rather?"
- What is wrong: The game is named with a question mark on its own page and in the games list, but the small line above each panel and the error page drop it. The name should read the same everywhere.
- Location: app/games/would-you-rather/would-you-rather-client.tsx:279, 300, 314, 354 and 477; app/games/would-you-rather/error.tsx:38 (/games/would-you-rather)
- Evidence: Glossary item N10. lib/games-catalog.ts:50 has "Would You Rather?".
- How checked: code trace only
- Proposed fix: Add the question mark to these six labels.
- What the fix could break: Nothing found. A search of the test files for this wording found no match. Leave ids and analytics names alone.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-06
- Category: Microcopy
- Severity: Low
- Title: Sign-in message after the free votes is far too long
- Before: "You called {played}, and those votes are already counted. Every vote after this one needs an account, because a vote only means something if it can be counted once per person, and that is the part the percentages you have been reading depend on."
- After: "You called {played}, and those votes count. After that, votes need a free account, so each person is counted once."
- What is wrong: This is an explanation of over 40 words at the moment a player only wants to know what to do. The short version keeps all three facts: the votes counted, an account is needed, and why.
- Location: app/games/would-you-rather/sign-in-gate.tsx:44-47 (/games/would-you-rather)
- Evidence: Read in the component. {played} is "one trade" or a count.
- How checked: code trace only
- Proposed fix: Replace the paragraph. Keep the next paragraph, which says the account is free and what it records.
- What the fix could break: Nothing found. A search of the test files for this wording found no match.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-07
- Category: Microcopy
- Severity: Low
- Title: Failed request message can say less and match its button
- Before: "That did not go through, and nothing was recorded. Trying again costs you nothing."
- After: "We could not finish that. Nothing was recorded."
- What is wrong: The message spends its second sentence on reassurance and then offers a button called "Try another trade". What happened and what was lost is all a player needs before that button.
- Location: app/games/would-you-rather/would-you-rather-client.tsx:590-591 (/games/would-you-rather)
- Evidence: The button text at line 605 is "Try another trade".
- How checked: code trace only
- Proposed fix: Replace the sentence. Leave the button and the alert role as they are.
- What the fix could break: Nothing found. A search of the test files for this wording found no match. The live region text at line 190 ("That did not go through. Nothing was recorded.") should be changed with it so both match.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-08
- Category: Microcopy
- Severity: Low
- Title: "Nothing to add" message explains how the site is built
- Before: "There is nothing this league can add beyond the grade above. Its Positional WAR curves and its Power Pulse standings are built the first time somebody opens it in League Pulse, and neither exists yet."
- After: "No Positional WAR or Power Pulse for this league yet. They appear after someone opens it in League Pulse."
- What is wrong: Curves being built is an inside detail. The visitor needs to know what is missing and when it will be there.
- Location: app/games/would-you-rather/deep-read.tsx:75-77 (/games/would-you-rather)
- Evidence: Shown when there are no player and no team figures (line 72).
- How checked: code trace only
- Proposed fix: Replace the paragraph.
- What the fix could break: Nothing found. A search of the test files for this wording found no match.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-09
- Category: Microcopy
- Severity: Low
- Title: Positional WAR explanation is long and repeats itself
- Before: "Positional WAR is wins over replacement at that position in this league's own lineup rules. It says nothing about either roster: a player worth a lot at his position can still add almost nothing to a team that already starts somebody better."
- After: "Positional WAR is wins over replacement at a position, under this league's lineup rules. It does not account for who else is on either roster."
- What is wrong: The warning is useful, but the worked example doubles its length. The short version keeps the meaning and the limit.
- Location: app/games/would-you-rather/deep-read.tsx:94-97 (/games/would-you-rather)
- Evidence: Read in the component.
- How checked: code trace only
- Proposed fix: Replace the paragraph.
- What the fix could break: lib/positional-war/naming.test.ts checks that WAR is always written as Positional WAR. The After text follows that rule.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-10
- Category: Microcopy
- Severity: Low
- Title: Missing Positional WAR note is long
- Before: "This league has no Positional WAR curves yet, so there is no wins-over-replacement figure for anybody in this trade. They are built the first time somebody opens the league in League Pulse, and never on a schedule."
- After: "No Positional WAR for this league yet. It appears after someone opens the league in League Pulse."
- What is wrong: "Never on a schedule" is a note for the people who run the site. A visitor needs only what is missing and what brings it.
- Location: app/games/would-you-rather/deep-read.tsx:101-104 (/games/would-you-rather)
- Evidence: Read in the component.
- How checked: code trace only
- Proposed fix: Replace the paragraph.
- What the fix could break: The Positional WAR naming test applies, and the After text passes its rule by reading. No test pins the sentence.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-11
- Category: Microcopy
- Severity: Low
- Title: Team standings note is hard to follow
- Before: "Power Pulse is how many games a team should win from here, ranked inside its own league. These are today's standings, not the day of the trade, so they say what kind of team made the deal rather than what the deal did."
- After: "Power Pulse ranks teams in this league by how many games they should win from here. These are today's figures, not from the day of the trade."
- What is wrong: The last clause takes two readings. The point is that these are today's figures, and that can stand alone.
- Location: app/games/would-you-rather/deep-read.tsx:132-135 (/games/would-you-rather)
- Evidence: Read in the component.
- How checked: code trace only
- Proposed fix: Replace the paragraph.
- What the fix could break: Nothing found. A search of the test files for this wording found no match.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-12
- Category: Microcopy
- Severity: Low
- Title: "N/A" does not say what is missing
- Before: "N/A"
- After: "Not available"
- What is wrong: Four team figures show "N/A" when there is no number. The glossary asks for words, because a listener gets three letters with no reason.
- Location: app/games/would-you-rather/deep-read.tsx:314, 328, 335 and 347 (/games/would-you-rather)
- Evidence: Glossary item T6.
- How checked: code trace only
- Proposed fix: Use "Not available" in the three small figures. For the large Power Pulse figure at line 314, show the words in body text size.
- What the fix could break: "Not available" at the large figure size could wrap on a phone, so line 314 needs a smaller text class.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-13
- Category: Microcopy
- Severity: Low
- Title: "How this works" steps are long for a side panel
- Before: "You see no values, no grade and no hint of what FF Beacon thinks until your vote is in. That is the whole game: an unprimed call."
- After: "You see no values or grade until you vote."
- What is wrong: The four steps run to over 100 words before the game on some screens. "An unprimed call" is jargon. This step is the clearest example, and the other three can shrink the same way.
- Location: app/games/would-you-rather/page.tsx:235-236, with the other steps at 225-228, 231-232 and 239-241 (/games/would-you-rather)
- Evidence: Read in the component.
- How checked: code trace only
- Proposed fix: Step 1: "You get one real trade from a Sleeper league, with the league's name and rules." Step 2: "The managers are not named. They are Team A and Team B." Step 3: the After text. Step 4: "Then you see the vote, the Signal Check verdict and this league's figures for each player."
- What the fix could break: No test pins the steps. The longer explanation still exists in the written sections lower on the page.
- Needs database change: no
- Effort: small
- Confidence: medium, the panel is helper text, but the owner may see it as page content

### COPY-08-14
- Category: Microcopy
- Severity: Low
- Title: Start screen repeats the page introduction
- Before: "Every round hides one player behind a handful of starter clues. Buy hints to reveal more, then name the player before the signal burns out."
- After: "Read the clues, buy hints if you need them, then name the player."
- What is wrong: The masthead directly above already says all of this in almost the same words, so a listener hears it twice before reaching the start button.
- Location: app/games/signal-scout/signal-scout-client.tsx:574-575 (/games/signal-scout)
- Evidence: app/games/signal-scout/page.tsx:419 has the same three points in the masthead.
- How checked: code trace only
- Proposed fix: Replace the paragraph.
- What the fix could break: Nothing found. A search of the test files for this wording found no match.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-15
- Category: Microcopy
- Severity: Low
- Title: Burn warning says the same thing twice
- Before: "This {tierName} hint costs {cost} points and you only have {score}. Buying it will burn out your signal. You can still solve the round, but it cannot score and your Signal Streak will reset."
- After: "This {tierName} hint costs {cost} points and you have {score}. If you buy it you can still guess, but the round scores nothing and your Signal Streak resets."
- What is wrong: The line under this one says "No points can be earned after burnout", which the paragraph has already said. A decision box should give each consequence once.
- Location: app/games/signal-scout/burn-confirm-dialog.tsx:59-61, repeated at line 65 (/games/signal-scout)
- Evidence: Both lines are in the same dialog.
- How checked: code trace only
- Proposed fix: Replace the paragraph and remove the line at 65, or keep that line and cut the clause from the paragraph.
- What the fix could break: No test pins this copy. Keep the button order, which the file comment says is deliberate.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-16
- Category: Microcopy
- Severity: Low
- Title: Hints are called signals on the hint buttons
- Before: "{n} signals left"
- After: "{n} hints left"
- What is wrong: The section is titled "Buy a hint", but its buttons count "signals". The word signal also means the score in this game, so "2 signals left" can be taken for points.
- Location: app/games/signal-scout/hint-controls.tsx:91 (/games/signal-scout)
- Evidence: The section title at line 64 is "Buy a hint". The score bar at score-meter.tsx:188 is "Signal strength".
- How checked: code trace only
- Proposed fix: Change the word in signalsLeftText. It feeds both the visible text and the spoken name.
- What the fix could break: Nothing found. A search of the test files for this wording found no match. Tier names such as Weak Signal stay as they are.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-17
- Category: Microcopy
- Severity: Low
- Title: Hint warning uses flavor where a rule is needed
- Before: "Every hint costs score. Overreach and the signal burns out."
- After: "A hint that costs all your points drops your score to zero."
- What is wrong: A first-time player cannot tell what "overreach" means here. The real rule is simple and worth stating.
- Location: app/games/signal-scout/hint-controls.tsx:174 (/games/signal-scout)
- Evidence: signal-scout-client.tsx:369 opens the burn warning when the hint's cost is equal to or more than the score.
- How checked: code trace only
- Proposed fix: Replace the line.
- What the fix could break: Nothing found. A search of the test files for this wording found no match.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-18
- Category: Microcopy
- Severity: Low
- Title: Score is read out twice in the signal meter
- Before: "Score {score} of {startingScore} points remaining. The signal burns out at zero."
- After: "Points left. The signal burns out at zero."
- What is wrong: The meter shows the score as real text and then adds a hidden sentence with the same numbers. A screen reader user hears both. The project rule is one real text node for each figure.
- Location: app/games/signal-scout/score-meter.tsx:167-169 and 219, next to the visible figure at 190-193 (/games/signal-scout)
- Evidence: The visible span has no aria-hidden, and the hidden summary repeats score and startingScore.
- How checked: code trace only
- Proposed fix: Keep the visible figure and cut the hidden sentence to the After text. For the burned case use "This round can no longer score."
- What the fix could break: No test pins it. The slash in the visible figure may be read as "slash", so writing "{score} of {startingScore}" there would help.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-19
- Category: Microcopy
- Severity: Low
- Title: Mystery player card uses two words for hints
- Before: "Name, position, and team are redacted. Buy signals to declassify them, then make the call."
- After: "Name, position and team are hidden. Buy hints to learn more, then guess."
- What is wrong: "Buy signals" is the same thing the next section calls "Buy a hint". Plain words also help a listener, because this is the only line that explains the blacked-out card.
- Location: app/games/signal-scout/mystery-profile-card.tsx:81-82 (/games/signal-scout)
- Evidence: The boxes above are hidden from screen readers (line 65), so this sentence carries the meaning.
- How checked: code trace only
- Proposed fix: Replace the paragraph.
- What the fix could break: Nothing found. A search of the test files for this wording found no match.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-20
- Category: Microcopy
- Severity: Low
- Title: Round errors do not say what to do next
- Before: "That round is no longer active."
- After: "That round is over. Start a new one."
- What is wrong: The message says what happened and leaves the player stuck. The glossary asks every error to give the next step.
- Location: lib/signal-scout/client.ts:78, and the same at line 77: "We could not find that round." (/games/signal-scout)
- Evidence: Glossary section 4, error messages.
- How checked: code trace only
- Proposed fix: Use the After text at line 78, and "We could not find that round. Start a new one." at line 77.
- What the fix could break: lib/signal-scout/client.test.ts pins two other messages (rate limited and server error). A search found no match for these two.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-21
- Category: Microcopy
- Severity: Low
- Title: Bonus points are described as "settled"
- Before: "Lone Signal bonuses are settled overnight; check back tomorrow."
- After: "Lone Signal bonus points are added overnight."
- What is wrong: "Settled" is a bookkeeping word. A player wants to know that more points may arrive, and when.
- Location: app/games/long-shot/completion-panel.tsx:116; also app/games/long-shot/yesterday-panel.tsx:56 (/games/long-shot)
- Evidence: Yesterday's panel reads "Lone Signal bonuses for this day are not settled yet."
- How checked: code trace only
- Proposed fix: Use the After text here. On yesterday's panel use "Lone Signal bonus points for this day are not in yet."
- What the fix could break: No test pins either line. The Settled stamp and yesterday's headings use the same word, so the owner may want them changed together.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-22
- Category: Microcopy
- Severity: Low
- Title: Each Long Shot figure is read with its label twice
- Before: "total points"
- After: "points"
- What is wrong: Each figure has a hidden unit and then a visible label with the same words, so a screen reader says "240 total points, Total points". This happens for six figures in My record and three in the day summary.
- Location: app/games/long-shot/my-record-panel.tsx:33-38 and app/games/long-shot/completion-panel.tsx:107-109 (/games/long-shot)
- Evidence: The Figure component prints the value, a hidden unit, then the label.
- How checked: code trace only
- Proposed fix: Shorten the hidden unit so it does not repeat the label: "points", "days", or empty for a rank. Better, mark the pair up as dt and dd as Signal Scout does.
- What the fix could break: No test pins it. The units are heard only by screen reader users, so nothing changes on screen.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-23
- Category: Microcopy
- Severity: Low
- Title: BEAM's introduction is long
- Before: "Ask a fantasy football question the way you would say it out loud. I answer from FF Beacon's own data: season stats back to 2020, values and ranks in your format, head-to-head verdicts, and the draft guide's steals and fades. When I am not sure who you mean, I ask."
- After: "Ask a fantasy football question in your own words. I cover season stats since 2020, values and ranks in your format, player comparisons, and draft steals and fades. If I am not sure who you mean, I ask."
- What is wrong: This is one of the 20 longest helper texts on the site. The line at the top of the panel already says the answers come from FF Beacon's own data.
- Location: components/beam/beam-chat.tsx:451-454
- Evidence: components/beam/beam-panel.tsx:199 reads "Answers from FF Beacon's own data". Glossary section 5, item 14.
- How checked: code trace only
- Proposed fix: Replace the paragraph.
- What the fix could break: Nothing found. A search of the test files for this wording found no match.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-24
- Category: Microcopy
- Severity: Low
- Title: Help under the BEAM box is read every time the box gets focus
- Before: "Press Enter to send, Shift and Enter for a new line. BEAM reads FF Beacon data and does not guess."
- After: "Enter sends. Shift and Enter adds a line."
- What is wrong: The text box is described by this line and by the character count, so a screen reader reads both each time focus lands there. The second sentence repeats the panel header. "Does not guess" also sits badly beside the feature that guesses at a misspelled name.
- Location: components/beam/beam-chat.tsx:411-412
- Evidence: aria-describedby at line 374. The panel header is at beam-panel.tsx:199.
- How checked: code trace only
- Proposed fix: Replace the line. The count at line 415 can become "{remaining} characters left."
- What the fix could break: Nothing found. A search of the test files for this wording found no match.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-25
- Category: Microcopy
- Severity: Low
- Title: "Signal knowledge base" is never explained
- Before: "Send us your question and we'll get it added to the Signal knowledge base."
- After: "Send it to us and we'll add it to this guide."
- What is wrong: The panel is called the Signal Guide. A "Signal knowledge base" sounds like some other place, and the same phrase appears on three screens.
- Location: components/signal-guide/guide-panel.tsx:331-332; components/signal-guide/submit-question-form.tsx:117-118 and 152-153
- Evidence: The panel title at guide-panel.tsx:239 is "Signal Guide".
- How checked: code trace only
- Proposed fix: Use "this guide" in all three places. For the form: "Send your question and we'll add it to this guide." For the thank-you: "We will add an answer to this guide."
- What the fix could break: Nothing found. A search of the test files for this wording found no match.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-26
- Category: Microcopy
- Severity: Low
- Title: Question form errors use "Something went wrong" and "Please"
- Before: "Something went wrong saving your question. Please try again."
- After: "We could not save your question. Try again."
- What is wrong: The site standard is to start with "We could not" and leave out "Please". The guide form and the BEAM form both use the older wording.
- Location: app/api/guide/submit/route.ts:158 and 123; app/api/beam/learn/route.ts:227 and 163; components/signal-guide/submit-question-form.tsx:95 and 101; components/beam/beam-learn-form.tsx:78
- Evidence: Glossary section 4, error messages.
- How checked: code trace only
- Proposed fix: Use the After text for failed saves, and "We could not send that. Try again." for the general form errors. In the rate limit messages drop "Please".
- What the fix could break: A search of the tests found this opening pinned only for other features. The two API routes return the text, so change the text and not the shape.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-27
- Category: Microcopy
- Severity: Low
- Title: The Brief calls the same things reports and articles
- Before: "All articles"
- After: "All reports"
- What is wrong: The page heading says "Latest reports" and the way back says "Back to all reports", but the menu and filter say "All articles". One word is easier to follow.
- Location: components/beacon-brief/brief-sidebar.tsx:78, brief-shell.tsx:58, brief-rail-sections.tsx:46 and 70, brief-pagination.tsx:102 (/brief)
- Evidence: brief-feed.tsx:221 and 258 use "reports".
- How checked: code trace only
- Proposed fix: Use "All reports", "{n} reports" and "Report pages".
- What the fix could break: No test pins it. These are internal links, so the owner may want to weigh the link wording for search. If category counts include written editions as well as reports, keep a word that covers both.
- Needs database change: no
- Effort: small
- Confidence: medium, whether the category counts hold only reports was not checked

### COPY-08-28
- Category: Microcopy
- Severity: Low
- Title: Projection report key is hard to follow
- Before: "The line in each bar is 50 percent. Lean is actual minus projected on average: above zero means the projection ran low."
- After: "The line in each bar is 50 percent. Lean is the average points scored above (+) or below (-) the projection."
- What is wrong: "Actual minus projected" makes the reader do the subtraction, and "ran low" can be taken either way.
- Location: components/brief-desk/blocks/projection-report.tsx:105 (inside Brief editions)
- Evidence: Line 98 prints lean as a signed number.
- How checked: code trace only
- Proposed fix: Replace the sentence.
- What the fix could break: Nothing found. A search of the test files for this wording found no match.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-29
- Category: Microcopy
- Severity: Low
- Title: Empty figures in the Brief talk about "blocks" and "columns"
- Before: "No scorers were recorded for the positions this block names."
- After: "No scorers recorded for these positions."
- What is wrong: "Block", "dataset" and "columns" are words for the people who build the page.
- Location: components/brief-desk/blocks/top-scorers.tsx:93, box-score-lines.tsx:44, format-toggle.tsx:71
- Evidence: The other two read "No week lines were recorded for the players this block names." and "This dataset carries no columns for the chosen format."
- How checked: code trace only
- Proposed fix: Use "No stats recorded for these players." and "No values for this format." for the other two.
- What the fix could break: Nothing found. A search of the test files for this wording found no match.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-30
- Category: Microcopy
- Severity: Low
- Title: "n/a" in Brief tables does not say what is missing
- Before: "n/a"
- After: "Not given"
- What is wrong: In the injury table a missing team, status or return week is "n/a". The next column already uses words: "No timeline given".
- Location: components/brief-desk/blocks/injury-timeline.tsx:225, 226 and 228
- Evidence: Glossary item T6. The same "n/a" is in value-movers.tsx:162-163, format-toggle.tsx:115-116 and projection-report.tsx:55, 97 and 98.
- How checked: code trace only
- Proposed fix: Use "Not given" for status and return week, "No team" for team, and "No data" in the projection report.
- What the fix could break: The words are a little wider in narrow cells. block-shell.tsx:23 checks for the exact text "n/a" from the date helper, so do not change that helper.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-31
- Category: Microcopy
- Severity: Suggestion
- Title: Paused notice says the same thing three ways
- Before: "Would You Rather is switched off right now. Everything else on the site is unaffected, and the game will be back."
- After: "Check back soon. The rest of the site is working."
- What is wrong: The heading above already says the game is paused, so the first sentence repeats it.
- Location: app/games/would-you-rather/would-you-rather-client.tsx:283-284 (/games/would-you-rather)
- Evidence: Panel title at line 280 is "The game is paused".
- How checked: code trace only
- Proposed fix: Replace the paragraph.
- What the fix could break: Nothing found. A search of the test files for this wording found no match.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-32
- Category: Microcopy
- Severity: Suggestion
- Title: "No new trade" message is wordy
- Before: "We could not find a trade you have not already called. Try again in a moment, or come back later: more arrive as leagues sync new deals."
- After: "We could not find a trade you have not called. Try again, or come back later for new ones."
- What is wrong: The reason new trades arrive is not something the player can act on.
- Location: app/games/would-you-rather/would-you-rather-client.tsx:364-365 (/games/would-you-rather)
- Evidence: Read in the component. The comment above it says the text must not claim every trade was used up, and the After text does not.
- How checked: code trace only
- Proposed fix: Replace the paragraph.
- What the fix could break: Nothing found. A search of the test files for this wording found no match.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-33
- Category: Microcopy
- Severity: Suggestion
- Title: Note about deep bench players uses "off the curve"
- Before: "He is past the depth this league starts at his position, so he sits off the Positional WAR curve entirely."
- After: "No Positional WAR: he ranks below the players this league starts at his position."
- What is wrong: Somebody who has not seen the curve chart cannot picture sitting off it. The After text leads with what is missing and gives the reason.
- Location: app/games/would-you-rather/deep-read.tsx:218-219 (/games/would-you-rather)
- Evidence: Shown when the league has figures but this player has none (line 216).
- How checked: code trace only
- Proposed fix: Replace the paragraph.
- What the fix could break: The Positional WAR naming rule still holds. No test pins the sentence.
- Needs database change: no
- Effort: small
- Confidence: medium, the wording is accurate to the code comment, but the owner should confirm it reads right for injured players

### COPY-08-34
- Category: Microcopy
- Severity: Suggestion
- Title: The same Positional WAR figure is given twice for each player
- Before: "{war} wins over replacement. {position}{rank} of the {count} this league starts at his position."
- After: "{position}{rank} of the {count} this league starts."
- What is wrong: The sentence gives the figure and the first item of the list under it gives the same figure again. A screen reader user hears it twice for every player in the trade.
- Location: app/games/would-you-rather/deep-read.tsx:187-189 (/games/would-you-rather)
- Evidence: Line 192 prints the same war.war.toFixed(2) value under the label Positional WAR.
- How checked: code trace only
- Proposed fix: Drop the first sentence and keep the labeled figure.
- What the fix could break: A code comment at lines 183-185 says the full sentence comes first on purpose, so the owner should agree before it is cut. No test pins it.
- Needs database change: no
- Effort: small
- Confidence: medium, the repeat is certain, but it was a deliberate choice

### COPY-08-35
- Category: Microcopy
- Severity: Suggestion
- Title: Prompt under the two sides can be shorter
- Before: "No values, no grade, no hints. Make the call, then see what the numbers and everyone else say."
- After: "Pick a winner to see the values, the grade and the vote."
- What is wrong: The first half lists what is absent. A player needs to know what to do and what they get for it.
- Location: app/games/would-you-rather/trade-board.tsx:71-72 (/games/would-you-rather)
- Evidence: Read in the component.
- How checked: code trace only
- Proposed fix: Replace the line.
- What the fix could break: Nothing found. A search of the test files for this wording found no match.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-36
- Category: Microcopy
- Severity: Suggestion
- Title: "How close" text for an even trade is wordy
- Before: "This one is close. When the values are this even, the team's own needs usually matter more than the raw numbers."
- After: "Too close to call on value. Team needs usually matter more here."
- What is wrong: The first sentence repeats the card title, "How close". The short form keeps the advice.
- Location: app/games/would-you-rather/verdict-panel.tsx:199 (/games/would-you-rather)
- Evidence: Card title at line 178.
- How checked: code trace only
- Proposed fix: Replace the string. The lopsided version at line 202 can become "One side gets a lot more value."
- What the fix could break: No test pins this copy. The trade calculator may carry similar wording that should be changed to match.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-37
- Category: Microcopy
- Severity: Suggestion
- Title: "Same pipeline behind the reveal" is insider language
- Before: "Grade a trade of your own, with the same pipeline behind the reveal."
- After: "Grade your own trade the same way."
- What is wrong: A visitor does not know what a pipeline or the reveal is.
- Location: app/games/would-you-rather/page.tsx:276 (/games/would-you-rather)
- Evidence: Read in the tile body.
- How checked: code trace only
- Proposed fix: Replace the tile body.
- What the fix could break: Nothing found. A search of the test files for this wording found no match.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-38
- Category: Microcopy
- Severity: Suggestion
- Title: Game error page text can be plainer, and "Retry" should be "Try again"
- Before: "Nothing was recorded, so retrying costs you nothing. If it keeps happening, the other games are unaffected."
- After: "Nothing was recorded. Try again, or play another game."
- What is wrong: The message should say what to do in the words on the buttons. The site standard for that button is "Try again".
- Location: app/games/would-you-rather/error.tsx:44-45 and button at 53 (/games/would-you-rather)
- Evidence: Glossary section 2, "Sync and refresh", prefers "Try again".
- How checked: code trace only
- Proposed fix: Replace the paragraph and change the button text to "Try again".
- What the fix could break: app/error-pages.test.tsx covers this page. A search of it for "Retry" found no match, so the text does not look pinned.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-39
- Category: Microcopy
- Severity: Suggestion
- Title: Guest limit message can be plainer
- Before: "Guests get {guestDailyLimit} rounds per day (Eastern Time). An account is free and unlocks unlimited rounds, saved streaks, and leaderboards."
- After: "Guests get {guestDailyLimit} rounds a day (Eastern time). A free account gives you unlimited rounds, saved streaks and a place on the leaderboards."
- What is wrong: "Unlocks" is on the owner's list of words to avoid, and the site writes "Eastern time" with a small t. The same message appears twice with slightly different words.
- Location: app/games/signal-scout/signal-scout-client.tsx:719-720 and 766-767 (/games/signal-scout)
- Evidence: Glossary, times and dates, prefers "Eastern time".
- How checked: code trace only
- Proposed fix: Use one wording in both places. Also change "Eastern Time" at app/games/signal-scout/how-it-works.tsx:176 and 181.
- What the fix could break: Nothing found. A search of the test files for this wording found no match.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-40
- Category: Microcopy
- Severity: Suggestion
- Title: "Taking a breather" does not say the game is off
- Before: "Signal Scout is taking a breather. Check back soon."
- After: "Signal Scout is paused. Check back soon."
- What is wrong: A plain word is clearer, and Long Shot already uses "paused" for the same state.
- Location: app/games/signal-scout/signal-scout-client.tsx:747, app/games/signal-scout/page.tsx:390, lib/signal-scout/client.ts:66 (/games/signal-scout)
- Evidence: lib/long-shot/client.ts:29 reads "Long Shot is paused. Check back soon."
- How checked: code trace only
- Proposed fix: Change all three together.
- What the fix could break: Nothing found. A search of the test files for this wording found no match.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-41
- Category: Microcopy
- Severity: Suggestion
- Title: Spoken burn warning on hint buttons is long
- Before: "Warning: this costs your whole remaining signal. Buying it burns your score to zero."
- After: "Warning: this drops your score to zero."
- What is wrong: The spoken name of a hint button already holds the tier, the cost and the hints left. The warning says one fact in two sentences, and a confirmation box follows anyway.
- Location: app/games/signal-scout/hint-controls.tsx:121 (/games/signal-scout)
- Evidence: Read in the ariaLabel array.
- How checked: code trace only
- Proposed fix: Replace the string.
- What the fix could break: Nothing found. A search of the test files for this wording found no match.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-42
- Category: Microcopy
- Severity: Suggestion
- Title: Error page wording and "Retry" button
- Before: "Something went wrong loading Signal Scout. Retry, or head back and try again in a moment."
- After: "We could not load Signal Scout. Try again in a moment."
- What is wrong: The site standard is "We could not" and "Try again". The buttons below already offer the way back.
- Location: app/games/signal-scout/error.tsx:47-48, with the Retry button under it; also app/games/long-shot/error.tsx:25 (/games/signal-scout and /games/long-shot)
- Evidence: Glossary section 4, error messages.
- How checked: code trace only
- Proposed fix: Replace the paragraph and the button text. For Long Shot use "We could not load Long Shot. Your attempt is saved. Try again."
- What the fix could break: app/error-pages.test.tsx covers these pages. A search of it for "Retry" found no match.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-43
- Category: Microcopy
- Severity: Suggestion
- Title: "Leaderboard boards" is read aloud
- Before: "Leaderboard boards"
- After: "Leaderboards"
- What is wrong: This is the spoken name of the tab group, and it says board twice.
- Location: app/games/signal-scout/leaderboard-panel.tsx:226 (/games/signal-scout)
- Evidence: aria-label on the tablist.
- How checked: code trace only
- Proposed fix: Change the aria-label.
- What the fix could break: Nothing found. A search of the test files for this wording found no match.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-44
- Category: Microcopy
- Severity: Suggestion
- Title: Phone button for the side panel hides what "Info" is
- Before: "View Leaderboards & Info"
- After: "Leaderboards and rules"
- What is wrong: "Info" is vague, the button uses Title Case, and "View" is not needed. What it opens is the leaderboards and the rules of the game.
- Location: app/games/signal-scout/leaderboard-rail.tsx:218 (/games/signal-scout)
- Evidence: The sheet holds the leaderboards, How Signal Scout works, and the player's own record when there is one.
- How checked: code trace only
- Proposed fix: Change the button text. The sheet's heading at line 251 is an h2 and is listed under Flagged for SEO.
- What the fix could break: Nothing found. A search of the test files for this wording found no match. The button and the sheet heading would differ until the owner decides on the heading.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-45
- Category: Microcopy
- Severity: Suggestion
- Title: Missing figures shown as dashes
- Before: "-"
- After: "No rounds yet"
- What is wrong: The win rate tile shows a dash and hides "no data" beside it for screen readers. The score tile shows two dashes with nothing else, and a screen reader may skip them.
- Location: app/games/signal-scout/my-stats-panel.tsx:95-96, and "--" at app/games/signal-scout/status-bar.tsx:66 (/games/signal-scout)
- Evidence: Win rate is empty only when roundsPlayed is 0 (my-stats-panel.tsx:35). Glossary item T6.
- How checked: code trace only
- Proposed fix: Use one visible text node with the After text for win rate. For the score before a round use "No round yet". Use a smaller text class in both.
- What the fix could break: The words are wider than a dash, so the score tile needs body-size text.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-46
- Category: Microcopy
- Severity: Suggestion
- Title: Demo note repeats its own heading
- Before: "Try the game on three settled questions. Nothing here is saved, and none of it is from today's five."
- After: "Nothing here is saved."
- What is wrong: The heading right above says it is a demo, that there are three prompts, that they are from 2024, and that it is not today's puzzle.
- Location: app/games/long-shot/demo.tsx:131 (/games/long-shot)
- Evidence: Heading at line 128.
- How checked: code trace only
- Proposed fix: Replace the paragraph.
- What the fix could break: Nothing found. A search of the test files for this wording found no match.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-47
- Category: Microcopy
- Severity: Suggestion
- Title: Film Room note can be one sentence
- Before: "Film Room opens for today's puzzle once your Hurry-Up is done. Until then it plays a past day."
- After: "Film Room plays a past day until you finish today's Hurry-Up."
- What is wrong: Same facts in half the words.
- Location: app/games/long-shot/mode-picker.tsx:72 (/games/long-shot)
- Evidence: Read in the component.
- How checked: code trace only
- Proposed fix: Replace the line.
- What the fix could break: Nothing found. A search of the test files for this wording found no match.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-48
- Category: Microcopy
- Severity: Suggestion
- Title: Film Room error is long
- Before: "Film Room has no past puzzle yet. Play today's Hurry-Up first; Film Room opens on today's puzzle when it is done."
- After: "There is no past puzzle yet. Play today's Hurry-Up, then replay it in Film Room."
- What is wrong: The player needs one step, and the current text gives it with a rule attached.
- Location: lib/long-shot/client.ts:27 (/games/long-shot)
- Evidence: Read in CLIENT_ERROR_COPY.
- How checked: code trace only
- Proposed fix: Replace the string.
- What the fix could break: Nothing found. A search of the test files for this wording found no match.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-49
- Category: Microcopy
- Severity: Suggestion
- Title: Paused message repeats its heading
- Before: "Long Shot is paused. Check back soon."
- After: "Check back soon."
- What is wrong: The heading directly above already says "Long Shot is paused".
- Location: app/games/long-shot/page.tsx:81 (/games/long-shot)
- Evidence: Heading at line 80.
- How checked: code trace only
- Proposed fix: Replace the paragraph on this page only. Line 314 of long-shot-client.tsx has no heading and should stay.
- What the fix could break: Nothing found. A search of the test files for this wording found no match.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-50
- Category: Microcopy
- Severity: Suggestion
- Title: Missing daily rank is a lone dash
- Before: "-"
- After: "Not ranked"
- What is wrong: When there is no rank, the figure shows a dash followed by the hidden words "today's rank". The site's term is "Not ranked".
- Location: app/games/long-shot/completion-panel.tsx:107 (/games/long-shot)
- Evidence: Glossary item T5.
- How checked: code trace only
- Proposed fix: Show "Not ranked" in body-size text when completed.rank is empty.
- What the fix could break: The figure is 40 px type in a three-column row, so the words need a smaller class on a phone.
- Needs database change: no
- Effort: small
- Confidence: medium, whether a player can finish a day without a rank was not tested

### COPY-08-51
- Category: Microcopy
- Severity: Suggestion
- Title: Account rules on the games page are one long paragraph
- Before: "Signal Scout needs no account at all. Would You Rather gives you a few rounds first, then asks for one, so a vote can be counted once per person. Long Shot needs one for every round, because everyone plays the same five prompts each day."
- After: "Signal Scout: no account needed, with a daily limit for guests. Would You Rather?: a few free trades, then an account. Long Shot: account needed."
- What is wrong: A visitor scanning for "do I need an account" has to read reasons to find three answers. The current text also leaves out that Signal Scout guests have a daily limit.
- Location: app/games/page.tsx:92-95 (/games)
- Evidence: lib/signal-scout/default-settings.ts:18 sets a guest daily round limit.
- How checked: code trace only
- Proposed fix: Replace the list item. Three short list items would be clearer still.
- What the fix could break: Nothing found. A search of the test files for this wording found no match. The guest limits are admin settings, so the text gives no numbers.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-52
- Category: Microcopy
- Severity: Suggestion
- Title: "Should BEAM know this?" text can be shorter
- Before: "Tell us and we will teach it. Your question comes along automatically, so there is nothing to retype."
- After: "Tell us. Your question is already filled in."
- What is wrong: Two short sentences carry the useful part. The form itself shows the question.
- Location: components/beam/beam-unsupported.tsx:82-83
- Evidence: beam-learn-form.tsx:156 shows "Your question (sent with this)".
- How checked: code trace only
- Proposed fix: Replace the paragraph.
- What the fix could break: Nothing found. A search of the test files for this wording found no match.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-53
- Category: Microcopy
- Severity: Suggestion
- Title: BEAM's "not ranked" answer is long
- Before: "That player is not in the current rankings, so BEAM has no live value, rank or projection answer for him. Season stats still work."
- After: "That player is not ranked, so BEAM has no value, rank or projection for him. You can still ask for his season stats."
- What is wrong: "Season stats still work" does not tell the reader to ask for them.
- Location: lib/beam/engine.ts:48-49
- Evidence: Read in UNSUPPORTED_MESSAGE.
- How checked: code trace only
- Proposed fix: Replace the string. In the same list, the error text "Something went wrong working that one out." can become "We could not work that one out. Try again."
- What the fix could break: Nothing found. A search of the test files for this wording found no match.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-54
- Category: Microcopy
- Severity: Suggestion
- Title: BEAM's list table uses "#" for the rank column
- Before: "#"
- After: "Rank"
- What is wrong: A screen reader may say "number" or nothing for this column title. The site's term is "Rank", which is only four letters.
- Location: components/beam/beam-answer-card.tsx:65
- Evidence: Glossary item T12.
- How checked: code trace only
- Proposed fix: Change the header text and widen the column a little.
- What the fix could break: The column is 40 px wide (w-10), so "Rank" in capitals needs a slightly wider class.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-55
- Category: Microcopy
- Severity: Suggestion
- Title: Email help makes two promises where one is enough
- Before: "Add your email and we'll reply with the answer once it's ready. Sharing it guarantees a response from our team."
- After: "Add it and we'll reply with the answer."
- What is wrong: The second sentence repeats the first in stronger terms. A guarantee is also a promise the owner has to keep every time.
- Location: components/signal-guide/submit-question-form.tsx:214-215
- Evidence: The field label above is "Email (optional)".
- How checked: code trace only
- Proposed fix: Replace the text.
- What the fix could break: Nothing found. A search of the test files for this wording found no match.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-56
- Category: Microcopy
- Severity: Suggestion
- Title: Backdrop button tells people to tap
- Before: "Close the Signal Guide by tapping outside it"
- After: "Close the Signal Guide"
- What is wrong: This is the spoken name of an invisible button. Keyboard and screen reader users are not tapping, and the name describes a gesture they cannot use.
- Location: components/signal-guide/guide-panel.tsx:216
- Evidence: aria-label on the backdrop button.
- How checked: code trace only
- Proposed fix: Change the aria-label. The X button at line 248 has the same name, which is accurate because both do the same thing.
- What the fix could break: Nothing found. A search of the test files for this wording found no match.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-57
- Category: Microcopy
- Severity: Suggestion
- Title: Filtered Brief views have long descriptions
- Before: "Every report in {month}, by the day it was posted. Open a day for every report from it, or a headline for the full report."
- After: "Every report in {month}, by day."
- What is wrong: The day and headline links already say what they open, so the second sentence can go. The filtered view has the same habit: it explains the filters that follow it.
- Location: app/brief/(feed)/(index)/page.tsx:158, and the filtered text at 156 (/brief with a filter or view chosen)
- Evidence: relay-calendar.tsx:135 gives each day link the spoken text "open every report from this day".
- How checked: code trace only
- Proposed fix: Use the After text at 158. At 156 use "Every report {scope}, newest first."
- What the fix could break: No test pins it. These are masthead descriptions, but line 75 marks every filtered view as not for search engines. The default description at line 161 is flagged below and should not change here.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-58
- Category: Microcopy
- Severity: Suggestion
- Title: Empty Brief view mentions "the desk"
- Before: "There are no reports for this view yet. New reports land here the moment the desk accepts them."
- After: "New reports appear here as soon as they are published."
- What is wrong: The line above already says "Nothing here yet". Visitors do not know what the desk is.
- Location: components/beacon-brief/brief-feed.tsx:252 (/brief)
- Evidence: Line 249 reads "Nothing here yet".
- How checked: code trace only
- Proposed fix: Replace the default message.
- What the fix could break: Nothing found. A search of the test files for this wording found no match.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-59
- Category: Microcopy
- Severity: Suggestion
- Title: "Permalink" is web jargon
- Before: "Permalink"
- After: "Full report"
- What is wrong: Many visitors do not know the word. The same card already uses "full report" for this page.
- Location: components/relays/relay-card.tsx:245 (/brief)
- Evidence: Lines 182 and 201 on the same card read "on the full report".
- How checked: code trace only
- Proposed fix: Change the visible word and keep the hidden headline after it.
- What the fix could break: Nothing found. A search of the test files for this wording found no match.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

### COPY-08-60
- Category: Microcopy
- Severity: Suggestion
- Title: "Pos" column has no full name in Brief tables
- Before: "Pos"
- After: "Pos (accessible name: Position)"
- What is wrong: The short title is fine on screen, but nothing gives a screen reader or a new visitor the full word.
- Location: components/brief-desk/blocks/value-movers.tsx:153 and format-toggle.tsx:89
- Evidence: Glossary section 3 lists both as headers with no full term.
- How checked: code trace only
- Proposed fix: Put visible "Pos" in an aria-hidden span with a visually hidden "Position" in the same header cell, as components/league-war/war-player-table.tsx does.
- What the fix could break: Nothing found. A search of the test files for this wording found no match.
- Needs database change: no
- Effort: small
- Confidence: high, the text is in the code as quoted

## Smaller cuts, left out to stay within 60 findings
- app/games/would-you-rather/would-you-rather-client.tsx:480 (/games/would-you-rather): "Pulling a real trade out of a synced league." could be "Loading a real trade."
- app/games/would-you-rather/would-you-rather-client.tsx:425 (/games/would-you-rather): "The same grade you would get typing this trade into Signal Check, in this league's own format." could be "The Signal Check grade for this trade, in this league's format."
- app/games/would-you-rather/would-you-rather-client.tsx:446 (/games/would-you-rather): "Positional WAR, projections and value movement, read from the league the trade actually happened in." could be "Positional WAR, projections and value changes in this trade's league."
- app/games/would-you-rather/trade-board.tsx:130-131 (/games/would-you-rather): "Startup draft picks moved here, so each one is shown as the player taken at that seat." could be "Startup picks are shown as the player taken at that spot."
- app/games/would-you-rather/page.tsx:254-255 (/games/would-you-rather): "After that, signing in is what lets a vote be counted once per person. Without it the percentages would not be worth reading." could be "After that, sign in, so each person's vote counts once."
- app/games/signal-scout/skip-confirm-dialog.tsx:46-47 (/games/signal-scout): "The round ends right here. The player is revealed, you bank no points, and your Signal Streak resets to zero." could be "The player is revealed, you score nothing, and your Signal Streak resets."
- app/games/signal-scout/hint-controls.tsx:96 (/games/signal-scout): "Tier exhausted" could be "None left"
- app/games/signal-scout/mission-header.tsx:26 (/games/signal-scout): "The file is unredacted below. Start another round whenever you are ready." could be "The player and every clue are below."
- app/games/long-shot/leaderboard-rail.tsx:32-33 (/games/long-shot): "A daily board, an all-time board and a streak board, with today's top three on a podium. They are for signed-in players." could be "Sign in to see the daily, all-time and streak boards."
- lib/long-shot/client.ts:25 (/games/long-shot): "This attempt was closed when the day ended. Your answered prompts are kept as an abandoned day." could be "The day ended, so this attempt is closed. Your answered prompts are kept."
- app/games/long-shot/leaderboard-panel.tsx:132-133 (/games/long-shot): "Your account is kept off the public boards, so this is where you would stand; nobody else sees this row." could be "Only you see this. Your account is kept off the public boards."
- components/beam/beam-chat.tsx:546 and 550: "Below this, there are {n} example questions you can activate, a Help BEAM learn this button." could be "Below: {n} example questions, a Help BEAM learn this button."
- components/beacon-brief/preferred-source-link.tsx:26-27: "Google shows you more from the sites you pick, in Top Stories and in its AI answers." could be "Google then shows you more from us in Top Stories and AI answers."

## Flagged for SEO
Not changed, because each is a page heading, a title, a masthead description or an internal link title.
- app/games/signal-scout/page.tsx:418-419: masthead title and description. The description is long and overlaps the start screen.
- app/games/would-you-rather/page.tsx:197: masthead description.
- app/games/would-you-rather/would-you-rather-client.tsx:407, 424 and 445: panel headings, including "What this league knows about the pieces".
- app/games/would-you-rather/deep-read.tsx:91 and 129: section headings.
- app/games/page.tsx:67-68: masthead title and description.
- app/games/page.tsx:109: "Rankings board" as a link title. The glossary (N5) prefers "Rankings" for the public page.
- app/games/signal-scout/leaderboard-rail.tsx:251: h2 "Leaderboards & Info", Title Case.
- app/games/signal-scout/how-it-works.tsx:87 and 116: hidden h2 "How it works" and the visible "How Signal Scout works".
- app/games/long-shot/demo.tsx:128: h2 "Demo: three prompts from the 2024 season, not today's puzzle".
- app/games/long-shot/yesterday-panel.tsx:20: h2 "Your settled day" and "Your day, not yet settled".
- app/brief/(feed)/(index)/page.tsx:161 and 197: default Brief description and heading.
- app/brief/editions/page.tsx:120: masthead description.
- components/signal-guide/guide-panel.tsx:328: h2 "Not finding what you're looking for?"
- lib/games-catalog.ts:45, 53 and 61: game blurbs, shown on the games page.

## Left alone, possibly content
- The written-sections.tsx file of each of the three games (written explainers and questions with answers).
- app/games/signal-scout/how-it-works.tsx and app/games/long-shot/how-it-works.tsx rule text, apart from the "Eastern Time" note.
- app/guides/page.tsx: the guide cards, their summaries and the "guides shelf" introduction.
- The checklist and worksheet notes inside guides ("Nothing here is saved. Tick through it for one claim, then close the tab."), at chopped-classroom.tsx:464, dynasty-classroom.tsx:623, faab-classroom.tsx:288, playoff-classroom.tsx:482, trade-classroom.tsx:211 and superflex-classroom.tsx:439. They read as guide text. "Nothing is saved." would be enough if the owner counts them as helper text.
- The Discord invitation panels on the Brief, edition and guides pages.
- BEAM's answer sentences in lib/beam/answers/templates.ts and lib/beam/capabilities.

## Not checked
- The live site, any rendered page, and how a screen reader speaks these labels.
- Text stored in the database: clue labels and values, prompt text, Signal Guide entries, article text, captions written for each edition.
- Text built by helper files outside the area, such as the crowd against model sentence and the verdict explanation in Would You Rather?.
- Discord posts, emails, share images and admin pages.
- Whether each empty or error state can be reached by a visitor.
- Test pinning was checked by searching test files for key phrases. The tests were not run.
