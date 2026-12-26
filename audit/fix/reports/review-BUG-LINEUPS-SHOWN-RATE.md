Review: BUG-LINEUPS-SHOWN-RATE
2026-12-26. No code changed, nothing written to the database.

PART 1 VERDICT: pass after fixes. One Medium, three Low.
The figure is right and comes from the right row. What is left is how a failed read is worded.

FINDINGS

1. Medium. A failed read is shown as "Not available".
   lib/projections/shown-availability.ts lines 62 to 65 catch the error, log it and return an empty
   Map, the same answer as "no row". The code knows the difference there and throws it away. It also
   drops chunks that had already loaded. Before this piece the window would have shown the old rate.
   In practice it is rare: loadAccuracy reads the same table beside it and throws, so a full outage
   fails the page before the window opens.
   Fix:
   - shown-availability.ts line 35: return Promise<Map<string, ShownAvailability> | null>, and line 64
     return null.
   - lib/league-lineups/build.ts line 116: allow null, and set a new optional
     availabilityUnread: true on the player when the map is null (undefined still means not passed).
   - lib/league-lineups/data.ts line 926: a null from either read must stay visible. Free agents take
     their own read's result, so do not spread null into an empty map.
   - lib/league-schedule/types.ts: add availabilityUnread?: boolean beside availabilityRuledOut.
   - components/league-schedule/player-detail-dialog.tsx line 199: when it is set, print
     "Could not be loaded. Try again in a minute."
   - The other three callers (part 2, rows 1 to 3) must handle null in the same change.

2. Low. A null shown rate on the preferred scoring key can leave a lower key's figure in place.
   shown-availability.ts lines 53 to 55: chosen moves to the better row, then "continue" leaves the
   worse row's entry in out. Fix line 55:
     if (row.shown_availability_rate == null) { out.delete(row.player_id); continue; }
   Not reachable today: no blended row has a null shown rate, and no player holds rows under both
   pts_ppr and idp123.

3. Low. No test checks what the reader is called with. data.test.ts mocks loadShownAvailability with a
   fixed answer, so a wrong source or scoring key would pass. Add expectations that both calls get
   source "sleeper" and the same scoring keys as the accuracy read. shown-availability.test.ts also
   ignores its filters: assert .eq("source", ...) and .is("season", null).

4. Low. The header comment in shown-availability.ts lines 7 to 9 records the fallback in the other
   callers as intended. Update it when part 2 rows 1 to 3 are fixed.

CHECKED AND CORRECT
- Live rows (season null, sleeper, same in PPR and half PPR), old rate then shown rate:
  Hurts 1, 0.6707 (window: 67%). Jackson 1, 0.6659 (67%). A.J. Brown 0.961, 0.6456 (65%).
  Josh Allen 1, 1, no weeks ruled out (100%, and the sentence leaves out "or ruled out").
  Read from the code and data, not opened in a browser.
- Every blended row has a shown rate (sleeper: 878 rows in each offensive scoring, 1,868 idp123), so
  nobody loses a figure.
- Source: both calls pass the projectionSource already resolved for the page. No literal source.
- No second computation: the stored column is read as it is.
- Model math: accuracy still feeds projectPlayerWeek and reliabilityMultiplier. The test compares
  projected points with and without the shown map.
- Row cap: 300 ids a chunk, at most two scoring keys, so 600 rows at most.
- Cache: the builder is right. The page is force-dynamic and nothing stores loadLineupView. The only
  cache under lib/league-lineups is React cache() on the season read, which lasts one request and does
  not carry this figure. No key to version.
- Wording and accessibility: the value is one string in one node, with the existing sentences.
- Tests that fail without the change, by reading (the change was not reverted to prove it): both
  build.test.ts cases expect 0.67 and null where the old code gives 1, and data.test.ts expects 0.5 and
  0.67 where the old code gives null, because its accuracy mock is empty.

