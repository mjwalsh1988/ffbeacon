# MD-T124 review: the results side

Read from the code and from read only queries on the seven finished rooms. Nothing was opened in a
browser, so spacing and overflow are judged from the code. "MD/" means `components/mock-draft/`.

Totals: 2 high, 8 medium, 10 low, and one decision for the owner.

## High

### H1. The "best" steal is usually a late bench player
`lib/mock-draft/draft-results.ts` line 270 (sort in `stealsOf`).

Steals are sorted by raw places. The bar to be a steal grows with the draft, but the order does not,
so late picks win. This order decides the Steal of the Draft award, the five listed steals, the
headline panel's best picks and the one lamp tile on both share pictures.

Failure case, by the rule run on saved picks (rank only):

| Room | Named the best now | By gap divided by bar |
| --- | --- | --- |
| 2j5mwcfurv | Mason Taylor, ranked 182, taken 229 | De'Von Achane, ranked 43, taken 85 |
| 8m54xgkgf1 | Jayden Higgins, ranked 132, taken 186 | De'Von Achane, ranked 30, taken 78 |
| cypxczknn8 | Dalton Kincaid, ranked 86, taken 132 | Jordan Love, ranked 15, taken 39 |
| n13ex1wjg5 | Jayden Higgins, ranked 145, taken 194 | De'Von Achane, ranked 44, taken 92 |
| 956mb5u3nd | Michael Wilson, ranked 81, taken 141 | De'Von Achane, ranked 30, taken 71 |
| k97z7gwk84 | Fernando Mendoza, ranked 75, taken 132 | De'Von Achane, ranked 30, taken 80 |
| qawv0a6c3k | De'Von Achane | De'Von Achane |

The top pick is different in 6 of 7 rooms. CeeDee Lamb, ranked 2 and taken 15, does not make the
five of room 956mb5u3nd today. A dynasty drafter would not call a round 20 tight end the steal of
the draft.

Fix: sort by `gap / pickBar(place)`, then by gap, then by pick number. Put the comparison in
`pick-value.ts` so the live room uses it too. `bestPicks` follows the steal order already, but its
fill after the steals should use the same measure. Change the comments that say "largest first".
Add a test: ranked 15 taken 39 comes before ranked 182 taken 229. Do this before any version 3 room
is stored, because version 3 steals are read back in their stored order.

### H2. "Best Drafter" goes to a team with a C
`lib/mock-draft/draft-results.ts` lines 57 and 275.

The award is the engine's total over its price, and the grade is not. In 2 of 7 rooms they disagree:
room qawv0a6c3k gives The North Star Award, "Best Drafter", to the team graded C, 7th of 12 (52.5),
and room cypxczknn8 to the team graded C+, 5th of 10. That reader sees "7th of 12 teams" and then a
lamp plate that says Best Drafter. A watcher sees "Best draft" name one team and the plate another.

Fix: in `withOneStealRule` (rename it, as it does more than steals), give `best-drafter` to the team
or teams with grade rank 1, with the metric "Highest grade in the room, 95 out of 100". The function
needs the grades, and both callers have them. With no grades, or with grades switched off, leave the
award out: its metric would tell the grade. `read-results.ts` and `share-card.ts` are where
the switch is applied. Keeping the winner and changing the category to "Most value for the picks they
had" is the smaller fix.

## Medium

### M1. A steal's number will not match the two figures beside it
`lib/mock-draft/pick-value.ts` line 61, `MD/visuals/steal-tag.tsx`, `MD/share/draft-card-image.tsx` line 326.

`gap` is the smaller of the rank gap and the ADP gap. Every place that prints it also prints rank and
place. Example with ADP: ranked 44th, ADP place 100, taken 121st. The tile says "Ranked 44th, Taken
121st, 21 places", and the value chart on the same page says 77 places. It does not show today,
because all seven rooms are version 2 and use rank alone. It starts with the first version 3 room.

Fix: judge and sort with `gap`, and print `place - rank`. Both are stored, so no shape change.
Also add the second half of the rule to `STEAL_RULE_WORDS`: "well past his rank, and past his usual
spot by Sleeper ADP when there is one". Today the chart can show a taller column that is not
a steal, with nothing that explains it.

### M2. Kickers and defenses hand later players free places
`lib/mock-draft/pick-value.ts` line 85.

