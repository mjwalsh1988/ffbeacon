# COPY-03 verification, pass 1

Checked by reading the code and searching the test files (including the two characterization files). No live requests were needed.

### COPY-03-01
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes (also line 516, where OddsTile falls back to the same string)
- Reason: evaluate.ts:766 to 780 sets simulationCause to "chopped" whenever no simulation runs in a chopped league. PerformanceBody handles that cause at trade-verdict.tsx:374, but TheirSide at line 900 checks only gaps.simulation, so it prints "No regular season games left" in mid-season. The engine-switch, not-built and out-of-date causes hit the same false line at 385 to 387.
- Fix check: safe as proposed. No test pins the string. TheirSide already receives gaps, so the chopped tile can be left out there.
- Duplicate of: none

### COPY-03-02
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes. One sibling was missed: lib/league-relay/trade-writeup.ts:388 to 395 has the same fall-through for the Discord post ("No regular-season games are left").
- Reason: simulationGapSentence has no chopped case and falls to the "no remaining games" line. buildTradeCaveats pushes it whenever gaps.simulation is true, and trade-verdict.tsx filters caveats only after the season ends. The false sentence therefore reaches the page, and the relay also appends impact.caveats.
- Fix check: safe with this change: also handle "chopped" in trade-writeup.ts, or the Discord post will state both messages. reasons.test.ts:966 and 967 stay green because season-over and undefined keep the old line.
- Duplicate of: none (same cause as COPY-03-01, different string)

### COPY-03-03
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes
- Reason: page.tsx:1678 renders the default body with a retryHref. retry-evaluation.tsx acts only on a click and has no timer, so "will run again shortly" is false. The limit window is 60 seconds (lib/trade-impact/rate-limit.ts:34), so "Wait a minute" is accurate.
- Fix check: safe as proposed. No test pins it.
- Duplicate of: none

