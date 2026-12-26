Covered: short interface text on Power Pulse, Positional WAR, Game Plan (with its saved choices panel), Decisions (the manager ledger) and Manager Pulse, read as code against audit/recon/microcopy-glossary.md. Findings that could mislead a reader come first, then the rest by page.

In a Before or After line, " / " separates two or more strings that change together. Words inside braces are values the code fills in.

### COPY-07-01
- Category: Microcopy
- Severity: Medium
- Title: The league rank percentages do not say which end is good
- Before: "Average finish, as a share of the league / Points scored, ranked within their league / Points scored against them, ranked within their league"
- After: "Average finish (100% is first place) / Points scored (100% is most in the league) / Points against (100% is fewest in the league)"
- What is wrong: These three rows show a percentage, but nothing says what 100% means. For points against, the code turns the scale over so that 100% means the fewest points scored against the manager. A reader seeing a high figure will most likely assume the opposite.
- Location: components/manager-pulse/results-section.tsx:91, 96 and 101, /tools/manager-pulse/[handle]
- Evidence: lib/manager-pulse/results.ts maps every figure from 0 (worst) to 1 (best), and computeRankPercentile flips the points against rank (flip ? 1 - share : share).
- How checked: code trace only
- Proposed fix: Change the three labels. Keep the note under points against, shortened to "Their opponents' scoring, which they do not control."
- What the fix could break: The row builds an element id from its label, so the id changes with it; nothing else uses that id. The figures are averages, so "100% is" describes the end of the scale only.
- Needs database change: no
- Effort: small
- Confidence: high, the direction of the scale was read in the code

### COPY-07-02
- Category: Microcopy
- Severity: Medium
- Title: A redraft helper line gives the wrong table order
- Before: "What these players are worth in a deal. In a redraft league that is a bargaining position rather than a standing, so the table is ordered by projected wins."
- After: "Teams are ordered by Power Pulse score. Leverage rank is what their players would bring in a trade."
- What is wrong: The line above the rankings says the table is ordered by projected wins. It is ordered by Power Pulse score, so the helper is wrong as well as long.
- Location: lib/league-emphasis.ts:51, /leagues/[league_id]/power-pulse
- Evidence: lib/league-power-pulse-data.ts:376 sorts teams by pulseRank, then by the Power Pulse score. A comment at app/leagues/[league_id]/power-pulse/page.tsx:201 says the ordering is Power Pulse either way. The line prints at components/power-pulse/pulse-rankings-table.tsx:142.
- How checked: code trace only
- Proposed fix: Replace the string.
- What the fix could break: lib/league-emphasis.test.ts requires the hint to be longer than 40 characters. The new line is.
- Needs database change: no
- Effort: small
- Confidence: high, the sort was read in the code

### COPY-07-03
- Category: Microcopy
- Severity: Medium
- Title: The hidden table description tells desktop users the wrong way to open a team
- Before: "Activate a team to open its full breakdown."
- After: "Power Pulse rankings, ordered by score. Use the button at the end of a row for the full breakdown. On a phone, use the team name."
- What is wrong: On a desktop the team name is a link to the team page. The breakdown opens from the button at the end of the row. A screen reader user who follows this caption leaves the page. The caption also reads out every column name, which the headers already do.
- Location: components/power-pulse/pulse-rankings-table.tsx:146-157, /leagues/[league_id]/power-pulse
- Evidence: Lines 238-259: the button that opens the breakdown is phone only, and the desktop version is a Link to hrefFor(team). The breakdown button is at line 321.
- How checked: code trace only
- Proposed fix: Replace the whole caption with the After text. The Before text is its last sentence.
- What the fix could break: The caption also lists the three outlook words. Those words show in the column itself, so nothing is lost.
- Needs database change: no
- Effort: small
- Confidence: high, both controls were read in the code

### COPY-07-04
- Category: Microcopy
- Severity: Medium
- Title: Two buttons side by side both say Sign in
- Before: "Sign in or register"
- After: "Create a free account"
- What is wrong: The sign-in box has a "Sign in" button and a "Sign in or register" button. They go to the same page and sound almost the same, so a new visitor cannot tell which one is for them.
- Location: app/tools/manager-pulse/page.tsx:259, /tools/manager-pulse
- Evidence: Lines 246 and 253 have the same link address.
- How checked: code trace only
- Proposed fix: Change the second label to the glossary wording (T18).
- What the fix could break: The login page opens the same way for both, so the reader still has to choose sign-up there.
- Needs database change: no
- Effort: small
- Confidence: high, both links were read

### COPY-07-05
- Category: Microcopy
- Severity: Medium
- Title: League-season is never explained
- Before: "`${formatCount(identity.leagueSeasonsFound)} ${leaguesWord} across ${identity.seasonsCovered} ${seasonsWord}`"
- After: "`${formatCount(identity.leagueSeasonsFound)} ${leaguesWord} across ${identity.seasonsCovered} ${seasonsWord} (a league-season is one league for one year)`"
- What is wrong: The report counts almost everything in "league-seasons", a word made for this tool. A first-time reader has no explanation of it at the top of the report.
- Location: components/manager-pulse/manager-masthead.tsx:42, /tools/manager-pulse/[handle]
- Evidence: The term is used in at least eight files in components/manager-pulse. None of the text read in this area defines it.
- How checked: code trace only
- Proposed fix: Explain it once here, in the first line of the report. Leave the other uses alone.
- What the fix could break: The sentence carries on after this phrase with ", since 2019" or a season range, so check that it still reads well.
- Needs database change: no
- Effort: small
- Confidence: medium, the need for a definition is a judgment

### COPY-07-06
- Category: Microcopy
- Severity: Low
- Title: The dynasty helper line is longer than it needs to be
- Before: "What this roster is worth, picks included. In a dynasty league it is the asset base every future season is built on."
- After: "Value rank is where the roster's trade value ranks in this league, picks included."
- What is wrong: The second sentence is commentary and does not help anyone read the table. It also never names the column it explains.
- Location: lib/league-emphasis.ts:59, /leagues/[league_id]/power-pulse
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Replace the string.
- What the fix could break: The same test needs more than 40 characters. The new line is long enough.
- Needs database change: no
- Effort: small
- Confidence: high, the only use found is above this table

