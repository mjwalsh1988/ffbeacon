Verification of audit/findings-raw/COPY-07.md. All checks were made by reading the code. No live requests were needed.

### COPY-07-01
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes
- Reason: results-section.tsx:91, 96 and 101 print bare percentages, and lib/manager-pulse/results.ts:206-224 flips points against, so 100% is the fewest conceded. Nothing on the page says so. One fact the finding missed: lib/manager-pulse/load.ts:384-386 sets a finish only for the champion (1) and the runner-up (2), and computeAvgFinishPercentile drops every null finish. The average finish figure therefore covers only seasons that ended first or second and is always near 100%.
- Fix check: safe with this change: the two points labels are safe as proposed. "Average finish (100% is first place)" would make a misleading figure look more certain. The label must say it covers only seasons that ended first or second, or the row needs its own data fix first. The last-place count has the same cause (finish can never equal the team count in a league of three or more).
- Duplicate of: none

### COPY-07-02
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes (the string is on lib/league-emphasis.ts:51)
- Reason: lib/league-power-pulse-data.ts:376-382 sorts by pulseRank, then Power Pulse score. The table does not re-sort, and the only place valueHint is printed is pulse-rankings-table.tsx:142. "Ordered by projected wins" is false, and the projected standings table lower on the page is the one ordered that way.
- Fix check: safe as proposed. league-emphasis.test.ts only needs more than 40 characters.
- Duplicate of: none

### COPY-07-03
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes
- Reason: At desktop width the team name is a Link to hrefFor(team) (lines 250-255), and the breakdown opens from the button at 321-334. The caption's "Activate a team to open its full breakdown" is true only below the md width.
- Fix check: safe with this change: the caption is also where "the difference between the two rankings" explains the "up 3" and "down 2" words in the value cell, so something is lost. Keep a short clause such as "Up or down shows how far the value rank differs from the Power Pulse rank."
- Duplicate of: none

### COPY-07-04
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Lines 247-260 are two links with the same address, "Sign in" and "Sign in or register". The site's own league sign-in notice already uses "Create a free account" beside "Sign in" with one shared address, and components/league-sign-in-notice.test.tsx:105-106 pins that pair. Nothing is blocked today, so Low fits better than Medium.
- Fix check: safe as proposed. The login form opens in sign-in mode, but it has a "Create one" button and its page title is "Sign in or register".
- Duplicate of: none

### COPY-07-05
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: windowSentence uses the term with no definition. No definition was found in app/tools/manager-pulse or components/manager-pulse, and written-sections.tsx:102 also uses the term without explaining it. It is an unfamiliar word that can be worked out, so Low.
- Fix check: safe with this change: the text continues with ", found inside a 2023 to 2026 window." or ", since 2019.", so the bracket lands mid-sentence. A separate last sentence reads better: "A league-season is one league for one year." No test calls windowSentence.
- Duplicate of: none

### COPY-07-06
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The string at lib/league-emphasis.ts:59 prints only above this table. It does not name the Value rank column, and its second sentence is commentary.
- Fix check: safe as proposed. The new line is over 40 characters.
- Duplicate of: none

### COPY-07-07
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, except that the pulse-detail.tsx labels are at 272 and 282
- Reason: In the regular season these cells hold pctOdds values under the plain words "Title" and "Playoffs". The hidden captions already say "title odds" and "playoff odds", so only the visible headers are vague. Matches glossary T8 and T9.
- Fix check: safe as proposed. The share test pins only the odds-format.ts labels. The phone line at pulse-rankings-table.tsx:497 ("Title 26%, playoffs 60%") is a fourth copy to change for consistency.
- Duplicate of: none

### COPY-07-08
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: pulse-rankings-table.tsx:164 has "#" with no hidden name. ledger-empty.tsx:221 shows "#" to the eye and "Rank" to a screen reader, while the real ledger table shows "Rank". Glossary T12.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-07-09
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: "Proj." at 189 and 376 heads a win and loss record, and the breakdown says "Proj. record" at pulse-detail.tsx:258. The header cell has no full term. Glossary T11.
- Fix check: safe as proposed. If the breakdown tile gets a hidden full term too, its label prop is typed as a string and must be widened to accept elements.
- Duplicate of: none

### COPY-07-10
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Line 242 would build "ranked unranked of 12" when pulseRank is null, and the type allows null. The engine always assigns a rank, so this is probably rare. "Not ranked" is the glossary T5 choice.
- Fix check: safe as proposed. Also change "unranked" at pulse-rankings-table.tsx:426, components/manager-ledger/format.ts rankWords and components/league-blueprint/lineup-table.tsx, which the finding does not list.
- Duplicate of: none

