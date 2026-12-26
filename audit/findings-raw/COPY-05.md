Covered: helper text, labels, column titles, buttons, empty states, short errors and spoken labels in On The Clock (app/tools/on-the-clock), Draft Tracker (app/my-beacon/draft-tracker, with its wording in lib/draft-tracker) and the league draft page (app/leagues/[league_id]/draft), by reading code only.

### COPY-05-01
- Category: Microcopy
- Severity: Medium
- Title: The two pick cards do not use the names the page gives them
- Before: "Pure Value" (and, on the second card, "Roster Need")
- After: "Best Available" (and, on the second card, "Team Need")
- What is wrong: The text above the cards explains Best Available and Team Need. The second card is headed Roster Need, and in the Balanced setting and in rookie drafts the first is headed Pure Value. A visitor, above all one moving by heading with a screen reader, has to guess which card is which.
- Location: app/tools/on-the-clock/player-spotlight.tsx:49, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: player-spotlight.tsx:49 and 55 against on-the-clock-client.tsx:3505 and 3508. Fallback text in lib/on-the-clock/recommend.ts:640 and 712, page.tsx:193 and written-sections.tsx:37 also say Best Available and Team Need.
- How checked: code trace only
- Proposed fix: Change the label on line 49 to "Best Available" and the label on line 55 from "Roster Need" to "Team Need". Leave the icons, ids and variant keys alone.
- What the fix could break: No test pins "Pure Value" or "Roster Need". In Compete, Rebuild and redraft leagues the first card still shows its own title ("Best value for a contender" or "Best value for a rebuild").
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-02
- Category: Microcopy
- Severity: Low
- Title: The Draft Tracker promises four questions but asks five
- Before: "Four short questions, one at a time. It saves as you answer, so you can come back to it."
- After: "Five short questions. Your answers save as you go."
- What is wrong: The setup page counts its own steps and shows Step 1 of 5. The page before it says there are four. The count is wrong and the sentence is longer than it needs to be.
- Location: app/my-beacon/draft-tracker/page.tsx:80, /my-beacon/draft-tracker
- Evidence: lib/draft-tracker/wizard.ts:62 always returns five steps: format, order, tracking, room, name. The same wrong count is in the page description at app/my-beacon/draft-tracker/new/page.tsx:14, flagged below.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: No test found that pins this text. If a step is added later the number has to change again.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-03
- Category: Microcopy
- Severity: Low
- Title: The available players note names the wrong sort order
- Before: "Sorted by FF Beacon value. Drafted players drop off automatically."
- After: "Drafted players drop off automatically."
- What is wrong: The note says the list is sorted by FF Beacon value. When our recommended order is available, the table starts in that order. The visitor is told one thing and shown another.
- Location: app/tools/on-the-clock/on-the-clock-client.tsx:3575, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: available-list.tsx:200 starts the sort on "recommended" when hasOrdering is true. The table already states its own sort order in its summary line.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: No test found that pins this text. The sort order stays stated beside the table.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-04
- Category: Microcopy
- Severity: Low
- Title: The rosters note says power ranking even when sorted by Draft Pulse
- Before: "Every team so far by FF Beacon value: drafted players plus their future draft picks. {showMine ? " Your team only." : " Ordered by power ranking."} Future pick values are estimates."
- After: "FF Beacon value of drafted players plus future picks. Future pick values are estimates."
- What is wrong: The sentence always says the teams are ordered by power ranking. The buttons below it can order them by Draft Pulse, and the sentence does not change. The buttons already say which order is on.
- Location: app/tools/on-the-clock/rosters-rankings.tsx:175, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: rosters-rankings.tsx:177 depends only on showMine, not on sortBy (lines 212 to 220).
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: No test found that pins this text. The My team and Power rankings buttons still say which view is open.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-05
- Category: Microcopy
- Severity: Low
- Title: A long explanation above the two pick cards
- Before: "Who to pick right now. Best Available is the highest FF Beacon value left on your real board. Team Need weighs that value against the holes in your lineup and your league format."
- After: "Best Available is the best value left. Team Need weighs that value against your lineup and league format."
- What is wrong: This is read before every pick, when a drafter has little time. It can define both cards in two short sentences.
- Location: app/tools/on-the-clock/on-the-clock-client.tsx:3503, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: on-the-clock-client.tsx:3503 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: No test found that pins this text. The names must match the cards, so apply COPY-05-01 with it.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-06
- Category: Microcopy
- Severity: Suggestion
- Title: Long intro on the saved drafts screen
- Before: "We load every draft on your saved Sleeper username, whether drafting now, pre-draft, or completed. Press Look up a username to see somebody else's."
- After: "Every draft on your saved Sleeper username. Use Look up a username to see someone else's."
- What is wrong: The sentence lists every draft stage, and the list below is already grouped by stage. It also says Press, where the site prefers wording that fits any device.
- Location: app/tools/on-the-clock/on-the-clock-client.tsx:2557, /tools/on-the-clock
- Evidence: on-the-clock-client.tsx:2557 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: No test found that pins this sentence. The words Look up a username must stay the same as the button (components/sleeper-handle/identity-card.tsx:56).
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-07
- Category: Microcopy
- Severity: Suggestion
- Title: Long intro on the connect screen
- Before: "Enter your Sleeper username to load every draft you are in, whether drafting now, pre-draft, or completed, and step into the draft room."
- After: "Enter your Sleeper username to find your drafts: live, upcoming and completed."
- What is wrong: The visitor needs to know one thing: enter a Sleeper username to find drafts. The rest repeats the headings they will see next.
- Location: app/tools/on-the-clock/on-the-clock-client.tsx:2558, /tools/on-the-clock
- Evidence: on-the-clock-client.tsx:2558 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-08
- Category: Microcopy
- Severity: Suggestion
- Title: The choose a draft note is longer than needed
- Before: "Actively drafting leagues lead the list, with pre-draft and completed drafts below. Open a completed draft to review its results, grades, trades, and awards."
- After: "Live drafts come first. Open a completed one for its results, grades, trades and awards."
- What is wrong: It describes the order of a list that has its own group headings. The useful part is what a completed draft shows.
- Location: app/tools/on-the-clock/on-the-clock-client.tsx:2729, /tools/on-the-clock
- Evidence: on-the-clock-client.tsx:2729 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-09
- Category: Microcopy
- Severity: Suggestion
- Title: The username form repeats the list of draft stages
- Before: "We show every league with a draft, grouped by drafting now, pre-draft, and completed."
- After: "Shows live, upcoming and completed drafts."
- What is wrong: The text above the form already says which drafts are found. This line says it again with more words.
- Location: app/tools/on-the-clock/username-gate.tsx:123, /tools/on-the-clock
- Evidence: username-gate.tsx:123 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-10
- Category: Microcopy
- Severity: Suggestion
- Title: The short list warning is hard to follow
- Before: "Some categories are showing their first few leagues only. If a draft is missing, Refresh once it opens."
- After: "Not every league is listed. If a draft is missing, refresh once it opens."
- What is wrong: Categories showing their first few leagues does not plainly say that some leagues are missing. That is the fact the visitor needs.
- Location: app/tools/on-the-clock/league-picker.tsx:172, /tools/on-the-clock
- Evidence: league-picker.tsx:172 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-11
- Category: Microcopy
- Severity: Suggestion
- Title: The no drafts message says the same thing twice
- Before: "No leagues with a draft for this username and season. Check the season, or refresh once your draft opens."
- After: "Check the username and season, or refresh once your draft opens."
- What is wrong: The heading already says no leagues with a draft were found. The line under it repeats that before it gets to the advice.
- Location: app/tools/on-the-clock/league-picker.tsx:208, /tools/on-the-clock
- Evidence: league-picker.tsx:208 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-12
- Category: Microcopy
- Severity: Suggestion
- Title: The player pool notice explains too much
- Before: "Detected format: {formatLabel}. The pool is set automatically from your Sleeper league and draft settings."
- After: "Detected format: {formatLabel}. Set from your Sleeper league and draft."
- What is wrong: This is a pop-up a drafter has to close. How the pool was chosen fits in a few words.
- Location: app/tools/on-the-clock/pool-notice.tsx:171, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: pool-notice.tsx:171 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-13
- Category: Microcopy
- Severity: Suggestion
- Title: The switched off message repeats its heading
- Before: "The live draft room is closed for the moment. Sleeper League Pulse reads the same leagues, so you can still go through your rosters and your draft picks there."
- After: "You can still see your rosters and draft picks in Sleeper League Pulse."
- What is wrong: The heading says On The Clock is switched off. The first sentence says it again before giving the useful alternative.
- Location: app/tools/on-the-clock/feature-off-notice.tsx:15, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: feature-off-notice.tsx:15 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: app/tools/on-the-clock/page.test.tsx:110 pins the heading, not this sentence.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-14
- Category: Microcopy
- Severity: Suggestion
- Title: The hidden table description is long and incomplete
- Before: "Available players, sortable by value, overall rank, position rank, and Sleeper ADP. The ADP column compares each player's market draft position against their FF Beacon rank."
- After: "Available players. Column buttons sort the table. The ADP column also compares Sleeper ADP with our board."
- What is wrong: A screen reader reads this on entering the table. It lists some sortable columns but leaves out projected points and our order, and each column button already says what it sorts.
- Location: app/tools/on-the-clock/available-list.tsx:348, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: available-list.tsx:348 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-15
- Category: Microcopy
- Severity: Low
- Title: The projection hit rate is explained twice in one sentence
- Before: "Beats his own weekly projection ${pct}% of the time, so the number to his left is one he clears about ${pct} weeks in 100.${sample}"
- After: "Beats his weekly projection ${pct}% of the time.${sample}"
- What is wrong: The tooltip gives the percent, then says the same percent again as weeks in 100. It also refers to the number to his left, which means nothing to someone listening.
- Location: app/tools/on-the-clock/available-list.tsx:138, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: available-list.tsx:138 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: No test pins this sentence. The sample sentence that follows it is kept.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-16
- Category: Microcopy
- Severity: Suggestion
- Title: The missing projection text is longer than the site's standard
- Before: "No weekly projection published for this player"
- After: "No projection"
- What is wrong: The site glossary uses No projection. This longer version is read inside a card that is already about one player.
- Location: app/tools/on-the-clock/player-spotlight.tsx:429, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: player-spotlight.tsx:429 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: No test found that pins this text. It is the spoken text behind a dash, so it must stay non-empty.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-17
- Category: Microcopy
- Severity: Suggestion
- Title: The missing hit rate text is too long
- Before: "Not enough graded weeks to measure how often he beats his projection"
- After: "Not enough graded weeks"
- What is wrong: The label beside it already says Beats projection. The reason is enough.
- Location: app/tools/on-the-clock/player-spotlight.tsx:443, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: player-spotlight.tsx:443 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-18
- Category: Microcopy
- Severity: Suggestion
- Title: Market draft slot does not explain ADP
- Before: "Market draft slot"
- After: "Average draft position"
- What is wrong: The label above says Market ADP and the line below says Market draft slot. A first-time visitor still does not learn what ADP stands for.
- Location: app/tools/on-the-clock/player-spotlight.tsx:338, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: player-spotlight.tsx:338 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-19
- Category: Microcopy
- Severity: Suggestion
- Title: The empty pick card is wordy
- Before: "We will tailor this the moment we can detect your team or you make your first pick."
- After: "This fills in once we find your team or you make your first pick."
- What is wrong: Tailor this the moment we can detect is a long way to say the card is waiting for a team or a first pick.
- Location: app/tools/on-the-clock/player-spotlight.tsx:379, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: player-spotlight.tsx:379 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-20
- Category: Microcopy
- Severity: Suggestion
- Title: The est note is hard to read aloud
- Before: "Entries marked est carry no Sleeper ADP, so they are placed by FF Beacon rank instead."
- After: "est: no Sleeper ADP, so placed by FF Beacon rank."
- What is wrong: Entries marked est carry no Sleeper ADP is an awkward sentence by eye or ear. It can say what est means first.
- Location: app/tools/on-the-clock/draft-radar.tsx:203, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: draft-radar.tsx:203 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-21
- Category: Microcopy
- Severity: Low
- Title: The Draft Pulse intro is long and uses a term the site is retiring
- Before: "Each roster's best starting lineup, scored in your league's scoring over the {weeks === 1 ? "one remaining week" : `${weeks} remaining weeks`} and ranked inside this league. No expected wins or playoff odds: a draft has no schedule to play."
- After: "Each team's best lineup in your league's scoring, over the {weeks === 1 ? "one remaining week" : `${weeks} remaining weeks`}. A draft has no schedule, so there are no projected wins or playoff odds."
- What is wrong: It says expected wins, while the site's agreed term is projected wins. The last clause about a schedule can be shorter.
- Location: app/tools/on-the-clock/draft-pulse-board.tsx:254, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: draft-pulse-board.tsx:254 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-22
- Category: Microcopy
- Severity: Suggestion
- Title: The estimated scoring note uses technical wording
- Before: "This league's scoring settings are not captured yet, so these points use a standard approximation."
- After: "We do not have this league's scoring settings yet, so these points are estimates."
- What is wrong: Settings not captured and standard approximation are developer phrases. Standard can also be misread as standard scoring, which is a real scoring type.
- Location: app/tools/on-the-clock/draft-pulse-board.tsx:261, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: draft-pulse-board.tsx:261 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-23
- Category: Microcopy
- Severity: Suggestion
- Title: The Draft Pulse table note can say what the columns mean
- Before: "Who can put the most points on the field right now. The slot column is where each team is thinnest."
- After: "Projected points from each team's best lineup. Thinnest slot is its weakest starting spot."
- What is wrong: The current text is chatty and calls a column the slot column. Naming the column helps anyone reading the table.
- Location: app/tools/on-the-clock/draft-pulse-board.tsx:284, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: draft-pulse-board.tsx:284 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-24
- Category: Microcopy
- Severity: Suggestion
- Title: The value table note has more words than it needs
- Before: "What each roster is worth: drafted players plus future picks. Picks trade well and score nothing, so this order differs from the one above."
- After: "Drafted players plus future picks. Picks have value but score no points, so this order differs from Draft Pulse."
- What is wrong: It should say what is counted and why the order differs. The first clause adds nothing to the heading Ranked by FF Beacon value.
- Location: app/tools/on-the-clock/draft-pulse-board.tsx:298, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: draft-pulse-board.tsx:298 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-25
- Category: Microcopy
- Severity: Suggestion
- Title: The two rankings note reads like a riddle
- Before: "Starting better than you own means getting more out of less. Owning more than you start usually means picks and bench depth."
- After: "Teams with a strong lineup but less value, or the reverse. High value with a weak lineup usually means picks and bench depth."
- What is wrong: Starting better than you own and owning more than you start take a second read. The visitor only needs the usual cause.
- Location: app/tools/on-the-clock/draft-pulse-board.tsx:313, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: draft-pulse-board.tsx:313 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-26
- Category: Microcopy
- Severity: Suggestion
- Title: Each ranking gap is stated twice
- Before: "{ordinalRank(row.pulse.rank)} by Draft Pulse, {ordinalRank(row.team.rank)} by value: {places} {places === 1 ? "place" : "places"} {startsBetter ? "better" : "worse"} on the field than on paper."
- After: "{ordinalRank(row.pulse.rank)} by Draft Pulse, {ordinalRank(row.team.rank)} by value."
- What is wrong: The sentence gives both ranks and then works out the difference in words. On the field than on paper is also a figure of speech a new visitor has to decode.
- Location: app/tools/on-the-clock/draft-pulse-board.tsx:673, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: draft-pulse-board.tsx:673 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: No test found that pins this text. The places variable becomes unused, so remove it too or lint may warn.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-27
- Category: Microcopy
- Severity: Suggestion
- Title: Column title for points per week
- Before: "Pts / wk"
- After: "Pts/wk"
- What is wrong: The site's agreed short form is Pts/wk. The header has no full term for a screen reader, which reads the short form and the slash.
- Location: app/tools/on-the-clock/draft-pulse-board.tsx:507, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: draft-pulse-board.tsx:507. The full term is only in the table caption, not in the header cell.
- How checked: code trace only
- Proposed fix: Show "Pts/wk" in a span marked aria-hidden, and add a visually hidden "Projected points per week" in the same header cell, as available-list.tsx:399 and 400 already do.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-28
- Category: Microcopy
- Severity: Suggestion
- Title: A five word column title
- Before: "Starters beat their projection"
- After: "Beats proj"
- What is wrong: Starters beat their projection is the longest title in the table, which already scrolls sideways when it does not fit. The glossary short form is Beats proj.
- Location: app/tools/on-the-clock/draft-pulse-board.tsx:517, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: draft-pulse-board.tsx:517 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Show "Beats proj" in a span marked aria-hidden, and add a visually hidden "How often starters beat their projection" in the same header cell. For sighted readers, add "Beats proj is how often starters beat their projection." to the note at line 284.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-29
- Category: Microcopy
- Severity: Suggestion
- Title: The Starters column does not say what it counts
- Before: "Starters"
- After: "Starters"
- What is wrong: The column shows how many starting slots are filled, as a number such as 8.0. The title Starters alone does not tell a listener that.
- Location: app/tools/on-the-clock/draft-pulse-board.tsx:511, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: draft-pulse-board.tsx:511 heads the column that prints row.pulse.startersFilled.
- How checked: code trace only
- Proposed fix: Keep the visible word in a span marked aria-hidden and add a visually hidden "Starting slots filled" in the same header cell. Only the spoken name changes.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-30
- Category: Microcopy
- Severity: Suggestion
- Title: The projection coverage sentence is wordy
- Before: "players carry a weekly projection; the rest are judged on value alone."
- After: "players have a weekly projection. The rest count on value only."
- What is wrong: Carry a weekly projection and judged on value alone are roundabout. This sits inside an already long paragraph about the visitor's team.
- Location: app/tools/on-the-clock/draft-pulse-board.tsx:404, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: draft-pulse-board.tsx:404 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-31
- Category: Microcopy
- Severity: Suggestion
- Title: The grading note argues more than it explains
- Before: "Curved against the {grades.length - 1} other {grades.length === 2 ? "draft" : "drafts"} in this room, not against every draft on the site. Everyone here picks from the same pool. {inProgress && " The draft is still running, so these move with every pick."}"
- After: "Graded against this league only.{inProgress && " Grades move with every pick."}"
- What is wrong: The visitor needs to know the grade compares this league only. The rest makes a case for the method.
- Location: app/tools/on-the-clock/draft-grades.tsx:94, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: draft-grades.tsx:94 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-32
- Category: Microcopy
- Severity: Suggestion
- Title: The missing projections note on grades is technical
- Before: "No weekly projections for this league, so the starting lineup and reliability components were left out. The rest carry the full weight."
- After: "No weekly projections for this league, so grades leave out starting lineup and reliability."
- What is wrong: Components and carry the full weight describe the formula. The visitor needs to know which two parts are missing.
- Location: app/tools/on-the-clock/draft-grades.tsx:101, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: draft-grades.tsx:101 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-33
- Category: Microcopy
- Severity: Suggestion
- Title: The footnote under the grades is dense
- Before: "A component with no data is dropped, not scored zero, and the others carry its weight. Redraft leagues have no future-assets component, and a team that never traded has no trades component."
- After: "A part with no data is left out, not scored zero, and the other parts count for more. Examples: future picks in redraft leagues, or trades for a team that made none."
- What is wrong: It uses component three times and explains weighting in the abstract. Each grade already lists what was left out of it and why.
- Location: app/tools/on-the-clock/draft-grades.tsx:199, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: draft-grades.tsx:199 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-34
- Category: Microcopy
- Severity: Suggestion
- Title: The grades not ready message is out of order
- Before: "Every pick priced against its slot. Grades appear once this format's FF Beacon values load."
- After: "Grades appear once FF Beacon values load for this format."
- What is wrong: Every pick priced against its slot is a fragment that does not say what the visitor is waiting for.
- Location: app/tools/on-the-clock/draft-grades.tsx:55, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: draft-grades.tsx:55 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-35
- Category: Microcopy
- Severity: Suggestion
- Title: The old draft message is stiff
- Before: "Its results are frozen as computed, so it will not be regraded. New drafts are graded automatically."
- After: "Locked drafts are not graded later. New drafts are graded automatically."
- What is wrong: Frozen as computed is developer language. The point is that this draft will not get grades.
- Location: app/tools/on-the-clock/on-the-clock-client.tsx:3949, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: on-the-clock-client.tsx:3949 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-36
- Category: Microcopy
- Severity: Suggestion
- Title: What your picks cost you has a long intro
- Before: "Every pick of yours where a more valuable player was still sitting there, measured at the values this draft is graded against. Most drafts have several; the number worth arguing about is the size of the gap."
- After: "Your picks where a more valuable player was still available, using the same values as the grades. Most drafts have several, so look for the big gaps."
- What is wrong: The first sentence is enough to read the table. The advice on what is worth arguing about can be a few words.
- Location: app/tools/on-the-clock/on-the-clock-client.tsx:3979, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: on-the-clock-client.tsx:3979 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-37
- Category: Microcopy
- Severity: Suggestion
- Title: The perfect draft message is clumsy
- Before: "At every one of your picks you took the most valuable player on the board. That is rarer than it sounds."
- After: "You took the most valuable player available with every pick."
- What is wrong: At every one of your picks is hard to read quickly. The second sentence is a claim with no figure behind it.
- Location: app/tools/on-the-clock/draft-extras.tsx:24, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: draft-extras.tsx:24 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-38
- Category: Microcopy
- Severity: Suggestion
- Title: The awards intro uses a figure of speech
- Before: "Live hardware for your league. Holders change on every sync as the picks and trades roll in."
- After: "Awards update on every sync as picks and trades come in."
- What is wrong: Live hardware and roll in may puzzle a visitor or a listener. The fact is that awards change with each sync.
- Location: app/tools/on-the-clock/rankings-awards.tsx:162, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: rankings-awards.tsx:162 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-39
- Category: Microcopy
- Severity: Suggestion
- Title: The finished draft opening line repeats the heading
- Before: "{leagueName}, {season}, {teamCount} teams. There is nobody left to pick, so here is how it went."
- After: "{leagueName}, {season}, {teamCount} teams."
- What is wrong: The heading says the draft is in the books. The visitor does not need to be told again that nobody is left to pick.
- Location: app/tools/on-the-clock/draft-complete.tsx:426, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: draft-complete.tsx:426 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-40
- Category: Microcopy
- Severity: Suggestion
- Title: The note on the grade figures is long
- Before: "Every figure below is measured against the other teams in this room, not against fantasy football at large."
- After: "Grades and ranks compare you with this league only."
- What is wrong: It makes one point: the comparison is with this league. Not against fantasy football at large adds nothing.
- Location: app/tools/on-the-clock/draft-complete.tsx:474, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: draft-complete.tsx:474 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-41
- Category: Microcopy
- Severity: Low
- Title: The best and worst pick lines are hard to tell apart
- Before: "Taken at ${myGrade.worstPick.pickNo}, above the market price for that slot."
- After: "Pick ${myGrade.worstPick.pickNo}, worth less than that slot usually brings."
- What is wrong: Ahead of what the market said and above the market price both sound like praise. A listener cannot tell that the second one means the pick cost too much.
- Location: app/tools/on-the-clock/draft-complete.tsx:366, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: lib/on-the-clock/draft-grade.ts:570 sets the worst pick only when its surplus is below zero, and line 562 sets the best pick only when it is above zero.
- How checked: code trace only
- Proposed fix: Replace the text on line 366 with the After line, and line 354 ("Taken at ${myGrade.bestPick.pickNo}, ahead of what the market said that slot was worth.") with "Pick ${myGrade.bestPick.pickNo}, worth more than that slot usually brings."
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-42
- Category: Microcopy
- Severity: Suggestion
- Title: The projection coverage tile is long
- Before: "Players on your roster carrying a weekly projection. The rest sit outside the lineup math, defensive picks included: Draft Pulse covers offense only."
- After: "Your players with a weekly projection. The rest are not in your lineup score. Draft Pulse covers offense only."
- What is wrong: It is the longest text on the finished draft figures. Carrying a weekly projection and sit outside the lineup math both have plain versions.
- Location: app/tools/on-the-clock/draft-complete.tsx:396, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: draft-complete.tsx:396 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace line 396, and shorten the version on line 397 to "Your players with a weekly projection. The rest are not in your lineup score."
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-43
- Category: Microcopy
- Severity: Suggestion
- Title: The look back note does not say what is there
- Before: "Four views of the two hours you just spent, all built from the frozen board."
- After: "Four ways to review your draft."
- What is wrong: Two hours is a guess at how long the draft took, and it will be wrong for many drafts. The buttons below name the four views.
- Location: app/tools/on-the-clock/draft-complete.tsx:504, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: draft-complete.tsx:504 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-44
- Category: Microcopy
- Severity: Suggestion
- Title: The League Pulse intro on the finished draft is the longest helper on the screen
- Before: "Your draft board is a real team now. League Pulse reads that roster every week and answers what the draft could not: how many games it wins from here, which positions are still worth paying for, and whether the trade sitting in your inbox actually helps."
- After: "League Pulse follows your new team all season: projected wins, positions worth paying for, and whether a trade helps."
- What is wrong: At about 255 characters it is on the glossary's list of longest descriptions. The six items under it already explain what League Pulse does.
- Location: app/tools/on-the-clock/draft-complete.tsx:569, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: draft-complete.tsx:569 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-45
- Category: Microcopy
- Severity: Suggestion
- Title: The line above League Pulse is filler
- Before: "Continue your journey with"
- After: "Next up"
- What is wrong: Continue your journey with is stock wording, and journey is on the owner's banned word list. The heading right after it is the name of the tool.
- Location: app/tools/on-the-clock/draft-complete.tsx:560, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: draft-complete.tsx:560 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-46
- Category: Microcopy
- Severity: Suggestion
- Title: The Positional WAR blurb is long
- Before: "One curve per position showing where the talent runs out in your league, so you know which slot is worth paying up for."
- After: "Shows where the talent runs out at each position in your league."
- What is wrong: It should say what the page shows in one plain clause. Paying up for is trade slang.
- Location: app/tools/on-the-clock/draft-complete.tsx:234, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: draft-complete.tsx:234 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-47
- Category: Microcopy
- Severity: Suggestion
- Title: The trade blurb explains the method
- Before: "Build any deal and see it graded twice, on value and on wins, because those two answers routinely disagree."
- After: "Build any trade and see it graded on value and on wins."
- What is wrong: The visitor needs to know a trade gets two grades. The reason for having two can wait for the page itself.
- Location: app/tools/on-the-clock/draft-complete.tsx:239, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: draft-complete.tsx:239 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-48
- Category: Microcopy
- Severity: Suggestion
- Title: The trade builder note packs in three pricing rules
- Before: "A made pick is worth the player taken. An unmade one is priced by Sleeper ADP. Future-year picks use FF Beacon pick values, since an unscouted class has none."
- After: "A made pick is worth the player taken. Unmade picks use Sleeper ADP, and future years use FF Beacon pick values."
- What is wrong: An unscouted class has none is hard to follow. The three rules fit in two short sentences without it.
- Location: app/tools/on-the-clock/trade-analyzer.tsx:82, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: trade-analyzer.tsx:82 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-49
- Category: Microcopy
- Severity: Suggestion
- Title: The draft board instructions describe the design
- Before: "Every cell is a button. Choose a pick and we will ask which side it belongs on. Picks already in the trade are outlined and footed with their side; press one again to take it out."
- After: "Choose a pick, then its side. Choose it again to remove it. Picks in the trade are outlined and show their side."
- What is wrong: Every cell is a button and footed with their side describe how it looks. The visitor needs the action, and each cell already says what it does.
- Location: app/tools/on-the-clock/trade-analyzer.tsx:444, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: trade-analyzer.tsx:444 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-50
- Category: Microcopy
- Severity: Suggestion
- Title: Click the draft board assumes a mouse
- Before: "Click the draft board"
- After: "Choose from the board"
- What is wrong: The site's own rule is not to tell people to click or tap. The button next to it says Choose from a list, so the pair can match.
- Location: app/tools/on-the-clock/trade-analyzer.tsx:422, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: trade-analyzer.tsx:422 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: app/tools/on-the-clock/signed-out-callbacks.test.tsx:86 finds the button by the exact name "Click the draft board", so that test has to change with it.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-51
- Category: Microcopy
- Severity: Suggestion
- Title: The unpriced pick message is roundabout
- Before: "We cannot price this slot. There is no FF Beacon value for the player behind it, so adding it would leave a hole in the totals rather than a number."
- After: "This pick cannot be added. The player expected there has no FF Beacon value."
- What is wrong: A hole in the totals rather than a number is a figure of speech. The visitor needs to know the pick cannot be added and why.
- Location: app/tools/on-the-clock/add-asset-dialog.tsx:133, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: add-asset-dialog.tsx:133 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-52
- Category: Microcopy
- Severity: Suggestion
- Title: The estimated pick message is long
- Before: "This pick has not been made yet, so we are treating it as the player Sleeper ADP says would go there. The report will say which assets were estimated this way."
- After: "Estimate: this pick is not made yet, so it is priced as the player Sleeper ADP puts there. The report marks estimates."
- What is wrong: The visitor is mid trade and needs one fact: the value is an estimate from Sleeper ADP.
- Location: app/tools/on-the-clock/add-asset-dialog.tsx:126, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: add-asset-dialog.tsx:126 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-53
- Category: Microcopy
- Severity: Low
- Title: The report form error is vague
- Before: "Something went wrong sending your report. Please try again."
- After: "We could not send your report. Try again."
- What is wrong: Something went wrong does not say what failed. The site's rule is to say what we could not do and then what to do next.
- Location: app/tools/on-the-clock/report-format-dialog.tsx:162, /tools/on-the-clock and /leagues/[league_id]/draft
- Evidence: report-format-dialog.tsx:162 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text on line 162, and drop "Please" from line 166 so it reads "We could not reach the server. Check your connection and try again."
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-54
- Category: Microcopy
- Severity: Suggestion
- Title: The Draft Tracker intro is long and says Tap
- Before: "You get one long list of players in whatever order you want them. Tap a player to take him for your team, or mark him gone when somebody else does. Nothing here talks to Sleeper, so it works at a kitchen table just as well as on another site."
- After: "One list of players, in the order you choose. Mark each player as yours or gone. It does not connect to Sleeper, so it works for any draft."
- What is wrong: Tap leaves out keyboard and screen reader users. The fact that matters most, that it works for any draft, comes last.
- Location: app/my-beacon/draft-tracker/page.tsx:66, /my-beacon/draft-tracker
- Evidence: page.tsx:66 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-55
- Category: Microcopy
- Severity: Low
- Title: A missing value has two different wordings in the tracker
- Before: "No value"
- After: "No market value"
- What is wrong: The site's agreed wording is No market value. On a phone this list says No value, which can sound like the player is worthless, and on a wide screen it says something else again.
- Location: app/my-beacon/draft-tracker/[trackerId]/available-players.tsx:92, /my-beacon/draft-tracker/[trackerId]
- Evidence: available-players.tsx:92 (phone layout) against available-players.tsx:389 (wide layout).
- How checked: code trace only
- Proposed fix: Change line 92, and change the spoken text on line 389 ("No value from {sourceLabel}") to "No market value".
- What the fix could break: No test found that pins either text. The source name is still shown in the settings card.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-56
- Category: Microcopy
- Severity: Suggestion
- Title: The hidden table description repeats the buttons
- Before: "Players still available, ordered by {orderPhrase(orderBy, sourceLabel)}. {summary} Each row has a button to draft the player to your team and a button to mark him taken by somebody else."
- After: "Players still available, ordered by {orderPhrase(orderBy, sourceLabel)}. {summary}"
- What is wrong: A screen reader hears this on entering the table. Every row's buttons already name the player and the action.
- Location: app/my-beacon/draft-tracker/[trackerId]/available-players.tsx:257, /my-beacon/draft-tracker/[trackerId]
- Evidence: available-players.tsx:257 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-57
- Category: Microcopy
- Severity: Low
- Title: One action has two names in the tracker
- Before: "Start the board over"
- After: "Clear the board"
- What is wrong: The button says Start the board over, and the box it opens has a button that says Clear the board. Using one name tells the visitor it is the same action.
- Location: app/my-beacon/draft-tracker/[trackerId]/draft-room.tsx:588, /my-beacon/draft-tracker/[trackerId]
- Evidence: draft-room.tsx:588 against confirmLabel at draft-room.tsx:714.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-58
- Category: Microcopy
- Severity: Suggestion
- Title: The format help text on setup is long
- Before: "This decides which values and which ADP list we show, so a dynasty room is never priced off a redraft market. Values for this format come from {sourceLabel}."
- After: "Sets which values and ADP you see. Values for this format come from {sourceLabel}."
- What is wrong: The visitor needs to know what the choice changes and where the values come from. The example about a dynasty room does not add to that.
- Location: app/my-beacon/draft-tracker/new/draft-wizard.tsx:355, /my-beacon/draft-tracker/new
- Evidence: draft-wizard.tsx:355 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-59
- Category: Microcopy
- Severity: Suggestion
- Title: The team count help text is long
- Before: "Anywhere from {MIN_TEAMS} to {MAX_TEAMS}. This is what turns each pick into a draft slot, so the fourth pick of a 12 team draft reads 1.04 and the thirteenth reads 2.01."
- After: "{MIN_TEAMS} to {MAX_TEAMS}. Used to number picks: with 12 teams, the 13th pick is 2.01."
- What is wrong: It gives two worked examples of pick numbering. One is enough, and the text is tied to the field, so a screen reader reads it there.
- Location: app/my-beacon/draft-tracker/new/draft-wizard.tsx:447, /my-beacon/draft-tracker/new
- Evidence: draft-wizard.tsx:447 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the text with the After line. No other change.
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

