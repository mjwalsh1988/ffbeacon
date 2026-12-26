Covered: every label, helper, column title, empty state, short error and ARIA label found by reading app/rankings, app/players, app/season, app/waiver-wire and the components they use (components/rankings, components/rankings-table.tsx, components/player-profile, components/waiver-wire, components/season-pulse). Code reading only.

### COPY-02-01
- Category: Microcopy
- Severity: Medium
- Title: Rankings hub promises a seven-day move the boards do not show
- Before: "Pick your league's format to see every player ranked for its scoring, with the seven-day move beside each one. Every format has its own board, rebuilt nightly."
- After: "Pick your league's format to see every player ranked for its scoring, with 30-day movement. Rebuilt nightly."
- What is wrong: The intro says each player has a seven-day move beside him. The boards show 30-day columns instead. A visitor who opens a board looking for the weekly move will not find it in the table.
- Location: app/rankings/page.tsx:135, /rankings
- Evidence: components/rankings-table.tsx:108-109 and 121-122 label the movement columns Rank 30d and Value 30d.
- How checked: code trace only
- Proposed fix: Replace the sentence.
- What the fix could break: No test contains this text (searched the .test.ts and .test.tsx files under app, components and lib). Wording only.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-02
- Category: Microcopy
- Severity: Medium
- Title: Tier note describes a ring that is not there
- Before: "Tier is worked out from the value cliffs inside each position, so a tier of two and a tier of eleven are both normal answers, and the top player in each one is ringed. Gap is how far the value falls to the next player at the same position, which is the number that says whether waiting a round costs you anything."
- After: "Tier groups players of similar value at one position. The top player in each tier has a filled tag. Gap is the value drop to the next player at the position."
- What is wrong: The note tells readers to look for a ringed player, but the table marks the top of a tier with a filled tag. It also takes 60 words to explain two columns.
- Location: components/rankings/rankings-view.tsx:491-497, /rankings/{format}
- Evidence: components/rankings-table.tsx:582-601 draws the top of a tier as a filled ink tag.
- How checked: code trace only
- Proposed fix: Replace both sentences. Keep the bold on Tier and Gap.
- What the fix could break: No test contains this text (searched the .test.ts and .test.tsx files under app, components and lib). Wording only.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-03
- Category: Microcopy
- Severity: Medium
- Title: Player stat tables use short column titles with no full name
- Before: "Wk / Opp / Cmp/Att / Car / Tgt / Rec / Snap% / Proj / +/-"
- After: "Same visible text, with a full name on each header: Week, Opponent, Completions and attempts, Carries, Targets, Receptions, Share of team snaps, Projected points, Points above or below projection"
- What is wrong: These headers are never spelled out. A screen reader repeats them for every cell, so a listener hears fragments such as +/- or Tgt all the way down. The defender version of the same table already has full names.
- Location: components/player-profile/game-log-table.tsx:162-184 and components/player-profile/stats-tab.tsx:308-324 (G, PPR/G), /players/{slug}?tab=statistics
- Evidence: Column labels come from components/player-profile/stat-shaping.tsx:246-276 and are printed bare. components/player-profile/defender-scoring.tsx:246-259 has a Th helper that sets aria-label.
- How checked: code trace only
- Proposed fix: Add a name field to each entry in statColumns and use it as aria-label on the th, as the defender Th helper does. Name G as Games played and PPR/G as PPR points per game.
- What the fix could break: components/player-profile/defender-scoring.test.tsx:94 pins the visible labels of statColumns("WR"). Keep the labels and only add the name.
- Needs database change: no
- Effort: medium
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-04
- Category: Microcopy
- Severity: Medium
- Title: Rankings column titles are never spelled out
- Before: "OVR Rank / Pos / Pos rank / Gap / Rank 30d / Value 30d"
- After: "Overall / Pos / Pos rank / Gap / Rank 30d / Value 30d, each followed inside the sort button by hidden text: overall rank; position; position rank; value drop to the next player at the position; rank change over 30 days; value change over 30 days"
- What is wrong: These are the most used column titles on the site and nothing on the header says what they mean. The hidden table caption covers some of them, but a reader moving by column does not hear it again. The glossary prefers Overall over OVR.
- Location: components/rankings-table.tsx:100-122, printed at 351; phone line at 389 (OVR {n}), /rankings/{format}
- Evidence: The sort button prints only col.label at line 351.
- How checked: code trace only
- Proposed fix: Add a full field to each column and print it as sr-only text after the visible label. Change OVR Rank to Overall at 101 and OVR {n} to Overall {n} at 389.
- What the fix could break: A longer accessible name on each sort button. Tests that find a button by exact name would need the new name; none was found.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-05
- Category: Microcopy
- Severity: Medium
- Title: Leader board note says darker is better, but the best cells are bright yellow
- Before: "Under each score is the finish at the position that week. A darker cell is a better finish. A starter week is a finish inside the top 12 at quarterback, tight end, kicker and defense, or the top 24 at running back and wide receiver."
- After: "Under each score is his finish at the position that week. Yellow is a top 3 finish. A starter week is a top 12 finish, or top 24 for running backs and wide receivers."
- What is wrong: The key no longer matches the colors. A top 3 finish is filled lamp yellow, which is the brightest cell on the default dark page, not a darker one.
- Location: components/season-pulse/leaders-board.tsx:519-521, /season and /season/leaders
- Evidence: components/season-pulse/leaders-board.tsx:109-115 returns bg-lamp for rank 3 or better and bg-wash inside the starter range.
- How checked: code trace only
- Proposed fix: Replace the first three sentences and keep the live week sentence.
- What the fix could break: The same darker cell claim is in the FAQ at app/season/leaders/page.tsx:91, which is content. It should be corrected at the same time.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-06
- Category: Microcopy
- Severity: Medium
- Title: Best week for beat rate is described backwards
- Before: "Week {n} was the kindest to the projection so far, at {n}%."
- After: "Players beat their projections most often in week {n}, at {n}%."
- What is wrong: The week picked is the one where the most players beat their projection. That is the week the projection was furthest on the low side, so calling it kind to the projection says the opposite of what the number shows.
- Location: components/season-pulse/projection-report.tsx:190, /season
- Evidence: bestWeek at line 111 sorts by the highest beatRate.
- How checked: code trace only
- Proposed fix: Replace the sentence.
- What the fix could break: No test contains this text (searched the .test.ts and .test.tsx files under app, components and lib). Wording only.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-07
- Category: Microcopy
- Severity: Low
- Title: The same rate has two names on one player page
- Before: "hit rate / over in {n} of {n} weeks / avg gap"
- After: "beat rate / {n} of {n} weeks / average difference"
- What is wrong: The cards above this grid call the share of weeks a player met or beat a projection the beat rate. The grid calls the same idea the hit rate. Over is also not quite right, because the grid's own helper counts weeks at or above the projection.
- Location: components/player-profile/stat-accuracy-breakdown.tsx:63, 69 and 72, /players/{slug}
- Evidence: components/player-profile/accuracy-stat-cards.tsx:118 says Beat rate; the default helper at stat-accuracy-breakdown.tsx:39 says landed at or above.
- How checked: code trace only
- Proposed fix: Use beat rate in both places and write out average difference.
- What the fix could break: No test contains this text (searched the .test.ts and .test.tsx files under app, components and lib). Wording only.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-08
- Category: Microcopy
- Severity: Low
- Title: Rankings table description read aloud is very long
- Before: "Player rankings. Sortable by rank, name, team, position, tier, value, the gap to the next player at the same position, 30-day rank movement, and 30-day value change. Tier is worked out from the value cliffs inside each position, so a tier of two and a tier of eleven are both normal. Gap is how far the value falls to the next player at the same position. Movement is measured over 30 days, because a week barely moves a rank. On mobile, tap a player row for full details."
- After: "Player rankings with rank, team, position, tier, value, gap to the next player at the position, and 30-day rank and value change."
- What is wrong: This is heard by screen reader users each time they enter the table, and it runs to about 90 words. Most of it is method that is already printed on the page. It also tells people to tap.
- Location: components/rankings-table.tsx:295-303, /rankings/{format}
- Evidence: sr-only caption at the top of the table.
- How checked: code trace only
- Proposed fix: Replace the caption.
- What the fix could break: No test contains this text (searched the .test.ts and .test.tsx files under app, components and lib). Wording only. If the header names from COPY-02-04 are not added, keep the Gap explanation here.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-09
- Category: Microcopy
- Severity: Low
- Title: Phone sort buttons use Pos # and Val 30d
- Before: "Pos # / Val 30d"
- After: "Pos rank / Value 30d"
- What is wrong: The phone buttons use different short forms from the desktop columns for the same data. The hash is read as number or skipped, and Val is unclear.
- Location: components/rankings-table.tsx:140, 147 and 150, /rankings/{format}
- Evidence: The short field differs from label, so line 255 speaks both forms, as in Pos # (Pos rank).
- How checked: code trace only
- Proposed fix: Set short to the same text as label, or drop the short field.
- What the fix could break: The button row is a little wider. It already scrolls sideways.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-10
- Category: Microcopy
- Severity: Low
- Title: Sort hint talks about flipping direction
- Before: "{column}, sorted ascending. Activate again to flip direction."
- After: "{column}, sorted ascending. Select again to reverse."
- What is wrong: Activate and flip direction are technical words for a simple action. This is spoken every time the active sort button has focus.
- Location: components/rankings-table.tsx:273, /rankings/{format}
- Evidence: aria-label on the phone sort buttons.
- How checked: code trace only
- Proposed fix: Replace the second sentence.
- What the fix could break: No test contains this text (searched the .test.ts and .test.tsx files under app, components and lib). Wording only.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-11
- Category: Microcopy
- Severity: Low
- Title: A missing player value shows as a dash
- Before: "-"
- After: "No market value"
- What is wrong: A lone dash may be skipped by a screen reader and does not say why the number is missing. The project rule is that a missing value is said in words.
- Location: components/rankings-table.tsx:510, 684 and 770, /rankings/{format}
- Evidence: All three fall back to a hyphen when row.value is null.
- How checked: code trace only
- Proposed fix: Print No market value in smaller text in each place.
- What the fix could break: The words are wider than a dash in the phone column, so check the wrap at 360 px.
- Needs database change: no
- Effort: small
- Confidence: medium, whether a player with no value reaches the board was not tested

