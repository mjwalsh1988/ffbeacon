# Second review of batch M-Z12-5-1 (Brief Desk: 79, 80, 163, 216, 78, 162)

Verdict: fix findings 1 and 2 before the commit. The approval gate, the write order and the
season 404 fix hold. The thirteen first-review findings are applied, except that finding 2
(the parser) still has open wordings.

High 0, medium 2, low 5.

## Findings

1. Medium. A shutout is reported as a game with no box score. lib/brief-desk/week-results.ts:66,
   reached from lib/brief-desk/game-data.ts (unscoredGames).
   - The feed leaves out pts_allow when a defense allows no points and sends pts_allow_0: 1.
     deriveWeekResults skips a line with no pts_allow, so the game has no result.
   - Stored 2026 cases: week 8, Tampa Bay against Atlanta; week 14, Indianapolis against
     Philadelphia. Both teams' defense lines are stored. 2025 has seven such lines in the
     regular season and none in the playoffs.
   - Failure: a week 14 edition built today says "Games played with no box score, so they have
     no game card: ..." for that game, which is untrue, and asks for a tick. The card really is
     missing: neither game is among the stored recaps of the published week 8 and 14 editions.
   - The skip is older than this batch, but the batch turns it into a false statement. The
     public Season pages use the same function (lib/season-pulse/load.ts:344), so those
     finals are also absent from the week results and the team records.
   - Fix: in deriveWeekResults read a missing pts_allow as 0 when pts_allow_0 is 1, and keep
     skipping a line that has neither. Add a test with the week 14 shape. The published week 8
     and 14 editions stay as they are unless the owner wants a backfill.

2. Medium. #163. Wording that says a player will NOT play still gives that week as the return.
   lib/brief-desk/datasets.ts:502 (MISSED_WEEK), :515 (RETURN_WORDS), :584.
   Run through parseReturnTimeline (edition week first):
   - 14, "won't return in week 14": returns week 14. "return" also defeats the guard for a
     week already reached.
   - 13, "won't return in week 14": week 14. 14, "not expected to return in week 15": week 15.
   - 14, "isn't expected to play in week 15", "unlikely to play in week 15", "won't suit up in
     week 15", "will not be available for week 15", "ruled out for Sunday's Week 15 game",
     "doubtful for week 15": all week 15.
   - 14, "injured on a kick return in week 14": week 14.
   - 14, "missed 3 games since week 11": week 17. "has missed the last four games": week 18.
     Time already missed is counted forward. This is older than the batch.
   None of the stored injury timelines uses these words, so no stored report is wrong today.
   The timeline block and the return planner would print the false week as "expected back".
   Fix: if a negation or doubt word (not, n't, unlikely, doubtful, ruled out) governs the week
   with no "until" or "before" between them, treat it as a missed week. Do not count "kick
   return" or "punt return" as return wording. Ignore a length that follows "missed" or "the
   last". Add these as tests, with "will not return until week 16" still giving week 16.

3. Low. #80. An edition drafted before this code is deployed has no missing_data on its stored
   report, and missingDataOf reads that as nothing missing. All 15 stored editions lack the
   field, but all are published, so nothing is exposed now. Week 16 closes on December 29.
   Fix: deploy before that draft, or check the week 16 warnings by hand if it is drafted first.

4. Low. Week 22. By the seven-day periods the 2026 week 22 runs February 2 to 9, 2027, the
   empty week before the Super Bowl. The report will say "Game cards are missing: no games
   were found for this week." and ask for a tick, though nothing is missing. The Super Bowl
   itself falls after the last weekly period (lib/relays/week.ts:33). Date worked by hand.
   Fix: no missing-data item when the week's stored games all kick off after the period closes.

5. Low. Tests. Nothing covers the server refusal in applyBackfill (backfill.ts:233). The
   approval refusal is covered.

6. Low. app/admin/brief-desk/actions.ts:114. The review_notes read ignores its error, so a
   failed read makes the approval write null over the owner's ticks. Older than this batch.
   Fix: refuse on a read error before publishing.

7. Low. edit-edition.test.ts:10. The comment "Writes of this table after the first one fail
   too" sits on `report`; it belongs to `restoreFails`.

## 1. The approval gate

- The server does not rebuild the bundle at approval. It reads missing_data from the stored
  validation report, which the drafts route or the backfill script computed on the server. The
  browser sends only the items it ticked, and every stored item must be among them. That is a
  sound gate: the report cannot be changed by the review page, and a text edit leaves it alone.
- Stale form or direct call with no tick, or with other text: refused, nothing written
  (tested). Second tab: the status guard lets one approval through.
- Drafts route: bearer token, writes status in_review only, never publishes. Another period
  needs an admin session.
- Backfill: the script stores a private draft only. Apply calls requireAdmin, then refuses
  without the tick, before it claims the redo or writes.
- Other doors: the article editor in app/admin/beacon-brief/actions.ts refuses a Brief. I
  found no scheduled or automatic publish of an edition.
- UI: heading, list, required tick box tied to both by aria-describedby, the button described by
  the same text, an alert error, and focus moved to the box. 44 px row. One text node each.

## 2. Box score warning on stored data (read only)

- 2026 regular weeks 1 to 15: every kicked-off game has two matching defense lines with
  points, except the two shutouts in finding 1. Bye weeks (13 to 15 games) give no warning.
- 2025 playoffs, rounds 1 to 4: 6, 4, 2 and 1 games, all paired. No playoff lines or odds are
  stored for any season, so the schedule side of a playoff week could not be run on real data;
  it was checked by reading the code only.
- True warning: a kicked-off game with a missing line is named. Games not yet kicked off at the
  close are not.

## 3. Parser

The first review's wordings all pass now: "didn't play in Week 2", "Since Week 6", "after Week 12
vs Packers" (13 at the earliest), "ruled out of Week 14", "out at least through week 14", "not
expected to play", "did not play", the curly apostrophe and "out weeks 14, 15 and 16" (17 at the
earliest). Real return reports still parse: Bowers week 2, Collins week 4, Parsons week 12.
Henderson's "Week 2" gives week 2 with edition week 1. His report is dated September 16, inside
the week 2 period, so that edition lists no return week, which is not false.
The two components' own wording is true for a row with no return week.

