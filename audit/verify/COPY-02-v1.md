Verdicts on audit/findings-raw/COPY-02.md, verifier 1. All 60 findings checked by reading the code. "Test search" means a search of the .ts and .tsx files under app, components and lib for the quoted phrases, plus a list of the test files that name these components.

### COPY-02-01
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes
- Reason: app/rankings/page.tsx:135 promises "the seven-day move beside each one". components/rankings-table.tsx:39-45 says no 7-day field reaches the table at all, and its columns are Rank 30d and Value 30d. The week survives only as a top-five list in the Market movers panel.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-02-02
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: rankings-view.tsx:491-497 says the top player "is ringed". TierCell (rankings-table.tsx:586-606) draws ss-tag-ink, a filled tag, and no ring exists. Lowered because a screen reader already hears "top of the tier" on that cell, so only the visual cue is misdescribed.
- Fix check: safe as proposed. No test pins it. The FAQ in lib/rankings/faq.ts still explains tiers in full.
- Duplicate of: none

### COPY-02-03
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes
- Reason: game-log-table.tsx:162-184 and stats-tab.tsx:308-324 print bare labels with no aria-label or hidden text. The Th helper in defender-scoring.tsx:246-259 does set aria-label, so the defender table is better served than the offense one.
- Fix check: safe as proposed. defender-scoring.test.tsx:94 maps only the label field, so an added name field passes. Use the name in both tables, since both read statColumns.
- Duplicate of: none

### COPY-02-04
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: the sort button prints only col.label (line 351) and nothing on the header spells it out. Lowered because the Gap, Rank 30d, Value 30d and Tier cells already carry hidden words such as "places gained over the last 30 days", and the caption covers several columns.
- Fix check: safe with this change: visible text followed by the full term would read as "Overall, overall rank" and "Pos, position". Follow the glossary pattern (visible short text aria-hidden, full term in hidden text) or word the hidden part so it does not repeat. The full term must still contain the visible words for voice control. "Overall {n}" at line 389 sits in a 56 px wide cell, so check the wrap.
- Duplicate of: none

### COPY-02-05
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes
- Reason: finishTint (leaders-board.tsx:109-115) returns bg-lamp, bright yellow, for a top 3 finish and bg-wash inside the starter range. On the default night page the best cell is the brightest, so "a darker cell is a better finish" is wrong. The 12 and 24 cutoffs in the After text match STARTER_RANGE in lib/season-pulse/board.ts:48.
- Fix check: safe with this change: also correct app/season/leaders/page.tsx:91. That array also feeds the page's FAQ structured data (line 168), so changing the one array fixes both. Keep the live week sentence.
- Duplicate of: none

### COPY-02-06
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes
- Reason: projection-report.tsx:111 sorts by highest beatRate, so the named week is the one where players most often outscored the projection. "Kindest to the projection" says the opposite.
- Fix check: safe with this change: the rate counts met or beat (caption at line 138), so write "Players met or beat their projections most often in week {n}, at {n}%."
- Duplicate of: none

### COPY-02-07
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: accuracy-stat-cards.tsx:118 says "Beat rate" and stat-accuracy-breakdown.tsx:63 says "hit rate" for the same kind of share, on the same screen. The helper at line 39 counts at or above the projection, so "over in" is also inexact.
- Fix check: safe with this change: the captions passed in at weekly-projections.tsx:170 and weekly-stats.tsx:161 say "average gap", and accuracy-stat-cards.tsx:124 says "weeks over". Change those together or the mismatch moves rather than goes away.
- Duplicate of: none

### COPY-02-08
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: the caption at rankings-table.tsx:295-303 is the length claimed, holds method text that is printed on the page, and says "tap". The microcopy glossary lists it as the longest helper on the site.
- Fix check: safe as proposed. The short text still explains Gap, so it does not depend on COPY-02-04.
- Duplicate of: none