### COPY-07-07
- Category: Microcopy
- Severity: Low
- Title: The Title and Playoffs columns do not say they are odds
- Before: "Title / Playoffs"
- After: "Title odds / Playoff odds"
- What is wrong: "Title" alone can be read as titles already won. The cells hold a chance, such as 26%.
- Location: components/power-pulse/pulse-rankings-table.tsx:198 and 211, /leagues/[league_id]/power-pulse. Same words at components/power-pulse/projected-standings.tsx:105 and 109, and components/power-pulse/pulse-detail.tsx:274 and 282.
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Change the regular season labels in the three files together. Keep Seed, Result and Bracket odds as they are.
- What the fix could break: The column gets a little wider. Leave the labels in odds-format.ts alone: they feed other surfaces, and lib/power-pulse/share.test.ts pins "Playoffs:" and "Title:" for the share image text.
- Needs database change: no
- Effort: small
- Confidence: high, glossary T8 and T9

### COPY-07-08
- Category: Microcopy
- Severity: Low
- Title: The rank column is headed with a number sign
- Before: "#"
- After: "Rank"
- What is wrong: A screen reader says "number" or nothing. Four letters fit, and the Decisions table already says Rank.
- Location: components/power-pulse/pulse-rankings-table.tsx:164, /leagues/[league_id]/power-pulse. The sample table at components/manager-ledger/ledger-empty.tsx:221 shows "#" with a hidden "Rank". Show "Rank" there too.
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Replace the sign with the word in both tables.
- What the fix could break: The column gets slightly wider on a phone.
- Needs database change: no
- Effort: small
- Confidence: high, glossary T12

### COPY-07-09
- Category: Microcopy
- Severity: Low
- Title: Proj. is used for a projected record
- Before: "Proj."
- After: "Proj record"
- What is wrong: Elsewhere on the site "Proj" means projected points. Here it holds a win and loss record.
- Location: components/power-pulse/pulse-rankings-table.tsx:189 and 376, /leagues/[league_id]/power-pulse. The team breakdown says "Proj. record" at components/power-pulse/pulse-detail.tsx:258. Use one form in both.
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Show "Proj record" with aria-hidden, plus a visually hidden "Projected record" in the same header cell. Change the matching word in the column key at line 376.
- What the fix could break: The header may wrap to two lines on a laptop.
- Needs database change: no
- Effort: small
- Confidence: high, glossary T11

### COPY-07-10
- Category: Microcopy
- Severity: Low
- Title: A team with no rank is read as ranked unranked
- Before: "ranked ${team.pulseRank ?? "unranked"} of ${teamCount}"
- After: "${team.pulseRank === null ? "not ranked" : `ranked ${team.pulseRank} of ${teamCount}`}"
- What is wrong: If a team has no rank, the button name says "ranked unranked of 12". The site also uses both "Unranked" and "Not ranked" for the same thing.
- Location: components/power-pulse/pulse-rankings-table.tsx:233 and 242, /leagues/[league_id]/power-pulse. Also "unranked" at components/power-pulse/pulse-detail.tsx:357 and "Unranked" at components/league-blueprint/bits.tsx:44. The first file already says "not ranked" at line 75.
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Use "Not ranked" in all of these places.
- What the fix could break: Wording only. No test pins this text.
- Needs database change: no
- Effort: small
- Confidence: high on the wording; whether a team can reach the page without a rank was not tested

### COPY-07-11
- Category: Microcopy
- Severity: Low
- Title: The scoring format is only in a mouse tooltip
- Before: "title={valueLabel ?? undefined}"
- After: "Values: {valueLabel}."
- What is wrong: The Value rank header names its source and format only in a hover tooltip. Keyboard, touch and many screen reader users never get it.
- Location: components/power-pulse/pulse-rankings-table.tsx:181, /leagues/[league_id]/power-pulse
- Evidence: valueLabel is "format via source", built at app/leagues/[league_id]/power-pulse/page.tsx:226-229.
- How checked: code trace only
- Proposed fix: Remove the title attribute and add the After text to the end of the helper line at 142, only when valueLabel is set.
- What the fix could break: One more short sentence shows above the table.
- Needs database change: no
- Effort: small
- Confidence: high, a title attribute needs a mouse

### COPY-07-12
- Category: Microcopy
- Severity: Low
- Title: Averaged records are explained in a roundabout way
- Before: "The final record averaged over simulated seasons, so it lands on fractions."
- After: "The average final record across simulated seasons, so it can have decimals."
- What is wrong: "Lands on fractions" is an odd phrase for something simple. It is repeated in three places.
- Location: components/power-pulse/pulse-rankings-table.tsx:378, /leagues/[league_id]/power-pulse. projected-standings.tsx:235, "Records average every simulated season, so they land on fractions.", becomes "Records are averages, so they can have decimals." pulse-detail.tsx:261 becomes "An average, so it can have decimals."
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Change the three lines together.
- What the fix could break: Wording only. No test pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, plain rewording

### COPY-07-13
- Category: Microcopy
- Severity: Low
- Title: Points per week is written three ways
- Before: "Pts / wk"
- After: "Pts/wk"
- What is wrong: The table says "Pts / wk", the tiles say "Points / wk" and the Positional WAR table says "Pts/wk". The table header has no full term, so a screen reader reads letters.
- Location: components/power-pulse/projected-standings.tsx:113, /leagues/[league_id]/power-pulse. "Points / wk" is at components/power-pulse/pulse-detail.tsx:249 and 288.
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Show "Pts/wk" with aria-hidden, plus a visually hidden "Points per week" in the same cell. Do the same for the two tiles.
- What the fix could break: Wording only. No test pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, glossary T10