### COPY-02-12
- Category: Microcopy
- Severity: Suggestion
- Title: Position rank written with a hash
- Before: "{position}#{n}"
- After: "{position}{n}"
- What is wrong: The expanded player row prints RB#5. The rest of the site prints RB5.
- Location: components/rankings-table.tsx:731, /rankings/{format}
- Evidence: Template string at line 731.
- How checked: code trace only
- Proposed fix: Remove the hash.
- What the fix could break: No test contains this text (searched the .test.ts and .test.tsx files under app, components and lib). Wording only.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-13
- Category: Microcopy
- Severity: Low
- Title: Rankings instructions say click and re-sort
- Before: "{n} players in {format}, sorted by current market value. Click any column header to re-sort, or open a player's row for the full breakdown."
- After: "{n} players in {format}, highest market value first. Select a column title to sort, or open a player for details."
- What is wrong: Click assumes a mouse, and re-sort and full breakdown are longer than they need to be.
- Location: components/rankings/rankings-view.tsx:486-488, /rankings/{format}
- Evidence: Paragraph under the board intro.
- How checked: code trace only
- Proposed fix: Replace the sentence.
- What the fix could break: No test contains this text (searched the .test.ts and .test.tsx files under app, components and lib). Wording only.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-14
- Category: Microcopy
- Severity: Low
- Title: Switching format takes a paragraph to explain
- Before: "Play a different format? Redraft, dynasty, superflex, and TE premium are all ranked already, updated daily. To switch, tap the menu button at the top left of the header, then choose a Format near the bottom of the menu."
- After: "Different format? Open the menu and choose a Format."
- What is wrong: The reader wants one instruction and gets three sentences. The desktop version has the same extra sentence.
- Location: components/rankings/rankings-view.tsx:728-738, /rankings/{format}
- Evidence: SwitchFormatHint, phone text at 732 and desktop text at 736.
- How checked: code trace only
- Proposed fix: Use the short line on phones and Different format? Open Values in the header and choose a League format. on wider screens.
- What the fix could break: No test contains this text (searched the .test.ts and .test.tsx files under app, components and lib). Wording only.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-15
- Category: Microcopy
- Severity: Low
- Title: Notice that another source is being shown is wordy
- Before: "Heads up: No {source} data available for {format}. Showing {other source} data instead."
- After: "{source} has no rankings for {format}. Showing {other source}."
- What is wrong: The same notice appears on four pages with slightly different wording. Heads up and data available add nothing.
- Location: components/rankings/rankings-view.tsx:359-362; app/waiver-wire/page.tsx:644-646; app/waiver-wire/[week]/page.tsx:453-455; app/players/[slug]/page.tsx:405-408
- Evidence: Four copies of one status message.
- How checked: code trace only
- Proposed fix: Use one sentence shape in all four. On player pages say values in place of rankings.
- What the fix could break: No test contains this text (searched the .test.ts and .test.tsx files under app, components and lib). Wording only.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-16
- Category: Microcopy
- Severity: Suggestion
- Title: Discord invite is three sentences long
- Before: "Drop into our Discord for a free gut check on any player or tier from real fantasy managers, and the board updates automatically as new data comes in. Want to know what powers the FF Beacon number? Read about FF Beacon."
- After: "Ask real fantasy managers about any player or tier in our Discord, free."
- What is wrong: The invite mixes in how often the board updates and a pointer to another page. Neither helps someone decide whether to join.
- Location: components/rankings/rankings-view.tsx:544, /rankings/{format}
- Evidence: body prop of DiscordCtaSection.
- How checked: code trace only
- Proposed fix: Replace the body.
- What the fix could break: The plain text Read about FF Beacon goes away. It is not a link here.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-17
- Category: Microcopy
- Severity: Low
- Title: Market movers note is hard to follow
- Before: "The deepest part of the board is left out, where a four-point week reads as twelve percent."
- After: "Low-value players are left out, because a small change looks like a big percentage."
- What is wrong: A reader has to work out what the deepest part of the board is and why four points matter.
- Location: components/rankings/market-movers.tsx:158-159, /rankings/{format}
- Evidence: Paragraph beside the Market movers heading.
- How checked: code trace only
- Proposed fix: Replace the sentence.
- What the fix could break: No test contains this text (searched the .test.ts and .test.tsx files under app, components and lib). Wording only.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-18
- Category: Microcopy
- Severity: Low
- Title: Movers lists are titled Bought and Sold, but nobody bought or sold
- Before: "Bought / Sold"
- After: "Gained value / Lost value"
- What is wrong: These lists show players whose value went up or down. Bought and Sold suggest a count of real trades. The tile above already says Gained value.
- Location: components/rankings/market-movers.tsx:120 and 126, /rankings/{format}
- Evidence: The lists take movers.risers and movers.fallers; components/rankings/board-pulse-panel.tsx:61 says Gained value, 30d.
- How checked: code trace only
- Proposed fix: Change both headings.
- What the fix could break: No test contains this text (searched the .test.ts and .test.tsx files under app, components and lib). Wording only. They are h4 headings with no search value.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-19
- Category: Microcopy
- Severity: Low
- Title: Movers notes read like commentary
- Before: "The direction rather than the headline. This is the window to trust when you are deciding whether to buy."
- After: "Shows direction better than one week does. Use this when deciding whether to buy."
- What is wrong: The first sentence is a figure of speech, and the reader has to guess what headline means. The 7 day note has the same problem.
- Location: components/rankings/market-movers.tsx:171-172 and 181, /rankings/{format}
- Evidence: note props of the two WindowColumn blocks.
- How checked: code trace only
- Proposed fix: Replace this note, and use Often one piece of news, and it may not last. for both versions of the 7 day note.
- What the fix could break: No test contains this text (searched the .test.ts and .test.tsx files under app, components and lib). Wording only.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-20
- Category: Microcopy
- Severity: Suggestion
- Title: Board tiles use Steepest cliff and a clipped count
- Before: "Steepest cliff / of {n} with a full 30 days"
- After: "Biggest tier drop / of {n} players with 30 days of values"
- What is wrong: Cliff is jargon, and the count does not say what it counts.
- Location: components/rankings/board-pulse-panel.tsx:113 and 62, /rankings/{format}
- Evidence: Tile label and detail props.
- How checked: code trace only
- Proposed fix: Replace both strings.
- What the fix could break: No test contains this text (searched the .test.ts and .test.tsx files under app, components and lib). Wording only.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-21
- Category: Microcopy
- Severity: Suggestion
- Title: Community board explains why groups are separate in a roundabout way
- Before: "Nobody has ranked these groups against each other yet, so they are shown separately rather than in one invented order."
- After: "Nobody has ranked these groups against each other yet, so each has its own table."
- What is wrong: The second half argues with an idea the reader did not have.
- Location: app/rankings/community/page.tsx:233-234, /rankings/community
- Evidence: Paragraph above the tables.
- How checked: code trace only
- Proposed fix: Replace the sentence.
- What the fix could break: No test contains this text (searched the .test.ts and .test.tsx files under app, components and lib). Wording only.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-22
- Category: Microcopy
- Severity: Low
- Title: Two rankings load errors do not start with what happened
- Before: "The community board for {phrase} could not be read just now. Try again in a minute."
- After: "We could not load the {phrase} community board. Try again in a minute."
- What is wrong: Could not be read just now is our wording for a database read. The site style is to start with We could not.
- Location: app/rankings/community/page.tsx:239-240, /rankings/community; app/rankings/idp/page.tsx:324, /rankings/idp
- Evidence: idp/page.tsx:324 reads: The rankings could not be loaded just now. Try again in a few minutes.
- How checked: code trace only
- Proposed fix: Replace both. The IDP line becomes We could not load the rankings. Try again in a few minutes.
- What the fix could break: No test contains this text (searched the .test.ts and .test.tsx files under app, components and lib). Wording only.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-23
- Category: Microcopy
- Severity: Low
- Title: Community progress text says the same number twice
- Before: "Boards from {people} of the {needed} people needed so far ({boards} boards counted). The community board for this format appears once {needed} different people each have a board that counts, and until then no players are listed here."
- After: "{people} of {needed} people so far ({boards} boards counted). Rankings appear here at {needed}."
- What is wrong: The reader needs the count and the goal. The text gives the goal twice and then says the empty list is empty.
- Location: app/rankings/community/page.tsx:381-384, /rankings/community
- Evidence: Paragraph with id community-building-count.
- How checked: code trace only
- Proposed fix: Replace both sentences and keep the id.
- What the fix could break: The progress bar takes its spoken name from this paragraph (line 391), so the id must stay. The shorter text makes that name shorter too.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-24
- Category: Microcopy
- Severity: Low
- Title: Strength column is only explained to screen readers
- Before: "Strength"
- After: "Strength, with a visible line above the table: Strength is the score that sets the order."
- What is wrong: The column shows a score with no visible explanation. The only definition, the fitted score behind the order, is in hidden text and uses a statistics term.
- Location: app/rankings/community/page.tsx:454, hidden caption at 435-436, /rankings/community
- Evidence: No visible text near the table explains the figure.
- How checked: code trace only
- Proposed fix: Add the short visible line and drop fitted from the caption.
- What the fix could break: No test contains this text (searched the .test.ts and .test.tsx files under app, components and lib). Wording only.
- Needs database change: no
- Effort: small
- Confidence: high, the whole page was read and no visible definition was found