### COPY-02-09
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: lines 140, 147 and 150 hold "Val 30d" and "Pos #". Line 255 then speaks both forms, as in "Pos # (Pos rank)".
- Fix check: safe as proposed. When short equals label, line 255 speaks the label once. The row scrolls sideways.
- Duplicate of: none

### COPY-02-10
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: line 273 has the quoted text as the aria-label of the active phone sort button.
- Fix check: safe as proposed. The visible chip text still leads the name.
- Duplicate of: none

### COPY-02-11
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: all three places print a bare hyphen. lib/rankings-board.ts:360-378 sets value to null when neither the trends table nor recent history holds the player, so the state is reachable in code. The neighboring Tier, Gap and trend cells pair their hyphen with hidden words, and the value cells do not.
- Fix check: safe as proposed, after checking the wrap in the phone column. How many live rows are null was not counted.
- Duplicate of: none

### COPY-02-12
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: line 731 prints the position, a hash and the rank. The desktop cell and the phone metric cell in the same file print the position and rank with no hash.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-02-13
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: rankings-view.tsx:486-488 says "Click any column header to re-sort". The glossary rules out "click".
- Fix check: safe with this change: on a phone the column titles are plain text and sorting is done with the Sort by buttons, so "Select a column title to sort" is wrong there, as the current text is. Use "Sort by any column, or open a player for details."
- Duplicate of: none

### COPY-02-14
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: SwitchFormatHint has three sentences at each width, as quoted.
- Fix check: safe with this change: the phone menu labels the control "League format" (components/app-shell/app-mobile-nav.tsx:228), so write "Open the menu and choose a League format." The desktop control has the same label (components/preferences-menu.tsx:221). Keep the md:hidden and hidden md:inline split.
- Duplicate of: none

### COPY-02-15
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: no, corrected to the four listed places plus app/tools/faab/page.tsx:114 and app/tools/faab/guillotine/page.tsx:119
- Reason: the notice exists with small wording differences. It is on six pages, not four: both FAAB pages carry their own copy.
- Fix check: safe with this change: update all six. The waiver and FAAB notices are about the rankings source and the player page notice is about the value source (lib/player-profile.ts:188), so the rankings and values split in the finding is right.
- Duplicate of: none

### COPY-02-16
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: the body prop at line 544 is as quoted. "Read about FF Beacon" is plain text with no link, so it sends the reader nowhere.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-02-17
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: the sentence is as quoted. The After text matches the real rule: lib/rankings/insights.ts leaves out players worth under 5 percent of the board's top value because small moves become large percentages.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-02-18
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: the lists are built from percentage value change (topMovers), with no trade counts behind them. board-pulse-panel.tsx already uses "Gained value" and "Lost value" for the same direction.
- Fix check: safe as proposed. The headings name their lists through aria-labelledby, so the ids must stay.
- Duplicate of: none

### COPY-02-19
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: both notes are as quoted at lines 171-172 and 181, and "the direction rather than the headline" is a figure of speech.
- Fix check: safe with this change: start the 30-day note with a subject, "A month shows direction better than one week does."
- Duplicate of: none

### COPY-02-20
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: the label at line 113 and the detail at line 62 are as quoted. The FAQ in lib/rankings/faq.ts calls the same figure "the steepest drop", so "Biggest tier drop" is close to it.
- Fix check: safe with this change: line 68 already speaks "players" right after the figure, so "of {n} players" would say the word twice. Use "of {n} with 30 days of values". The count also leaves out low-value players, so do not write "all players".
- Duplicate of: none

### COPY-02-21
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: the text is as quoted, and it is shown only when more than one group has its own table.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-02-22
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: both strings are as quoted and neither starts with "We could not".
- Fix check: safe as proposed for wording. Separate issue seen while checking: loadCommunityRankings (lib/ranking-boards/community-page-data.ts:71) returns the empty list after a failed read and caches it for an hour, so "Try again in a minute" can be untrue in both the old and new text.
- Duplicate of: none

