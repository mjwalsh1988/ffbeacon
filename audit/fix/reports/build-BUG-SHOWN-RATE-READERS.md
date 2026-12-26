Batch BUG-SHOWN-RATE-READERS: every printed share of weeks played is the stored shown rate

DATABASE STEP
No migration, nothing written. draft_value_targets stores the verdict sentences,
so after the deploy rebuild it (or wait for the nightly run). Until then the old
sentences stay on the draft guide and the On The Clock steal badge.

The shared reader (review Part 1, Medium)
lib/projections/shown-availability.ts. Before: a failed read returned an empty
Map, the same as "no row", and dropped chunks already loaded. Now: earlier
chunks stand, and every player in the failed part gets { rate: null, unread:
true }. A player with no row or no stored rate still gets no entry. No caller
shows availability_rate in place of a missing shown rate.

The review asked for a null return. A per-player marker is used instead, so the
Lineups callers compile and behave unchanged and a free agent merge keeps it.

Part 2, items ruled (a)
1. Who Should I Start cards (lib/start-sit/load.ts, types.ts,
   start-sit-card.tsx). Before: a failed read showed the old rate. Now: "Could
   not be loaded", or "Not available" with no stored rate. A missing rate no
   longer hides the beat rate behind "Not enough graded weeks".
2. Reliability tab, Safer floor, meters, breakdown share image
   (lib/breakdown/load-extras.ts). Before: old rate on a failed read. Now: a
   failed read counts as a failed reliability read, so the page says
   "Reliability could not be loaded. Reload the page to try again.", no leader is
   named, and the share image is the load failure one. A missing rate reads "Not
   available".
3. League matchup player window (matchup.ts, types.ts,
   player-detail-dialog.tsx). Before: old rate on a failed read. Now: "Could not
   be loaded. Try again in a minute." or "Not available".
4 and 5. On The Clock "On the field" tile and caveat. Before: the old rate
   (100% for a player at 67% shown). Now the shown rate.
6. Iron Man award. Before: averaged the old rate. Now the shown rate. Saved
   drafts keep their stored award.
   For 4 to 6: the board keeps availability for the model and adds
   shownAvailability and weeksRuledOut. A failed read throws, so no board, pulse
   or award is cached from it. PROJECTION_BOARD_VERSION is otc-proj-3 and
   DRAFT_PULSE_VERSION is otc-pulse-5. The source is the board's resolved source,
   already part of the data fingerprint.
8. Draft value sentence (lib/draft-value/build.ts, verdict.ts). Before: the old
   rate, shown under 80%. Now the shown rate, tested and printed under 80%. A
   failed read throws, so that format keeps its earlier rows.
9. FAAB "Misses time" (signals.ts, outlook.ts, league-faab.ts). Before: the old
   rate printed. Now the shown rate. A missing or unread rate is said in words
   (the review suggested leaving the share out; the task asked for words).

Unchanged
(b): draft value weight, FAAB bid discount, insurance weight, projection
engines. (c): when "Misses time" appears is still decided by the old rate, so a
player who missed time only through ruled-out weeks does not get the line. That
is an owner decision. Item 10 (toughest calls, nothing printed) not changed.

Visitor-facing sentences, new or changed
- "Could not be loaded" (start/sit card)
- "Not available" (start/sit card)
- "Could not be loaded. Try again in a minute." (matchup window)
- "Of the weeks he was projected or ruled out for" (On the field tile)
- "He has only been on the field for X% of the weeks he was projected or ruled
  out for, so price in some missed time."
- "Available for X% of the weeks he was projected for." and "Available for X% of
  the weeks he was projected or ruled out for."
- "His share of weeks played is not available." (draft value and FAAB)
- "Played only X% of the weeks he was projected for." and "Played only X% of the
  weeks he was projected or ruled out for."
- "His share of weeks played could not be loaded." (FAAB)
The two FAAB cases without a share are followed by the existing "Points you
cannot start are points you did not buy."

Left for the Lineups builder
Add one line in lib/league-lineups/build.ts, after availabilityRuledOut in the
player object:
  availabilityUnread: input.shownAvailability?.get(row.playerId)?.unread,
The dialog and type already handle it. Until then a failed read there says "Not
available". No file under lib/league-lineups or the Lineups components was
edited by this piece.

Tests
Added or updated: shown-availability (failed against empty), lineups-parity
(start/sit card figure, missing, unread), matchup, this-week (breakdown),
draft-pulse, projection-board.shown (new), rationale, verdict, FAAB signals.
The other On The Clock factories gained the two new fields. The verdict test
for "Available for" now passes the shown rate.
Not covered by a test: the rendered card and dialog wording, the shown read
inside draft-value/build.ts and the two FAAB callers.

Checks
- npm run typecheck: clean.
- eslint on the changed files and lib/on-the-clock, lib/draft-value, lib/faab:
  clean.
- vitest on lib/projections, start-sit, breakdown, league-schedule,
  on-the-clock, draft-value, faab, league-lineups, the matching component and
  tool folders and app/api/og: 198 files, 2546 tests passed.
- npm run verify:idp-invariant: exit 0.
- Full suite, build and a browser check not run.

Noticed, not fixed
- Review Lows 2 (a null shown rate on the preferred IDP scoring key leaves a
  lower key's figure) and 3 (data.test.ts does not check the reader's
  arguments) are open.

## Lineups side and review lows

This replaces "Left for the Lineups builder" above and closes its "Noticed, not
fixed" entry.

- Lineups window, failed read: lib/league-lineups/build.ts now sets
  availabilityUnread. Before: "Not available". Now: "Could not be loaded. Try
  again in a minute." The free agent merge keeps the marker.
- Low 2: a null shown rate on the preferred scoring key no longer leaves a lower
  key's figure in place.
- Low 3: data.test.ts checks that both share reads get source "sleeper" and the
  accuracy reads' scoring keys. shown-availability.test.ts checks the source,
  season and scoring filters.
- Low 4: the reader's header comment no longer records a fallback.
- Item 10: lib/start-sit/toughest-calls.ts sets availabilityRate to null, with a
  comment. Nothing printed it.
- (c) not touched.

Fit with BUG-LINEUPS-UNPLAYED-ZERO: it shares build.ts, data.ts, their tests,
matchup.ts, types.ts and the player dialog. Its notPlayedYet and nowMs sit beside
the share fields, with no duplicate field. The tests of both pass together.

Tests added: build.test (unread marker), lineup-window-availability.test.tsx
(new: the three window wordings), shown-availability (two), data.test (reader
arguments).

Checks: npm run typecheck clean. eslint on lib/league-lineups,
components/league-lineups and the changed reader and toughest-calls files clean.
vitest on the lineups, schedule, projections, start-sit, faab, draft-value,
on-the-clock, breakdown, tool and app/api/og folders: 199 files, 2551 tests
passed. Full suite, build and a browser check not run.
npm run verify:idp-invariant: exit 0.
