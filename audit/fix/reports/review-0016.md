Review of issue 16: position figures in the trade evaluation

VERDICT
The core fix is correct and is better than what is live. Fix finding 1 before shipping; it is small and is the one new way this change can print a wrong claim. Findings 2 and 3 are older mismatches that sit beside the new figures. They need not block, but issue 606 should ship in the same deploy. Nothing here is a security or data risk.

FINDINGS, MOST SEVERE FIRST

1. Medium. One start in one week is enough to pin a whole position's loss on the wrong player.
Where: lib/trade-impact/evaluate.ts:540-544 (depthCostOf) and lib/trade-impact/asset-notes.ts:250-258.
Both deviations test only "started more than zero weeks". A player who starts once, to cover a bye, passes, and then takes the blame for a drop caused by somebody else.
Scenario, run through the real computeRosterSwap: slots RB, RB, FLEX over 10 weeks. RBs at 15 (one bye), 13, 11 and 6. Send the 6 point RB, receive an 18 point WR. The RB sent started 1 week of 10 and supplied 0.6 points a week. The RB total falls 10.5, because the WR takes the FLEX from the 11 point RB. The page says "It thins your RB. Your RB starters project 10.5 fewer points a week after this trade." and the card of the RB sent says "RB gets worse". The lineup really gains 7.5.
Same fault on the incoming side, by code trace: slots as above, RBs at 15, 13 and 11, receive an 18 point WR and a 6 point RB who starts only the bye week. The arriving RB's card says "RB gets worse", about 10.4 points lost. An arrival cannot make his own position worse. The reverse can happen too: a departing player's card can say his position "gets better" when another departure frees the FLEX.
Exact change:
- In roster-swap.ts return two more records, incomingStarterPoints and outgoingStarterPoints: each traded player's mean points per week while seated (after lineup for arrivals, before lineup for departures). Sum slot.points in the two loops that already count start weeks, and divide by weeks.length.
- In depthCostOf, take outgoingStarterPoints in place of outgoingStartWeeks, add it up by position, and skip a position when that sum is less than half of the gap. Half, not all, because a real starter can leave in the same deal that also brings in a FLEX player.
- In readAsset, replace the "starts" test for a change of 0.5 or more: the player's own starter points must be at least half of the absolute change, and the sign must fit (an arrival with a gain, a departure with a loss). Otherwise print no position note. The two records have to be carried on TeamImpact and passed from trade-outcome.tsx:547-550.
- Add both scenarios above as tests.

2. Medium, older than this change. In an IDP league the headline lineup change leaves defenders out, while the position figures include them.
Where: headline from lib/trade-finder-data.ts:588 (slots with no defensive map) and 159-169 (includeDefenders is not passed), read at evaluate.ts:661-672. Position figures use world.idpReads.slotMap. I checked production: the IDP switch is on.
Scenario, run on the real functions: slots LB and IDP_FLEX, send a 7 point LB who starts, a 5 point DB comes in off the bench. Position changes are LB minus 7 and DB plus 5, weekly lineup change minus 2, headline change 0. With offense untouched the page can say "Your starting lineup does not change." beside "Your LB starters project 7.0 fewer points a week". The gap has no fixed limit: it is the whole defensive effect of the trade. The same player's card says "No projection" and the caveat says he is "priced on value only", though he was projected and started.
Exact change: the full fix is to load defenders and use the IDP slot map in loadTradeFinderLeague. That changes suggestion cards too, so it needs its own issue. For now, in reasons.ts lineupReason, when input.unpricedDefenders is above 0, say "Your starting lineup, not counting defenders," in place of "Your starting lineup" in all four sentences. In evaluate.ts:964-967, leave a player out of unpricedNames when either swap gave him a start-week entry.