### COPY-02-25
- Category: Microcopy
- Severity: Suggestion
- Title: IDP note on missing trade values is long
- Before: "No value source prices a defender, so there is no trade value column here; the board is projected points and last season's record."
- After: "No source prices defenders, so this board uses projected points and last season's results."
- What is wrong: Record can be read as wins and losses. The fact fits in half the words.
- Location: app/rankings/idp/page.tsx:338-339, /rankings/idp
- Evidence: List item in the Method panel.
- How checked: code trace only
- Proposed fix: Replace the item.
- What the fix could break: No test contains this text (searched the .test.ts and .test.tsx files under app, components and lib). Wording only.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-26
- Category: Microcopy
- Severity: Low
- Title: Waiver wire opening text is too long to scan
- Before: "How claims work, when they run, and who is worth putting one in for this week. Every name below is measured: who actually still has him, whose role just changed, and what a claim like that has been costing."
- After: "Who to claim this week, who is still available, and what claims like these cost."
- What is wrong: The top of the page should say what is on it in one line. Every name below is measured is about us, not the reader.
- Location: app/waiver-wire/page.tsx:616 (in season) and 615 (offseason), /waiver-wire
- Evidence: description prop of PageMasthead.
- How checked: code trace only
- Proposed fix: Replace both. Offseason: The weekly board returns for {year}. Below are the {season} pickups that paid off most, and how claims work.
- What the fix could break: This sits under the h1 but is not the meta description. The owner may want to keep the words how claims work for search.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-27
- Category: Microcopy
- Severity: Low
- Title: Week page opening text is long and vague
- Before: "Who is still available, whose role just changed, and what to bid. Ranked by what a player adds over the last startable option at his position, not by how loud his Sunday was."
- After: "Who is still available, whose role changed, and what to bid. Ranked by points added over the last startable player at the position."
- What is wrong: How loud his Sunday was takes a moment to decode and adds no fact.
- Location: app/waiver-wire/[week]/page.tsx:425, and the past week version at 424, /waiver-wire/{week}
- Evidence: description prop of PageMasthead.
- How checked: code trace only
- Proposed fix: Replace it. Past weeks: The week {n} waiver board as it stood. Open this week's board for claims you can still make.
- What the fix could break: No test contains this text (searched the .test.ts and .test.tsx files under app, components and lib). Wording only.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-28
- Category: Microcopy
- Severity: Low
- Title: Past week notice mentions a column that does not exist
- Before: "Week {n} has been played. Availability and usage below are current, but the projection column describes a week that is already settled."
- After: "Week {n} has been played. Availability and usage are current. Projections are for the week already played."
- What is wrong: The board is made of cards, so a reader looking for a projection column will not find one.
- Location: app/waiver-wire/[week]/page.tsx:464-466, /waiver-wire/{week}
- Evidence: components/waiver-wire/player-card.tsx:324-330 shows the projection as a tile.
- How checked: code trace only
- Proposed fix: Replace the second sentence and keep the link that follows.
- What the fix could break: No test contains this text (searched the .test.ts and .test.tsx files under app, components and lib). Wording only.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-29
- Category: Microcopy
- Severity: Suggestion
- Title: Waiver side links describe themselves at length
- Before: "Nine lessons on budgets, timing and the mistakes that lose leagues in October. / Whether your new player actually beats the one already in the slot. / One name against every league you are in, and where he is still free."
- After: "Nine lessons on budgets and timing. / See if he beats your starter. / See which of your leagues still have him available."
- What is wrong: These are one-line link descriptions, and each makes the reader work out what the page does.
- Location: app/waiver-wire/page.tsx:673, 678 and 683; app/waiver-wire/[week]/page.tsx:503, 508 and 594-600
- Evidence: body fields of the NextRail links.
- How checked: code trace only
- Proposed fix: Replace the bodies in both files.
- What the fix could break: No test contains this text (searched the .test.ts and .test.tsx files under app, components and lib). Wording only.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-30
- Category: Microcopy
- Severity: Low
- Title: Free Agent Finder is written two ways
- Before: "Free agent finder"
- After: "Free Agent Finder"
- What is wrong: It is a product name and is capitalized everywhere else.
- Location: app/waiver-wire/page.tsx:1316, /waiver-wire
- Evidence: title of the tile that links to /tools/free-agent-finder.
- How checked: code trace only
- Proposed fix: Capitalize it.
- What the fix could break: No test contains this text (searched the .test.ts and .test.tsx files under app, components and lib). Wording only.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-31
- Category: Microcopy
- Severity: Suggestion
- Title: Next steps on the week page are padded
- Before: "This board prices what it takes to win each player, not what he is worth to your roster. Four things take it the rest of the way to yours."
- After: "These bids show what it takes to win a player. Use these to work out what he is worth to you."
- What is wrong: The second sentence is a riddle. The weather and calculator tiles below it are also longer than their job.
- Location: app/waiver-wire/[week]/page.tsx:580-581, 588 and 606, /waiver-wire/{week}
- Evidence: Intro and body text above and in the four tiles.
- How checked: code trace only
- Proposed fix: Replace the intro. Calculator: Weighs the claim against who you would drop and what rivals can spend. Weather: Kickoff forecast for every game, worst first.
- What the fix could break: No test contains this text (searched the .test.ts and .test.tsx files under app, components and lib). Wording only.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-32
- Category: Microcopy
- Severity: Low
- Title: Price table uses 75th and 90th with no explanation
- Before: "75th / 90th"
- After: "1 in 4 paid more / 1 in 10 paid more"
- What is wrong: A visitor who does not know percentiles cannot read these two columns. The FAAB page already shows the same figures with the plain wording.
- Location: app/waiver-wire/waiver-figures.tsx:116-117, /waiver-wire
- Evidence: app/tools/faab/market-stats.tsx:485 and 488 use the plain wording.
- How checked: code trace only
- Proposed fix: Change both headers and the caption at line 111.
- What the fix could break: Wider headers in a five column table, so check the phone width.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-33
- Category: Microcopy
- Severity: Suggestion
- Title: Claim price chart description defends itself
- Before: "Median winning bid as a percentage of the league's whole season budget, so it reads the same in a $100 league and a $1,000 one. Measured from real waiver auctions in {pool} leagues synced to FF Beacon, not from anybody's opinion."
- After: "Median winning bid as a share of the season budget, from real {pool} leagues synced to FF Beacon."
- What is wrong: The last clause answers a charge nobody made. The dollar example is explained in its own section on the same page.
- Location: app/waiver-wire/waiver-figures.tsx:106, /waiver-wire
- Evidence: description prop of ChartFigure; the budget section is components/waiver-wire/percent-explainer.tsx:66-71.
- How checked: code trace only
- Proposed fix: Replace the description.
- What the fix could break: No test contains this text (searched the .test.ts and .test.tsx files under app, components and lib). Wording only.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-34
- Category: Microcopy
- Severity: Low
- Title: Week links are heard with the number twice
- Before: "{n} Week {n}, this week"
- After: "Week {n}, this week"
- What is wrong: A screen reader hears the number, then Week and the number again, for every week in the list. The project rule is never to give one figure twice.
- Location: components/waiver-wire/board-rail.tsx:164-173, /waiver-wire
- Evidence: The visible number at 164 is followed by sr-only text that repeats it at 167.
- How checked: code trace only
- Proposed fix: Put sr-only Week before the visible number, and only the status after it.
- What the fix could break: The accessible name changes slightly. No test covers it.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-35
- Category: Microcopy
- Severity: Low
- Title: Leaders page says missed weeks are blank, but they show DNP
- Before: "A week a player did not play is left blank. It is not counted as a game and never lowers a per-game figure."
- After: "Weeks he missed show DNP (did not play) and do not count toward points per game."
- What is wrong: The note describes blank cells, but the grid prints DNP in them. A sighted reader also never gets DNP spelled out, because the full words are in hidden text only.
- Location: app/season/leaders/page.tsx:257-258, /season/leaders
- Evidence: components/season-pulse/leaders-board.tsx:483-484 prints DNP with hidden text that says did not play.
- How checked: code trace only
- Proposed fix: Replace both sentences.
- What the fix could break: No test contains this text (searched the .test.ts and .test.tsx files under app, components and lib). Wording only.
- Needs database change: no
- Effort: small
- Confidence: high, both texts were read in the code

