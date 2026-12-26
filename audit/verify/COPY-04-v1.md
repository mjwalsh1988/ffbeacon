# COPY-04 verification, pass 1

Checked by reading the code at every cited line, tracing who else uses each string, and searching the test files for pinned text. No live requests were made. Every Before text was found in the code. "Safe with this change" means the finding stands but the After text or the scope needs the correction given.

### COPY-04-01
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes
- Reason: metrics.ts:140 fixes the label to "FF Beacon Value", while lib/beacon-breakdown.ts:498 sets valueIsBeacon only when the chosen source is FF Beacon. A reader on another source gets that source's number under the FF Beacon name. The player card on the same page labels it correctly with the source name (start-sit-card.tsx:491).
- Fix check: safe as proposed. No test pins the label. It also changes the driver sentences (breakdown-summary.tsx:104, lib/breakdown/verdict.ts:225, read by BEAM) and the share image (app/api/og/breakdown route, line 175), and reads correctly in all of them.
- Duplicate of: none

### COPY-04-02
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, but the list is incomplete. Labels are also at metrics.ts:185, 205, 267, 283, 302, 319, 343, 416, 433, 465, 487, 536 and 553. The "Beat rate" tile is start-sit-card.tsx:463.
- Reason: The labels are in title case against the glossary's sentence case rule. The same figure is "Beat Rate" in the table, "Beat rate" on the card and "Beats projection" at reliability-tab.tsx:192.
- Fix check: safe with this change: do not rename the metric to "Beats projection". Labels are lowercased into sentences at breakdown-summary.tsx:112 and verdict.ts:237, so it would print "leads on beats projection and next game". "Weeks he starts" and "Playoff odds with him" have a milder form of the same problem ("leads on weeks he starts"). Use "Beat rate" as the metric label and on the Reliability tab tile. That is also the name on the player profile, Season Pulse and in BEAM. No test pins any label, and the longest new label fits the share image's 26 character clip.
- Duplicate of: none

### COPY-04-03
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The three sentences are at metrics.ts:365 inside a 14rem table cell. "Finished week" does carry the meaning of the last sentence.
- Fix check: safe with this change: write "but did not play" in place of "but missed", because "missed" beside "beats his projection" can be heard as missing the projection. The Availability help at metrics.ts:381 has the same trailing sentence and should be trimmed with it. No test pins either.
- Duplicate of: none

### COPY-04-04
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Both rows are scored: false, so breakdown-table.tsx:114 always shows "Context only" with hidden words saying it is not counted. The second sentence repeats that. It is also untrue in places: value and age both have weight 0 in the default "this week" view, and age has weight 0 for the rest of the season (metrics.ts:149 and 429).
- Fix check: safe with this change: drop "Both already count above." from both lines, because it states the same untrue claim more firmly. Use "Market value and age together." and "Overall rank and recent production together."
- Duplicate of: none

### COPY-04-05
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Both help lines end with "from our own defensive splits", which is a method note in jargon. The value column already gives a word and a multiplier.
- Fix check: safe with this change: the second After is awkward when read aloud. Use "How easy his remaining opponents have been for this position, on average." No test pins the text.
- Duplicate of: none

### COPY-04-06
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The text is at metrics.ts:466 and "whoever you would cut" is hard to parse. LeagueImpact.dropName is null when the roster has room, so a cut does not always happen.
- Fix check: safe with this change: write "after any cut to make room", because "after the cut" states a cut that may not exist.
- Duplicate of: none

### COPY-04-07
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: no, incomplete. Also visible or spoken at beacon-edge-meter.tsx:122 (table caption) and edge-contribution-chart.tsx:265 and 289 (spoken summaries).
- Reason: "Composite" is used in the chart title, column, summaries and two takeaway cards with no explanation anywhere on the page.
- Fix check: safe with this change: cover the three extra places, and give breakdown-summary.tsx:130 its own wording. That figure is one category's weight, not a player's score, so "scores [n]% overall for" would be false there. Use "is the steadiest weekly hold. Consistency counts for [n]% of the score." The h3 at line 224 would become "Where each player's score comes from". No test pins the visible text; the test hits are code names.
- Duplicate of: none

