Covered: helper text, labels, column titles, empty states, short errors and spoken labels in the FAAB Calculator, Beacon Breakdown (start/sit), the Free Agent Finder, and the league Lineups, Waivers and Decisions pages. Code reading only. In the Before and After lines, square brackets mark a value the page fills in, and a slash separates two pieces of text.

### COPY-04-01
- Category: Microcopy
- Severity: Medium
- Title: Value row is named FF Beacon Value whatever source is chosen
- Before: "FF Beacon Value" / "Current market value on the trusted FF Beacon scale for this format."
- After: "Market value" / "What the market says he is worth in this format."
- What is wrong: The comparison table prints the value from the reader's chosen source, but the row name is fixed to FF Beacon. A reader using another source is told the wrong source. The word "trusted" is also a claim that adds nothing.
- Location: lib/breakdown/metrics.ts:140; lib/breakdown/metrics.ts:141; app/tools/who-should-i-start/breakdown-table.tsx:135, 182. URL path: /tools/who-should-i-start
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: The same label is reused in the summary sentences and the contribution chart, so it changes there too. The FF Beacon mark on the figure still shows only when the source is FF Beacon.
- Needs database change: no
- Effort: small
- Confidence: high, the page already passes a flag for when the value is not FF Beacon's

### COPY-04-02
- Category: Microcopy
- Severity: Low
- Title: Category names are in title case and some are long
- Before: "Overall Rank", "Positional Rank", "30-Day Trend", "Recent Production", "Rest-of-Season Points", "Projected Per Game", "Next Game", "Next Matchup", "Remaining Schedule", "Beat Rate", "Week-to-Week Consistency", "Age & Long-Term Appeal", "Risk Level", "Points Added to Your Lineup", "Weeks He Starts for You", "Your Playoff Odds With Him", "Dynasty Outlook", "Redraft Outlook"
- After: "Overall rank", "Position rank", "30-day trend", "Recent production", "Rest-of-season points", "Projected per game", "Next game", "Next matchup", "Remaining schedule", "Beats projection", "Consistency", "Age and long-term appeal", "Risk level", "Points added to your lineup", "Weeks he starts", "Playoff odds with him", "Dynasty outlook", "Redraft outlook"
- What is wrong: The site uses sentence case for labels, and these do not. "Beat Rate" is called "Beats projection" on the Reliability tab, so one figure has two names on one page.
- Location: lib/breakdown/metrics.ts:153; lib/breakdown/metrics.ts:169; lib/breakdown/metrics.ts:364; lib/breakdown/metrics.ts:393; lib/breakdown/metrics.ts:501; app/tools/who-should-i-start/reliability-tab.tsx:192. URL path: /tools/who-should-i-start
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Labels also appear inside sentences in the summary cards and chart. Keep the key values unchanged. Rename the "Beat rate" tile on the player card in the same change.
- Needs database change: no
- Effort: small
- Confidence: high, labels read directly in code

### COPY-04-03
- Category: Microcopy
- Severity: Low
- Title: Beat rate explanation runs to three sentences
- Before: "How often he meets or beats his own weekly projection. Finished weeks he was projected for and sat out count against him. Weeks not yet played do not count."
- After: "How often he meets or beats his projection. A finished week he was projected for but missed counts against him."
- What is wrong: This sits in a narrow table row beside every other category. The last sentence follows from the word "finished".
- Location: lib/breakdown/metrics.ts:365. URL path: /tools/who-should-i-start
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Nothing found beyond the text.
- Needs database change: no
- Effort: small
- Confidence: high, the facts are kept

### COPY-04-04
- Category: Microcopy
- Severity: Low
- Title: Two outlook rows explain their own scoring at length
- Before: "A plain-language read blending market value with age. Shown for context; its inputs are already scored above, so it does not count twice." / "A plain-language read blending rank with recent production. Shown for context; its inputs are already scored above."
- After: "Market value and age together. Both already count above." / "Rank and recent production together. Both already count above."
- What is wrong: The row already carries a "Context only" tag that says it is not counted. The help text repeats it in technical words.
- Location: lib/breakdown/metrics.ts:537; lib/breakdown/metrics.ts:554. URL path: /tools/who-should-i-start
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Nothing found beyond the text.
- Needs database change: no
- Effort: small
- Confidence: high, the tag is in the same cell

### COPY-04-05
- Category: Microcopy
- Severity: Low
- Title: Two matchup rows mention our own defensive splits
- Before: "How generous the next opponent has been to this position, from our own defensive splits." / "Average matchup difficulty across every game left, from our own defensive splits."
- After: "How easy the next opponent has been for this position." / "How easy the opponents left have been for this position, on average."
- What is wrong: "Defensive splits" is a technical term many visitors will not know, and where the figure came from does not help them read it.
- Location: lib/breakdown/metrics.ts:320; lib/breakdown/metrics.ts:344. URL path: /tools/who-should-i-start
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Nothing found beyond the text.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-04-06
- Category: Microcopy
- Severity: Low
- Title: Lineup gain help is wordy
- Before: "What your optimal starting lineup gains each week by adding him, after cutting whoever you would cut."
- After: "Points your best lineup gains each week with him, after the cut to make room."
- What is wrong: "Optimal" and "cutting whoever you would cut" are hard to follow. The league pages say "best lineup".
- Location: lib/breakdown/metrics.ts:466. URL path: /tools/who-should-i-start
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Nothing found beyond the text.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-04-07
- Category: Microcopy
- Severity: Low
- Title: The word composite is used for a simple score
- Before: "Composite score by player", "Every player's share of the weighted average, ranked.", column "Composite", "takes [n]% of the composite for"
- After: "Overall score by player", "Every category combined, weighted for your question.", column "Score", "scores [n]% overall for"
- What is wrong: "Composite" is statistics language. It appears in the chart title, its table, the spoken summary and two summary cards, and none of them say what it means.
- Location: app/tools/who-should-i-start/beacon-edge-meter.tsx:117; app/tools/who-should-i-start/beacon-edge-meter.tsx:126; app/tools/who-should-i-start/beacon-edge-meter.tsx:68, 71; app/tools/who-should-i-start/breakdown-summary.tsx:95; app/tools/who-should-i-start/breakdown-summary.tsx:130; app/tools/who-should-i-start/edge-contribution-chart.tsx:224; app/tools/who-should-i-start/edge-contribution-chart.tsx:296. URL path: /tools/who-should-i-start
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: All places must change together. The chart title is an h4 and the section title an h3, below the level flagged for search.
- Needs database change: no
- Effort: small
- Confidence: high, the listed uses were read; search again before changing