### COPY-02-36
- Category: Microcopy
- Severity: Low
- Title: Calculator pitch buries the point
- Before: "Every bid here is what it has taken to win a player like him, as a share of the budget. Connect your Sleeper league and the calculator adds what he is worth to your roster, who you would drop, and what your rivals can still spend."
- After: "Connect your Sleeper league to see what a player is worth to your roster, who to drop, and what rivals can still spend."
- What is wrong: The first sentence repeats what the Method panel says a few lines later. The action comes second.
- Location: components/waiver-wire/board-rail.tsx:194-196, /waiver-wire
- Evidence: The same bid explanation is at board-rail.tsx:231-234.
- How checked: code trace only
- Proposed fix: Drop the first sentence and shorten the second.
- What the fix could break: No test contains this text (searched the .test.ts and .test.tsx files under app, components and lib). Wording only.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-37
- Category: Microcopy
- Severity: Low
- Title: How the bids are built takes 80 words
- Before: "A percentage of the season budget, never dollars, because budgets differ from league to league. The lower figure wins about 6 times in 10 and the higher about 9 in 10, read from what waiver claims have actually cleared at in {market} leagues synced to FF Beacon. It prices winning him, not what he is worth to your roster: pay it only if he would start for you."
- After: "A share of the season budget. The lower bid wins about 6 times in 10 and the higher about 9 in 10, based on real {market} claims in synced leagues. Pay it only if he would start for you."
- What is wrong: Three separate ideas are run together with asides. Cleared at is auction jargon.
- Location: components/waiver-wire/board-rail.tsx:231-239, /waiver-wire
- Evidence: The Bids entry in MethodRail.
- How checked: code trace only
- Proposed fix: Replace the text and keep the conditional sentence about the player's own claims.
- What the fix could break: The code comment at 205-214 says this block must keep every caveat. The shorter text keeps them.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-38
- Category: Microcopy
- Severity: Low
- Title: Availability note is long
- Before: "Counted from real synced Sleeper leagues, last rebuilt {time}. Those leagues are ones readers connected themselves, so they skew toward dynasty and they are not a sample of Sleeper as a whole. Anyone rostered in {n} percent or more is left off, because he is not really a waiver claim."
- After: "From Sleeper leagues readers connected, last rebuilt {time}. They lean dynasty and are not a sample of all of Sleeper. Players rostered in {n} percent or more are left off."
- What is wrong: The facts are useful but each has a trailing explanation. Skew is a statistics word.
- Location: components/waiver-wire/board-rail.tsx:259-266, /waiver-wire
- Evidence: The Availability entry in MethodRail.
- How checked: code trace only
- Proposed fix: Replace the text.
- What the fix could break: No test contains this text (searched the .test.ts and .test.tsx files under app, components and lib). Wording only.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-39
- Category: Microcopy
- Severity: Suggestion
- Title: Budget box explains percentages before saying what to do
- Before: "Budgets differ from league to league, so bids are percentages. Enter yours to add dollars to every card."
- After: "Enter your season budget to see every bid in dollars too."
- What is wrong: The reader needs one instruction. Yours is also unclear until the end of the first sentence is remembered.
- Location: components/waiver-wire/budget-context.tsx:162-163, spoken text at 125, /waiver-wire
- Evidence: Hint text tied to the budget field.
- How checked: code trace only
- Proposed fix: Replace the hint. Change the spoken text to Dollar amounts cleared. Bids show as percentages.
- What the fix could break: No test contains this text (searched the .test.ts and .test.tsx files under app, components and lib). Wording only.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-40
- Category: Microcopy
- Severity: Low
- Title: Middle half and tick need a statistics background
- Before: "Counted across the {pool} Sleeper leagues synced to FF Beacon. Bars show the middle half of winning bids from 0 to 100% of budget; the tick is the median."
- After: "From {pool} Sleeper leagues synced to FF Beacon. Each bar covers half of the winning bids, as a share of budget. The mark is the median."
- What is wrong: Middle half also appears in each player line, as in middle half 5 to 12%. Most readers will not know it means half of all bids fell in that range.
- Location: components/waiver-wire/hot-claims.tsx:136-137, and each player at 68-69, /waiver-wire
- Evidence: Detail prints middle half {p25} to {p75}%.
- How checked: code trace only
- Proposed fix: Replace the key. In each line write Half of winning bids were {n} to {n}%.
- What the fix could break: components/waiver-wire/hot-claims.test.tsx renders this component, but no test contains the phrase middle half.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-41
- Category: Microcopy
- Severity: Low
- Title: Position notes on the waiver board are too long
- Before: "Where most claims are won. Almost nothing on a wire beats a startable back outright, so these are the best of what is genuinely free, led by whoever just inherited carries."
- After: "Few available backs beat a starter. Look for whoever just gained carries."
- What is wrong: Each position tab opens with a sentence of commentary before the players. The running back and wide receiver ones are the longest.
- Location: components/waiver-wire/waiver-board.tsx:49-54, /waiver-wire
- Evidence: GROUP_HELPER, one line per position.
- How checked: code trace only
- Proposed fix: Shorten all six. WR: Look at targets first. They show a new role before points do. TE: Steady targets matter more than the projection. QB: Rarely worth a big bid outside superflex. DEF: A one-week play, ranked on this week's matchup. K: Play the matchup. Best and worst are about a point apart.
- What the fix could break: No test contains this text (searched the .test.ts and .test.tsx files under app, components and lib). Wording only.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-42
- Category: Microcopy
- Severity: Low
- Title: Empty waiver board messages explain our data in detail
- Before: "Every card on this board leads with what share of real leagues already roster a player, and that figure is rebuilt nightly. Without it we would be guessing at who is actually free, so the board waits rather than publishing a list that might be full of players nobody can add."
- After: "We update who is available every night. The board returns when that is done."
- What is wrong: When there is nothing to show, the reader needs why and when. All four empty messages run two or three sentences about our process.
- Location: components/waiver-wire/waiver-board.tsx:71, 75, 79, 83 and 107-108, /waiver-wire
- Evidence: EMPTY_COPY bodies.
- How checked: code trace only
- Proposed fix: No season: No weekly projections yet. The board returns when next season's arrive. No projections: Projections arrive a few days before each week's games. The board fills in then. No rankings: Nothing is ranked for this format and source. Try another source in the header. Calculator line: still works with your own league.
- What the fix could break: No test contains this text (searched the .test.ts and .test.tsx files under app, components and lib). Wording only.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-43
- Category: Microcopy
- Severity: Low
- Title: Waiver board error starts with Something went wrong
- Before: "Something went wrong reading the players for this board. Reload the page in a minute to try again."
- After: "We could not load the players. Reload the page in a minute."
- What is wrong: The site style for errors is to say We could not, then the next step.
- Location: components/waiver-wire/waiver-board.tsx:87, /waiver-wire
- Evidence: EMPTY_COPY read-failed.
- How checked: code trace only
- Proposed fix: Replace the body.
- What the fix could break: No test contains this text (searched the .test.ts and .test.tsx files under app, components and lib). Wording only.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-44
- Category: Microcopy
- Severity: Suggestion
- Title: The reason bids are percentages takes a paragraph
- Before: "A $20 bid is a fifth of the budget in one league and a fiftieth of it in another, so a dollar amount on a page like this is only right for readers whose league happens to match it. A percentage of the season budget is right in every league. That is how the FAAB calculator works internally, and it is how every bid on this page is written."
- After: "A $20 bid is a fifth of one league's budget and a fiftieth of another's. A percentage is right in every league, so every bid here is one."
- What is wrong: The example makes the point by itself. How the calculator works inside is not useful here.
- Location: components/waiver-wire/percent-explainer.tsx:67-70 and 142-145, /waiver-wire
- Evidence: Intro and closing paragraph of the section.
- How checked: code trace only
- Proposed fix: Replace the intro. Closing paragraph: Treat a bid as a share of your full season budget, even if you have spent some. Avoid numbers ending in 0 or 5, where ties happen.
- What the fix could break: This section has an h2 with search value and may count as content. The heading stays as it is.
- Needs database change: no
- Effort: small
- Confidence: medium, the owner may see this section as content

