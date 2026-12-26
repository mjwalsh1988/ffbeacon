Verifier 1 for COPY-06. Code reading only, working tree at commit 25ee174f. No live requests were made, because no finding depends on a live response. Tests were searched, not run. "Pinned" means an existing test or snapshot holds the current text.

### COPY-06-01
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes
- Reason: app/leagues/[league_id]/page.tsx:1580 to 1587 prints the npm command and the league id in a visible paragraph with no admin check. Pre-draft leagues and leagues with no format coverage return earlier (lines 1476 to 1494), so this branch is reached by a normal league with no ranked team. No test holds the text.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-06-02
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes, the caption is lines 1661 to 1671
- Reason: The caption says cyan and purple. PositionRankCell in components/power-rankings-row.tsx:275 to 305 uses the accent and flare-ink tokens, and already adds ", top three" or ", bottom three" in hidden words. The colors named are left over from an older design.
- Fix check: safe with this change: do not write "(seed and result in the playoffs)". components/power-pulse/odds-format.ts:103 to 126 shows "Bracket odds" and "Seed" during the playoffs, "Result" and "Seed" only once the title game is played, and "Last standing" and "Chopped this week" in a chopped league. Write "odds or playoff result" instead. Keep both picks conditions.
- Duplicate of: none

### COPY-06-03
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The th cells at 1680, 1683, 1689 to 1698 and 1706 hold only the short word, which the glossary does not allow. The harm is smaller than stated for Odds, because every Odds cell prints its own labels ("Title", "Playoffs"), and the value cell says "in the league by value". The caption also names Power Pulse score today.
- Fix check: safe with this change: the hidden Odds name must follow the phase. "Seed and result" is wrong during the playoffs, when the cell shows "Bracket odds" and "Seed", and "Title and playoff odds" is wrong for a chopped league. Use one name that is always true, such as "Odds or playoff result". Keep the visible word inside the hidden name.
- Duplicate of: none

### COPY-06-04
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes, the text itself is line 388
- Reason: The page prints pulse_error as stored. lib/league-pulse.ts:694 to 709 writes "traded_picks" and draft ids, lines 758 to 763 write a raw database error message, and lib/league-removal.ts:58 writes "Sleeper league fetch returned null". This is the only screen that reads the column.
- Fix check: safe with this change: drop the words "from Sleeper", because one stored cause is our own save failing. Do not change the stored strings: lib/league-maintenance.ts:135 selects on LEAGUE_NOT_FOUND_ERROR and lib/league-footprint-sync.test.ts, league-maintenance.test.ts and league-removal.test.ts check them. Suggested: "We could not refresh this league, so this may be out of date. Try again in a minute."
- Duplicate of: none

### COPY-06-05
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, lines 217 to 221
- Reason: The paragraph leads with a comparison to Sleeper and puts the facts last. It is accurate, so this is length and tone. A chopped league gets its own sentence through ChoppedAwareIntro, so the new text is not shown there.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-06-06
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes (713 to 715 and 717 to 719)
- Reason: "Left" heads opponent points per remaining week and "Played" heads a rank. The units exist only in sr-only text (lines 765 and 780), so a sighted reader is never told. The panel helper explains only that rank 1 is hardest.
- Fix check: safe with this change: shorten only the ready version of the caption. When the season is over the table has two columns and its own caption at line 700, which must stay different. Check the fit in the 340 px side rail.
- Duplicate of: none

### COPY-06-07
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, both
- Reason: page.tsx:654 and team-season.tsx:212 describe the same "not-scored" state in two ways, and the second says "No Power Pulse row". Neither is false. lib/league-schedule/sos-state.test.ts checks the state name, not the words.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-06-08
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes, lines 482 to 488
- Reason: The text uses "row", "roster number" and "roster numbering". loadMatchup returns "not-found" when the week has no rows or the roster is not in it (lib/league-schedule/data.ts:673 to 678), so the two causes in the new text cover what can happen.
- Fix check: safe as proposed. The Panel helper is optional (components/dashboard-panel.tsx:43), so line 479 can go. The heading still says "roster {number}"; the reviewer flagged that separately.
- Duplicate of: none

### COPY-06-09
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes, lines 55 to 63
- Reason: The two paragraphs are long, and the conclusion is doubtful: seasonLabel comes from the league's own stored season, so the page tells a reader that a league already on file for that season "has not been created" for it. lib/league-readiness.ts:122 to 128 describes the same state more truthfully, as Sleeper not having published the matchups yet.
- Fix check: safe with this change: the proposed text keeps the doubtful claim and removes the "almost never" that softened it. Use "Sleeper has not posted this league's {seasonLabel} games yet. They appear here once it does." The same component is used on the single matchup page (line 470).
- Duplicate of: none