### COPY-04-08
- Category: Microcopy
- Severity: Low
- Title: Toss-up message can be half as long
- Before: "These players grade out nearly even across every category we can measure. The edge is small enough that your roster needs should decide it."
- After: "Nearly even across the categories we measure. Let your roster needs decide."
- What is wrong: The headline above already says who leads or that nobody does. The reader needs only the next step.
- Location: app/tools/who-should-i-start/beacon-edge-meter.tsx:111. URL path: /tools/who-should-i-start
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Nothing found beyond the text.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-04-09
- Category: Microcopy
- Severity: Low
- Title: The word lens is shown without being explained
- Before: "[n]% of this lens", "toward the verdict for this lens", "Weight and contribution are for the active lens."
- After: "[n]% of the score", "of the score", "Weights match the question chosen above."
- What is wrong: "Lens" is our internal name for the choice under "What are you trying to decide?". That heading does not use the word, so these lines point at something the reader cannot find.
- Location: app/tools/who-should-i-start/edge-contribution-chart.tsx:151; app/tools/who-should-i-start/breakdown-table.tsx:110, 157; app/tools/who-should-i-start/edge-contribution-chart.tsx:228; app/tools/who-should-i-start/lens-switch.tsx:50. URL path: /tools/who-should-i-start
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: The table phrase appears twice, once for wide screens and once for phones. Change both. It is read after "Counts [n]%", so "of the score" completes the sentence.
- Needs database change: no
- Effort: small
- Confidence: high, the control's heading and help were read

### COPY-04-10
- Category: Microcopy
- Severity: Low
- Title: Reliability footnote is four sentences
- Before: "A week a player was projected for but did not play counts as a miss, not as a week that never happened. Recent seasons count for far more than old ones, because roles and offenses change year to year. Both are deliberate: they make the number lower and more honest than a raw hit rate. A week that has not been played yet counts for nothing."
- After: "A finished week he was projected for but missed counts as a miss. Recent seasons count far more than older ones. Weeks not yet played do not count."
- What is wrong: About 340 characters of small print. The reader needs the three rules, and the defense of them can go.
- Location: app/tools/who-should-i-start/reliability-tab.tsx:9, 145. URL path: /tools/who-should-i-start
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Nothing found beyond the text.
- Needs database change: no
- Effort: small
- Confidence: high, all three rules are kept

### COPY-04-11
- Category: Microcopy
- Severity: Low
- Title: Weekly marks chart description is too long
- Before: "One mark per graded game in the [season] season, placed by how far above or below projection the player finished. A tight cluster near the middle line is a player you can set and forget. The tiles above cover every season we have graded, so their game counts are higher."
- After: "One mark per graded game in the [season] season, placed by points above or below projection. Marks close to the middle line mean a steadier player. The tiles above count every season."
- What is wrong: Roughly 270 characters before the chart. The three facts fit in far fewer words.
- Location: app/tools/who-should-i-start/reliability-tab.tsx:277. URL path: /tools/who-should-i-start
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Keep the optional season clause in the code.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-04-12
- Category: Microcopy
- Severity: Low
- Title: Boom and bust chart description has a filler sentence
- Before: "Every projected week of the [season] season played so far, sorted by how the real game compared. Weeks still to come are left out. Two players with the same average can live in completely different bars."
- After: "Every projected week of the [season] season played so far, grouped by result against projection."
- What is wrong: "Played so far" already leaves out future weeks, and the last sentence is commentary.
- Location: app/tools/who-should-i-start/reliability-tab.tsx:420. URL path: /tools/who-should-i-start
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Keep the optional season clause in the code.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-04-13
- Category: Microcopy
- Severity: Low
- Title: Schedule difficulty text and its Read column are unclear
- Before: "How generous each upcoming defense has been to this position, from our own splits going back to 2020. Above 1.00 helps the player.", column "Read"
- After: "How easy each upcoming defense has been for this position since 2020. 1.00 is average, and higher helps the player.", column "Rating"
- What is wrong: "Splits" is jargon, the average is never stated, and a column headed "Read" sounds like an instruction when spoken.
- Location: app/tools/who-should-i-start/projections-tab.tsx:410; app/tools/who-should-i-start/projections-tab.tsx:421. URL path: /tools/who-should-i-start
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Nothing found beyond the text.
- Needs database change: no
- Effort: small
- Confidence: high, the spoken summary already compares with average

### COPY-04-14
- Category: Microcopy
- Severity: Low
- Title: Floor and ceiling description leads with statistics
- Before: "The band is one standard deviation either side, built from how much this player's own weekly scores actually bounce around, not a flat percentage."
- After: "The band is his usual range, from how much his own weekly scores vary (one standard deviation each way)."
- What is wrong: Many visitors do not know what a standard deviation is. Plain meaning should come first, with the exact term after it.
- Location: app/tools/who-should-i-start/projections-tab.tsx:512. URL path: /tools/who-should-i-start
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Nothing found beyond the text.
- Needs database change: no
- Effort: small
- Confidence: high, the exact term is kept

