Third review, narrow: R5-SYNC second review fixes

Verdict: passes. All eight earlier findings are fixed (finding 3 with a small remainder, below). High 0, Medium 0, Low 3. Nothing has to be fixed before release.

FINDINGS

1. Low. lib/league-pulse.ts:116 (scoresAreMissing), used at lib/league-on-demand-sync.ts:279 and lib/league-bulk-sync.ts:588.
"Scores missing" is read from capture_error naming matchups. The capture also writes that for a league with no stored slate at all, which is normal before the draft. Nothing failed there, and nothing clears it until a schedule exists.
Failure case: the 7 stored 2026 pre_draft leagues carry "incomplete: matchups" with zero matchup rows. Within the hour after a sync, every Sync press, and every pick of that league in a tool (app/api/leagues/[league_id]/sync/route.ts:80 always passes calculateIfMissing), takes the sync claim and pulls from Sleeper again. Before, it was answered from the cache inside the 15 minute gap. The reader also meets the five second cooldown between picks. The claim, the guest budget and the Sleeper call budget still bound it, so this is waste, not a runaway.
Fix: treat it as missing only when the sync failed. For example, return false for a pre_draft league, or have the capture write a different word when the slate answered but was empty.

2. Low. lib/league-relay/matchup-writeup.ts:363-380, with the banks in lib/league-relay/commentary.ts (RESULT_LINES) and lib/league-relay/takes.ts:162-187 (LOSS_TAKES).
scoreSet drops the decision lines and BUST_COST_GAME, but the opening line and the manager take are still drawn from the ordinary banks, and some of those blame the lineup.
Failure case: a commissioner sets a team to 0 (two of the 12 live team weeks). It is a "big" loss, so the recap can say "Somebody check whether X set a lineup or just opened the app and sighed" or "X's starters clocked in, stood around and clocked out", when the starters scored 133.45. The note that the commissioner set the score is in the same post, so the reader is told, but the joke is false.
Fix: when scoreSet, use only the heat 0 result line and skip the take.

3. Low. Stored Manager Ledger rows are read without a version check by readers that never compute: app/api/og/decisions/[league_id]/route.tsx, lib/league-blueprint/cache.ts:204, lib/manager-pulse/load.ts:1020, lib/brief-desk/game-data.ts:249.
Failure case: league 1388744681331892224 is stored under ledger-6. Its Decisions share picture, Manager Pulse and Blueprint keep the old figures until somebody opens Decisions or Lineups. This was so before this round and old rows are safe to read, because the new fields are optional.
Fix: after release, run npm run calculate:manager-ledger -- --sleeper-league-id <id> for 1312825732350607360, 1388744681331892224 and 1389737265726525440. No code change needed.

THE EIGHT EARLIER FINDINGS

1. Fixed. lib/league-on-demand-sync.ts:279 and lib/league-bulk-sync.ts:588 pull again when the scores are missing, and report failure when they fail again.
2. Fixed. lib/manager-ledger/lineup.ts:320, lib/league-lineups/season.ts, season-charts.tsx:108, ledger-detail.tsx:136.
3. Fixed for the false decision and projection claims. Remainder is finding 2 above.
4. Fixed. lib/league-schedule/share-card.ts:362.
5. Fixed. lib/league-lineups/recap.ts uses the calculated total plus the bench.
6. Fixed. lib/league-relay/relay.ts:411 and lib/league-pulse.ts:1716.
7. Fixed. lib/league-power-pulse.ts:781 accepts the slate past the last matchup week.
8. Fixed. app/api/leagues/[league_id]/refresh/route.ts and lib/use-league-refresh.ts.

THE SIX QUESTIONS

a. Ledger-9. 622 leagues have stored ledgers, none under ledger-9 (433 ledger-6, 157 ledger-7, 22 ledger-4, 6 ledger-8, 4 ledger-3). Only the 6 on ledger-8 are newly out of date; the rest were already due. Each recomputes once, on view, from the database with no Sleeper call. Decisions and Lineups both await refreshManagerLedger before reading, and it tests model_version (lib/league-manager-ledger.ts:485), so they do not show an old row unless the recompute itself fails. The other readers are finding 3.

b. Power Pulse "skipped". Allowed by the existing check constraint. The visitor page has a special sentence only for "error" and "settled", and only when there is no result to show; stored results stay visible. The admin health page shows it as skipped with a true detail, and with no attempt time it is not counted as a fault. No loop: the next run stamps the attempt and writes its own verdict, and the mark is set only when a finished score really changed.

c. Second Sync press and new Sync all. Both reach a real pull. The press still goes through the claim, the cooldown and the guest budget, and an ordinary pull does not force the settled weeks. A Sync all job keeps its retry limit and backoff.

d. Refresh. The 60 second window is claimed at the start of the request, so "in a minute" is true. The reload runs only inside the click handler, never in an effect, so it cannot loop. That reload has no test; the route's reload flag does.

e. Set scores. For all 12 team weeks, calculated points plus points left gives the optimal figure. Wins left on the bench no longer counts them. The season chart bar can stand above its outline in such a week and the legend still says "What you started"; the visible note under the chart explains it. The Discord recap is finding 2. The share picture's longest footnote comes to about four lines by my arithmetic, inside its 96 px footer.

f. Matchup picture routes. Validation comes first, then the query string rule (redirect on one, 400 on the share route), then the request limit, then reads. A failed league read is a 503 with no-store and a missing game keeps the short cache.

CHECKS RUN

- npx tsc --noEmit -p . : clean.
- Targeted vitest: 164 files, 2,407 tests, all passed.
- eslint on the changed areas: no errors or warnings.
- npm run verify:idp-invariant: exit 0, "every sampled ordinary league is identical".
- Read-only SELECTs for the counts above.

NOT CHECKED

- No share picture was rendered, no Discord post sent, and no page opened in a browser.
- No real failed Sleeper fetch was provoked; that path was read and is covered by tests with mocks.