3. Medium, older than this change. The headline and the position figures cover different weeks, and nothing tells the reader.
Where: evaluate.ts:661 against 950; sentences at reasons.ts:183-208 and 492, asset-notes.ts:271.
Do they add up? Yes, against the weekly model: the position changes sum exactly to mineSwap.delta, and to the average of the week-by-week strip, in every case I ran. They do not have to match the headline. The headline averages each player over up to six weeks and skips his byes. The position figures average every regular season week left and count a bye as a missed week.
Sizes measured, all without a defender:
- Superflex, flat projections: minus 2 and minus 2, no gap.
- 18 point RB with one bye in 3 weeks, 6 point backup: headline minus 12, RB figure minus 8.
- RB projected 0 for six weeks and 18 for the last four, 8 point backup: headline 0, RB figure minus 4. The page says "Your starting lineup does not change." and "Your RB starters project 4.0 fewer points a week".
- Same shape arriving at WR behind a 10 point starter: headline 0, WR figure plus 3.2.
So "slightly" is right for healthy players early in the season, but a bye late in the season or an injured player with a return date can move it by 4 points or more. A reader would see a contradiction, and the headline sentence today wrongly claims to cover the same remaining weeks.
Exact change: keep both methods, because the card and the evaluation share one headline on purpose. Name the span of each. In reasons.ts:492 end the sentence with "fewer points a week over your 10 remaining weeks" using remainingWeeks(input.weeksConsidered), in place of "after this trade". In asset-notes.ts:271 end with "points a week over the 10 weeks left", with week or weeks by count. Ship approved issue 606 in the same deploy, so the headline names its own weeks.

4. Low to medium, older than this change. A player with no projection is described as if we had measured him.
Where: asset-notes.ts:254-267.
Scenario: send a WR with no projection rows on a roster with other WRs. He is never a candidate, so the change is 0, and his card says "No projection" and then "Not missed ... You have the cover for this." The incoming version says "No lineup gain ... what he adds is depth rather than points." That treats an unknown as zero, which CLAUDE.md forbids.
Exact change: skip the position note when the player has no entry in the start-week record for his direction. Incoming: startWeeks is null. Outgoing: the map was passed, it has no key for him, and asset.isInactive is false (an IR or taxi player should keep "Not missed"). Do not test asset.projPoints, because it is null for every defender (finding 2). Add one test each way.

5. Low. Stale comment.
Where: reasons.ts:73 still says "with the next-man-up gap".
Exact change: "Position a starter is sent from whose starting points dropped most, and the drop in points a week."

6. Low. Test gaps.
The old copied helpers are gone and the new tests call the real computeRosterSwap, depthCostOf and readAsset, so they are real tests. Not covered: superflex, a defender with two positions, a bye week, the position changes summing to delta, and trade-outcome.tsx passing outgoingStartWeeks through. Nothing would fail if line 550 were deleted, because the option is optional and its absence means "he starts".
Exact change: add a computeRosterSwap test with a bye, a superflex and an IDP case that asserts the sum equals delta. Add one TradeOutcomePanel render with a benched outgoing player and a changed position. Make outgoingStartWeeksByPlayer required in readAsset.

THE TWO DEVIATIONS
Both are sound in principle. Removing players who never start cannot change the best lineup, and removing a starter only lowers the total at his own position. Any drop at a position that sent no starter therefore comes from an arrival taking a slot. Sending a starter at one position and a bench player at another, or two for one, hides no loss of starting points. The threshold is the only problem (finding 1). One change of meaning to know about: losing a bench player who covers nobody no longer triggers "It thins a position". That follows from the approved fix.

CHECKED AND CORRECT
- Superflex and FLEX: each seated player counts under his own position. Changes for the superflex case were QB minus 16, WR plus 14, total minus 2.
- IDP: a DL who also plays LB counts under DL even in an LB slot, which matches the position on his card. Dual eligibility decides whether a slot can take him.
- Byes and injuries: a bye is no candidate for that week; a player ruled out is a real zero; IR and taxi players are never seated.
- Best ball: no separate path is needed, since the figures already use the best lineup.
- A position that empties reads as zero in the after record and stays present. No weeks left gives empty records and no note.
- Defenders are scored through projectPlayerWeek with the league's own scoring and idp123 accuracy. This change reads no stored pts column.
- Consumers: nothing still uses positionPointsFrom or applySwap from evaluate.ts. lib/league-relay/trade-impact.ts swaps the before and after records correctly and no relay text prints them. lib/breakdown and the share images do not use these fields.
- Wording: plain ASCII in all six source files, no dashes or curly quotes, and the new sentence is in the plain style of its neighbors.
- Accessibility: trade-outcome.tsx gained one prop. Its markup is unchanged and each figure is still one text node.

CHECKS RUN
- npx vitest run lib/trade-impact components/trade-ideas: 17 files, 248 tests, all passed.
- npm run typecheck: passed with no errors. The board-rail.tsx error did not appear.
- A scratch script outside the repo ran six trades through the real computeRosterSwap and buildOptimalLineup. Its headline figure copies the six-week averaging rule and does not call the loader.
- One read-only production query, for the IDP switch and the position codes in the players table.
- Not checked in a browser. Lint, build and the full test suite were not run.