### COPY-07-14
- Category: Microcopy
- Severity: Low
- Title: The chopped standings column says Pos. for finishing place
- Before: "Pos."
- After: "Rank"
- What is wrong: On this site "Pos" means a player's position. Here it is the order of survival.
- Location: components/power-pulse/projected-standings.tsx:96, /leagues/[league_id]/power-pulse
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Change the header, and "position" to "rank" in the hidden caption at line 86.
- What the fix could break: Wording only. No test pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, glossary T13

### COPY-07-15
- Category: Microcopy
- Severity: Low
- Title: Expected wins should be projected wins
- Before: "Ordered by expected wins, so a hard schedule can drop a strong roster below the ${playoffTeams}-team cut."
- After: "Ordered by projected wins. A hard schedule can drop a strong roster below the top ${playoffTeams}."
- What is wrong: The site calls this figure projected wins in most places. "Cut" is also a word for something else in chopped leagues.
- Location: app/leagues/[league_id]/power-pulse/page.tsx:590, /leagues/[league_id]/power-pulse. The hidden caption at components/power-pulse/projected-standings.tsx:91 says "expected wins" too.
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Change both.
- What the fix could break: Wording only. No test pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, glossary T1

### COPY-07-16
- Category: Microcopy
- Severity: Low
- Title: The chopped standings explain the format twice
- Before: "Ordered by the chance of being the last team standing. One team is chopped every week, so there is no cut line and no bracket."
- After: "Ordered by the chance of being the last team standing."
- What is wrong: The line under the same table already says there are no playoffs and that the lowest score goes out each week. The hidden caption says it a third time.
- Location: app/leagues/[league_id]/power-pulse/page.tsx:585, /leagues/[league_id]/power-pulse
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Shorten the helper. Cut the hidden caption at projected-standings.tsx:86 to "Projected survival order, by chance of being the last team standing."
- What the fix could break: Keep the line under the table, because it holds the explanation and the guide link.
- Needs database change: no
- Effort: small
- Confidence: high, all three lines were read

### COPY-07-17
- Category: Microcopy
- Severity: Low
- Title: The chopped rankings helper explains the model
- Before: "Ranked by expected performance. This league has no playoffs, so the score is built from scoring, depth and form, and the columns report survival instead of a record."
- After: "Ranked by expected performance. This league has no playoffs, so the columns show survival odds."
- What is wrong: What the score is made of is already in How Power Pulse works. The helper only needs to explain the columns.
- Location: app/leagues/[league_id]/power-pulse/page.tsx:508, /leagues/[league_id]/power-pulse
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Replace the string.
- What the fix could break: The score parts stay in the How Power Pulse works panel.
- Needs database change: no
- Effort: small
- Confidence: high, the panel lists the same three parts

### COPY-07-18
- Category: Microcopy
- Severity: Low
- Title: The missing Form score needs three clauses to explain
- Before: "Not measured in this league. Its results include defensive players, and this projection does not count them yet, so comparing the two would call every team hot."
- After: "Not measured here. Results include defensive players and our projections do not yet, so every team would look hot."
- What is wrong: The reader needs one fact: why Form is blank. It takes 150 characters in very small text.
- Location: components/power-pulse/pulse-detail.tsx:211-213, /leagues/[league_id]/power-pulse
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Replace the text.
- What the fix could break: Wording only. No test pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, same facts

### COPY-07-19
- Category: Microcopy
- Severity: Low
- Title: Lineup efficiency is explained in a tangled phrase
- Before: "Share of the best lineup's points the set lineup earns."
- After: "Set lineup's points as a share of the best lineup's."
- What is wrong: The sentence has to be read twice to see which lineup is which.
- Location: components/power-pulse/pulse-detail.tsx:312, /leagues/[league_id]/power-pulse. The column key at pulse-rankings-table.tsx:384 says "The share of the best possible lineup's points the set lineup earns." Use the same new line there.
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Change both.
- What the fix could break: The points left on the bench still follow in the tile.
- Needs database change: no
- Effort: small
- Confidence: medium, a style judgment

### COPY-07-20
- Category: Microcopy
- Severity: Low
- Title: Positional rooms is jargon
- Before: "Positional rooms"
- After: "Points by position"
- What is wrong: "Room" is coaching slang for a position group. The hidden name of the same section is "Positional strength", so sighted and screen reader users get two names.
- Location: components/power-pulse/pulse-detail.tsx:337 and 339, /leagues/[league_id]/power-pulse
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Use "Points by position" for both.
- What the fix could break: This is an h3 inside an opened team panel. It carries no search value.
- Needs database change: no
- Effort: small
- Confidence: high, the figures are projected points by position

### COPY-07-21
- Category: Microcopy
- Severity: Low
- Title: The waiting message is long and repeats its helper
- Before: "Sleeper has not published everything this needs yet: rosters, weekly projections, or this week's schedule. Nothing is broken, check back after the next sync."
- After: "Sleeper has not posted all of the rosters, projections and schedule yet. Check back after the next sync."
- What is wrong: The helper above it already says the next sync brings what is missing.
- Location: app/leagues/[league_id]/power-pulse/page.tsx:767-769, /leagues/[league_id]/power-pulse
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Replace the body text.
- What the fix could break: None expected. This and the next fix are on a state most visitors never see.
- Needs database change: no
- Effort: small
- Confidence: high, same facts

### COPY-07-22
- Category: Microcopy
- Severity: Low
- Title: The failed refresh message opens vaguely
- Before: "Something interrupted the last Power Pulse calculation for this league. Check back in a few minutes, or reload the page."
- After: "We could not finish the last Power Pulse update. Reload the page in a few minutes."
- What is wrong: Site style is to start with what we could not do, then the one next step.
- Location: app/leagues/[league_id]/power-pulse/page.tsx:719-720, /leagues/[league_id]/power-pulse
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Replace the body text.
- What the fix could break: Wording only. No test pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, same facts