### COPY-02-23
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: the paragraph gives the goal twice and says the empty list is empty. Line 391 uses the paragraph as the progress bar's name, as the finding says.
- Fix check: safe with this change: "at {needed}" does not say what is counted, and the rule that each person needs a board that counts is lost. Use "Rankings appear here once {needed} people have a board that counts." Keep the id and the singular "board".
- Duplicate of: none

### COPY-02-24
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: "the fitted score behind the order" is only in the sr-only caption. The visible intro says boards are merged head to head but never mentions Strength.
- Fix check: safe with this change: GroupTable renders once per group, so print the visible line once above the tables rather than inside GroupTable.
- Duplicate of: none

### COPY-02-25
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: the text is as quoted. "Last season's record" does read as wins and losses, while the board shows last season's points.
- Fix check: safe with this change: write "last season's points", which is what the page uses in its own empty state.
- Duplicate of: none

### COPY-02-26
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: both versions of the description are as quoted at lines 615 and 616. The in-season one is 38 words, and "Every name below is measured" is about the site rather than the reader.
- Fix check: safe with this change: much of this page is the explanation of how claims work, and the in-season After drops that. Use "How claims work, who to claim this week, and what claims like these cost." The offseason After already keeps it.
- Duplicate of: none

### COPY-02-27
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: both strings are as quoted at lines 424 and 425. The After text matches the real measure, points above the last startable player.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-02-28
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: the notice says "the projection column". The board is a list of cards with the projection in a tile labeled Projected on a past week (player-card.tsx:324-330).
- Fix check: safe as proposed. Keep the link after it.
- Duplicate of: none

### COPY-02-29
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: the three bodies are as quoted on the hub, two of them repeat on the week page, and close variants sit in the "Before you put the claim in" list.
- Fix check: safe as proposed. app/waiver-wire/page.tsx:1317 has another version of the Free Agent Finder line that should match.
- Duplicate of: none

### COPY-02-30
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: line 1316 has "Free agent finder". lib/site.ts:107 and 295 use "Free Agent Finder".
- Fix check: safe as proposed. The same slip is in the FAQ at line 345 and the share image at app/api/og/page/[key]/route.tsx:282.
- Duplicate of: none

### COPY-02-31
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: the intro and tile bodies are as quoted.
- Fix check: safe with this change: "These bids ... Use these" points at two different things with one word. Write "Use the tools below to work out what he is worth to you."
- Duplicate of: none

### COPY-02-32
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: waiver-figures.tsx:116-117 prints "75th" and "90th" with nothing visible to explain them. Only the table caption says percentile.
- Fix check: safe with this change: match the FAAB table word for word, "1 in 4 paid more than" and "1 in 10 paid more than" (market-stats.tsx:485 and 488), because the figure completes the phrase. The finding dropped "than".
- Duplicate of: none

### COPY-02-33
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: the description is as quoted, and the same page renders PercentExplainer with the dollar example (app/waiver-wire/page.tsx:1156 and 1184).
- Fix check: safe as proposed
- Duplicate of: none

### COPY-02-34
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: board-rail.tsx prints {w} and then sr-only text that repeats "Week {w}", so the link name is "3 Week 3, already played". That breaks the project rule against giving a figure twice.
- Fix check: safe as proposed. Keep the space after the hidden "Week".
- Duplicate of: none

### COPY-02-35
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: page.tsx:257-258 says the week is left blank. leaders-board.tsx:483 prints DNP, and the season view prints "No game". The words "did not play" are only in hidden text.
- Fix check: safe with this change: a bye also has no score, so "weeks he missed" can mislead. Write "Weeks he did not play show DNP and do not count toward points per game."
- Duplicate of: none

### COPY-02-36
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: the text is as quoted and its first sentence repeats the Bids entry in the Method panel. The hub also shows this block in the offseason, when there are no weekly bids and no Method panel, so "Every bid here" fits badly then.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-02-37
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: the text is as quoted and joins three ideas.
- Fix check: safe with this change: the finding says the short text keeps every caveat, and it does not. "It prices winning him, not what he is worth to your roster" is gone. Add "It does not measure what he is worth to your team." Keep the conditional sentence about his own claims.
- Duplicate of: none