### COPY-02-45
- Category: Microcopy
- Severity: Low
- Title: Every waiver card reads out the same long bid explanation
- Before: "of your season budget. The lower figure wins about 6 times in 10, the higher about 9 in 10, priced from the measured market for players like him."
- After: "of your season budget. The lower bid wins about 6 times in 10, the higher about 9 in 10."
- What is wrong: This hidden text is heard on every card, so a screen reader user hears it dozens of times. The last clause is method that is already in the side panel.
- Location: components/waiver-wire/player-card.tsx:126, used on the cards and the top pickup, /waiver-wire
- Evidence: bidSpoken builds the sentence; the method is at board-rail.tsx:231-239.
- How checked: code trace only
- Proposed fix: Drop the source clause when it is the general market. Keep a short version when the price comes mostly from his own claims: based mostly on his own claims.
- What the fix could break: No test contains this text (searched the .test.ts and .test.tsx files under app, components and lib). Wording only.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-46
- Category: Microcopy
- Severity: Low
- Title: Missing waiver projection shows as None
- Before: "None"
- After: "No projection"
- What is wrong: None under This week can be read as zero points. The project rule is No projection. The next tile on the top pickup says Unknown for the same reason.
- Location: components/waiver-wire/player-card.tsx:328-329; components/waiver-wire/top-pickup.tsx:186-187 and 194, /waiver-wire
- Evidence: The full meaning, None published for this week, is only in hidden text.
- How checked: code trace only
- Proposed fix: Print No projection in all three places and drop the hidden suffix.
- What the fix could break: The words are longer than None in a narrow tile, so check the wrap at 360 px.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-47
- Category: Microcopy
- Severity: Suggestion
- Title: Small waiver card phrases need decoding
- Before: "No market read yet, so no bid. / Over starter"
- After: "No bid yet: too few claims to price. / Vs a starter"
- What is wrong: No market read is our own shorthand. Over starter does not read as a comparison.
- Location: components/waiver-wire/player-card.tsx:284 and 368; components/waiver-wire/top-pickup.tsx:191; components/waiver-wire/offseason-board.tsx:104, /waiver-wire
- Evidence: player-card.tsx:368 also adds hidden text: in a week we hold a line for.
- How checked: code trace only
- Proposed fix: Replace both. Drop the hidden suffix at 368. Change Too few priced {pool} claims to Too few {pool} bids to price.
- What the fix could break: No test contains this text (searched the .test.ts and .test.tsx files under app, components and lib). Wording only.
- Needs database change: no
- Effort: small
- Confidence: medium, the reason a card has no bid was read from the label, not from the pricing code

