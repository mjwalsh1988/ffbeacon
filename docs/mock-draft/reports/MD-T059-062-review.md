MD-T059 and MD-T062 review: results view, computer explainer, navigation entry

Counts: 4 high, 11 medium, 11 low. No code was edited.
"RV" is results-view.tsx, "GL" is grade-list.tsx, "LC" is lineup-chart.tsx, all in components/mock-draft/results/. "CE" is components/mock-draft/computer-explainer.tsx.

WHAT A GRADE MEASURES (lib/on-the-clock/draft-grade.ts)

- Market, weight 0.28: FF Beacon value of the player minus the value Sleeper ADP puts on that pick, averaged per priced pick.
- Starting lineup, 0.26: projected points a week. Construction, 0.14: how much of that comes from the team's own players and not from waivers. Reliability, 0.10: how often its starters beat their projections. All three need projections.
- Future, 0.12: share of the team's value held in rookie picks.
- Trades, 0.10: never applies in a mock.
- Each part is 75 percent a curve against the room and 25 percent a fixed mark. A part with no data is dropped and the rest are reweighted.
- With no projections for next season, which is the case now, a grade is 70 percent value against ADP and 30 percent rookie picks held.
- It does not forecast wins and does not say a team is good. It is mostly a comparison inside one room.

HIGH

