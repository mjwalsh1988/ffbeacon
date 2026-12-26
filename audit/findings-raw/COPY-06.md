Covered: helper text on the league overview, matchups (list and single game), leaderboards, team, transactions and review pages, plus League Pulse and My Sleeper Leagues, including the shared components those pages draw. Code reading only, at commit 25ee174f. Curly braces in Before and After stand for text the page fills in.

### COPY-06-01
- Category: Microcopy
- Severity: Medium
- Title: Power rankings empty state shows a developer command
- Before: "No cached power rankings yet for {formatDisplay} via {sourceDisplay}. The cache builds during the next sync; refresh in a moment, or run npm run calculate:power-rankings -- --sleeper-league-id {sleeperLeagueId} locally to backfill."
- After: "No power rankings yet for {formatDisplay} from {sourceDisplay}. They appear after the next sync. Reload in a minute."
- What is wrong: When a league has no ranked teams, the page tells the visitor to run a command on a developer's computer. A visitor cannot do that, and a screen reader spells out the whole command. The useful part is that rankings arrive with the next sync.
- Location: app/leagues/[league_id]/page.tsx:1580, URL /leagues/[id]
- Evidence: The current text was read at app/leagues/[league_id]/page.tsx:1580.
- How checked: code trace only
- Proposed fix: Replace the paragraph and remove the span that holds the command.
- What the fix could break: Whoever maintains the site loses the on-page reminder of the command. It stays in the scripts. No test was found that contains this text.
- Needs database change: no
- Effort: small
- Confidence: high, the command is in the visible paragraph

### COPY-06-02
- Category: Microcopy
- Severity: Medium
- Title: Power rankings table names colors that are not used
- Before: "Columns: rank, team, Power Pulse score, title and playoff odds (or seed and result once the playoffs start), whether the team is competing, mid-table, or rebuilding, positional rank (QB, RB, WR, TE{picks}), then total team value{picks} with its league rank. Top three for each position column are highlighted cyan; bottom three are highlighted purple."
- After: "Columns: rank, team, Power Pulse score, title and playoff odds (seed and result in the playoffs), outlook, position ranks{picks}, and team value{picks}. The top three and bottom three at each position are marked."
- What is wrong: This hidden caption is read before the table and is far too long. It also names cyan and purple, but the cells use the theme's yellow or violet for the top three and a red tone for the bottom three. Each cell already says top three or bottom three in words.
- Location: app/leagues/[league_id]/page.tsx:1660, URL /leagues/[id]
- Evidence: The current text was read at app/leagues/[league_id]/page.tsx:1660.
- How checked: code trace only
- Proposed fix: Replace the caption text after the first sentence. Keep both picks conditions as they are.
- What the fix could break: Little risk. No test was found that contains this text. Keep the words that say draft picks are left out.
- Needs database change: no
- Effort: small
- Confidence: high, colors traced to components/power-rankings-row.tsx and app/globals.css

### COPY-06-03
- Category: Microcopy
- Severity: Medium
- Title: The Odds, Pulse and Value columns do not say what they measure
- Before: "Pulse"
- After: "Pulse (with the hidden full name "Power Pulse score")"
- What is wrong: The column titles Pulse, Odds and Value are short, but nothing in the header cell gives the full term. The glossary says a column headed Odds must say which odds. A screen reader user moving by cell hears only "Odds".
- Location: app/leagues/[league_id]/page.tsx:1680, URL /leagues/[id]
- Evidence: The current text was read at app/leagues/[league_id]/page.tsx:1680.
- How checked: code trace only
- Proposed fix: Keep the visible words. In each th mark the short word aria-hidden and add a visually hidden full term: "Power Pulse score" (line 1680), "Title and playoff odds" (line 1683), "Team value" (line 1706). Do the same for QB, RB, WR and TE, for example "Quarterback rank" (lines 1689 to 1698). During the playoffs the Odds cells hold seed and result, so use "Seed and result" then. Copy the pattern in components/league-war/war-player-table.tsx.
- What the fix could break: Little risk. No test was found that contains this text. The width of the table does not change.
- Needs database change: no
- Effort: small
- Confidence: high, header cells read in full

### COPY-06-04
- Category: Microcopy
- Severity: Medium
- Title: Raw sync error is shown to visitors
- Before: "Last refresh failed: {league.pulse_error}"
- After: "We could not refresh this league from Sleeper, so this may be out of date. Try again in a minute."
- What is wrong: The page prints the stored error as it is. That text can contain internal names such as "traded_picks" and draft id numbers (lib/league-pulse.ts:694 to 709), or "the next view resyncs it" (lib/league-maintenance.ts:45). It does not say what to do next.
- Location: app/leagues/[league_id]/page.tsx:384, URL /leagues/[id]
- Evidence: The current text was read at app/leagues/[league_id]/page.tsx:384.
- How checked: code trace only
- Proposed fix: Show the fixed sentence in place of the stored text. Leave the stored value alone for admin use.
- What the fix could break: Support loses the exact cause on the public page. It stays in the database. Check that no other screen relies on this alert.
- Needs database change: no
- Effort: small
- Confidence: high, both sources of the text were read

### COPY-06-05
- Category: Microcopy
- Severity: Medium
- Title: Matchups page opens with a slogan
- Before: "Sleeper shows you who you play. This shows you what that costs: every opponent projected under your league's own scoring, and both starting lineups on any game you open."
- After: "Every opponent projected in your league's scoring. Open any game to see both lineups."
- What is wrong: The first two sentences compare the page with Sleeper and do not help the reader use it. The useful facts come last.
- Location: app/leagues/[league_id]/matchups/page.tsx:217, URL /leagues/[id]/matchups
- Evidence: The current text was read at app/leagues/[league_id]/matchups/page.tsx:217.
- How checked: code trace only
- Proposed fix: Replace the paragraph text.
- What the fix could break: Little risk. No test was found that contains this text. The h1 and the page metadata are not changed.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-06
- Category: Microcopy
- Severity: Medium
- Title: Strength of schedule columns are headed Left and Played
- Before: "Left"
- After: "Opp pts/wk (with the hidden full name "Opponent points per week, games left")"
- What is wrong: "Left" and "Played" do not say what the numbers are. One is opponent points per week and the other is a rank, so two unlike figures sit side by side with no unit. Sighted readers get no explanation because it exists only in hidden text.
- Location: app/leagues/[league_id]/matchups/page.tsx:713, URL /leagues/[id]/matchups
- Evidence: The current text was read at app/leagues/[league_id]/matchups/page.tsx:713.
- How checked: code trace only
- Proposed fix: Change "Left" (line 713) to "Opp pts/wk" and "Played" (line 717) to "Rank so far". Give each th a hidden full name: "Opponent points per week, games left" and "Rank of the schedule already played". Then shorten the caption at line 699 to "Every team by strength of schedule. Rank 1 is the hardest."
- What the fix could break: The panel is narrow, so the longer titles may wrap on a phone. No test was found that contains this text.
- Needs database change: no
- Effort: small
- Confidence: medium, the wording is clear but the fit was not seen on a screen

