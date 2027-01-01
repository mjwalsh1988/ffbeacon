# MD-T020, MD-T022, MD-T024 review

Paths are under lib/mock-draft/ unless given in full. "Confirmed" means the
case was run against the code. The rest is from reading the code and plan.

## High

H1. types.ts 474 to 482, RoomPick has no pick time or sequence, and it is
needed to number rookie picks.
- Plan 12.6 says rookie picks are renumbered after a change, removal or
  rollback so they "run in order of pick time". pickNo is not pick time once a
  pick can be removed and filled again.
- Failure: picks 1 to 30 are made, pick 10 is removed, and its team takes a
  rookie pick there. It was made last, so it must get the highest rookie
  number. Nothing in RoomPick says so, and a browser would number it first.
- The rookie number is also inside entryId, so renumbering changes the entry
  id of other picks. The 7.2 payloads (one pick in pick_changed, only pick
  numbers in pick_removed) do not carry those changes, so open browsers would
  drift from the server.
- roster.ts 63 has the same fault: it sorts rookie picks by pickNo and calls
  that "the order taken".
- Fix: add a sequence that goes up with every commit (or madeAt) to RoomPick
  and TeamPick, and sort rookie picks by it. State the renumbering contract
  beside the entry id section: either every browser recomputes ids from the
  sequence, or the event lists each changed (pickNo, entryId). MD-T023, the
  picks table and MD-T038 all depend on this choice.

## Medium

M1. types.ts 448 to 465, parseEntryId accepts ids that cannot be player ids.
- Confirmed: "p:'or-1=1", an upper case uuid, a 1,000,000 character id and the
  array ["p:abc"] all parse as players.
- Failure: a pick request with a non-uuid id reaches a uuid column and returns
  a server error, not a bad request. An upper case uuid parses as canonical
  but matches no pool entry.
- Fix: take unknown, return null unless it is a string, and match a lower case
  uuid exactly. Add these cases to the tests.

M2. types.ts 228 to 235 and 171 to 175, room name cleaning.
- Confirmed: a name of only a zero width space passes, a name with a NUL
  character passes (Postgres text refuses it, so creating the room fails), and
  defaultRoomName cuts an emoji in half at the length limit.
- Fix: run the name through cleanPublicName in lib/public-name.ts, then check
  the length. Cut the default name by whole characters. Test all three.

M3. types.ts 189 to 194 and 240 to 251, the format check is off unless the
caller remembers it.
- Confirmed: with no formatSlugs, "redraft-anything" is accepted.
- Failure: one route that omits the option stores a room with no pool.
- Fix: make formatSlugs required.

M4. types.ts 391 to 411, PlayerEntry cannot sort A to Z by last name (10.1).
- It has only the full name. sortBoard in lib/draft-tracker/order.ts sorts on
  sortName, built from first and last name on the server. "Amon-Ra St. Brown"
  cannot be split safely afterward.
- Fix: add sortName, built with the helper in lib/draft-tracker/order.ts.

M5. types.ts 402, value is a non-null number.
- loadRankedBoard uses 0 when a ranked player has no stored value, so the
  player card's "Dynasty market" group would show 0. The project rule is words.
- Fix: value: number | null, with the pool builder passing null for missing.
  It is a breaking change once the computer drafter and the room are built.

M6. types.ts 564 to 594, buildPool returns only entries.
- Section 15 stores the projection source and capture time with the snapshot,
  and 10.1 shows the date ADP last changed. Neither can leave the loaders.
- Fix: return { entries, projectionSource, adpChangedOn, capturedAt } as a
  PoolSnapshot, and put projectionSource on PoolInput so it is part of the
  cache key.

M7. types.ts 474 to 482, RoomPick cannot draw results or the log.
- Section 15 deletes the pool snapshot when a room finishes and keeps names
  and values on the pick rows. RoomPick has only an entry id, so the results
  page would have nothing to show.
- 13.3 marks a changed pick "(changed)". There is no flag, so the mark is lost
  on reload.
- Fix: add changed, and define the entry fields saved on a pick row (name,
  position, team, value, rank, or the rookie pick fields).

M8. order.ts 61 to 91, next pick ignores picks already made.
- After 12.6 removes pick 10 of 30, the room is on pick 10 and then returns to
  31. nextPickNoForSeat(11, 10, 12, 20, "snake") returns 11 (confirmed), which
  is already made, so "your next pick" and "picks until your turn" are wrong.
- Fix: accept the set of made pick numbers, skip them, and count only open
  picks in picksUntilSeat. Test a refilled hole.

M9. types.ts 45 to 54, some allowed lineups cannot be filled by a computer team.
- Confirmed accepted: K 2 and DEF 2, but 9.3 item 11 allows kickers and
  defenses only in the last two rounds, so two of the four spots stay empty.
