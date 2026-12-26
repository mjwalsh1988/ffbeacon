# Verification of COPY-08 (verifier 1)

Method: every quoted line was opened in the working tree, callers were searched, and test files (including guard and naming tests and snapshots) were searched for the wording. Code reading only.

### COPY-08-01
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes
- Reason: sign-in-gate.tsx:73-74 says nothing else is behind a sign-in. app/games/long-shot/page.tsx:84-93 gives a signed-out reader only a demo and a sign-in button, and page.tsx:257 on the same game says "Some parts need a free one." "The other game" is also wrong, since lib/games-catalog.ts lists three.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-08-02
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: app/games/page.tsx:133 says "Both are free" above a list drawn from GAME_CATALOG, which holds three playable games. No test pins it.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-08-03
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: app/games/would-you-rather/page.tsx:289 calls Signal Scout "The other game." Long Shot is a third game with its own page.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-08-04
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: beam-chat.tsx:527 speaks of a "correct-the-name button". beam-answer-card.tsx:266-272 draws the button only when one name was inferred, and its text is "Not who you meant?". With two inferred names the message points to a button that is not there.
- Fix check: safe with this change: branch on inferred.length === 1, as the finding says. No test pins the string.
- Duplicate of: none

### COPY-08-05
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, but incomplete. Also the running text at would-you-rather-client.tsx:173 and 283, and app/games/page.tsx:92.
- Reason: All six cited labels read "Would You Rather" with no question mark, while the page title and lib/games-catalog.ts:50 have it. Glossary N10 asks for it.
- Fix check: safe with this change: change lines 173 and 283 and games/page.tsx:92 in the same pass, unless COPY-08-31 and COPY-08-51 already replace them. Leave the GAME_PRESENTATION keys and analytics ids alone.
- Duplicate of: none

### COPY-08-06
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The paragraph is as quoted and runs to more than 40 words. The After text keeps the three facts: the votes count, an account is needed, and why.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-08-07
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The text is at lines 590-591 and the button is "Try another trade". The After text keeps what happened and that nothing was lost.
- Fix check: safe with this change: update the default live region text at line 190 too. Keep the separate rate limit announcement at line 185, because the same note is shown for that case.
- Duplicate of: none

### COPY-08-08
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The text is at deep-read.tsx:75-77 and does explain how the figures are built. The branch also runs when the league does have Positional WAR but nobody in the trade matched, or when an admin has switched a block off (lib/would-you-rather/round.ts:744-748). In those cases both the Before and the After text claim something false.
- Fix check: safe with this change: show the After text only when review.leagueHasWarCurves is false. Otherwise use a neutral line such as "No league figures for this trade."
- Duplicate of: none

### COPY-08-09
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The paragraph is as quoted. The After text keeps the definition and the limit, and "Positional" sits directly before "WAR", which is what lib/positional-war/naming.test.ts requires.
- Fix check: safe as proposed. Keep "Positional WAR" on one source line.
- Duplicate of: none

### COPY-08-10
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, lines 101-104
- Reason: The text is as quoted, and "never on a schedule" is of no use to a visitor. The After text keeps what is missing and what brings it.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-08-11
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The text is as quoted. The After text keeps the meaning of the rank and the fact that the figures are today's.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-08-12
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: "N/A" is at lines 314, 328, 335 and 347. Line 347 feeds two figures, playoff odds and title odds, so five figures are affected, not four. Glossary T6 asks for words.
- Fix check: safe with this change: use a smaller text class at line 314, as the finding says.
- Duplicate of: none

### COPY-08-13
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The four steps are as described, and "an unprimed call" is jargon. The same rules are explained again in the WrittenSections block lower on the page, so little is lost.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-08-14
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: signal-scout-client.tsx:522 shows the masthead in the same idle phase, and its description (page.tsx:419) makes the same points in nearly the same words.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-08-15
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Line 65 repeats what the paragraph at 59-61 already says. The heading "Burn out your signal?" still names the event, so the After text can leave the burn wording out.
- Fix check: safe as proposed. Keep the button order.
- Duplicate of: none