### COPY-06-07
- Category: Microcopy
- Severity: Medium
- Title: Power Pulse not ready messages explain the system
- Before: "Power Pulse has not scored this league yet, so there is nothing to rank for the games left."
- After: "The games left cannot be ranked until Power Pulse scores this league."
- What is wrong: The reader wants to know what is missing. The same idea is worded a different way in the team view, which says "No Power Pulse row for this league yet". "Row" is a database word.
- Location: app/leagues/[league_id]/matchups/page.tsx:654 and components/league-schedule/team-season.tsx:212, URL /leagues/[id]/matchups
- Evidence: The current text was read at app/leagues/[league_id]/matchups/page.tsx:654.
- How checked: code trace only
- Proposed fix: Use this sentence here. At components/league-schedule/team-season.tsx:212 use "Not ready until Power Pulse scores this league."
- What the fix could break: Little risk. No test was found that contains this text.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-08
- Category: Microcopy
- Severity: Medium
- Title: Missing matchup message lists causes the reader cannot act on
- Before: "Sleeper has no row for this roster in week {week} of the {season} season. That happens when the roster number is not one this league uses, when the week has not been published, or when a shared link points at a different league's roster numbering."
- After: "Sleeper has no game for this team in week {week} of {season}. The link may be wrong, or the week may not be posted yet."
- What is wrong: "Row" and "roster numbering" are database words. The message is about 240 characters and appears when someone follows a bad link.
- Location: app/leagues/[league_id]/matchups/[week]/[roster_id]/page.tsx:482, URL /leagues/[id]/matchups/[week]/[team]
- Evidence: The current text was read at app/leagues/[league_id]/matchups/[week]/[roster_id]/page.tsx:482.
- How checked: code trace only
- Proposed fix: Replace the paragraph. The link back to the week stays under it. The helper at line 479 can go.
- What the fix could break: Little risk. No test was found that contains this text.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-09
- Category: Microcopy
- Severity: Medium
- Title: No schedule message is a long explanation
- Before: "Sleeper publishes a whole season the moment a league is created for it, all eighteen weeks at once, which is why an empty slate almost never means "not yet scheduled". It means this league has not been created for {seasonLabel} yet."
- After: "This league has not been set up for {seasonLabel} in Sleeper yet. The schedule appears once the commissioner renews it."
- What is wrong: Two paragraphs explain how Sleeper works. The reader needs one fact and what has to happen next.
- Location: components/league-schedule/schedule-empty.tsx:55, URL /leagues/[id]/matchups
- Evidence: The current text was read at components/league-schedule/schedule-empty.tsx:55.
- How checked: code trace only
- Proposed fix: Replace both paragraphs (lines 55 and 60) with the new text.
- What the fix could break: The old text says "almost never", so the new text could say "probably" if the owner wants to keep that doubt. No test was found that contains this text.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-10
- Category: Microcopy
- Severity: Medium
- Title: Chopped league matchups note is far too long
- Before: "Sleeper pairs the teams in a chopped league and shows a head to head result for each pair, the same as any other league. Nothing follows from it. Beating the team you were drawn against does not keep you in, and losing to them does not put you out: the one lowest score in the league goes, whoever it played."
- After: "Sleeper still pairs teams, but the pairings do not count. Only the lowest score in the league goes out, so we show no win chance."
- What is wrong: This is one of the longest helper texts on the site, and a second paragraph follows it. The point is a single rule.
- Location: components/league-schedule/schedule-empty.tsx:80, URL /leagues/[id]/matchups
- Evidence: The current text was read at components/league-schedule/schedule-empty.tsx:80.
- How checked: code trace only
- Proposed fix: Replace both paragraphs (lines 80 and 87) with the new text. The helper at line 77 says the same rule, so it can go.
- What the fix could break: Little risk. No test was found that contains this text.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-11
- Category: Microcopy
- Severity: Medium
- Title: Projections not ready note is long and technical
- Before: "The schedule itself comes straight from Sleeper, so who plays whom and what has already been scored are both accurate. Projected totals, win probability and strength of schedule come from Power Pulse, and it has not produced a row for this league yet."
- After: "Projected points, win chances and strength of schedule are not ready yet. They need a finished draft and a posted schedule. Reload after the next sync."
- What is wrong: Two paragraphs explain which part of the system makes which number, including "it has not produced a row". The helper line already says that scores and records are here.
- Location: components/league-schedule/schedule-empty.tsx:104, URL /leagues/[id]/matchups
- Evidence: The current text was read at components/league-schedule/schedule-empty.tsx:104.
- How checked: code trace only
- Proposed fix: Replace both paragraphs (lines 104 and 110) with the new text.
- What the fix could break: Little risk. No test was found that contains this text.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-12
- Category: Microcopy
- Severity: Medium
- Title: Missing weeks note says the same thing three times
- Before: "Nothing about its shape can be concluded until those weeks load: who a team plays twice, which stretch is hardest, and how the run into the playoffs looks all depend on the games that are missing. A failed fetch is not evidence about a league, so this page shows what it has and says what it does not."
- After: "Repeat opponents and the hardest stretch may change once those weeks load. Reload in a minute."
- What is wrong: The helper names the missing weeks, the first paragraph names them again, and this one adds about 300 characters. It never tells the reader to reload.
- Location: components/league-schedule/schedule-empty.tsx:139, URL /leagues/[id]/matchups
- Evidence: The current text was read at components/league-schedule/schedule-empty.tsx:139.
- How checked: code trace only
- Proposed fix: Remove the first paragraph (lines 136 and 137), because the helper already says it. Replace the second with the new text.
- What the fix could break: Confirm that a reload asks Sleeper again before promising it. No test was found that contains this text.
- Needs database change: no
- Effort: small
- Confidence: medium, the retry timing was not traced

