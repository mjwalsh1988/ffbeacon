Build report, batch M-Z06-3-1: issues 205, 49, 206, 109

#205 A failed Manager Ledger or Positional WAR run was retried on every view. Built.
Files: lib/league-manager-ledger.ts, lib/league-positional-war.ts.
An error verdict now ends with " [attempted fp=...]", added after the 500 character cut. Inside the 15 minute window an error verdict is compared with that fingerprint. A verdict with no fingerprint, and every 'skipped' verdict, keeps the old comparison with the stored rows. The last_pulsed_at and force bypasses are unchanged. The Ledger records the gate fingerprint (the one the next view compares), not the one from the full read. A throw inside the gate records none. The text is only in leagues.*_detail, which readers never see (admin league health shows it). No database step.

#49 A failed roster read called every player a free agent. Built.
Files: lib/league-positional-war-data.ts, lib/positional-war/table.ts.
loadLeagueOwnership returns null when the roster read fails, and every row then reads "Manager not available" (table, CSV, chart and scatter readouts, preview table). A failed names read alone keeps the rosters, so teams read "Team N". The other three loaders in the file now log read errors. app/actions/waivers.ts needed no change.
New visitor-facing text: "Manager not available".

#206 Power rankings read every board for every player. Built.
File: lib/league-power-rankings.ts.
loadPlayerValueMaps takes the chosen combos, filters the count and the page read identically by format and source, returns early with no combos, and reads 4 player chunks at a time. Stored figures are unchanged, so no version bump.

#109 A player added twice in a week was counted twice. Built.
Files: lib/manager-ledger/moves.ts, load.ts, default-settings.ts.
The loader reads created_at_sleeper into TransactionInput.createdAt. A later re-add by the same team in the same week ends the earlier window before it starts (zero points, still counted as a move). A row with no time sorts earliest, equal times by row id. A same-week drop alone is unchanged. Applies to waivers and trades. MANAGER_LEDGER_MODEL_VERSION is now ledger-8, so every ledger rebuilds on its next view.

Tests
New: lib/league-manager-ledger.test.ts, lib/league-positional-war-data.test.ts. Added to lib/league-positional-war.test.ts, lib/league-power-rankings.test.ts (the stub now filters on format and source), lib/manager-ledger/moves.test.ts, lib/positional-war/table.test.ts. One existing Positional WAR assertion on the error detail now expects the recorded fingerprint.
Results: 38 files with 568 passing and that one assertion failing, then fixed; rerun of it with the league page tests, 23 files, 303 passed.
eslint on changed files: clean.
tsc: clean on the first run. A later run shows errors only in other builders' files (lib/power-pulse/engine.playoffs.test.ts, load.ts, what-if.test.ts, lib/trade-impact/evaluate.ts, load.ts, load.cached-weekly.test.ts).

League loaders and engines changed: the orchestrator should run npm run verify:idp-invariant.

Skipped: nothing. DATABASE STEP: none. DASHBOARD STEP: none.

Noticed, not fixed
- Positional WAR: the "skipped" result for an empty player universe (end of calculateLeaguePositionalWar) records no fingerprint, so with an older stored curve it recomputes on every view.
- refreshPositionalWar builds the context before the backoff check, so a context read that throws is repeated on every view (cheap reads only, not the compute).
- Manager Ledger: the gate counts every complete transaction but the loader drops rows with no week. If such a row exists, the stored fingerprint never matches the gate's. Read from code, no data queried.
- A failed loadViewerCandidates read still returns an empty list, so app/actions/waivers.ts tells the reader no team matched. It is now logged.

Review fixes
1. lib/manager-ledger/moves.ts: a same-week commissioner add no longer closes a pickup's or trade's window. Tests added for claim (with commissioner drop, put back and later trade), trade and two claims. ledger-8 unchanged.
2. lib/positional-war/table.test.ts: added a buildWarDashboardPositions test with owners null.
3. lib/league-manager-ledger.ts: runWithVerdict builds the gate when none is passed, and turns a thrown run into an error verdict with the fingerprint, so a manual run records what a page view does. Test added. The Positional WAR script path is unchanged.