### COPY-02-48
- Category: Microcopy
- Severity: Suggestion
- Title: Offseason notes are long
- Before: "The {season} regular season is over, and the look back at its best pickups is still being put together from our leagues. It appears here within a day."
- After: "The {season} season is over. The best pickups list appears here within a day."
- What is wrong: The reader needs to know what is coming and when.
- Location: components/waiver-wire/offseason-board.tsx:322 and 408, /waiver-wire
- Evidence: body props of the two Letterhead blocks.
- How checked: code trace only
- Proposed fix: Replace the first. Second: The wire is closed until {season+1}. These are the players {leagues} synced leagues picked up most, ranked by {scoring} after the pickup.
- What the fix could break: No test contains this text (searched the .test.ts and .test.tsx files under app, components and lib). Wording only.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-49
- Category: Microcopy
- Severity: Low
- Title: Player accuracy cards show two dashes when there is no result
- Before: "--"
- After: "No results yet"
- What is wrong: Two hyphens may be skipped or read as dash dash. The words are already there in small print below, so the reader gets a symbol and then its explanation.
- Location: components/player-profile/accuracy-stat-cards.tsx:76, 121 and 137, /players/{slug}
- Evidence: thirdValue and the two dd elements fall back to --.
- How checked: code trace only
- Proposed fix: Print the words as the figure and drop the repeated small line in the empty state. Use No games yet at 76.
- What the fix could break: The words need smaller type than the figure.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-50
- Category: Microcopy
- Severity: Suggestion
- Title: Accuracy card titles are clipped
- Before: "Pace total / Avg vs proj / vs {n} proj"
- After: "On pace for / Average vs projection / vs {n} projected"
- What is wrong: There is room for the full words, and proj is spoken as a fragment.
- Location: components/player-profile/accuracy-stat-cards.tsx:73, 92, 109 and 130; components/player-profile/projection-actual-chart.tsx:238 and 245 (act, proj), /players/{slug}
- Evidence: Labels are plain text with no fuller name.
- How checked: code trace only
- Proposed fix: Write out the words. In the chart tooltip use actual and projected.
- What the fix could break: Three cards share one row on a phone, so check the wrap.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-51
- Category: Microcopy
- Severity: Low
- Title: Missing snap share and projection show as a dash in game logs
- Before: "-"
- After: "No projection"
- What is wrong: A dash does not say what is missing, and a screen reader may say nothing. The project rule for projections is words.
- Location: components/player-profile/game-log-table.tsx:190, 200, 216 and 227; components/player-profile/projection-outlook.tsx:14 and 66, /players/{slug}
- Evidence: Each falls back to a hyphen when the value is null.
- How checked: code trace only
- Proposed fix: Use No projection for projections, No data for snap share and No opponent for the opponent. For the +/- cell use No projection too.
- What the fix could break: A wider cell in a table that already scrolls sideways.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-52
- Category: Microcopy
- Severity: Low
- Title: Defender scoring help is longer than it needs to be
- Before: "Every point figure below is worked out from the stat line under the scoring you pick. Tackle and sack values differ a lot between leagues."
- After: "Points below use the scoring you pick. Leagues score tackles and sacks differently."
- What is wrong: It is a one-line hint for four buttons. The note under next week's projection is wordy in the same way.
- Location: components/player-profile/defender-scoring.tsx:158-159 and 503-504, /players/{slug} for defenders
- Evidence: Fieldset help text, and the note shown when a scoring has unprojected parts.
- How checked: code trace only
- Proposed fix: Replace the help. Note: Leaves out bonuses, blocked kicks and games with 3 or more passes defended, which {engine} does not project.
- What the fix could break: defender-scoring.test.tsx renders this component, but neither phrase is in a test.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-53
- Category: Microcopy
- Severity: Low
- Title: Defender value note repeats the panel title
- Before: "No value source prices defensive players, so {name} has no trade value or value trend. Trades that include him are graded on the other pieces only, and say so."
- After: "No source prices defenders. Trades with {name} are graded on the other pieces only."
- What is wrong: The panel is already titled No market value. The text says it again twice.
- Location: components/player-profile/defender-tabs.tsx:116-117, title at 112, /players/{slug} for defenders
- Evidence: Panel title and body.
- How checked: code trace only
- Proposed fix: Replace the body.
- What the fix could break: No test contains this text (searched the .test.ts and .test.tsx files under app, components and lib). Wording only.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-54
- Category: Microcopy
- Severity: Low
- Title: Player page empty messages talk about our system
- Before: "No trades in our system include this player yet. / We could not resolve this player to a Sleeper id, so trades cannot be looked up."
- After: "No trades with this player in synced leagues yet. / We could not find this player on Sleeper, so there are no trades to show."
- What is wrong: In our system, on file and Sleeper id describe our database. A visitor needs to know what is missing.
- Location: components/player-profile/overview-sidebar.tsx:97 and 169; components/player-profile/trades-tab.tsx:55 and 71; components/player-profile/stats-tab.tsx:363 and 389; components/player-profile/positional-finishes.tsx:105; components/player-profile/projection-outlook.tsx:33, /players/{slug}
- Evidence: stats-tab.tsx:363 reads No statistical history on file for this player.
- How checked: code trace only
- Proposed fix: Replace the two above. Then: No market value (overview-sidebar 97); No stats for this player yet. (stats-tab 363 and 389); No finished seasons yet. (positional-finishes); No upcoming projections for this player. (projection-outlook).
- What the fix could break: No test contains this text (searched the .test.ts and .test.tsx files under app, components and lib). Wording only.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-55
- Category: Microcopy
- Severity: Low
- Title: Trade history error and grade notes are roundabout
- Before: "We could not load trades for this player right now. Please try again shortly."
- After: "We could not load this player's trades. Try again in a minute."
- What is wrong: The style is Try again without Please. The grade note Full grade unavailable for this trade (not a two-team trade) also makes the reader work out the reason.
- Location: components/player-profile/trades-tab.tsx:214, 186, 163 and 149, /players/{slug}?tab=trades
- Evidence: The error, the missing grade line, Unmatched format and FF Beacon values.
- How checked: code trace only
- Proposed fix: Replace the error. Grade: No grade: more than two teams, or No grade for this trade. Use Format not available for Unmatched format, and FF Beacon Values with a capital V for the source.
- What the fix could break: No test contains this text (searched the .test.ts and .test.tsx files under app, components and lib). Wording only.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-56
- Category: Microcopy
- Severity: Suggestion
- Title: Stats page helpers use accountant words
- Before: "Regular-season totals. PPR points shown for a consistent baseline. / Week by week, earliest to latest. Choose a season to view actuals against projection."
- After: "Regular season totals, in PPR points. / Choose a season to compare results with projections."
- What is wrong: Consistent baseline and actuals are not words most fans use.
- Location: components/player-profile/stats-tab.tsx:300, 372 and 406; components/player-profile/weekly-stats.tsx:137-139, /players/{slug}?tab=statistics
- Evidence: helper props of three panels, and the key above the game log.
- How checked: code trace only
- Proposed fix: Replace both. Line 406: Final rank at his position, by scoring. Key in weekly-stats: The small number under each stat is the difference from his projection. Green is better, red is worse.
- What the fix could break: The game log engine note at stats-tab.tsx:265 is added to the second helper and must stay.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-57
- Category: Microcopy
- Severity: Low
- Title: Market signal explanation is in chart jargon
- Before: "{source} value {n} against a {n}-day band of {low} to {high}; band position {n}%."
- After: "{source} value {n}. The usual {n}-day range is {low} to {high}, and he is {n}% of the way up it."
- What is wrong: This is the answer to Why this signal, so it should be the plain version. Band position means nothing without a finance background. The badges Building baseline and Thin market have the same problem.
- Location: components/player-profile/market-signal-badge.tsx:93-96, 43-45 and 55-56; components/player-profile/value-trend-chart.tsx:225 ({n}-day band), /players/{slug}
- Evidence: lib/market-signals/bollinger.ts:241 shows thin means the value is under a set share of the top value.
- How checked: code trace only
- Proposed fix: Replace the sentence. Use Not enough history ({n} of {n} days) for Building baseline, Value too low to judge for Thin market, and Usual range, {n} days for the chart key.
- What the fix could break: bandPct can go below 0 or above 100, so say below the range or above the range in those cases. No test contains these phrases.
- Needs database change: no
- Effort: small
- Confidence: high on the wording, medium on how the percent behaves outside the range

