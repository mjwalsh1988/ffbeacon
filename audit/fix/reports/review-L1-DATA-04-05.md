Review report L1-DATA-04-05

Verdict: approve after fixes. No high findings, 2 medium, 5 low. #1033 and #495 are right as they
stand. #493, #494 and #496 do the main thing asked and each leaves a gap below.

Findings

1. Medium. lib/league-pulse.ts:1410 (onCaptured), app/leagues/[league_id]/decisions/page.tsx:314.
   A failed capture is graded as if nothing happened, and nothing on the page says so.
   captureLeagueRawData never throws. It returns transactions "failed" or draftSelections "failed",
   runSharedDerivedPass ignores that result, and onCaptured fires either way.
   Failure case: a fresh view, Sleeper does not answer for one transaction week.
   getAllSleeperTransactions throws before anything is saved, the ledger grades the old rows, stores
   them, and shows the short waiver counts. A league being captured for the first time shows no
   claims and no trades as fact. The next view inside the hour is warm: the pass pulls again because
   the capture is owed, but the ledger does not wait, so that view can be short as well.
   It does correct itself later, because the fingerprint counts transactions and picks.
   This gap was there before the change, but the new wait is where the answer is now known.
   Fix: hand the capture outcome to onCaptured (transactions and draft picks ok or not) and through
   startLedgerDerivedPass. When it failed, do not run refreshManagerLedger; show the stored ledger
   with a line saying the newest moves could not be fetched, or a "could not load" state when none
   is stored. Do not use the "schedule" or matchup outcome for this: those are normal before a draft.

2. Medium. lib/on-the-clock/rationale.ts:260-283 (marketSentence).
   The recommendation card in a rookie room still states the rookie ranking as where real drafts
   take the player: "Most rooms take him around pick 5.", "most rooms take him around pick", "The
   market takes him around pick". The number is player.adp, which under the "rookie" key is the
   FantasyPros ranking. This is exactly what #496 reports, on the most read card in the room, and
   the tile on the same card now says "FantasyPros rookie rankings".
   Fix: pass the ADP key into the rationale input and, for "rookie", say "The FantasyPros rookie
   rankings have him 5th." (and matching forms for the two comparison sentences). Add a test.

3. Low. app/leagues/[league_id]/power-pulse/page.tsx, PowerPulseEmptyState, the "skipped" branch.
   The new reason "no scorable starting slots" lands on "The next sync brings what's missing" and
   "Sleeper has not published everything this needs yet ... check back after the next sync". For a
   league whose slots cannot be scored that is false, and it never clears.
   Fix: when detail starts with "no scorable starting slots", show its own sentence, for example
   "No starter in this league has a projection Power Pulse can score, so there is no ranking."
   Add a case to empty-state.test.tsx.

4. Low. app/leagues/[league_id]/decisions/page.tsx:314. The wait has no limit of its own.
   It cannot hang forever: a Sleeper request ends at 20 seconds, a budget token at 1.5 seconds, and
   every path settles the promise. But the slate, transaction batches, brackets and drafts run one
   after another, so a slow Sleeper can hold the reader on "Grading this league" for a minute or
   more, where the stored grades used to appear at once. The function's total time is unchanged,
   because DerivedWork already held the response open for the whole pass.
   Fix: race the wait against about 20 seconds, then show what is stored with the line from
   finding 1.

5. Low. lib/league-power-pulse.test.ts. The verifier's condition (never clear in the playoffs) has
   no test. Removing "!inPlayoffs" from the new check leaves every test green.
   Fix: add a test with a bracket league, no regular weeks left and every team at 0, expecting no
   cache.delete, and one where a single team is above 0, expecting the rows to be saved.

6. Low. lib/manager-ledger/derived-pass.test.ts. It mocks pulseLeagueDerived, so nothing tests that
   the real pass calls onCaptured after the capture and before the rankings and Power Pulse finish.
   Moving the call above the capture leaves every test green.
   Fix: add one test in lib/league-capture-set.test.ts on the real pulseLeagueDerived.