### COPY-02-38
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: the text is as quoted. The After text keeps the two facts the code comment protects: the leagues are ones readers connected, and they are not a sample of Sleeper.
- Fix check: safe as proposed. The rebuilt time must stay conditional, since it can be missing.
- Duplicate of: none

### COPY-02-39
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: the hint and the spoken text are as quoted.
- Fix check: safe as proposed. Keep hintId on the paragraph.
- Duplicate of: none

### COPY-02-40
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: "middle half" is in the key at line 136 and in every player line at line 68, with no explanation.
- Fix check: safe with this change: line 137 also appends the leftOut note, and hot-claims.test.tsx fails without it. The After text does not mention the note, so keep it. "Half of winning bids fell inside each bar" is clearer than "covers half of the winning bids".
- Duplicate of: none

### COPY-02-41
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: GROUP_HELPER is as quoted and the running back line is 30 words of commentary. The shorter lines keep the advice for each position.
- Fix check: safe as proposed. No test pins them.
- Duplicate of: none

### COPY-02-42
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: the four bodies are as quoted and explain the site's process at length.
- Fix check: safe as proposed. The headings stay and still say what is missing, so each reason remains distinct.
- Duplicate of: none

### COPY-02-43
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: line 87 is as quoted and starts with "Something went wrong", which the glossary rules out.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-02-44
- Verdict: NEEDS OWNER INPUT
- Severity after review: Suggestion
- Location correct: yes
- Reason: the text is as quoted and could be shorter. But this is a full explainer section with its own h2 that answers a search question, and the audit left similar written sections of this page alone as content. The question for the owner: is "Why we give FAAB bids as a percentage of your budget" an article section to leave at its current length, or page help to shorten?
- Fix check: safe as proposed if the owner agrees. No test pins it. The section is on the hub and on week pages (app/waiver-wire/[week]/page.tsx:545).
- Duplicate of: none

### COPY-02-45
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: no, corrected to the listed line plus app/tools/faab/this-week.tsx:272, which also calls bidSpoken
- Reason: bidSpoken adds the sentence as hidden text to every card with a bid, and the source clause repeats the Method panel.
- Fix check: safe with this change: the FAAB page uses the same function and has no waiver Method panel, so check that losing the clause is acceptable there. Say "based mostly on his own claims" only when bid.basis is "claims", because the "blended" basis is by definition not mostly his own (lib/waiver-wire/bid.ts).
- Duplicate of: none

### COPY-02-46
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: "None" is printed when the projection is null. For the current and next week the loader now drops anyone not projected above zero, so this shows only on past week boards, where players are not filtered (lib/waiver-wire/load.ts, statusApplies).
- Fix check: risky because one of the three places is a different state. top-pickup.tsx:194 prints Unknown when pointsAboveReplacement is null, and that also happens when the player has a projection but the position has too few projected starters to compare with. "No projection" would be false there. Use "No projection" at player-card.tsx:328 and top-pickup.tsx:186-187, and "Not available" at 194.
- Duplicate of: none

### COPY-02-47
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: the strings are as quoted. lib/waiver-wire/bid.ts returns null only when there are no market cells and too few of his own auctions, so "too few claims to price" is accurate.
- Fix check: safe with this change: app/tools/faab/this-week.tsx:253 and 417 use the same two phrases and should change together.
- Duplicate of: none

### COPY-02-48
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: both bodies are as quoted at lines 322 and 408.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-02-49
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: lines 76, 121 and 137 print two hyphens. The first and third cards add words below, but the middle card's small line says only "points per week", so nothing there explains the missing figure.
- Fix check: safe with this change: use smaller type, since three cards share one phone row, and change the middle card's small line in the empty state too.
- Duplicate of: none

