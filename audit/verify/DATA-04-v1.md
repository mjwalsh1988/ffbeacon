### DATA-04-01
- Verdict: CONFIRMED
- Severity after review: High
- Location correct: yes. weeksToFetch is lib/league-matchups.ts:135-161 and the rule is lines 152-158. lib/league-matchups.ts:171-192 (matchupSlateIsSettled) has the same blind spot and belongs in the location.
- Reason: weeksToFetch chases an unfinished past week only when it has stored points or is within 3 weeks, so a week stored in advance as a 0 point future week is dropped once it is older. My queries show league 881ea6aa with weeks 1 to 3 and 11 to 15 final and weeks 4 to 10 still 0, not final, last written 2026-09-08 or 2026-09-30, while Sleeper's stored last scored week is 15. Its ledger holds 8 games per team, all 10 records differ from the 15 game Sleeper records, and the 12-3 team is shown as 7-1. Using each league's last scored week and start week I count 166 leagues of 2026 and 599 weeks (the reviewer had 159 and 572), up to 14 in one league. 94 leagues without a median game have more recorded games than finished weeks, the same as the reviewer's figure, and 40 of the 166 were updated since December 20 without being repaired.
- Two corrections to the wording: "permanently" is too strong, because the refresh button refetches every week, and captureLeagueRawData forces a full fetch when a past season is captured for the last time (lib/league-pulse.ts, finalCapture). "Nothing tells the visitor" is slightly too strong, because the page does say "8 finished weeks", though not that weeks are missing.
- Fix check: safe with these changes:
  - matchupSlateIsSettled must use the same rule. Today it ignores 0 point weeks more than 3 behind the last scored week, so a completed league with a gap counts as settled, powerPulseIsStale returns false (lib/league-power-pulse.ts:377-388), and the repair would never run.
  - syncLeagueMatchups probes the first target week whenever it wants more than 6 weeks (SLEEPER_BATCH_SIZE), and an empty answer means "no schedule", which makes the caller delete the stored Power Pulse rows. A repair will often want more than 6 weeks, so limit that probe to a league with nothing stored, or to a forced fetch.
  - Respect start_week, and keep the present 3 week rule when the last scored week is missing. The test at lib/league-matchups.test.ts:105 passes no such value, so it still holds.
  - The league row is already read inside syncLeagueMatchups for frozen_at, so the value can be read there without changing callers. The fake client in that test file returns only frozen_at, so a missing value must be tolerated.
- Duplicate of: none

### DATA-04-02
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes. The same label also appears on the league overview card at components/league-war/war-rail-summary.tsx:186, which the reviewer did not list.
- Reason: warHeadingWeeks prints "Final result, weeks 1 to 15" whenever the status is settled, and the model reads only projections. The stored rows match: 881ea6aa covers weeks 1 to 15 with a best running back of 1.6, 3f948dc1 covers week 14 only with 0.166, and 8 settled leagues hold a war-4 curve from September, 5 of them starting at week 1. I count 113 postseason leagues with a curve and the "ok" status, against the reviewer's 110. The full panel is partly covered already: its footnote (summary.ts, buildFootnote) says the curve is built from projections, not from what players have done, and gives the date. I did not find that footnote in the part of the overview card I read (lines 175 to 260).
- Fix check: safe with these changes: update components/league-war/summary.test.ts:213-216, which pins "Final result, week 14", and change the closedNote sentence in positional-war-panel.tsx:313-315 at the same time. A date in the label means passing generatedAt to warHeadingWeeks and formatting it with formatEastern. Keep the stored curve: lib/league-positional-war.test.ts:467 pins that it is not deleted. Leave "Final result" in components/power-pulse/projected-champion.tsx:507 alone, because that one is a real result.
- Duplicate of: none

### DATA-04-03
- Verdict: NEEDS OWNER INPUT
- Severity after review: Low
- Location correct: yes
- Reason: The short counts are real. League 404ebcc2 has cached waiver counts of 44, 22, 44, 56, 18 and 19 for six teams, against 48, 24, 48, 63, 19 and 21 stored, and the cached figures equal the counts without the 31 rows saved at 05:28:40. But this is a documented choice, not an oversight: the header comment of the same page file says "THE TWO BOUNDARIES RACE, AND THAT IS THE CHEAPER OF TWO WRONGS", accepts a one view lag, and explains that waiting would put the whole sync in front of the only thing the page shows. The ledger fingerprint counts transactions, so the next view does correct it. The question for the owner is: on the first visit after a sync, should the Decisions page show the grades at once and possibly miss the newest moves until the next visit, or wait for the sync and be complete the first time?
- Fix check: risky because it puts the transaction sync, activity projection, rankings and Power Pulse ahead of the ledger on a cold view. A smaller option is to wait only for the transaction and draft capture. In the example all 18 matchup weeks were rewritten in the same second, which also fits a forced refresh running as a separate request. Waiting inside one server process would not cover that case, so the trigger is not proven.
- Duplicate of: none

### DATA-04-04
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: The code builds the range from the first and last graded week only, so weeks 1, 2, 3, 11, 12, 13, 14 and 15 print as "weeks 1 to 15" while the headline tile counts 8. The reviewer's counts do not hold: I find 21 stored 2026 ledgers with a break in the middle and none from 2024, not 48 and 2. Another 23 ledgers of 2026 only start late, and their range prints correctly.
- Fix check: safe as proposed. I found no test that pins this sentence. Use words for the runs ("weeks 1 to 3 and 11 to 15"), and handle a run of one week and three or more runs. Still worth doing after DATA-04-01, because a league can hold a gap until its next sync.
- Duplicate of: none (a symptom of DATA-04-01, but a separate line of code)

### DATA-04-05
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, lib/league-power-pulse.ts:888-900
- Reason: The only check before the save is an empty team list, so all-zero teams are stored. My query over the whole cache finds exactly one such league, 931589a1, with 12 rows from 2026-09-13 (pp-6), a highest expected points per week of 0, and only defensive starting slots. Defensive scoring is switched on now, so this league should be scored properly when it is next opened, and the case is rare. It can still happen if the switch is off: one offensive player on any roster (this league has one) is enough to get past the "no weekly projections" check.
- Fix check: safe with this change: apply the check only while regular season weeks remain (not when inPlayoffs is true), so a league in its playoffs is never cleared by it. A new reason that is not in either list is already treated as skipped and retried after 15 minutes, but add it to SKIPPED_REASON_TESTS for clarity, with a test beside the "no teams scored" case at lib/league-power-pulse.test.ts:335.
- Duplicate of: none

Not checked
- No page was opened. Wording was read from the code.
- Sleeper was not contacted, so the scores of the missing weeks were not seen.
- What triggered the 2026-12-23 sync in league 404ebcc2 (a page view or the refresh button).
- The reviewer's figures of 48 ledgers among the 94 proven leagues (DATA-04-01) and 11 ledgers computed since December 20 (DATA-04-03) were not rerun.
- The reviewer's "Checks that passed" list was not verified.