### COPY-07-11
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: valueLabel is used only as a title attribute at line 181, so keyboard and touch users do not get it from this table. The glossary names this exact line as not good enough.
- Fix check: safe as proposed. Print it only when valueLabel is not null.
- Duplicate of: none

### COPY-07-12
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: All three strings are at the lines given (378, 235 and pulse-detail.tsx:261). They are correct but oddly worded, so this is polish.
- Fix check: safe as proposed. No test pins them.
- Duplicate of: none

### COPY-07-13
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: "Pts / wk" is at projected-standings.tsx:113, "Points / wk" at pulse-detail.tsx:249 and 288, and "Pts/wk" in the Positional WAR table. The header has no full term. Glossary T10.
- Fix check: safe with this change: the Tile label prop is typed as a string, so it must accept elements before a hidden full term can go in. Writing "Points per week" in the tiles avoids that.
- Duplicate of: none

### COPY-07-14
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Line 96 prints "Pos." for the survival order in a chopped league. On the rest of the site "Pos" is a player position. Glossary T13.
- Fix check: safe as proposed. COPY-07-16 rewrites the same hidden caption, so apply them together.
- Duplicate of: none

### COPY-07-15
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: page.tsx:590 and projected-standings.tsx:91 say "expected wins" for the figure the project calls "projected wins" (glossary T1). The order does come from projectedWins through compareProjectedFinish.
- Fix check: safe as proposed. Do not extend it to lib/team-standing-figure.ts without its test, which pins "by expected wins" four times.
- Duplicate of: none

### COPY-07-16
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The helper at page.tsx:585, the hidden caption at projected-standings.tsx:86 and the visible line at 222-223 all explain the elimination rule. phaseLine says it again under the rankings.
- Fix check: safe as proposed. The visible line under the table must stay.
- Duplicate of: none

### COPY-07-17
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: how-power-pulse-works.tsx lists scoring, depth and form with weights for a chopped league and says there is no schedule part. The helper repeats that.
- Fix check: safe as proposed. One of the three columns is weeks left, which is not odds, so "show survival" is slightly more exact.
- Duplicate of: none

### COPY-07-18
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The text is at pulse-detail.tsx:211-213. It is accurate but long, and the new line keeps the cause and the effect.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-07-19
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: Both strings exist. lib/power-pulse/engine.ts:607 divides the set lineup total by the best lineup total, so the new wording is accurate and easier to follow.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-07-20
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The section is named "Positional strength" at 337 and headed "Positional rooms" at 339. The figures are points per week by position (engine.ts:1283).
- Fix check: safe as proposed. "Points per week by position" would also give the unit, which the tiles never state.
- Duplicate of: none

### COPY-07-21
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The panel helper "The next sync brings what's missing." already carries the message. The body repeats it at length.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-07-22
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: "Something interrupted" is the kind of vague opening the glossary asks to replace with "We could not". The helper still says it retries automatically.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-07-23
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The line is at pre-draft-notice.tsx:139-140 and says one thing in two sentences. Line 87 of the same file can also say "The order is not a ranking."
- Fix check: safe with this change: components/power-pulse/__snapshots__/pre-draft-notice.test.tsx.snap holds this text, so the stored snapshots must be updated in the same change or npm test fails.
- Duplicate of: none

### COPY-07-24
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The group is labeled "Rank teams by" (line 93), the button name starts "Rank by", and both hints start "Rank by" again. The hints are used only in the accessible name.
- Fix check: safe as proposed. league-overview-toggles.test.tsx finds the buttons by id, and the "Not available yet for this league." ending is kept.
- Duplicate of: none

### COPY-07-25
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: At 390-391 the visible label is aria-hidden and the hidden name is "Sort by" plus the full phrase. For "Pts/wk", "Wins/wk" and "Pts over repl." the visible words are not in the name. Glossary section 3 uses this as its example.
- Fix check: safe with this change: for the first column the pattern gives "Positional WAR, sort by Positional WAR, wins over replacement", so shorten that column's full name to "wins over replacement". The naming guard passes as long as "Positional" stays beside "WAR" on the line.
- Duplicate of: none

### COPY-07-26
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes (the visible word is at 364)
- Reason: The column sorts by positionRank and its hidden name says position rank, while the eye sees only "Pos". Glossary T13.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-07-27
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: war-dashboard.tsx:181 and 226 and positional-war-panel.tsx:436 print row.war under "Wins over replacement". war-player-table.tsx prints the same field under "Positional WAR". Glossary T2.
- Fix check: safe as proposed. The naming guard accepts "Positional WAR" on one line.
- Duplicate of: none

### COPY-07-28
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The headers are as quoted and none has a full term. All of them are listed in glossary section 3.
- Fix check: safe as proposed. Th in components/chart-kit.tsx:186 takes any React children, so two spans work.
- Duplicate of: none