### COPY-07-23
- Category: Microcopy
- Severity: Low
- Title: The pre-draft list repeats that it is not a ranking
- Before: "Listed in roster order, which is the order Sleeper assigned. It is not a ranking."
- After: "Listed in Sleeper's roster order, not ranked."
- What is wrong: One short line says the same thing.
- Location: components/power-pulse/pre-draft-notice.tsx:139-140, /leagues/[league_id]/power-pulse
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Replace the text.
- What the fix could break: components/power-pulse/pre-draft-notice.test.tsx compares this notice with a stored snapshot, so the snapshot must be updated on purpose.
- Needs database change: no
- Effort: small
- Confidence: high, same facts

### COPY-07-24
- Category: Microcopy
- Severity: Low
- Title: The ranking switch says its purpose twice
- Before: "Rank by ${option.label}. ${option.hint}"
- After: "${option.label}. ${option.hint}"
- What is wrong: A screen reader hears "Rank teams by, Rank by Power Pulse. Rank by expected performance from here. Draft picks are excluded." The group name already says "Rank teams by".
- Location: components/power-pulse/rank-mode-toggle.tsx:70, 75 and 108, /leagues/[league_id]
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Change the accessible name, and the hints to "Expected results from here, without draft picks." and "Total trade value of the roster."
- What the fix could break: components/league-overview-toggles.test.tsx finds these buttons by id, not by name. The accessible name still starts with the visible words, so voice control works.
- Needs database change: no
- Effort: small
- Confidence: high, the group label is at line 93

### COPY-07-25
- Category: Microcopy
- Severity: Low
- Title: Sort buttons do not contain the words people see
- Before: "Sort by {column.full}"
- After: "{column.label}, sort by {column.full}"
- What is wrong: The button shows "Pts/wk" but its name is "Sort by Projected fantasy points per week under this league's scoring". Someone using voice control who says "Pts/wk" gets no match.
- Location: components/league-war/war-player-table.tsx:391, /leagues/[league_id]/positional-war. The full names at lines 82 to 103 can also be shorter: "projected points above replacement", "Positional WAR per week", "projected points per week", "trade value".
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Put the visible label first in the hidden text, keep the full term after it.
- What the fix could break: The status line at 211 also uses column.full, so read the sentence "sorted by ..." after shortening. Keep the words "Positional WAR" together: lib/positional-war/naming.test.ts checks for it.
- Needs database change: no
- Effort: small
- Confidence: high, glossary section 3 names this case

### COPY-07-26
- Category: Microcopy
- Severity: Low
- Title: Pos holds a position rank
- Before: "Pos"
- After: "Pos rank"
- What is wrong: The cells show RB12, which is a position rank. "Pos" means position everywhere else.
- Location: components/league-war/war-player-table.tsx:359 and 365, /leagues/[league_id]/positional-war
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Show "Pos rank" and set the hidden text to "Pos rank, sort by position rank".
- What the fix could break: The column gets a little wider. The table already scrolls sideways.
- Needs database change: no
- Effort: small
- Confidence: high, glossary T13

### COPY-07-27
- Category: Microcopy
- Severity: Low
- Title: One figure has two column names
- Before: "Wins over replacement"
- After: "Positional WAR"
- What is wrong: The sortable table calls this figure Positional WAR. The two chart tables and the overview table call the same number Wins over replacement, so it looks like a different one.
- Location: components/league-war/war-dashboard.tsx:181 and 226, /leagues/[league_id]/positional-war. Also components/league-war/positional-war-panel.tsx:436.
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Change the three column titles. Leave the section heading "Wins over replacement", which is the one explanation.
- What the fix could break: The naming test allows "Positional WAR" written in full on one line.
- Needs database change: no
- Effort: small
- Confidence: high, glossary T2

### COPY-07-28
- Category: Microcopy
- Severity: Low
- Title: Overview table headers are shortened with no full term
- Before: "Pos / Pts over replacement / Proj pts/wk / Replacement pts/wk"
- After: "Pos / Pts over repl. / Pts/wk / Repl. pts/wk"
- What is wrong: The headers mix short and long words, and none gives a screen reader the full term.
- Location: components/league-war/positional-war-panel.tsx:430 and 437-439, /leagues/[league_id]/power-pulse. "Pos" also stands alone at components/league-war/war-dashboard.tsx:178 and 224.
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Show the short words with aria-hidden and add a visually hidden full term in each header: "Position", "Projected points over replacement", "Projected points per week", "Replacement player's points per week". Add the unusual ones to the line above the table for sighted readers.
- What the fix could break: Check that Th accepts two spans as its content.
- Needs database change: no
- Effort: small
- Confidence: high, listed in glossary section 3

### COPY-07-29
- Category: Microcopy
- Severity: Low
- Title: The chart's spoken name is a page of instructions
- Before: "Wins over replacement chart. Click or tap a point to hear it. Left and right arrows move along one position's line, up and down arrows switch position at the same rank, Home and End jump to the ends of the line, Escape clears the readout."
- After: "Wins over replacement chart. Left and right arrows move along a position, up and down switch position, Home and End go to the first and last player, Escape clears."
- What is wrong: A screen reader reads this in full each time the chart takes focus. It can be a third shorter and keep every key.
- Location: components/league-war/positional-war-chart.tsx:481, /leagues/[league_id]/positional-war. Same pattern at components/league-war/war-scatter-chart.tsx:215: "Trade value against wins over replacement. Arrow keys move from cheapest to most expensive, Home and End go to the ends, Escape clears."
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Replace both names.
- What the fix could break: The sentence about pressing a point goes. The visible line under the chart says it.
- Needs database change: no
- Effort: small
- Confidence: high, every key is kept