### COPY-08-16
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: hint-controls.tsx:91 says "signals left" under the title "Buy a hint", and nearby text uses "signal" for the score. The string feeds the visible text and the spoken name.
- Fix check: safe as proposed. Update the header comment at line 11, which quotes the old words.
- Duplicate of: none

### COPY-08-17
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: "Overreach" is not explained there. The rule is cost equal to or above the score (signal-scout-client.tsx:369). The After text drops the first fact in the line, that every hint costs points.
- Fix check: safe with this change: "Every hint costs points. One that costs all you have left drops your score to zero."
- Duplicate of: none

### COPY-08-18
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The visible figure at 190-193 is not hidden from screen readers, and the sr-only summary at 219 repeats both numbers. CLAUDE.md asks for one real text node for each figure.
- Fix check: safe with this change: also change the visible slash to "of", so the figure still reads clearly once the hidden sentence is cut.
- Duplicate of: none

### COPY-08-19
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Line 81 says "Buy signals" for what the next section calls "Buy a hint". The boxes above are aria-hidden, so this sentence is all a screen reader user gets. The After text still says which three fields are hidden.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-08-20
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The two messages give no next step. The After text gives one the player cannot follow: signal-scout-client.tsx:350-358, 453-461 and 496-504 show these messages while the round is still on screen, and there is no start button in that phase.
- Fix check: safe with this change: "That round is over. Reload the page to start a new one." and "We could not find that round. Reload the page to start a new one." lib/signal-scout/client.test.ts pins only the rate limit and server error messages.
- Duplicate of: none

### COPY-08-21
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Both lines are as quoted. The settle job runs at 05:30 UTC (vercel.json:146), so "overnight" is right. The After text reads as if every player will get bonus points.
- Fix check: safe with this change: "Any Lone Signal bonus points are added overnight." The "Settled" stamp and the h2 on yesterday's panel keep the old word unless they are changed too.
- Duplicate of: none

### COPY-08-22
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Figure prints the value, a hidden unit and then a visible label. "Days played", "Best streak", "Total points", "Best day" and "Today's rank" are heard twice, and "Streak" and "Long Shots" in part.
- Fix check: safe as proposed. Nothing changes on screen.
- Duplicate of: none

### COPY-08-23
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The paragraph is as quoted, and beam-panel.tsx:199 already says the answers come from FF Beacon's own data. The After text keeps every topic.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-08-24
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The textarea's aria-describedby at line 374 joins this line and the character count. The second sentence repeats the panel header and sits badly beside the inferred names feature.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-08-25
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: "Signal knowledge base" appears in the three places cited, while the panel is titled "Signal Guide". A search of the visible text in those folders found no other use.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-08-26
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, but incomplete. "Please try again" is also in lib/guide/validate.ts:88 and lib/beam/validate.ts:74, which feed the same two forms.
- Reason: The quoted strings are in the two routes and the two forms, and glossary section 4 asks for "We could not" and no "Please". submit-question-form.tsx:101 already starts correctly and only needs "Please" removed.
- Fix check: safe with this change: include the two validate.ts messages. No test pins any of these strings.
- Duplicate of: none

### COPY-08-27
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The menu and filter say "All articles" while the feed heading, count and back link say "reports", and app/brief/relay/[slug]/page.tsx:119 already says "All reports". The open question in the finding is settled: loadRelaySidebar (lib/relays/load.ts:539-556) counts only published relays, so "{n} reports" is accurate.
- Fix check: safe as proposed. Update the code comments that quote "All articles". No test or snapshot pins the label. Leave "All Beacon Brief articles" at app/brief/[slug]/page.tsx:703, which belongs to the older article pages.
- Duplicate of: none

### COPY-08-28
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: lib/brief-desk/games.ts gradeRow averages actual minus projected, so the sign in the After text is right. "The average points scored above" can be misread as a points total.
- Fix check: safe with this change: "Lean is how far players finished above (+) or below (-) their projection, on average."
- Duplicate of: none