### COPY-04-08
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The text is at line 111 and shows under a "Toss-Up" headline that already gives the result. This is a length preference, not an error.
- Fix check: safe as proposed. No test pins it. The similar sentence in lib/breakdown/verdict.ts:215 is separate.
- Duplicate of: none

### COPY-04-09
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes (the chart sentence runs over lines 227 to 228). lens-switch.tsx:50 is the heading, not a place to change.
- Reason: "Lens" is on screen at edge-contribution-chart.tsx:151 and 228 and spoken at breakdown-table.tsx:110 and 157. The control asks "What are you trying to decide?" and never uses the word.
- Fix check: safe with this change: keep the leading space inside the hidden span, so it reads "Counts 32% of the score". Change both copies.
- Duplicate of: none

### COPY-04-10
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, the text is lines 145 to 148. Line 9 is a code comment and needs no change.
- Reason: The four sentences are there, and one of them only defends the method.
- Fix check: safe with this change: write "but did not play" in place of "but missed", since "missed counts as a miss" is confusing by ear.
- Duplicate of: none

### COPY-04-11
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The description at line 277 is three long sentences. The "set and forget" line is commentary.
- Fix check: safe with this change: end with "The tiles above count every season we have graded." Without that, "every season" claims more than the data holds. Keep the optional season clause.
- Duplicate of: none

### COPY-04-12
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: "Played so far" already excludes future weeks, and the last sentence gives no fact.
- Fix check: safe as proposed, with the optional season clause kept.
- Duplicate of: none

### COPY-04-13
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Line 410 says "our own splits" and does not say what 1.00 is. The column at line 421 is headed "Read" and holds matchupPhrase, a word rating. The summary at line 341 says "times average", so "1.00 is average" is correct.
- Fix check: safe as proposed.
- Duplicate of: none

### COPY-04-14
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The description opens with "one standard deviation either side" before any plain meaning.
- Fix check: safe as proposed. The exact term is kept.
- Duplicate of: none

### COPY-04-15
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes (lines 110 to 114)
- Reason: The footnote is one very long sentence plus a second. The After keeps all four adjustments, the source name and the shared model, and fixes the product name to "FAAB Calculator".
- Fix check: safe as proposed.
- Duplicate of: none

### COPY-04-16
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes (lines 87 to 89)
- Reason: "We hold" and "season slate" are there. The message shows whenever no player in the group has a projection (hasAny at line 80), which can happen in mid-season as well as the offseason.
- Fix check: safe with this change: "[source] publishes them before week 1" reads as wrong in week 10. Use "[source] publishes them before week 1 and updates them through the season."
- Duplicate of: none

### COPY-04-17
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes (lines 104 to 106)
- Reason: The three sentences are there, and "written to your league" is computer language.
- Fix check: safe with this change: say "each week left" to keep the fact that only remaining weeks count. Keep both the "your" or "this" switch and the teamWords switch.
- Duplicate of: none

### COPY-04-18
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes (lines 282 to 283)
- Reason: The note says "this player" twice inside a section that is already named for him.
- Fix check: safe as proposed, with the team word taken from teamWords.
- Duplicate of: none

### COPY-04-19
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes (lines 661 to 663)
- Reason: The sentence is about 160 characters under a heading that already says "Answer this for your actual team". It is correct, only long.
- Fix check: safe as proposed.
- Duplicate of: none

### COPY-04-20
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Both versions are one long sentence, and in the offensive version "Compare them" can point at either group. The text joins other messages in one alert, so length matters.
- Fix check: safe with this change: keep the was or were switch, and mirror the offensive version as "it compares offensive players only. Compare defensive players on a separate board." No test pins the text.
- Duplicate of: none

### COPY-04-21
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The long sentence and the bare "IDP" are there.
- Fix check: safe with this change: the After drops "not under your format", which is the reason the note exists for a reader who chose a format. The label it fills in is "Sleeper default IDP scoring" (lib/start-sit/load.ts:458), so IDP still appears unexplained. Use "Defensive players here use the [scoring] (individual defensive players), not your format." Then keep the other two sentences. Match the league version at 1094 to 1095.
- Duplicate of: none