Their best FF Beacon rank in every dynasty format is 310 or lower down the list, and rooms end near pick 240. So they are
counted in `place` but never in the ranks they are measured against, which is the reason rookie picks
are left out. In a 12 team room with both spots, up to 24 of them go before the end. A player ranked
200 who is the 200th non-kicker taken then shows "24 places after his rank", and the bar there is
34, so a real gap of 10 becomes a steal. No finished room has kickers yet.

Fix: leave kickers and defenses out of the count in `judgePicks` and out of `adpPlaces`. Add a test
with 24 of them drafted before a late pick.

### M3. The Bargain Bin Award still uses the old price
`lib/mock-draft/draft-results.ts` line 61 (`round-steals`).

"Best pick of the round 5 times" is worked out from the engine's price, the floor that nearly every
pick beats. The page then has two meanings of a good pick: a team can win this plate with no steal in
the list under it. Fix: take it out of `SHARED_AWARD_IDS` and filter it from old rooms, or work it out
from our judged picks (best gap divided by bar in each round). The same award went to four teams in
room n13ex1wjg5, so taking it out loses little.

### M4. The headline review contradicts the panel it sits in
`MD/results/headline-panel.tsx` line 147. See the owner decision at the end.

The review ends "Their best moment was Trevor Lawrence at pick 33, worth 4,003 more than that slot
usually costs", under a "Best picks" list made by a different rule. It also says "their" about the
reader's own team, and "pick 33" where the panel says "Pick 3.09".

### M5. Strengths are read out twice
`MD/results/strengths.tsx` lines 65 and 68.

The visible sentence and the chart's `aria-label` hold the same summary, so a screen reader hears
each figure twice in a row, four times over. Fix: the label says only what the picture is:
"Quarterbacks, 12 teams from weakest to strongest. Your team is 2nd from the top." with no value, or
drop the visible sentence to one short line, "2nd of 12 at quarterback", and keep the values
in the label and the table.

### M6. A filled running back spot looks empty on your own team
`MD/visuals/lineup-row.tsx` line 6, used in `MD/teams/teams-view.tsx`.

The RB cell is `border-line bg-violet`. Your own heading is `ss-row-mine`, which is violet, so the cell
is an outline with no fill beside dashed open cells. It is worst in the live room, where open spots
exist. Fix: on the violet row give RB its own fill, for example `bg-ground` with `border-2
border-ink` plus a small inner block, or put the row on a `bg-wash` strip.

### M7. The steals list is still rows of text
`MD/results/awards-panel.tsx` line 101.

Against Game Plan's Spotlight (144 px photo, 36 px name, one hero figure) the best steal
of the room is a 56 px photo with a sentence. Fix: draw the first steal as a full width band with a
144 px photo, the name at 36 px and the places as the display figure. Keep the other four as rows, and
give each a thin track from rank to place, `aria-hidden`, as the words hold the facts. Mark the
reader's own steals with `ss-row-mine`, as every other list on the page does.

### M8. The value chart does not show which picks are steals
`MD/visuals/value-columns.tsx` line 75 and `StoryValue` in `MD/share/draft-card-image.tsx` line 749.

Every pick above the line is lamp, so 1 place late looks the same kind of thing as a steal. In the
seven rooms 36 to 45 percent of picks are lamp, and 9 to 14 percent are steals. Fix: lamp for steals, `bg-wash` with an ink edge for the rest,
and say so in the line above the chart. This differs from the spec's "lamp up", so the lead should
agree first.

## Low

- L1. `MD/results/results-view.tsx` line 274. With grades switched off and no projections, the lineups
  section is left out and nothing says why: the sentence is inside the block that `off` hides. Fix: show
  `NO_PROJECTIONS` in `GradeList` when `off && noProjections`.
- L2. `MD/results/grade-list.tsx` line 174. With no projections, "There are no projections right now" is
  said at the top and then up to three times in every team's details. Spec F55 asks for once. Fix: leave out the
  omitted parts whose reason is `NO_PROJECTIONS`.
- L3. `MD/visuals/table-disclosure.tsx`. Three controls on the page have the same name, "Show as a
  table". Fix: a `label` prop with hidden text after it, such as ": value by pick". `lineup-chart.tsx` has its own
  copy of this block and should use the component.
- L4. `MD/results/strengths.tsx` line 103. The scrolling region has the same name as the section
  around it. Fix: `aria-label="Value and place by team, scrolls sideways"`.
