Covered: helper text in the Trade Calculator (Signal Check, its Sleeper import and league mode), Trade Ideas (suggestions, builder and evaluation), the trade finder panel and card, the shared verdict page and the graded trade card. Code reading only.

Note for whoever applies these: the calculator and the Trade Ideas builder each exist in two versions, chosen by the oneBuilder switch (components/trade-builder/choose-open-workspace.ts and choose-league-builder.ts). Where a finding names two files, change both together. Shared test files hold both versions to the same words. Where a line in "Before" or "After" shows ${...}, that part is filled in by the code and stays.

### COPY-03-01
- Category: Microcopy
- Severity: Medium
- Title: Chopped league trades are told there are no games left
- Before: "No regular season games left, so the odds are unavailable."
- After: "We could not simulate the season."
- What is wrong: This one sentence is used for every reason the odds are missing, including projections that are out of date or not built. In a chopped league it always shows beside the other team's playoff odds, even in the middle of the season. The reader is told something false about their league.
- Location: components/trade-ideas/trade-verdict.tsx:79, shown at 385 to 387, 900 and in the OddsTile helper; /leagues/[league_id]/trade-ideas?mode=build
- Evidence: lib/trade-impact/evaluate.ts:766 to 780 sets gaps.simulation for five causes (season-over, engine-switch, not-built, out-of-date, chopped). GAP_COPY.simulation ignores the cause. The tile already prints "Not available" above it.
- How checked: code trace only
- Proposed fix: Change the string. In a chopped league, leave out the "Their playoff odds" tile, since that league has no playoff odds. The true cause is already printed once by components/trade-ideas/trade-outcome.tsx:440.
- What the fix could break: Little. No test was found that pins this string.
- Needs database change: no
- Effort: small
- Confidence: high, the cause list and the single string are both plain in the code

### COPY-03-02
- Category: Microcopy
- Severity: Medium
- Title: The "Worth knowing" list says a chopped league has no remaining games
- Before: "This league has no remaining games, so the odds figures are unavailable."
- After: "Chopped leagues have no playoff or title odds. See survival odds instead."
- What is wrong: The function that picks this sentence has no case for chopped leagues, so they fall through to the end-of-season wording. A manager in week 5 is told the league has no games left. The After text is for chopped leagues only; the current sentence stays for a finished season.
- Location: lib/trade-impact/reasons.ts:731 to 733 and 748 to 759; /leagues/[league_id]/trade-ideas
- Evidence: simulationGapSentence handles engine-switch, out-of-date and not-built, then returns the "no remaining games" line for everything else. evaluate.ts:771 sets the cause "chopped". No filter for it was found before the caveat is added.
- How checked: code trace only
- Proposed fix: Add a "chopped" case returning the After text, or add no caveat for that cause.
- What the fix could break: lib/trade-impact/reasons.test.ts:910, 966 and 967 and evaluate-grade.test.ts:156 pin the current sentence for a finished season and for no cause. Keep it there and they still pass.
- Needs database change: no
- Effort: small
- Confidence: high, traced from the cause to the sentence

### COPY-03-03
- Category: Microcopy
- Severity: Medium
- Title: The busy message promises a retry that does not happen
- Before: "You have run a lot of evaluations in the last minute. This one will run again shortly."
- After: "Wait a minute, then try again."
- What is wrong: The panel title already says there were a lot of evaluations in one minute, so the first sentence repeats it. The second says the trade will run again by itself. Nothing on this path does that: the reader has to press "Try again".
- Location: components/trade-ideas/evaluation-states.tsx:51, reached from app/leagues/[league_id]/trade-ideas/page.tsx:1678
- Evidence: page.tsx:1678 renders this body with retryHref. components/trade-ideas/retry-evaluation.tsx is a button with no timer.
- How checked: code trace only
- Proposed fix: Replace the body text.
- What the fix could break: Nothing found. The action's own message, pinned in app/actions/trade-impact.gates.test.ts:114, is a different string.
- Needs database change: no
- Effort: small
- Confidence: high, no automatic retry exists in either file

### COPY-03-04
- Category: Microcopy
- Severity: Medium
- Title: The note on where traded picks land is far too long
- Before: "Sleeper does not say where a traded pick will land, so a pick here is slotted from the projected regular season finish of the team it came from: the top third of the standings sends late picks, the middle third mid, the bottom third early. A pick a season beyond the last finish we can project reuses that finish. It moves as the projection moves."
- After: "Sleeper does not say where a traded pick will land. We estimate it from the original team's projected finish: top third late, middle third mid, bottom third early. Later seasons use the same finish, and the estimate can change."
- What is wrong: About 330 characters of method sit under every graded trade with a pick, and a screen reader reads all of it. The same facts fit in three short sentences.
- Location: lib/signal-check/copy.ts:14; shown at app/tools/trade-calculator/trade-result.tsx:218, components/signal-check-trade-card.tsx:375 and through lib/would-you-rather/round.ts:505
- Evidence: ESTIMATED_PICKS_NOTE
- How checked: code trace only
- Proposed fix: Replace the constant once. All the surfaces read it.
- What the fix could break: Would You Rather? changes too, which is wanted. No test pins the wording.
- Needs database change: no
- Effort: small
- Confidence: high, one shared constant

### COPY-03-05
- Category: Microcopy
- Severity: Low
- Title: Shorten the note about a pick with no known slot
- Before: "A draft pick here has no slot we could pin down, so it is priced between an early and a late pick in that round. That is a wide range, and building the same trade by hand with a specific slot can land on a different verdict."
- After: "One pick or more has no known slot, so it is priced between an early and a late pick in that round. A specific slot could change the verdict."
- What is wrong: Two long sentences for one point. It is often read straight after the note in COPY-03-04.
- Location: lib/signal-check/copy.ts:18; same surfaces as COPY-03-04
- Evidence: BLENDED_PICKS_NOTE
- How checked: code trace only
- Proposed fix: Replace the constant.
- What the fix could break: No test pins the wording.
- Needs database change: no
- Effort: small
- Confidence: high, one shared constant

