# MD-T101 fix report

All 8 findings in MD-T069-101-review.md are fixed (2 medium, 6 low). None was
rejected.

## Files changed

- lib/mock-draft/types.ts: InjuryInfo.seasonsMissed.
- lib/injury-history/read.ts and read.test.ts: seasonsMissed filled from
  player_injury_levels.seasons_missed.
- lib/mock-draft/injury-words.ts and injury-words.test.ts
- components/mock-draft/injury-flag.tsx, injury-section.tsx,
  injury-flag.test.tsx
- docs/mock-draft/design-spec.md: injury flag and card section wording.

## Findings

1. Words follow seasonsMissed. The threshold import, the third argument of
   injurySentence and the "fewer than 2" fallback are gone.
2. Limited history reads "Hurt now. Limited injury history."
3. When an uncounted season has a missed game, level 2 reads "Missed 9 games
   over the last 3 seasons: ..." and lists every season with one.
4. A flag that loses its injury closes and lets go of Escape.
5. The bubble has border border-ink.
6. A future or nonexistent start date is left out.
7. A clear ::before strip bridges the gap.
8. InjurySection takes a required InjuryInfo | null; null reads "Not
   available".

## Decisions

- The strip is -inset-y-[9px], not the reviewer's -inset-y-2. The new 1 px
  border moves the pseudo-element's origin inside it, so 8 px would leave 1 px
  uncovered.
- "Missed games to injury over the last 3 seasons." now shows whenever no
  missed game is on record (before: only when there were no season rows).
- One existing test used seasons 1, 4, 2 for the plan's level 2 sentence. That
  is now the finding 3 case, so it uses 0, 4, 2.
- read.ts was edited by a script that read the file fresh at write time and
  replaced only the two lines (not the Edit tool).

## Checks

- The new tests failed before the fix (9 failures), then passed.
- npx vitest run on the three injury test files and the folders of the other
  info-tooltip users: 47 files, 404 tests passed.
- npx tsc --noEmit -p .: clean.
- npx eslint on the 8 code files: clean.

## Not verified

No browser check: bubble placement, hover across the gap, forced colors and
screen reader speech. MD-T065 (card route) should pass the readPlayerInjuries
entry to InjurySection, or null when it did not load.