### COPY-04-15
- Category: Microcopy
- Severity: Low
- Title: Projections footnote is over 300 characters
- Before: "Projections start from [source]'s weekly numbers and are then adjusted by our own model for how generous each opponent has been to the position, how reliably the player has hit the projection, how often the player has been available, and any current injury designation. This is the same model behind Power Pulse and the FAAB calculator."
- After: "[source] weekly projections, adjusted for opponent, past accuracy, availability and injuries. Power Pulse and the FAAB Calculator use the same model."
- What is wrong: A long sentence in small text at the foot of the tab. The four adjustments can be named in a few words.
- Location: app/tools/who-should-i-start/projections-tab.tsx:110. URL path: /tools/who-should-i-start
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Nothing found beyond the text.
- Needs database change: no
- Effort: small
- Confidence: high, every adjustment is still named

### COPY-04-16
- Category: Microcopy
- Severity: Low
- Title: No projections message explains the publishing process
- Before: "We hold no weekly projections for any of these players right now. [source] publishes them once the season slate is set, so this tab fills in ahead of week 1 and stays current all year."
- After: "No weekly projections for these players right now. [source] publishes them before week 1."
- What is wrong: "We hold" and "season slate" are insider phrases. The reader needs to know what is missing and when it comes.
- Location: app/tools/who-should-i-start/projections-tab.tsx:87. URL path: /tools/who-should-i-start
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Nothing found beyond the text.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-04-17
- Category: Microcopy
- Severity: Low
- Title: Lineup tab footnote describes the calculation step by step
- Before: "Nothing here is written to your league. We build your best possible lineup for every remaining week without the player, build it again with that player, and take the difference. It is the same calculation the FAAB calculator prices a bid from."
- After: "This changes nothing in your league. We compare your best lineup each week with and without the player, as the FAAB Calculator does."
- What is wrong: "Written to your league" sounds like computer language, and the method can be said once.
- Location: app/tools/who-should-i-start/league-tab.tsx:104. URL path: /tools/who-should-i-start
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Keep the "your" or "this" switch for a looked-up team.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-04-18
- Category: Microcopy
- Severity: Low
- Title: Depth player note is long and repeats itself
- Before: "This player never cracks your starting lineup in a remaining week. That makes this player depth, not an upgrade."
- After: "Does not start for your team in any week left. Depth only."
- What is wrong: It says "this player" twice inside a card already headed with his name.
- Location: app/tools/who-should-i-start/league-tab.tsx:282. URL path: /tools/who-should-i-start
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Use the existing team word so a looked-up team still reads correctly.
- Needs database change: no
- Effort: small
- Confidence: high, the name is the card's own label

### COPY-04-19
- Category: Microcopy
- Severity: Low
- Title: League connection prompt can be one short sentence
- Before: "Connect a Sleeper league and we will score every player under your league's own rules, then work out how many points each one really adds to your starting lineup."
- After: "Connect a Sleeper league to use its scoring and see the points each player adds to your lineup."
- What is wrong: About 160 characters in very small text, for a prompt that only has to say what connecting gets you.
- Location: app/tools/who-should-i-start/league-panel.tsx:661. URL path: /tools/who-should-i-start
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Nothing found beyond the text.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-04-20
- Category: Microcopy
- Severity: Low
- Title: Message about mixing offense and defense is very long
- Before: "[names] was left off: the first player added is a defensive player, so this board compares defensive players, and they are scored on a different system from offensive players. Compare them on a board of their own."
- After: "[names] was left off. This board started with a defensive player, so it compares defensive players only. Compare offensive players on a separate board."
- What is wrong: The code calls this an alert, and it is one long sentence. The last "them" could mean either group.
- Location: app/tools/who-should-i-start/start-sit-board.tsx:429; app/tools/who-should-i-start/start-sit-board.tsx:430. URL path: /tools/who-should-i-start
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Apply the mirrored wording to the offensive version.
- Needs database change: no
- Effort: small
- Confidence: high, both versions were read

### COPY-04-21
- Category: Microcopy
- Severity: Low
- Title: Defensive scoring note is hard to follow
- Before: "Defensive players are scored here under the [scoring], not under your format, so a league with its own IDP scoring will see different totals. The comparison tabs and the league view cover offensive players only."
- After: "Defensive players here use the [scoring]. A league with its own scoring for defensive players will get different totals. The comparison tabs and league view cover offense only."
- What is wrong: One sentence carries three ideas, and it uses "IDP" without saying what it is.
- Location: app/tools/who-should-i-start/page.tsx:1099; app/tools/who-should-i-start/page.tsx:1094. URL path: /tools/who-should-i-start
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: The shorter note for a connected league sits just above and should match.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-04-22
- Category: Microcopy
- Severity: Low
- Title: Market tiles show a bare hyphen when a figure is missing
- Before: "-"
- After: "No ADP", "Not ranked", "No 30-day range", "No 90-day change"
- What is wrong: A lone hyphen may not be spoken by a screen reader, so the label is heard with no answer. The project rule is to say a missing value in words.
- Location: app/tools/who-should-i-start/market-tab.tsx:157; app/tools/who-should-i-start/market-tab.tsx:162; app/tools/who-should-i-start/market-tab.tsx:170; app/tools/who-should-i-start/market-tab.tsx:179. URL path: /tools/who-should-i-start
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: The words are wider than a hyphen, so check the two-column tiles at phone width and use the existing small text option.
- Needs database change: no
- Effort: small
- Confidence: high, all four fallbacks were read

### COPY-04-23
- Category: Microcopy
- Severity: Low
- Title: Player card shows two dashes beside hidden words
- Before: "--" with hidden text "No market value on file" / "No overall rank on file"
- After: "No market value" / "Not ranked"
- What is wrong: People who can see get two dashes with no reason, while screen reader users get the words. One visible phrase serves both.
- Location: app/tools/who-should-i-start/start-sit-card.tsx:497; app/tools/who-should-i-start/start-sit-card.tsx:507. URL path: /tools/who-should-i-start
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Remove the dashes and the hidden copy so it is one text node. The tile uses larger figure type, so set the words smaller.
- Needs database change: no
- Effort: small
- Confidence: high, both branches were read