### COPY-03-06
- Category: Microcopy
- Severity: Low
- Title: Shorten the note about pieces with no value
- Before: "One or more assets had no FF Beacon value, so they were left out of the totals. The verdict is based on the rest."
- After: "Players or picks with no FF Beacon value are left out of the totals and the verdict."
- What is wrong: The second sentence repeats the first. "Assets" is a finance word a new visitor may not expect.
- Location: lib/signal-check/copy.ts:22
- Evidence: MISSING_VALUES_NOTE, used by missingValueNote
- How checked: code trace only
- Proposed fix: Replace the constant.
- What the fix could break: Low risk. lib/trade-grading/partial.test.ts:106 only checks that the phrase is absent from the separate explanation text (explanation.ts:126), and explanation.test.ts:96 covers that same text. Neither reads this constant.
- Needs database change: no
- Effort: small
- Confidence: high, one shared constant

### COPY-03-07
- Category: Microcopy
- Severity: Low
- Title: Cut the three "how close is it" tips
- Before: "This one is close. When the values are this even, your team's needs usually matter more than the raw numbers." / "This is a lopsided trade by value. One side is getting a lot more than the other." / "One side comes out ahead, but the gap is not huge. Team needs could still tip the scales."
- After: "Close. Go by what your team needs." / "Lopsided. One side gets a lot more value." / "One side is ahead, but not by much. Team needs could decide it."
- What is wrong: The verdict and the margin are already printed just above. These tips repeat them at length on every result.
- Location: app/tools/trade-calculator/trade-result.tsx:36, 39 and 41; components/signal-check-trade-card.tsx:422, 425 and 427
- Evidence: closenessTip is written out in both files, and a third copy is in app/games/would-you-rather/verdict-panel.tsx:199 to 204
- How checked: code trace only
- Proposed fix: Change both files in this area, and the Would You Rather? copy to match.
- What the fix could break: No test pins these strings.
- Needs database change: no
- Effort: small
- Confidence: high, exact strings in all three files

### COPY-03-08
- Category: Microcopy
- Severity: Low
- Title: Cut the four "why format matters" tips
- Before: "In Superflex leagues you can start an extra quarterback, so QBs carry more weight here." / "This is a tight end premium format, so tight ends are worth more than usual." / "In dynasty leagues, long-term value and draft picks matter, not just this season." / "This is a redraft format, so only this season counts. Proven win-now players carry the most value."
- After: "Superflex: you can start a second quarterback, so quarterbacks are worth more." / "Tight end premium: tight ends are worth more." / "Dynasty: future value and draft picks count too." / "Redraft: only this season counts."
- What is wrong: Each tip has one fact. Leading with the format name lets the reader hear at once which rule applies.
- Location: app/tools/trade-calculator/trade-result.tsx:48, 51, 54 and 56
- Evidence: formatTip
- How checked: code trace only
- Proposed fix: Replace the four strings.
- What the fix could break: No test pins these strings.
- Needs database change: no
- Effort: small
- Confidence: high, exact strings

### COPY-03-09
- Category: Microcopy
- Severity: Low
- Title: Shorten the share link helper
- Before: "Send this link to your league. It shows only the trade summary, nothing private."
- After: "Anyone with this link sees only the trade summary."
- What is wrong: The field label already says "Share this verdict". What the reader needs to know is who can open the link and what it shows.
- Location: app/tools/trade-calculator/trade-result.tsx:106
- Evidence: paragraph under the sc-share-url label
- How checked: code trace only
- Proposed fix: Replace the sentence.
- What the fix could break: app/tools/trade-calculator/open-builder-characterization.tsx:553 pins it. Update it in the same change.
- Needs database change: no
- Effort: small
- Confidence: high, exact string

### COPY-03-10
- Category: Microcopy
- Severity: Low
- Title: Shorten the player and pick search placeholder
- Before: "Search players, or a year like 2027 for picks"
- After: "Player name, or a year for picks"
- What is wrong: The placeholder is long for a phone field, and the field already has a label. The helper under it can carry the example year (COPY-03-11).
- Location: app/tools/trade-calculator/asset-autocomplete.tsx:192
- Evidence: placeholder attribute
- How checked: code trace only
- Proposed fix: Replace the placeholder and apply COPY-03-11 with it.
- What the fix could break: open-builder-characterization.tsx:213 pins it.
- Needs database change: no
- Effort: small
- Confidence: high, exact string

### COPY-03-11
- Category: Microcopy
- Severity: Low
- Title: Make the search helper one clear sentence
- Before: "Type at least {minLength} characters. Players, plus draft picks in dynasty formats."
- After: "Type {minLength} or more letters. In dynasty formats, type a year like 2027 for picks."
- What is wrong: The second part is a fragment that does not say how to find a pick. This text is read out each time the field gets focus, so it should be useful.
- Location: app/tools/trade-calculator/asset-autocomplete.tsx:196
- Evidence: helpId paragraph, wired with aria-describedby
- How checked: code trace only
- Proposed fix: Replace the sentence.
- What the fix could break: open-builder-characterization.tsx:217 pins it.
- Needs database change: no
- Effort: small
- Confidence: high, exact string

### COPY-03-12
- Category: Microcopy
- Severity: Low
- Title: Shorten the "picks need a dynasty format" hint
- Before: "Draft picks are only available in dynasty formats. Choose a dynasty league format above to add picks to this trade."
- After: "Picks need a dynasty format. Change the format above to add them."
- What is wrong: The message says the same thing twice and is announced while the reader is typing.
- Location: app/tools/trade-calculator/asset-autocomplete.tsx:210
- Evidence: role="note" block with aria-live="polite"
- How checked: code trace only
- Proposed fix: Replace the sentence.
- What the fix could break: open-builder-characterization.tsx:360 pins it.
- Needs database change: no
- Effort: small
- Confidence: high, exact string

### COPY-03-13
- Category: Microcopy
- Severity: Low
- Title: Shorten the league format explanation
- Before: "League format changes what every player is worth. Make sure this matches your league before you check the trade. We started you on the format you have selected in the site header."
- After: "Player values change with the format, so match your league. This one came from the site header."
- What is wrong: Three sentences for two facts, read out as the description of the whole choice group. The last sentence is shown only when the format was carried over, and that stays the same.
- Location: app/tools/trade-calculator/league-format-selector.tsx:143 to 146
- Evidence: noteId, used as aria-describedby on the radiogroup
- How checked: code trace only
- Proposed fix: Replace both parts and keep the condition on the second.
- What the fix could break: open-builder-characterization.tsx:249 pins the header sentence.
- Needs database change: no
- Effort: small
- Confidence: high, exact string