### COPY-02-50
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: the labels are as quoted and have no fuller name.
- Fix check: safe with this change: the cards are a fixed three-column grid at every width, so "Average vs projection" will wrap on a phone. Check at 360 px. "On pace for" is unclear alone, so "On pace total" or "Season pace" may read better as a term.
- Duplicate of: none

### COPY-02-51
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: each listed place falls back to a bare hyphen with no hidden words. The glossary asks for "No projection".
- Fix check: safe with this change: in projection-outlook.tsx the figure is followed by "projected {scoring} points", so "No projection" would be read as "No projection projected PPR points". Drop that line in the empty state and use smaller type. weekly-projections.tsx:39 and defender-scoring.tsx:315 and 328 have the same hyphen and were not listed.
- Duplicate of: none

### COPY-02-52
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: both texts are as quoted, and the test file contains neither.
- Fix check: safe as proposed. Keep the help id, which the fieldset uses for its description.
- Duplicate of: none

### COPY-02-53
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: the panel title is "No market value" and the body repeats that he has no trade value or value trend.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-02-54
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: every listed string is in place and uses "in our system", "on file" or "Sleeper id".
- Fix check: safe as proposed. "No market value" at overview-sidebar.tsx:97 sits in a 3xl figure, so check the wrap in the 340 px rail.
- Duplicate of: none

### COPY-02-55
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: the error, the grade line, "Unmatched format" and "FF Beacon values" are as quoted.
- Fix check: safe with this change: isTwoTeam is sides.length === 2 (lib/player-trades.ts:245), so false can also mean one side was read. Show "more than two teams" only when sides.length is above 2. "Unmatched format" is also at components/player-profile/mini-trade.tsx:32 and app/tools/who-should-i-start/market-tab.tsx:519.
- Duplicate of: none

### COPY-02-56
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: the helpers are as quoted. The new key is also more accurate: for interceptions, lower is better, so green does not always mean he beat the number.
- Fix check: safe as proposed. Keep gameLogEngineNote joined to the second helper.
- Duplicate of: none

### COPY-02-57
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: market-signal-badge.tsx:93-96 prints "band position {n}%" as the answer to Why this signal. bandPct in lib/market-signals/bollinger.ts is not clamped, so it can fall below 0 or pass 100.
- Fix check: safe with this change: the "% of the way up it" clause must be replaced, not just reworded, when the value is outside the range. Also change the table headers at value-trend-chart.tsx:244-245 and the admin hints at market-signals-settings-manager.tsx:83 and 129, which quote the old badge names.
- Duplicate of: none

### COPY-02-58
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: the strings are as quoted. TBD is visual only, because the button's own label leaves the opponent out when it is missing.
- Fix check: safe as proposed. The finding lists the panel note at 296-297 but gives no new text for it.
- Duplicate of: none

### COPY-02-59
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: the notes are as quoted and lead with how the data is built. Both table notes also show on /season/stats.
- Fix check: safe with this change: the current text says "usually the morning after", and dropping "usually" makes a promise the sync may not keep. Keep it. The points allowed rewrite also drops the color key (yellow is soft, red is tough). Keep a short one for sighted readers. No After text was given for app/season/page.tsx:376-378.
- Duplicate of: none

### COPY-02-60
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: the helper uses "line" for the betting line and "lines" for stat lines in one sentence. Lean is defined only in the sr-only caption at projection-report.tsx:138.
- Fix check: safe with this change: Lean is an average, so write "Lean is above zero when players outscored their projections on average." components/brief-desk/blocks/projection-report.tsx:105 already has a visible line like this, and brief-desk/blocks/game-cards.tsx:317 also says "Top fantasy lines".
- Duplicate of: none

Not checked
- The live site. One GET to /waiver-wire returned status 429, so no more requests were sent. No finding here depends on a live response.
- Rendered widths and wrapping, and how any screen reader speaks the labels.
- How many live ranking rows have no value (COPY-02-11), and how many past week cards have no projection (COPY-02-46). No database was read.
- No test was run. Test pins were checked by searching.