### COPY-06-13
- Category: Microcopy
- Severity: Medium
- Title: Live week note under the lineups is very long
- Before: "This week is in progress, so the points above are live and a player whose game has not kicked off reads 0.0. The best lineup and the difference are held back until the week settles: grading a half played Sunday would report points left on a bench by players who have not taken the field yet."
- After: "Live scores. A player whose game has not started shows 0.0. The best lineup and difference appear when the week is final."
- What is wrong: The note is almost 290 characters inside a table cell. The last part explains why the site chose this, which the reader does not need.
- Location: components/league-schedule/matchup-table.tsx:409, URL /leagues/[id]/matchups/[week]/[team]
- Evidence: The current text was read at components/league-schedule/matchup-table.tsx:409.
- How checked: code trace only
- Proposed fix: Replace the string. For the other version at line 408 use "Sleeper has not closed this week, so scores can change. The best lineup and difference appear when it does."
- What the fix could break: Little risk. No test was found that contains this text.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-14
- Category: Microcopy
- Severity: Medium
- Title: Missing projection is called Not available
- Before: "Not available"
- After: "No projection"
- What is wrong: The rest of the site says "No projection" for a player without one, and that is the project's own rule. "Not available" does not say why.
- Location: components/league-schedule/player-detail-dialog.tsx:171, URL /leagues/[id]/matchups/[week]/[team]
- Evidence: The current text was read at components/league-schedule/player-detail-dialog.tsx:171.
- How checked: code trace only
- Proposed fix: Change line 171 only. On the next line "in this league scoring" also needs its apostrophe: "in this league's scoring".
- What the fix could break: Little risk. No test was found that contains this text.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-15
- Category: Microcopy
- Severity: Medium
- Title: Leaderboards introduction is longer than it needs to be
- Before: "Every player who took the field, rostered or not, scored under your league's own settings. Each one says whose team he was on and when, so you can point at the one you got first."
- After: "Every player, rostered or not, in your league's scoring, with the teams that had him and when."
- What is wrong: Two sentences can be one. The ending is a joke that does not explain the page.
- Location: app/leagues/[league_id]/leaderboards/page.tsx:193, URL /leagues/[id]/leaderboards
- Evidence: The current text was read at app/leagues/[league_id]/leaderboards/page.tsx:193.
- How checked: code trace only
- Proposed fix: Replace the paragraph.
- What the fix could break: Little risk. No test was found that contains this text.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-16
- Category: Microcopy
- Severity: Medium
- Title: Most top players held is explained like a formula
- Before: "The top X at each position, where X is the number of teams times that position's own starting slots. Flex slots do not count. Counted on today's rosters."
- After: "Counts players good enough to start in this league, position by position. Flex slots are left out. Uses today's rosters."
- What is wrong: "Where X is" reads like algebra. The cut line for each position is already listed inside the panel, so the formula can move to the notes at the end of the page.
- Location: app/leagues/[league_id]/leaderboards/page.tsx:390, URL /leagues/[id]/leaderboards
- Evidence: The current text was read at app/leagues/[league_id]/leaderboards/page.tsx:390.
- How checked: code trace only
- Proposed fix: Replace the helper. Add the exact rule to the list under "Where these numbers come from": "Top players: the number of teams times the starting slots at that position."
- What the fix could break: The similar text in lib/league-leaderboards/build.test.ts:155 is a test description, not a check on this string.
- Needs database change: no
- Effort: small
- Confidence: medium, the rule must be moved so it is not lost

### COPY-06-17
- Category: Microcopy
- Severity: Medium
- Title: A missing per game figure is shown as zero
- Before: "0.0"
- After: "No average"
- What is wrong: When a player has no per game figure, the row prints "0.0" per game. A reader takes that as a real zero. The project rule is to use words for a missing figure.
- Location: components/league-leaderboards/leader-row.tsx:164, URL /leagues/[id]/leaderboards
- Evidence: The current text was read at components/league-leaderboards/leader-row.tsx:164.
- How checked: code trace only
- Proposed fix: When perGame is null, print "No average" and leave out the "per game" and "/g" text beside it.
- What the fix could break: The words are wider than the number, so check a phone. Whether a visitor can reach this state was not tested.
- Needs database change: no
- Effort: small
- Confidence: medium, the fallback is certain but may never show

### COPY-06-18
- Category: Microcopy
- Severity: Medium
- Title: Draft picks switch reads out a paragraph
- Before: "Include draft picks in power rankings is on. Team totals and rankings count draft pick values. Activate to rank by players only, excluding draft picks."
- After: "Include draft picks in power rankings"
- What is wrong: This is a switch, so a screen reader already says on or off. The label repeats the state and then explains both settings, about 150 characters each time focus lands on it.
- Location: components/picks-toggle.tsx:62, URL /leagues/[id]
- Evidence: The current text was read at components/picks-toggle.tsx:62.
- How checked: code trace only
- Proposed fix: Use one label for both states. The switch role and aria-checked carry the state.
- What the fix could break: The visible words "Draft picks" and "Include draft picks" are both still inside the name, so voice control keeps working. components/league-overview-toggles.test.tsx covers this control but does not check the label.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-19
- Category: Microcopy
- Severity: Medium
- Title: Hidden league list descriptions are read before every list
- Before: "Your Sleeper leagues. Each row gives the league name, its Sleeper status, team count, and how your own roster is doing."
- After: "Your Sleeper leagues"
- What is wrong: The name of a list should be a name. A screen reader user hears this whole description on entering each league type, and each row then says the same facts again.
- Location: app/tools/league-pulse/league-results.tsx:932, URL /tools/league-pulse
- Evidence: The current text was read at app/tools/league-pulse/league-results.tsx:932.
- How checked: code trace only
- Proposed fix: Shorten the aria-label at line 932, and at line 1080 where it also says "Tap any row for that league's status and full details". For a looked up user (lines 931 and 1079) use "Sleeper leagues of @{username}". At line 1327 drop "Tap any card for that league's details."
- What the fix could break: The saved snapshot app/tools/league-pulse/__snapshots__/league-results.test.tsx.snap contains this text, so league-results.test.tsx fails until the snapshot is updated on purpose.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-20
- Category: Microcopy
- Severity: Medium
- Title: My Sleeper Leagues table caption is long and says deep view
- Before: "Click a league name to open its deep view."
- After: "Choose a league to open it."
- What is wrong: "Deep view" is not explained on this page, and "click" does not suit everyone. The caption also describes the bookmark column, which has its own header.
- Location: app/tools/league-pulse/league-results.tsx:1185, URL /my-beacon/sleeper-leagues
- Evidence: The current text was read at app/tools/league-pulse/league-results.tsx:1185.
- How checked: code trace only
- Proposed fix: Replace the string and remove "Each row ends with a button that bookmarks the league." at line 1180. Shorten the order note at line 139 to "Sorted by team tag: Contender, Loaded, Bubble, then Rebuilder and Longshot. No tag comes last."
- What the fix could break: The saved snapshot app/tools/league-pulse/__snapshots__/league-results.test.tsx.snap contains this text, so league-results.test.tsx fails until the snapshot is updated on purpose.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-21
- Category: Microcopy
- Severity: Low
- Title: Power rankings helper line is vague
- Before: "Expected performance from here, in this league's scoring. Team value {picks} picks, via {sourceDisplay}."
- After: "Ranked by expected results from here, in your league's scoring. Values from {sourceDisplay}, {picks} picks."
- What is wrong: The first sentence never says the table is ranked by this. "Via" is also less plain than "from".
- Location: app/leagues/[league_id]/page.tsx:1609, URL /leagues/[id]
- Evidence: The current text was read at app/leagues/[league_id]/page.tsx:1609.
- How checked: code trace only
- Proposed fix: Replace the string. Keep the with and without picks condition.
- What the fix could break: Little risk. No test was found that contains this text.
- Needs database change: no
- Effort: small
- Confidence: medium, a wording preference on text that is already short