### COPY-06-10
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, lines 80 to 91
- Reason: Two paragraphs and the helper state one rule. The page intro for a chopped league already says it follows who was chopped. The new text keeps the rule and the reason no win chance is shown.
- Fix check: safe with this change: if the helper at line 77 is removed, the local EmptyPanel type must make helper optional (it is a required string at line 182). Otherwise keep the helper.
- Duplicate of: none

### COPY-06-11
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes, lines 104 to 115
- Reason: The text explains internals ("has not produced a row", "refuses to score a week it could not fetch"). The helper at line 101 already says that opponents, records and final scores are present, so nothing useful is lost.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-06-12
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, lines 134 to 144
- Reason: The helper and the first paragraph name the same missing weeks and the second adds a long explanation. Warning a reader that conclusions may change is deliberate (header comment, lines 21 to 27), and the new text keeps that.
- Fix check: safe with this change: do not promise "Reload in a minute". Gaps are fetched again only when the Power Pulse refresh runs, and lib/league-pulse.ts:1511 to 1517 says that refresh backs off after a recent failure. missingWeeks also counts any week with no stored row, including one Sleeper answered with nothing (lib/league-matchups.ts:291), which no reload fixes. Use "We ask Sleeper for them again at the next sync."
- Duplicate of: none

### COPY-06-13
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The string at matchup-table.tsx:409 is as quoted, and its last clause only defends the choice. The new text keeps the live score, 0.0 and held-back facts.
- Fix check: safe as proposed, including the awaiting version for line 408
- Duplicate of: none

### COPY-06-14
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: player-detail-dialog.tsx:171 prints "Not available" beside "Projected points". The project rule and the glossary (T3) ask for "No projection". It is already in words and not shown as zero, so this is consistency only.
- Fix check: safe with this change: also update the header comment at line 15, which says missing figures read "Not available". The dialog is shared with components/league-lineups/lineup-board.tsx, where the new words also fit.
- Duplicate of: none

### COPY-06-15
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, lines 193 to 196
- Reason: The text is as quoted and can be one sentence. No test holds it.
- Fix check: safe with this change: keep the fact that only players who played are listed (lib/league-leaderboards/build.ts:187 drops anyone with no game). Write "Every player who played, rostered or not, in your league's scoring, with the teams that had him and when."
- Duplicate of: none

### COPY-06-16
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The helper is written as a formula. The panel lists the cut line for each position, but the arithmetic there is only in hidden text (components/league-leaderboards/top-tier.tsx:54 to 56), so sighted readers need the rule somewhere visible.
- Fix check: safe as proposed, provided the exact rule is added to "Where these numbers come from" in the same change
- Duplicate of: none

### COPY-06-17
- Verdict: REFUTED
- Severity after review: Suggestion
- Location correct: yes
- Reason: A visitor cannot reach this. LeaderRow is drawn only from view.boards and view.unowned, both built by toLeaders in lib/league-leaderboards/build.ts. Line 187 keeps a player only when games is above 0, and line 211 gives null only when games is 0, so perGame is never null here. The "0.0" is an unused fallback for the type.
- Fix check: not needed for readers. Changing the fallback to words is harmless tidying.
- Duplicate of: none

### COPY-06-18
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes, lines 60 to 64
- Reason: The button has role="switch" and aria-checked, and the label also says "is on" or "is off" and then explains both settings. A screen reader user hears the state twice on every focus. components/league-overview-toggles.test.tsx does not check the label.
- Fix check: safe as proposed. Both visible labels are contained in the new name. Update the code comment at lines 79 to 82, which says the label carries the whole meaning.
- Duplicate of: none

### COPY-06-19
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes (929 to 933, 1077 to 1081, 1327)
- Reason: Each list name is a full description, and each row's own name then repeats the league, status, team count and standing (line 952). "Tap any row" also breaks the style rule.
- Fix check: safe with this change: the snapshot file holds these strings, and the test header (league-results.test.tsx:5 to 9) says the snapshots must stay unchanged for an earlier feature. Update them on purpose and confirm that only these strings differ.
- Duplicate of: none