### COPY-04-24
- Category: Microcopy
- Severity: Low
- Title: Real trades notes are longer than needed
- Before: "Actual deals from leagues synced through League Pulse. What people paid, not what a calculator says they should have." / "None of these players have turned up in a trade in any league we have synced. This fills in as more leagues run through League Pulse."
- After: "Deals made in leagues synced to FF Beacon." / "No trades for these players yet in the leagues synced to FF Beacon."
- What is wrong: The heading already says "Real trades". The comparison with a calculator adds a second sentence without new facts.
- Location: app/tools/who-should-i-start/market-tab.tsx:478; app/tools/who-should-i-start/market-tab.tsx:460. URL path: /tools/who-should-i-start
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Nothing found beyond the text.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-04-25
- Category: Microcopy
- Severity: Low
- Title: League type help is long and uses two names
- Before: "A chopped or guillotine league eliminates the lowest score every week, which changes what a claim is worth and what it costs."
- After: "A chopped (guillotine) league drops the lowest score every week, which changes what a claim costs."
- What is wrong: "What it is worth and what it costs" says nearly the same thing twice. The glossary form gives the second name once in brackets.
- Location: app/tools/faab/faab-form.tsx:332. URL path: /tools/faab
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Nothing found beyond the text.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-04-26
- Category: Microcopy
- Severity: Low
- Title: Superflex help uses the term it is explaining
- Before: "Superflex prices quarterbacks against a superflex replacement level, where the second starter is scarce."
- After: "Superflex leagues can start a second quarterback, so quarterbacks are harder to replace."
- What is wrong: A first-time visitor cannot learn what superflex means from this. "Replacement level" is also unexplained.
- Location: app/tools/faab/faab-form.tsx:343. URL path: /tools/faab
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Nothing found beyond the text.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-04-27
- Category: Microcopy
- Severity: Low
- Title: Starting budget help can be shorter
- Before: "What everyone started the season with. Every price we quote is a share of this, so 12% is 12 of 100 and 120 of 1,000."
- After: "What every team started with. Prices are a share of this: 12% is 12 of 100, or 120 of 1,000."
- What is wrong: The example is useful. The words around it can be fewer.
- Location: app/tools/faab/faab-form.tsx:423. URL path: /tools/faab
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Nothing found beyond the text.
- Needs database change: no
- Effort: small
- Confidence: high, the example is kept

### COPY-04-28
- Category: Microcopy
- Severity: Low
- Title: Competition help is hard to parse when read aloud
- Before: "The single biggest thing that decides what a claim costs. Let us guess reads it off how big an upgrade he is."
- After: "This moves the price most. "Let us guess" goes by how big an upgrade he is."
- What is wrong: "Let us guess reads it off" runs an option name into a sentence with no quotes, so it sounds like a grammar mistake.
- Location: app/tools/faab/faab-form.tsx:443. URL path: /tools/faab
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: In code the text sits in a double-quoted property, so the inner quotes need a brace and template string.
- Needs database change: no
- Effort: small
- Confidence: high, the option name was confirmed in manual-setup.ts

### COPY-04-29
- Category: Microcopy
- Severity: Low
- Title: Need help talks about modes
- Before: "Manual mode only. With a league connected we read your need from your roster."
- After: "Connect a league and we read this from your roster."
- What is wrong: "Manual mode" is our name for this form. The reader is already on it and only needs the shortcut.
- Location: app/tools/faab/faab-form.tsx:462. URL path: /tools/faab
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Nothing found beyond the text.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-04-30
- Category: Microcopy
- Severity: Low
- Title: Danger help explains why we ask and leaves out what to answer
- Before: "There is no opponent in a chopped league, so this is the only way to say how close you are to the bottom."
- After: "How close you are to the lowest score this week."
- What is wrong: The field needs one plain instruction. The reason we need it does not help someone choose.
- Location: app/tools/faab/faab-form.tsx:541. URL path: /tools/faab and /tools/faab/guillotine
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Nothing found beyond the text.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-04-31
- Category: Microcopy
- Severity: Low
- Title: Source chips show a hyphen when the source name is missing
- Before: "-"
- After: "Source not available"
- What is wrong: "Rankings -" gives a reader nothing, and a screen reader may say only the label. The glossary already sets the wording.
- Location: app/tools/faab/faab-form.tsx:829; app/tools/faab/faab-form.tsx:837; app/tools/faab/faab-form.tsx:921; app/tools/who-should-i-start/start-sit-picker.tsx:181. URL path: /tools/faab and /tools/who-should-i-start
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: In the player card the text follows the word "via", so drop that line there when the name is missing.
- Needs database change: no
- Effort: small
- Confidence: high, the fallbacks were read; how often they show was not tested

### COPY-04-32
- Category: Microcopy
- Severity: Low
- Title: Good value and make sure help is written loosely
- Before: "Good value is the cheapest bid that usually wins him. Make sure I win pays up to end the argument."
- After: ""Good value" is the cheapest bid that usually wins him. "Make sure I win" bids more for a better chance."
- What is wrong: "Pays up to end the argument" is a figure of speech, and the option names run into the sentence.
- Location: components/faab/goal-toggle.tsx:51. URL path: /tools/faab and /leagues/[id]/waivers
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Nothing found beyond the text.
- Needs database change: no
- Effort: small
- Confidence: high, option names were confirmed in bid-view.ts