### COPY-04-22
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: All four tiles fall back to a lone "-" as the only content of the dd. The project rule and glossary T5 and T6 ask for words.
- Fix check: safe with this change: pass the "small" option for the word values. The same "-" fallbacks exist in the comparison table (metrics.ts:177, 232, 326, 422, 471, 493, 507) and at reliability-tab.tsx:199. If the table ones are changed, breakdown-table.tsx:206 and 242 compare display with "-" to decide on the FF Beacon mark, so those checks must change too.
- Duplicate of: none

### COPY-04-23
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes. One sibling was missed: line 396 has the same dashes with hidden words for projected points.
- Reason: The visible text is "--" and the reason is only in sr-only text, so a sighted reader gets no explanation. The dashes are not hidden from screen readers either.
- Fix check: safe as proposed, with the words set smaller. The FAAB form's MetricWords is a pattern to copy. No test pins these strings.
- Duplicate of: none

### COPY-04-24
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The notes are at lines 460 and 478 under a "Real trades" heading. The Before is accurate, only long.
- Fix check: safe as proposed.
- Duplicate of: none

### COPY-04-25
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The help is at line 332 and the field's option is labeled "Chopped or guillotine", so both names are needed once.
- Fix check: safe with this change: say "cuts the lowest-scoring team every week". "Drops the lowest score" can be read as a scoring rule that ignores a bad week.
- Duplicate of: none

### COPY-04-26
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The help uses "superflex" twice to explain superflex and adds "replacement level" with no meaning.
- Fix check: safe as proposed.
- Duplicate of: none

### COPY-04-27
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes (lines 423 to 424)
- Reason: The text is there and is already understandable. The change saves about 25 characters.
- Fix check: safe as proposed. It is the field's described-by text and keeps the example.
- Duplicate of: none

### COPY-04-28
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: "Let us guess reads it off how big an upgrade he is" runs the option name into the sentence. The option label is confirmed at manual-setup.ts:56.
- Fix check: safe as proposed, with the property written so it can hold inner quotes. A screen reader may not speak the quotes, so "The Let us guess option goes by how big an upgrade he is" is clearer by ear.
- Duplicate of: none

### COPY-04-29
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes (lines 462 to 463)
- Reason: "Manual mode only" describes our design to someone already using that form.
- Fix check: safe as proposed.
- Duplicate of: none

### COPY-04-30
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The help explains why the question exists. The options are "Bottom two", "Near the cut", "Middle of the pack" and "Safe", so the After describes the choice correctly.
- Fix check: safe as proposed.
- Duplicate of: none

### COPY-04-31
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, but incomplete. faab-form.tsx:912 and 936 have the same source fallback, and 933 shows "-" for a missing market value.
- Reason: The fallbacks are in the code, and the glossary sets "Source not available". Nothing was found that shows how often the name is null.
- Fix check: safe with this change: lines 912, 921 and 936 print after "via" in the Metric helper, so drop that line when the name is null. Use "No market value" at 933 through the existing MetricWords helper.
- Duplicate of: none

### COPY-04-32
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes (lines 51 to 52)
- Reason: "Pays up to end the argument" is a figure of speech and the option names have no marks around them.
- Fix check: safe as proposed. The lint setup deliberately allows straight quotes in JSX text (eslint.config.mjs, react/no-unescaped-entities).
- Duplicate of: none

### COPY-04-33
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Both components print "already owned", and glossary T16 avoids owning a person.
- Fix check: safe with this change: update the exact sentence at waivers-panel.test.tsx:147 in the same commit. It is an ordinary copy test, not a guard test, so changing it is legitimate.
- Duplicate of: none

### COPY-04-34
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Both copies are there. "Rather than asking for it" is a design note.
- Fix check: safe as proposed. Keep the looked-up version as "We read the need from this lineup." No test pins it.
- Duplicate of: none

### COPY-04-35
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes (lines 1124 to 1126)
- Reason: "Pricing is heavy" is server talk.
- Fix check: safe with this change: keep the singular for one league, both in "league" and in "check that one above".
- Duplicate of: none

### COPY-04-36
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes (lines 112 to 115)
- Reason: The caution is there and runs to about 220 characters. The comment above it says the caveat is part of the answer, and the After keeps both the limits and the warning.
- Fix check: safe with this change: start with "This list uses", because "This" has no clear subject when read on its own. Keep it identical to COPY-04-59.
- Duplicate of: none

