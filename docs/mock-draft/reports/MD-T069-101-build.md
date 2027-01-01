# MD-T069 and MD-T101 build report

## Files

Created:
- components/mock-draft/three-rr-tag.tsx: ThreeRrTag({ explain })
- components/mock-draft/board/round-arrow.tsx: RoundArrow({ round, order })
- components/mock-draft/board/round-arrow.test.tsx
- components/mock-draft/injury-flag.tsx: InjuryFlag({ name, injury, size, rowId }), also exports InjuryShape and placeBubble
- components/mock-draft/injury-flag.test.tsx
- components/mock-draft/injury-section.tsx: InjurySection({ injury })
- lib/mock-draft/injury-words.ts: INJURY_LEVEL_NAMES, currentInjuryText, injurySentence
- lib/mock-draft/injury-words.test.ts

Changed:
- components/info-tooltip.tsx: useTooltipDismiss takes an optional fourth ref for a bubble in a portal. Existing callers are unchanged.

## Where the code or the rules differ from the spec or brief

- lib/injury-history/read.ts only names injuryWords in a comment. The helper is injuryWords in lib/injury-reserve.ts, which is the one used.
- The card key reads "Gray square", not the spec's "Grey square" (American English rule).
- A tap opens the flag and a second tap does not close it (InfoTooltip toggles, which can close on the same tap on a browser that focuses a tapped button). It closes on Escape, a press outside, or blur.

## Decisions where the spec was silent

- InjuryFlag has an extra rowId prop that sets data-row-id and data-row-control="injury" for the row focus keeper (spec 0.8).
- InjuryInfo does not carry the admin's "games before a season counts" threshold. injurySentence takes it as an optional third argument, default 2. The flag uses the default. If an admin lowers it and fewer than two seasons pass the default, every season with a missed game is listed.
- Level 2 or 3 with no season counts reads "Missed games to injury over the last 3 seasons."
- A status that is not an injury prints as the words alone in the card, with no body part or date.
- "Within the last 7 days" counts Eastern calendar days, day 7 included.
- Body part words are lowercased, acronyms kept.
- With no season counts the card draws no table.
- The 3RR tag in the board row head is aria-hidden, because the words beside it already say "third round reversal".

## Checks

- npx tsc --noEmit -p .: clean
- npx eslint on the 9 touched files: clean
- npx vitest run on the 3 new test files: 23 passed

## Unverified

- No browser check: nothing renders these components yet. Look, bubble placement, forced colors, touch and screen reader behavior still need a pass once T054, T055 and T066 use them. Tests run on the repo's fake DOM, which has no layout.
- Data: InjurySection and the flag were tested with made-up InjuryInfo only.

## Waiting for the owner

Nothing.