### COPY-04-33
- Category: Microcopy
- Severity: Low
- Title: Free agent field help says players are owned
- Before: "[n] free agents, in the positions this league starts ([list]). [m] ranked players are already owned."
- After: "[n] free agents at the positions this league starts ([list]). [m] ranked players are rostered."
- What is wrong: The site's word is "rostered", and the glossary avoids talking about owning a person. This line is the help text for the search field.
- Location: app/tools/faab/league-panel.tsx:949; components/faab/waivers-free-agent-field.tsx:82; components/faab/waivers-panel.test.tsx:147. URL path: /tools/faab and /leagues/[id]/waivers
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: components/faab/waivers-panel.test.tsx pins this exact sentence, so the test text must change with it. Both components must match.
- Needs database change: no
- Effort: small
- Confidence: high, the pinned test was found

### COPY-04-34
- Category: Microcopy
- Severity: Low
- Title: Note about unread need is awkward
- Before: "No starters out. We read your need off your lineup rather than asking for it."
- After: "No starters out. We read your need from your lineup."
- What is wrong: "Rather than asking for it" describes our design. The reader only needs to know where the need came from.
- Location: app/tools/faab/league-panel.tsx:1022; components/faab/waivers-panel.tsx:335. URL path: /tools/faab and /leagues/[id]/waivers
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: The FAAB version switches words for a looked-up team. Keep that switch.
- Needs database change: no
- Effort: small
- Confidence: high, both copies were read

### COPY-04-35
- Category: Microcopy
- Severity: Low
- Title: Unchecked leagues note explains server load
- Before: "[n] more leagues unchecked. Pricing is heavy, so we cap how many run at once. Do those one at a time above."
- After: "[n] more leagues not checked. We limit how many run at once, so check those one at a time above."
- What is wrong: "Pricing is heavy" is our problem and tells the visitor nothing useful.
- Location: app/tools/faab/league-panel.tsx:1125. URL path: /tools/faab
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Nothing found beyond the text.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-04-36
- Category: Microcopy
- Severity: Low
- Title: Shortlist caution is a long list of examples
- Before: "A shortlist, not advice. We only see projected points and market value, so we miss what you know: a backup who just became the starter, a rookie you like, a name someone has asked you about in a trade. Check before you cut."
- After: "This uses projected points and market value only. It cannot see news or trade talks, so check before you cut."
- What is wrong: About 220 characters under the drop list. The caution matters, and it can be said in two short sentences.
- Location: components/faab/drop-options.tsx:112. URL path: /tools/faab and /leagues/[id]/waivers
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Nothing found beyond the text.
- Needs database change: no
- Effort: small
- Confidence: high, the limits and the warning are kept

### COPY-04-37
- Category: Microcopy
- Severity: Low
- Title: Figure tiles use expected wins and an unclear label
- Before: "Wins added: +[n] expected wins" / "Startable at"
- After: "Wins added: +[n]" / "Starter cutoff"
- What is wrong: The hidden words "expected wins" repeat the label in a term the glossary replaces. "Startable at #24" does not say what #24 is to someone who can see, because the explanation is hidden text.
- Location: components/faab/impact-grid.tsx:42; components/faab/impact-grid.tsx:70. URL path: /tools/faab
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Keep the hidden explanation on the cutoff tile. Showing it to everyone would be better if the tile has room.
- Needs database change: no
- Effort: small
- Confidence: medium, the new cutoff label is a judgment call

### COPY-04-38
- Category: Microcopy
- Severity: Low
- Title: Survival rows are wordy
- Before: "Others who would do the same job", "[n] free agents at his position project nearly as well, so a rival who loses this one has somewhere else to spend.", "You hold [n]% of it, the 3rd biggest pile."
- After: "Similar free agents", "[n] at his position project nearly as well, so rivals have other options.", "You hold [n]% of it, ranked 3rd."
- What is wrong: The row name is nearly a sentence, and "pile" is slang for a budget.
- Location: components/faab/chopped-card.tsx:50; components/faab/chopped-card.tsx:54; components/faab/chopped-card.tsx:43. URL path: /tools/faab
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Keep the singular and plural handling.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-04-39
- Category: Microcopy
- Severity: Low
- Title: Danger rank is explained backwards
- Before: "You are ranked [n] for danger this week, where 1 is the team most likely to go."
- After: "Danger rank this week: [n] (1 is most at risk)."
- What is wrong: The sentence makes the reader hold the number until the scale is explained.
- Location: components/faab/chopped-card.tsx:27. URL path: /tools/faab
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: The current sentence also says whose team it is. The neighboring rows still do, so nothing is lost.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-04-40
- Category: Microcopy
- Severity: Low
- Title: Player signals end with sayings
- Before: "A new role is what you are actually paying for.", "Points you cannot start are points you did not buy.", "That is the shape of the add, not a knock on him.", "on ~[n] touches a game"
- After: "(remove the three sentences)", "on about [n] touches a game"
- What is wrong: Each signal already gives the fact first. The sayings add length, and "~" may be skipped or read as "tilde".
- Location: lib/faab/signals.ts:208; lib/faab/signals.ts:140; lib/faab/signals.ts:167. URL path: /tools/faab and /leagues/[id]/waivers
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Nothing found beyond the text.
- Needs database change: no
- Effort: small
- Confidence: high, the facts stay in the first sentences

