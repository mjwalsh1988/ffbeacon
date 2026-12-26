Review report, batch M-Z06-3-1: issues 205, 49, 206, 109

Verdict: fix finding 1 before commit. #205, #49 and #206 do what their briefs ask. #109 fixes the double count but now gives some real pickups no credit at all.
Findings: 0 high, 1 medium, 2 low.

Findings

1. MEDIUM. lib/manager-ledger/moves.ts:209-214 (holdingEnd). A commissioner add later in the same week wipes the credit for a real pickup or trade.
   What is wrong: the new same-week branch closes the earlier window on any later add of the player by the same roster. League history also holds 'commissioner' transactions, and no ledger credits those (buildWaiverLedger takes waiver and free_agent, buildTradeLedger takes trade). When the later add is a commissioner move, the points go to nobody. Before this batch such a pickup was credited once, correctly.
   Case A (stored rows, old and new code run on the same inputs): league 1326bf61-4151-431e-8ac0-d487c2bcb473, roster 8, player 9758. Won on a 7 dollar waiver in week 6 (Oct 14), dropped Oct 15 15:29 UTC, put back by the commissioner at 16:17 UTC, started in week 6 for 25.98, traded in week 7. Old: the claim has 25.98 started points. New: 0. The team goes from 13 hits to 12 and from 311.74 to 285.76.
   Case B: league 69c9dfc0-9a13-41c0-9162-6113b2025f88, roster 7, player 8267. Free agent add Aug 25 18:05:39, a commissioner transaction listing 32 players 75 seconds later, no drop between. Old: 478 points over 11 starts, counted once. New: 0. The whole team goes from 2914.24 to 552.14 started points and from 47 hits to 35. I did not split that total between this fault and the correct removal of double counts.
   Size: in 2026, 135 (player, team, week) groups end in a commissioner add after a waiver, free agent or trade add. In 69 of them the player then started for that team (32 free agent, 31 trade, 6 waiver).
   Fix: in the same-week branch, ignore a transaction whose type is 'commissioner'. The last waiver, free agent or trade add then keeps the points, and two real pickups followed by a commissioner add still credit only the later pickup. Add a test for claim plus commissioner, for trade plus commissioner, and for two claims plus commissioner. ledger-8 has not shipped, so no further version bump is needed.
   Older and outside this batch: a commissioner add in a LATER week already closed the window the same way (line 216).

2. LOW. lib/positional-war/table.test.ts. The test covers ownerLabel(OWNER_UNAVAILABLE) only. Nothing runs buildWarDashboardPositions with owners null, which is the line that turns a failed read into that value (table.ts:109-114).
   Failure case: changing that branch back to null would show "Free agent" again and every test would pass.
   Fix: one test with owners null and a viewer roster id, expecting OWNER_UNAVAILABLE and isYours false on each row.

3. LOW. scripts/calculate-manager-ledger.ts (through runWithVerdict, lib/league-manager-ledger.ts:569). The script passes no gate fingerprint, so a failed manual run records none, and views in the next 15 minutes use the old comparison with the stored rows. runWithVerdict in lib/league-positional-war.ts has the same optional argument.
   Failure case: a manual run fails on a league with older rows, and the next view retries at once. That view records its own fingerprint, so it is one extra run and not a loop.
   Fix: optional. Accept it, or have runWithVerdict build the gate when none is passed.

Confirmed

#205
- An error verdict gets the fingerprint after the 500 character cut, in both models. A throw in the gate or context records none and still stamps the attempt.
- It cannot hold a league past 15 minutes: the check sits inside withinRetryBackoff. Force, a newer last_pulsed_at and changed inputs still retry at once. Both fingerprints include the model version, so a version bump retries too.
- A failure is not stored as a result. Only status, detail and attempted_at on leagues are written; the cache rows are untouched.
- Text for members: with no stored figures, the Ledger says "That did not finish" and "It will retry on its own", and Positional WAR says "Not calculated for this league yet." with "The latest refresh did not complete." With older figures stored, Positional WAR shows them with no notice, which follows the owner's 2026-09-29 instruction quoted in components/league-war/summary.ts. The detail text is shown only on the admin league health page.
- The changed assertion in lib/league-positional-war.test.ts is a real behavior change. It is still an exact match and now also pins the fingerprint. The test for a skipped verdict with no fingerprint is unchanged.

#49
- A failed roster read gives null, then "Manager not available" in the table, CSV, both chart readouts and the preview. A failed names read keeps the rosters. The panel is the only caller of loadLeagueOwnership.

#206
- The count and the page read have the same three filters. Paging is by id order with a cursor, 1,000 a page, and a short read still throws. Chunks do not overlap, so parallel reads cannot overwrite each other.
- Old (HEAD) and new code were run on the same live inputs, with every write replaced by a local capture. All stored fields except generated_at are identical:
  league 2eddac99-302c-4432-a896-17b2d6cfb806 (32 teams): 128 rows, 51 requests down to 44, 5.0 s down to 1.5 s.
  league 6b6d79d5-7ee3-40fb-b031-29db6dbfcdd8 (12 teams): 48 rows, 34 requests down to 28, 2.5 s down to 1.1 s.
  The old code ran first each time, so some of the time saved may be a warm database.

#109
- Worked example: league 2eddac99-302c-4432-a896-17b2d6cfb806, roster 24, player 9758. Free agent add Mar 17, dropped by the commissioner Mar 18 22:07 UTC, free agent add again Mar 18 23:18 UTC, all filed under week 1. His started weeks are 16.46, 17.02, 11.68, 23.08, 20.94, 23.98, 16.52, 36.36, 21.44, 21.46, 24.54, 14.82, 16.26 and 10.90, which add to 275.46. Old: 275.46 on both adds, 550.92 in total. New: 0 on the first and 275.46 on the second. That is right.
- Ordering by created_at_sleeper is safe on live data: of 694,709 stored transactions none lacks a time, and in 2,423 same-week pairs from 2026 the created order never disagrees with Sleeper's status_updated order.
- ledger-8 is in the fingerprint and is also compared directly with the stored model_version, so every stored Ledger rebuilds on its next view.
- The builder's note about complete transactions with no week has no live case: the count is 0.

General
- No cron runs any of these models. No stored defender pts column is read. No migration, no new control, no guard test or allow list touched.
- Vitest on the batch's tests plus lib/manager-ledger, lib/positional-war and components/league-war: 37 files, 543 passed. tsc: clean. eslint on the changed source files and the two new test files: clean.
- Shared files: no file in this batch holds another batch's hunks. Neighbors with other uncommitted work are lib/positional-war/upgrade.ts and its test, lib/power-pulse/default-settings.ts (its new effectiveWarModelVersion feeds the Positional WAR fingerprint) and lib/power-pulse/load.ts (source of mapWithConcurrency, which is unchanged).

Not checked
- No browser or screen reader pass, and no live failed read was forced.
- npm run verify:idp-invariant was not run. It is still needed because Ledger and Positional WAR code changed.