### COPY-02-58
- Category: Microcopy
- Severity: Suggestion
- Title: Weekly projection notes are long or clipped
- Before: "{source} has not yet projected a week this player has played this season, so there is no {source} beat rate or per-stat accuracy yet. / actual overlays as games play / TBD"
- After: "No {source} beat rate yet this season. / Results are added after each game / No opponent yet"
- What is wrong: The first takes two steps to say there is no figure yet. Overlays is a chart term, and TBD is not explained.
- Location: components/player-profile/weekly-projections.tsx:156, 163-164, 193, 213-214 and 296-297, /players/{slug}
- Evidence: The tight end notes spell out the multiplication: +{n} per reception ({n} x projected receptions).
- How checked: code trace only
- Proposed fix: Replace the three. Tight end note at 213: Includes tight end premium, +{n} per reception.
- What the fix could break: No test contains this text (searched the .test.ts and .test.tsx files under app, components and lib). Wording only.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-59
- Category: Microcopy
- Severity: Low
- Title: Season page notes explain how our data is assembled
- Before: "Scores are worked out from each game's two team-defense stat lines, so a game appears once its box score has synced, usually the morning after."
- After: "A game appears here the morning after it is played."
- What is wrong: The reader only needs to know when a game shows up. The points allowed note, the forecast source note and one empty state are long for the same reason.
- Location: components/season-pulse/team-records.tsx:107-108; components/season-pulse/defense-grid.tsx:178-180; app/season/page.tsx:376-378; app/season/weather/page.tsx:372-374, /season
- Evidence: Notes under two tables, a weather card list and the preseason panel.
- How checked: code trace only
- Proposed fix: Replace this one. Points allowed: Points allowed per game to startable players at each position. Rank 1 allows the most, so it is the easiest matchup. Not adjusted for opponents. Weather: Some of these forecasts are from MET Norway. Each card names its source.
- What the fix could break: No test contains this text (searched the .test.ts and .test.tsx files under app, components and lib). Wording only.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

