# MD-T126A fix report

All findings in MD-T126A-review.md are fixed except L4. No database change, no guard or
naming test edited. Nothing was looked at in a browser or with a real screen reader.

## Findings

- H1: spotFor now returns previewLineup's starters, index and words. No caller changed.
- M1: the spotlight shows previewLineup's words when he would start with no open spot.
- M2: slide-up-dialog.tsx wraps Shift+Tab from anything at or before the first item, and the
  backdrop is out of the tab order. The Compare button is focused before the dialog opens,
  so focus returns to it in browsers that do not focus a clicked button.
- M3: picks are converted to the room's team count on the card, range bar and compare table.
  Each shows "Pick numbers are set to this room's N teams." The bar's scale now ends on five
  rounds of the room.
- M4: each of the two reads is tried twice. After two failures the draft starts without it and
  every pool entry carries trendUnread or realDraftsUnread, saved in the pool as injuryUnknown
  is (a pool level field would have needed a new column). Nothing is said on screen. The pool
  is built per room and not cached.
- M5: the middle pick is one line of text, "His middle pick is 27, the narrow mark on the
  bar." The whole bar is aria-hidden.
- L1: no trend rows leaves the change out.
- L2: a newest trend row over 3 days old leaves the change out and is logged.
- L3: the ValueTrend comment is corrected.
- L4: not done, by lead ruling. lib/draft-value feeds another model. After launch item.
- L5: no stack line for a player another team drafted.
- L6: the announcer says who was taken off the compare list.
- L7: summary counts as focusable.
- L8: the range bar's left edge is capped.

Also fixed, not in the review (same class as L5): the compare row "Your lineup" said where a
player another team had drafted would start. It now says "Already drafted".

## Files changed

- lib/mock-draft: lineup-spot.ts, market-words.ts, compare-rows.ts, pool-loader.ts,
  pool-build.ts, types.ts, and the tests lineup-spot, market-words, draft-help, pool-loader.
- components: slide-up-dialog.tsx, slide-up-dialog.test.tsx (new).
- components/mock-draft: player-card.tsx (new required teams prop), visuals/draft-range.tsx,
  draft/compare-dialog.tsx, draft/compare-controls.tsx, draft/use-compare.ts,
  draft/spotlight-card.tsx, draft/draft-view.tsx, and the tests player-card, draft/draft-help,
  draft/draft-view, draft/parts.
- One line each outside the list, to pass data in: room/room-shell.tsx (teams) and
  draft/draft-view.tsx (lineup).

## Checks

- npm run typecheck: clean on the last run. An earlier run showed one error in
  lib/mock-draft/supply-level.test.ts (not mine), gone since.
- eslint on the files above: clean.
- vitest on lib/mock-draft, components/mock-draft, the two dialog tests, guard and naming:
  149 files, 2,427 passed.
- The new tests were not run against the old code, so "failing before the fix" is by
  reading, not observed. The Shift+Tab and summary tests add a small tab order stand in,
  because the fake DOM has none.
