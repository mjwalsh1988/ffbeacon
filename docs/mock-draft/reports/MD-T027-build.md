# MD-T027 build: personal list orderings

## Files created
- lib/mock-draft/orderings.ts
- lib/mock-draft/orderings.test.ts

## API
- orderPool(entries, choice: OrderingSelection, context) returns
  { rows: PoolViewRow[], skippedBoardPlayers }.
- context: teams, takenEntryIds, rookiePicksTaken, board
  ({ playerIds, tierBreaks }), formatRanks.
- PoolViewRow: key (poolEntryKey), entry, name, order, boardTier, draftable.
- filterPool(rows, { search, filter }), poolFilters(lineup, rookiePicks).
- addToQueue, removeFromQueue, moveUpInQueue, moveDownInQueue, pruneQueue,
  firstAvailableQueued. The queue is a list of entry ids.
- pruneQueue and firstAvailableQueued take the unfiltered rows.

## Reuse of lib/draft-tracker/order.ts
- Reused: searchKey (search and A to Z comparison).
- Adapted: sortBoard and filterBoard take TrackerPlayer, and sortBoard's value
  order sorts by raw value. The mock sorts are written for PlayerEntry.
- Also reused: tierRanges from lib/ranking-boards.ts (tier_breaks are board
  ranks) and remainingRookiePicks from rookie-picks.ts.

## Decisions where the plan was silent
- Order numbers are the place in the whole pool, so they stay put as entries
  are drafted (the shown list has gaps).
- A pick sits behind as many players as have a value at least as high (a tied
  player stays ahead). The same rule serves values, ADP and board orders.
- A later pick never sorts ahead of an earlier one.
- Valueless picks ahead of the first valued pick sit with it. With no pick
  values at all, the picks go to the end.
- A to Z files the pick block under "rookie pick" in the last name alphabet.
- "values" in another format needs formatRanks from the caller. Players not in
  it follow in room order. Picks are still placed using the entries' values, so
  a caller that wants that format's values must pass entries carrying them.
- A board choice with no board falls back to FF Beacon order.
- A rookie pick in a board order takes the neighboring tier, so it draws no
  tier line of its own.
- Search matches names only (not NFL team).

## Checks
- npx tsc --noEmit -p . : no errors.
- npx eslint on both files: clean.
- npx vitest run lib/mock-draft/orderings.test.ts : 19 passed.

## Unverified
- No consumer yet. The board loader must supply playerIds ordered by
  rank_position, id, and tierBreaks only when tiers are enabled on the board.

## Waiting for the owner
- Nothing.