### COPY-05-60
- Category: Microcopy
- Severity: Suggestion
- Title: The empty saved drafts message is long
- Before: "Use Set up a draft above to make one. Every draft saves as you go and keeps the name you give it, so you can close the page mid draft and pick it back up here on any device."
- After: "Set up a draft to start. Drafts save as you go, so you can continue on any device."
- What is wrong: It explains saving, naming and devices before the visitor has made a draft. The action and one benefit are enough.
- Location: app/my-beacon/draft-tracker/saved-drafts-list.tsx:76, /my-beacon/draft-tracker
- Evidence: saved-drafts-list.tsx:76 holds the text quoted in Before.
- How checked: code trace only
- Proposed fix: Replace the sentence and keep the link on the words "Set up a draft".
- What the fix could break: Nothing found. A search of the test files found no test that pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, because the text was read in the code

## Flagged for SEO
Headings, titles and descriptions left unchanged.
- app/tools/on-the-clock/page.tsx:36 page description, and 207 and 208 hero title and description
- app/tools/on-the-clock/page.tsx:182 and 185 community section headings
- app/tools/on-the-clock/on-the-clock-client.tsx:2547 and 2724 step headings (tests pin "Connect your draft to begin" and "Choose your draft")
- app/tools/on-the-clock/draft-complete.tsx:423, 473 and 503 headings on the finished draft screen
- app/tools/on-the-clock/draft-pulse-board.tsx:310 and 331 section headings
- app/tools/on-the-clock/rosters-rankings.tsx:172 "Rosters and rankings"
- app/my-beacon/draft-tracker/page.tsx:16 page description, and 61 heading "Track a draft we cannot see."
- app/my-beacon/draft-tracker/new/page.tsx:14 page description says "four short questions" but there are five steps. This one is wrong and should be corrected with COPY-05-02.
- lib/draft-tracker/wizard.ts:67 to 73 setup questions, used as h2 headings
- app/leagues/[league_id]/draft/page.tsx:107 to 110 title and description

## Left alone, possibly content
- app/tools/on-the-clock/written-sections.tsx: explainer and question and answer text
- app/tools/on-the-clock/page.tsx:193 to 200: feature list on the tool's landing page
- lib/on-the-clock/rationale.ts and the written reviews in lib/on-the-clock/draft-grade.ts: generated reasoning shown on cards. Tests pin many of the rationale sentences.

## Not checked
- The live site, any rendered page, phone layout, and how a screen reader speaks these labels.
- Text stored in the database, including format and source display names and Signal Guide text.
- Shared components used on these pages but kept elsewhere (Sleeper username card, league filter bar, post-draft offer, league masthead, decision values notice).
- Wording generated in lib/on-the-clock (alerts, award details, sync status, error messages), except where a finding cites it.
- Tests were searched for most of the quoted phrases and nearby test assertions were listed, but no test was run.
- Smaller wordy lines (drafted players note, team names dialog, assign team dialog, roster notes) were read and left out to stay within the 60 finding limit.