### COPY-04-37
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Line 42 adds hidden " expected wins" after a tile labeled "Wins added", against glossary T1. Line 70 shows "Startable at" and "#24", with the explanation only in hidden text.
- Fix check: safe with this change: removing the hidden "expected wins" is clean. "Starter cutoff" with "#24" is still unclear to a sighted reader unless the words "at his position" are made visible as well.
- Duplicate of: none

### COPY-04-38
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: All three texts are there, and "biggest pile" is slang.
- Fix check: safe with this change: for one player it must read "1 at his position projects". Keep w.You and w.hold for a looked-up team, and say "ranked 3rd in money left" so the rank is clear.
- Duplicate of: none

### COPY-04-39
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The number comes before the scale that explains it. The rows beside it still say whose team this is.
- Fix check: safe as proposed. The own-team switch on this line is no longer needed.
- Duplicate of: none

### COPY-04-40
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The three closing sentences and "~" are in signals.ts, and each sits after a sentence that gives the fact.
- Fix check: safe as proposed. lib/faab/signals.test.ts checks ids, tones and multipliers, not the text. The volatility line keeps "so this range is wider than usual".
- Duplicate of: none

### COPY-04-41
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: "Chance-to-win figure" is used twice and all three messages are long.
- Fix check: safe with this change: do not change the first to "No market price for this situation". That notice shows whenever cell is null, including when fetchMarketCell failed (manual-result.tsx:211 to 215), so the new words would call a failed read an empty one. Use "We could not get a market price for this situation, so we cannot show a chance to win." The other two are safe.
- Duplicate of: none

### COPY-04-42
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes. Missed siblings: app/actions/waivers.ts:170 and 256.
- Reason: The strings open with "Something went wrong", and waivers.ts:199, faab/actions.ts:165, 257 and 419 and manual-result.tsx:115 give no next step.
- Fix check: safe with this change: the finding gives no After for faab/actions.ts:896 or the two Sleeper messages in the start/sit league panel. Use "We could not check your leagues. Try again." and "We could not reach Sleeper. Try again in a moment." The market message appears as a notice with no retry button, and the free agent list errors have none beside them either, so "Try again" there should say how, such as "Reload the page to try again." Leave the text pinned at lib/breakdown/league-mode.test.ts:297 alone.
- Duplicate of: none

### COPY-04-43
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The string is at line 356. It needs a league with no board of its own and a header format with no active row, so it is rare. The format read above it also ignores its error, so a failed read lands here too.
- Fix check: safe with this change: "We could not find that scoring format. Pick another one from the site header." It stays true after a failed read and says where to pick. No test pins the current text.
- Duplicate of: none

### COPY-04-44
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Both phrases are there and describe storage. The sync link follows the first one, so the next step is kept.
- Fix check: safe with this change: keep the @ in the looked-up version, "All leagues of @[username] are covered.", as in the rest of the panel. That passes free-agent-finder-panel-lookup.test.tsx:46, which bans "your leagues" there.
- Duplicate of: none

### COPY-04-45
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes (lines 650 to 653)
- Reason: FreeAgentFinder defaults to placement "page", where there is nothing to close. Picking a player again runs a new search, so "Search again" is correct advice.
- Fix check: safe with this change: the looked-up version must not say "sync your leagues". The test at line 52 of free-agent-finder-panel-lookup.test.tsx fails on any "your", and Sync all cannot sync another person's leagues. Use "open those leagues in League Pulse" there.
- Duplicate of: none

### COPY-04-46
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes (lines 506 to 507)
- Reason: SyncNotice always renders above the field and already says it searches synced leagues only.
- Fix check: safe as proposed. The help stays linked by aria-describedby.
- Duplicate of: none

### COPY-04-47
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes (lines 762 to 765)
- Reason: The second sentence follows from the first.
- Fix check: safe with this change: keep the "it" or "them" switch for one league.
- Duplicate of: none

### COPY-04-48
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: Both paragraphs are there. They are clear, only longer than needed. The After keeps the free account and the lookup option.
- Fix check: safe as proposed. No test pins them.
- Duplicate of: none

### COPY-04-49
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: "IR" is used in a sentence at line 578, and "rather than called a yes" is at line 584.
- Fix check: safe with this change: the second After moves from "that league" to "These". Use "We have no rosters for that league yet. It is counted under the list."
- Duplicate of: none

