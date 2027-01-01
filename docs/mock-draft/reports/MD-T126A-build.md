# MD-T126A build: compare, try him in my lineup, real draft range, 30 day change, stacks

Nobody has looked at this in a browser. It is checked by type check, lint and tests only.
No migration, no database write, no guard or naming test edited, no CSS added.

## Features

1. Compare (player card). "Add to compare" is a pressed or not pressed button. "Compare 2
   players" opens a dialog over the card with one real table, players across, column and row
   header scope. Rows: status (only when someone on it has been drafted), position, NFL team,
   value with a bar, 30 day change, ADP, real drafts, finish, points per game, total points,
   beat rate with the small line, age, injuries, your lineup, take out. A "Best" tag in words
   marks the top figure. Finish is ranked only between players at one position.
   - The list is kept while the reader is in the room, from card to card. It is not saved.
   - Limit 3. With three available players on it, the button says why it cannot add. If one of
     them has been drafted, adding a new player replaces him.
   - Both buttons always stay in the card, so focus has a place to return to. When a column is
     taken out, focus goes to the dialog title. Taking out the last one closes the dialog.
   - A watcher can compare, without the lineup row.
2. Try him in your lineup (player card, for a reader with a team, until he is drafted).
   Sentence, what is still open, lineup cells, and every starter under a disclosure with "New"
   beside him. Uses buildTeamRoster with him added, so it is the lineup the room shows after
   the pick, and it names who would go to the bench.
3. Where real drafts take him (player card, Dynasty market). "In 113 real startup drafts in
   2026 he went from pick 18 to 41." with a bar (role img). The bar's name says only the
   middle pick and the scale, so the range is not read twice.
4. 30 day change (player card and spotlight). "Up 340 in 30 days", "Down 50 in 30 days",
   "Flat, up 12 in 30 days", "No 30 day value history".
5. Stacks (player card and spotlight). Tag and sentence: "Pairs with your quarterback. Josh
   Allen is on your team, and both play for the Buffalo Bills." Also from a quarterback to
   receivers and tight ends already drafted. Free agents and unknown team codes never match.

## Data

- 30 day change: player_value_trends, the nightly table built from player_value_history. FF
  Beacon history runs from 2026-06-13, 199 days. Read for the pool's own source (the same
  constant the pool's values use) and the room's format.
- Flat is the site's existing rule: a move of 2 percent or less, or one that rounds to 0. I
  did not make a second threshold. The table's own check that the 30 days are covered is
  respected, and a player who fails it gets the "no history" words.
- Range: draft_market_adp, startup drafts, this season and last, at least 10 drafts of him,
  newer season first. Checked in the database: no player in one quarterback TE premium has 10,
  so the part is absent there.
- Both are read once in loadPoolPlayers, side by side with the other reads, paged with a
  unique order, and frozen in the pool. If either read fails it is logged and the draft starts
  without that feature. Time added at draft start was not measured.
- Pool size, measured from live data for the first 400 players: trends about 10.6 KB, ranges 0
  to 12.0 KB. Total 10.6 to 22.5 KB by format. Today's real pool is 686 players: 17.5 to
  34.2 KB. Before compression.
- Older rooms have neither field. Nothing is drawn for them, and those compare rows are gone.

## Decisions

- The count is drafts that took him, not all drafts in the group (112, where the group has
  113), since the range comes from those.
- The table scales picks to a 12 team draft, so the card says so. In a 10, 14 or 16 team room
  the pick numbers are not that room's own.
- The season is in the sentence, because last season's drafts are used until this season has 10.
- The middle pick is stored in place of the spread: it is easier to explain.

## For the lead

- Three small additive edits outside my list, needed to pass data in: room/room-shell.tsx (the
  compare hook, the reader's team, two card props) and draft/draft-view.tsx (the reader's picks
  to the spotlight). Spotlight and card files are mine.
- Found, not fixed: spotFor in lib/mock-draft/lineup-spot.ts says "Goes to your bench." when
  the lineup is full and he is better than a starter, though buildTeamRoster would start him.
  The confirm step can then disagree with the new preview. It can also name a different spot
  (the one that fills, not the one he sits in). Suggest the confirm step use previewLineup.

## Files

New in lib/mock-draft: market-words.ts, stacks.ts, lineup-preview.ts, compare-rows.ts,
market-words.test.ts, draft-help.test.ts.
Changed in lib/mock-draft: types.ts, pool-build.ts, pool-loader.ts, pool-loader.test.ts.
New in components/mock-draft: visuals/value-trend.tsx, visuals/draft-range.tsx,
draft/stack-line.tsx, draft/lineup-preview-section.tsx, draft/use-compare.ts,
draft/compare-controls.tsx, draft/compare-dialog.tsx, draft/draft-help.test.tsx.
Changed in components/mock-draft: player-card.tsx, draft/spotlight-card.tsx,
draft/draft-view.tsx, room/room-shell.tsx.

## Checks

- Type check, whole project: no errors.
- eslint on lib/mock-draft, the draft and visuals folders, the card and the shell: clean.
- vitest on lib/mock-draft, components/mock-draft, app/mock-draft, app/api/mock-draft and every
  guard and naming test: 152 files, 2,924 passed, 8 skipped.

## What a browser check should look at

Start a NEW room: older ones have no trend or range.

1. Compare three players at 360 px: three columns beside the labels, long names and
   "Questionable" wrapping inside the cell, no sideways scroll. Likeliest layout problem.
2. Compare with the keyboard: open, Escape closes only the compare dialog, focus returns to the
   Compare button, Take out moves focus to the title.
3. Player card: with the lineup and compare parts on top, is the finish still easy to reach?
4. Range bar in both editions: yellow mark visible on violet, and for a player who always goes
   at pick 1 to 9.
5. Spotlight at 360 and 1280 px with a stack line and a 30 day line.
6. A one quarterback TE premium room: no range part. An old room: nothing new but compare and
   the lineup preview.
7. With a screen reader: the compare table by row and by column, and "Best" read once.