### COPY-07-30
- Category: Microcopy
- Severity: Low
- Title: The chart prompt tells people to click
- Before: "Click a point, or focus the chart and use the arrow keys, to read a player's numbers."
- After: "Choose a point, or focus the chart and use the arrow keys, for a player's numbers."
- What is wrong: Site style avoids "click", which does not fit a phone.
- Location: components/league-war/positional-war-chart.tsx:668, /leagues/[league_id]/positional-war. "Click a dot" at components/league-war/war-scatter-chart.tsx:343.
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Change both.
- What the fix could break: Wording only. No test pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, style rule

### COPY-07-31
- Category: Microcopy
- Severity: Low
- Title: The footnote explains projections twice over
- Before: "Built from weekly projections for the rest of the season, not from what players have already done."
- After: "Built from projections for the weeks left to play."
- What is wrong: The page introduction already says it uses projections and not past results.
- Location: components/league-war/summary.ts:219, /leagues/[league_id]/positional-war
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Replace the string.
- What the fix could break: components/league-war/summary.test.ts checks other parts of this footnote (weeks, scoring, team count, model). It does not check this sentence.
- Needs database change: no
- Effort: small
- Confidence: high, the test was read

### COPY-07-32
- Category: Microcopy
- Severity: Low
- Title: The missing defense chart takes three sentences
- Before: "There is no trade value chart for defensive players. No value source prices them, so every point would be missing. Their wins over replacement are in the chart above and the table below."
- After: "There is no trade value chart here, because no value source prices defensive players."
- What is wrong: The last sentence points at things already on the page.
- Location: components/league-war/war-dashboard.tsx:199-201, /leagues/[league_id]/positional-war
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Replace the text.
- What the fix could break: Wording only. No test pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, same reason given

### COPY-07-33
- Category: Microcopy
- Severity: Low
- Title: The note about unpriced players is long
- Before: "no current value from {sourceDisplay}, so {scatterFacts.omitted === 1 ? "he is" : "they are"}{" "} not plotted here. {scatterFacts.omitted === 1 ? "He is" : "They are"} still in the table below."
- After: "{scatterFacts.omitted} {scatterFacts.omitted === 1 ? "player" : "players"} without a {sourceDisplay} value {scatterFacts.omitted === 1 ? "is" : "are"} only in the table below."
- What is wrong: Two sentences where one will do.
- Location: components/league-war/war-dashboard.tsx:247-250, /leagues/[league_id]/positional-war
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Replace the paragraph.
- What the fix could break: Check the wording with one player and with several.
- Needs database change: no
- Effort: small
- Confidence: high, same facts

### COPY-07-34
- Category: Microcopy
- Severity: Low
- Title: The tier explanation is hard to follow
- Before: "Tiers compare each player against the ${scale.starterCount} starting jobs this league hands out every week."
- After: "Tiers compare each player with the ${scale.starterCount} players this league starts each week."
- What is wrong: "Starting jobs this league hands out" is a roundabout way to say starters. The tier list below it already says "the players this league starts".
- Location: lib/positional-war/tiers.ts:249, /leagues/[league_id]/positional-war
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Replace the first sentence. Keep the second.
- What the fix could break: lib/positional-war/tiers.test.ts:111 pins the second sentence ("per player and does not add up to a team total"). It does not check the first one.
- Needs database change: no
- Effort: small
- Confidence: high, same number and meaning

### COPY-07-35
- Category: Microcopy
- Severity: Low
- Title: The second introduction paragraph can be cut by a third
- Before: "It runs on projections for the games left to play, not on what has already happened, and it uses your league&apos;s own scoring and starting lineup. A steep line means the position runs out fast, so the players at the top of it are worth paying up for."
- After: "It uses projections for the games left, with your league&apos;s scoring and lineup. A steep line means the position runs out fast, so its top players are worth paying up for."
- What is wrong: The glossary lists this among the longest helper texts on the site (item 20).
- Location: app/leagues/[league_id]/positional-war/page.tsx:233-235, /leagues/[league_id]/positional-war
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Replace the paragraph. Keep the first one, which defines a replacement player.
- What the fix could break: None expected. The heading above it does not change.
- Needs database change: no
- Effort: small
- Confidence: high, same facts

### COPY-07-36
- Category: Microcopy
- Severity: Low
- Title: The upgrade tool's helper is hard to parse
- Before: "Add the best free agent at a position, or the best player on another roster, and see what it does to your season."
- After: "See what adding the best free agent or trade target at a position would do to your season."
- What is wrong: The choices below are labeled Free agent and Trade target. The helper should use the same words.
- Location: components/league-war/upgrade-panel.tsx:96, /leagues/[league_id]/positional-war
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Replace the helper.
- What the fix could break: Wording only. No test pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, matches the two labels

### COPY-07-37
- Category: Microcopy
- Severity: Low
- Title: Two upgrade errors give no next step
- Before: "No ranked player of that kind at this position has a projection. / The projections for the rest of this league are out of date, so the odds figures are unavailable for now."
- After: "No player we can check here has a projection. Try another position. / Projections for this league are out of date, so we cannot check this yet. Try again later."
- What is wrong: "Of that kind" is unclear, and neither message says what to do next.
- Location: components/league-war/upgrade-panel.tsx:194 and 196, /leagues/[league_id]/positional-war
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Replace both strings.
- What the fix could break: Wording only. No test pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, both strings are fixed text

### COPY-07-38
- Category: Microcopy
- Severity: Low
- Title: The trade target note is indirect
- Before: "This adds him without counting what you would send."
- After: "What you would trade away is not counted."
- What is wrong: This is the most important limit on the result, so it should be the plainest line.
- Location: components/league-war/upgrade-panel.tsx:232, /leagues/[league_id]/positional-war
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Replace the sentence.
- What the fix could break: Wording only. No test pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, same fact