7. Low. The locked reviews already stored keep a false note. "FF Beacon values from June 13, 2026"
   sits over future pick prices from the day each was locked. The builder was right not to rebuild
   (the brief forbids it without the owner). See "The 15 locked reviews".

Answers to the questions asked

#493, another server instance. The wait only covers a sync running in the same server process. When
the sync runs elsewhere (a second reader, or the Refresh button's own request), the league usually
reads as warm here, nothing waits, and the reader sees the short counts with no notice. The next view
after the rows land is right. The page comment and the build report both say this honestly.
A caller that joins a pass already running waits for that whole pass, rankings and Power Pulse
included. That is slower but correct, and stated in the code.

#493, rules. The page writes nothing itself; league_transactions is still written only in
lib/league-pulse.ts. No cron is involved. The callback fits with the finished L-WF08-1 edits, which
are in the core half; the callback is in the derived half and touches none of the same lines.

#494, exact condition for clearing. All of these must hold: the week is known, the matchup sync
answered in full, rosters are filled, at least one projection row was read, the league is not in its
playoffs (inPlayoffs false), and every team's average projected points a week rounds to 0.00. One
team above zero keeps everything. The projection, player, roster and schedule loaders throw on a
failed read, and an empty projection read returns earlier without clearing, so an outage does not
reach it.
- Playoff weeks: never cleared by this check. A decided title is returned even earlier. An all-zero
  result in the playoffs is still stored, as the verifier accepted.
- Offseason: stops at "no published schedule" or "no weekly projections stored".
- Brand new league: stops at no schedule or draft pending. Mid draft, with only unprojected players
  taken, it is cleared and tried again after 15 minutes or the next sync.
- League 931589a1 is the only stored all-zero league in the database today.
Readers of the cache I opened treat no rows as absent, not zero: the shared view returns null, the
FAAB rank returns null, the pick position resolver returns none, the relay gets an empty map.

#496, the name. Keep "FantasyPros rookie rankings". The verifier chose it, and the draft guide
already prints the same words for the same data (lib/draft-value/guide-data.ts:289). It is not a
slug, and not one of the reader's selectable value sources, so the hardcoding rule for source and
format does not apply. source_registry cannot supply it: the stored source is dynastyprocess, whose
display_name is "DynastyProcess", the mirror and not the ranking. The "names describe the data" rule
is about names in our schema and code. "Expert rookie rankings" would hide who made the ranking.
Draft types: the key is used only when the inferred pool is "rookies". Stored snapshots agree: all 13
with the rookie key are rookie pools, and every startup and redraft uses a Sleeper key. Best ball
follows the same pool rule. A rookie room with no rookie data falls back to a Sleeper dynasty key and
is correctly called Sleeper ADP.

#495. The earliest later capture is right for every review with no earlier one. Each of the five
dynasty formats has a first capture of 36 rows on June 13, 2026, the same day as the player values,
so the note's one date is now true for new reviews. A failed read throws and saves nothing.
Where there is no capture at all (redraft formats), a pick reads "No FF Beacon value", in words.

The 15 locked reviews. No rebuild step is needed for the code to work, and I advise against the only
one that exists. Deleting the snapshot row and reopening the draft would also regrade it on the
projections stored today, and turn version 1 reviews into version 2, so awards and grades people have
seen would change for reasons unrelated to this bug. If the owner wants them corrected, write a
one-time script in the style of scripts/repair-draft-snapshot-grades.ts that replaces only the frozen
pick values with the June 13 ones and recomputes only what depends on trades. Owner's decision.

Component edits. Every edit in the nine On The Clock files and trade-analyzer.tsx passes the key or
changes a label for this issue. None changes a pick, a value, a trade or an order. player-brief.ts,
part of rationale.ts and the finish lines in player-spotlight.tsx ("to date") belong to another unit
and were not reviewed.

Checks
- 24 test files, 326 tests pass, On The Clock, Power Pulse, league pulse and ledger pass included.
- Typecheck is clean.
- #1033: components/manager-ledger/how-it-works.tsx:17-30 names the runs of weeks. Already fixed.

Not checked: the pages in a browser, and the Power Pulse readers I did not open (lineups, matchups,
schedule, blueprint, trade impact). They already meet an empty cache for other reasons.