### COPY-08-29
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: All three sentences are as quoted and use "block", "dataset" and "columns" in reader-facing text.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-08-30
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes for the lines cited, but incomplete. "n/a" is also in box-score-lines.tsx:19, top-scorers.tsx:40 and game-cards.tsx:60, 189, 190, 307 and 331.
- Reason: The injury table prints "n/a" for team, status and return week beside a column that uses words. The wider fix has limits the finding missed: formatCell in lib/brief-desk/dataset-read.ts also returns "n/a", and lib/brief-desk/edition-metadata.test.ts:78 pins that.
- Fix check: safe with this change: edit only the inline strings and leave formatCell and lib/datetime.ts alone. Use "Not given" for a missing team, because the data does not show that the player has no team. In projection-report.tsx, reword lines 55 and 98 as sentences, since "against No data projected" does not read.
- Duplicate of: none

### COPY-08-31
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The panel title is "The game is paused", so the first sentence repeats it. The After text keeps the return and the state of the rest of the site.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-08-32
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The text is as quoted. The After text respects the comment at 357-362, which forbids claiming that every trade was used.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-08-33
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: "Off the Positional WAR curve" assumes the reader has seen the chart. A player is also left off when he has no projection in any week (lib/positional-war/engine.ts:285), for example when he is out for the season. For him the reason in both the Before and the After text is false.
- Fix check: safe with this change: "No Positional WAR for him: he has no projected points, or he ranks too far down at his position in this league."
- Duplicate of: none

### COPY-08-34
- Verdict: NEEDS OWNER INPUT
- Severity after review: Suggestion
- Location correct: yes
- Reason: Line 187 and line 192 both print war.war.toFixed(2), so the repeat is real. The comment at 183-185 says it is deliberate: the sentence alone should give the whole finding, and the figures are for checking it. It does not break the rule against drawing a number twice, which is about a hidden copy beside a visible one. Question for the owner: for each player in a revealed trade, should the Positional WAR figure be read once, in the labeled list only, or stay in the opening sentence as well?
- Fix check: safe with this change if the owner agrees: keep "at his position" at the end of the sentence and update the comment.
- Duplicate of: none

### COPY-08-35
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The line is as quoted. The After text says what to do and what follows.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-08-36
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The first sentence repeats the card title "How close". Nearly the same sentences are at app/tools/trade-calculator/trade-result.tsx:36 and 39 and components/signal-check-trade-card.tsx:422 and 425.
- Fix check: safe with this change: change all three files together so the same verdict reads the same everywhere. No test pins them.
- Duplicate of: none

### COPY-08-37
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The tile body at line 276 says "the same pipeline behind the reveal", which is inside language.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-08-38
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The paragraph and the "Retry" button are as quoted, and the glossary prefers "Try again". app/error-pages.test.tsx checks only that the error is reported, not the text.
- Fix check: safe as proposed. The tests that pin "Retry" cover other components.
- Duplicate of: none

### COPY-08-39
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: Both copies use "unlocks" and "Eastern Time", with slightly different wording. how-it-works.tsx:176 and 181 also have the capital T. The glossary prefers "Eastern time".
- Fix check: safe as proposed
- Duplicate of: none

### COPY-08-40
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: All three places say "taking a breather", and lib/long-shot/client.ts:29 already says "paused" for the same state. client.test.ts does not pin this message.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-08-41
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The spoken name already holds the tier, cost and count, and the burn dialog follows. The two sentences state one fact.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-08-42
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: Both pages use "Something went wrong" and "Retry" in the paragraph. On Long Shot the button already says "Try again" (error.tsx:33), so only its paragraph needs changing.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-08-43
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: aria-label="Leaderboard boards" is on the tablist at line 226.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-08-44
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The button text is "View Leaderboards & Info", in Title Case. The sheet holds the boards, the rules and sometimes the player's own record.
- Fix check: safe with this change: also set the two aria-labels at lines 226 and 239 ("Signal Scout leaderboards and info") to match, so the button and the dialog it opens have the same name.
- Duplicate of: none