### COPY-04-50
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes. The sibling source is lib/cockpit/member-leagues.ts:213, which the finding does not name.
- Reason: The three-sentence message is at line 318. The two tests pin the member-leagues.ts version, which ends "save the new one here", so they do not cover this page.
- Fix check: safe as proposed for this page alone. To keep the pages alike, change member-leagues.ts:213 and the exact strings at app/my-beacon/sleeper-leagues/page.test.tsx:271 and components/cockpit/cockpit-leagues.test.tsx:285 together.
- Duplicate of: none

### COPY-04-51
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The wording is there, but the impact is overstated. The page calls notFound() at line 195 when the league has no stored row, and loadLeague throws on a failed read (lib/power-pulse/load.ts:321). This branch is reached only if the row disappears between two reads in one request, so an ordinary visitor with an unsynced league does not see it.
- Fix check: safe as proposed. The panel title above it already says "This league has not finished syncing", so the line could also be left out.
- Duplicate of: none

### COPY-04-52
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The explanation is about 270 characters and the Decisions link below it repeats the main point.
- Fix check: safe as proposed.
- Duplicate of: none

### COPY-04-53
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: "Tap a player" is at page.tsx:566 and the slot button is explained again at lineup-board.tsx:317 when canSimulate is true.
- Fix check: safe with this change: keep "Every slot, then the bench." at the start of the first helper, which the Before left out. The hidden table caption also mentions the slot button and can stay.
- Duplicate of: none

### COPY-04-54
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes (352, 361 and 364 hold the words)
- Reason: The three headers have no full term. The "Game" cell holds the implied total for the player's own NFL team ("points expected from his offense", line 881), which the word does not say.
- Fix check: safe with this change: use "NFL team pts", because "Team pts" on a fantasy lineup page reads as the fantasy team's points. Keep the "Scored" branch at line 352 for weeks with results, keep the ids, and drop the stray quote mark in the After text.
- Duplicate of: none

### COPY-04-55
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes (lines 391 to 395)
- Reason: "Resolved to one engine across the whole season" is internal language in a long footnote. The After keeps the one caveat that affects how the chart is read.
- Fix check: safe as proposed.
- Duplicate of: none

### COPY-04-56
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: "Ledger" is an internal name (glossary, League pages) and the action comes last.
- Fix check: safe with this change: the figure just before it is "--" with hidden "Not measured", so "Not worked out yet" would be heard as a repeat. Use only "Open the Decisions page once and this fills in.", and make "Not measured" the visible text in place of the dashes.
- Duplicate of: none

### COPY-04-57
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes (lines 112 to 117)
- Reason: "As good as it matters" is not a clear phrase, and "the model's own margin" is technical.
- Fix check: safe with this change: onlyTinyMoves is not limited to upcoming weeks, so on a settled week "adds" is the wrong tense. Use the isFinal flag the component already has, with "would have added" there.
- Duplicate of: none

### COPY-04-58
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Both sentences are there. The second only explains our design.
- Fix check: safe with this change: "add one you do not need" has no clear noun. Use "a high number is not a reason to trade for a player you do not need."
- Duplicate of: none

### COPY-04-59
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Both texts are there, and "handcuff" and "stock" are slang.
- Fix check: safe with this change: start the second with "This list uses", the same as COPY-04-36, and change both together.
- Duplicate of: none (the second half is the same caution as COPY-04-36 in a different file)

### COPY-04-60
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, plus line 154 (the best ball version of the caption) and line 330 (the hidden h3)
- Reason: "Decision ledger" is in the spoken name of the button on every row, in the dialog name and in a hidden heading. The page is called Decisions everywhere else.
- Fix check: safe as proposed, applied to lines 153, 154, 233, 303, 304, 330 and 352. Use "Decisions for [team]" for the heading and dialog. No test pins the phrase. The finding also says the caption lists every column but gives no new text for that part, so leave the rest of the caption alone.
- Duplicate of: none

## Not checked
- The live site, any rendered page, layout at phone width, and how a screen reader speaks the lines.
- How often each empty state, error or missing name fallback is reached by a real visitor.
- Text stored in the database, including the source and format display names that fill the brackets.
- Whether the owner wants the more conversational lines kept as brand voice. The findings were judged against the glossary and the writing rules only.