### COPY-06-22
- Category: Microcopy
- Severity: Low
- Title: Teams tab tells people to tap chips
- Before: "Defaulting to @{searchedUsername}. Tap other team chips to compare side-by-side."
- After: "Showing @{searchedUsername}. Select more teams to compare."
- What is wrong: "Defaulting to" and "chips" are builder words. The site's style is to avoid "tap", because not everyone uses a touch screen.
- Location: app/leagues/[league_id]/page.tsx:1333, URL /leagues/[id]?tab=teams
- Evidence: The current text was read at app/leagues/[league_id]/page.tsx:1333.
- How checked: code trace only
- Proposed fix: Replace the text around the username.
- What the fix could break: Little risk. No test was found that contains this text.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-23
- Category: Microcopy
- Severity: Low
- Title: No teams selected message is long and says click
- Before: "Click a team chip above to display that team's roster, values, and position rankings. Toggle on multiple chips to compare teams side-by-side."
- After: "Select a team above to see its roster and values. Select more to compare."
- What is wrong: This empty state uses two sentences and the word "chip", which a first-time visitor will not know. It is announced as a status, so length matters.
- Location: components/team-filter.tsx:188, URL /leagues/[id]?tab=teams
- Evidence: The current text was read at components/team-filter.tsx:188.
- How checked: code trace only
- Proposed fix: Replace the paragraph and drop the inner span.
- What the fix could break: Little risk. No test was found that contains this text. Position rankings still show on the team card itself.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-24
- Category: Microcopy
- Severity: Low
- Title: No teams message uses the word slate
- Before: "Switch to the week view to see the slate itself. Rosters arrive on the next sync, and the team picker fills in with them."
- After: "Teams appear after the next sync. Until then, use the week view."
- What is wrong: "Slate" is betting talk, and the message explains how the picker works. The reader needs to know when teams arrive and what to do now.
- Location: app/leagues/[league_id]/matchups/page.tsx:523, URL /leagues/[id]/matchups?view=team
- Evidence: The current text was read at app/leagues/[league_id]/matchups/page.tsx:523.
- How checked: code trace only
- Proposed fix: Replace the paragraph. The helper above it can also shrink to "Sleeper has not sent this league's teams yet."
- What the fix could break: Little risk. No test was found that contains this text.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-25
- Category: Microcopy
- Severity: Low
- Title: Missing week message uses the word slate
- Before: "Sleeper has published {weeks} for this league and nothing else."
- After: "This league has {weeks} so far."
- What is wrong: "And nothing else" sounds like a complaint. The reader needs the list of weeks that can be picked.
- Location: app/leagues/[league_id]/matchups/page.tsx:567, URL /leagues/[id]/matchups
- Evidence: The current text was read at app/leagues/[league_id]/matchups/page.tsx:567.
- How checked: code trace only
- Proposed fix: Replace the text around the list of weeks.
- What the fix could break: Little risk. No test was found that contains this text. The h2 above it is listed under Flagged for SEO.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-26
- Category: Microcopy
- Severity: Low
- Title: Luck index helper is hard to follow
- Before: "Luck is your real record minus the record you would have from playing every team every week, regular season only."
- After: "Your record compared with playing every team every week. Regular season only."
- What is wrong: The sentence asks the reader to subtract one record from another. A plain comparison says the same thing.
- Location: app/leagues/[league_id]/matchups/page.tsx:817, URL /leagues/[id]/matchups
- Evidence: The current text was read at app/leagues/[league_id]/matchups/page.tsx:817.
- How checked: code trace only
- Proposed fix: Replace the helper string.
- What the fix could break: Little risk. No test was found that contains this text.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-27
- Category: Microcopy
- Severity: Low
- Title: Luck index empty state is wordy
- Before: "No week has a final score yet, so no record has had the chance to be lucky. This fills in once week 1 is final."
- After: "This fills in once week 1 is final."
- What is wrong: The first sentence is a joke that adds no information. The second one says it all.
- Location: app/leagues/[league_id]/matchups/page.tsx:820, URL /leagues/[id]/matchups
- Evidence: The current text was read at app/leagues/[league_id]/matchups/page.tsx:820.
- How checked: code trace only
- Proposed fix: Keep only the second sentence.
- What the fix could break: Little risk. No test was found that contains this text.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-28
- Category: Microcopy
- Severity: Low
- Title: Closest game empty state explains the method
- Before: "Picking a closest game needs a win probability on it, and those come from Power Pulse. Once it scores this league, the tightest game and the widest gap appear here."
- After: "The closest game and the biggest mismatch appear here once Power Pulse scores this league."
- What is wrong: Two sentences explain a method before saying what will be here. The new text also uses the same two names as the panel's own labels.
- Location: app/leagues/[league_id]/matchups/page.tsx:917, URL /leagues/[id]/matchups
- Evidence: The current text was read at app/leagues/[league_id]/matchups/page.tsx:917.
- How checked: code trace only
- Proposed fix: Replace the paragraph.
- What the fix could break: Little risk. No test was found that contains this text.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-29
- Category: Microcopy
- Severity: Low
- Title: How this is built note runs long on the matchups page
- Before: "Sleeper's own schedule for this league, all eighteen weeks, stored as it arrives. Final scores are Sleeper's too."
- After: "This league's schedule and final scores come from Sleeper."
- What is wrong: The five notes in this panel use words such as "slate", "literal scoring settings" and "a schedule is not a valuation". Each can be one short line. The label "Provenance" above the heading is also an unusual word.
- Location: app/leagues/[league_id]/matchups/page.tsx:1022, URL /leagues/[id]/matchups
- Evidence: The current text was read at app/leagues/[league_id]/matchups/page.tsx:1022.
- How checked: code trace only
- Proposed fix: Change "Provenance" (line 1016) to "Sources" and "The slate" to "Schedule". Line 1030: "{engine}'s weekly projections, in this league's scoring." Line 1044: "How often each player meets his projection. This season counts most." Line 1051: "Not used here. Changing the value source changes nothing on this page."
- What the fix could break: Little risk. No test was found that contains this text. The h2 "How this is built" does not change.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-30
- Category: Microcopy
- Severity: Low
- Title: How this is built note names a Sleeper data field
- Before: "Sleeper's own starters array, read against this league's roster positions in their published order, so slot 4 is the slot the manager filled fourth."
- After: "The lineup each manager set in Sleeper, in Sleeper's slot order."
- What is wrong: "Starters array" is a programming term. A visitor only needs to know that the lineup comes from Sleeper.
- Location: app/leagues/[league_id]/matchups/[week]/[roster_id]/page.tsx:1252, URL /leagues/[id]/matchups/[week]/[team]
- Evidence: The current text was read at app/leagues/[league_id]/matchups/[week]/[roster_id]/page.tsx:1252.
- How checked: code trace only
- Proposed fix: Replace the text. Apply the same shorter notes as on the matchups page to lines 1245, 1260, 1274 and 1281.
- What the fix could break: Little risk. The words "starters array" appear in tests only as test descriptions, not as checks on this page.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-31
- Category: Microcopy
- Severity: Low
- Title: No win chance message is long
- Before: "There is no win chance to report for this matchup. One of the two lineups has no projected total, which happens when a roster is empty or when Sleeper publishes no projection for anybody in it."
- After: "No win chance, because one of these lineups has no projected points."
- What is wrong: The reason fits in a few words. The two causes after it do not change what the reader can do.
- Location: app/leagues/[league_id]/matchups/[week]/[roster_id]/page.tsx:857, URL /leagues/[id]/matchups/[week]/[team]
- Evidence: The current text was read at app/leagues/[league_id]/matchups/[week]/[roster_id]/page.tsx:857.
- How checked: code trace only
- Proposed fix: Replace the paragraph.
- What the fix could break: Little risk. No test was found that contains this text.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-32
- Category: Microcopy
- Severity: Low
- Title: Season series empty state argues about the schedule
- Before: "The slate on file does not pair {home} with {away} in any week, including this one. That is a gap in the schedule rather than a claim about the league."
- After: "We have no games on file between {home} and {away}. Some weeks may be missing."
- What is wrong: The second sentence defends the page and does not inform the reader.
- Location: app/leagues/[league_id]/matchups/[week]/[roster_id]/page.tsx:1051, URL /leagues/[id]/matchups/[week]/[team]
- Evidence: The current text was read at app/leagues/[league_id]/matchups/[week]/[roster_id]/page.tsx:1051.
- How checked: code trace only
- Proposed fix: Replace the paragraph.
- What the fix could break: Little risk. No test was found that contains this text.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-33
- Category: Microcopy
- Severity: Low
- Title: Lineup helper tells people to tap
- Before: "What each slot scored. Tap any player for the full numbers."
- After: "What each slot scored. Open a player for more."
- What is wrong: The style rule is to avoid "tap", because keyboard and screen reader users do not tap.
- Location: app/leagues/[league_id]/matchups/[week]/[roster_id]/page.tsx:603 and components/league-schedule/week-board.tsx:57, URL /leagues/[id]/matchups/[week]/[team]
- Evidence: The current text was read at app/leagues/[league_id]/matchups/[week]/[roster_id]/page.tsx:603.
- How checked: code trace only
- Proposed fix: Replace both versions at lines 603 and 604. In components/league-schedule/week-board.tsx:57 change "Tap any matchup for both lineups." to "Open a matchup for both lineups."
- What the fix could break: Little risk. No test was found that contains this text.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-34
- Category: Microcopy
- Severity: Low
- Title: No opponent message explains Sleeper's data
- Before: "Sleeper leaves a roster unpaired when a league has an odd number of teams, and it leaves the pairing key empty when it does. One team sits out each week as a result, and this is that week for this team."
- After: "This league has an odd number of teams, so one sits out each week. Pick another week above."
- What is wrong: "Pairing key" is a database term. One sentence gives the reason and one gives the next step.
- Location: components/league-schedule/schedule-empty.tsx:156, URL /leagues/[id]/matchups
- Evidence: The current text was read at components/league-schedule/schedule-empty.tsx:156.
- How checked: code trace only
- Proposed fix: Replace both paragraphs (lines 156 and 161) with the new text.
- What the fix could break: Little risk. No test was found that contains this text.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-35
- Category: Microcopy
- Severity: Low
- Title: Matchup table explains the week off in three sentences
- Before: "This league has an odd number of teams, so one roster sits out each week. The lineup below is the one that is set, and it scores nothing against nobody."
- After: "One team sits out each week because this league has an odd number of teams."
- What is wrong: "Scores nothing against nobody" is confusing, and more so when it is only heard.
- Location: components/league-schedule/matchup-table.tsx:242, URL /leagues/[id]/matchups/[week]/[team]
- Evidence: The current text was read at components/league-schedule/matchup-table.tsx:242.
- How checked: code trace only
- Proposed fix: Keep the first sentence that names the team and the week, then use the new sentence.
- What the fix could break: Little risk. No test was found that contains this text.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-36
- Category: Microcopy
- Severity: Low
- Title: No projections note in the lineup check is long
- Before: "No projections came back for this roster in {weekPhrase}, so no comparison is possible. That happens on a bye-heavy week, on a roster full of players Sleeper publishes no projection for, and before Power Pulse has scored the league at all."
- After: "No projections for this team in {weekPhrase}, so there is nothing to compare."
- What is wrong: The list of three possible causes does not help the reader choose what to do. The panel's helper line already says the same thing.
- Location: components/league-schedule/bench-upgrades.tsx:119, URL /leagues/[id]/matchups/[week]/[team]
- Evidence: The current text was read at components/league-schedule/bench-upgrades.tsx:119.
- How checked: code trace only
- Proposed fix: Replace the paragraph, and leave out the helper at line 99 in this state so the message is not said twice.
- What the fix could break: Little risk. No test was found that contains this text.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-37
- Category: Microcopy
- Severity: Low
- Title: Best lineup message says it twice
- Before: "This is the best lineup available this week. Nothing on the bench, injured reserve, or the taxi squad projects higher than what is already starting."
- After: "This is the best lineup available this week, counting the bench, injured reserve and taxi squad."
- What is wrong: The second sentence repeats the first and adds only which players were checked. The helper above also says it.
- Location: components/league-schedule/bench-upgrades.tsx:129, URL /leagues/[id]/matchups/[week]/[team]
- Evidence: The current text was read at components/league-schedule/bench-upgrades.tsx:129.
- How checked: code trace only
- Proposed fix: Replace the string. Line 128 becomes "This was the best lineup available in {weekPhrase}, counting the bench, injured reserve and taxi squad."
- What the fix could break: Little risk. No test was found that contains this text.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-38
- Category: Microcopy
- Severity: Low
- Title: Injured reserve warning is wordy
- Before: "is on injured reserve or the taxi squad, so starting him needs a roster move first. Sleeper will not let {you or them} slot him straight in."
- After: "is on injured reserve or the taxi squad. Move him to the bench first."
- What is wrong: The second sentence repeats the first. The action is what matters.
- Location: components/league-schedule/bench-upgrades.tsx:173, URL /leagues/[id]/matchups/[week]/[team]
- Evidence: The current text was read at components/league-schedule/bench-upgrades.tsx:173.
- How checked: code trace only
- Proposed fix: Change the visible text at line 173 and the spoken twin at line 334 together. For another manager's team write "He has to move to the bench first."
- What the fix could break: The two copies must stay the same. A full bench can also need a drop, so "roster move" is slightly wider in meaning. No test was found that contains this text.
- Needs database change: no
- Effort: small
- Confidence: medium, the shorter action leaves out the full bench case

