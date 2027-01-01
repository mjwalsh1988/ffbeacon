# MD-T020, MD-T022, MD-T024 build report

## Files created (all under lib/mock-draft/)

- types.ts, types.test.ts (MD-T020)
- kinds/dynasty-startup.ts, kinds/index.ts, kinds/dynasty-startup.test.ts (MD-T020)
- rookie-picks.ts, rookie-picks.test.ts (MD-T022)
- order.ts, order.test.ts, roster.ts, roster.test.ts (MD-T024)

## Key shapes for later tasks

- PlayerEntry: playerId, sleeperId, name, position, nflTeam, age, isRookie,
  value, overallRank, positionRank, tier, adp, production, stats, injury.
  RookiePickEntry: classYear, round, slot, estimatedValue. Union tag is kind
  ("player" or "rookie_pick"), field entryId.
- LineupSlots is the On The Clock SlotModel type, so recommend.ts helpers take
  it directly.
- getKind(slug) returns DraftKind or null; listKindSlugs(). formats(loaders)
  and buildPool(input, loaders) take KindLoaders (types.ts).
- validateRoomSettings(input, { formatSlugs?, memberName? }).

## Reuse

- Turn order: seatForPick, pickNoForSeat, isReversedRound.
- Superflex and TE premium: isSuperflexFormat and isTepFormat from
  recommend.ts (slug), plus the is_superflex and te_premium_bonus columns.
- Best ball: isBestBall from lib/rankings-formats.ts.
- roster.ts: thin adapter. assignToSlots and tallyPositions give the open
  counts. assignToSlots returns counts only, so roster.ts places the players
  in the same pass order (tests assert the two agree). buildSlotModel was not
  needed: a room lineup already is a SlotModel.

## Decisions where the plan was silent

- PlayerEntry adds tier (reachScoreFor needs it) and sleeperId (photos).
  value is non-null; adp, production, stats, injury are nullable.
- Seat carries no user id, so it is safe to send to the browser.
- validateRoomSettings: an omitted setting takes its default, a present one
  must be valid, every error is returned. Lineup, if given, must list all 8
  slots. Limits: QB 0-3, RB 0-5, WR 0-6, TE 0-3, FLEX 0-5, SUPER_FLEX 0-2,
  K 0-2, DEF 0-2, at least 1 starter, no more starters than rounds.
- Pool drops K and DEF when the lineup has no spot (plan 10.3).
- Rosters give starting spots to the best overall rank, not pick order.
- nextRookieClassYear takes an override only from 2000 to 2100. From May 1
  Eastern to December 31 the class is the following year.
- Choosing the default format (league, saved, then SF) is left to the setup
  task; DEFAULT_FORMAT_SLUG is dynasty-ppr-sflex.

## Checks

- npx tsc --noEmit -p . : clean
- npx eslint lib/mock-draft : clean
- npx vitest run lib/mock-draft : see reply (all pass)

## Unverified

- Nothing runs against the database; loaders come in a later task.

## Waiting for the owner

- Nothing.