### COPY-03-04
- Verdict: CONFIRMED
- Severity after review: Low (long, but correct; it shows only when a pick's slot is estimated, not under every trade with a pick)
- Location correct: yes
- Reason: One constant feeds the calculator, the graded trade card and Would You Rather?. The After text keeps all four facts: Sleeper's silence, the thirds rule, reuse for later seasons, and that it can change.
- Fix check: safe as proposed. No test pins the wording.
- Duplicate of: none

### COPY-03-05
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The constant is as quoted and is printed after the estimated pick note when both apply. The After text keeps the pricing range and the warning that a specific slot can change the verdict.
- Fix check: safe with this change: "One pick or more has" is awkward to hear. Use "One or more picks have no known slot, so they are priced between an early and a late pick in that round. A specific slot could change the verdict."
- Duplicate of: none

### COPY-03-06
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The constant is as quoted, and the tests named do not read it. partial.test.ts:106 and explanation.test.ts:96 cover the separate explanation text.
- Fix check: safe with this change: the After text reads as a general rule and no longer says this trade has such a piece. Use "One or more players or picks here have no FF Beacon value, so they are left out of the totals and the verdict."
- Duplicate of: none

### COPY-03-07
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The strings are in both files as quoted, and no test pins them. The Would You Rather? copy at verdict-panel.tsx:199 to 204 is deliberately different: it says "the team's own needs" because the player is judging somebody else's trade.
- Fix check: safe with this change: do not copy "Go by what your team needs" into Would You Rather?. Use "Close. Go by what the team needs." there. The same wording also suits signal-check-trade-card.tsx, which shows other managers' trades.
- Duplicate of: none

### COPY-03-08
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The four strings are in formatTip as quoted and no test pins them. The After lines keep the one fact in each and spell out the format names.
- Fix check: safe as proposed.
- Duplicate of: none

### COPY-03-09
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The string is under the sc-share-url label as described. The After text says who can open the link and what it shows, which covers "nothing private".
- Fix check: safe as proposed, with open-builder-characterization.tsx:553 updated together.
- Duplicate of: none

### COPY-03-10
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The placeholder is as quoted, and the field has its own label. The example year is kept only if COPY-03-11 is applied too.
- Fix check: safe with this change: apply together with COPY-03-11 and update open-builder-characterization.tsx:213.
- Duplicate of: none

### COPY-03-11
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: helpId is in aria-describedby on the input, so it is read on focus. The current second part does not say how to find a pick.
- Fix check: safe with this change: keep "characters", since a year is digits and not letters. "Type {minLength} or more characters. In dynasty formats, type a year like 2027 for picks." Update open-builder-characterization.tsx:217.
- Duplicate of: none

### COPY-03-12
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The hint is in an aria-live block and says the same rule twice. The After text keeps the rule and the action.
- Fix check: safe as proposed, with open-builder-characterization.tsx:360 updated.
- Duplicate of: none

### COPY-03-13
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The three sentences are as quoted, with the last one conditional on preselected.
- Fix check: safe with this change: "This one came from the site header" is vague when heard alone. Use "We started with the format from the site header." Update open-builder-characterization.tsx:249.
- Duplicate of: none

### COPY-03-14
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The strings are in all three files, and the hint is the button's description. league-check-builder.tsx:214 says "for this league's format", a slightly different ending. league-check-builder.test.tsx:299 matches only /^Ready to check\./ and would still pass.
- Fix check: safe with this change: update open-builder-characterization.tsx:112 to 114 and league-check-builder.test.tsx:293. The redraft wording needs a new condition: allowsPicks exists in signal-check-builder.tsx, and league-check-builder.tsx has league.isDynasty and league.allowPicks.
- Duplicate of: none

### COPY-03-15
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Both files hold the sentence, and the heading above already promises the verdict.
- Fix check: safe as proposed, with open-builder-characterization.tsx:226 updated.
- Duplicate of: none

### COPY-03-16
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The description is as quoted in the guest slot. The After text keeps both conditions, the benefit and the format detection.
- Fix check: safe as proposed. No test pins this string.
- Duplicate of: none

### COPY-03-17
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The string is as quoted. The After text drops two facts: what the lookup is for, and the privacy promise, which is not on screen in this state because the component returns early at line 530.
- Fix check: safe with this change: "Look up any Sleeper username to import a trade, or save your own. We never post to Sleeper, and league details stay private."
- Duplicate of: none

### COPY-03-18
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: "tap the trade" is in visible copy, and the glossary says not to tell people to tap. The After text keeps both steps and the format note.
- Fix check: safe as proposed.
- Duplicate of: none

### COPY-03-19
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The paragraph is as quoted. The saved public payload includes team labels (lib/signal-check/freeze.ts:100, 101 and 173, shown at v/[shareId]/page.tsx:65), so dropping "and team" from the promise is also more accurate.
- Fix check: safe with this change: "League details stay private. A share link shows only the trade summary, with team names."
- Duplicate of: none

### COPY-03-20
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The template is as quoted. describeDerivedFormat returns text such as "Dynasty PPR Superflex TE Premium", which reads correctly in the After sentence. import-actions.test.ts mocks that function and pins no notice text.
- Fix check: safe as proposed. lib/league-signal-check.ts:243 has a near twin that should be brought into line.
- Duplicate of: none

### COPY-03-21
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Both strings are as quoted and no test pins them. The After text keeps the two-team rule and the count, and reads correctly with a count of 1.
- Fix check: safe as proposed.
- Duplicate of: none

### COPY-03-22
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes. One more was missed: components/trade-ideas/suggestion-evaluation.tsx:199, "Something went wrong. Try again."
- Reason: All strings are at the lines given. Line 827 is the catch of the save and remove handler, so "save that change" fits both actions.
- Fix check: safe with this change: include suggestion-evaluation.tsx:199, and update league-actions.test.ts:248 and league-check-builder.test.tsx:372. Leave signal-scout and breakdown strings alone, since their tests pin different text.
- Duplicate of: none

### COPY-03-23
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The paragraph is as quoted. The After text keeps the failure, the fallback and the warning.
- Fix check: safe as proposed, with league-check-builder.test.tsx:352 updated.
- Duplicate of: none

### COPY-03-24
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Both strings are as quoted. The finding missed two pins: league-check-builder.test.tsx:430 and 446 check "You come straight back to this trade in your league."
- Fix check: safe with this change: update lines 430, 446 and 462. Say "has too many pieces to keep" in place of "is too long to keep", which is unclear. components/league-sign-in-notice.tsx has similar wording under its own test and is separate.
- Duplicate of: none

### COPY-03-25
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The same paragraph is in both files. The After text keeps the source, the direction and the published draft order exception, and uses "original team" as glossary T17 asks.
- Fix check: safe as proposed, with league-builder-characterization.tsx:398 updated.
- Duplicate of: none

### COPY-03-26
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The placeholder is in both files. The filter already matches label, season, originalOwnerHandle and originalTeamName, so "team" is accurate and handle search is unaffected by the wording.
- Fix check: safe as proposed. No test pins it.
- Duplicate of: none

### COPY-03-27
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Both wordings exist at the lines given, and they state one limit.
- Fix check: safe with this change: "full at 6" lacks a noun when heard. Use "This side is full at 6 pieces. Remove one to add another." Update league-builder-characterization.tsx:19 and 529 and league-check-builder.test.tsx:506.
- Duplicate of: none

### COPY-03-28
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Both builders print the sentence once the trade is ready. "Review" does collide with the paid Trade Review name.
- Fix check: safe as proposed, with league-builder-characterization.tsx:637 updated.
- Duplicate of: none

### COPY-03-29
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The string is the empty state for a player list with no filter typed. Players with no price are still listed as "No market value", so the state means the list is empty.
- Fix check: safe with this change: "No players to offer on this roster." avoids claiming that missing values are the cause. Update league-builder-characterization.tsx:383.
- Duplicate of: none

### COPY-03-30
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Both strings are as quoted, and the first is the legend of the radio group. The finding missed that offseason.test.tsx:237 and 238 require both current strings in season, so those tests would fail, not only stop guarding.
- Fix check: safe with this change: update offseason.test.tsx:201, 237 and 238 together, with 201 checking that the new words are absent.
- Duplicate of: none

### COPY-03-31
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Both emptyNote props are as quoted, and the picker labels ("Players you want", "Players you would move") already give the side.
- Fix check: safe as proposed. No test pins them.
- Duplicate of: none

### COPY-03-32
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Both strings are as quoted. describeCount still says "4 of 4 players picked." first, so the reader hears the number, the limit and the next step.
- Fix check: safe as proposed.
- Duplicate of: none

### COPY-03-33
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The three strings are as quoted and no test pins them. The After text loses one meaning in the first line: a named player can be one to get or one to send.
- Fix check: safe with this change: end the first with "Add a player above to see what he costs or brings back." End the second with "Remove one, or trade them separately."
- Duplicate of: none

### COPY-03-34
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The string is long and the useful step is last. "All your synced leagues" would be false, though: the walk counts leagues it could not evaluate in `unreadable` (trade-finder-cross-league.ts:220 to 241), and trade-finder.tsx never shows that count. The walk also stops at 60 leagues.
- Fix check: safe with this change: "We searched every league we could read. No trade adds points to your lineup. Switch to Rebuild to rank by value." with the name still from strategyLabel. Line 1794: "We searched every league we could read."
- Duplicate of: none

### COPY-03-35
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The three strings are as quoted and unpinned. The third is also inexact: clearsContenderFloor (lib/trade-finder/rank.ts:716) rejects flat trades as well as ones that cost points, so "every trade would cost your lineup points" is not always true.
- Fix check: safe with this change: third string "No trade we found adds points to your lineup. Add a player above to see what he would bring back."
- Duplicate of: none

### COPY-03-36
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The errors say "bookmark" while the button says Save and the tab says Saved. The same file already says "Sign in to manage your saved trades." at the next check.
- Fix check: safe as proposed. No test pins them.
- Duplicate of: none

### COPY-03-37
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: All strings are at the lines given, and the three passed to EvaluationState sit under "That is a lot of evaluations in one minute". Windows are 60 seconds, so "Wait a minute" is accurate.
- Fix check: safe as proposed. No test pins them or "Work it out again".
- Duplicate of: none

### COPY-03-38
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The body is in a role="status" paragraph and uses model words. The title above already says the lineup is rebuilt for every remaining week.
- Fix check: safe as proposed. The off-season loading text is separate and stays.
- Duplicate of: none

### COPY-03-39
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: no, corrected to page.tsx:1467 for the live string. The evaluation-states.tsx:65 body is never shown: the only invalid-link use (page.tsx:1665) always passes validated.error.
- Reason: The droppedTokens sentence is live and as quoted. For a stale link the reader actually gets lib/trade-impact/evaluate.ts:289 to 292 ("This trade includes ... Rosters move, so a saved link can go stale. Rebuild it below."), which is already short.
- Fix check: safe as proposed, though changing evaluation-states.tsx:65 has no visible effect. For the live one, prefer "so the trade below is missing part of what was shared."
- Duplicate of: none

### COPY-03-40
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The three strings are as quoted, and "some teams have no projections" matches the everyRosterCovered test in evaluate.ts. The new wording still holds "projections" and "odds", so season-text.ts would still filter it after the season.
- Fix check: safe as proposed. reasons.test.ts:963 to 967 still pass if "out of date" stays.
- Duplicate of: none

### COPY-03-41
- Verdict: NEEDS OWNER INPUT
- Severity after review: Suggestion
- Location correct: yes
- Reason: The label is as described, but it was chosen on purpose. The comment at verdict-tabs.tsx:62 to 66 says "Value" would invite a one-season reader to treat the tab as the verdict, and lib/league-emphasis.ts:49 uses "Trade leverage" for the same idea. Question for the owner: in one-season leagues, should the second tab on a trade evaluation be called "Value" as in dynasty leagues, "Trade value", or stay "Leverage"?
- Fix check: safe if approved. No test pins it. The comments at trade-verdict.tsx:177 and verdict-tabs.tsx should change with it.
- Duplicate of: none

### COPY-03-42
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes (paragraph at 300 to 302, helper at 294)
- Reason: Both lines render the same template in valueTab, and Panel always prints its helper as visible text. The second copy adds nothing.
- Fix check: safe as proposed.
- Duplicate of: none

### COPY-03-43
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Both strings are as quoted. The first is inside an aria-hidden section, so only sighted readers gain from the cut; the footnote is read by everyone.
- Fix check: safe as proposed. No test pins them.
- Duplicate of: none

### COPY-03-44
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The three th cells hold only the short text. The sr-only caption does say "win chance ... before and after this trade", so the full meaning is partly given already, but not in the header cell the glossary asks for.
- Fix check: safe as proposed. It hides title words only, no figures, and keeps the sm:hidden classes on the th.
- Duplicate of: none

### COPY-03-45
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The three strings are as quoted and no test pins them. The third one drops the next step ("Expect to add or ask for something"), which is the useful part for a reader.
- Fix check: safe with this change: third string "This gap is probably too wide to be accepted. Add or ask for something."
- Duplicate of: none

### COPY-03-46
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The string is as quoted. ageDeltaOf (evaluate.ts:484 to 498) also returns null when one side is only picks, where no age is missing at all, so both the Before and the After text can name the wrong cause.
- Fix check: safe with this change: "We cannot compare ages for this trade." is true in both cases.
- Duplicate of: none

### COPY-03-47
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The three detail strings are as quoted, and each is printed after a label that gives the conclusion. asset-notes.test.ts does not pin them.
- Fix check: safe as proposed.
- Duplicate of: none

### COPY-03-48
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: All four closings repeat the label. reasons.test.ts:530 pins a full sentence and 549 pins "which is the trade a rebuilding team wants".
- Fix check: safe with this change: update both tests. The rebuild pair (574 and 581) says "points of trade value", not "points a week", so season-text.ts does not match on that phrase; that is already so today and withoutFinishedSeason removes the status after the season.
- Duplicate of: none

### COPY-03-49
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: Both names are as quoted, and the link repeats under each player with the figure. The new names still begin with the visible label.
- Fix check: safe as proposed.
- Duplicate of: none

### COPY-03-50
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The constant is as quoted. choices-panel.test.tsx:126 passes its own short literal and does not read this constant, and season-view.test.ts:84 and 89 compare against the constant itself, so no test needs a change.
- Fix check: safe as proposed.
- Duplicate of: none

### COPY-03-51
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes. A sibling is in validateProposal, lib/trade-impact/evaluate.ts near line 268: "We cannot price trades in this league yet. See the Overview tab."
- Reason: Both panels are as quoted and "nothing to be measured in" is hard to follow. loadTradeFinderLeague also returns null when a league has fewer than two team cards, so the format is not always the cause, in either wording.
- Fix check: safe as proposed. Leaving out the Overview pointer loses no fact, since it never said what is there.
- Duplicate of: none

### COPY-03-52
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The plural and one-pick forms are in both files as described, and no test pins them. The After text keeps both facts.
- Fix check: safe as proposed, changing lib/would-you-rather/round.ts:511 to 519 together.
- Duplicate of: none

### COPY-03-53
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The line shows meta.beyondWindow, the trades past the 12 returned, so "ranked lower" is accurate and clearer.
- Fix check: safe as proposed. No test pins it.
- Duplicate of: none

## Not checked
- No page was opened and no test was run. "No test pins it" is from text searches of *.test.ts, *.test.tsx and the characterization files.
- Whether the oneBuilder switch is on in production. The code default is off (lib/site-layout/default-settings.ts:307).
- Text stored in the database.