### COPY-04-41
- Category: Microcopy
- Severity: Low
- Title: Messages for a missing price are long
- Before: "We could not read a market price for this situation, so there is no chance-to-win figure here." / "No weekly projections are published for this defender right now, and no value source ranks defenders, so there is no bid to show." / "No weekly projections for this player right now, so this is priced on ranking and market value, and there is no chance-to-win figure."
- After: "No market price for this situation, so we cannot show a chance to win." / "No projections or market value for this defender, so there is no bid to show." / "No projections for this player, so this uses ranking and market value. We cannot show a chance to win."
- What is wrong: "Chance-to-win figure" is a clumsy form of "chance to win", which the bid itself uses.
- Location: app/tools/faab/manual-result.tsx:317; app/tools/faab/manual-result.tsx:501; app/tools/faab/manual-result.tsx:548. URL path: /tools/faab
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Nothing found beyond the text.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-04-42
- Category: Microcopy
- Severity: Low
- Title: Error messages open with Something went wrong
- Before: "Something went wrong reading that league's rosters.", "Something went wrong pricing that bid. Try again.", "Something went wrong reading that player.", "Something went wrong reading the market."
- After: "We could not read that league's rosters. Try again.", "We could not price that bid. Try again.", "We could not read that player. Try again.", "We could not read the market. Try again."
- What is wrong: The glossary rule is to say what failed and what to do next. Three of these give no next step.
- Location: app/actions/waivers.ts:199; app/actions/waivers.ts:237; app/tools/faab/actions.ts:165; app/tools/faab/actions.ts:257; app/tools/faab/actions.ts:419; app/tools/faab/actions.ts:805; app/tools/faab/actions.ts:896; app/tools/faab/manual-result.tsx:115; components/faab/waivers-panel.tsx:181; app/tools/who-should-i-start/league-panel.tsx:225, 352. URL path: /tools/faab, /leagues/[id]/waivers and /tools/who-should-i-start
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: No test was found that pins these. A test in lib/breakdown pins a similar but separate message, so leave that one alone.
- Needs database change: no
- Effort: small
- Confidence: high, each string was found by search

### COPY-04-43
- Category: Microcopy
- Severity: Low
- Title: Unknown format is a technical error
- Before: "Unknown format"
- After: "We do not have that scoring format. Pick another one."
- What is wrong: Two words with no explanation and no next step.
- Location: app/tools/faab/actions.ts:356. URL path: /tools/faab
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Nothing found beyond the text.
- Needs database change: no
- Effort: small
- Confidence: medium, whether a visitor can reach it was not tested

### COPY-04-44
- Category: Microcopy
- Severity: Low
- Title: Sync notice uses database wording
- Before: "The other [n] ones have no rosters stored, so this cannot say who is on them." / "Every league you are in can be answered."
- After: "We have no rosters yet for the other [n]." / "All your leagues are covered."
- What is wrong: "Rosters stored" and "can be answered" describe our system. The new lines say what is and is not searched.
- Location: components/free-agent-finder-panel.tsx:315; components/free-agent-finder-panel.tsx:324; components/free-agent-finder-panel.tsx:322. URL path: /tools/free-agent-finder
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: components/free-agent-finder-panel-lookup.test.tsx checks that a looked-up person's page never says "your leagues", so the looked-up version must say "All leagues of [username] are covered."
- Needs database change: no
- Effort: small
- Confidence: high, the test was found

### COPY-04-45
- Category: Microcopy
- Severity: Low
- Title: Failed roster read tells people to close a panel
- Before: "We could not read your rosters just now, so there is no answer to give. Close this and open it again, and if it keeps happening the leagues probably need a sync."
- After: "We could not read your rosters. Search again. If it still fails, sync your leagues."
- What is wrong: The same text shows on the tool's own page, where there is nothing to close. The advice there cannot be followed.
- Location: components/free-agent-finder-panel.tsx:652; components/free-agent-finder-panel.tsx:651. URL path: /tools/free-agent-finder
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Keep the "those" or "your" switch for a looked-up person.
- Needs database change: no
- Effort: small
- Confidence: high, the component takes a placement for a panel or its own page

### COPY-04-46
- Category: Microcopy
- Severity: Low
- Title: Finder field help repeats the notice above it
- Before: "Type at least [n] characters, then pick a player from the list to check him against every synced league."
- After: "Type at least [n] characters, then pick a player."
- What is wrong: The notice above the field already says it searches synced leagues, so the help text does not need to.
- Location: components/free-agent-finder-panel.tsx:506. URL path: /tools/free-agent-finder
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Nothing found beyond the text.
- Needs database change: no
- Effort: small
- Confidence: high, the notice was read

### COPY-04-47
- Category: Microcopy
- Severity: Low
- Title: Unsearched leagues line has a needless second sentence
- Before: "[n] more leagues could not be searched, because we hold no rosters for them yet. [player] may or may not be available there."
- After: "[n] more leagues not searched. We have no rosters for them yet."
- What is wrong: If a league was not searched, the reader already knows the answer there is unknown.
- Location: components/free-agent-finder-panel.tsx:763; components/free-agent-finder-panel.tsx:764. URL path: /tools/free-agent-finder
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Nothing found beyond the text.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-04-48
- Category: Microcopy
- Severity: Low
- Title: Sign-in and username steps explain too much
- Before: "The finder checks the leagues tied to your Sleeper username, so it needs an account to know which ones are yours. It is free, and you only set it up once." / "The finder searches the leagues tied to a Sleeper username. Look one up, or save your own and the search box is here every time you visit."
- After: "A free account saves your Sleeper username, so we know which leagues to search." / "Look up a Sleeper username, or save yours so the search is ready next time."
- What is wrong: These stand between a visitor and the tool, and each takes two sentences to ask for one thing.
- Location: app/tools/free-agent-finder/page.tsx:516; app/tools/free-agent-finder/page.tsx:552. URL path: /tools/free-agent-finder
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: No test was found that pins these sentences. The h2 headings above them do not change.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-04-49
- Category: Microcopy
- Severity: Low
- Title: Result guide uses IR and unclear wording
- Before: "whether he is starting, benched, on IR or on a taxi squad." / "We hold no rosters for that league yet. It is counted in a line under the list rather than called a yes."
- After: "whether he is starting, benched, on injured reserve or on a taxi squad." / "We have no rosters for that league yet. These are counted under the list."
- What is wrong: "IR" is a slot code and should be spelled out in a sentence. "Rather than called a yes" is hard to follow.
- Location: app/tools/free-agent-finder/page.tsx:578; app/tools/free-agent-finder/page.tsx:584. URL path: /tools/free-agent-finder
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Nothing found beyond the text.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-04-50
- Category: Microcopy
- Severity: Low
- Title: Sleeper confirmation message is long
- Before: "We could not confirm "[username]" with Sleeper just now. If you have changed your Sleeper username, save the new one under Change my Sleeper account. If not, Sleeper may be slow, so reload the page in a minute."
- After: "We could not confirm "[username]" with Sleeper. If you changed your username, save the new one under Change my Sleeper account. If not, reload in a minute."
- What is wrong: It is a message a person must act on, and the two actions are buried.
- Location: app/tools/free-agent-finder/page.tsx:318. URL path: /tools/free-agent-finder
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: The same wording is pinned by tests for two other pages (app/my-beacon/sleeper-leagues/page.test.tsx and components/cockpit/cockpit-leagues.test.tsx). Changing only this page passes them but leaves the pages different, so change all of them together.
- Needs database change: no
- Effort: small
- Confidence: high, both actions are kept