### COPY-07-29
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Both aria-labels are as quoted and very long. The finding's safety note is wrong: it says the visible line under the chart still tells the reader to press a point, but that line is aria-hidden="true" (positional-war-chart.tsx:665 and war-scatter-chart.tsx:340). The aria-label is the only place a screen reader user is told, and on a phone the arrow keys do not apply.
- Fix check: safe with this change: keep a short clause in both names, such as "Choose a point to hear it."
- Duplicate of: none

### COPY-07-30
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: "Click a point" and "Click a dot" are at the lines given, and the glossary says not to tell people to click. The lines are aria-hidden, so this affects sighted readers only.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-07-31
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes, corrected to components/league-war/summary.ts:221 for the string itself
- Reason: The string can be shorter. The stated reason is only partly true: the panel that prints this footnote also appears on the Power Pulse page, which does not have the Positional WAR introduction. The short line still says the figures are projections for weeks to come.
- Fix check: safe as proposed. summary.test.ts does not check this sentence. When the regular season is over, both the old and new text are wrong about weeks left, so check windowClosed while editing.
- Duplicate of: none

### COPY-07-32
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The paragraph at 199-201 gives the reason, then a consequence, then points to content already on the page. The new line keeps the reason.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-07-33
- Verdict: REFUTED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The proposed text is not the same fact. scatterFacts.omitted counts players missing from the trade value chart, but those players are in visibleRows, so they are still drawn in the wins over replacement chart beside it and listed in its table. Saying they "are only in the table below" would be false. The current text is accurate ("not plotted here") and short enough. "without a {sourceDisplay} value" also gives "a FF Beacon value", which is wrong grammar.
- Fix check: risky because it replaces a true statement with a false one. If it is shortened anyway: "{n} players have no current value from {source}, so they are not on this chart."
- Duplicate of: none

### COPY-07-34
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: no, corrected to lib/positional-war/tiers.ts:232
- Reason: The string is as quoted, and "starting jobs this league hands out" is a roundabout way to say the players the league starts.
- Fix check: safe as proposed. tiers.test.ts:111 pins the second sentence and line 214 needs the number 78 to appear, and both are kept.
- Duplicate of: none

### COPY-07-35
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The paragraph is at 233-235 and is item 20 in the glossary's longest list. The new text keeps the projection basis, the league's own settings and how to read the line.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-07-36
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The choices are labeled "Free agent" and "Trade target". The helper does not use the second name.
- Fix check: safe with this change: the helper is the only place that says a trade target is the best player on another roster, and the new text drops that. Use: "See what adding the best free agent, or a trade target (the best player on another roster), would do to your season."
- Duplicate of: none

### COPY-07-37
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Both strings are at 194 and 196 with no next step, and "of that kind" means free agent or trade target without saying so. The code returns no-candidates when that kind has nobody at the position, so another position is a real next step.
- Fix check: safe with this change: "No player we can check here" is still vague. Use "No free agent or trade target we can check at this position has a projection. Try another position or the other choice." The second message is safe as proposed.
- Duplicate of: none

### COPY-07-38
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The sentence at line 232 follows "Trade target, on X's roster." and states the main limit of the result indirectly. The new sentence is plainer and has the same meaning.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-07-39
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The helper at line 590 is about 300 characters and is item 10 in the glossary's longest list. The new text keeps who can see the picture, for how long, what ends it and who can open the page.
- Fix check: safe as proposed. Keep the standardNote ending. No test pins the text.
- Duplicate of: none

### COPY-07-40
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: "Slots hold a priced player" and "drawn to the top starter" are not plain. The bar is each value divided by the top starter's value, so the new explanation is right.
- Fix check: safe with this change: the total is view.lineup.length, which includes empty slots, so do not say "starters have a value". Use "{priced} of {total} lineup slots have a player with a value."
- Duplicate of: none

### COPY-07-41
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The header at line 53 is "Pos rank" with no full term. The glossary lists it as a gap. The hidden caption does say "position rank", which softens the problem.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-07-42
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Line 213 uses "owner" (glossary T17 says manager) and "value window", which outside this line was found only in admin settings.
- Fix check: safe as proposed. With the ending it reads "No manager has one in the value range we look for once your choices are applied."
- Duplicate of: none

### COPY-07-43
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Line 161 says "The trade finder's best deal of each shape". The public name is Trade Ideas, and "shape" is a code word here.
- Fix check: safe as proposed. Keep the chosenPlan ending.
- Duplicate of: none

### COPY-07-44
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Line 702 opens with "Something went wrong", which the glossary asks to replace with "We could not".
- Fix check: safe as proposed
- Duplicate of: none