### COPY-06-39
- Category: Microcopy
- Severity: Low
- Title: Swap gains note is hard to follow
- Before: "The swaps above do not add up to that gap. Taking one changes what the next one is worth, because the player it was going to replace is no longer sitting where it left him."
- After: "The swaps do not add up to that total, because each one changes what the next is worth."
- What is wrong: The last clause is a puzzle. The reason is clear without it.
- Location: components/league-schedule/bench-upgrades.tsx:201, URL /leagues/[id]/matchups/[week]/[team]
- Evidence: The current text was read at components/league-schedule/bench-upgrades.tsx:201.
- How checked: code trace only
- Proposed fix: Replace the paragraph.
- What the fix could break: Little risk. No test was found that contains this text.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-40
- Category: Microcopy
- Severity: Low
- Title: Week by week caption describes the phone layout
- Before: "Columns: week, opponent with record and Power Pulse rank, result or projection, win chance, and difficulty. On a narrow screen the result and the win chance move to their own row under each week. Hard, even and easy compare each opponent projected total against the median opponent on this team schedule."
- After: "Difficulty compares each opponent's projected points with this team's middle opponent."
- What is wrong: This hidden caption lists columns that the headers already name, then explains the layout. It is read out before the table every time.
- Location: components/league-schedule/team-season.tsx:367, URL /leagues/[id]/matchups?view=team
- Evidence: The current text was read at components/league-schedule/team-season.tsx:367.
- How checked: code trace only
- Proposed fix: Keep "{team} week by week." and add only the new sentence.
- What the fix could break: Check the phone layout with a screen reader first, because the result and win chance headers are hidden there and the caption is the only place that says so. No test was found that contains this text.
- Needs database change: no
- Effort: small
- Confidence: medium, the phone reading order was not heard