CHECKS RUN
- npm run typecheck: clean.
- eslint on the five files: clean.
- vitest lib/league-lineups, lib/projections, components/league-lineups: 30 files, 374 tests passed.
- vitest lib/start-sit, lib/breakdown, lib/league-schedule, components/league-schedule: 35 files, 516
  passed.
- npm run verify:idp-invariant: exit 0, "every sampled ordinary league is identical".
- Full suite and build not run.

PART 2: EVERY OTHER PLACE
Basis. build-M-DATA-03-1.md: "a separate displayed figure"; availability_rate and every multiplier stay
the same, "so Power Pulse, Positional WAR, draft value and FAAB do not move". Migration 0411: the shown
column is "for display only". The same report lists On The Clock's "On the field" as a follow-up, and
calls the FAAB sentence "accurate for that column". So a printed share must be the shown rate, and a
weight keeps the old one.

Rows 1 to 3 show the right figure today. The old one appears only when the shown read fails.

1. Who Should I Start, player cards. Ruling (a).
   Reader sees "Share of weeks played" 67% for Hurts. On a failed read: 100%.
   Fix: lib/start-sit/load.ts line 700, drop "?? weekData?.availabilityRate".
   Required with it: app/tools/who-should-i-start/start-sit-card.tsx line 321 requires a non-null rate
   before it shows the beat rate. Left alone, a missing rate would hide the beat rate and print "Not
   enough graded weeks yet (36 of N)", which is false. Remove line 321 from hasReliability, and at line
   467 print "Not available" when the rate is null.

2. Who Should I Start Reliability tab, the "Safer floor" sentence, the comparison meters, and the
   breakdown share image, which loads the same data. Ruling (a).
   Reader sees 67% for Hurts. On a failed read: 100%, and the floor call is scored on it.
   Fix: lib/breakdown/load-extras.ts line 827, drop "?? acc.availabilityRate". The tab (line 198) and the
   verdict (lib/breakdown/verdict.ts line 136) already word a missing figure, and the metrics leave a
   null out. The engine keeps line 744 as it is.

3. League matchup player window. Ruling (a).
   Reader sees "Played 67% of the weeks he was projected or ruled out for." On a failed read: "Played
   100% of the weeks he was projected for."
   Fix: lib/league-schedule/matchup.ts line 322, drop "?? accuracy?.availabilityRate". The dialog already
   says "Not available". Add finding 1's flag here too.

4. On The Clock, "On the field" tile. Ruling (a). WRONG TODAY.
   Reader sees "100%, Of the weeks he was projected to play" for Hurts (shown 67%) and Malik Willis
   (shown 58%). The live cached board holds 1 for Hurts.
5. On The Clock caveat. Ruling (a). WRONG TODAY.
   "He has only been on the field for X% of the weeks he was projected to play" appears under 80%.
   It never appears for Hurts or Willis. For Jimmy Horn Jr. the rate is 78% where the shown rate is 71%.
6. On The Clock Iron Man award, "Starters available X% of weeks". Ruling (a). WRONG TODAY. Not on the
   builder's list.
   lib/on-the-clock/draft-pulse.ts lines 399 and 400 average the old rate and awards.ts line 863 prints
   it. All 22 saved drafts that carry this line say 100%. The winner can change with the fix, because
   the award ranks on the same figure.
   Fix for 4, 5 and 6 together:
   - lib/on-the-clock/projection-board.ts: add shownAvailability: number | null and weeksRuledOut to
     PlayerProjection (line 116). Load loadShownAvailability(supabase, playerIds, scoringBase, source) in
     the Promise.all at line 341 and set the fields at line 401. Keep availability for the model. A
     failed read must not be stored: throw, or skip the cache write.
   - Line 77: bump PROJECTION_BOARD_VERSION to "otc-proj-3". It is part of the scoring signature, the
     open-room etag and the pulse cache key, so all of them rebuild.
   - lib/on-the-clock/pulse-service.ts line 445: av: p.shownAvailability.
   - lib/on-the-clock/draft-pulse.ts lines 399 and 400: use p.shownAvailability. Bump
     DRAFT_PULSE_VERSION (line 75).
   - app/tools/on-the-clock/player-spotlight.tsx line 458: "Of the weeks he was projected or ruled out
     for". lib/on-the-clock/rationale.ts line 640: "of the weeks he was projected or ruled out for".
   - Saved drafts keep their stored award. Changing them is a separate step, and
     scripts/repair-draft-snapshot-grades.ts is another builder's work, so it was not looked at here.

