# MD-T069 and MD-T101 review

Findings: 0 high, 2 medium, 6 low. The quoted sentences for findings 1, 2, 3
and 6 are real output from injurySentence and currentInjuryText. Everything
else comes from reading the code. No browser check was made.

## Findings

### 1. Medium. The words can disagree with the level (pass 2)

lib/mock-draft/injury-words.ts:60 to 80 and 84 to 88.

The level is computed on the server with the admin's thresholds. The words
guess again with the default of 2 games. Two cases:

- Admin sets "Missed games that count a season" to 3. Seasons 4, 4, 2 give
  level 2. The flag says "Repeat injuries. Missed games in 3 of the last 3
  seasons: 4 in 2024, 4 in 2025, 2 in 2026", which is the rule for High risk.
- Admin sets it to 1. Seasons 4, 4, 1 give level 3 because all three count. The
  flag says "Missed 9 games to injury over the last 3 seasons", and 9 is under
  the 12 game rule, so the reason given is not the real one.

Fix: yes, InjuryInfo should carry what the server counted. One number is
enough, with no threshold in the browser and no migration:

- lib/mock-draft/types.ts, InjuryInfo: add `seasonsMissed: number` with the
  comment "Seasons the server counted as missed time, at the admin's threshold".
- lib/injury-history/read.ts: add `seasons_missed` to the
  player_injury_levels select, and set `seasonsMissed: summary?.seasons_missed ?? 0`.
- lib/mock-draft/injury-words.ts: a counted season always has more missed games
  than one that is not counted, so the counted seasons are the `seasonsMissed`
  largest. Sort by gamesMissed descending, take that many, then sort by season
  for the list. "Each of the last 3" applies when seasonsMissed is 3 or more.
- Remove the third argument, the DEFAULT_INJURY_THRESHOLDS import and the
  "missed.length < 2" fallback. Test with thresholds of 1 and 3.

### 2. Medium. "No pattern of missed games" is said when we do not know (pass 2)

lib/mock-draft/injury-words.ts:61.

A player with fewer than two seasons of data can only reach level 1, whatever
he missed. A player whose one counted season has 17 missed games reads "Hurt
now. No pattern of missed games." So does a player with no data at all. Only
the card says the history is limited; the flag, the part used most, claims the
opposite.

Fix: when `limitedHistory` is true, level 1 reads "Hurt now. Limited injury
history. Listed as out, knee." Keep "No pattern of missed games." for a player
with two or more seasons. Add a test for each. This adds a sentence that plan
12.16 and the spec do not list, so the spec line should be updated with it.

### 3. Low. The level 2 sentence and the card's table can contradict (passes 2, 3)

lib/mock-draft/injury-words.ts:76 to 80.

Default thresholds, seasons 4, 4, 1: "Missed games in 2 of the last 3 seasons:
4 in 2024, 4 in 2025". The table in the card shows 1 for 2026, so he missed
games in all three.

Fix: when a season that was not counted has a missed game, say "Missed 9 games
over the last 3 seasons: 4 in 2024, 4 in 2025, 1 in 2026." Keep the plan's
sentence in every other case.

### 4. Low. An open flag that loses its injury keeps taking Escape (passes 1, 2)

components/mock-draft/injury-flag.tsx:142 and 187.

If the injury data refreshes to no level while the tooltip is open, the
component returns null but `open` stays true. useTooltipDismiss keeps its
window listener, so the next Escape is used up with nothing on screen, and a
dialog needs a second press to close. If the level comes back, the bubble opens
by itself. A sentence that changes length while open is also not placed again.

Fix: compute `sentence` before the hooks. Use
`const shown = open && sentence !== null` for useTooltipDismiss, the layout
effect and the portal. Set `open` to false in an effect when `sentence` is
null. Add `sentence` to the layout effect's dependencies.

### 5. Low. The bubble has no edge in forced colors (pass 1)