### COPY-06-41
- Category: Microcopy
- Severity: Low
- Title: Player details use an unclear label for beating projections
- Before: "Beats his number"
- After: "Beats projection"
- What is wrong: "His number" could mean his jersey. The glossary describes this figure as how often he beats his projection. The value beside it can also be shorter.
- Location: components/league-schedule/player-detail-dialog.tsx:189, URL /leagues/[id]/matchups/[week]/[team]
- Evidence: The current text was read at components/league-schedule/player-detail-dialog.tsx:189.
- How checked: code trace only
- Proposed fix: Change the label. Change the value at line 193 to "{n}% of the time. 50% is a coin flip."
- What the fix could break: Little risk. No test was found that contains this text.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-42
- Category: Microcopy
- Severity: Low
- Title: Empty week message defends the page
- Before: "Every other week on this schedule is unaffected, so this is a gap in the slate rather than a problem with the board."
- After: "Other weeks are not affected."
- What is wrong: The first sentence already says that Sleeper has nothing for this week. The rest argues that the page is not at fault.
- Location: components/league-schedule/week-board.tsx:104, URL /leagues/[id]/matchups
- Evidence: The current text was read at components/league-schedule/week-board.tsx:104.
- How checked: code trace only
- Proposed fix: Keep the first sentence and use the new second one.
- What the fix could break: Little risk. No test was found that contains this text.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-43
- Category: Microcopy
- Severity: Low
- Title: Points leaders helper describes screen position
- Before: "Every player {scopeLabel}, overall and by position. The tag says whose roster he is on today; the line under it, who had him before."
- After: "Every player {scopeLabel}, with his team today and the teams before it."
- What is wrong: "The tag" and "the line under it" only make sense to someone who sees the layout.
- Location: app/leagues/[league_id]/leaderboards/page.tsx:348, URL /leagues/[id]/leaderboards
- Evidence: The current text was read at app/leagues/[league_id]/leaderboards/page.tsx:348.
- How checked: code trace only
- Proposed fix: Replace the helper string.
- What the fix could break: Little risk. No test was found that contains this text.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-44
- Category: Microcopy
- Severity: Low
- Title: Leaderboards notes explain the scoring at length
- Before: "A week on a roster uses the points Sleeper credited in this league. A free agent week is scored from the player's stat line under this league's scoring settings, the same math Sleeper runs."
- After: "Rostered weeks use Sleeper's points. Free agent weeks are scored from the player's stats in this league's scoring."
- What is wrong: The list at the end of the page has several long items. The facts can stay in fewer words.
- Location: app/leagues/[league_id]/leaderboards/page.tsx:520, URL /leagues/[id]/leaderboards
- Evidence: The current text was read at app/leagues/[league_id]/leaderboards/page.tsx:520.
- How checked: code trace only
- Proposed fix: Replace the text. Line 526: "Each week uses that week's final Sleeper roster." Line 531: "Bench heroes leave out injured reserve and taxi players, based on today's lists."
- What the fix could break: Little risk. No test was found that contains this text.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-45
- Category: Microcopy
- Severity: Low
- Title: Transactions type filter hint is longer than needed
- Before: "The feed opens on trades. Uncheck every type to see waivers and free agent moves too."
- After: "Trades only. Uncheck every type to see all moves."
- What is wrong: The shorter line says what is on screen now and how to see the rest.
- Location: components/transaction-filters.tsx:249, URL /leagues/[id]/transactions
- Evidence: The current text was read at components/transaction-filters.tsx:249.
- How checked: code trace only
- Proposed fix: Show the new text only when Trade is the single checked type. When another type is checked use "Uncheck every type to see all moves." Line 248 becomes "Showing every type."
- What the fix could break: The current text also shows when other types are picked, so "Trades only" would be wrong there without the condition. No test was found that contains this text.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-46
- Category: Microcopy
- Severity: Low
- Title: Value source notice takes two sentences
- Before: "This result uses {decisionSourceName} values, not {readerSourceName}. {readerSourceName} does not put a value on everything that can be traded, so we grade every trade and move on {decisionSourceName} values."
- After: "Graded with {decisionSourceName} values, because {readerSourceName} does not value everything that can be traded."
- What is wrong: Each source is named twice. One sentence carries both the fact and the reason.
- Location: components/decision-values-notice.tsx:22, URL /leagues/[id]/transactions
- Evidence: The current text was read at components/decision-values-notice.tsx:22.
- How checked: code trace only
- Proposed fix: Replace the returned string in decisionValuesSentence.
- What the fix could break: components/decision-values-notice.test.tsx:27 checks the exact sentence and must be updated with it. The notice is also used outside the league pages and is read with a trade grade, so check that "Graded" fits each place.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-47
- Category: Microcopy
- Severity: Low
- Title: Closing links on the team page repeat themselves
- Before: "Browse and compare every team side-by-side from the league view."
- After: "(remove)"
- What is wrong: This line sits beside a "Back to league" button whose spoken name already says "with all teams side-by-side". The reader hears the same thing twice.
- Location: app/leagues/[league_id]/teams/[roster_id]/page.tsx:401, URL /leagues/[id]/teams/[team]
- Evidence: The current text was read at app/leagues/[league_id]/teams/[roster_id]/page.tsx:401.
- How checked: code trace only
- Proposed fix: Delete the paragraph. At line 385 change "Opens the Beacon Breakdown with this league connected, so it prices both players against this roster." to "Opens Beacon Breakdown with this league and roster loaded."
- What the fix could break: Sighted readers lose a hint, so change the button text to "Back to all teams" and drop its aria-label. No test was found that contains this text.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-48
- Category: Microcopy
- Severity: Low
- Title: Finished season note is hard to read
- Before: "Player values kept moving after it ended, so these are frozen at what they were worth when the league stopped playing{date}, rather than revalued against a market this league never played in."
- After: "Player values are from when it ended{date}."
- What is wrong: The note spends 180 characters on why the values are old. The date and the fact are enough.
- Location: components/league-season/frozen-values-note.tsx:31, URL /leagues/[id]
- Evidence: The current text was read at components/league-season/frozen-values-note.tsx:31.
- How checked: code trace only
- Proposed fix: Keep "This season is finished." and use the new sentence, with the date as ", on {date}".
- What the fix could break: Little risk. No test was found that contains this text.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-49
- Category: Microcopy
- Severity: Low
- Title: Pre-draft notice says the order is not a ranking twice
- Before: "The teams below are listed for reference. The order is not a ranking."
- After: "The order below is not a ranking."
- What is wrong: The first sentence adds nothing. Line 138 repeats the idea in the full version of the notice.
- Location: components/power-pulse/pre-draft-notice.tsx:87, URL /leagues/[id]
- Evidence: The current text was read at components/power-pulse/pre-draft-notice.tsx:87.
- How checked: code trace only
- Proposed fix: Replace the string. Line 138 becomes "Listed in Sleeper's roster order. It is not a ranking." Line 80 becomes "{gap} Power Pulse needs a drafted lineup and a schedule first."
- What the fix could break: The saved snapshot components/power-pulse/__snapshots__/pre-draft-notice.test.tsx.snap contains this text, so pre-draft-notice.test.tsx fails until the snapshot is updated on purpose.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-50
- Category: Microcopy
- Severity: Low
- Title: Activity log empty state explains how detection works
- Before: "The log fills as the league syncs. Trades and results are read from what Sleeper already recorded; lineup, settings and manager changes are only detectable once we have seen the league twice."
- After: "This fills in as the league syncs. Lineup, settings and manager changes start after the second sync."
- What is wrong: The middle of the text is about how the log is built. The reader needs to know when entries will appear.
- Location: components/league-activity/activity-panel.tsx:337, URL /leagues/[id]
- Evidence: The current text was read at components/league-activity/activity-panel.tsx:337.
- How checked: code trace only
- Proposed fix: Replace the string.
- What the fix could break: Little risk. No test was found that contains this text.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-51
- Category: Microcopy
- Severity: Low
- Title: Activity log uses the word window for a date range
- Before: "There is older activity behind this window. Widen it below, or clear the filter."
- After: "There is older activity. Load more below, or clear the filter."
- What is wrong: "Window" can be heard as a browser window. The control below says "Load", so the hint should use the same word.
- Location: components/league-activity/activity-panel.tsx:330, URL /leagues/[id]
- Evidence: The current text was read at components/league-activity/activity-panel.tsx:330.
- How checked: code trace only
- Proposed fix: Replace lines 330 and 333. Line 222 becomes "There is nothing older than this."
- What the fix could break: Little risk. No test was found that contains this text.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-52
- Category: Microcopy
- Severity: Low
- Title: Activity log timing notes are wordy
- Before: "Sleeper timestamps none of these, so each entry says the window it was seen in rather than a time nobody measured."
- After: "Sleeper gives no time for these, so we show when we first saw them."
- What is wrong: "A time nobody measured" is a clever phrase that hides a plain fact.
- Location: components/league-activity/activity-panel.tsx:281, URL /leagues/[id]
- Evidence: The current text was read at components/league-activity/activity-panel.tsx:281.
- How checked: code trace only
- Proposed fix: Replace the sentence. Line 274 becomes "Final scores, one entry per game." Line 267 becomes "Trades, waiver claims and free agent moves, at the time Sleeper gives."
- What the fix could break: Little risk. No test was found that contains this text.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-53
- Category: Microcopy
- Severity: Low
- Title: Deep view is used where the button says Open league
- Before: "Opens the deep view, including rosters, transactions, and power rankings."
- After: "Rosters, transactions and power rankings."
- What is wrong: The button under this line says "Open league", but its spoken name says "deep view". Voice control users who say "Open league" may not match it.
- Location: app/tools/league-pulse/league-detail-sheet.tsx:220, URL /tools/league-pulse
- Evidence: The current text was read at app/tools/league-pulse/league-detail-sheet.tsx:220.
- How checked: code trace only
- Proposed fix: Replace line 220. Line 221 becomes "The first open takes a little longer while we calculate it." Use "Open league, {name}" as the spoken name at lines 229 and 230.
- What the fix could break: app/tools/league-pulse/league-detail-sheet.test.tsx lines 66 to 74 and 107 to 108, and league-results.test.tsx lines 320 to 326, check the words "deep view". They must be updated together. Confirm the first open really is slower before saying so.
- Needs database change: no
- Effort: small
- Confidence: medium, the tests show the present wording is deliberate

