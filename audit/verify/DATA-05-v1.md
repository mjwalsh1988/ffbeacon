Verifier 1 for DATA-05. Method: code reading and SELECT-only queries, 2026-12-24.

### DATA-05-01
- Verdict: REFUTED
- Severity after review: Suggestion
- Location correct: yes, lib\league-signal-check.ts:422 and lib\trade-analyzer.ts:399 do price a used rookie pick as a pick
- Reason: The behavior is real, but it is a recorded owner decision and not a defect. docs\cockpit\reviews\full-review.md:245 (decision 11, 2026-12-22) says used picks in trade history keep the original pick and its value, with an old value notice and a card showing the player the pick became; docs\cockpit\cockpit-build-spec.md:2501 repeats it. It is built: components\used-pick-notice.tsx says "This pick has been used. The grade uses its last value as a pick.", it is shown at components\signal-check-trade-card.tsx:362, and lib\pick-outcomes.ts supplies the drafted player. The reviewer did not mention any of these. My counts agree with the reviewer's (2026: 2,212 trades, 4,019 picks, 308 leagues; 240, 384 and 597 trades for 2023 to 2025), so only the conclusion fails.
- Fix check: risky because it would reverse decision 11 and make the used pick notice false. It should not be done unless the owner changes that decision.
- Duplicate of: none

### DATA-05-02
- Verdict: NEEDS OWNER INPUT
- Severity after review: Low
- Location correct: yes, lib\calculate-beacon-values.ts:745-761
- Reason: The facts hold. The FF Beacon 2026 mid 1st is 3,959 in all 106 captures from 2026-09-08 to 2026-12-24 in the three superflex dynasty formats and 4,476 in the other two, and the last KTC capture with 2026 picks is 2026-09-07. The owner was already told: full-review.md:291 (R5-6) reports these frozen prices, and the answer was decision 11, which keeps the pick's last value in trade history. What remains open is a 2026 pick typed by hand in the Trade Calculator (app\api\signal-check\search\route.ts:85 offers any typed year), where the used pick notice, found only on the league trade card, does not appear. Question for the owner: once a draft class has been drafted, should the Trade Calculator (a) keep offering those picks with a short note that the price is the last one before the draft, or (b) stop offering them?
- Fix check: risky because removing the prices from the build takes away the last value that decision 11 keeps in trade history, on share images, and in the other tools that call analyzeLeagueTrades. The stated two-week linger is also wrong: loadLatestPickSnapshots (lib\trade-analyzer.ts:745-760) finds its newest capture among the requested seasons only, so a trade whose only picks are from 2026 would keep the old price with no end, while one that also has a 2027 pick would lose it after 14 days. 23 stored 2026 drafts of 6 rounds or fewer are not marked complete, so some leagues may still need the price. A safer change leaves the build alone and changes only the calculator (a note, or no suggestion for a spent class).
- Duplicate of: none

### DATA-05-03
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, lib\on-the-clock\history-lookup.ts:371-380, and the note at app\tools\on-the-clock\on-the-clock-client.tsx:4039-4063
- Reason: Player values fall forward to the earliest later batch (line 294), but the pick retry orders newest first with no date limit. In all 15 dynasty snapshots completed before 2026-06-13, the stored 2027 mid 1st equals the price on the lock date (4,644 to 4,903, or 5,228 for Dynasty PPR) and not the June 13 price (5,629, or 6,012). All 15 hold trades with future picks, and the latest was locked on 2026-12-24. Lowered to Low because it is limited to drafts finished before June 13, and the review already says some inputs are estimated from the nearest snapshot after the draft.
- Fix check: safe with this change: on the retry, read rows after targetIso in ascending order (shapePickValues keeps the first row per pick, so the order matters), preferably only the first capture, then keep the current newest-first read as the last resort. Also throw when the first pick read returns an error: today an error is ignored and treated as no rows, which after the fix would give a recent draft the wrong later price. The caller (lib\on-the-clock\draft-snapshot.ts:293) already catches a throw and falls back. No test covers this function, so add one. Do not rebuild the 15 locked reviews without the owner's approval.
- Duplicate of: none

### DATA-05-04
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, but incomplete. The same wording can also appear in a rookie room at lib\on-the-clock\adp.ts:174 and :181, app\tools\on-the-clock\available-list.tsx:348, draft-radar.tsx:192 and :203, add-asset-dialog.tsx:126, signal-check-report.tsx:139, trade-analyzer.tsx:74 and :82, lib\on-the-clock\trade-assets.ts:242, and the "not available" lines in lib\on-the-clock\awards.ts and draft-grade.ts:267
- Reason: adpFormatKeyCandidates puts the "rookie" key first for a rookie pool, and resolveAdpSnapshot reads that key only from the dynastyprocess source, which lib\sync-rookie-adp.ts:7-20 describes as a FantasyPros expert consensus rank. In December 2026 captures, 0 Sleeper rows carry a rookie key and 406 dynastyprocess rows do. 12 of 49 stored snapshots use the key, all of them rookie pools, and buildSnapshotNotice always prints "Sleeper ADP". The site already names this source correctly elsewhere: marketLabel in lib\draft-value\guide-data.ts:264 says "FantasyPros rookie rankings".
- Fix check: safe with this change: pass the board's adpFormatKey into one shared label helper and use it at every place above, so the page does not mix two names. Use the existing name "FantasyPros rookie rankings" in place of the new term "rookie consensus rank", because the glossary (line 244) asks for the source to be named. The visible "ADP" column heading and its screen reader text must change together. Keep the current text for every other key: lib\on-the-clock\adp.test.ts:100, awards.test.ts:309 and :312, trade-assets.test.ts:144 and app\tools\on-the-clock\available-market-line.test.ts:59 pin it. Leave the draft tracker alone, since it always uses the "everyone" pool.
- Duplicate of: none

Not checked:
- What any page shows on screen. No browser was used.
- Whether the Trade Calculator's league import leaves out picks that are already spent.
- Whether every location listed under DATA-05-04 is reachable in a rookie room. They were found by text search and not each traced.
- The reviewer's averages for players taken in each third of round 1. My grouping covered only drafts stored as Dynasty PPR superflex and gave somewhat higher figures (late 2,601, mid 3,189). This does not affect the verdict.
- The "What matched" list at the top of the findings file, which holds no findings.