### COPY-06-20
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The caption at lines 1180 to 1187 says "deep view", and the bookmark column has its own hidden header at line 1213. The wording is unclear but not wrong.
- Fix check: safe with this change: the proposed order note ends "No tag comes last", which can be heard as "no tag is last". Write "Leagues with no tag come last." and keep "Within each type", because the sort is inside each group. Line 631 replaces "your Contenders" for a looked up user; that call does nothing once the words change, so remove it. The snapshot needs a deliberate update.
- Duplicate of: none

### COPY-06-21
- Verdict: CONFIRMED
- Severity after review: Suggestion
- Location correct: yes
- Reason: The helper gives the meaning of the order without saying "ranked by", while the value version at line 1610 does say it. The caption says "ordered by Power Pulse". This is a small wording preference.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-06-22
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, lines 1334 and 1335
- Reason: "Defaulting to", "Tap" and "chips" are all there. No test holds the text.
- Fix check: safe with this change: "Showing @{username}" can be false. The line is fixed server text, while TeamFilter starts on a different team when the link names a roster (lib/league-viewer.ts:93), shows every team when the username is not in the league, and changes as teams are switched. Write "Select more teams to compare." and name the username only when his team is the one selected.
- Duplicate of: none

### COPY-06-23
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, lines 188 to 192
- Reason: The message is inside role="status" (line 184), so all of it is announced, and it says "Click", "chip" and "Toggle". The new text keeps both actions.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-06-24
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, lines 523 to 527
- Reason: The text is as quoted and explains how the picker fills. The new text keeps when teams arrive and what to do now.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-06-25
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, lines 567 to 571
- Reason: "And nothing else" is there. The finding's title is slightly off: "slate" is in the h2 at line 564, not in this paragraph.
- Fix check: safe as proposed. Keep the listWords call, since it joins the weeks into a sentence.
- Duplicate of: none

### COPY-06-26
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The helper describes a subtraction. It is correct, and it is the only place on the panel that defines luck, so a rewrite must not lose the definition.
- Fix check: safe with this change: the proposed text never says what luck is. Write "Luck compares your real record with the record you would have from playing every team every week. Regular season only."
- Duplicate of: none

### COPY-06-27
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, lines 820 to 823
- Reason: The first sentence is a joke and the second carries the information.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-06-28
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, lines 917 to 921
- Reason: The text is as quoted, and the panel's own labels are "Closest game" and "Biggest mismatch" (lines 926 and 934), so the new text matches them.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-06-29
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The five notes are as described, with "The slate", "literal scoring settings" and "a schedule is not a valuation". They are correct but long.
- Fix check: safe as proposed. Keep {engine} as the variable at line 1031: the projection source is chosen by the admin and must not be typed in.
- Duplicate of: none

### COPY-06-30
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, lines 1252 to 1256
- Reason: "Starters array" is visible to readers. The page also regroups the slots by position before drawing them (comment at lines 608 to 612), so a line about slot order does not match what is on screen.
- Fix check: safe with this change: use "The lineup each manager set in Sleeper." and drop "in Sleeper's slot order". Do not copy the other page's notes blindly. Line 1260 has "Sleeper's" typed in while the page reads the resolved source (lib/league-schedule/data.ts:764), so a correct note must pass in the engine name. Line 1274 also covers how often players were available, which must stay.
- Duplicate of: none

### COPY-06-31
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, lines 857 to 861
- Reason: The branch runs only when homeProb is null for an unplayed game, so the short reason is the true one.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-06-32
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, lines 1051 to 1055
- Reason: The second sentence defends the page. The helper at line 1046 already says there are no stored meetings.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-06-33
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, lines 603 and 604 and week-board.tsx:57
- Reason: All three strings say "Tap". No test holds them.
- Fix check: safe as proposed. Keep the leading space in the week-board string, because it is joined to the sentence before it.
- Duplicate of: none

### COPY-06-34
- Verdict: REFUTED
- Severity after review: Suggestion
- Location correct: no, the text is at schedule-empty.tsx:156 but no page shows it
- Reason: ScheduleEmpty is rendered in four places in the app (matchups/page.tsx:408, 498, 508 and 514) and once on the single matchup page (line 470). The kinds passed are no-schedule, missing-weeks, no-projections and chopped. Nothing passes "unpaired", so no visitor sees this message. A team with no opponent is handled by the matchup header (lines 790 to 800) and by matchup-table.tsx:241.
- Fix check: not needed for readers. If the unused branch is kept and reworded, do not blame an odd number of teams, because a playoff bye is also unpaired.
- Duplicate of: none

