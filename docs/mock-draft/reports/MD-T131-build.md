# MD-T131: beat rate "N/A" in tight cells

## What shows where
- N/A with a description: Draft list table cell (desktop), the stacked stats line under
  a name (phone, and the tray on the Board tab), compare table, draft confirm step.
- Unchanged full words: player card, Best available spotlight card.

## Descriptions (lib/mock-draft/stat-words.ts, beatRateNote)
- Default: He has fewer than 4 games with a projection, so there is no beat rate yet.
- Rookie: This rookie has no games yet, so there is no beat rate.
- Did not play: He did not play in {season} and has too few games to measure a beat rate.
- No stats: Stats are not available for this player, so there is no beat rate.
"Left" from the owner's wording is not used: the rule counts games already played.

## Spoken result
"N/A, button" followed by the description (word order and pauses depend on the screen reader).

## Tooltip pattern
The injury flag's portal tooltip, moved to components/mock-draft/tip-button.tsx and used by
both. Chosen over ValueTooltip, which replaces the name with aria-label, can be clipped by
the tray scroll box, and toggles closed on a tap that also focuses. The bubble now sits at
z-80 so it shows above the confirm step. 44 by 44 press area by pseudo element.
A tab stop is added only on rows with no figure, as the injury flag does.

## Files
- New: components/mock-draft/tip-button.tsx, na-figure.tsx, na-figure.test.tsx
- Changed: components/mock-draft/injury-flag.tsx, player-parts.tsx, board/tray-row.tsx,
  draft/available-row.tsx, draft/compare-dialog.tsx, draft/draft-confirm.tsx,
  lib/mock-draft/stat-words.ts, compare-rows.ts, stat-words.test.ts, draft-help.test.ts

## Decisions
- The player card and spotlight card have room, so they keep "Not enough games yet".
- No beat line is drawn beside an N/A on the stacked line or compare table. The desktop
  table cell still draws its line as before.

## Checks
- npm run typecheck: exit 0
- npx eslint --max-warnings 0 (components/mock-draft and touched lib files): exit 0
- npm test on components/mock-draft, lib/mock-draft, app mock-draft, guard and naming:
  exit 0, 161 files, 2594 tests

## Not verified
Browser, real screen reader, touch device, and the 360 px layout.