### COPY-07-45
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: "Used in both places" and "A change here changes both" are the same fact. The new text keeps the sharing, the advice-only limit and what does not change.
- Fix check: safe as proposed. The choices tests do not pin this paragraph.
- Duplicate of: none

### COPY-07-46
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: "Decision ledger" is at 233, 303, 304, 330 and 352, and "Building this league's ledger" at lib/league-manager-ledger-data.ts:390. The page is called Decisions and "Manager Ledger" is internal. The finding missed one more visible use at components/league-lineups/season-charts.tsx:161.
- Fix check: safe with this change: "Open decisions for X" can be heard as "undecided matters". "Open the decisions for X" avoids that. The captions at 153 and 154 are fully rewritten by COPY-07-47, so do not edit them twice.
- Duplicate of: none

### COPY-07-47
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The caption at 153 lists every column the headers already name, against the glossary caption rule. It is the only explanation of the "Best lineup" column, as the finding says.
- Fix check: safe with this change: the header is words.bestRecordLabel, which is "At their best" in a chopped league, where the figure is weeks survived. A fixed hidden "Record with their best lineup" would be wrong there. Build it from the league's words, for example "Weeks survived with their best lineup" when chopped.
- Duplicate of: none

### COPY-07-48
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Line 252 heads the pointsLeft column "Left". Only the hidden caption explains it.
- Fix check: safe with this change: "Bench pts" can be read as everything the bench scored, which is a different figure. Use "Left behind", the visible label the main table already gives this measure and defines above it, with the hidden "Points left on the bench".
- Duplicate of: none

### COPY-07-49
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The text is at 204-205 and can be shorter. The new line keeps the warning and says when real data arrives.
- Fix check: safe as proposed. Keep the Sample tag and the hidden caption's opening.
- Duplicate of: none

### COPY-07-50
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Both strings are as quoted and open with commentary. The new lines say what will appear and when.
- Fix check: safe as proposed. empty-state.test.ts checks the title for "yet" and that the body is not empty. The skipped state also covers a league whose rosters are not stored, and the new text is no less true there than the old one.
- Duplicate of: none

### COPY-07-51
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: All four labels are at the lines given and are internal terms. The new names match what the code shows: a mean of rounds early, a count of seasons, a split of graded results, and bars labeled Buying or Selling.
- Fix check: safe as proposed. Tests mention these terms only in describe names, not as page text. The admin settings page uses "reach index" and "Abandonment" in its hints, so the owner would see two names unless those change too.
- Duplicate of: none

### COPY-07-52
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Both copies are as quoted. lib/manager-pulse/load.ts:384-386 confirms that only champions and runners-up get a finish.
- Fix check: safe as proposed. Keep the sample data sentence in front in both places.
- Duplicate of: none

### COPY-07-53
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The note is as quoted, and "middle draft" means the median (lib/manager-pulse/drafting.ts:276). "Typical" is a fair plain word for it. The point that this is about the room is kept.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-07-54
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Both strings are at the lines given and use "observed" and "observable". The new lines keep both facts: nothing yet, and only live drafts we watch count.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-07-55
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The string appears three times (292, 317, 318) under the heading "Drafted more than once". "Loudest affinity signal there is" is jargon and an overstatement.
- Fix check: safe as proposed. Keep the "Measured ..." ending on the first ChartFigure version.
- Duplicate of: none

### COPY-07-56
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The paragraph describes templates and freehand writing, which is about how it is built. The new line keeps the promise that the advice rests on the report's figures.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-07-57
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Both notes are as quoted and describe the calculation. The bargain cards already say "They come out ahead of market", so the second new line matches the data.
- Fix check: safe with this change: the first new line drops the fact that the average margin above leaves those picks out. Add "The margin above leaves the pick out." The second is safe as proposed, and the old line has the same weakness when the list is empty.
- Duplicate of: none

### COPY-07-58
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Lines 237-238 and 380 use "capture", "budget" and "queued". The new text keeps the time, the limit and the two reassurances.
- Fix check: safe as proposed. Keep the role="status" wrapper and formatEastern calls.
- Duplicate of: none

### COPY-07-59
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: "Handle grammar", "case-insensitive" and "Something went wrong" are at 461, 356 and 429. The new lines carry the same facts in plain words.
- Fix check: safe as proposed. The first one stops repeating what the reader typed. The heading still says it is not a Sleeper handle and the search form follows.
- Duplicate of: none

## Not checked
- The live site, rendered line wrapping, and how a screen reader speaks the new labels.
- Tests were searched for the changed strings, not run.
- The display names of value sources in the database.
- Whether a team can reach the Power Pulse table with a null rank (COPY-07-10).