### COPY-03-14
- Category: Microcopy
- Severity: Low
- Title: Shorten the run button hints
- Before: "Ready to check. We weigh both sides with FF Beacon Values for your format." / "Set your league format with the Format button above to run the check." / "Add at least one asset to each side to run the check."
- After: "Ready to check." / "Set your league format above first." / "Add a player or pick to each side first."
- What is wrong: These hints are read with the button every time. The page already says which values are used, and "asset" is less clear than "player or pick".
- Location: app/tools/trade-calculator/signal-check-builder.tsx:463 to 466; components/trade-builder/open-trade-builder.tsx:393 to 396; components/trade-builder/league-check-builder.tsx:214 and 215
- Evidence: run bar hint, wired with aria-describedby
- How checked: code trace only
- Proposed fix: Replace the strings in all three files. In a redraft format the last hint should read "Add a player to each side first.", since picks cannot be added there.
- What the fix could break: open-builder-characterization.tsx:112 to 114 and league-check-builder.test.tsx:293 pin these. A reader on another value source sees the page's fuller source notice, so the source is still named.
- Needs database change: no
- Effort: small
- Confidence: high, exact strings

### COPY-03-15
- Category: Microcopy
- Severity: Low
- Title: Shorten the empty result panel
- Before: "Pick your format, add players to both sides, then run the check to get the Beacon Verdict."
- After: "Set your format, add players to both sides, then run the check."
- What is wrong: The heading above it already says "Your verdict shows up here", so the end of the sentence repeats it.
- Location: app/tools/trade-calculator/signal-check-builder.tsx:563; components/trade-builder/open-result-empty.tsx:11
- Evidence: ResultEmpty
- How checked: code trace only
- Proposed fix: Replace in both files.
- What the fix could break: open-builder-characterization.tsx:226 pins it.
- Needs database change: no
- Effort: small
- Confidence: high, exact string

### COPY-03-16
- Category: Microcopy
- Severity: Low
- Title: Say why signing in helps in fewer words
- Before: "Sign in and save your Sleeper username to pull completed trades straight into Signal Check, with your league format detected automatically."
- After: "Sign in and save your Sleeper username to import your trades. We detect your league format."
- What is wrong: A long single sentence that a guest must hear before reaching the sign in button.
- Location: app/tools/trade-calculator/sleeper-import-panel.tsx:508
- Evidence: PanelHeader description, guest state
- How checked: code trace only
- Proposed fix: Replace the description.
- What the fix could break: No test pins it.
- Needs database change: no
- Effort: small
- Confidence: high, exact string

### COPY-03-17
- Category: Microcopy
- Severity: Low
- Title: Shorten the "Whose leagues?" description
- Before: "Look up any Sleeper username to import one of their completed trades, or save your own. We never post anything to Sleeper, and your league details stay private."
- After: "Look up any Sleeper username, or save your own. We never post to Sleeper."
- What is wrong: The privacy promise is also printed at the foot of the open import panel (COPY-03-19), where it explains sharing properly.
- Location: app/tools/trade-calculator/sleeper-import-panel.tsx:479
- Evidence: PanelHeader description
- How checked: code trace only
- Proposed fix: Replace the description.
- What the fix could break: The private-details note is not on screen until the league list is, because this state returns early at line 530. If the owner wants the promise here too, add "League details stay private."
- Needs database change: no
- Effort: small
- Confidence: medium, dropping the promise in this one state is a judgment call

### COPY-03-18
- Category: Microcopy
- Severity: Low
- Title: Remove "tap" from the import steps
- Before: "Choose a league, then tap the trade you want to analyze. We detect the league format automatically."
- After: "Choose a league, then a trade. We detect the format."
- What is wrong: "Tap" leaves out keyboard and screen reader users. The glossary asks for "choose".
- Location: app/tools/trade-calculator/sleeper-import-panel.tsx:548
- Evidence: paragraph above the league picker
- How checked: code trace only
- Proposed fix: Replace the sentence.
- What the fix could break: No test pins it.
- Needs database change: no
- Effort: small
- Confidence: high, exact string

### COPY-03-19
- Category: Microcopy
- Severity: Low
- Title: Shorten the import privacy note
- Before: "League and team details stay private. They are only shared if you create a public link, and even then only the trade summary is shown."
- After: "League details stay private. A share link shows only the trade summary."
- What is wrong: Two facts spread over a long sentence. The short form keeps both.
- Location: app/tools/trade-calculator/sleeper-import-panel.tsx:843
- Evidence: closing paragraph of the import panel
- How checked: code trace only
- Proposed fix: Replace the paragraph.
- What the fix could break: No test pins it.
- Needs database change: no
- Effort: small
- Confidence: high, exact string

### COPY-03-20
- Category: Microcopy
- Severity: Low
- Title: Shorten the "closest format" warning on imports
- Before: "Heads up: your league looks like ${describeDerivedFormat(derived)}, which FF Beacon does not have its own values for yet. We used the closest format we do support, ${format.display}, so a few values may be slightly off. We are actively building out more formats."
- After: "We do not have values for ${describeDerivedFormat(derived)} yet, so we used the closest format, ${format.display}. Some values may be off."
- What is wrong: The fact that matters, that another format was used, arrives late. The last sentence is a promise the reader cannot act on.
- Location: app/tools/trade-calculator/import-actions.ts:585
- Evidence: notices.push in the import action
- How checked: code trace only
- Proposed fix: Replace the template.
- What the fix could break: No test pins it.
- Needs database change: no
- Effort: small
- Confidence: high, exact string

### COPY-03-21
- Category: Microcopy
- Severity: Low
- Title: Shorten two import refusals
- Before: "Signal Check can analyze two-team trades. This trade involves a different number of teams." / "Could not match ${unmatched.length} traded player${unmatched.length === 1 ? "" : "s"} to FF Beacon, so this trade cannot be analyzed accurately."
- After: "Signal Check only grades trades between two teams." / "We could not find ${unmatched.length} of the traded players, so this trade cannot be graded. Try another trade."
- What is wrong: The first takes two sentences for one rule. The second opens with "Could not", says "accurately" as if a rough grade were on offer, and gives no next step.
- Location: app/tools/trade-calculator/import-actions.ts:603 and 616
- Evidence: error strings returned by the import action
- How checked: code trace only
- Proposed fix: Replace both strings.
- What the fix could break: No test pins either.
- Needs database change: no
- Effort: small
- Confidence: high, exact strings