### COPY-06-54
- Category: Microcopy
- Severity: Low
- Title: Never loaded message is long
- Before: "We have never loaded this league, so there is nothing to compare {whose} roster against yet. Sync it here, or open it, and Power Pulse calculates."
- After: "We have not loaded this league yet. Sync it or open it to see how {whose} team stands."
- What is wrong: The reader needs the action and what it gives them. "Nothing to compare against" is about the method.
- Location: app/tools/league-pulse/league-detail-sheet.tsx:205, URL /tools/league-pulse
- Evidence: The current text was read at app/tools/league-pulse/league-detail-sheet.tsx:205.
- How checked: code trace only
- Proposed fix: Replace the string.
- What the fix could break: Little risk. No test was found that contains this text.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-55
- Category: Microcopy
- Severity: Low
- Title: Lookup form repeats what the page already says
- Before: "Looking up a username never saves it. All requests hit the Sleeper API directly."
- After: "Looking up a username does not save it."
- What is wrong: "Hit the Sleeper API" is a programmer's phrase. It also sits oddly with the results line, which says the list can be up to 15 minutes old.
- Location: app/tools/league-pulse/league-pulse-form.tsx:116, URL /tools/league-pulse
- Evidence: The current text was read at app/tools/league-pulse/league-pulse-form.tsx:116.
- How checked: code trace only
- Proposed fix: Remove the second sentence and trim the first.
- What the fix could break: Little risk. No test was found that contains this text.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-56
- Category: Microcopy
- Severity: Low
- Title: Find your leagues instructions can be half as long
- Before: "Paste your Sleeper handle and pick a season. We get the leagues from Sleeper and list every active one for that user, no account required."
- After: "Enter your Sleeper username and pick a season. No account needed."
- What is wrong: The field below is labelled "Sleeper username", so "handle" is a second word for the same thing. The middle sentence repeats the heading.
- Location: app/tools/league-pulse/page.tsx:369, URL /tools/league-pulse
- Evidence: The current text was read at app/tools/league-pulse/page.tsx:369.
- How checked: code trace only
- Proposed fix: Replace the paragraph. At line 479 use "Check the season above, or try last year." for "Double-check the season above, or try the previous year if you're looking at off-season state."
- What the fix could break: Little risk. No test was found that contains this text. The longer introduction lower on the page is left alone.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-57
- Category: Microcopy
- Severity: Low
- Title: Reading a row key explains more than it needs to
- Before: "Synced, with no projection to show. The tag says why, such as chopped, season over or not calculated yet. A Sync button shows where it can help."
- After: "Synced, but nothing to project. The tag says why."
- What is wrong: The key should be a quick reference. The tag itself carries the reason, and the Sync button is on the row.
- Location: components/league-key.tsx:144, URL /tools/league-pulse
- Evidence: The current text was read at components/league-key.tsx:144.
- How checked: code trace only
- Proposed fix: Replace the blurb. Line 85 becomes "Roster value and its rank." The closing note at line 165 becomes "Rankings come from Power Pulse. The cut lines follow your league's playoff spots."
- What the fix could break: The saved snapshot app/tools/league-pulse/__snapshots__/league-results.test.tsx.snap contains this text, so league-results.test.tsx fails until the snapshot is updated on purpose. "One league syncs at a time" is also said by the Sync button when it has to wait.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-58
- Category: Microcopy
- Severity: Low
- Title: Sync all progress message is long
- Before: "They sync a few at a time so we do not flood Sleeper, so {howLong}. You can leave this page: the queue keeps running without you, and your standings will be here when you come back."
- After: "This can take a few minutes. You can leave this page and come back."
- What is wrong: The reader needs three facts: how many leagues, about how long, and that leaving is safe. The rest explains the queue.
- Location: components/league-sync-all.tsx:368, URL /my-beacon/sleeper-leagues
- Evidence: The current text was read at components/league-sync-all.tsx:368.
- How checked: code trace only
- Proposed fix: Keep the first sentence with the count, then keep the short or long time estimate and end with "You can leave this page and come back." Line 231 becomes "Syncs all {n} leagues. Once every 12 hours."
- What the fix could break: The words "Queues all" at line 231 are in the league-results.test.tsx snapshot, which must be updated on purpose. No test was found for line 368.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