### COPY-08-45
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: no, corrected to app/games/signal-scout/status-bar.tsx:66 only
- Reason: The score tile shows a bare "--" before a round starts, with no words. The win rate half does not hold: a stats row is first written when a round is completed, with rounds_played at 1 or more (lib/signal-scout/round-engine.ts:770-772), and the panel is not shown without a row, so its dash cannot be reached.
- Fix check: safe with this change: use "No round yet" in body-size text at status-bar.tsx:66. The win rate edit is harmless but has no effect.
- Duplicate of: none

### COPY-08-46
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The h2 at line 128 already says demo, three prompts, 2024 season and not today's puzzle. Only "Nothing here is saved" is new.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-08-47
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The line is as quoted. The After text keeps the condition and implies today's puzzle opens afterwards.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-08-48
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes, the string is on line 27
- Reason: The text is as quoted. The After text keeps the cause and the step, and matches the "Replay today in Film Room" button.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-08-49
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: Lines 80 and 81 both say "Long Shot is paused". The line at long-shot-client.tsx:314 has no heading and should stay, as the finding says.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-08-50
- Verdict: REFUTED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The dash cannot be reached. The figure is drawn only for a Hurry-Up day (completion-panel.tsx:105). buildCompletedDto returns a null rank only when the attempt is not a completed Hurry-Up (lib/long-shot/attempt.ts:236-238), and every path to it passes a completed row. dailyRank returns a number or throws (lib/long-shot/rank.ts:50-68).
- Fix check: safe as proposed, but it changes nothing a reader can see
- Duplicate of: none

### COPY-08-51
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The paragraph is as quoted and leaves out the Signal Scout guest limit, which exists (default-settings.ts:18). "Would You Rather?:" in the After text puts two punctuation marks together, which reads badly aloud.
- Fix check: safe with this change: use three list items written as sentences: "Signal Scout needs no account, but guests have a daily limit." "Would You Rather? gives you a few free trades, then asks for an account." "Long Shot needs an account."
- Duplicate of: none

### COPY-08-52
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The text is as quoted, and beam-learn-form.tsx:155-167 shows the question. The heading and the "Help BEAM learn this" button carry the part that is cut.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-08-53
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The message is as quoted at engine.ts:48-49. The After text keeps the limit and says what can still be asked. Tests use the reason code "not-ranked", not the sentence.
- Fix check: safe as proposed. Do not change the reason keys.
- Duplicate of: none

### COPY-08-54
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The column header is "#" with no full term in the cell. Glossary T12 asks for "Rank".
- Fix check: safe with this change: widen the w-10 column, as the finding says.
- Duplicate of: none

### COPY-08-55
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The second sentence restates the first as a guarantee. The thank-you screen already promises a direct reply when an email was given.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-08-56
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The backdrop button's spoken name describes tapping. components/slide-up-dialog.tsx:236 names the same kind of button "Close dialog", with no gesture.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-08-57
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The two descriptions are as described, and components/relays/relay-calendar.tsx:135 already says what each day opens. Filtered views and the calendar view are noindex, so search is not affected.
- Fix check: safe as proposed. Leave the default description alone.
- Duplicate of: none

### COPY-08-58
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The default message repeats "Nothing here yet" and mentions "the desk". The separate message for an unrecognized team or player is passed in and is not affected.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-08-59
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: "Permalink" is the visible link text at line 245, and the same card says "full report" at 182 and 201. The hidden headline after it keeps each link unique.
- Fix check: safe as proposed. Leave the isPermalinkPage prop and the admin screens alone.
- Duplicate of: none

### COPY-08-60
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes, value-movers.tsx:153 and format-toggle.tsx:89
- Reason: Both headers are a bare "Pos" with no full term. war-player-table.tsx:365-366 uses the suggested pattern, and the Th helper in components/chart-kit.tsx:186 accepts nested content.
- Fix check: safe as proposed. The hidden words should be just "Position", without the "Sort by" used in the war table.
- Duplicate of: none

## Not checked
- The live site. No GET requests were made, because every finding is about text in the code.
- How any screen reader speaks these labels, and how the longer words wrap on a phone.
- Text stored in the database.
- The "Smaller cuts" and "Flagged for SEO" lists, which are not numbered findings.
- Tests were searched, not run.