### COPY-03-22
- Category: Microcopy
- Severity: Low
- Title: Replace "Something went wrong" across the trade tools
- Before: "Something went wrong analyzing that trade. Please try again." / "Something went wrong analyzing that trade." / "Something went wrong evaluating that trade. Please try again." / "Something went wrong finding a trade. Try again." / "That did not work. Try again."
- After: "We could not grade that trade. Try again." / "We could not grade that trade. Try again." / "We could not evaluate that trade. Try again." / "We could not search for trades. Try again." / "We could not save that change. Try again."
- What is wrong: These do not say what failed, and one gives no next step. The glossary asks for "We could not" and no "Please".
- Location: components/trade-builder/league-check-builder.tsx:32; app/tools/trade-calculator/league-actions.ts:38; app/tools/trade-calculator/import-actions.ts:761; app/actions/trade-impact.ts:167; components/trade-finder.tsx:597 and 827
- Evidence: exact strings at those lines. The first wording also appears at lib/signal-check/run-manual.ts:141 and lib/trade-builder/analyze-league-trade.ts:54.
- How checked: code trace only
- Proposed fix: Replace each string and keep the shared one identical everywhere.
- What the fix could break: league-actions.test.ts:248 and league-check-builder.test.tsx:372 pin the first string.
- Needs database change: no
- Effort: small
- Confidence: high, exact strings, and line 827 was read as the failure of the Save and Remove button

### COPY-03-23
- Category: Microcopy
- Severity: Low
- Title: Shorten the stale rosters notice
- Before: "The rosters could not be refreshed just now. These are the rosters we last stored for this league, and they may be out of date."
- After: "We could not refresh the rosters. These are the last ones we saved and may be out of date."
- What is wrong: "Rosters" is said twice and the sentence is longer than the news it carries.
- Location: components/trade-builder/league-check-builder.tsx:166
- Evidence: staleRosters paragraph
- How checked: code trace only
- Proposed fix: Replace the paragraph.
- What the fix could break: league-check-builder.test.tsx:352 pins it.
- Needs database change: no
- Effort: small
- Confidence: high, exact string

### COPY-03-24
- Category: Microcopy
- Severity: Low
- Title: Shorten the sign-in return notes
- Before: "It is free. You come straight back to this trade in your league." / "It is free. You come back to this league's trade builder. This trade has too many pieces to carry through sign in, so you will need to add them again."
- After: "Free. You come back to this trade." / "Free. You come back to the trade builder, but this trade is too long to keep, so add it again."
- What is wrong: The warning that the trade will be lost comes last in the long version, after two reassurances.
- Location: components/trade-builder/league-analysis-notice.tsx:78 and 79
- Evidence: keepsTrade branch
- How checked: code trace only
- Proposed fix: Replace both strings.
- What the fix could break: league-check-builder.test.tsx:462 pins "This trade has too many pieces to carry through sign in".
- Needs database change: no
- Effort: small
- Confidence: high, exact strings

### COPY-03-25
- Category: Microcopy
- Severity: Low
- Title: Shorten the Early, Mid and Late pick explanation
- Before: "Early, Mid and Late come from where the pick's original owner is projected to finish, not from who holds it: a team near the bottom of the standings sends an early pick and a contender sends a late one. Where a league has already published its draft order we use that instead."
- After: "Early, Mid and Late come from the original team's projected finish. Weak teams send early picks, strong teams late ones. If the draft order is set, we use that."
- What is wrong: It is number 12 and 13 on the glossary's list of longest helpers, at about 280 characters. It also says "owner" where the site says "original team".
- Location: components/trade-ideas/trade-builder.tsx:1020; components/trade-builder/league-asset-picker.tsx:202
- Evidence: the same paragraph in both files
- How checked: code trace only
- Proposed fix: Replace in both files together.
- What the fix could break: components/trade-ideas/league-builder-characterization.tsx:398 pins the opening words for both versions.
- Needs database change: no
- Effort: small
- Confidence: high, exact string in both files

### COPY-03-26
- Category: Microcopy
- Severity: Low
- Title: Use "team", not "owner", in the pick filter
- Before: "Year or owner"
- After: "Year or team"
- What is wrong: The site calls the person who runs a team a manager, and a pick belongs to an original team. "Owner" is the odd one out.
- Location: components/trade-ideas/trade-builder.tsx:941; components/trade-builder/league-asset-picker.tsx:123
- Evidence: placeholder on the "Filter picks" field; glossary item T17
- How checked: code trace only
- Proposed fix: Replace in both files.
- What the fix could break: No test pins it. Team names in this list can include a Sleeper handle, so searching by handle should be tried after the change.
- Needs database change: no
- Effort: small
- Confidence: high, exact string

### COPY-03-27
- Category: Microcopy
- Severity: Low
- Title: Shorten the "side is full" messages
- Before: "That side already holds {MAX_BUILD_ASSETS_PER_SIDE} assets, which is the most one side can carry. Remove one below to add another." / "${MAX_BUILD_ASSETS_PER_SIDE} assets is the most one side can hold. Remove one to add another."
- After: "This side is full at {MAX_BUILD_ASSETS_PER_SIDE}. Remove one to add another." / "This side is full at ${MAX_BUILD_ASSETS_PER_SIDE}. Remove one to add another."
- What is wrong: The same limit is worded two ways, both long. One of them is also added to a button's spoken name.
- Location: components/trade-ideas/trade-builder.tsx:933 and 552; components/trade-builder/league-asset-picker.tsx:115; components/trade-builder/league-side.tsx:21
- Evidence: atCap paragraph and capReason
- How checked: code trace only
- Proposed fix: Use one wording in all four places.
- What the fix could break: league-builder-characterization.tsx:19 and 529 and league-check-builder.test.tsx:506 pin the current text.
- Needs database change: no
- Effort: small
- Confidence: high, exact strings