components/mock-draft/injury-flag.tsx:234.

The bubble is told apart from the page only by its fill. In forced colors the
fill becomes Canvas, the same as the page, and there is no border, so its text
runs into the board text around it. InfoTooltip has a border.

Fix: add `border border-ink` to the bubble. It is invisible in normal colors
and drawn in forced colors.

### 6. Low. A start date in the future reads "Listed this week" (pass 2)

lib/mock-draft/injury-words.ts:41.

`days <= 7` is also true for negative numbers. A start date of 2027-02-03 on
2026-12-31 reads "Listed this week." An impossible date such as 2026-02-31
reads "Listed since Mar 3."

Fix: return null when `days < 0`, and when the parsed date does not print back
as the same YYYY-MM-DD.

### 7. Low. A slow pointer loses the bubble (pass 1, WCAG 1.4.13 hoverable)

components/mock-draft/injury-flag.tsx:11 to 13 and 222 to 235.

There are 8 px of empty space between flag and bubble and 150 ms to cross them.
Someone moving slowly, or with a tremor or a screen magnifier, can take longer,
and the bubble closes. InfoTooltip bridges the same gap with a clear strip. The
150 ms is from the spec.

Fix: keep the delay and add the strip to the bubble:
`before:absolute before:inset-x-0 before:-inset-y-2 before:content-['']`.

### 8. Low. Missing injury data reads as "None reported" (pass 2)

components/mock-draft/injury-section.tsx:5, 12 and 37.

A null or undefined `injury` prints "None reported" with no limited history
note. The pool leaves `injury` out when there is none, and pool-loader.ts does
not load injuries yet, so a player whose data was never loaded, or was dropped
because he is healthy with limited history, is reported as clear.

Fix: make the prop a required `InjuryInfo | null`, with null reading "Not
available". The card route (MD-T065) should pass the entry from
readPlayerInjuries, which returns one for every player it is asked about.

## Rulings asked for

- Second tap does not close the tooltip: acceptable, no change. WCAG 1.4.13 does
  not ask for it. A tap anywhere else closes the bubble, as do Escape and blur.
  Closing on the second tap would need extra state, because one tap can fire
  both focus and click.
- Status wording: injuryWords in lib/injury-reserve.ts is the shared helper, and
  nothing here copies it. It is not what the full profile's Injury report panel
  uses. components/player-profile/injury-status.tsx prints the raw status
  ("Questionable") and formats its own date. The profile reaches injuryWords
  only through notPlayingWords, for the depth chart. Both read the same stored
  fields, and the spec names injuryWords, so no change here.
- Escape inside a dialog: by reading, only the tooltip closes. The tooltip
  listens on window in the capture phase and stops the event. The three dialogs
  that use lib/dialog-layer.ts listen on document. No test mounts the flag
  inside a real dialog, so check it in the browser pass.
- info-tooltip.tsx: the new argument is optional, and callers that leave it out
  behave as before.

## Checks run

- npx tsc --noEmit -p .: clean.
- npx eslint on the 8 new files and info-tooltip.tsx: clean.
- npx vitest run on components/mock-draft, the injury suites in lib, and the
  folders of the other info-tooltip users: 51 files, 438 tests passed.
  preferences-menu-saved.test.tsx mocks info-tooltip, so it does not test it.
- Contrast, worked out from the tokens in app/globals.css: level 1 stroke 7.8 at
  night and 6.0 by day; level 2 fill 15.6 at night, edge 16.0 by day; level 3
  edge 16 in both, plus on flare 6.1; arrow 15.6 at night and 6.1 by day. On the
  reader's own violet: 7.2, 5.9 and 7.2 for levels 1, 2 and 3.
- A temporary test file, lib/mock-draft/zz-review-probe.test.ts, printed the
  sentences quoted above. It has been deleted.

## Not verified

Real screen reader speech, touch, bubble placement and forced colors rendering.
Nothing draws these components on a page yet.