### COPY-07-39
- Category: Microcopy
- Severity: Low
- Title: The picture sharing note is 300 characters
- Before: "Copy the picture itself or a link to it. Anyone with the link can see the picture, and it works for at least ${SHARE_PICTURE_DAYS} days. It stops sooner if your membership ends or you change your saved Sleeper account. This page opens only for this team's managers who have Beacon Plus."
- After: "Anyone with the picture link can see it for at least ${SHARE_PICTURE_DAYS} days, unless your membership ends or you change your saved Sleeper account. This page itself opens only for this team's managers with Beacon Plus."
- What is wrong: It carries facts people need before sharing, but they are buried. The first sentence repeats the buttons.
- Location: app/leagues/[league_id]/game-plan/page.tsx:590, /leagues/[league_id]/game-plan
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Replace the string and keep ${standardNote} at the end.
- What the fix could break: This is a promise about access, so keep all four facts: who can see it, how long, what ends it, who can open the page.
- Needs database change: no
- Effort: small
- Confidence: high, all four facts are kept

### COPY-07-40
- Category: Microcopy
- Severity: Low
- Title: The lineup helper describes how the bars are drawn
- Before: "This week's starters as set on Sleeper. ${priced} of ${view.lineup.length} slots hold a priced player; the bar under each value is drawn to the top starter."
- After: "This week's Sleeper lineup. ${priced} of ${view.lineup.length} starters have a value. Bars compare each one with the top starter."
- What is wrong: "Drawn to the top starter" and "slots hold a priced player" are not plain words.
- Location: components/league-blueprint/lineup-table.tsx:35, /leagues/[league_id]/game-plan
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Replace the string.
- What the fix could break: An empty slot counts in the total, so "starters" is slightly loose when a slot is empty. Use "slots" if that matters.
- Needs database change: no
- Effort: small
- Confidence: medium, because of the empty slot case

### COPY-07-41
- Category: Microcopy
- Severity: Low
- Title: Pos rank has no full term on the lineup table
- Before: "Pos rank"
- After: "Pos rank"
- What is wrong: The short header is fine for the eye. A screen reader gets only the short form.
- Location: components/league-blueprint/lineup-table.tsx:53, /leagues/[league_id]/game-plan
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Keep the visible words with aria-hidden and add a visually hidden "Position rank" in the same header cell.
- What the fix could break: Wording only. No test pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, listed in glossary section 3

### COPY-07-42
- Category: Microcopy
- Severity: Low
- Title: Owner and value window on the buy list
- Before: "No owner holds one inside the value window"
- After: "No manager has one in the value range we look for"
- What is wrong: "Value window" is not explained anywhere on the page, and the site says manager, not owner.
- Location: components/league-blueprint/calls-panel.tsx:213, /leagues/[league_id]/game-plan
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Replace the words and keep the "once your choices are applied" ending.
- What the fix could break: Wording only. No test pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, glossary T17

### COPY-07-43
- Category: Microcopy
- Severity: Low
- Title: The trade strategy helper names a tool that is not on the site
- Before: "The trade finder's best deal of each shape for this roster, graded by Signal Check. No deal here sends a Build around player."
- After: "The best deal of each type for this roster, graded by Signal Check. None sends away a Build around player."
- What is wrong: "Trade finder" is an internal name. The page visitors know is Trade Ideas. "Shape" is not a word people use for a trade.
- Location: components/league-blueprint/strategy-panel.tsx:161, /leagues/[league_id]/game-plan
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Replace the text and keep the ending that adds the chosen plan.
- What the fix could break: Wording only. No test pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, trade finder is not in the glossary names

### COPY-07-44
- Category: Microcopy
- Severity: Low
- Title: The build failure message opens vaguely
- Before: "Something went wrong reading this league&apos;s numbers. Reload the page to try again."
- After: "We could not read this league&apos;s numbers. Reload the page to try again."
- What is wrong: Site style is to say what we could not do.
- Location: app/leagues/[league_id]/game-plan/page.tsx:702, /leagues/[league_id]/game-plan
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Replace the text.
- What the fix could break: Wording only. No test pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, style rule

### COPY-07-45
- Category: Microcopy
- Severity: Low
- Title: The saved choices note says one thing three times
- Before: "These are saved once and used in both places: your Game Plan and Trade Ideas. A change here changes both. They steer the advice only. Your grades, ranks and values stay the same."
- After: "Your Game Plan and Trade Ideas share these choices. They change the advice only. Your grades, ranks and values stay the same."
- What is wrong: "Used in both places" and "a change here changes both" are the same fact.
- Location: components/game-plan-choices/choices-panel.tsx:294-295, /leagues/[league_id]/game-plan and the Trade Ideas page
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Replace the paragraph.
- What the fix could break: Wording only. No test pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, same facts

### COPY-07-46
- Category: Microcopy
- Severity: Low
- Title: Buttons call the panel a decision ledger
- Before: "Open the decision ledger for ${team.teamName}"
- After: "Open decisions for ${team.teamName}"
- What is wrong: The page is called Decisions. "Ledger" is the internal name, and only screen reader users hear it on these buttons.
- Location: components/manager-ledger/ledger-table.tsx:233, 303 and 304, /leagues/[league_id]/decisions. Also lines 330 and 352, "a full ledger" in the captions at 153 and 154, and "Building this league's ledger" at lib/league-manager-ledger-data.ts:390.
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Use "decisions" in each one, such as "Hide decisions for" and "Building this league's decisions".
- What the fix could break: No test pins these words. Leave file names and ids alone.
- Needs database change: no
- Effort: small
- Confidence: high, glossary names Decisions as the page

### COPY-07-47
- Category: Microcopy
- Severity: Low
- Title: The leaderboard's hidden description is over 400 characters
- Before: "Managers ordered by the share of their own points each one started. Columns: rank, team, share started, points left on the bench, ${words.recordLabel.toLowerCase()}, the same with their best lineup, ${words.winsLeftLabel.toLowerCase()}, and their rank on points scored. Activate the details button at the end of a row, or the team name on a narrow screen, to open a full ledger."
- After: "Managers ordered by the share of their own points they started. Use the button at the end of a row, or the team name on a phone, for full details."
- What is wrong: A screen reader reads all of it before the table. The column list repeats the headers.
- Location: components/manager-ledger/ledger-table.tsx:153, /leagues/[league_id]/decisions. Line 154, the best ball version, becomes "Teams ordered by points scored. Use the button at the end of a row, or the team name on a phone, for full details."
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Replace both captions. Give the "Best lineup" header a visually hidden "Record with their best lineup", because only the caption explains it now.
- What the fix could break: Without that hidden text, the meaning of Best lineup would be lost.
- Needs database change: no
- Effort: small
- Confidence: high, the headers were read