### COPY-03-28
- Category: Microcopy
- Severity: Low
- Title: Shorten the note beside "Evaluate trade"
- Before: "The review appears below, at its own address, so you can send it to whoever you are trading with."
- After: "The result opens below with its own link you can share."
- What is wrong: "At its own address" is web jargon. "Review" also collides with Trade Review, the paid written product.
- Location: components/trade-ideas/trade-builder.tsx:478; components/trade-builder/league-trade-builder.tsx:74
- Evidence: hint shown once a trade is ready
- How checked: code trace only
- Proposed fix: Replace in both files.
- What the fix could break: league-builder-characterization.tsx:637 pins it.
- Needs database change: no
- Effort: small
- Confidence: high, exact string

### COPY-03-29
- Category: Microcopy
- Severity: Low
- Title: Shorten the empty roster message
- Before: "We hold no values for that roster, so there is nobody to offer."
- After: "No players with values on this roster."
- What is wrong: "We hold no values" is internal language. The reader only needs to know the list is empty and why.
- Location: components/trade-ideas/trade-builder.tsx:953; components/trade-builder/league-asset-picker.tsx:135
- Evidence: empty state of the player list
- How checked: code trace only
- Proposed fix: Replace in both files.
- What the fix could break: league-builder-characterization.tsx:383 pins it.
- Needs database change: no
- Effort: small
- Confidence: high, exact string

### COPY-03-30
- Category: Microcopy
- Severity: Low
- Title: Use plain words for "What the ranking should chase"
- Before: "What the ranking should chase" / "What the ranking chases"
- After: "Your goal" / "How trades are ranked"
- What is wrong: A ranking that "chases" something is a figure of speech and hard to follow out of context. The first is the name of the Compete or Rebuild choice, so a screen reader reads it with each option.
- Location: components/trade-finder.tsx:1059 and 1129; /leagues/[league_id]/trade-ideas
- Evidence: fieldset legend and the label shown when there is no choice
- How checked: code trace only
- Proposed fix: Replace both strings.
- What the fix could break: components/trade-ideas/offseason.test.tsx:201 checks that "What the ranking" is absent after a season. It would still pass but would no longer guard anything, so update it too.
- Needs database change: no
- Effort: small
- Confidence: high, exact strings

### COPY-03-31
- Category: Microcopy
- Severity: Low
- Title: Shorten the player picker notes
- Before: "No players picked. Add one or more and every deal will bring all of them back." / "No players picked. Add one or more and every deal will send all of them."
- After: "None picked. Every trade will include all the players you add." (both)
- What is wrong: Both lines sit on screen and are read before the reader has done anything. The heading above each already says which side it is.
- Location: components/trade-finder.tsx:1202 and 1217
- Evidence: emptyNote passed to PlayerPackagePicker
- How checked: code trace only
- Proposed fix: Replace both strings.
- What the fix could break: No test was found that pins them.
- Needs database change: no
- Effort: small
- Confidence: high, exact strings

### COPY-03-32
- Category: Microcopy
- Severity: Low
- Title: Shorten what is said when the player limit is reached
- Before: "That is the most one side can name, so the add control has gone. Remove one to pick somebody else." / "That is ${max} players, which is as many as one side can name. Remove one to swap it for somebody else."
- After: "That is the limit. Remove one to add another." / "${max} players is the limit. Remove one to add another."
- What is wrong: The first is spoken only, and "the add control has gone" describes the page's workings. The rule and the next step are enough.
- Location: components/trade-ideas/player-package-picker.tsx:177 and 214
- Evidence: announcement and replacement paragraph at the cap
- How checked: code trace only
- Proposed fix: Replace both. Keep the count sentence that comes before the first one.
- What the fix could break: No test was found that pins them. The screen reader user still hears why adding stopped.
- Needs database change: no
- Effort: small
- Confidence: high, exact strings

### COPY-03-33
- Category: Microcopy
- Severity: Low
- Title: Shorten the empty search answers
- Before: "Nothing we could build helps you or would be accepted. Name a player above to see what he would cost, or what he would bring back." / "Nothing comes back level for those players as one package. Remove one of them, or send them in separate deals." / "Nothing that fits those positions comes back level. Widen them, or clear one side."
- After: "We found no trade that helps you and the other team would accept. Add a player above to see his price." / "No fair trade takes all of those players together. Remove one." / "No fair trade fits those positions. Add more, or clear a side."
- What is wrong: "Comes back level" is trade slang. A first-time visitor needs "fair".
- Location: components/trade-finder.tsx:1778, 1780 and 1781
- Evidence: EmptyState, league mode
- How checked: code trace only
- Proposed fix: Replace the three strings.
- What the fix could break: No test pins these three. The saved positions line at 1774 is pinned by trade-finder.choices.test.tsx:326 and is not part of this change.
- Needs database change: no
- Effort: small
- Confidence: high, exact strings

### COPY-03-34
- Category: Microcopy
- Severity: Low
- Title: Shorten the empty answer across all leagues
- Before: "Every league we can read has been searched, and nothing in them adds points to your starting lineup. Switch to ${strategyLabel("value")} to see the deals that win on what the pieces are worth."
- After: "We searched all your synced leagues. No trade adds points to your lineup. Switch to ${strategyLabel("value")} to rank by value."
- What is wrong: The useful step, switching to Rebuild, is buried at the end of a long sentence.
- Location: components/trade-finder.tsx:1793, and the shorter form at 1794; My Sleeper Leagues panel
- Evidence: EmptyState, portfolio mode
- How checked: code trace only
- Proposed fix: Replace the string. Line 1794 can become "We searched all your synced leagues."
- What the fix could break: No test pins it. If a league could not be read in this search, "all" would overstate it; the current text says "we can read" for that reason, so keep those words if such leagues are not reported elsewhere.
- Needs database change: no
- Effort: small
- Confidence: medium, how unreadable leagues are reported was not traced

### COPY-03-35
- Category: Microcopy
- Severity: Low
- Title: Shorten the reasons a named-player search cannot run
- Before: "Those players are on different teams. A trade has one other side, so pick players from a single roster." / "One roster holds all of those players, but we have no trade value for one of them, so we cannot price the package." / "We found deals, but every one of them would cost you points a week off your starting lineup, so none of them is worth sending. Name a player above to see what he would bring back anyway."
- After: "Those players are on different teams. Pick players from one team." / "One of those players has no market value, so we cannot price the trade." / "Every trade we found would cost your lineup points. Add a player above to see what he would bring back."
- What is wrong: Each message explains the search instead of telling the reader what to change.
- Location: lib/trade-finder/notice.ts:22, 26 and 37
- Evidence: NOTICE_TEXT
- How checked: code trace only
- Proposed fix: Replace the three strings.
- What the fix could break: No test was found that pins them.
- Needs database change: no
- Effort: small
- Confidence: high, exact strings