### COPY-06-59
- Category: Microcopy
- Severity: Low
- Title: My Sleeper Leagues introduction says deep view and click
- Before: "Every league in one place. Click a name to open its deep view, and use the quick links below to look across all of them at once."
- After: "Choose a league to open it, or use the quick links to see them all together."
- What is wrong: The first sentence repeats the page title. "Deep view" is not explained.
- Location: app/my-beacon/sleeper-leagues/page.tsx:187 and components/league-quick-links.tsx:80, URL /my-beacon/sleeper-leagues
- Evidence: The current text was read at app/my-beacon/sleeper-leagues/page.tsx:187.
- How checked: code trace only
- Proposed fix: Replace the paragraph. The link at line 200 can become "Grade a trade in Signal Check". In components/league-quick-links.tsx:80 use "Views across all your synced leagues." for the two sentences there.
- What the fix could break: No test was found that contains this text. Quick links also says that nothing there starts a sync; keep that if the owner thinks members worry about it.
- Needs database change: no
- Effort: small
- Confidence: high, the text was read in the code

## Flagged for SEO
These are page titles, headings or meta text. No change is proposed.
- app/leagues/[league_id]/page.tsx:144 to 147: page title and description.
- app/leagues/[league_id]/page.tsx:989: h2 "Season Awards & Outlooks". Not in sentence case.
- app/leagues/[league_id]/page.tsx:1577, 1617 and 1810: h2 "Power Rankings". The glossary prefers "Power rankings".
- app/leagues/[league_id]/matchups/page.tsx:117, 118 and 245: page title, description and h1.
- app/leagues/[league_id]/matchups/page.tsx:564: h2 "That week is not on this slate". "That week is not on this schedule" would be plainer.
- components/league-schedule/schedule-empty.tsx:126: panel heading "The slate is incomplete". "Some weeks are missing" would be plainer.
- app/leagues/[league_id]/matchups/[week]/[roster_id]/page.tsx:478: heading "No game stored for roster {number} in week {week}". The roster number means nothing to a visitor.
- app/leagues/[league_id]/leaderboards/page.tsx:110, 111 and 190: page title, description and h1.
- app/leagues/[league_id]/leaderboards/page.tsx:363: heading "Best players nobody owns". The glossary prefers "available". The list name at line 372 should change with it, so it was not reported alone.
- app/leagues/[league_id]/transactions/page.tsx:101, 102 and 239: page title, description and h1. "Trades & Transactions" is Title Case.
- app/leagues/[league_id]/teams/[roster_id]/page.tsx:106 and 107: page title and description.
- app/tools/league-pulse/page.tsx:53, 55 and 545: page title, description and h1 "Every Sleeper league you own, in one accessible table."
- app/tools/league-pulse/page.tsx:361 and 660: h2 headings.
- app/my-beacon/sleeper-leagues/page.tsx:22 and 24: page title and description.
- components/league-load-error.tsx:29: h1 "We couldn't load this league".

## Left alone, possibly content
- app/tools/league-pulse/written-sections.tsx: the whole explainer and question list.
- app/tools/league-pulse/page.tsx:512, 526 to 531, 561 and 604 to 671: introduction, benefit list, community and sign-in sections.
- app/leagues/[league_id]/review/page.tsx:45 and 221: sales text for the paid review. The short messages on that page are already clear.
- app/leagues/[league_id]/matchups/page.tsx:862: sentence that leads to a guide.
- components/signal-check-trade-card.tsx:422 to 427: the written read of a trade.

## Not checked
- No page was opened. How the new text fits on a phone, and how a screen reader speaks it, was not tested.
- Text built outside the pages, such as team tag reasons in lib/league-team-status.ts, standing reasons in lib/league-standing-state.ts and activity entries in lib/league-activity.
- Text stored in the database, such as source and format names and Signal Guide content.
- Shared parts used on many pages: the league menu and shell, share buttons, team card, review checkout form, membership panels and Discord section.
- The home league bar summary shown on matchups (components/cockpit/week-summary.tsx).
- Share images for these pages.
- Tests were searched for the main phrases by text, not run. A test that builds a phrase from parts could have been missed.