### COPY-07-48
- Category: Microcopy
- Severity: Low
- Title: A column is headed only Left
- Before: "Left"
- After: "Bench pts"
- What is wrong: "Left" alone could mean games left, or a direction. It is the points left on the bench that week.
- Location: components/manager-ledger/ledger-detail.tsx:252, /leagues/[league_id]/decisions
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Show "Bench pts" with aria-hidden, plus a visually hidden "Points left on the bench" in the same header cell.
- What the fix could break: The column gets a little wider. The table already scrolls sideways.
- Needs database change: no
- Effort: small
- Confidence: high, the cell prints pointsLeft

### COPY-07-49
- Category: Microcopy
- Severity: Low
- Title: The sample table's introduction is wordy
- Before: "These four teams are made up, and so is every number beside them. Your league&apos;s own managers replace them once a week finishes."
- After: "Made-up teams and numbers. Your league&apos;s managers replace them once a week finishes."
- What is wrong: The warning is important, so it should be the first and shortest thing.
- Location: components/manager-ledger/ledger-empty.tsx:204-205, /leagues/[league_id]/decisions
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Replace the text. Keep the hidden caption's opening "A made-up example, not your league."
- What the fix could break: None expected. The Sample tag stays.
- Needs database change: no
- Effort: small
- Confidence: high, same facts

### COPY-07-50
- Category: Microcopy
- Severity: Low
- Title: Two empty messages can be half as long
- Before: "Nothing here is a prediction, so there is nothing to show until your league plays. It fills in on its own once a week finishes. / Nothing has happened in this league yet that is worth calling out. These fill in as managers set lineups, make claims and trade."
- After: "This page fills in once your league finishes a week. / No standouts yet. These fill in as managers set lineups, make claims and trade."
- What is wrong: An empty message should say what will be here and when. The first half of each is commentary.
- Location: lib/league-manager-ledger-data.ts:370, /leagues/[league_id]/decisions. The second is at components/manager-ledger/ledger-leaders.tsx:22-23.
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Replace both strings.
- What the fix could break: lib/manager-ledger/empty-state.test.ts only checks that the title contains "yet" and the body is not empty.
- Needs database change: no
- Effort: small
- Confidence: high, the test was read

### COPY-07-51
- Category: Microcopy
- Severity: Low
- Title: Four figure names are jargon
- Before: "Reach index / Abandonment / Verdict distribution / Position appetite"
- After: "Average reach / Abandoned seasons / Trade grades / Positions bought and sold"
- What is wrong: A first-time visitor cannot guess what these mean from the name.
- Location: components/manager-pulse/drafting-section.tsx:70, /tools/manager-pulse/[handle]. The others are at components/manager-pulse/roster-ops-section.tsx:112 and components/manager-pulse/trading-section.tsx:192 and 207.
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Change the four labels and keep the line under each.
- What the fix could break: No test pins these labels as page text. The sample report uses the same components, so it changes too.
- Needs database change: no
- Effort: small
- Confidence: high on location, medium on the exact new words

### COPY-07-52
- Category: Microcopy
- Severity: Low
- Title: The Leagues introduction explains what is missing at length
- Before: "Every league-season counted in this report, newest first. A finish is known only for the champion and the runner-up; every other card leaves it out rather than guess a rank we do not hold."
- After: "Every league-season in this report, newest first. We only know the finish for champions and runners-up."
- What is wrong: The reader needs to know why most finishes are blank. One short sentence does that. The hidden table caption repeats the long version.
- Location: components/manager-pulse/leagues-section.tsx:121-123, /tools/manager-pulse/[handle]. Hidden caption at lines 284-286.
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Use the After text in both, and keep the sample data warning in front.
- What the fix could break: Wording only. No test pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, same facts

### COPY-07-53
- Category: Microcopy
- Severity: Low
- Title: The draft pace note is five clauses long
- Before: "A fact about the room, not this manager: their middle draft runs at"
- After: "The room's pace, not this manager's: a typical draft runs at"
- What is wrong: "Middle draft" means the median, which few people will guess. The note also closes with "A slow offline rookie draft spends most of that time overnight rather than on the clock."
- Location: components/manager-pulse/drafting-section.tsx:240-244, /tools/manager-pulse/[handle]
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Change the opening, and shorten the ending to "Slow drafts include overnight time."
- What the fix could break: None expected. The figures between the two stay as they are.
- Needs database change: no
- Effort: small
- Confidence: medium, "typical" stands in for the median

### COPY-07-54
- Category: Microcopy
- Severity: Low
- Title: The two no-data notes about live drafts are stiff
- Before: "Per-pick timing starts from the first live draft we watch this manager in. Nothing has been observed yet. / Autopick use is unknown. It is only observable during a live draft we are watching."
- After: "No pick times yet. We can only time a live draft we are watching. / Autopick use is not known. We only see it in a live draft we are watching."
- What is wrong: "Observed" and "observable" are not everyday words, and the first note hides the main point at the end.
- Location: components/manager-pulse/drafting-section.tsx:260-261 and 267, /tools/manager-pulse/[handle]
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Replace both.
- What the fix could break: Wording only. No test pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, same facts

### COPY-07-55
- Category: Microcopy
- Severity: Low
- Title: The repeat draft helper overstates and repeats its heading
- Before: "The same player taken in separate drafts, the loudest affinity signal there is."
- After: "Drafting a player again is a strong sign they like him."
- What is wrong: The heading already says "Drafted more than once". "Affinity signal" is an internal phrase.
- Location: components/manager-pulse/affinity-section.tsx:292, 317 and 318, /tools/manager-pulse/[handle]
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Change all three copies.
- What the fix could break: Wording only. No test pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, same point