### COPY-03-36
- Category: Microcopy
- Severity: Low
- Title: Use one word for keeping a trade: save
- Before: "Sign in to bookmark a trade." / "That bookmark could not be removed."
- After: "Sign in to save a trade." / "We could not remove that saved trade. Try again."
- What is wrong: The button says "Save" and the tab says "Saved", but the errors say "bookmark". A reader could think it is a different feature.
- Location: app/actions/trade-finder.ts:705, 729 and 744
- Evidence: error strings, against the labels at components/trade-finder.tsx:1293 and 1516
- How checked: code trace only
- Proposed fix: Replace the strings. Line 698 can match: "We could not save that trade. Try again."
- What the fix could break: No test was found that pins them.
- Needs database change: no
- Effort: small
- Confidence: high, exact strings

### COPY-03-37
- Category: Microcopy
- Severity: Low
- Title: Use one short message for too many requests
- Before: "That is a lot of searching in one minute. Give it a moment and try again." / "You have loaded a lot of suggestions in the last minute. Give it a moment and reload." / "That is a lot of requests in one minute. Give it a moment and reload." / "You have run a lot of evaluations in the last minute. The deal above is unchanged; press below to work it out again."
- After: "Too many searches. Wait a minute, then try again." / "Wait a minute, then reload the page." / "Wait a minute, then reload the page." / "The trade above is unchanged. Wait a minute, then try again."
- What is wrong: Four wordings for one situation. The last three sit under a title that already says there were a lot of evaluations in one minute.
- Location: app/actions/trade-finder.ts:339 and 546; app/leagues/[league_id]/trade-ideas/page.tsx:767 and 1221; components/trade-ideas/suggestion-evaluation.tsx:258
- Evidence: rate limit messages. The title is at components/trade-ideas/evaluation-states.tsx:50.
- How checked: code trace only
- Proposed fix: Replace the strings. The button at suggestion-evaluation.tsx:277 can read "Try again" in place of "Work it out again".
- What the fix could break: The similar strings in app/actions/trade-impact.ts:119 and 150 are pinned by trade-impact.gates.test.ts:95 and 114, and are not part of this change.
- Needs database change: no
- Effort: small
- Confidence: high, exact strings

### COPY-03-38
- Category: Microcopy
- Severity: Low
- Title: Simplify the evaluation loading message
- Before: "Each week is re-optimized with the trade applied, then the rest of the season is simulated against the real schedule."
- After: "We test the trade against every week left on your schedule."
- What is wrong: "Re-optimized" and "simulated" are model words. This is announced each time a trade loads.
- Location: components/trade-ideas/evaluation-states.tsx:44
- Evidence: loading state, live region
- How checked: code trace only
- Proposed fix: Replace the body text.
- What the fix could break: No test pins it.
- Needs database change: no
- Effort: small
- Confidence: high, exact string

### COPY-03-39
- Category: Microcopy
- Severity: Low
- Title: Shorten the broken shared link messages
- Before: "The trade in this link references players or picks that are not on those rosters any more, so it cannot be evaluated. Build it again with the current rosters." / "could not be read, so the trade below is smaller than the one that was shared with you."
- After: "Some players or picks have changed teams since this link was made. Build the trade again." / "could not be read, so the trade below is missing something."
- What is wrong: Both are long for a dead-end moment where the reader needs one fact and one step.
- Location: components/trade-ideas/evaluation-states.tsx:65; app/leagues/[league_id]/trade-ideas/page.tsx:1467
- Evidence: invalid-link state and the droppedTokens note
- How checked: code trace only
- Proposed fix: Replace both. The words before the second one ("This link was partial. One piece of it") stay.
- What the fix could break: No test pins either.
- Needs database change: no
- Effort: small
- Confidence: high, exact strings

### COPY-03-40
- Category: Microcopy
- Severity: Low
- Title: Shorten the "projections not ready" notes
- Before: "Projections for this league are being rebuilt on a new projection source, so the odds cannot be measured yet." / "Projections for every team in this league are not built yet, so the odds cannot be measured yet." / "The projections for this league are out of date, so the odds cannot be measured yet."
- After: "No odds yet: this league's projections are being rebuilt." / "No odds yet: some teams have no projections." / "No odds yet: this league's projections are out of date."
- What is wrong: The same half sentence is repeated in each. The same fact is also printed again in longer words in the "Worth knowing" list on this screen.
- Location: components/trade-ideas/trade-outcome.tsx:444, 446 and 448
- Evidence: SeasonStrip note. The longer twin is lib/trade-impact/reasons.ts:750 to 756.
- How checked: code trace only
- Proposed fix: Replace the three strings, and give reasons.ts the same short wording.
- What the fix could break: lib/trade-impact/reasons.test.ts:963 to 967 checks for "out of date" in one and no "no remaining games" in others, and both still hold.
- Needs database change: no
- Effort: small
- Confidence: high, exact strings

### COPY-03-41
- Category: Microcopy
- Severity: Low
- Title: Rename the "Leverage" tab
- Before: "Leverage"
- After: "Value"
- What is wrong: In one-season leagues the value tab is called "Leverage", a word that does not say what is inside. In dynasty leagues the same tab is called "Value". The panel inside is headed "Value" in both.
- Location: components/trade-ideas/verdict-tabs.tsx:82; /leagues/[league_id]/trade-ideas
- Evidence: emphasis.winsFirst ? "Leverage" : "Value". The panel eyebrow at trade-verdict.tsx:292 is always "Value".
- How checked: code trace only
- Proposed fix: Use "Value" for both. The line under it ("What it would fetch") still shows the difference.
- What the fix could break: The different name was chosen on purpose (comment at trade-verdict.tsx:177), so confirm with the owner. No test that pins it was found in components/trade-ideas.
- Needs database change: no
- Effort: small
- Confidence: medium, the current name is a deliberate choice

