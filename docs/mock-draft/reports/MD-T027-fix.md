# MD-T027 fix: personal list orderings

Files changed: lib/mock-draft/orderings.ts, lib/mock-draft/orderings.test.ts.

## Findings

- M1 fixed. A pick takes the slot with the fewest players out of place in the
  chosen order (ahead and worth less, plus behind and worth as much or more).
  Equal totals take the earliest slot. Picks never pass each other. New
  hand-worked tests: position board, partial board, a tie, and tiers around a
  pick.
- M2 fixed. filterPool drops undraftable pick rows under every chip but
  ROOKIE_PICKS, search included. orderPool still returns every remaining pick.
- M3 fixed. order counts players only, over the whole pool, and is null on a
  pick row. Pick rows carry approxPlace.
- L1 fixed. OrderedPool.fallback names a missing board or missing format ranks
  (null or an empty map).
- L2 fixed. Picks also match "<year> rookie pick <number>", so "rookie",
  "pick", "2027 1.01" and "2027 Rookie Pick 1.01" all find them.
- L3 fixed. A to Z builds each search key once.
- L4 fixed. Added ADP with picks, ADP tie, a skipped tier (1 then 3), all picks
  taken, and pruneQueue dropping the rookie token. 31 tests.

## Decisions where the plan was silent

- approxPlace in A to Z is worked out from the FF Beacon order, since
  alphabetical neighbors say nothing about rank.
- formatRanks is now ignored when formatSlug is null (the type says null is the
  room's own format). Before, a supplied map was applied anyway.
- Under M1, a board that runs close to the reverse of value order can tie
  between the top and a lower slot. The earliest wins, so the pick can show at
  the very top.

## API (lib/mock-draft/orderings.ts)

- orderPool(entries, choice, context): { rows, skippedBoardPlayers, fallback }
  - context: { teams, takenEntryIds?, rookiePicksTaken?, board?, formatRanks? }
  - fallback: null, "board_missing" or "format_ranks_missing". The list is then
    in the room's FF Beacon order; say so in words.
- filterPool(rows, { search?, filter? }): PoolViewRow[]. Always display through
  this, the default ALL chip included.
- poolFilters(lineup, rookiePicks): PoolFilter[]
- addToQueue, removeFromQueue, moveUpInQueue, moveDownInQueue(queue, entryId):
  string[]
- pruneQueue(queue, rows): string[] and firstAvailableQueued(queue, rows):
  PoolViewRow or null. Pass orderPool's rows, unfiltered.
- PoolViewRow:
  - key: string
  - entry: PoolEntry
  - name: string (player name, or "2027 1.01")
  - order: number or null (null on a pick row)
  - approxPlace: number or null (picks only, for "Ranks about Nth overall";
    null on a pick means no market value)
  - boardTier: number or null
  - draftable: boolean

Memoize orderPool on its inputs, so typing in search only runs filterPool.

## Checks

- npx vitest run lib/mock-draft/orderings.test.ts: 31 passed.
- npx eslint on both files: clean.
- npx tsc --noEmit -p .: clean on the last run.
