Review 2: SHOWN-RATE and UNPLAYED-ZERO, with a check on the Q6 script
2026-12-26, about 22:40 to 23:00 UTC. No code changed, nothing written to the database.

VERDICTS
1. BUG-LINEUPS-SHOWN-RATE and BUG-SHOWN-RATE-READERS: PASS. No High or Medium. Test gaps only.
2. BUG-LINEUPS-UNPLAYED-ZERO: PASS AFTER FIXES. Finding 1 (share image). No High or Medium.
3. scripts/repair-draft-snapshot-grades.ts and its test: PASS, unchanged. Both files were last
   saved at 17:20:03 and 17:20:04 Eastern, before the approving review at 17:24:08. They are
   untracked, so the save time is the evidence, not a git comparison. The test passes.

FINDINGS

1. Low, piece 2. Matchup share image, share/route.tsx lines 840 to 855.
   Drawn from live data (week 16, LaPorta's team). "Not played yet" does not fit the 92 px box in
   the mono font, so it breaks into three lines, and on the home side it sits to the left while the
   projection under it sits to the right. Readable, nothing overlaps.
   Fix, on that <p>: when cell.notPlayedYet, leave out OG_MONO_STYLE and use fontSize 13,
   fontWeight 500, whiteSpace "nowrap", textAlign right ? "left" : "right"; widen the box from 92
   to 104. Then draw the image again and look at it.

2. Low, piece 2. Page and total disagree when a game has no stored kickoff.
   lib/league-lineups/build.ts line 491. The row says "Not played yet" but isLockedAt treats him as
   locked, so the set total counts him as 0. Not reachable now: all 32 teams have a week 16 kickoff.
   Fix: if (locked.has(player.sleeperId)) return player.notPlayedYet ? player.projected : (player.actual ?? 0);
   Add a build.test case: no kickoff, projected 13.7, stored 0, in lockedSleeperIds.

3. Low, pieces 1 and 2. Wiring that no test covers. Removing any of these fails nothing:
   - lib/league-lineups/data.ts line 552 (nowMs). Without it the whole fix is off on the page.
     Add to data.test.ts: a live week, a player with a future kickoff and a stored 0, expect
     notPlayedYet true and actual null.
   - lib/league-schedule/share-card.ts line 169, and the "Not played yet" words in matchup-table.tsx
     and player-detail-dialog.tsx.
   - start-sit-card.tsx wording for an unread or missing share.
   - lib/draft-value/build.ts lines 178 to 187 (a failed read must throw) and the two FAAB callers.

4. Low, both pieces, formatting only. The nested conditions at player-detail-dialog.tsx lines 205 to
   209 and matchup-table.tsx lines 567 to 574 are indented as if they were not nested. Run prettier
   on those two files.

NOT FINDINGS, FOR INFORMATION
- A starter who is ruled out (Bijan Robinson) reads "Not played yet" beside his Out tag until his
  team kicks off, then 0.0. True, and the tag is there.
- On The Clock: if the shown read fails, the board is not built, so that request has no projections
  at all. This is on purpose, so blanks are never cached.
- The "On the field" tile always says "projected or ruled out for", even with no ruled-out weeks.
  That is how the rate is defined, so it is accurate.

FIRST REVIEW, ITEM BY ITEM
- Finding 1 (failed read): done, with a per-player unread marker in place of null. The marker is
  better: chunks that loaded are kept. Findings 2, 3 and 4: done.
- Rulings (a), rows 1 to 6, row 8 sentence, row 9 sentence: all done. Row 10 (optional): done.
- Rulings (b), untouched: lib/on-the-clock/marginal.ts, lib/draft-value/engine.ts and
  lib/power-pulse/project.ts are not in the diff. The FAAB discount still uses the old rate.
- Ruling (c), unchanged: the FAAB line still appears on the old rate only. Malik Willis (old 100%,
  shown 58%) gets no line.

LIVE CHECKS (the real functions on production rows, with every write blocked)
Shown rate. The same figure came out of the Who Should I Start cards, the Reliability tab loader and
the On The Clock board, and matches the stored blended sleeper row:
  Hurts 0.6707 (9 ruled out), Jackson 0.6659 (9), A.J. Brown 0.6456 (10), Willis 0.5792 (5),
  Horn 0.7077 (1), Josh Allen 1 (0).
- Lineups: Hurts 0.6707, A.J. Brown 0.6456, LaPorta 1. The On The Clock board keeps the old rate
  beside the shown one for the model.
- FAAB, Horn: "Played only 71% of the weeks he was projected or ruled out for." Multiplier 0.9871,
  the same with the read failed.
- Draft value: the shared reader was run, the build was not (it writes).
- No blended row has a null shown rate, for either source.
Failed read, forced: Lineups, matchup and start/sit cards mark every player unread; the breakdown
reports a failed reliability read; the On The Clock board throws; FAAB says it could not be loaded.
The projections and totals did not move.
Week 16, three rosters that start LaPorta, one matchup and one share image:
- LaPorta (Monday): no score, not played yet, projection kept.
- In progress (IND at CIN): Richardson 4.26 shown. Taylor, Higgins and Chase at 0 show a real 0.0.
- Finished with a true zero: Schultz, Engram and Tory Horton keep 0.0.
- Out: Robinson, before his game: not played yet. Barkley, after his: 0.0.
- Bye: week 16 has none, so this rests on the unit test (no score, not called unplayed).
- Set totals added by hand match on all three rosters (147.60, 130.45, 99.30): a player still to play
  counts at his projection, never 0. The headline score is Sleeper's own total.
- A row with an unplayed player on either side marks no leader.

LOOKED FOR AND NOT FOUND
- A second computation of the rate, or a read without exactly one named source.
- A cache problem. The projection board and pulse versions are bumped and are part of the stored key,
  the in-process key and the open-room tag, so old objects are rebuilt. The shared ranked board keeps
  its shape, so its version is right as it is. Lineups, matchup, start/sit, breakdown and FAAB
  outlook do not store this figure.
- Game answers or hints: no game code is touched. Who Should I Start is a tool, not a game.
- A number drawn twice, text hidden on small screens, non-ASCII characters in the files searched,
  British spelling, or a copy rule broken.
- Damage between the two builders. Their fields sit side by side and both sets of tests pass.

CHECKS RUN
- npm run typecheck: clean. eslint on every changed file and folder: clean.
- vitest on all touched folders plus league pages, FAAB, On The Clock, start/sit and the image routes:
  237 files, 2,936 tests passed.
- npm run verify:idp-invariant: exit 0.
- Not run: full suite, build, a browser check, FAAB league mode and the Lineups waiver panel live.
- That the new tests fail on the old code was judged by reading. The changes were not reverted.

FILE TO PIECE
Piece 1 only:
  app/tools/on-the-clock/player-spotlight.tsx
  app/tools/who-should-i-start/start-sit-card.tsx
  lib/breakdown/load-extras.ts, this-week.test.ts
  lib/draft-value/build.ts, verdict.ts, verdict.test.ts
  lib/faab/league-faab.ts, outlook.ts, signals.ts, signals.test.ts
  lib/league-lineups/data.test.ts
  lib/on-the-clock/board-types.ts, draft-intel.test.ts, draft-pulse.ts, draft-pulse.test.ts,
    marginal.test.ts, projection-board.ts, projection-board.shown.test.ts (new), pulse-service.ts,
    pulse-types.ts, rationale.ts, rationale.test.ts, waiver-replacement.test.ts
  lib/projections/shown-availability.ts, shown-availability.test.ts
  lib/start-sit/lineups-parity.test.ts, load.ts, toughest-calls.ts, types.ts
  components/league-lineups/lineup-window-availability.test.tsx (new)
Piece 2 only:
  app/api/og/matchup/[league_id]/[week]/[roster_id]/share/route.tsx
  components/league-lineups/lineup-board.tsx, lineup-board-unplayed.test.tsx (new)
  components/league-schedule/matchup-table.tsx
  lib/league-schedule/share-card.ts, win-chance.ts
Both pieces:
  components/league-schedule/player-detail-dialog.tsx: "Actual points" row is 2, "Share of weeks
    played" row is 1.
  lib/league-lineups/build.ts: awaitingKickoff import, nowMs, pending, hasGame, actual and
    notPlayedYet are 2; ShownAvailability import, shownAvailability and the three availability lines
    are 1. The two imports are neighbors, so that hunk must be split by hand.
  lib/league-lineups/build.test.ts: "share of weeks played" is 1, "a week being played" is 2 (one
    hunk, split by hand).
  lib/league-lineups/data.ts: the nowMs line is 2, the rest is 1.
  lib/league-schedule/matchup.ts: awaitingKickoff, pending, hasGame, actual and notPlayedYet are 2;
    the availability lines are 1.
  lib/league-schedule/matchup.test.ts: "has no score for a player whose game has not kicked off" is
    2, the last describe is 1.
  lib/league-schedule/types.ts: notPlayedYet is 2, availabilityUnread is 1 (one hunk).
Piece 3:
  scripts/repair-draft-snapshot-grades.ts, repair-draft-snapshot-grades.test.ts (both new)
Records commit:
  audit/HANDOFF.md and the reports under audit/fix/reports.
If the hand split is more risk than it is worth, commit pieces 1 and 2 together and say so in the
message.

AFTER THE DEPLOY
1. Piece 1: run npm run calculate:draft-value once the new code is live, or wait for the 15:00 UTC
   job. Not before the deploy: a nightly run on the old code would write the old sentences back.
   Until then a reader sees the old sentences. Today 28 of the stored rows carry the "Available for"
   sentence. About 844 should after the rebuild. Check Malik Willis in dynasty-ppr-sflex: he should
   gain "Available for 58% of the weeks he was projected or ruled out for."
   The On The Clock steal badge can lag the rebuild by about five minutes. The draft guide does not.
2. Piece 1: nothing to clear for On The Clock. The first room opened for each scoring type rebuilds
   its board once. Drafts already saved keep "Starters available 100% of weeks" in the Iron Man award.
3. Piece 2: no data step. A share image already cached can show the old 0.0 for an hour or longer.
4. Piece 2: before January 9, 2027, check that week 18 has real kickoff times. All 16 games hold one
   placeholder now (midnight Eastern on January 10). The 13:15 UTC job refreshes them daily. If they
   were still placeholders that Sunday, players yet to play would read 0.0 again.
5. Piece 3: the runbook 3.17 steps in review-Q6-DRAFT-SNAPSHOT-REPAIR.md, unchanged.