H1. GL 131, RV 139 to 142: A, A- and A+ can sound the same.
The letter is a bare "A-". Many screen reader punctuation settings skip a hyphen (NVDA's default does; stated from knowledge, not tested here). Case: a member with an A- hears "Grade A". The owner uses a screen reader.
Fix: one small component, components/mock-draft/results/grade-letter.tsx, used in both places. Print the letter once, then the sign with its word: `{letter[0]}{sign && <><span aria-hidden="true">{sign}</span><span className="sr-only">{sign === "+" ? " plus" : " minus"}</span></>}`. It reads "A minus" and nothing is said twice. The review text (GL 147) also opens with "A-, 3rd of 12 in the room."; the summary above it then carries the correct reading. Add tests for A-, A and A+.

H2. GL 118, RV 152: "What the grade means" leads to a line that does not say what it means.
The target says only "Graded against the other teams in this room." Case: an exactly average team scores about 50 on each curved part, which letterFor calls D+. The reader follows the link and learns nothing about why.
Fix: replace the help line with:
"Each grade compares a team with the others in this room. It does not predict wins."
"It compares the value of each player with what that pick usually costs by Sleeper ADP, the average spot where a player is drafted. Rookie picks count too. When projections are out, so do the starting lineup and how often starters beat their projections."
"An average team scores about 50 out of 100, which is a D plus."
Drop "Rookie picks count too." when the room had none. The spec 14 line is marked final, so the lead must accept this change.

H3. Grades cannot be rebuilt from the saved picks. This blocks the page task, not these components.
The market part needs the ADP and value of the whole pool. A pick row saves rank and value but no ADP (0459_mock_draft_picks.sql, SavedPlayer in types.ts), a rookie pick saves only its class year, and the pool is deleted as soon as the last pick lands (server/picks.ts 97, advance.ts 269). No code computes or stores a grade before that. Case: the page grades with today's ADP and values, so a finished draft goes from B to C+ a month later and a copied text or picture no longer matches the page.
Fix: when a room completes, before deletePool, compute the grades and the lineup ranking from the frozen pool and store them with the room (one jsonb column plus the date and GRADE_VERSION). It needs a migration, so it waits for the morning. The view already takes plain data and needs no change. RV 21 to 23 says "Everything comes from the saved picks", which is not true of grades and lineups; correct the comment. If the lead chooses live grading, the page must say "Graded with today's values and ADP."

H4. The grade engine says untrue things about a mock with no projections or no rookie picks.
Checked by running computeDraftGrades with three teams, no pulse teams and no rookie picks:
- It printed "The league's starting lineup could not be read, so construction was not scored." The lineup was read. There were no projections.
- Every team got "Holds no future picks." with 37.5 out of 100 on Future assets at 30 percent of the grade. The exactly average team got a D (46.3), for picks the room never offered.
- "Nobody traded during this draft." shows for every team in every mock.
Fix, all three:
a. The caller always runs computeDraftPulse, with an empty projection board when there are none, and passes its teams to computeDraftGrades. The reasons then read "No drafted player has a projection". Pass lineups as null to the chart in that case.
b. The caller passes a copy of the grade settings with weights.trades 0, and weights.future 0 when the room's rookie picks are off. Do not pass isDynasty false: that switches to redraft weights and says "This is a redraft league".
c. GL 170 to 178: leave out "trades" always, and "future" when no saved pick is a rookie pick. Otherwise (b) prints "Switched off in the grade settings."

MEDIUM

M1. LC 29 to 31 and 100: the chart works out its own rank.
It sorts on points already rounded to a tenth and numbers by position. computeDraftPulse ranks on the unrounded mean, and the grade evidence prints that rank. Case: two teams at 118.0 show 3 and 4 by seat number here, and the other way around in the grade text.
Fix: add `rank: number | null` to LineupRank, filled from DraftPulseTeam.rank. Sort by it and print it.

M2. LC 91, "Weakest spot": it is the spot with the fewest points, not the weakest.
draft-pulse.ts 419 to 429 takes the lowest scoring slot. A kicker or defense scores less than any other spot, so most teams in a room with a kicker would read "Weakest spot: K".
Fix: head the column "Lowest scoring spot". Change the spec 14 header to match.

M3. LC 43 to 45: the points can include players the team did not draft.
When the caller passes rosteredPlayerIds, an empty spot is scored as the best undrafted player. The line says "each team's best lineup".
Fix: "Points a week each team's best lineup is projected to score. An empty spot counts the best player nobody drafted." The second sentence only if the page passes rosteredPlayerIds, which it should, to match On The Clock. The projection source must be resolved through lib/projections/source.ts.

M4. GL 46: "rank and value at the time of each pick" is wrong.
start-room.ts 105 freezes the pool once, when the draft starts. Case: a room paused for two days shows values two days older than the pick.
Fix: "Picks by {name}, with {source} rank and value from when the draft started."

M5. GL 44 to 98: the picks table is likely to run off a 360 px screen.
Four columns, no scroll box, 20 px cell padding, and a rookie pick puts "Not available" in Martian Mono in both number columns. "available" does not break, and break-words does not lower a table cell's minimum width. Estimated from the CSS, not measured.
Fix: for a rookie pick render one cell, `<td colSpan={2} className="text-sm text-ink-muted">Not saved for rookie picks</td>`. Keep ss-fig for figures only, plain text for "No market value". Use `[overflow-wrap:anywhere]` on the player cell. Check at 360 px in the browser pass.

M6. GL 148 to 169: the parts do not show how much each one counts.
The On The Clock list prints "28% of the grade". Here a part worth 14 percent looks equal to one worth 70 percent.
Fix: `{`${Math.round(part.score)} out of 100, ${Math.round(part.weight * 100)}% of the grade`}` as one text node.

M7. GL 138 to 140: the row has no rank, and the list is ordered by rank.
The list is a plain ul, so the order is not announced. The rank is only inside the opened review.
Fix: `{`${ordinal(grade.rank)} of ${ordered.length}, ${Math.round(grade.score)} out of 100`}`.

M8. RV 144 to 147, "Best pick": it claims more than the figure supports.
bestPick is the largest value above ADP price, a bargain. Case: the best player on the team, taken at his normal price, is never it.
Fix: "Best value: {name}, pick {n}." Update spec 14 and the test.

M9. CE 14 to 17: four explainer lines do not match cpu.ts.
- Line 15, "it fills its starting spots first": false. A team may hold 1 rookie pick while spots are open, 2 on a rebuild plan (rookiePickLimit), and the value rule passes over open spots.
- Line 14, "so no roster gets lopsided": half the roster may be one position, and the limits give way when nothing else is left (pastLimits).
- Line 13, "much more valuable": the default bar is 12 percent, and the rule is off when the team must fill a spot in time (mustFillStarter).
- Line 17, "each team leans its own way, so no two drafts match": the owner can set every team to Balanced, and nothing guarantees different drafts.
Fix: use the rewrites in the copy section.

M10. CE: the team plans and timeout picks are missing.
Plan 12.17 lets the owner set Win now, Balanced, Rebuild or Mix, and results print those names as tags. Nothing on the page explains them. The same engine also picks for a person whose time runs out, after their queue.
Fix: add two points, worded in the copy section.

M11. lib/nav-tree.ts 580 to 585: when on, Mock Draft goes last in Tools, not after On The Clock.
applyOrder puts an id the saved order does not name at the end, and the shipped toolOrder does not name it. The builder's test passes only because it uses an empty order. The admin layout form rejects unknown ids, so the owner cannot move it either.
Fix now: apply the order first, then insert: `const ordered = applyOrder(section.children, layout.menu.toolOrder, (c) => c.id); children: mockDraftOn ? withMockDraft(ordered) : ordered`. Test it with DEFAULT_SITE_LAYOUT. Remove this when the tool joins TOOLS_NAV and the site layout lists.

LOW

L1. GL 142 to 144: "Details" is visible but not in the control's name (WCAG 2.5.3), and stays the same when open. Fix: remove aria-hidden, and add `group` to details and `group-open:hidden` to the span.
L2. LC 75: `flex` on summary removes the browser's arrow, so nothing visible says open or closed. Fix: put a "+" or "-" span with aria-hidden before the text, as teams-view.tsx does, switched with group-open.
L3. GL 174: "Trades was left out", "Future assets was left out" is bad grammar. Fix: `Left out: ${part.label}. ${part.why}`.
L4. GL 148: the parts list has no label. Fix: aria-label="What went into the grade".
L5. GL 50 to 61, 85, 88 and LC 82 to 93, 105: text-right and text-sm do nothing. `.ss-table th, .ss-table td` is more specific, so figures sit left. Fix: `!text-right` on number cells, and drop text-sm.
L6. LC 22 and 109 to 111: "DEF", "K" and "TE" are bare codes. Fix: add words to SPOT_WORDS: Quarterback, Running back, Wide receiver, Tight end, Kicker, Defense.
L7. LC 27 and 55, GL 125: two members with the same display name cannot be told apart. Fix: when a label repeats, use "Team 4, Jo", as the copied text does.
L8. LC 27 and GL 125 use the person's name while the Teams view leads with the team name. Fix: print the seat with it, "Team 4, Jo", in both lists. This also settles L7.
L9. LC 47 to 49: "next season's are not out yet" also shows when a read failed or no drafted player has a projection. Fix: the page must not pass null for a failed read. It passes a separate flag and the block says "Lineup rankings could not be loaded. Refresh the page to try again."
L10. RV tests cover no A- grade, no projections with grades, and no rookie picks. Add them with H1 and H4.
L11. The explainer example is not marked as made up. Fix: a line under "Example": "These players are made up."

RULING: the saved picks table

Keep, with changes M4 and M5. The board and the Teams view already list every pick, but neither shows the saved rank or value, and nothing else on the page does. The market part of the grade rests on value, so the reader can check it here. It sits inside a closed disclosure, so it adds nothing to the first read. Plan 12.13 keeps value out of the drafting screens only, so it does not forbid this. Add it to spec 14, block 3.

NAVIGATION

- Off by default: yes. The entry is added only when the third argument is true, the default is false, and no caller passes it. isMockDraftEnabled returns false on a missing row, a broken row or a failed read. "Mock Draft Settings" in the admin list is always visible to admins, which is right: the switch lives there.
- aria-current: same handling as its siblings, through findActiveTrail. On /tools/mock-draft it is marked "page". On /mock-draft/... nothing is marked. Do not add alsoActiveUnder: it would put the Tools sub menu on the room page.
- Group: Tools, correct. Position: see M11.
- The caller must change both of these in the same commit, after /tools/mock-draft exists:
  - components/site-header-controls.tsx 163 and 164: `const [navViewer, siteLayout, mockDraftOn] = await Promise.all([getNavViewer(), loadSiteLayout(), isMockDraftEnabled()]); const navSections = buildNavTree(navViewer, siteLayout, mockDraftOn);`
  - components/app-shell/section-subnav-slot.tsx 17 and 18: the same read and third argument.
  Both must pass the same value, or React's cache misses and the tree is sent to the browser twice.
- Cost and staleness: getMockDraftSettings is cached for one request only, so this adds a database read to every page render. Prerendered pages would also keep the old menu after the switch changes. The caller should read the flag through unstable_cache with a tag that the admin save revalidates, as lib/site-layout/settings.ts does, throwing inside so a failure is not cached.
- Tests: nav-tree, nav-tree-mock-draft and site-layout pass. No guard scans the nav.

COPY (plan 12.18)

- CE 9 "A player is worth more to a team when they fill an open starting spot." Rewrite: "Players who fill an open starting spot move up."
- CE 10 "lean a little more toward", "premium rooms". Rewrite: "In superflex rooms quarterbacks move up a little. In tight end premium rooms, where their catches score extra, tight ends do."
- CE 11 "separates two players". Rewrite: "Between two players of similar value, it leans toward the one who scored more last season."
- CE 12 "slow to reach", draft jargon. Rewrite: "It rarely takes a player ranked far below others at the same position."
- CE 13. Rewrite: "A clearly more valuable player can be picked even when that position is full."
- CE 14. Rewrite: "Each team has a limit at every position."
- CE 15. Rewrite: "A team takes only so many rookie picks, and very few before its starting spots are full."
- CE 17. Rewrite: "It picks from its top few choices, and usually takes the first."
- CE new: "The room owner can set each computer team to Win now, Balanced, Rebuild or Mix. Win now favors players who score today. Rebuild favors youth and rookie picks. Mix picks one of the three at random."
- CE new: "If your time runs out, it takes the first player left in your queue. With no queue, it picks for your team the same way."
- LC 44 "would be projected to score": see M3.
- GL 46: see M4. GL 118: see H2. RV 146: see M8.
- Text from draft-grade.ts also shows here: "in the league", "Their best moment was", "The one to argue about is". On The Clock shares that file, so do not change it in this task. "in the league" is wrong for a mock room; the lead should decide whether to add a wording option.
- No non-ASCII characters, British spellings, "WAR" or DPC names in the files.

CHECKS

- npx tsc --noEmit -p .: one error, lib/mock-draft/server/board-choices.ts 90, another agent's file.
- npx eslint on the reviewed files: clean.
- npx vitest run on their tests, the nav tests and site-layout: 8 files, 70 tests passed. Five guard and naming tests: 49 tests passed.
- Grade behavior in H4 confirmed by running the real function with the default settings.
- Not checked: a browser, a screen reader, forced colors, or 360 px width. Forced colors from reading only: the bars lose their fill, and every figure is still printed as text.