### COPY-04-51
- Category: Microcopy
- Severity: Medium
- Title: Unsynced league message shows database language
- Before: "We hold no league row for this id yet."
- After: "We have not synced this league yet."
- What is wrong: "League row" and "id" mean nothing to a visitor who has just reached a dead end.
- Location: app/leagues/[league_id]/lineups/page.tsx:466. URL path: /leagues/[id]/lineups
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Nothing found beyond the text.
- Needs database change: no
- Effort: small
- Confidence: high, the string is printed directly

### COPY-04-52
- Category: Microcopy
- Severity: Low
- Title: Season over notice on Lineups is about 270 characters
- Before: "Lineups is about one week: who to start before the games, and what the week cost you after them. There is no next week to set, and every week that was played has already been graded, which is what the Decisions page is for. It comes back when the next season starts."
- After: "There is no week left to set. Decisions has every week graded. Lineups comes back when next season starts."
- What is wrong: A visitor in the offseason needs three facts: nothing to set, where the grades are and when it returns.
- Location: app/leagues/[league_id]/lineups/page.tsx:263. URL path: /leagues/[id]/lineups
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Nothing found beyond the text.
- Needs database change: no
- Effort: small
- Confidence: high, all three facts are kept

### COPY-04-53
- Category: Microcopy
- Severity: Low
- Title: Lineup helpers say tap and repeat each other
- Before: "Tap a player for the full breakdown, or his slot button to try a change." / "The slot button beside each starter opens a what-if: swap him for anyone on your bench and see what it does to your points, your chance of winning and the gap to your best lineup."
- After: "Open a player for the full breakdown." / "Use a starter's slot button to try a bench player and see your points, win chance and gap to your best lineup."
- What is wrong: "Tap" leaves out keyboard and screen reader users. The slot button is explained twice, close together.
- Location: app/leagues/[league_id]/lineups/page.tsx:566; components/league-lineups/lineup-board.tsx:317. URL path: /leagues/[id]/lineups
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: The second line shows only when a swap can be tried. The first shows on other upcoming weeks too, so it is safer without the slot button.
- Needs database change: no
- Effort: small
- Confidence: high, both lines and their conditions were read

### COPY-04-54
- Category: Microcopy
- Severity: Low
- Title: Three lineup column titles have no full name
- Before: "Proj", "Game", "Beats proj"
- After: "Proj" (full name "Projected points"), "Team pts" (full name "Points expected from his NFL team"), "Beats proj" (full name "How often he beats his projection")"
- What is wrong: "Game" holds the points expected from the player's NFL team, which the title does not say. The other two are shortened with no full term in the header.
- Location: components/league-lineups/lineup-board.tsx:352; components/league-lineups/lineup-board.tsx:360; components/league-lineups/lineup-board.tsx:363. URL path: /leagues/[id]/lineups
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Mark the short text hidden from screen readers and add the full term as hidden text in the same header cell, as components/league-war/war-player-table.tsx does. The headers carry ids that the rows use, so keep the ids.
- Needs database change: no
- Effort: small
- Confidence: high, the headers and cell contents were read

### COPY-04-55
- Category: Microcopy
- Severity: Low
- Title: Season chart footnote is about 370 characters
- Before: "A past week's projection is rebuilt from the number published for that week, adjusted with today's opponent and reliability figures rather than the ones in force at the time, and resolved to one engine across the whole season rather than week by week. It is a fair read on whether the model was about right, not a snapshot of what this page showed that Sunday."
- After: "Past projections are rebuilt from that week's published numbers with today's opponent and reliability figures, so they may differ from what this page showed then."
- What is wrong: It has phrases like "resolved to one engine". The one fact that matters is that old figures may differ.
- Location: components/league-lineups/season-charts.tsx:391. URL path: /leagues/[id]/lineups
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Nothing found beyond the text.
- Needs database change: no
- Effort: small
- Confidence: high, the caveat is kept