7. On The Clock insurance weight, lib/on-the-clock/marginal.ts lines 374 and 375. Ruling (b).
   1 minus the old rate is the chance the starter is missing. It moves a score and prints no share.
   Keep p.availability.

8. Draft value sentence on the draft guide and in the On The Clock steal badge. Ruling (a) for the
   sentence. WRONG TODAY.
   lib/draft-value/verdict.ts lines 135 and 136 print "Available for X% of the weeks he was projected
   for" under 80%. Of the 3,576 stored rows with a PPR accuracy row, 28 fall under 80% on the old rate
   and 844 on the shown rate, and 24 of the 28 are more than half a point off the shown rate. Malik
   Willis is listed as a steal in dynasty PPR superflex with no mention that he has played 58%.
   Fix:
   - lib/draft-value/build.ts line 146: also select shown_availability_rate and weeks_ruled_out, and
     carry them in the map at line 158.
   - lib/draft-value/build.ts line 679: pass them to buildVerdict in the context argument, leaving
     engine.ts and its availabilityRate input alone.
   - lib/draft-value/verdict.ts line 135: test and print the shown rate, and say "projected or ruled out
     for" when weeks ruled out is above 0.
   - The sentences are stored, so rebuild draft_value_targets after the deploy or wait for the nightly
     run. draft_value_targets.availability has no reader found and can stay.
   The weight in lib/draft-value/engine.ts lines 216 to 220 is (b): keep the old rate.

9. FAAB "Misses time" signal, lib/faab/signals.ts line 140, fed by lib/faab/outlook.ts line 490 and
   lib/faab/league-faab.ts line 1287.
   Reader sees "Played only 78% of the weeks he was projected for" for Jimmy Horn Jr. (shown 71%), and
   nothing at all for Malik Willis (old 100%, shown 58%).
   - The printed share: ruling (a). Add shownAvailabilityRate and weeksRuledOut to AccuracySignalInput
     (line 27), fill them in both callers with loadShownAvailability under the same scoring key and
     source as the accuracy read, and print them at line 140 with "projected or ruled out for". With no
     shown rate, keep the label and the second sentence and leave the share out.
   - The bid discount, lines 132, 133 and 142: ruling (b). Keep the old rate.
   - Whether the signal should also appear for a player who missed time only through ruled-out weeks:
     ruling (c), owner decision. Today it appears when the old rate is under about 81% (the default
     settings; the live settings row does not override them). On the shown rate 178 more offensive
     players and 236 more defenders would get it. Choices: leave it as it is; show the line with no
     change to the bid; or let the shown rate lower the bid too, which M-DATA-03-1 chose not to do.
     My pick: show the line with no change to the bid (multiplier 1).

10. Who Should I Start toughest calls, lib/start-sit/toughest-calls.ts line 610. Nothing shown.
    The field carries the old rate and no component prints it. Set it to null with a comment so it
    cannot be printed later by mistake. Optional.

11. Model input only, ruling (b): lib/power-pulse/project.ts lines 132 to 135 and every loadAccuracy
    caller that feeds it (Power Pulse, Positional WAR, trade impact, league impact, lib/projections/
    read.ts). No share of weeks is printed from these.

COUNT: (a) eight places: rows 1 to 6, the row 8 sentence, the row 9 sentence. Five are wrong today
(4, 5, 6, 8, 9) and three only on a failed read (1, 2, 3). (b) four: row 7, the row 8 weight, the row 9
discount, row 11. (c) one: when the FAAB signal appears.