### COPY-02-60
- Category: Microcopy
- Severity: Low
- Title: Season page uses line with two meanings, and Lean with none
- Before: "Every final, how the line fared and the best fantasy lines of each game."
- After: "Every final score, how the betting line did, and the top fantasy scorers in each game."
- What is wrong: The first line is a betting line and the second is a stat line. On the projection report, the Lean column is explained only in hidden text.
- Location: components/season-pulse/game-cards.tsx:300 (Top fantasy lines); app/season/page.tsx:504; app/season/[week]/page.tsx:332; components/season-pulse/projection-report.tsx:148, /season
- Evidence: The hidden caption at projection-report.tsx:138 says Lean is positive when players outscored it.
- How checked: code trace only
- Proposed fix: Replace the helper in both files, use Top fantasy scorers on the cards, and add a visible line: Lean is above zero when players beat their projections.
- What the fix could break: No test contains this text (searched the .test.ts and .test.tsx files under app, components and lib). Wording only.
- Needs database change: no
- Effort: small
- Confidence: high, the text and what it describes were both read in the code

Left alone, possibly content
- Waiver wire playbook lessons, "The short version", the comparison and processing tables, the chart summaries, and every FAQ in the area (app/waiver-wire/page.tsx, app/waiver-wire/[week]/page.tsx, app/rankings/idp/page.tsx, app/season/page.tsx:117, app/season/leaders/page.tsx:77, app/season/stats/page.tsx:85, app/season/weather/page.tsx:109). The FAQ at app/season/leaders/page.tsx:91 repeats the darker cell claim in COPY-02-05. The FAQ at app/waiver-wire/page.tsx:345 says "unowned" and "free agent finder".
- app/season/weather/page.tsx:381-449, the evidence section.
- Rankings hub "Choosing a format" and the format directory intro (app/rankings/page.tsx:182-183), the per-format intros, and the glossary note in rankings-view.tsx.
- app/rankings/community/page.tsx:260, the page intro.
- Masthead descriptions on the season pages (app/season/page.tsx:314, app/season/stats/page.tsx:186, app/season/weather/page.tsx:256, app/season/[week]/page.tsx:212-213).
- The generated player summary and game previews.

Flagged for SEO
- components/rankings/rankings-view.tsx:413 and 519 (h2), and the format h1.
- app/rankings/page.tsx:55, 59, 115, 179 and 293. app/rankings/community/page.tsx:117-119, 194, 378 and 420. app/rankings/idp/page.tsx:37-39, 269, 322 and 334.
- app/waiver-wire/page.tsx:610, 712 and 766. app/waiver-wire/[week]/page.tsx:419, 523, 563 and 577.
- components/waiver-wire/hot-claims.tsx:132, top-pickup.tsx:108, offseason-board.tsx:321 and 407, percent-explainer.tsx:64.
- components/rankings/market-movers.tsx:155 (h2 "Market movers").
- components/player-profile/trades-tab.tsx:146, panel title "Trades across the ecosystem". Ecosystem is jargon; "Trades in synced leagues" would be plainer if the owner agrees.
- app/season/page.tsx:81-83 and 311, app/season/leaders/page.tsx:44-46 and 207, app/season/stats/page.tsx:52-54 and 184, app/season/weather/page.tsx:64-68, 253 and 455, app/season/[week]/page.tsx:64-75 and 207.

Not checked
- The live site, any rendered page, how the shorter text wraps on a phone, and how any screen reader speaks these labels.
- Text stored in the database: source and format display names, news headlines, AI text.
- Share images and emails for these pages.
- Whether a player with no market value can reach the rankings table (COPY-02-11).
- Test pins were checked by searching test files for distinctive phrases from most of the Before texts. No test was run.
- lib/waiver-wire/reasons.ts, which writes the reason sentence on each waiver card, was searched but not read in full.