### COPY-07-56
- Category: Microcopy
- Severity: Low
- Title: The advice section explains how it was written
- Before: "Built from templates that cite the figures elsewhere in this report, not written freehand. Every line here can be checked against a number on this page."
- After: "Every line here comes from a number in this report."
- What is wrong: Readers need to know the advice rests on the figures. How it was put together does not help them.
- Location: components/manager-pulse/narrative-section.tsx:50-51, /tools/manager-pulse/[handle]
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Replace the text.
- What the fix could break: Wording only. No test pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, same promise

### COPY-07-57
- Category: Microcopy
- Severity: Low
- Title: Two trade notes describe the math
- Before: "These trades moved a pick the value source cannot price, so they are graded on their players only. The margin above is partial for them, not wrong. / The same measurement with the sign flipped. Think twice before selling these to them cheaply."
- After: "These trades included a pick with no market value, so only the players are graded. / They tend to come out ahead on these, so do not sell them cheap."
- What is wrong: "Sign flipped" and "partial, not wrong" are about the calculation. The reader wants to know what to do.
- Location: components/manager-pulse/trading-section.tsx:262-263 and 300-301, /tools/manager-pulse/[handle]
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Replace both.
- What the fix could break: The second note also shows when no bargain has been found, so check it reads well beside "Not enough graded trades".
- Needs database change: no
- Effort: small
- Confidence: high, the card text at line 777 says the same

### COPY-07-58
- Category: Microcopy
- Severity: Low
- Title: The lookup limit and old report notes use system words
- Before: "Showing the report generated {formatEastern(result.generatedAt)}. A fresh capture will be possible once your hourly budget refills."
- After: "This report is from {formatEastern(result.generatedAt)}. You can refresh it when your hourly limit resets."
- What is wrong: "Capture", "budget" and "queued" describe how the system works.
- Location: app/tools/manager-pulse/[handle]/page.tsx:237-238, /tools/manager-pulse/[handle]. Line 380 becomes: "You have used ${budgetUsed} of ${budgetTotal} league-seasons this hour. You can look up more after ${formatEastern(retryAt)}. Finished reports stay open, and a report already being built for someone else does not count."
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Replace both.
- What the fix could break: None expected. The times still print through the shared date helper.
- Needs database change: no
- Effort: small
- Confidence: high, same facts

### COPY-07-59
- Category: Microcopy
- Severity: Low
- Title: Three error screens can be plainer
- Before: ""${handle}" doesn't match Sleeper's handle grammar: letters, numbers, and underscores only. / Check the spelling, or try again. Sleeper handles are case-insensitive, so capitalization never matters here. / Something went wrong while reading Sleeper. Try again, or head back to search."
- After: "Sleeper handles use only letters, numbers and underscores. / Check the spelling and try again. Capital letters do not matter. / We could not read Sleeper. Try again, or go back to search."
- What is wrong: "Handle grammar" and "case-insensitive" are programming words, and "Something went wrong" says nothing.
- Location: app/tools/manager-pulse/[handle]/page.tsx:461, 356 and 429, /tools/manager-pulse/[handle]
- Evidence: the Before text is in the source at the lines given.
- How checked: code trace only
- Proposed fix: Replace the three body lines. Leave the headings.
- What the fix could break: Wording only. No test pins this text.
- Needs database change: no
- Effort: small
- Confidence: high, same facts


## Flagged for SEO

Headings, titles and descriptions. No change proposed.
- app/leagues/[league_id]/power-pulse/page.tsx:602 "Season Awards & Outlooks" is a panel heading in title case with an ampersand. The site style is sentence case.
- app/leagues/[league_id]/power-pulse/page.tsx:581 "Projected final regular season standings" is long. A code comment there says "regular season" is needed, so it should stay.
- app/leagues/[league_id]/positional-war/page.tsx:225 "Positional WAR" and app/leagues/[league_id]/power-pulse/page.tsx:262 "Power Pulse" are page section headings.
- app/leagues/[league_id]/decisions/page.tsx:249 "What this page measures", and the page title and description at 128 and 129.
- app/tools/manager-pulse/[handle]/page.tsx:386 "One lookup at a time." is the h1 on the limit screen, but the reason given below it can be an hourly limit. A heading such as "You have reached your hourly limit" would fit that case.
- app/tools/manager-pulse/page.tsx:24 to 26 and 94: title and description.
- components/manager-pulse/what-you-get.tsx:24 "What the report reads".

## Left alone, possibly content

- components/power-pulse/how-power-pulse-works.tsx, components/manager-ledger/how-it-works.tsx and app/tools/manager-pulse/written-sections.tsx: written explainers.
- components/power-pulse/projected-champion.tsx: the generated case for and against a team.
- app/leagues/[league_id]/game-plan/page.tsx:822 to 836: the notes at the foot of the Game Plan.
- lib/manager-pulse/narrative.ts and lib/league-blueprint: generated advice sentences.
- components/league-blueprint/blueprint-cta.tsx:51: the Beacon Plus invitation.

## Needs one decision first

- The chart, its legend and its spoken readouts count "matchups" (components/league-war/positional-war-chart.tsx:93, war-scatter-chart.tsx:50, summary.ts), while the headings and columns count "wins". It is one unit. The legend wording is pinned by components/league-war/summary.test.ts:99, so it is not written up as a fix.

## Not checked

- The live site, any rendered page, real line wrapping, and how a screen reader speaks these labels.
- Text stored in the database: site guide content, admin settings, source and format names.
- Share images under app/api/og, and admin pages.
- components/membership/locked-game-plan.tsx was read, and nothing is reported because it is mostly offer text. Other membership and review offer components were not read.
- app/tools/manager-pulse/written-sections.tsx was not read.
- Test pins were checked by searching for key words of the changed strings, not by running the tests.