- Confirmed accepted: WR 6 in 10 rounds, but maxPositionShare 0.5 stops at
  five. Both break the 9.4 "no empty starting slot" test.
- Fix: limit K and DEF to 1 each, and refuse a lineup where one position's own
  spots pass half the rounds.

M10. types.ts 150 to 168 and 204 to 338, validation is tied to dynasty.
- Section 17 says a new kind is only a definition. validateRoomSettings always
  falls back to the dynasty format, takes the lineup from the slug instead of
  kind.defaultLineup, and never checks supportsRookiePicks.
- Failure: a later redraft kind with no format sent gets a dynasty format, and
  rookiePicks true is accepted for a kind without them.
- Fix: pass the kind's defaults in (default format, default lineup function,
  supportsRookiePicks) and move DEFAULT_FORMAT_SLUG to kinds/dynasty-startup.ts.

M11. roster.ts 69 to 85, superflex can bench a quarterback behind a back.
- Confirmed: SF team with QB rank 3, RBs ranked 5, 8, 12, 15 and 20, and a QB
  ranked 30. The RB ranked 20 gets SUPER_FLEX and the second QB is benched.
  assignToSlots fills SUPER_FLEX with a QB first, so the header's "filling in
  the same order" is wrong here. Only the counts agree, so
  expectConsistent cannot catch it.
- Fix: in the SUPER_FLEX pass take the best leftover QB first, then best rank.
  Add this case to the tests.

M12. types.ts 490 to 500, Seat.badge is a string.
- lib/permissions/badge-styles.ts already defines MemberBadge (style, label,
  roleName), and the badge cannot be drawn from one string.
- Fix: badge: MemberBadge | null.

M13. types.ts 381 to 389, InjuryInfo cannot build the 12.15 sentence.
- The example ends "Listed this week." There is no date. The profile reader
  (components/player-profile/injury-status.tsx) has injury_start_date.
- Fix: add startedOn: string | null.

## Low

L1. types.ts 506 to 532, CpuWeights has no tier gap for the reach penalty.
reachScoreFor needs maxReachTierBreak, so MD-T025 would hardcode it. Add it.

L2. types.ts 497, cpuPlan holds one value. Once "mix" is resolved at the start
the room must show the resolved plan (12.17), and a person's seat has no plan.
Add resolvedCpuPlan: ResolvedCpuPlan | null, or document that the start
overwrites cpuPlan and make it null for a person.

L3. kinds/dynasty-startup.ts 112 to 114, defaultLineup reads the slug, not
format.isSuperflex. A row "dynasty-ppr-2qb" with is_superflex true is labeled
superflex but gets no SUPER_FLEX spot (slug result confirmed). Use the flag.

L4. types.ts 400, age does not say whether it is whole or decimal. youthScore
uses the decimal age when it has one. Carry the decimal age and say so.

L5. types.ts 18 to 25, FormatChoice drops the tight end bonus amount, which
12.13 needs for points. Keep tePremiumBonus beside isTePremium.

L6. types.ts 541 to 546, no type for a member's chosen order. "values" can name
another dynasty format, and a board order needs a board id (10.1). Add an
OrderingSelection before MD-T027 and the member views table.

L7. types.ts 147 to 148 and 204, no validator for a change to live settings.
Passing { cpuAutopick: false } to validateRoomSettings returns defaults for
everything else, which would overwrite the room. Add a partial validator for
LIVE_SETTING_KEYS, or document that callers merge the current settings first.

L8. types.ts 283 to 285, a bad rounds value can add a false lineup error.
Confirmed: rounds 31 with 25 starters reports both, comparing against the
default 20. Skip the lineup check when rounds failed.

L9. roster.ts 47, openStarterCount includes K and DEF. They are held to the
last two rounds, so a room with both never reaches the "every starting slot is
filled" weights in time, and the rookie pick limit counts them. Add a count
without K and DEF for MD-T025.

L10. types.ts, no room status or event payload types for 7.2. Additive, but
define them once here before the routes and the channel hook each write one.

## Rulings on the builder's unplanned choices

- tier and sleeperId on PlayerEntry: accept.
- value non-null: reject, see M5. Other nullable fields: accept.
- No account id on Seat: accept.
- Omitted settings take defaults, every error returned, all 8 lineup slots
  required: accept, with L7 and L8.
- Lineup limits: change, see M9. At least 1 starter and no more starters than
  rounds: accept.
- K and DEF dropped from the pool when the lineup has no spot: accept.
- Best rank fills starting spots, not pick order: accept, except SUPER_FLEX,
  see M11.
- Override limited to 2000 to 2100, and May 1 to December 31 giving the
  following year: accept.
- Default format choice left to the setup task: accept.
- buildSlotModel not used: accept.

## Checks

- npx tsc --noEmit -p . : clean
- npx eslint lib/mock-draft : clean
- npx vitest run lib/mock-draft : 5 files, 58 tests, all pass