## 4. Season clock

- /season/week-N: a failed projection season or kickoff read, or no NFL week when there are no
  kickoffs, now throws. A week that is not reached or not valid still answers 404.
- /season, /season/leaders, /season/stats and /season/weather take the strict clock through
  resolveSeasonPulseContext. Their metadata still uses the ordinary one, which is harmless
  because the page itself throws.
- Callers left on resolveSeasonClock, whose behavior is unchanged: Who Should I Start (page.tsx,
  lib/start-sit/load.ts), the Breakdown (lib/breakdown/load-extras.ts), the FAAB page and
  lib/faab/free-agents.ts, the faab-priors cron, the waiver wire (page, context, load,
  save-boards), the player profile overview and stats tabs, lib/idp/rankings.ts, ranking boards
  (run-payload, seed), lib/free-agent-reserve-notice.ts, lib/sync-nfl-weather.ts and the sitemap.
- The other batch's Who Should I Start changes do not touch clock.ts.

## 5. Null points

A played game (gp above 0) with null points counts as zero. The report's positions are QB, RB, WR
and TE only, so no defender is scored from a stored pts column. Defenders in the bundle rank
on pts_idp123.

## 6. lib/beacon-brief/email.ts

Four added lines: an optional missingData field and its row in the HTML and text of the "Brief
ready for review" email. No new send and no new recipient. The function still sends as before
when the drafts route stores a draft. I did not call it.

## 7. Write order for #78

Draft first, then article. A failed article write puts the old draft back. The article cache is
cleared after the draft write and again after the restore, also when the restore fails. A failed
first write changes nothing, so it needs no clear. Approval writes the article first by design,
clears right after, and now warns when the edition record is not stamped.

## 8. Commit order

- lib/source.ts (getAvailableSourcesStrict) is new in another batch, and it needs
  memoTtlKeepingLast from lib/memo-ttl.ts, also uncommitted. Commit both with or before this one.
- bustMemo and memoTtl (lib/memo-ttl.ts), getActiveFormatsStrict (lib/source.ts),
  readLastKickoffByWeek (lib/nfl-week.ts) and the strict settings read are already in HEAD.
- lib/beacon-brief: ai.ts, article-cache.ts and queue.ts are unchanged. email.ts is changed only by
  this batch. The other changed files there are not imported directly by this batch.
- lib/start-sit: clock.ts is changed only by this batch. toughest-calls.ts belongs to another.
- app/admin/brief-desk/actions.ts: every uncommitted hunk is this batch's. They are
  acknowledgedMissing in APPROVE_INPUT, the MISSING schema, the approveBriefEdition signature
  and call, and applyBriefBackfill. The other batch's work in that file is already committed.
- New files to add: lib/brief-desk/edition-pair.ts, missing-data.ts, edit-edition.test.ts,
  failed-reads.test.ts, game-reads.test.ts, lib/season-pulse/results-read.test.ts,
  lib/start-sit/clock-strict.test.ts, app/season/results-failed.test.tsx.

## Checks

- tsc: clean. eslint on the batch folders and clock.ts: clean.
- vitest, default reporter: the eight named folders, 35 files, 380 tests passed. Article cache,
  weather sync, free agents, sitemap and Who Should I Start: 25 files, 246 tests passed.
- Nothing published, sent or written. Database reads only.

## Could not check

- The pages in a browser or with a screen reader, a real failed read on the live site, and a
  playoff week with stored lines.
