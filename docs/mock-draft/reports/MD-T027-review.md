# MD-T027 review: personal list orderings

Files: lib/mock-draft/orderings.ts, lib/mock-draft/orderings.test.ts.

Figures marked "measured" come from a scratch script outside the repo: 650
players plus 48 rookie picks, 12 teams, synthetic values, desktop Node.

## Findings

### M1, medium: a rookie pick lands in the wrong place on a ranking board
- Where: orderings.ts 107 to 120 (rookiePickSlots), used at 208. The test at
  orderings.test.ts 176 locks the behavior in.
- Wrong: the slot is a count of players worth at least as much, over the whole
  pool. That count is the same whatever the order is, so a pick always sits at
  the same place in the list. It never looks at the players around it, which is
  what plan 10.3 asks for.
- Failure, measured: a 60 player running backs board. Pick 1.01, worth 9460,
  sits 37th, between running backs worth 7885 and 7825, inside board tier 3.
  Every back around it is ranked 137th or lower overall. Small case: board d
  600, c 700, b 800, then a 900, pick worth 800. The pick sits between c and b,
  ahead of b, so the header claim "a player tied with it stays ahead" (line
  104) is false in any order but FF Beacon's.
- Fix: choose the slot with the fewest players out of place: players ahead
  worth less, plus players behind worth the same or more. One pass per pick
  with a running total. It gives the same result in value order and still
  resists one odd player. Decide equal totals explicitly (suggest the earliest
  slot). Keep "picks never pass each other". Hand-work new expectations for a
  position-only board, a partial board and a tie.

### M2, medium: the All list shows every remaining rookie pick
- Where: orderings.ts 211 to 228 and matchesFilter at 249.
- Wrong: plan 6.3 says the list "always offers exactly one", 10.3 places "the
  next rookie pick", and 10.5 gives the "Rookie picks" chip the job of showing
  every remaining pick. ALL returns all of them, so up to 47 rows that cannot
  be drafted sit in the main list and the tray.
- Failure: in A to Z, 48 pick rows sit in a block among the R names. A screen
  reader user looking for a name goes through 47 rows with no usable Draft
  button, about two presses of "Show 25 more". In value order the rows eat into
  the first pages (measured: 8 undraftable rows in the first 110).
- Fix: under every chip but ROOKIE_PICKS, drop pick rows that are not
  draftable. Keep them in orderPool's rows for the chip. Apply the same rule to
  search under All. Add tests for both chips after some picks are taken.

### M3, medium: rookie picks push up every player's Order number
- Where: orderings.ts 224.
- Wrong: order counts pick rows, so with rookie picks on a player's Order is
  not their rank in the chosen order.
- Failure, measured: the players ranked 40th, 100th, 200th and 400th by FF
  Beacon show Order 41, 108, 221 and 446. On an imported board the member's own
  50th player shows a higher number than on the board. Once M2 hides most
  picks, the gaps have no visible cause.
- Fix: number players only, over the whole pool. Give a pick the number of
  players ahead of it plus one, which is also the "Ranks about 36th overall"
  figure in plan 12.13, and have the interface say "about". Update the test at
  187 and add one that a player's Order is equal with rookie picks on and off.

### L1, low: a missing board or missing format ranks falls back in silence
- Where: orderings.ts 186 and 199.
- Failure: the member picks "My rankings" or the 1QB rankings, the caller fails
  to load the data, and the list shows room FF Beacon order while the control
  still names the other one. Nothing tells the caller.
- Fix: return the order actually applied, or a fellBack flag, in OrderedPool so
  the interface can say so. Cover it in the test at 183 and add one for a
  formatSlug with no formatRanks.

### L2, low: searching "rookie" or "pick" finds no rookie picks
- Where: orderings.ts 223 and 264.
- Failure, measured: both searches return 0 rows. Plan 6.3 words the row "2027
  Rookie Pick 1.01", so a member who hears that and types it gets nothing.
- Fix: match picks against text that includes "rookie pick" as well as the
  number.

### L3, low: A to Z rebuilds search keys inside the comparator
- Where: orderings.ts 169 to 172.
- Failure, measured: 7.8 ms per call against 0.5 ms for the other orders. It
  is not quadratic, but the work repeats after every pick and a phone is
  several times slower.
- Fix: compute each key once before sorting. Callers should also memoize
  orderPool on its inputs, so typing in search only runs filterPool (0.5 ms).

### L4, low: test gaps
- No test for: ADP with rookie picks in the list, a tie in ADP, a tier wholly
  made of skipped players (tiers should go 1 then 3), all rookie picks taken,
  or pruneQueue dropping the rookie token when none are left.
- Fix: add them with hand-worked expectations.

## Rulings on the builder's three calls

1. Fixed Order numbers with gaps: keep. A fixed number is the better reading of
   "rank in the member's chosen order". It tells a drafter how far a player has
   fallen, matches the member's own board, and does not change on every row
   after each pick for a screen reader user. The table already gives the row's
   place in what is left. Two conditions: fix M3, and explain the column in the
   help line under the list, for example "Order is the player's place in your
   chosen order before any picks were made."
2. formatRanks from the caller: accept. This module is pure and cannot load
   ranks. Do not follow the report's advice to pass entries carrying the other
   format's values: rows return those entries, so the player card would show
   the wrong format's value and rank. Pass the room's entries plus formatRanks.
   Placing picks by the room's values is fine. Fix L1.
3. Rookie picks filed under "rookie pick" in A to Z: accept once M2 is fixed. It
   is then one row, under the words the row is read by. A 48 row block there
   is not acceptable.

## Checks

- npx tsc --noEmit -p . : one error, in another agent's file
  (lib/mock-draft/pool-loader.ts 121, TS2339). None in these files.
- npx eslint on both files: clean.
- npx vitest run lib/mock-draft/orderings.test.ts : 19 passed.
