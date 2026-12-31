Build report: L-DATA-01-1 (rankings hub and boards)

#1031 Already fixed, nothing changed
- Commit 36614f70 (audit 193 to 199) changed it. app/rankings/page.tsx:135 reads "with 30-day movement beside each one". Same in app/api/og/page/[key]/route.tsx:347, app/api/og/rankings/[format]/route.tsx:114 and :186, lib/llms/llms-full-txt.ts:133, app/about/page.tsx:276, app/author/michael/page.tsx:252, app/my-beacon/page.tsx:89 and app/guides/fantasy-football-terms/page.tsx:627. A search of app/ found no "seven-day move" left.

#487 Built
- Files: components/rankings/rankings-view.tsx, lib/rankings/faq.ts, lib/rankings-formats.ts.
- The cap stays at 500. It is stated only on the all-positions view when more than 500 players are ranked. Both numbers come from RANKINGS_OVERALL_ROW_CAP and the full list.
- "Players ranked" now shows the full count (the position count on a position view).
- Checked: every ranked player has a position in the filter (read-only query: WR, RB, TE, QB, K, DEF only), so "Pick a position to see everyone" is true.
- Sentences (cap case):
  "The top 500 players, in one sortable view."
  "Top 500 of 699 players in {format}, sorted by current market value. Pick a position to see everyone. Click any column header to re-sort, or open a player's row for the full breakdown."
  "Nothing here is hand-ranked, and the board is free to read with no account needed. This view shows the top 500 of 699 ranked players. Pick a position to see everyone."
- Format page intro, all cases: "Every ranked player in {phrase}, sorted by ..." is now "Players ranked in {phrase}, sorted by ...".

#486 Built
- File: lib/calculate-trends.ts. high_30d and low_30d are taken from the market series, then the newest row's formula_offset is added. Change, volatility and rank are unchanged.
- Readers checked: rankings-board.ts to rankings-table.tsx, player-profile.ts, beacon-breakdown.ts. All show the range beside the published value; none computes from it in a way this changes.
- Stored rows update at the next trend calculation run. No DATABASE STEP.

#1032 Built
- Files: lib/rankings/faq.ts, components/rankings/rankings-view.tsx.
- The figure is the first row of the full board, on every view.
- Sentence: "Value is a market price, not a points projection. It is what the {source} market says a player is worth to trade for in {format} right now. The most expensive player on the full board is at 12,112. Two players ..." The middle sentence is dropped when there is no value.

Tests added
- lib/rankings/faq.test.ts: top value and missing value; cap sentence and uncapped wording.
- lib/calculate-trends-ties.test.ts: range with a hand adjustment.
- components/rankings/rankings-view-read-failure.test.tsx: capped board heading, note and full count.

Checks
- vitest (faq, calculate-trends, rankings, rankings-formats, rankings-board, components/rankings): 13 files, 135 tests passed.
- eslint on changed files: clean.
- tsc: errors only in files not touched here (lib/league-relay/post.ts, lib/would-you-rather/discord-ingest.test.ts).

Noticed, not fixed
- rankings-view.tsx already had another builder's uncommitted changes (member and Discord CTA slots); edits here are separate and additive.
- rankings-view-read-failure.test.tsx still mocks member-hero-cta and discord-cta-section, which the view no longer imports directly.
- app/rankings/community/page.tsx was not touched.

Review fixes

Finding 1 (movement answer on a capped view)
- lib/rankings/faq.ts: the movement and tier answers say "in this top 500" on a capped view and "on this board" otherwise. The movement answer also states who is counted, because boardPulse applies a 5% value floor, so "players with a full 30 days" was not exact for any source.
- lib/rankings/insights.ts: MOVER_MIN_VALUE_FRACTION is now exported.
- Question 6, exact text (placeholders in braces; {scope} is "on this board" or "in this top 500"; {floorScope} is "at this position" on a position view, else {scope}):
  "Of the {N} players counted {scope}, {rising} gained value, {falling} lost value and {holding} held over the last 30 days. A player is counted with a full 30 days of history and a value, both now and 30 days ago, of at least 5% of the highest value {floorScope}. {riser} is the biggest climber among them at {pct}%, and {faller} the biggest faller at {pct}%."
  The rest of the answer is unchanged.
- Question 2 (tiers), one sentence: "The steepest drop {scope} right now is at {position}, where the fall from tier {n} to tier {n+1} is {drop} points of value."

Finding 2 (hand-ranked claim)
- Question 5, uncapped: "Nothing is held back: the whole board is free and there is no account needed to read it."
- Question 5, capped: "The board is free to read with no account needed. This view shows the top {shown} of {total} ranked players. Pick a position to see everyone."
- Question 1, same claim in other words, also removed: "The order is set by {source} market value and re-sorts every night." (or "every week"). The clause "so it moves with the market rather than with one person's opinion" is gone.

Tests and checks
- lib/rankings/faq.test.ts: capped, uncapped and position wording; no hand-ranked or opinion claim.
- vitest lib/rankings components/rankings: 11 files, 125 tests passed. eslint clean. tsc: errors only in lib/signal-scout/route-helpers.test.ts, not touched here.

Noticed, not fixed
- components/rankings/board-pulse-panel.tsx says "of N with a full 30 days", which leaves out the same 5% value floor.
- Question 3 calls Value "what the {source} market says"; an FF Beacon hand adjustment is part of that value.