### COPY-06-35
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes, lines 242 to 246
- Reason: "Scores nothing against nobody" is there. The reason given can also be false: in a playoff week the header on the same page says the team "has a bye or is out of the bracket" (page.tsx:796 to 798), while this line still blames an odd number of teams.
- Fix check: safe with this change: the proposed text repeats the wrong reason in the playoffs. Show only "{team} has no opponent in week {week}.", or pass the playoff flag and give the odd-number reason in the regular season only.
- Duplicate of: none

### COPY-06-36
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, lines 119 to 124
- Reason: The helper at line 99 and the paragraph say the same thing, and the helper says "this week" even for a past week. The list of causes gives no action.
- Fix check: safe as proposed. The Panel helper is optional, so it can be left out in this state.
- Duplicate of: none

### COPY-06-37
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes (128 and 129)
- Reason: The second sentence repeats the first, and the helper says it a third time. The new text keeps which players were counted.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-06-38
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, lines 173 to 177 and 334 to 336
- Reason: The second sentence repeats the first in both copies. The only caller (single matchup page, line 626) never passes isViewer, so readers always get "them".
- Fix check: safe with this change: do not use "Move him to the bench first." It would tell a reader to move a player on someone else's team, and a full bench also needs a drop. Keep the first sentence as it is ("so starting him needs a roster move first") and delete the second, in both copies. That also matches the "Roster move" tag at line 183 and player-detail-dialog.tsx:210.
- Duplicate of: none

### COPY-06-39
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, lines 201 to 205
- Reason: The last clause is hard to follow and the reason stands without it.
- Fix check: safe with this change: keep "that gap" in place of "that total". The line above ends on the gap but also gives the best lineup's total, so "that total" would point at the wrong figure.
- Duplicate of: none

### COPY-06-40
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, lines 367 to 374
- Reason: The caption repeats the headers and describes the layout. On a phone the result and win chance row carries its own words (team-season.tsx:815 to 842 with the inline forms), so the caption is not the only place that names them, as the finding feared.
- Fix check: safe with this change: keep the link to the words in the column, as in "Hard, even and easy compare each opponent's projected points with the middle opponent on this team's schedule."
- Duplicate of: none

### COPY-06-41
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The label is "Beats his number", and the glossary describes this figure as how often he beats his projection.
- Fix check: safe with this change: "Beats his projection" is plainer and matches the glossary. Keep "of the weeks he was projected" in the value, because it says what the percent is out of.
- Duplicate of: none

### COPY-06-42
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, lines 104 to 108
- Reason: The second sentence is as quoted and argues for the page.
- Fix check: safe as proposed. Keep the chopped switch between "scores" and "games" in the first sentence.
- Duplicate of: none

### COPY-06-43
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: "The tag" and "the line under it" depend on seeing the layout. scopeLabel is "this season" or "in week N", so the new sentence reads correctly in both cases.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-06-44
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, lines 520 to 535
- Reason: The items are as quoted and can be shorter without losing a fact.
- Fix check: safe with this change: keep the conditional sentence at lines 523 and 524, which tells readers when free agent weeks are left out.
- Duplicate of: none

### COPY-06-45
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, lines 247 to 249
- Reason: The hint is as quoted and also shows when types other than trades are loaded, where "The feed opens on trades" does not describe the feed.
- Fix check: safe with this change: base the condition on shownTypes (what is loaded), not selectedTypes (what is ticked but not yet applied). Otherwise the hint would describe a feed that has not loaded.
- Duplicate of: none

### COPY-06-46
- Verdict: NEEDS OWNER INPUT
- Severity after review: Suggestion
- Location correct: yes
- Reason: The text is accurate and carries out an owner rule dated 2026-12-22 (file header). A test named "in two short sentences" pins the exact words and limits them to 35 (decision-values-notice.test.tsx:25 to 30), so the present form is deliberate. The notice sits on 13 surfaces, including FAAB bids and waivers, where "Graded" does not fit, and it is also spoken with the verdict. Question for the owner: may the note drop the statement "not {your source}" and become one sentence, "This uses FF Beacon values, because {your source} does not value everything that can be traded"?
- Fix check: risky because "Graded" is wrong for a FAAB bid or a waiver result. If the owner agrees, use the sentence above and update the pinned test.
- Duplicate of: none