- L5. `MD/visuals/use-first-view.ts` line 35. The awards wipe starts when the first pixel of the list is
  on screen and is over in under a second, so on a phone most plates finish before they are seen. Fix: observe each
  plate by itself.
- L6. `MD/teams/teams-view.tsx` lines 114 and 129. `buildTeamRoster` now runs twice for every team on each render, and
  the live room renders this view on every room event. Spec part 2 asks for one `useMemo` on
  `picks`. Fix: one memo map from seat to roster, read by the heading and the body.
- L7. `lib/mock-draft/server/finish-room.ts` line 49. For an old room a short read of the picks gives wrong
  steals with no error, while `compute` checks the count. Fix: the same `totalPicks` check.
- L8. `lib/mock-draft/draft-results.ts` line 277. The Cliff Edge metric, "Took 9,100 more than the next
  man up at their positions", names no unit and means little to a normal drafter. Fix in `plainMetric`: "Took
  players just before the biggest drop-offs".
- L9. `MD/share/draft-card-page.tsx` line 248. Award titles are paragraphs here and h3 on the results page.
  Fix: h3 on both.
- L10. Not this build's fault, for the computer drafter's owner: De'Von Achane is a steal in six of the seven
  rooms, ranked 30 to 44 and taken 71 to 110, and nobody drafted him in the seventh, cypxczknn8 (not
  checked whether he was in its pool). Computers made 1,533 of the 1,539 player picks and all
  183 steals. One player falling nearly every time reads as a weight to check, and will make the
  award repeat itself.

## The steal rule against live rooms

- Share of judged picks that are steals: 9.2, 10.1, 10.8, 12.5, 13.3, 13.5 and 14.2 percent. Big steals: 3 to 8 a
  room. 8 to 12 teams in each room have at least one. This is inside the 5 to 20 percent target.
- These are by rank alone. No room has been finished under version 3, so the rule with ADP is
  proven only by simulated rooms.
- People made 4 picks in these rooms, and the timer 2. None was a steal. There is not
  enough to say how the rule treats a person. The code makes no difference between the two.
- Rookie picks: left out of every count, in two rooms with 9 and 42 of them.
- Cache: results are read from the database on each request. No data cache holds them, so there is no key to
  version. Versions 1 and 2 go through one reader, and an unknown version throws.

## Spec coverage

Built as specified: F27, F50 to F54, F56, F63, F65, F66, P8, P10, P22, P24, P25. F49 and P9 are
built, with M7. F55 is built, with L1 and L2. P21 uses bars in place of ticks, which shows more.
Different: F64 has a 240 px header where the spec says 180, for the reason in the build report.
Missing: P23's average starter age, which belongs to the live room and has no owner in this build. The
lead should place it.

## For the owner: the sentence under the big grade

Today it says: "C, 7th of 12 in the room. Picked up 28,577 points of value over the market price of
their 18 priced picks. Holds 2 future picks worth 3,129, 5% of everything they own."

It is not clear, and it misleads. The team graded D-, last of 12, is told it "picked up 25,564 points of value".
Every team in the two rooms read gained 15,000 or more, because the price used is a floor.

- Keep: no work, and it stays wrong.
- Hide it in the headline panel: quick, but the details list still says it.
- Reword it in the shared grading code, so both tools say the same. My pick. Compare with the room in
  place of a total: "Got more value from their picks than 9 of the other 11 teams." The same for
  future picks. The grade numbers do not change.

Two notes on the third choice. Stored reviews are fixed text, so the seven old rooms and old On The
Clock drafts keep the old words: hide the review in the headline for results under version 3.
And the headline should leave out the "best moment" sentence, since the panel shows the best picks
itself (M4).

## Checks

- `npx tsc --noEmit -p .`: no errors, run twice.
- `npx eslint` on lib/mock-draft, the results, share, visuals, board and teams folders, the results page,
  app/draft-card and the picture route: no errors or warnings.
- `npx vitest run` on the paths in the brief with the guard and naming tests: 1,548 pass, 6 fail. All
  6 are in `lib/mock-draft/server/room-service.test.ts`, which another agent is editing.
- No hex color, rgb, gradient or rounded class in the reviewed folders, apart from one CSS string in
  a test. No chart library: package.json gains two scripts and no dependency.