### COPY-04-56
- Category: Microcopy
- Severity: Low
- Title: Efficiency message mentions a ledger being rebuilt
- Before: "Per-week efficiency fills in once this league's ledger has been rebuilt, which happens on your next visit to the Decisions page."
- After: "Not worked out yet. Open the Decisions page once and this fills in."
- What is wrong: "Ledger" is an internal name, and the thing the reader should do comes last.
- Location: components/league-lineups/season-charts.tsx:161. URL path: /leagues/[id]/lineups
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Nothing found beyond the text.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-04-57
- Category: Microcopy
- Severity: Low
- Title: Small swap message reads badly
- Before: "Your lineup is as good as it matters. The best swap left is worth [n] points, which is inside the model's own margin. Not worth changing a lineup over."
- After: "Your lineup is close to its best. The best swap left adds [n] points, too few to matter."
- What is wrong: "As good as it matters" is not a clear phrase, and "inside the model's own margin" is technical.
- Location: components/league-lineups/optimizer-panel.tsx:112; components/league-lineups/optimizer-panel.tsx:116. URL path: /leagues/[id]/lineups
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Keep the singular "point" handling.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-04-58
- Category: Microcopy
- Severity: Low
- Title: Where the numbers come from can be much shorter
- Before: "It measures the position, not what he is worth to your team, so a high number beside a player you already have covered is not a reason to trade for another." / "Read from the same model the Decisions page uses, so a figure here and the same figure there are one number rather than two that happen to agree."
- After: "It measures the position, so a high number is not a reason to add one you do not need." / "The same figures as the Decisions page."
- What is wrong: This is small print with long sentences. The second one defends our design when the reader only needs to know the pages match.
- Location: app/leagues/[league_id]/lineups/page.tsx:824; app/leagues/[league_id]/lineups/page.tsx:843. URL path: /leagues/[id]/lineups
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Nothing found beyond the text.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-04-59
- Category: Microcopy
- Severity: Low
- Title: Free agent and cut notes are wordy
- Before: "This search is busy right now. Wait a minute and reload, and it will fill back in. Everything else on this page is unaffected." / "This is a list, not advice. It sees projected points and market value, and it cannot see a handcuff whose stock just moved or a player already inside a trade."
- After: "This search is busy. Reload in a minute." / "This uses projected points and market value only. It cannot see news or trade talks, so check before you cut."
- What is wrong: "Handcuff" and "stock" are slang a newer player may not know. The second note should match the one on the FAAB Calculator.
- Location: components/league-lineups/roster-moves.tsx:84; components/league-lineups/roster-moves.tsx:238. URL path: /leagues/[id]/lineups
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: Change together with the FAAB shortlist caution so both read the same.
- Needs database change: no
- Effort: small
- Confidence: high, wording only

### COPY-04-60
- Category: Microcopy
- Severity: Low
- Title: Decisions buttons and table caption use an internal name
- Before: "Open the decision ledger for [team]", "Show the decision ledger for [team]", "Hide the decision ledger for [team]", "Activate the details button at the end of a row, or the team name on a narrow screen, to open a full ledger."
- After: "Open decisions for [team]", "Show decisions for [team]", "Hide decisions for [team]", "Use a row's details button, or the team name on a narrow screen, for the full season."
- What is wrong: "Ledger" is a code name for this page and is in the spoken name of a button on every team's row. The caption also lists every column, though the column headers already name them.
- Location: components/manager-ledger/ledger-table.tsx:233; components/manager-ledger/ledger-table.tsx:303; components/manager-ledger/ledger-table.tsx:304; components/manager-ledger/ledger-table.tsx:153; components/manager-ledger/ledger-table.tsx:352. URL path: /leagues/[id]/decisions
- Evidence: The current text is in the code at the lines above.
- How checked: code trace only
- Proposed fix: Replace the Before text with the After text.
- What the fix could break: The dialog name and a hidden heading use the same phrase, so change all of them. No test was found that pins them.
- Needs database change: no
- Effort: small
- Confidence: high, the listed uses were read

## Flagged for SEO

Headings, titles and descriptions. No change proposed.
- app/tools/faab/page.tsx:123: page heading and its description
- app/tools/faab/page.tsx:30: search description
- app/tools/faab/guillotine/page.tsx:128: page heading and its description
- app/tools/faab/league-panel.tsx:746: h2
- app/tools/faab/faab-form.tsx:288: h2
- app/tools/who-should-i-start/page-helpers.ts:45: page heading. It writes "Start/Sit" where the menu writes "Start / Sit"
- app/tools/who-should-i-start/page.tsx:546: masthead description
- app/tools/free-agent-finder/page.tsx:296: masthead description. It says "unowned" where the glossary prefers "available"
- app/tools/free-agent-finder/page.tsx:90: search description, same word
- app/tools/free-agent-finder/page.tsx:593: h2
- app/tools/free-agent-finder/page.tsx:549: h2
- app/leagues/[league_id]/lineups/page.tsx:290: h2 "Lineups"
- app/leagues/[league_id]/decisions/page.tsx:249: h2
- components/manager-ledger/ledger-empty.tsx:201: h2

## Left alone, possibly content

- app/tools/free-agent-finder/page.tsx:414: 423 characters, the second longest in the glossary, but it introduces the written explainer. The question and answer list on this page was left too
- app/tools/faab/dynasty-section.tsx:114: the whole dynasty section reads as an article
- app/tools/faab/market-stats.tsx:268: the market section and its tables
- app/tools/faab/written-sections.tsx, app/tools/faab/guillotine/written-sections.tsx and app/tools/who-should-i-start/written-sections.tsx: written explainer sections, not reviewed
- app/tools/who-should-i-start/toughest-calls.tsx:140: this week's calls section
- lib/start-sit/copy.ts:31: question and answer list
- components/manager-ledger/how-it-works.tsx:35: method explainer
- app/leagues/[league_id]/decisions/page.tsx:252: page introduction

## Not checked

- The live site, any rendered page, layout at phone width, and how a screen reader speaks these labels.
- Text stored in the database. The FAAB notice "Priced against your real roster" and other FAAB notes come from stored settings, and lib/faab/default-settings.ts holds only the fallback. The live wording was not read.
- Signal Guide help text for these pages, share images, emails and admin pages.
- The site-wide Waiver Wire page and the FAAB guides, which are outside this area.
- Shared parts used on these pages but owned elsewhere: the Sleeper username form, the league bar, the player detail dialog and the league masthead.
- Most files were read through a text search that pulls out visible wording, with the surrounding code opened for the passages reported. A string built in an unusual way could have been missed.
- Whether each error, empty state and missing-value fallback can be reached by a real visitor.
- Tests were searched for the exact strings. None were run.