### COPY-06-47
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, lines 401 to 403
- Reason: The button's aria-label is "Back to league with all teams side-by-side" and the paragraph beside it says nearly the same. The label also hides the visible text from the screen reader, which a plain button name would fix.
- Fix check: safe as proposed. Do both parts together: change the visible button text and remove the aria-label.
- Duplicate of: none

### COPY-06-48
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, lines 34 to 37
- Reason: The text is as quoted. The new text keeps that values are from the season's end and keeps the date.
- Fix check: safe as proposed. Keep formatEasternDate and the case with no date.
- Duplicate of: none

### COPY-06-49
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes. Line 138 is only in the full version, so the two "not a ranking" lines never show together.
- Reason: The first sentence at line 87 adds nothing. The title is overstated, since one reader sees the statement once, but the shorter text is still correct.
- Fix check: safe with this change: all four snapshots in pre-draft-notice.test.tsx.snap hold these strings and need a deliberate update. The notice is also used on the Power Pulse page.
- Duplicate of: none

### COPY-06-50
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The string is as quoted. The new text keeps the one fact that matters, that change entries need a second sync, which is the rule the comment above it protects.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-06-51
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes (330, 333 and 222)
- Reason: "Window" is used for a date range in all three lines, and the control below says "Load the last N days" or "Load everything on record".
- Fix check: safe as proposed
- Duplicate of: none

### COPY-06-52
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, lines 282 to 284
- Reason: The sentence is hard to follow and also inexact: the entries print one time, "Spotted {date and time}" (lib/league-activity/writeup.ts:828), not a window. The new text matches what is shown.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-06-53
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes
- Reason: The main button shows "Open league" while its spoken name is "Open {name} deep view" (lines 225 to 234). The spoken name does not contain the visible words, which fails WCAG 2.5.3 Label in Name, a level A rule, so this is more than wording.
- Fix check: safe with this change: only league-detail-sheet.test.tsx lines 69 to 74 and 107 to 108 need updating. The league-results.test.tsx lines named in the finding check the table row link (league-results.tsx:1242), a different control that this fix does not touch. Decide whether to change that row name at the same time. For a league waiting to draft, use "Open draft room, {name}" for the same reason. The first open does calculate the league, so "takes a little longer" is fair.
- Duplicate of: none

### COPY-06-54
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The string is as quoted and shows only when there is neither a tag nor a stated reason. "This" or "your" fits the new sentence.
- Fix check: safe as proposed
- Duplicate of: none

### COPY-06-55
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes, lines 116 to 119
- Reason: The second sentence is now untrue as well as technical. The same page says the list can be up to 15 minutes old (page.tsx:466 and 467), and league lists have been kept for 15 minutes since commit f580daa7. The help text is tied to the form by aria-describedby.
- Fix check: safe as proposed. Keep the id league-pulse-help, since the form points at it.
- Duplicate of: none

### COPY-06-56
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, lines 369 to 373 and 480 to 481
- Reason: "Handle" is used beside a field labelled "Sleeper username", and the middle sentence repeats the heading. No test holds either text.
- Fix check: safe as proposed. The field's placeholder also says "handle" (league-pulse-form.tsx:77) and could change with it.
- Duplicate of: none

### COPY-06-57
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The key text is as quoted and longer than a key needs. It is accurate today.
- Fix check: safe with this change: keep "One league syncs at a time" or confirm that the Sync button says it while waiting. The league-results snapshot holds all three strings and needs a deliberate update.
- Duplicate of: none

### COPY-06-58
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The message is as quoted, with two sentences about how the queue works. No test was found for line 368.
- Fix check: safe with this change: keep the two time estimates, as the finding's fix says and its After text does not. At line 231 keep the singular form for one league. "Queues all" is in the snapshot.
- Duplicate of: none

### COPY-06-59
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, lines 187 to 190
- Reason: "Click a name to open its deep view" is there and the first sentence adds nothing. The page test stubs the quick links and does not check this text.
- Fix check: safe with this change: the link at line 200 opens the import for trades already made (#sleeper-import), so write "Grade a completed trade in Signal Check". Keep "None of these starts a sync" unless the owner drops it.
- Duplicate of: none

## Not checked
- No page was opened, so the fit of new text on a phone and how a screen reader speaks it are untested.
- Tests were searched for the quoted phrases, not run. A test that builds a phrase from parts could be missed.
- How often Sleeper answers a week with nothing for a real league (COPY-06-12) was not measured.
- The "Flagged for SEO" and "Left alone" lists in the source file were not verified, because they are not findings.
