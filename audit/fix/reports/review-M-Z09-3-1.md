Review of batch M-Z09-3-1: issues 137, 136, 243, 297, 296, 298, 64, 65

VERDICT: NOT READY. One high finding: the #136 change makes late season grades much worse.
The other seven issues do what their briefs ask, or rightly change nothing.
Count: 1 high, 0 medium, 5 low. One owner decision (#296), below.

FINDINGS

1. HIGH. lib/on-the-clock/draft-grade.ts, lineup block ("if (!t || t.projectedCount === 0)
   continue;"), together with the new construction skip.
   What is wrong: when no week is left, construction is now left out, but the lineup score is
   still given as 0. The false 100 used to offset part of the false 0. Now the 0 stands alone
   and takes a bigger share of the grade.
   How common: not an edge case. Of the 33 stored version 2 snapshots, the 11 saved since
   Dec 21 2026 all have 0 weeks left and no starters for every team. Every finished draft
   first opened now is in this state. No stored snapshot has a team with no projected player,
   so this is the only case in stored data that the change touches.
   Worked by hand: draft 1395790134355443712 (Smash pizza, 10 teams, redraft). Stored weights
   are market 0.2, lineup 0.4, construction 0.18, which become 0.256, 0.513, 0.231.
     Before, best team:   99.3 x 0.256 + 0 x 0.513 + 100 x 0.231 = 48.5, D+
     After, best team:    99.3 x 0.333 + 0 x 0.667              = 33.1, F
     Before, second team: 85 x 0.256 + 0 + 23.1 = 44.9, D.  After: 28.3, F
     Before, last team:   32.5 x 0.256 + 0 + 23.1 = 31.4, F. After: 10.8, F
   After the change the best draft in the room is an F, and that is saved for good.
   The room also reads "Projects 0.0 points a week from their starting lineup, 1st in the
   league." for all ten teams. That is a missing projection shown as zero, which CLAUDE.md
   forbids. The sentence is old, but this batch gives it two thirds of the grade.
   The builder listed the lineup 0 under "Noticed, not fixed" without seeing the effect.
   Fix: skip lineup the same way when t.startersFilled === 0, with its own reason in
   absentByRoster ("There are no projected starters in the weeks left, so the lineup was not
   scored."). The same draft would then grade on market alone: 99.3 A+, 85 A-, 32.5 F.
   In the same case set biggestHole to null: the review otherwise says "The quarterback spot is
   where this roster loses the most points on an average week" with no week measured.
   Tests: a whole league with no week left. The new test covers one such team and checks only
   construction, so it passes with this fault present.

2. LOW. lib/on-the-clock/sleeper-sync.ts, step 1 (the draft lookup with no league hint).
   When getSleeperDraft returns null and nothing is cached, the function returns "Could not
   find this draft on Sleeper." and logs nothing. Case: Sleeper is down and someone opens a
   draft the site has not stored. This is the outage #64 wants recorded.
   Fix: call logSyncError("Sleeper draft request", draftId, "no answer") there too.

3. LOW. lib/on-the-clock/sleeper-sync.ts, the recordDraftSelections call.
   Its result is still ignored. The writer logs its own failure, but without the draft id. The
   full send at completion is the only repair and runs once, because the row is already stamped
   complete. If it fails, the gap is permanent and the log does not say which draft.
   Fix: on ok false, log the draft id, and try once more when firstComplete is true.
   The builder disclosed the no-retry limit, and the verifier's version accepts it.

4. LOW. app/tools/on-the-clock/load-failed-notice.tsx.
   The notice has no control. It tells the reader to reload, which works from the keyboard,
   so this is not a WCAG failure. A link is easier to find.
   Fix: a 44 px "Try again" link to the same address, keeping username, league and view.

5. LOW. lib/on-the-clock/pulse-service.ts, throughPickNo (the Draft Pulse cache key).
   The key uses the highest pick number. If Sleeper does list a last spot keeper early, that
   number never moves again, so the projections worked out early in the draft would be reused
   and then saved in the final results. See #137 below.
   Fix (optional, safe): add cache.picks.length to the modelVersion list. It costs one
   recompute per open draft after the deploy.

6. LOW. lib/on-the-clock/draft-snapshot-finalize.test.ts.
   The #243 test proves the browser's values are ignored, but format detection is mocked and
   lands on the site default. No test proves the league stored with the draft is used ahead of
   the one just fetched. Fix: one test with both, holding different names and formats.

#137, KEEPERS: "NO CHANGE" IS RIGHT
- Stored rooms: 107 (39 drafting, 4 paused, 11 pre_draft, 53 complete), 0 keeper picks. Only
  2 rooms are in keeper leagues, both stored before their draft began, with 0 picks.
- draft_selections: 51 drafts, 1,257 keeper picks, all from finished drafts and all captured
  by League Pulse, so none can show when the keeper was first listed.
- I read nine keeper league drafts from Sleeper (public GET). None is in progress. Three are
  complete and six are pre_draft with 0 picks.
- New fact: draft 1389390359267651585 is pre_draft, its rosters already have 9 keepers set,
  and its picks list is empty. So keepers are not listed before a draft starts, at least
  there. What happens once it starts is still unknown.
- The snapshot locks only on the stored Sleeper status "complete" (draft-snapshot.ts, "Only the
  status a sync stored counts"). That is the one step the verifier called safe alone.
- The owner note says to change the logic only if keepers do appear early. Finding 5 is the
  one small guard left, and it can wait.
- One finished room (1388228183781830656) has 168 picks and a highest number of 169, so the
  "1..N with no gaps" comment in sleeper-sync.ts is not always true.

#296, OWNER DECISION, IN PLAIN WORDS
What happens today: the first time anyone opens a finished draft, the site works out its
results once and keeps them for good. To project the teams it asks Sleeper which NFL week it
is. If Sleeper does not answer that one question, the site still saves the results, without
projections. That draft never gets a lineup, construction or reliability score, and the awards
that need projections stay empty. Nobody can redo it. Drafts for a season that has not started
do not ask the question.
Has it happened: no sign of it. All 33 results saved in the current format hold a projection
record (11 of them cover no weeks, because the season was over, which is finding 1).
Choices:
  A. Leave it. Results always appear at once, and a few may be missing projections for good.
  B. Do not save when the week is unknown. The reader is told "We could not build this draft's
     results. Try again shortly." and the next visit tries again.
My pick: B. The page already does exactly this when Sleeper does not answer about the league
or its trades. The cost is a short wait in an outage, against a permanent gap.
If B is chosen the code is small: in the Draft Pulse catch in draft-snapshot.ts, return the
error status for NflWeekUnknownError only. Other projection failures keep today's choice.

#65, SLEEPER CALLS AND WRITES
- Extra Sleeper calls at completion: 0. The sync makes the same 6 as before (draft, picks,
  users, rosters, traded picks, league). The autopick question is not asked once complete.
- Extra database work, once per draft: one upsert of the whole pick list, a small read if some
  picks have no matched player, and the format list read if no pick was new.
- All calls go through lib/sleeper.ts. No sleep was added. A failed picks read is null and
  stops the sync before any write. A finished draft with any failed league read is not stamped.
- draft_selections is written through lib/draft-selections.ts. leagues, rosters, league_users
  and league_transactions are not touched.
- Pick times are not resent. A blank format never overwrites a stored one. A second run of the
  full send writes the same rows.

CONFIRMED
- #243: format, label and name come from the league. The browser's values reach no saved field.
- #297: failed format, pick value, format list, value probe and ADP date reads all return
  "error" and save nothing. The three catch blocks pass SnapshotReadError on. board-cache.ts,
  the other caller of resolveAdpSnapshot, already caught a throw. The value probe uses an index
  (3 ms) and the pick value read has a matching one, so neither should fail every time.
- #296 built parts: a failed week is not remembered, and the pulse route no longer says the
  draft was never synced. The room treats the new 503 as it treated the 404.
- #298: a failed settings read is 500 on all eight routes and the client keeps refreshing.
  The trade action offers a retry. Two later settings reads in actions.ts still use the
  defaults, but only after a good read that is held in memory for 60 seconds.
- Stored grades: the shape and version are unchanged, live grades are not cached, and locked
  snapshots are not regraded. No version bump is needed.
- Routes: only the settings read changed in each. Input checks, sign-in, suspension checks and
  limit claims keep their order. Snapshot error detail goes to the log only, never the reader.
- Notice: it is part of a full page load, so it needs no live region and moves no focus. Nothing
  in the room refreshes the page, so it cannot replace an open room.
- Every hunk in this batch's files is this batch's. app/tools/trade-calculator/import-actions.ts
  and its test are also changed in the tree and belong to another builder.
- New text is plain ASCII, American English, with theme tokens only. No guard test was touched.
- vitest on the batch's test files and all of app/api/on-the-clock: 18 files, 195 tests passed.
  eslint on the three folders: clean. tsc: errors only in
  lib/calculate-projection-accuracy.test.ts, which is not this batch's.

NOT CHECKED
- A keeper draft in progress: none exists to look at.
- The browser, a screen reader, and a real Sleeper or database outage.
- The after figures in finding 1 are worked by hand from the stored component scores and the
  weights, not by running the new code on that draft.