### COPY-03-42
- Category: Microcopy
- Severity: Low
- Title: Remove a line that repeats the panel helper
- Before: "{impact.formatDisplay} values from {impact.sourceDisplay}."
- After: remove the second copy
- What is wrong: The value tab says which values it uses in the panel's helper line, then says it again word for word right after the panel. A screen reader user hears it twice.
- Location: components/trade-ideas/trade-verdict.tsx:301, repeating line 294
- Evidence: both lines are in the same valueTab block
- How checked: code trace only
- Proposed fix: Delete the paragraph at 300 to 302 and keep the helper.
- What the fix could break: Nothing found. The source stays named once.
- Needs database change: no
- Effort: small
- Confidence: high, both lines are identical

### COPY-03-43
- Category: Microcopy
- Severity: Low
- Title: Shorten the week by week notes
- Before: "One bar per week left. Up is more points than you would have scored without the trade, down is fewer. The same numbers are in the table below." / "Points are your best possible lineup that week. Change is after minus before."
- After: "One bar per week. Up is more points with the trade, down is fewer." / "Points are for your best lineup that week."
- What is wrong: The table is directly under the chart, so it does not need announcing. "After minus before" explains a column already called "Change".
- Location: components/trade-ideas/impact-weeks.tsx:112 and 288
- Evidence: chart intro and table footnote
- How checked: code trace only
- Proposed fix: Replace both.
- What the fix could break: No test pins them. The chart block is hidden from screen readers and the table carries the figures, so nothing is lost there.
- Needs database change: no
- Effort: small
- Confidence: high, exact strings

### COPY-03-44
- Category: Microcopy
- Severity: Low
- Title: Give the "Win %" columns a clear spoken name
- Before: "Win %" / "Win % before" / "Win % after"
- After: "Win %" / "Win % before" / "Win % after", with the accessible names "Chance to win, before and after" / "Chance to win before the trade" / "Chance to win after the trade"
- What is wrong: "Win %" can mean a past record or a chance to win. On a phone the one merged column does not say that it holds two figures.
- Location: components/trade-ideas/impact-weeks.tsx:234, 237 and 240
- Evidence: listed in glossary section 3 as a header with no full term
- How checked: code trace only
- Proposed fix: Put the visible text in an aria-hidden span with a visually hidden full name beside it, the glossary's preferred pattern. Visible text stays the same. Do not add hidden copies of the figures.
- What the fix could break: A test that reads the header text would see the extra words. None was found for this file.
- Needs database change: no
- Effort: small
- Confidence: high, the header cells hold only the short text

### COPY-03-45
- Category: Microcopy
- Severity: Low
- Title: Shorten three closing lines in the evaluation
- Before: "Nothing about this trade moves your team far enough either way to call out. The figures below are the whole story." / "Signal Check has no second opinion on this deal, so the values above are the only pricing shown." / "A gap this wide is rarely accepted as it stands. Expect to add or ask for something."
- After: "This trade barely changes your team." / "Signal Check did not grade this trade." / "This gap is probably too wide to be accepted as is."
- What is wrong: Each says one thing and then comments on it. "Rarely accepted" also reads like a measured fact, and no measurement was found behind it here.
- Location: components/trade-ideas/reason-list.tsx:99; components/trade-ideas/trade-verdict.tsx:679; components/trade-ideas/trade-outcome.tsx:333
- Evidence: exact strings at those lines
- How checked: code trace only
- Proposed fix: Replace the three strings.
- What the fix could break: No test pins them.
- Needs database change: no
- Effort: small
- Confidence: high, exact strings

### COPY-03-46
- Category: Microcopy
- Severity: Low
- Title: Shorten the roster value and age sentence
- Before: "There are not enough birthdates here to compare the ages of the two sides."
- After: "Ages are missing, so we cannot compare them."
- What is wrong: "Not enough birthdates" describes our data, not the reader's trade.
- Location: components/trade-ideas/trade-verdict.tsx:644
- Evidence: shown when ageDelta is null
- How checked: code trace only
- Proposed fix: Replace the string.
- What the fix could break: No test pins it.
- Needs database change: no
- Effort: small
- Confidence: high, exact string

### COPY-03-47
- Category: Microcopy
- Severity: Low
- Title: Shorten the notes under each player and pick
- Before: "Where it lands in the round is our projection of the original owner's finish, not a published draft order, so its price moves as their season does." / "Never cracks your best lineup over the ${opts.weeksConsidered} ${opts.weeksConsidered === 1 ? "week" : "weeks"} left, so he adds nothing to your scoring as things stand." / "Your ${asset.position} starters come out where they already were, so what he adds is depth rather than points."
- After: "We project this from the original team's finish, so its value can change." / "Never makes your best lineup in the ${opts.weeksConsidered} ${opts.weeksConsidered === 1 ? "week" : "weeks"} left." / "Your ${asset.position} starters score the same. He adds depth."
- What is wrong: These repeat for every piece in a trade, so a long one is heard many times. Each has a label in front ("Slot is projected", "Does not start", "No lineup gain") that already gives the conclusion.
- Location: lib/trade-impact/asset-notes.ts:185, 216 and 253
- Evidence: note detail strings, shown by components/trade-ideas/trade-outcome.tsx:652
- How checked: code trace only
- Proposed fix: Replace the three strings. Line 254 can become "Your ${asset.position} starters score the same without him."
- What the fix could break: Pick notes are dropped by code after a season, not by wording, so that still works. No test pinning these was found.
- Needs database change: no
- Effort: small
- Confidence: high, exact strings

### COPY-03-48
- Category: Microcopy
- Severity: Low
- Title: Shorten the "fits your direction" reasons
- Before: "${rankClause}, and this deal adds ${points(delta)} points a week to your lineup, which is the direction a team trying to win now wants." / "${rankClause}, and this deal costs you ${points(delta)} points a week. That is the wrong direction for a team trying to win now."
- After: "${rankClause}, and this deal adds ${points(delta)} points a week to your lineup." / "${rankClause}, and this deal costs you ${points(delta)} points a week."
- What is wrong: The label in front already says "Fits your direction" or "Against your direction", so the ending repeats it.
- Location: lib/trade-impact/reasons.ts:546 and 554, with the same endings at 574 and 581
- Evidence: directionReason
- How checked: code trace only
- Proposed fix: Drop the closing clause in all four.
- What the fix could break: lib/trade-impact/reasons.test.ts:530 and 549 pin two of them. components/trade-ideas/season-text.ts filters sentences by words such as "points a week"; the shorter ones still hold those words.
- Needs database change: no
- Effort: small
- Confidence: high, exact strings

### COPY-03-49
- Category: Microcopy
- Severity: Low
- Title: Shorten the Positional WAR help link's spoken name
- Before: "What is Positional WAR? Open the Signal Guide entry for it." / "What is Positional WAR? Open the Signal Guide entry for it on the League Overview page."
- After: "What is Positional WAR? Opens the Signal Guide." / "What is Positional WAR? Opens League Overview."
- What is wrong: This link repeats under every player who has the figure, and a screen reader reads the whole name each time.
- Location: components/trade-ideas/trade-outcome.tsx:719 and 720
- Evidence: ariaLabel and fallbackAriaLabel on GuideTermLink
- How checked: code trace only
- Proposed fix: Replace both. They still start with the visible words, so voice control keeps working.
- What the fix could break: No test pins them.
- Needs database change: no
- Effort: small
- Confidence: high, exact strings

### COPY-03-50
- Category: Microcopy
- Severity: Low
- Title: Say the saved direction note in fewer words
- Before: "Your saved direction is not used here because your games are done for this season, so deals are ranked on value."
- After: "Your season is over, so trades are ranked on value and your saved direction is not used."
- What is wrong: The cause comes in the middle. Putting it first makes the sentence easier to follow by ear.
- Location: app/leagues/[league_id]/trade-ideas/season-view.ts:68
- Evidence: DIRECTION_UNUSED
- How checked: code trace only
- Proposed fix: Replace the constant.
- What the fix could break: components/game-plan-choices/choices-panel.test.tsx:126 and 127 contain the current sentence.
- Needs database change: no
- Effort: small
- Confidence: high, exact string

### COPY-03-51
- Category: Microcopy
- Severity: Low
- Title: Shorten the two "no values for this league" panels
- Before: "No value source covers this league's format, so there is nothing to price trades against. See the Overview tab." / "No value source covers this league's format, so a proposed trade has nothing to be measured in. See the Overview tab."
- After: "We have no player values for this league's format, so we cannot price trades." (both)
- What is wrong: "Value source" is our term, and "has nothing to be measured in" is hard to follow. "See the Overview tab" does not say what the reader would find there.
- Location: app/leagues/[league_id]/trade-ideas/page.tsx:797 and 1245
- Evidence: the two Not ready panels
- How checked: code trace only
- Proposed fix: Use one sentence in both. If the Overview pointer stays, say why: "The League Overview still works."
- What the fix could break: No test was found that pins them.
- Needs database change: no
- Effort: small
- Confidence: medium, what the Overview shows such a league was not traced

### COPY-03-52
- Category: Microcopy
- Severity: Suggestion
- Title: Shorten the startup draft pricing note
- Before: "${startup.resolvedCount} picks in this trade are valued as the players actually drafted with them." / "${startup.simulatedCount} picks have not been made yet and are valued as the players expected at those slots."
- After: "${startup.resolvedCount} picks are valued as the players drafted with them." / "${startup.simulatedCount} picks not made yet are valued as the players expected there."
- What is wrong: The two notes are often read together, followed by up to three more notes at the foot of the card.
- Location: components/signal-check-trade-card.tsx:400 and 407, with the one-pick forms at 399 and 406; /leagues/[league_id]/transactions
- Evidence: startupNote
- How checked: code trace only
- Proposed fix: Replace the plural forms and trim the one-pick forms the same way.
- What the fix could break: No test pins them. lib/would-you-rather/round.ts:511 to 519 holds a second copy, so change both together.
- Needs database change: no
- Effort: small
- Confidence: high, exact strings in both files

### COPY-03-53
- Category: Microcopy
- Severity: Suggestion
- Title: Make "more ranked behind" clear
- Before: "{meta?.beyondWindow} more ranked behind"
- After: "{meta?.beyondWindow} more ranked lower"
- What is wrong: Under "Trade 1 of 12", "more ranked behind" is hard to decode. The words mean that more trades exist below the ones shown.
- Location: components/trade-finder.tsx:1405
- Evidence: line under the trade counter
- How checked: code trace only
- Proposed fix: Replace the two words.
- What the fix could break: No test pins it.
- Needs database change: no
- Effort: small
- Confidence: high, exact string

## Flagged for SEO (not changed)
- app/tools/trade-calculator/page.tsx:213: the h1, built from the tool name.
- app/tools/trade-calculator/page.tsx:51 to 54: the title and meta description.
- app/tools/trade-calculator/page.tsx:235: "Build a trade", a visually hidden h2.
- app/tools/trade-calculator/page.tsx:311: "Get a second opinion before you hit send.", passed as the heading of the Discord section.
- app/tools/trade-calculator/sleeper-import-panel.tsx:878: the import panel's h2.
- app/tools/trade-calculator/written-sections.tsx:143 and 256: section titles.
- app/leagues/[league_id]/trade-ideas/page.tsx:250, 251 and 432: the title, description and "Trade Ideas" h2.
- app/tools/trade-calculator/v/[shareId]/page.tsx:104: the h1 is the verdict itself.
- app/tools/trade-calculator/review/page.tsx:21, 22 and 123: the title, description and order heading.

## Left alone, possibly content
- app/tools/trade-calculator/page.tsx:342 and 364 to 366: the tool introduction and its three bullets. They read like marketing copy, and the introduction carries search words.
- app/tools/trade-calculator/page.tsx:312 to 315: the Discord section's body text.
- app/tools/trade-calculator/written-sections.tsx: the method, fairness and question sections.
- app/tools/trade-calculator/review/page.tsx:76 to 127: sales text for the paid Trade Review.
- lib/trade-finder/explain.ts:521 onward: the message written for the reader to send to another manager.

## Not checked
- No page was opened, so nothing was heard in a screen reader or seen at phone width.
- Text stored in the database, including the Signal Check verdict words, rule explanations, trade shape names and Signal Guide entries. The code holds only defaults (lib/signal-check/settings.ts).
- Whether the oneBuilder switch is on in production, so which of the two builder versions visitors see is unknown.
- lib/trade-finder/explain.ts was read only in part. Its suggestion sentences were not reviewed one by one.
- The On The Clock trade screens, the Would You Rather? game, share images and the player profile trades tab, which belong to other areas.
- "No test pins it" means a text search of the test files found no match for a distinctive part of the string. The tests were not run.
