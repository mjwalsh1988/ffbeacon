Audit fix phase handoff

Purpose: resume the fix phase (Phase 5) from here after a dropped connection or a session
limit. Never start again from the beginning.

Source of truth

- Owner's decisions and run rules: audit/DECISIONS.txt (copy of Downloads/codebase-audit.txt,
  received 2026-12-25). Read its HOW TO RUN THE WORK and OWNER INSTRUCTION sections first.
- One brief per issue, decision and owner note first: audit/fix/issues/NNNN.md
- Compact index for planning: audit/fix/index.json
- Rebuild both with: node audit/tools/make-fix-briefs.js
- Report artifact: https://claude.ai/artifact/KtmBfy6stq4iyNhMXF2f9T

Scale

- 1,612 issues. 1,555 approve, 10 modify, 47 skip. To build: 33 High, 318 Medium, 968 Low,
  246 Suggestion.

How each piece of work runs

- Orchestrator (Fable) plans and checks. Sonnet agents build. Opus agents review and research.
- Every batch: Sonnet build, Opus review, fixes applied, orchestrator check, full gate
  (typecheck, lint, npm test --silent, build), then a commit. Nothing is pushed.
- Work stays on main, unpushed (standing rule: no new branch without the owner's approval).
- Order: #5, #22, #31 first. Then the other High issues, Medium, Low, Suggestion.
- Before any statement that deletes or rewrites live rows: record the affected row count here.
- After each atomic task: update this file and progress.md.

Done (issue numbers, with the commit). All on main, none pushed.

- #5, #22, #19: commit 6592666f. Two Opus reviews. Full gate passed (13,534 tests).
- #31, #364: commit de101258. Next 15.5.31, eslint-config-next 15.5.31, sharp 0.35.6.
- Ask BEAM removal, #1112: commit 40008f3f. One Opus review.

Not committed on purpose: the audit/ folder (working files, untracked as the audit left it).

Watch items

- Week 18 kickoffs: all 16 week 18 games are stored with one placeholder time (midnight
  Eastern, Sunday 2027-01-10). After week 17, confirm the odds sync has stored the real
  times, or every week 18 projection freezes from that midnight under the #19 rule.
- Freshness: one false alert is possible around January 12 to 13 if Sleeper still reports
  "regular" 48 hours after the last projection write.

In progress

State of uncommitted work in the tree (2026-12-25, evening). Gate and commit each as its own
commit when no builder is editing. Files per item are in the notes below.

- READY TO COMMIT (built, Opus reviewed, review fixes applied):
  - EXTRA, not on the approved list, OWN COMMIT so the owner can drop it: Sleeper sync kickoff
    freeze. Files: lib/projection-run-window.ts and test, lib/sync-weekly-projections.ts,
    lib/sync-weekly-projections.kickoff.test.ts, lib/game-day-sync.ts, lib/cron-runs.ts
    (description text only), lib/build-beacon-projections.ts (shared reader moved),
    app/api/cron/sync-weekly-projections/route.ts.
  - #1, #274, #10, #1033 league sync. Files: lib/league-matchups.ts, lib/league-pulse.ts,
    lib/league-power-pulse.ts, their tests, lib/league-footprint-sync.test.ts,
    components/manager-ledger/how-it-works.tsx and test, comment edits in
    app/leagues/[league_id]/trade-ideas/page.tsx and
    lib/trade-builder/resolve-calculator-league.ts. CAUTION: #11, #12, #37 are being built on
    top of the same three lib files, so these will likely be committed together.
- REVIEW FIXES WITH THE BUILDER:
  - #32 failed bank payment (webhook route, lib/commerce/reconcile.ts, lib/commerce/stripe.ts,
    app/actions/commerce.ts, app/admin/orders/actions.ts).
  - #4 draft sync (lib/on-the-clock sleeper-sync.ts, draft-snapshot.ts, pulse-service.ts,
    app/api/on-the-clock/draft/route.ts, one line in on-the-clock-client.tsx).
- UNDER OPUS REVIEW: #6 Brief AI outage (lib/beacon-brief held.ts, curate.ts, ai.ts,
  health.ts, email.ts).
- BUILT, WAITING FOR A SHARED REVIEW with #21, #17, #13: #7 leaders board
  (lib/season-pulse/load.ts, data.ts, load.test.ts).
- BUILDING: #11 + #12 + #37 (one agent), #21, #13, #17.
- Typecheck note: lib/faab/league-faab.idp.test.ts fails typecheck while #17 is mid-build.

High issues not started: #2, #3, #8, #9, #14, #15, #16, #18, #20, #27, #28, #29, #30, #33,
#34, #35, #36. Group by area: #14 with #29 (manager pulse), #18 with #35 (ranking boards),
#3 with #15 (signal check picks).

UPDATE 2026-12-25 late evening (read this before the state list above; it is newer)

- Gate run on the whole tree with everything below in it: typecheck pass, lint pass,
  13,660 tests pass, build was running when this was written.
- #7, #13, #17, #21 were reviewed together by Opus: no blockers. Follow-ups still TO DO:
  a. Build #112 in the same release as #13 (two-week final: use each team's real is_final
     leg 1 score). Per the #112 verifiers: add it from input.results to simWeeks only, with
     sigma 0, for weeks playoffWeekStart to currentWeek - 1, not to weekLineups. Files
     lib/power-pulse/engine.ts around 372 and simulate.ts 263-271. pp-14 covers the version.
  b. #21: tighten readSleeperId (lib/player-profile.ts 223-226) and lib/player-trades.ts:109
     to digits or isNflTeamCode (lib/nfl-teams.ts), per the #647 verifier notes; in
     components/player-profile/player-hero.tsx pass sleeperId null to PlayerPortrait when
     position is DEF. Reflow lib/sleeper-player-lookup.ts:9; fix the "numeric string"
     comment in components/player-headshot.tsx:12.
  c. With #3: replace the /^\d+$/ test with isSafeSleeperId at lib/league-signal-check.ts:196
     and app/tools/trade-calculator/import-actions.ts:489 (153 stored trades include a team
     defense and cannot be graded today). lib/manager-pulse/load.ts:695 is covered by #117.
  d. Reflow the header comment in lib/league-schedule/playoff-legs.ts:4-8.
  After a, b, d: these four are ready to commit (one commit each, or #13 with #112).
- #6: all 16 findings of review-0006.md applied by the builder. Second Opus review running;
  it saves to audit/fix/reports/review-0006-second.md. Files: lib/beacon-brief ai.ts,
  curate.ts, email.ts, health.ts, held.ts, held.test.ts, followup.ts, merge.ts,
  failed-task-resolution.ts; components/admin/beacon-brief/moderation-manager.tsx;
  app/admin/beacon-brief/page.tsx.
- #11, #12, #37: built (report with the after-push SQL in
  audit/fix/reports/build-0011-0012-0037.md). Opus review running; it saves to
  audit/fix/reports/review-0011-0012-0037.md. Files: lib/sleeper-league-chat.ts and test,
  lib/league-pulse.ts, lib/league-footprint-sync.test.ts, lib/on-the-clock/sleeper-sync.ts
  (one line, shared with #4), lib/league-activity/project.ts and project-results.test.ts,
  lib/league-relay processed-time.ts and test, relay.ts, preview.ts, waiver-run.ts and test,
  post.ts, default-settings.ts.
- #32 and #4: review fixes applied, READY TO COMMIT.
  #32 files: app/api/orders/webhook/route.ts and test, app/actions/commerce.ts,
  app/actions/commerce.membership.test.ts, app/admin/orders/actions.ts,
  lib/commerce/stripe.ts and test, lib/commerce/reconcile.ts and test,
  lib/commerce/payment-intent-id.ts.
  #4 files: lib/on-the-clock sleeper-sync.ts, draft-snapshot.ts, pulse-service.ts and their
  new tests (sleeper-sync-failed-reads, draft-snapshot-finalize, pulse-service-nfl-state,
  sleeper-sync-ip-budget), app/api/on-the-clock/draft/route.ts and its test,
  app/tools/on-the-clock/on-the-clock-client.tsx (one expression). Note sleeper-sync.ts also
  holds the one-line #11 chat strip, so #4 and #11 share that file.
- New finding outside the audit: the relay's live read takes the 50 oldest moves in the
  window including ones already handled, so a league with more than 50 in the window posts
  newer ones late (the #11/#12/#37 reviewer was asked to judge it).

UPDATE 2026-12-25 night (newest)

- Gate passed on the whole tree (typecheck, lint, 13,660 tests, build exit 0).
- COMMITTED after that gate, unpushed: the Sleeper sync kickoff freeze (own commit) and #32.
  progress.md entries for these two are still TO DO.
- #4 is NOT committed: lib/on-the-clock/sleeper-sync.ts also holds the #11 chat strip line,
  and #11 is still under review. Commit #4 once the #11 review is in (together or after).
- Builders sent back in after the gate, so a new gate is needed before the next commits:
  #6 builder applying review-0006-second.md (12 findings, 5 missing tests);
  #21 builder applying follow-up b above; #13 builder building #112 and item d above.
- Still waiting: Opus review of #11, #12, #37.

UPDATE 2026-12-25 late night (newest of all)

- #6: second review findings all applied (326 tests pass). ACCEPTED, ready to commit after
  the next gate. Moderation changes were not checked in a browser.
- #21: tightening applied (328 tests). Ready to commit after the next gate. Leftover for
  the batch that owns components/player-headshot.tsx: skip the photo request when the id
  is a team code.
- #11, #12, #37: Opus review saved at audit/fix/reports/review-0011-0012-0037.md, no
  blocker. Builder is applying 11-A, 11-B, 12-A, 12-B, 12-C, 12-D, 37-C, 37-D and updating
  the build report with two more #11 cleanup statements. After that: ready to commit
  (with the league sync group and #4, which share files).
- #11 correction for the owner: no chat TEXT is stored today (the text fields are null in
  all 2,299 rows). What is public is who wrote last and when (2,281 rows).
- Run the #12 repair and #11 cleanup through the Supabase MCP only (the repair takes about
  25 seconds, over the 8 second API limit), after deploy plus about 15 minutes; re-run the
  counts until 0.
- Give to the #357 builder: 37-A in that review (the 50 row limit can now LOSE waiver
  claims once the waiver channel is on; page the window, order by id last, chunk ledger
  lookups, do the oversized digest fix first or together). Waiver channel is off today.
- OWNER QUESTIONS to add (not built):
  a. 37-B: a trade accepted two or more weeks after it was offered is not stored or posted
     until someone presses Refresh (12 known this year). Fix is to look back three weeks on
     each sync, two more Sleeper requests per sync. My pick: yes.
  b. 11-C: Sleeper's mascot message lines that a manager writes for an opponent are stored
     and publicly readable (103 rows have text). Nothing on the site uses them. My pick:
     strip them the same way.
- Still building: #112 (with #13).

UPDATE 2026-12-25 end of first High round (NEWEST; overrides every state note above)

- Second full gate passed (typecheck, lint, tests, build) and these are COMMITTED on main,
  unpushed, progress.md entries AUDIT-FIX-03 to 09 written (progress.md itself is still
  uncommitted; commit it with the next batch): kickoff freeze, #32, #6, #7, #21 (+647
  trade part), #37, and one commit for #1, #274, #10, #1033, #11, #12, #4.
- Only uncommitted code left: #13 + #17 + #112 (lib/faab/league-faab.ts and idp test,
  lib/league-activity/labels.ts, lib/league-leaderboards/build.ts,
  lib/league-schedule/playoff-legs.ts, lib/power-pulse/*, lib/playoff-round-type.ts).
  #13 and #17 reviewed clean. #112 review at audit/fix/reports/review-0112.md: safe to
  ship; builder applying findings 1 to 3. Then gate and commit: #17 alone is not
  separable from #13 in league-faab.ts, so commit #13 + #112 + #17 as one or two commits.
- #112 reviewer: the other simulator users (FAAB what-if, trade impact, breakdown, WAR
  upgrade) are NOT affected; no change needed there.
- New owner question: commissioner score overrides (custom_points) are ignored at the sync
  (lib/league-matchups.ts:506); 43 final rows carry one. Same as sync report item 4.3.
- NEXT: remaining High issues #2, #3 (+15, plus the two defense filters), #8, #9,
  #14 (+29), #16, #18 (+35), #20, #27, #28, #30, #33, #34, #36. Then Medium batches.

UPDATE second High round (newest)

- #16 built (lib/trade-impact roster-swap.ts, evaluate.ts, reasons.ts, asset-notes.ts,
  types.ts and tests; components/trade-ideas/trade-outcome.tsx). Opus review running, saves
  to audit/fix/reports/review-0016.md. New visitor wording to show the owner: "It thins
  your WR. Your WR starters project 6.1 fewer points a week after this trade."
- #9 built (supabase/migrations/0409_roster_rates_recent_leagues.sql NOT applied;
  lib/waiver-wire availability-words.ts and test, load.ts, load.test.ts, types.ts;
  components/waiver-wire/board-rail.tsx; app/waiver-wire/[week]/page.tsx and page.tsx).
  Opus review running, saves to audit/fix/reports/review-0009.md. DATABASE STEP AFTER THE
  PUSH: apply 0409, run select public.refresh_player_roster_rates(2026), regenerate types.
  Held because it shifts live rostered percentages before the new wording is live.
- #112 review fixes applied (262 power-pulse tests). #13 + #17 + #112 READY TO COMMIT
  together after the next gate.
- #8 built (lib/idp/seasons.ts and test, lib/calculate-idp-seasons.ts,
  lib/player-profile/defender.ts and test, components/player-profile/defender-scoring.tsx,
  lib/player-profile-cache.ts, lib/sync-sleeper-stats.ts and test, and unapplied
  supabase/migrations/0410_idp_finishes_missing_snaps.sql). Builder report with count
  select: audit/fix/reports/build-0008.md. Opus review running, saves to
  audit/fix/reports/review-0008.md. Rows the rule adds (regular season): 2025 week 18 487,
  2020 week 17 31, 2022 week 17 13, 2026 week 16 32. DATABASE STEPS AFTER THE PUSH: apply
  0410, npm run calculate:finishes, npm run calculate:idp-seasons -- --all. Issue 86
  rewrites the same SQL function: its migration must start from 0410.
  Owner question: 2022 week 17 has 13 defender rows probably from the cancelled BUF-CIN
  game; count it as a game or exclude it (reviewer checking).
- #2 built (uncommitted diff in lib/league-power-pulse.ts, lib/league-on-demand-sync.ts
  and their two tests). Opus review running, saves to audit/fix/reports/review-0002.md.
- #16 review saved at audit/fix/reports/review-0016.md; builder applying findings 1 to 6
  and building #606 in the same pass. Needs its own issue for the owner: load defenders
  into the trade finder so the headline lineup change counts them.
- Reviews of #8 and #9 still running.

UPDATE third gate (NEWEST)

- Third full gate passed. COMMITTED, unpushed: #13 + #112 + #17 (one commit) and
  #16 + #606 (one commit). progress.md has AUDIT-FIX-03 to 11 but is itself uncommitted.
- 12 commits since the start of the fix phase, none pushed.
- Uncommitted and waiting for review results: #2 (review-0002.md), #8 (review-0008.md,
  migration 0410 unapplied), #9 (review-0009.md, migration 0409 unapplied).
- Wording the owner should hear (reported in chat 2026-12-25): the #16 and #606 sentences,
  especially the footnote "Lineup points are averaged over weeks 9 to 14." and "The week
  by week figures and odds cover the 10 weeks left."
- #128 (where the lineup window starts) should follow #606 soon.
- High issues not started: #3 (+15, plus defense filters), #14 (+29), #18 (+35), #20,
  #27, #28, #30, #33, #34, #36.

- #2 + #1201: review findings 1 to 3 applied, finding 4 reverted on purpose (it stopped a
  forced refresh saving the weeks that answered). READY TO COMMIT after the next gate.
  Files: lib/league-power-pulse.ts and test, lib/league-on-demand-sync.ts and test,
  app/leagues/[league_id]/power-pulse/page.tsx, empty-state.test.tsx (new, same folder).

- Third High round started: Sonnet builders on #20, #27, #28, #30. Each saves its report
  to audit/fix/reports/build-00NN.md. Each needs an Opus review afterwards (save to
  review-00NN.md), then fixes, then gate, then commit. High issues still not started after
  these: #3 (+15, plus defense filters), #14 (+29), #18 (+35), #33, #34, #36.

- Built and under Opus review (reports in audit/fix/reports, build-00NN.md and
  review-00NN.md): #28 (components/player-guess-combobox.tsx and test), #30 (see
  build-0030.md for files; privacy sentences for the owner to hear are in it), #20 (see
  build-0020.md). #27 still building. Reviews of #8 and #9 still running.
- #30 after deploy: run the count select in build-0030.md; plain IP rows should reach 0
  within about two days. Related #221 (unsalted hashes in two routes) should ship in the
  same deploy if the reviewer agrees.

- #27 built (files in audit/fix/reports/build-0027.md); Opus review running, saves to
  review-0027.md. Open owner decision from it: no weekly Brief edition covers the Super
  Bowl (week 22 is the Pro Bowl week, the Super Bowl is week 23, past the last edition).
  Also check after the wild card round that playoff stats are being stored.
- #28 review (review-0028.md): safe; builder applying findings 1 to 4 (also touches
  components/format-toggle.tsx and components/source-toggle.tsx). Owner question: five
  search lists have a faint highlighted row (finding 5); my pick is the solid highlight.

UPDATE fourth gate round (NEWEST)

- Fourth gate: typecheck, lint, tests passed; build was running. Commit after it: #2 +
  #1201; #28 (components/player-guess-combobox.tsx and test, format-toggle.tsx,
  source-toggle.tsx, same-page-controls.test.tsx); #30 (files in build-0030.md).
- TO SEND after the gate (not yet sent when this was written):
  a. #20 builder (agent aa2997edf156eaa48): apply review-0020.md findings 1 to 5, 7, 8.
  b. #30 builder (agent a65c83b7bfc0504bd): build #221 per review-0030.md finding 1.
     After the push: null the three old guide_question_submissions ip_hash values, and
     optionally delete the 3 plain On The Clock rows (SQL in review-0030.md).
  c. #27 builder (agent a97a6da54626bceae): apply review-0027.md findings 1, 2 (coordinate
     with the #8 change in lib/sync-sleeper-stats.ts line 222), 5, 6, 7. NOT 3 or 4 until
     the owner answers. #27 is NOT safe to ship until finding 1 is fixed.
- OWNER DECISIONS from #27 (asked in chat):
  1. Super Bowl edition: A skip Feb 9 and publish one Super Bowl edition Feb 16 (my pick),
     B a preview edition Feb 9 then a week 23 edition Feb 16, C leave as is. Needed
     before Feb 9, 2027.
  2. Brief playoff word minimum 1,500 in place of 3,000, and the stored prompt no longer
     demanding a projection report in the playoffs (migration plus seed). My pick: yes.
- Reviews of #8 and #9 still running.

- Fourth gate passed in full. COMMITTED: #2 + #1201, #28, #30. 15 commits so far,
  none pushed. Items a, b, c above were SENT to their builders after the gate.
- Uncommitted now: #8, #9 (reviews running), #20 (fixes in progress), #27 (fixes in
  progress), #221 (building). progress.md (entries to AUDIT-FIX-14) is uncommitted.

- #20: review fixes applied (128 tests). READY TO COMMIT after the next gate. Files in
  audit/fix/reports/build-0020.md (lib/player-profile.ts, lib/player-profile/game-log.ts,
  components/player-profile overview-tab, stats-tab, weekly-projections, four test files).
- #27: fixes for findings 1, 2, 5, 6, 7 applied; second Opus review running, saves to
  review-0027-second.md. lib/sync-sleeper-stats.ts now holds both the #8 and #27 changes,
  so #8 and #27 must be committed together or by hunk.
- #221: built (build-0221.md); Opus review running, saves to review-0221.md. Possible
  owner decision: #221 and #245 disagree on the guide form limit key.

- #221: Opus review (review-0221.md) says safe to ship as built; one test nit sent to the
  builder. READY TO COMMIT after the next gate. Files: app/api/guide/submit/route.ts and
  route.test.ts, app/api/on-the-clock/report-format/route.ts and route.test.ts,
  app/privacy/page.tsx. AFTER THE PUSH: update guide_question_submissions set ip_hash =
  null where ip_hash is not null; (3 rows counted 2026-12-25; count again first).
- For the #245 builder: keep the network key (hashClientIp(req, "guide-submit")) with the
  one-step limiter, stop saving ip_hash on the message row, then take "a contact message"
  out of the privacy sentence on how long hashes are kept. No owner decision needed.
- The owner is at the keyboard (2026-12-25 night) and approved rollback-test prompts for
  the #8 and #9 reviewers; both were told to ask again if a prompt timed out.

- #27 second review (review-0027-second.md): weeks 19 to 21 and round 4 odds safe to
  ship; builder applying its findings 1 (keep refreshing regular week 18 in January) and 2
  (odds cron maxDuration 180). Then READY TO COMMIT together with #8 (shared
  lib/sync-sleeper-stats.ts) once the #8 review is in.
- Manual step after the season: run the stats sync by hand for post week 4 (Super Bowl)
  so late snap counts are stored.

UPDATE fifth gate round (NEWEST)

- Fifth gate started with #20, #221, #27, #8, #9 in the tree: typecheck and lint passed,
  tests were running. If tests and build pass, commit #20 and #221 (both fully reviewed).
- TO SEND after the gate:
  a. #9 builder (agent a6557f9d38e6dc538): apply review-0009.md findings 1 to 5.
  b. #8 builder (agent ace79b2fa3316bf5c): apply review-0008.md findings 1, 2, 4, 5, 7 and
     the cache key bumps in finding 3 (rankings v2, faab-manual-defenders-v3, guide v5).
     The cancelled 2022 week 17 BUF at CIN game is EXCLUDED (verifier: old finishes do not
     move except for real gaps); owner may reverse.
- Both rollback tests ran on production and kept nothing (owner approved the prompts).
  #9: window 21 days, 395 leagues (180 dynasty), 1,655 rows, 0.5 s.
  #8: rebuild 21.9 s, defender finishes changed 2020 464, 2022 30, 2025 938, 2026 288;
  offense unchanged.
- #8 RELEASE ORDER (matters): apply 0410, npm run calculate:finishes, npm run
  calculate:idp-seasons -- --all from this working tree, then deploy, with no 09:00 UTC
  nightly run in between. So this is done with the owner at push time.
- #86 builder: both #8 and #86 replace rebuild_positional_finishes. If 0410 is unapplied,
  put #86 into 0410 (having bool_or(ps.gp > 0) after the offensive group by, not a where);
  same line in get_player_positional_finishes keeping its grants. Details in
  review-0008.md.

- Fifth gate passed in full. COMMITTED: #20 and #221. 17 commits so far, none pushed.
  Items a and b above were SENT to the #9 and #8 builders after the gate.
- Uncommitted now: #8 (fixes in progress, migration 0410 unapplied), #9 (fixes in
  progress, migration 0409 unapplied), #27 (ready; shares lib/sync-sleeper-stats.ts with
  #8, so commit #8 and #27 together). progress.md (entries to AUDIT-FIX-16) uncommitted.
- After #8 and #9 fixes land: gate, then commit #9 alone and #8 with #27.
- High issues not started: #3 (+15, plus the two defense filters), #14 (+29), #18 (+35),
  #33, #34, #36. Then the Medium batches in audit/fix/batches.json.

- Fourth High round started (Sonnet builders, reports to audit/fix/reports):
  #3 + #15 with the two defense id filters (build-0003-0015.md), #14 + #29 with the
  Manager Pulse defense filter from #117 if they touch that file (build-0014-0029.md),
  #18 + #35 (build-0018-0035.md), #33 (build-0033.md). Each needs an Opus review after.
  High issues still not started after these: #34 (Supabase email templates, dashboard
  work through Claude in Chrome) and #36.

- #9: review findings 1 to 5 applied (289 tests). READY TO COMMIT after the next gate.
  Files in audit/fix/reports/build-0009.md, plus components/waiver-wire/board-rail.test.tsx
  and app/admin/long-shot/long-shot-settings-manager.tsx. Migration 0409 stays unapplied
  until the push; then apply, regenerate types, run npm run calculate:roster-rates.

- #8: review fixes applied (736 tests); second Opus review running with a repeat of the
  rollback test on the updated 0410, saves to review-0008-second.md.
- #33: built (build-0033.md); Opus review running, saves to review-0033.md. New wording
  for the owner is quoted in build-0033.md.

- #8 second review (review-0008-second.md): safe to ship. Rollback test of the updated
  0410 ran on production and kept nothing: 24.6 s, 2022 no change, 2020 464, 2025 938,
  2026 288 finishes changed, offense unchanged. Builder applying three small items (two
  more cache keys, one test). Then #8 + #27 are READY TO COMMIT together.
  #8 RELEASE ORDER at push time: apply 0410, npm run calculate:finishes, npm run
  calculate:idp-seasons -- --all from this tree, deploy before the next 09:00 UTC job.

- #8: all second review items applied (814 tests). #8 + #27 READY TO COMMIT together
  after the next gate. #8 also changed lib/ranking-boards/seed.ts (cache key).
- WATCH before the next gate: a builder in the current round added
  app/tools/custom-rankings/board-changed-choice.test.tsx importing
  @testing-library/react, which the project does not have (use the in-repo DOM harness in
  app/tools/trade-calculator characterization-dom.ts and characterization-harness.ts; do
  not add a dependency). lib/league-signal-check.ts was mid-edit (missing ValueResolver).

- #14 + #29 + #117 built (build-0014-0029.md); Opus review running, saves to
  review-0014-0029.md. NOTE: that builder appended AUDIT-FIX-17 and 18 entries to
  progress.md itself before commit; check and renumber them when committing. Its finding:
  the Manager Pulse avoid list has never shown for anyone (all 48 stored reports have 0).

- #33 review (review-0033.md): NOT safe until findings 1 to 3 are fixed; builder applying
  1 to 8, 10, 12. Needs a SECOND Opus review afterwards. Separate issue to raise: a
  successful status, names or clear action refreshes the pick list and can hide a pick
  still in flight (finding 11).
- #18 + #35 built (build-0018-0035.md; that builder appended AUDIT-FIX-19 and 20 to
  progress.md itself); Opus review running, saves to review-0018-0035.md.
- lib/league-signal-check.ts fails typecheck (missing ValueResolver export) while the
  #3 + #15 builder is mid-edit; must be clean before the next gate.

- #33: review fixes applied; second Opus review running, saves to review-0033-second.md.
- #14 + #29 + #117 review (review-0014-0029.md): 29 and 117 correct, 14 NOT safe; builder
  applying findings 1 to 6. Needs a SECOND Opus review afterwards.
  OWNER DECISION (asked in chat): minimum league-seasons before a manager gets an avoid
  list. 36 (my pick, built as the default): one of today's 47 managers shows a list, about
  a 1 in 20 chance a name is luck. 24: about 6 managers, about 1 in 8.
  Separate items to raise: wasRookie is always null in Manager Pulse (players.draft_year
  is null on every row); a rebuild that loses some leagues can replace a complete report.

- #18 + #35 review (review-0018-0035.md): 18 correct; 35 guard sound and secure but NOT
  safe until findings 1 and 2 are fixed; builder applying 1 to 8 and 10. Needs a SECOND
  Opus review afterwards. Later task: closing the check-to-write gap fully needs a
  database function shared with the board editor (a migration). #313 ships separately.
- Both the #14 and #18 builders were told to remove the progress.md entries they added.

- #33 second review (review-0033-second.md): safe once its finding 1 is fixed; builder
  applying 1 to 7. After that #33 is READY TO COMMIT (no third review needed; I check the
  builder's report against the seven items). Two separate items to raise with the owner:
  alert placement on a phone and behind an open sheet or dialog (needs a browser check),
  and a successful status, names or clear action briefly hiding a pick still saving.
- CONTEXT NOTE: this session's context is nearly full. Everything needed to resume is in
  this file. State at this point: builders running for #3 + #15, #14 + #29 + #117 fixes,
  #18 + #35 fixes, #33 fixes. Ready to commit at the next quiet gate: #8 + #27 (together),
  #9, and #33 once its fixes land.

- #3 + #15 + defense ids built (build-0003-0015.md); my Opus review running, saves to
  review-0003-0015.md. That builder appended three entries to progress.md itself: check
  and renumber at commit. Its unfixed finding to raise: lib/league-startup-picks.ts near
  line 233 treats only slugs starting with "dynasty" as dynasty, so best ball dynasty
  leagues never resolve startup picks (reviewer asked to count and give the change).
  Owner will notice: 407 non-dynasty trades that moved a pick lose their Signal Check
  card, and the relay stops posting such trades.
- RESUME ORDER if this session ends here: 1) wait for or re-run the fix passes for #33
  (review-0033-second.md items 1 to 7), #14 (review-0014-0029.md items 1 to 6) and #18 +
  #35 (review-0018-0035.md items 1 to 8 and 10), each with a builder report update;
  2) second Opus review for #14 and for #18 + #35; 3) apply review-0003-0015.md;
  4) clean up progress.md (builders added entries; write AUDIT-FIX-17 onward once, in
  commit order); 5) full gate; 6) commits: #9; #8 + #27; #33; #14 + #29 + #117;
  #18 + #35; #3 + #15. Then High #34 and #36, then the Medium batches.

- #33: second review items 1 to 7 applied (17 tests, typecheck, eslint clean). #33 is
  READY TO COMMIT after the next gate. Resume step 1 no longer includes #33.

- #14 + #29 + #117: review findings 1 to 7 applied (446 tests); second Opus review
  running, saves to review-0014-0029-second.md. Builder removed its progress.md entries.
  Avoid floor is the admin setting "Avoid league-seasons" (default 36). Open for the
  owner: a league that fails every time keeps the old report and retries every 10
  minutes on visits with no cap (second reviewer asked whether to cap it).

- #18 + #35: review findings applied (139 tests); second Opus review running, saves to
  review-0018-0035-second.md. Builder removed its progress.md entries. Commit must NOT
  include lib/ranking-boards/seed.ts (that one-line cache key change belongs to #8).
- No builder is editing now except possible follow-ups from the three reviews still out
  (#14 second, #18 + #35 second, #3 + #15 first). A gate can run now for #9, #8 + #27 and
  #33 if the tree typechecks; the other three groups would then need a later gate.

- GATE 6 in progress: typecheck and lint passed on the whole tree; npm test --silent
  running; build after it. NO builder may edit until it ends. Then commit #9, #8 + #27,
  #33 (those three are final).
- #14 second review (review-0014-0029-second.md): safe once two fixes are in. HELD until
  gate 6 ends, then send to builder a6b42016c38473142: items 1 to 7 from that report
  (1: tooOldToKeep, 3 days, in lib/manager-pulse/finalize.ts; 2: sample.ts figures 0.034,
  0.041, 0.022; 3 throw on failed cached read; 4 wording; 6 "under 1%" style for tiny
  shares; 7 integer check on the setting) plus its tests. Item 5 ("this season" wrong
  after the March rollover) is its own item, due before March. No third review needed if
  the builder reports exactly those changes. OWNER DECISION: keep an old full report for
  3 days when a league keeps failing (my pick, reviewer's pick).

- #18 + #35 second review (review-0018-0035-second.md): safe once its findings 1 and 2
  are fixed; no third review needed. HELD until gate 6 ends, then send to builder
  aafcf38a1165b77a6: findings 1 to 5 from that report with tests. Separate items to
  raise: #348 should come soon; "Start a different run" on a finished, saved board
  returns "Could not find that run." (check whether an issue lists it).

- OWNER ANSWER 2026-12-25: "i agree with your decision on that one open decision you
  just sent me". I read this as the most recent one: keep an old full Manager Pulse
  report for 3 days when a league keeps failing. APPROVED. The 36 league-season avoid
  minimum was asked earlier and is not clearly covered by this answer; it stays the
  built default (an admin setting) and I told the owner so.

- GATE 6: typecheck, lint and full tests passed; build running. It covers #9, #8 + #27,
  #33 and also #3 + #15 as reviewed.
- #3 + #15 review (review-0003-0015.md): SAFE TO SHIP, no blocking finding. After gate 6,
  send builder a8b002c7d8a3e6082 the two low test gaps (findings 2 and 3), tests only.
  Commit #3 + #15 after the next gate, with or after #14 (mp-5 bump) so Manager Pulse
  reports regrade. Look at one real share image after deploy.
  OWNER DECISION NEEDED (new, not in the audit): best ball dynasty leagues never match
  startup picks to players (58 leagues, up to 337 trades). Fix is one helper isDynastySlug
  in lib/on-the-clock/draft-derive.ts used at draft-derive.ts:120 and 138,
  lib/startup-draft.ts:79 and lib/league-startup-picks.ts:233, all in one commit. Side
  effect: On The Clock shows rookies only for a best ball dynasty rookie draft (correct).

- OWNER ANSWERS 2026-12-25 (second message): (1) avoid list minimum: owner wrote "24
  months history ... instead of 3 years". I read it as the offered choice, 24
  league-seasons in place of 36 (default of the "Avoid league-seasons" setting and the
  copy); the separate three-season rule is unchanged. Told the owner this reading.
  (2) Best ball dynasty startup picks: APPROVED, fix now (isDynastySlug, four places, one
  commit, tests per review-0003-0015.md finding 1).
- TO DISPATCH when gate 6's build ends and #9, #8 + #27, #33 are committed:
  a6b42016c38473142 (#14: second review items 1 to 7, default 24, 3 day keep);
  aafcf38a1165b77a6 (#18 + #35: second review findings 1 to 5);
  a8b002c7d8a3e6082 (#3 + #15: test gaps 2 and 3, plus the isDynastySlug fix as its own
  change for a separate commit). Then gate 7 and the remaining commits.

- GATE 6 PASSED IN FULL (typecheck, lint, tests, build). COMMITTED after it, unpushed:
  #9 (with 0409 unapplied), #8 + #27 (with 0410 unapplied, includes
  lib/ranking-boards/seed.ts), #33. progress.md entries for AUDIT-FIX-03 onward are
  still uncommitted and need writing for 17 onward (#9, #8, #27, #33, then the rest).
- Final fix passes dispatched to the three builders (#14 default 24 and 3 day keep;
  #18 + #35; #3 + #15 test gaps plus the approved best ball dynasty fix). Next: their
  reports, gate 7, commits for #14 + #29 + #117, #18 + #35, #3 + #15, best ball dynasty,
  and progress.md. Then High #34 and #36, then Medium batches.

- #18 + #35: final fixes applied (142 tests). READY TO COMMIT after gate 7. Files:
  lib/ranking-boards builder.ts, builder.test.ts, board-change.ts, board-change.test.ts,
  run-store.ts, run-payload.ts; app/tools/custom-rankings actions.ts, actions.test.ts,
  board-changed-choice.tsx, board-changed-choice.test.tsx, runner-board-change.test.tsx,
  runner.tsx, ranker-app.tsx, page.tsx.

- OWNER CONFIRMED 2026-12-25: the avoid list minimum is 24 league-seasons ("I meant 24
  leagues, not 24 months"). Matches what was sent to the #14 builder. The three-season
  rule is unchanged.

- #14 + #29 + #117: final fixes applied (452 tests, default 24, 3 day keep). READY TO
  COMMIT after gate 7. Files: app/admin/manager-pulse/manager-pulse-settings-manager.tsx,
  components/manager-pulse/affinity-section.tsx, and in lib/manager-pulse: affinity.ts,
  affinity.test.ts, default-settings.ts, finalize.ts, finalize.test.ts, input-types.ts,
  live-report.ts, live-report.test.ts, load.ts, load.test.ts, sample.ts, service.ts,
  settings.test.ts, tendencies.test.ts, types.ts, validate.ts.
- Waiting only on a8b002c7d8a3e6082 (#3 + #15 test gaps and the best ball dynasty fix),
  then gate 7.

- #3 + #15 final and best ball dynasty fix built (1279 tests targeted). READY after gate
  7. Files for #3 + #15: lib/league-signal-check.ts and .test.ts,
  app/tools/trade-calculator/import-actions.ts and import-actions.grade.test.ts,
  lib/trade-grading/partial.ts, lib/trade-analyzer.ts, lib/trade-analyzer-startup.test.ts,
  components/transaction-row.tsx and .test.tsx, app/api/og/trade/[transaction_id]
  route.tsx and route.test.ts. Files for best ball dynasty (own commit):
  lib/on-the-clock/draft-derive.ts and .test.ts, lib/startup-draft.ts and .test.ts,
  lib/league-startup-picks.ts and .test.ts.
- GATE 7 started (no builder editing). After it: four commits (#14 + #29 + #117;
  #18 + #35; #3 + #15; best ball dynasty), then progress.md entries in one commit.

- GATE 7 PASSED IN FULL. COMMITTED after it, unpushed: #14 + #29 + #117; #18 + #35;
  best ball dynasty startup picks (own commit, droppable); #3 + #15. Working tree is
  clean except progress.md and audit/.
- NEXT SESSION, FIRST: progress.md still holds uncommitted entries AUDIT-FIX-03 to 16
  and has NO entries yet for this round. Append, in the file's own format, entries 17
  onward for: #9; #8; #27; #33; #14; #29 + #117; #18; #35; #3; #15; best ball dynasty.
  Then commit progress.md alone.
- THEN: High #34 (Supabase email templates through Claude in Chrome) and #36; then the 77
  Medium batches and 109 Low and Suggestion batches in audit/fix/batches.json.
- New items found this round, not in the audit, to raise with the owner: alert placement
  in the draft room on a phone; a pick briefly hidden when a status or names change
  lands while it saves; wasRookie always null in Manager Pulse; "this season" in avoid
  copy after the March rollover (due before March); "Start a different run" on a
  finished saved board answering "Could not find that run."; closing the Ranker
  check-to-write gap with a database function.
- After deploy checks added this round: look at one real trade share image; all 48
  Manager Pulse reports rebuild once on next visit.

UPDATE 2026-12-25, new session (NEWEST; overrides the NEXT SESSION notes above)

- DONE: progress.md entries AUDIT-FIX-17 to 27 written; progress.md committed alone
  (69b74aad). Tree clean after it except audit/.
- Shared builder rules are now in audit/fix/BUILDER-RULES.md (every builder reads it).
- BUILDING (Sonnet), reports go to audit/fix/reports/build-<id>.md:
  #36 (build-0036.md), #34 code side (build-0034.md), and Medium wave 1:
  M-COPY-small (#174 175 176 177 178 189 190 191 192), M-COPY-06-1 (#179 to 188),
  M-COPY-09-1 (#193 to 199), M-DATA-01-1 (#84 85), M-DATA-03-1 (#88 89),
  M-DATA-small (#90 91 92).
- Each needs an Opus review (save to review-<id>.md), fixes, then one gate, then commits
  per batch. progress.md continues at AUDIT-FIX-28.
- #34 RELEASE RULE: the live site runs old code, so the Supabase email templates (Magic
  Link, Confirm signup) are pasted in the dashboard only AFTER the owner pushes. Old style
  links must keep working. Add to the after-push list.
- Medium batches not yet started: every M- id in audit/fix/batches.json except the six
  above. M-Z08-1-1 touches held trade builder files. M-COPY-01-1 (#173), M-PRIV-01-1 and
  M-WF07-1 share login files with #34: start them after #34 is committed.

- #36: built, Opus review (review-0036.md) findings 1 to 4 applied, my check done. READY TO
  COMMIT after the next gate. Files: app/admin/beacon-brief/actions.ts and actions.test.ts,
  components/admin/beacon-brief/sources-manager.tsx and sources-manager.test.tsx. Raise
  with the owner: a Relay created between the count and the delete is still removed;
  closing that needs a database change (2,285 Relays behind the one real source).
- #34: built (build-0034.md). Opus security review running, saves to review-0034.md.
  Templates generated in data/auth-email-templates. AFTER THE PUSH: paste
  magic-link-or-otp.html into Magic Link and confirm-sign-up.html into Confirm signup,
  then test both links on a second device.
- Wave 1 state: M-DATA-01-1 reviewed (#85 safe; #84 findings 1 and 2 with the builder).
  Reviews running: M-COPY-small, M-COPY-06-1, M-COPY-09-1, M-DATA-small (review-<id>.md).
  Still building: M-DATA-03-1 (#88 89).
- Noticed by builders, not fixed, to sort after reviews: Rankings Board still in footer,
  site search and tiles; other failed order reads shown as empty in
  lib/commerce/orders.ts; lib/guides/fantasy-football-terms.ts:177 best ball claim; share
  images and unpaired panel odd-number reason in playoffs (#104); last-place count 0 (#58).

- READY TO COMMIT after the next gate (built, Opus reviewed, fixes applied): #36;
  M-DATA-01-1 (#84 85); M-COPY-small (#174 to 178, 189 to 192; review finding 6 not
  applied on purpose); M-COPY-06-1 (#179 to 188). File lists are in each build report.
- Review fixes with the builder: M-DATA-small (#90 91 92, review findings 1 to 8),
  M-COPY-09-1 (#193 to 199, findings 1, 3 to 10).
- Opus reviews running: #34 (review-0034.md), M-DATA-03-1 (#88 89,
  review-M-DATA-03-1.md; unapplied migrations 0411 and 0412).
- DATABASE WRITE DONE (live rows, #194): 4 guide_entries rows on the rankings Signal
  Guide page (ids in review-M-COPY-09-1.md finding 2) said Rank 7d, Value 7d, seven days.
  Counted 4, updated 4 by id with a replace on those words only. The live columns already
  read Rank 30d and Value 30d, so this was safe before the push.
- For later batches: #710 must also rename Rankings board in app/about/page.tsx (187,
  275), app/author/michael/page.tsx (251), app/guides/fantasy-football-terms/page.tsx
  (651) and lib/llms/llms-full-txt.ts (126). #994 must use My Rankings, not Rankings
  boards. #104 must use the full not-chopped rule for the playoffs reason and cover the
  unpaired panel. #58 then shortens the Manager Pulse average finish label. Other failed
  order reads belong to #266, #1172, #1175, #1179, #1181, #1308. After #34 lands, check
  whether already connected surfaces at /auth/callback with a plain sentence (#197).

UPDATE gate 8 (NEWEST; overrides the wave 1 state lines just above)

- GATE 8 PASSED IN FULL (typecheck, lint, 14,071 tests, build). COMMITTED after it,
  unpushed, one commit each: #36 (bbf41193); M-COPY-06-1 #179 to 188 (c6c19050);
  M-COPY-small #174 to 178, 189 to 192 (3a9edf08); M-DATA-01-1 #84 85 (c1a58749);
  M-COPY-09-1 #193 to 199 (36614f70); M-DATA-small #90 91 92 (ae386cc1).
  progress.md has AUDIT-FIX-28 to 34 (commit it alone, next).
- Files shared by two batches were staged by hunk with the helper
  stage-hunks.js (session scratchpad; it is 40 lines: git diff -U0, pick hunks, git
  apply --cached --unidiff-zero). audit/fix/commit-map.json maps files to batches.
- UNCOMMITTED, still in the tree:
  #34: second review (review-0034-second.md) findings 1 to 4 and 6 with builder
  a803cf0f8cc0a38c4. No third review needed if it reports exactly those; then next gate
  and commit. Its files: group 0034 in commit-map.json plus lib/breadcrumbs.ts (auth
  hunks), lib/breadcrumbs.test.ts, app/reset-password/actions.test.ts.
  M-DATA-03-1 (#88 89): first review fixes applied; second Opus review running, saves
  to review-M-DATA-03-1-second.md. Its files: group M-DATA-03-1 plus the unclaimed
  entries guessed to it, plus one hunk each in lib/breakdown/metrics.ts and
  app/guides/how-ff-beacon-works/page.tsx. Migrations 0411, 0412 unapplied.
- #34 AFTER THE PUSH: paste the two templates from data/auth-email-templates into the
  Supabase dashboard (Magic Link, Confirm signup), run the live tests listed in
  build-0034.md, check whether Vercel Bot Protection challenges the emailed link or the
  button. On any code rollback, restore the old templates FIRST.
- #88 and #89 AFTER review: apply 0411 and 0412, regenerate types, check policies, run
  npm run calculate:projection-accuracy with the new code, then push. To save the week
  17 waiver board the code must be live before 2026-12-29 10:00 UTC.
- OWNER TOLD in chat, no answer needed unless he objects: #88 also moves the win-now and
  dynasty meters and the Safer floor verdict for about 10 percent of top 150 pairs.
- NEXT: Medium wave 2 from audit/fix/batches.json (builders read
  audit/fix/BUILDER-RULES.md). Login-file batches (M-COPY-01-1, M-PRIV-01-1, M-WF07-1)
  wait for the #34 commit.

- progress.md entries 28 to 34 committed alone. 26 commits since the fix phase began,
  none pushed.
- MEDIUM WAVE 2 BUILDING (reports to audit/fix/reports/build-<id>.md, each then needs an
  Opus review saved to review-<id>.md): M-DATA-02-1 (#86 87; #86 goes INTO unapplied
  0410); M-WF-commerce (#327 328 329 330 331 332 249, batches M-WF02-1, M-WF03-1,
  M-WF05-1); M-WF06-1 (#333 to 336 donate); M-WF08-1 (#229 230 339 340 341 342 league
  sync); M-WF12-1 (#251 252 353 to 356 Brief); M-WF13-1 (#253 254 255 357 to 361 relay,
  with 37-A); M-WF11-1 (#346 to 352 ranking boards); M-PRIV-02-1 (#224 to 227, Opus
  builder: account delete routine, analytics consent).
- Medium batches still not started after wave 2: M-COPY-01-1, M-DEPS-01-1, M-PRIV-01-1,
  M-SEO-01-1, M-SEO-04-1, M-WF07-1, M-WF09-1, M-WF10-1, M-WF14-1, and every M-Z id
  (M-Z08-1-1 is held: trade builder files).

WAVE 2 STATE (NEWEST)

- READY for gate 9 (built, reviewed, fixes applied): #34 (both reviews applied);
  M-DATA-02-1 (#86 87; #86 is inside unapplied 0410; rebuild took 66 s in the rollback
  test against 22 to 25 s before, cause not found, time the real run);
  M-WF06-1 donate (#333 to 336; unapplied 0413 with dispute_id; apply BEFORE the push).
- Review fixes with builders: M-WF-commerce (review findings 1 to 14; builder
  af261be918df04eb3); M-WF12-1 Brief (findings 1 to 14, 16, 17; builder
  acab0cbc4da40c1e4); M-WF13-1 relay (findings 1 to 10; builder a8896087abc9ec867).
- Opus reviews running: M-WF11-1 boards (review-M-WF11-1.md; unapplied 0415, 0416),
  M-WF08-1 league sync (review-M-WF08-1.md; unapplied 0414), M-PRIV-02-1
  (review-M-PRIV-02-1.md), M-DATA-03-1 second (review-M-DATA-03-1-second.md).
- Unapplied migrations in the tree now: 0409, 0410 (committed), 0411, 0412, 0413, 0414,
  0415, 0416. Numbers are unique.
- DECISIONS MADE under the owner rules, told to the owner in chat, reversible: #87 a Did
  not play row shows the stored projection; #331 free or partly refunded orders with
  canceled work leave Needs attention; #356 warning with override kept, a correction item
  opens only for an unacknowledged retracted Relay; #360 a league added after Monday gets
  no recap of that week (kept); #225 includes Iceland, Liechtenstein, Norway.
- RELEASE CHECKS added: 14 Stripe test mode cases for #327 (review-M-WF-commerce.md);
  Stripe dashboard: live orders endpoint must send charge.refunded and the four
  charge.dispute events; one supervised run of the account delete routine on a throwaway
  account (#224); dry-run the donation receipts script after the push.
- Later batches: #363 must add no form after a failed read on the membership settings
  page; admin relay page reads are #1187; claimHour is #561; trade grading format reads
  are #285.
- Privacy page (app/privacy/page.tsx) holds uncommitted hunks from two batches: two
  donation sentences (refund or dispute) from M-WF06-1, everything else from
  M-PRIV-02-1. Stage by hunk.

OWNER INSTRUCTIONS RECEIVED IN CHAT 2026-12-25 (NEWEST)

- #331: a partly refunded order with no pending work stays OFF Needs attention. As built.
- RANKING BOARD LIMIT (new feature, owner words): free members capped at 5 ranking
  boards; Beacon Plus members unlimited; the limit applies ONLY when the membership
  sales feature is turned on, set up the same way as the Game Plan lock (premium only
  when turned on, otherwise free); add it to the sales page and everywhere Beacon Plus
  benefits are listed; a free account already over 5 is locked from creating more and
  asked to delete boards down to the limit before managing them further; review after
  that it is built into the membership system properly, not bolted on. Build AFTER the
  M-WF11-1 review fixes land (same files). Replaces the audit cap of 50 as the member
  facing rule; whether 50 stays as a hidden safety cap when the feature is off is told
  to the owner.
- Reviewer database tests can expire waiting for approval; tell reviewers to resend.
- State: ready for gate 9: #34, M-DATA-02-1, M-WF06-1, M-WF13-1, M-WF12-1, M-WF08-1
  (0414, 0417), M-WF-commerce. Fixes with builders: M-WF11-1 (a11e1ed93df448c57),
  M-DATA-03-1 (a67b60ad5420e88cf), M-PRIV-02-1 (ae8a738659e639c00; 0418).

RANKING BOARD LIMIT, FINAL NUMBERS FROM THE OWNER (2026-12-25, replaces 5 and unlimited above)

- Free account: 2 boards. Beacon Plus: 25 boards maximum. Final choice per the owner.
- My Rankings page shows usage: a bar plus the exact count as real text, and a Get
  Beacon Plus button with a short pitch. Only when the membership feature is on.
- Over the limit: keep all boards, view and delete only, asked to delete down to the
  limit (or get Plus) before creating or managing.
- Feature off: orchestrator pick, told to the owner: everyone gets 25 (replaces the
  audit cap of 50 from 0416, in the feature commit).
- Live counts 2026-12-25: 9 accounts with 1 board, 1 account with 3.
- Build after gate 9 commits. Opus builder, Opus review, own commit.

UPDATE gate 9 (NEWEST)

- Gate 9 passed on the whole tree: typecheck, lint zero warnings, 1,127 test files and
  14,499 tests (one date expectation in lib/legal/membership-facts.test.ts updated to
  2026-12-25), build.
- Commits, main, NOT pushed: 6aaff01f (#34), 81c27af8 (#86 87), d130324b (#88 89),
  3ab6c076 (#333 to 336), 6ec525ec (#327 to 332, 249), 526650d0 (relay; holds one
  league sync block), 8641bb34 (league sync), 66a78c50 (boards), d45ca523 (Brief),
  1859632d (#224 to 227), then progress.md alone (entries 35 to 44). Next entry is
  AUDIT-FIX-45.
- Unapplied migrations: 0409, 0410, 0411, 0412, 0413, 0414, 0415, 0416, 0417, 0418.
  Order notes: 0413 before 0418; 0413, 0414, 0417 before the push; after 0418 a member
  changes a photo and a bookmark; press Create missing records on admin accounts.
- IN FLIGHT: ranking board limit feature (owner request; free 2, Plus 25, on only when
  the membership feature is on). Opus builder abfe7712ecb06a78e, report
  audit/fix/reports/build-board-limit.md. Then Opus review, gate, own commit. It
  replaces the 0416 cap of 50 with a new migration.
- OWED TO THE OWNER: read out the new privacy page sentences from 1859632d (committed
  before they heard them; changeable, nothing pushed). Stuck correction row
  406671d0-ed79-40a7-bd40-b82739c4f345 needs their word before a one-time close.
  Correction items have no close button (no audit issue). 27 Filtered posts with a
  send marker and no message id. Policy page dates are 2026-12-25; change if release
  is another day.
- Medium batches not started: M-COPY-01-1, M-DEPS-01-1, M-PRIV-01-1, M-SEO-01-1,
  M-SEO-04-1, M-WF07-1, M-WF09-1, M-WF10-1, M-WF14-1, every M-Z id (M-Z08-1-1 held).

PAUSED BY THE OWNER 2026-12-25 (session limit). NEXT SESSION, FIRST (NEWEST)

- progress.md entries 35 to 44 are committed. Tree holds ONLY the uncommitted ranking
  board limit feature (free 2, Plus 25; build report audit/fix/reports/
  build-board-limit.md; new migrations 0419 and 0420, unapplied; switch off by default).
- Its Opus review was STOPPED mid-run to save the session limit. No review file may
  exist (check audit/fix/reports/review-board-limit.md; if partial, discard it).
  Next: run the Opus review again (owner question first: built into the membership
  system like Game Plan, or bolted on; rollback test of 0415, 0416, 0419, 0420 in one
  begin and rollback call), apply findings, plus this decided fix: the opt out of
  community rankings switch stays usable on a locked board. Then full gate, one feat
  commit, progress entry AUDIT-FIX-45, handoff. Do not push.
- Then the remaining Medium batches, then Low and Suggestion.
- Open with the owner: deletion record kept with no end date (ok or a period); stuck
  correction row 406671d0; whether the board limit should share the Game Plan start
  date of February 1, 2027.

OWNER INSTRUCTION 2026-12-25, LATE (NEWEST, OVERRIDES the earlier never push rule at the checkpoint only)

- STRICT STOP: when every High and every Medium item is done (built, reviewed, gated,
  committed), STOP. Do not start Low or Suggestion batches.
- At that stop, take ownership and give the owner a report to review: what is done,
  what is left over (held items, owner decisions, Low and Suggestion counts, manual
  release checks), in plain words.
- At that stop, as long as it is safe, PUSH all commits to main so the fixes go live,
  then evaluate where everything stands. Owner words: push to main all of the commits
  ... get these fixes live and then evaluate.
- Safe means (orchestrator reading): full gate passes on the final tree; every
  migration that must precede the code is applied first in the recorded order (standing
  approval covers applying them), types regenerated, policies checked; row counts
  recorded before any statement that deletes or rewrites live rows; after the push the
  live site is checked (Vercel data cache survives a deploy) and the after-push steps
  run (auth email templates, after-deploy migrations, rebuild scripts). If a step is
  not safe or cannot be verified, do not push that part: stop and say exactly why.
- Still never: create a branch, force push, push before the checkpoint.
- The ranking board limit feature (free 2, Plus 25) is part of the work before the stop.

Notes to pass to later builders

- Team defenses (#21 follow-through): the digits-only player id filter also drops defenses in
  lib/league-signal-check.ts:196 (give to the #3 and #15 builder),
  app/tools/trade-calculator/import-actions.ts:489 (same builder), and
  lib/manager-pulse/load.ts:695 (give to the #14 and #29 builder).
- #501 builder: never delete news_ingestions rows with status 'new' or 'error' (held posts).
- lib/sleeper.ts: getSleeperRosters, getSleeperLeagueUsers, getSleeperTradedPicks,
  getSleeperWeekTransactions, getSleeperLeagueDrafts and getSleeperDraftPicks have no
  production callers left after #4. Delete them in a code health batch and adjust
  lib/sleeper-lookup.test.ts.

New findings outside the audit, reported to the owner, not fixed

- FAAB, chopped league, bidding on a defender: the substitute count loads players without
  defender positions (near "const subPlayers" in lib/faab/league-faab.ts), so it is likely
  always zero and no substitute discount applies to defender bids.

Reviews saved to file: audit/fix/reports/review-0006.md (#6, 16 findings, builder applying
them; needs a second Opus review afterwards).

Owner decisions asked 2026-12-25 and not yet answered

- Sync report items 4.1, 4.2, 4.3, 4.5 (see above).
- Extra projection runs on Wednesday, Friday and Saturday game days, so late scratches land
  before kickoff now that started games are frozen. The owner's recorded rule is one run a
  day on those days, so the schedule was not changed.
- Whether to keep the Sleeper sync kickoff freeze at all (it is its own commit).
- Trade builders: which to keep (report in audit/fix/reports/trade-builders.md).
- Whether to commit the audit/ folder.

Dashboard checks still to do (Claude in Chrome)

- Stripe: confirm the live orders endpoint sends checkout.session.async_payment_failed (#32).
- #5, #22 follow-up: the Opus review found 7 points (season-only hand run, failed calendar
  read, beacon build delete on played weeks, freshness January, short calendar, skip test,
  test gaps). The same Sonnet builder is applying them and building #19 (same deadline).
- Ask BEAM removal: built by Sonnet, uncommitted, Opus review running. Code only. Redirect
  /tools/ask-beam to /tools. Privacy page BEAM section removed (#1112). After the push, drop:
  tables beam_player_aliases, beam_queries, beam_learning_requests, beam_settings; functions
  beam_search_players, cleanup_beam_queries; guide_pages row 'ask-beam' and its 9
  guide_entries; then regenerate types. Drop beam_learning_requests before beam_queries
  (foreign key). NEVER drop players.search_name, idx_players_search_name_trgm, pg_trgm or
  try_claim_rate_limit: player search and Long Shot use them. Leave players.search_last_name
  in place (unused, harmless). Counted 2026-12-25: beam_queries 83 rows (74 linked to an
  account), oldest 2026-08-13. Count rows again first.
  Opus review of the removal: nothing broken; small fixes sent back to the builder (privacy
  effective date, restored guide route tests, comment rewraps). The privacy effective date
  must be set to the real ship date at the final commit. Do this soon after the push: the 180 day prune of logged questions
  no longer runs in the new code and beam_learning_requests can hold names and emails.
- Sync path check (owner rule with #10): DONE, report in audit/fix/reports/league-sync-paths.md.
  Four new items in it (sections 4.1, 4.2, 4.3, 4.5) wait for the owner's decision and were
  reported to the owner 2026-12-25: recheck final weeks for scoring changes, always fetch
  scores on a real sync, commissioner score overrides, past seasons. Sections 4.7 to 4.13
  add detail to approved issues #340, #341, #44, #1158, #291, #342, #1195, #1329: give the
  report to those builders.
- #1, #274, #10, #1033: Sonnet build running, following the report's sections 3 and 4.6.

Waiting on the owner (do not ship these parts without the owner)

- #663: rewritten worked example text, owner must see it first.
- #1144: new meta descriptions (season, waiver wire, IDP), owner must see them first.
- #1145: shortened titles, owner must see them first.
- #148: proposed rule for the weight of remaining playoff weeks and eliminated teams. Fix the
  false notice now; bids change only after the owner's OK.
- #427: trade builder research report. No builder is changed or deleted until the owner decides.
- #438: report why the injury carry never takes effect before changing any bids.
- #10 and the sync rule: report any other sync path that skips data before changing it.
- #52: report the version scheme chosen.
- #137, #338, #13, #27, #37, #1247: check first, report the finding.
- #1128: report any path to a Game Plan or review that does not require the paying account.
- #215: report picks the source has stopped listing.
- Test data deletion: audit/TEST-DATA-TO-DELETE.md, with the owner present, before finalizing.
- Browser passes of the audit (run 3 in audit/RESUME.md) were never run.

Row counts recorded before destructive database work

- #11 (counted 2026-12-25): 2,299 of 2,299 league rows carry last_message or last_author
  keys, and 71 of 107 on_the_clock_draft_cache rows. Cleanup SQL and the count select are in
  audit/fix/reports/build-0011-0012-0037.md. Run after the push. Count again first.
- #12 (counted 2026-12-25): 50,110 stored matchup results compared. 2,155 have scores that
  differ from the settled scores (244 leagues; 607 name the wrong winner; 2,034 off by more
  than 5 points). 199 more differ only in the bench total. 2,354 rows would be repaired.
  Repair SQL in the same report file. Run after the push (the live code would keep recording
  half-played scores until then). Count again first and report the count to the owner.

Findings to report to the owner

- #27 check (2026-12-25): every stored playoff stats row, seasons 2020 to 2025, uses weeks
  1 to 4. None uses 19 to 22. So the Brief must read week minus 18 for playoff stats. Build
  the verifier's version: read week in (n - 18, n), shift only the player_stats reads, and
  make the odds sync store playoff games.
- #37 check (2026-12-25): on 60 days of completed moves, the processed time is later than the
  created time as the audit expected. Waivers: median 14 hours later, 6,190 of 33,628 more
  than 24 hours later. Trades: 390 of 2,558 more than 24 hours later. Free agent adds do not
  differ. So the fix goes ahead: use the processed time in all four places.

- #427 trade builder research (2026-12-25): full report in audit/fix/reports/trade-builders.md.
  Six trade building screens: an older pair, a newer family of three, and the draft room
  builder. One admin switch (One trade builder) picks between old and new. Checked in the
  database 2026-12-25: the switch is ON in production, so visitors use the newer builders
  and the older pair is only a fallback. Owner decides which to keep. Until then no builder
  file is changed: hold every issue that touches app/tools/trade-calculator builder files,
  components/trade-builder, components/trade-ideas/trade-builder.tsx and the draft room
  trade analyzer (the report lists the issue numbers).

Rules learned while working

- Nothing is pushed, so the live site keeps running the old code. A migration applied now must
  work with the old code. Additive changes are fine. Dropping tables or columns the live code
  reads (BEAM tables), and cleanups the owner ordered "ship the code first" (#11), wait until
  the owner has pushed. Keep them in the list below.

Database steps that wait for the push

- #11: clear last_message and last_author keys from stored league rows (count first).
- BEAM removal: drop the BEAM tables and settings (count rows first).

Batch plan

- audit/fix/batches.json (from audit/tools/make-fix-batches.js): 77 Medium batches and 109
  Low and Suggestion batches, grouped by audit piece. High issues run one at a time.

UPDATE gate 10, 2026-12-25 near midnight (NEWEST; overrides the PAUSED note above)

- Gate 10 passed (typecheck, lint, 1,136 test files, 14,736 tests, build). COMMITTED,
  unpushed: ranking board limit 99a2e62d (two Opus reviews: review-board-limit.md and
  review-board-limit-second.md, all applied except first-review findings 9 and 15), then
  progress.md alone (entry 45). Next entry is AUDIT-FIX-46.
- Board limit release order: 0415, 0416, 0419 before the deploy; 0420 after the deploy is
  live. Before any rollback to old code after 0420, run: grant insert on
  public.user_ranking_boards to authenticated. Then regenerate types.
- Board limit leftovers: finding 9 (admin check read error, shared code, later batch);
  finding 15 (add a My Rankings help entry "How many boards can I have?" when the owner
  turns the switch on). One live account has 3 boards. Turned on after 2027-02-01 the
  limit applies with no advance notice.
- OWNER REQUEST 1 (in chat): a relay named Jalin Hyatt for a post that said only JSN.
  Cause: the AI invented the name, the matcher linked it, and the grounding check let
  the linked name license itself. DATABASE WRITES DONE (live): relay 5deec52c now linked
  to Jaxon Smith-Njigba, headline, slug, ai_result and event_key corrected, Discord card
  edited in place (job done, "patched"). Counted first: 1 relay, 1 relay_players row, 1
  ingestion. Same cause for a team: relay 7eee91cb (Vrabel) said Titans; corrected to
  Patriots (team link, headline, Team fact, ai_result), card edited in place; its slug
  still says titans (left on purpose, owner told).
  CODE FIX: build-relay-player-grounding.md (players, initials hint, teams), Opus review
  review-relay-player-grounding.md (1 high, 4 medium, 7 low); builder af78a3e0a6f4435a7
  applying findings 1 to 5 and the lows worth doing. Then my check, gate, own commit
  (files: lib/beacon-brief, lib/relays, scripts/backfill-relays.ts,
  components/admin/beacon-brief). AFTER DEPLOY: apply the optional prompt sentence in
  the build report. OWNER: two more relays carry a wrong team word in the web address
  or a tag (49a0dbaa Parsons says Cowboys; 5dce92ab Aiyuk tag says Cardinals); five
  more have a doubtful team link only. Not changed.
- OWNER REQUEST 2 (in chat): reframe "No paywall". Plan: plan-no-paywall-copy.md. Label
  "Free tools, optional upgrades"; sentence "Every tool is free to use, and paid
  upgrades are optional."; share tags "Free tools". DATABASE WRITES DONE (live): 7
  guide_entries rows D1 to D7 rewritten (counted 7, changed 7, md5 guarded). Code items
  A1 to A6 and L1 to L5 being applied by a8288f6ba09a668a7 (report
  build-no-paywall-copy.md). Then an Opus review, gate, own commit.
- THEN: the 54 remaining Medium batches (list in the session; all M- ids not marked
  done above; M-Z08-1-1 held for the trade builder decision; M-Z06-1-1 and M-Z11-1-1
  touch board files and are free now). Login group shares app/login/login-form.tsx:
  M-COPY-01-1, M-PRIV-01-1, M-WF07-1 to one builder, then M-Z01-1-1 and M-Z01-1-2.

MEDIUM WAVE 3 BUILDING (started 2026-12-25 near midnight; shared rules in
audit/fix/WAVE3-COMMON.md; reports to audit/fix/reports/build-<id>.md; each then needs an
Opus review saved to review-<id>.md, fixes, one gate, one commit per batch)

- M-LOGIN (#173 220 222 223 337 338; batches M-COPY-01-1, M-PRIV-01-1, M-WF07-1)
- M-Z03-A (#235 265 264 101 42 266 267 237 236; M-Z03-1-1, M-Z03-2-1) money: second review
- M-Z03-3-1 (#269 43 268) money: second review
- M-Z04 (#273 102 270 238 272 103 271 275 44; M-Z04-1-1, M-Z04-2-1)
- M-Z05 (#239 45 276 277 104 202 105 46; M-Z05-1-1, M-Z05-2-1)
- M-Z07 (#54 53 280 113 55 114 57 207 56 58 115 116 208 118; three Z07 batches; Opus builder)
- M-Z09-A (#61 60 210 290 131 62 129 130 133 134 292 135 132; M-Z09-1-1, M-Z09-2-1)
- M-Z10-3 (#149 304 66 145 146 148 147 212 305 303; M-Z10-3-1, M-Z10-3-2)
- M-Z13 (#169 168 320 83 217 321 171 322 170 218 172; M-Z13-1-1, M-Z13-2-1)
- Medium batches NOT started after wave 3: M-DEPS-01-1, M-SEO-01-1, M-SEO-04-1, M-WF09-1,
  M-WF10-1, M-WF14-1, M-Z01-1-1, M-Z01-1-2, M-Z01-2-1, M-Z02-1-1, M-Z02-2-1, M-Z06-1-1,
  M-Z06-2-1, M-Z06-3-1, M-Z06-4-1, M-Z08-2-1, M-Z08-2-2, M-Z08-3-1, M-Z09-2-2, M-Z09-3-1,
  M-Z10-1-1, M-Z10-2-1, M-Z10-4-1, M-Z11-1-1, M-Z11-2-1, M-Z11-2-2, M-Z11-3-1, M-Z11-4-1,
  M-Z12-1-1, M-Z12-2-1, M-Z12-4-1, M-Z12-5-1, M-Z12-6-1, M-Z14-1-1. HELD: M-Z08-1-1.

- NO-PAYWALL COPY: built, Opus review (review-no-paywall-copy.md) findings applied; 4
  more guide_entries rows rewritten live (md5 guarded). READY TO COMMIT at the next
  gate as its own commit. Files: app/page.tsx, app/about/page.tsx, app/contact/page.tsx,
  app/api/og/page/[key]/route.tsx, app/llms.txt/route.ts, route.test.ts and
  settings-read-failure.test.ts, app/llms-full.txt/route.ts,
  app/tools/faab/written-sections.tsx, app/tools/trade-calculator/review/page.tsx,
  components/membership/home-game-plan-strip.tsx and test,
  components/membership/plus-free-claims.test.ts, lib/llms/context.ts, llms-txt.ts,
  llms-full-txt.ts, lib/membership/ad-state.ts and test. Browser check owed: hero label
  at 360 px, donate share card.
- M-LOGIN: built (build-M-LOGIN.md), Opus review running (review-M-LOGIN.md). Files:
  app/login/login-form.tsx, app/privacy/page.tsx, app/terms/page.tsx,
  app/my-beacon/account/page.tsx, sessions-list.tsx and test, components/contact-panel.tsx,
  lib/auth/login-errors.ts and test, lib/supabase/server.ts, middleware.ts,
  visitor-user-agent.ts and test. After deploy: confirm the browser name reaches Supabase.

WAVE 3 STATE, 2026-12-26 early morning (NEWEST; the session context is nearly full, so
this section is the source of truth for resuming)

Agent ids (continue a builder with SendMessage to its id; reports in audit/fix/reports):
- Relay grounding builder af78a3e0a6f4435a7: closing the shared-surname gap (Josh Allen
  for Keenan Allen), then reports a 60-day replay count. If more than about 10 of 836
  Relays would newly be held, it stops for a decision. AFTER IT: a SECOND Opus review of
  the whole relay fix (save review-relay-player-grounding-second.md), fixes, gate, own
  commit. Files: lib/beacon-brief, lib/relays, lib/player-search.ts,
  scripts/backfill-relays.ts, app/admin/beacon-brief/moderation/page.tsx,
  components/admin/beacon-brief/moderation-manager.tsx and tests.
- M-LOGIN aacda7d1f9bf6cdca: review findings 1 to 7 applied. READY TO COMMIT.
- No-paywall copy a8288f6ba09a668a7: READY TO COMMIT (file list above).
- M-Z03-3-1 a74a5dee862f73c86: first review fixes applied; SECOND review running
  (a68b0b7017c21c839, saves review-M-Z03-3-1-second.md). Files: lib/membership
  admin-alerts, grants, perk-codes, stripe, renewals, renewal-start, maintenance, test-db
  and tests. Owner decision open: 30-day limit on making a missed perk code (my pick: no
  limit, expiry from the day made; built as 30 days).
- M-Z03-A a8d6aaa8b8e87422b: applying review-M-Z03-A.md findings 1 to 11 plus the #43
  order page warning. THEN a SECOND Opus review (money). Owner picks built: limit of 3
  unpaid reviews counting reported payments; store closed when settings unreadable with
  no good copy; guide confirmation email no longer echoes the message, 3 a day.
- M-Z09-A abf3c4c329dfe7b1a: applying review-M-Z09-A.md findings 1 to 13. #133, #134,
  #292 HELD (trade analyzer). The draft selections backfill is NOT needed and must NOT
  be run. Tell the M-Z09-2-2 builder: #294's main fix is already in lib/draft-value/
  build.ts, and #291 must build on this diff.
- M-Z10-3 a37b21fa7cf326b85: applying review-M-Z10-3.md findings 1 to 10 (quarterback
  emergency guard: starts this week, adds 3 or more a week, not the hurt quarterback;
  chopped defender substitutes fixed too). #148 playoff weight rule NOT built, owner
  decides (later weeks at half then a quarter, eliminated redraft teams bid the minimum,
  bye teams skip the week).
- M-Z13 a1fef8e4bd4f41b8f: applying review-M-Z13.md findings 1 to 8 (high: Monday Long
  Shot build counted the week complete before Monday night). Owner must hear the final
  Signal Scout clue sentences (in build-M-Z13.md).
- M-Z05 a0fa7485c4956eded: applying review-M-Z05.md findings 1 to 10. COMMIT M-Z05
  BEFORE M-Z04 (M-Z04 imports lib/league-synced-page.ts).
- M-Z04 acf44a77ba14f6fa1: built; Opus review running (af0aed18c4659af77, saves
  review-M-Z04.md). Shares app/tools/faab/actions.ts and league-panel.tsx with M-Z10-3
  and written-sections.tsx with the no-paywall copy: stage those by hunk.
- M-Z07 a2302ea5471cbd138: built (model mp-5 to mp-6); Opus review running
  (aa0256b70165efad3, saves review-M-Z07.md).
- NEXT GATE (11) when every builder above is quiet: typecheck, lint, npm test --silent,
  build. Then one commit per batch in this order: no-paywall copy; relay grounding;
  M-LOGIN; M-Z03-3-1; M-Z03-A; M-Z05; M-Z04; M-Z07; M-Z09-A; M-Z10-3; M-Z13. Files
  shared by two batches are staged by hunk (git diff -U0, pick hunks, git apply --cached
  --unidiff-zero). Then progress.md entries AUDIT-FIX-46 onward, one per batch, committed
  alone.
- THEN wave 4 from the "NOT started" list above (34 batches).
- Owner decisions asked in chat this session, not yet answered (all built as my pick
  unless noted): label "Free tools, optional upgrades"; Vrabel relay web address left
  as is; missed perk code 30-day limit; quarterback emergency bar of 3 points; playoff
  weight rule (not built); limit of 3 unpaid reviews; store closed on unreadable
  settings; guide confirmation email. Two more relays have a wrong team word in the web
  address or a tag (49a0dbaa Parsons, 5dce92ab Aiyuk): not changed.
- Browser checks owed at the end: hero label at 360 px, donate share card, board limit
  pages, login forms, pasted share links in Discord.

WAVE 3 COMMITTED, 2026-12-26

- Gate 11 passed on the combined tree before the commits: typecheck, lint, 1,184 test files
  with 15,272 tests, build. The commits were cut from that tree and every file still matches it.
- 7a7474c8 no-paywall copy
- 8785efd0 relay grounding
- 10578968 M-LOGIN
- 6bdace60 M-Z03-3-1
- f42542de M-Z03-A
- 9a9f2ac8 M-Z05
- 59f4fc28 M-Z04
- 1f950b8c M-Z07
- f012c838 M-Z09-A
- d860edde M-Z10-3
- b9c38ddf M-Z13
- progress.md has AUDIT-FIX-46 to 56, committed alone.
- Split by hunk: app/tools/faab/actions.ts and league-panel.tsx (M-Z04, then M-Z10-3). The
  live region line in league-panel.tsx holds both batches' work and went with M-Z10-3, so
  M-Z04's live region test passes only from d860edde on.
- HELD BACK, uncommitted: the whole audit/ folder, this file, WAVE3-COMMON.md and the build and
  review reports included. It has never been committed, this file says that is on purpose, and
  "Whether to commit the audit/ folder" is still an open owner decision above.
- NEXT: wave 4, the Medium batches in the NOT started list; nothing is pushed.

WAVE 4 STARTED, 2026-12-26 about 1 am (NEWEST)
- Wave 3 is committed (hashes in the section above); gate 11 passed; the idp invariant
  check owed by M-Z09-A was run after the commits and passed. Tree clean except audit/.
  Nothing pushed; main is 59 commits ahead of origin.
- Wave 4 first set, Sonnet builders running, one per batch, each reads its issues from
  audit/fix/batches.json and writes audit/fix/reports/build-<id>.md:
  M-Z01-1-1 a1f73d3ba58c5edaf; M-Z02-1-1 a32c61147bd32a087; M-Z06-1-1 aacf1e802dd75b6c9;
  M-Z11-1-1 a98e5769cb8af60fb; M-Z12-1-1 a22198b0867228d8a; M-Z14-1-1 ad535980823609d11.
  Each then needs: an Opus review saved to review-<id>.md, fixes by the same builder
  (SendMessage to its id), my check, a second review if it moves money, deletes data or
  took many fixes, then the gate and one commit per batch, progress entries from
  AUDIT-FIX-57.
- Medium batches still NOT started (28): M-DEPS-01-1, M-SEO-01-1, M-SEO-04-1, M-WF09-1,
  M-WF10-1, M-WF14-1, M-Z01-1-2, M-Z01-2-1, M-Z02-2-1, M-Z06-2-1, M-Z06-3-1, M-Z06-4-1,
  M-Z08-2-1, M-Z08-2-2, M-Z08-3-1, M-Z09-2-2 (tell it: #294's main fix is already in
  lib/draft-value/build.ts and #291 builds on f012c838), M-Z09-3-1, M-Z10-1-1,
  M-Z10-2-1, M-Z10-4-1, M-Z11-2-1, M-Z11-2-2, M-Z11-3-1, M-Z11-4-1, M-Z12-2-1,
  M-Z12-4-1, M-Z12-5-1, M-Z12-6-1. Start batches of the same zone only after the
  earlier one in that zone is committed, to avoid shared files. HELD: M-Z08-1-1 and
  #133, #134, #292 (trade builder decision).
- The owner asked for and was given a numbered list of 18 open decisions with my pick
  for each (in chat). None answered yet. Everything is built as my pick except: the
  perk code 30-day limit (my pick is no limit; built as 30 days), the FAAB playoff
  weight rule (not built), the My Rankings help entry (not written), and the trade
  builder (held).

OWNER DECISIONS, 2026-12-26 about 1:15 am (NEWEST)
The owner approved every pick in the 18-item decision list, with these changes:
- Items 2 and 3 (relay addresses): change the web addresses (Vrabel titans to patriots,
  Parsons), fix the Aiyuk tag, update the Discord cards with the new link, and redirect
  every old address to the new one. Opus agent ac3b43b36f8440fdb is building old-slug
  redirects and writes audit/fix/reports/relay-address-fixes.md; live slug changes wait
  until the redirect code is deployed (after-push step). Needs an Opus review, gate,
  own commit.
- Item 6 (perk code): my pick approved: no 30-day limit, expiry from the day the code is
  made. Builder a74a5dee862f73c86, report build-perk-code-no-limit.md. Money: Opus
  review, then commit.
- Item 11 (FAAB playoff weights): approved, build now, in this push. Builder
  a37b21fa7cf326b85, report build-FAAB-playoff-weights.md. Opus review, then commit.
- Item 17 (My Rankings help entry "How many boards can I have?"): write and add now,
  matching the other entries' style and length. Opus agent a38902a285f652613 inserts one
  guide_entries row (live database). Read the final text to the owner.
- Item 18 (trade builder) had no pick; still held.
- All other items stay as built.

OWNER DECISIONS AND WAVE 4 STATE, 2026-12-26 about 2 am (NEWEST)
Owner approved my picks on the second decision list: keep the nightly source shift
emails at the current level for two weeks then revisit; keep only the internal health
watch (no outside uptime service now); no restore for archived Briefs; privacy date
moves (set to 2026-12-26 in code, set to the real release day at the push); leave the
silent change size readable; COMMIT THE audit/ FOLDER as one docs commit (do this at the
next commit round). Still open with the owner: the trade builder (Opus agent
a67c6b5bf9056079b is writing a plain comparison to audit/fix/reports/
trade-builder-comparison.txt; relay it to the owner in full), eliminated rivals in FAAB
playoff prices (my pick: leave them out in redraft only, later), and the older items
(deletion record retention, stuck correction row 406671d0, privacy sentences to read
out, frozen league winners bracket repair, sync report items) which the owner has not
been given picks for yet.
Wave 4 and owner-request work, uncommitted, by state:
- READY FOR GATE: M-Z14-1-1 (migrations 0421, 0422), M-Z12-1-1 (migration 0423, after
  deploy; 3 rows).
- FIXES BEING APPLIED: FAAB playoff weights a37b21fa7cf326b85 (then a SECOND review);
  M-Z01-1-1 a1f73d3ba58c5edaf; M-Z02-1-1 a32c61147bd32a087 (also fixing Free Agent
  Finder defender failures).
- UNDER REVIEW: relay address redirects (review a631e948598f988c3, migration 0424
  BEFORE deploy, release SQL in relay-address-fixes.md run after deploy); M-Z11-1-1
  second review a5aa0b76a10ce5d7c (edits migration 0419 in place: request key);
  M-Z06-1-1 review a591312afdb2ce992; perk code no limit second review
  abeb16498b55f5c74.
- Live database changes this round: one guide_entries row added (84388a38, My Rankings
  "How many boards can I have?") and its text updated once; Aiyuk relay Cardinals team
  link removed (1 relay_teams row deleted, relay and ingestion corrected, Discord card
  patched).
- The old JSN relay address (jalin-hyatt-11th-100-yard-game-nfl-record) is a 404 until
  the push; the redirect fixes it.
- Then: gate 12, one commit per batch, progress entries from AUDIT-FIX-57, the audit/
  docs commit, and the 28 Medium batches not yet started (list in the section above).

TRADE BUILDER DECIDED, 2026-12-26 about 2:45 am (NEWEST)
- Owner decision on #427: keep the live (new) trade builder, remove the hidden (old)
  one and the "One trade builder" switch as dead code, drop hidden-only fixes, apply
  the live builder's fixes. The hold on M-Z08-1-1, #133, #134, #292 is LIFTED.
- Opus builder a43df1f5 (see below for the id) fixes the live builder and removes the
  hidden one: report build-trade-builder.md. Sonnet builder fixes the draft room trade
  analyzer (#133, #134, #292 and the 12 assets find): report
  build-draft-room-analyzer.md. Both need an Opus review; the trade builder one needs
  a SECOND review (deletes code, touches paid review and share links).
- Owner also asked for fewer updates: reply only for questions, plan changes and
  milestones; a routine turn ends with the single line [quiet], which the Notepad hook
  now skips (saved in memory).
- Wave 4 state: READY FOR GATE: M-Z14-1-1, M-Z12-1-1, M-Z11-1-1, M-Z02-1-1, M-Z01-1-1,
  perk code no limit, relay address redirects (migration 0424 before deploy). STILL
  OPEN: M-Z06-1-1 fixes (builder aacf1e802dd75b6c9, building the full WAR table);
  FAAB playoff weights second review a4e245dd639062b84.
- Owner approved picks, not yet built: FAAB eliminated rivals (my pick was later, in
  redraft only; not answered). The audit/ folder is to be committed as one docs commit
  at the next commit round.
- Agent ids for the trade builder work: live builder fixes and hidden builder removal, Opus builder aded750ee05b4a73e; draft room trade analyzer, Sonnet builder af20dc7b1187e0a26 (the id "a43df1f5" in the section above is wrong; use these).

==============================================================================
SESSION END, 2026-12-26 about 3:30 am. START HERE. This section replaces every
"NEWEST" note above it. No agent is running. Nothing is pushed.
==============================================================================

HOW TO TALK TO THE OWNER (new rule, also in memory)
- Reply only for: a question the owner must answer, a finding that changes the plan, a
  round of commits, or an answer to something the owner asked. After handling a routine
  sub-agent report, end the turn with the single line [quiet] and nothing else; the
  owner's Notepad hook skips that exact reply. Never use [quiet] on a reply that holds
  a question or a decision. Decisions go to the owner in plain words: what happens on
  the site, the choices, my pick.

COMMITTED (main, 59 commits ahead of origin, tree otherwise clean at b689c384)
- Everything through wave 3: hashes in "WAVE 3 COMMITTED" above; progress.md is current
  through AUDIT-FIX-56. Gate 11 passed on that tree.
- audit/ has never been committed. OWNER APPROVED committing it: one docs commit,
  "docs(audit): the audit record", at the next commit round.

UNCOMMITTED WORK IN THE TREE (13 pieces; all built; reports in audit/fix/reports)
Ready for the gate (built, reviewed, fixes applied, no open finding):
 1. M-Z14-1-1 (#94, #93). build-M-Z14-1-1.md, review-M-Z14-1-1.md. Migrations 0421, 0422.
 2. M-Z12-1-1 (#156, #72, #245, #157). Migration 0423 (after deploy; clears 3 rows'
    ip_hash). Privacy effective date set to December 26, 2026: set it to the real
    release day at the push.
 3. M-Z11-1-1 (#308, #309). Two reviews. EDITS MIGRATION 0419 IN PLACE (request key);
    0419 was committed in 99a2e62d and is not applied.
 4. M-Z02-1-1 (#261, #262, #263, #324). One review; also fixed failed player searches
    in Free Agent Finder, My Rankings add-player, Who Should I Start.
 5. M-Z01-1-1 (#257, #38, #39, #258, #95, #96). Two reviews, second review's fixes
    applied.
 6. Perk code, no 30-day limit (owner decision). build-perk-code-no-limit.md. Two
    reviews, fixes applied.
 7. Relay old-address redirects (owner request). relay-address-fixes.md,
    review-relay-address-fixes.md. Migration 0424 BEFORE deploy; release SQL block
    (no Discord jobs) AFTER deploy; counts to record first: 1, 1, 1, 0.
Fixes still owed before the gate (send to the SAME builder with SendMessage, then my
check; ids below):
 8. FAAB playoff weights (owner decision, #148). Builder a37b21fa7cf326b85. Second
    review review-FAAB-playoff-weights-second.md: apply findings 1 to 8 (4 medium:
    "Sleeper has not posted" false when our copy is old; eliminated dynasty bid can be
    0 under the league minimum; that bid can exceed the richest rival; the card says
    "no estimate" of rivals then lists bids). Then a short third check by Opus.
    Owner question still open: should eliminated rivals stop raising prices (my pick:
    leave out in redraft only, later; not built).
 9. M-Z06-1-1 (#278, #203, #279, #204, #106, #47 plus the full WAR table). Builder
    aacf1e802dd75b6c9. Second review review-M-Z06-1-1-second.md: approved with 5 low;
    apply 1 (owned players ranked 37 to the last starter missing from "Yours, past the
    chart's depth": fix before commit), 2 (do not render every row of the closed
    table; largest league has 1,322 rows), 3, 4, 5.
Built, NOT yet reviewed:
10. Trade builder: live builder fixed, hidden builder and the "One trade builder"
    switch removed (owner decision on #427; issues 119, 281, 325, 282, 59, 241, 283,
    209, 240). Opus builder aded750ee05b4a73e, build-trade-builder.md, about 60 files,
    10 files deleted. Needs an Opus review AND a second review (deletes code, touches
    share links and the paid review). Three docs/ files still name removed files:
    update them. Owner questions: during an outage should Trade Ideas show stored
    rosters with a notice (built: retry page; my pick: keep the retry page); is 60
    share pictures a minute right (my pick: yes, it matches league pictures).
11. Draft room trade analyzer (#133, #134, #292 and assets past 12 a side). Sonnet
    builder af20dc7b1187e0a26, build-draft-room-analyzer.md. Needs an Opus review. It
    imports notCountedNote from components/trade-builder/league-trade-assets.ts, so
    commit it AFTER the trade builder.
Not code:
12. Live database changes already made this session (nothing to commit): guide_entries
    row 84388a38 added and edited once (My Rankings "How many boards can I have?");
    Aiyuk relay Cardinals team link removed and its Discord card patched; earlier, the
    JSN and Vrabel relays corrected and their cards patched; 11 guide_entries rows
    rewritten for the no-paywall copy.
13. The owner's Notepad hook (outside the repo, ~/.claude/hooks): ignores sub-agents
    and skips a reply that is exactly [quiet]. Tests pass. Nothing to commit here.

NEXT STEPS, IN ORDER
 A. Send the fixes in 8 and 9 to their builders. Launch Opus reviews for 10 and 11
    (10 gets two). Apply findings; my own check of each.
 B. Gate 12 on a quiet tree: npm run typecheck, npm run lint, npm test --silent,
    npm run build. Then npm run verify:idp-invariant.
 C. One commit per piece, in this order (shared files by hunk; method in the wave 3
    notes): M-Z14-1-1; M-Z12-1-1; M-Z11-1-1; M-Z02-1-1; M-Z01-1-1; perk code; relay
    redirects; M-Z06-1-1; FAAB playoff weights; trade builder; draft room analyzer.
    Known shared files: components/admin/beacon-brief/articles-manager.tsx (M-Z12-1-1
    and M-Z01-1-1); app/privacy/page.tsx; app/admin/site-layout (M-Z02-1-1 and the
    trade builder); lib/membership/maintenance.ts and board-limit.ts (perk code vs
    M-Z11-1-1); app/tools/faab/league-panel.tsx; lib/player-search.ts; app/admin/orders
    (perk code). Commit messages in the owner's voice, no attribution lines.
 D. progress.md entries AUDIT-FIX-57 onward, one per commit, committed alone. Then the
    audit/ docs commit. Then update this file.
 E. The 28 Medium batches NOT started: M-DEPS-01-1, M-SEO-01-1, M-SEO-04-1, M-WF09-1,
    M-WF10-1, M-WF14-1, M-Z01-1-2, M-Z01-2-1, M-Z02-2-1, M-Z06-2-1, M-Z06-3-1,
    M-Z06-4-1, M-Z08-2-1, M-Z08-2-2, M-Z08-3-1, M-Z09-2-2 (tell it #294's main fix is
    already in lib/draft-value/build.ts and #291 builds on f012c838), M-Z09-3-1,
    M-Z10-1-1, M-Z10-2-1, M-Z10-4-1, M-Z11-2-1, M-Z11-2-2, M-Z11-3-1, M-Z11-4-1,
    M-Z12-2-1, M-Z12-4-1, M-Z12-5-1, M-Z12-6-1. Each reads its issues from
    audit/fix/batches.json. Start a batch only when no unfinished batch shares its
    area. M-Z08-1-1 is no longer held: it is piece 10 above; check batches.json for any
    of its issues piece 10 did not cover. Some issues in these batches were already
    fixed along the way (#283, #301 partly, #1258): builders must prove and skip.
 F. STRICT STOP when every High and Medium item is built, reviewed, gated and
    committed. Do not start Low (968) or Suggestion (246) batches. Then the safe push.

MIGRATIONS, none applied yet: 0409 to 0424. Order rules so far: 0413 before 0418; 0413,
0414, 0417 before the push; 0415, 0416, 0419 before the deploy and 0420 after it is
live (before any rollback to old code after 0420: grant insert on
public.user_ranking_boards to authenticated); 0421 any time; 0422 preferably before
the deploy; 0424 before the deploy; 0423 after the deploy once the old version stops
serving. Regenerate types after applying; check policies; record row counts before any
statement that rewrites live rows.

AFTER-PUSH STEPS SO FAR: run the relay release SQL and open the three old addresses
(vrabel-titans-not-seeking-qb-help, the old Parsons address, and
jalin-hyatt-11th-100-yard-game-nfl-record); apply 0420 and 0423; set nothing else by
hand without a recorded count; confirm the browser name reaches Supabase for sessions;
apply the optional stored AI prompt sentence from build-relay-player-grounding.md;
one supervised deletion of a throwaway account; check the live site.

OWNER DECISIONS: all answered except the three questions in pieces 8 and 10 above and
the older items never laid out with picks (deletion record retention, stuck correction
row 406671d0, privacy sentences to read out, the frozen league missing its winners
bracket, sync report items 4.1, 4.2, 4.3, 4.5). Lay those out when asked or at the
final report. Expect nightly source shift emails after the push (1 to 3 boards tripped
on each of the last 12 nights); revisit the level after two weeks.

CHECKS ONLY THE OWNER CAN DO (final report): screen reader pass on the live trade
builder, login forms, board limit pages, the Positional WAR table; hero label at
360 px and the donate share card; pasted share links in Discord; Stripe test mode
cases listed in the membership and order reviews.

OWNER ANSWERS, 2026-12-26, after the SESSION END section (these three are now CLOSED;
the owner agreed with my pick on each):
- FAAB playoff prices: eliminated teams stop counting as rivals in redraft leagues only
  (dynasty and keeper unchanged). Approved as a LATER change: not part of this push;
  list it in the final report as approved work still to build.
- Trade Ideas during a Sleeper outage: keep the retry page as built. No stored-roster
  view.
- Trade share pictures: 60 a minute per caller, as built.
No owner decision is open now except the older items never laid out with picks
(deletion record retention, stuck correction row 406671d0, privacy sentences to read
out, the frozen league missing its winners bracket, sync report items 4.1, 4.2, 4.3,
4.5).

RESUME, 2026-12-26 (new session). Step A started.
- The old builder ids for pieces 8 and 9 cannot be resumed from a new session. Fresh
  Sonnet builders took over both from the build and review reports: FAAB second review
  findings 1 to 8; M-Z06-1-1 second review findings 1 to 5. Each appends a "Second
  review fixes" section to its build report.
- Opus reviews running: trade builder (first of two) writes
  audit/fix/reports/review-trade-builder.md; draft room analyzer writes
  audit/fix/reports/review-draft-room-analyzer.md.
- Still owed in step A: apply review findings for 10 and 11, second trade builder
  review, short third Opus check of FAAB, my own check of each. Then step B.

STEP A AND B DONE, 2026-12-26 (resume session)
- Piece 8 FAAB: second review findings 1 to 8 applied, third Opus check
  (review-FAAB-playoff-weights-third.md) findings 1 to 5 applied, plus one rule for every
  card type: a league minimum above the money left shows "Not enough FAAB left" with no
  bid (cannotBidSentence in lib/faab/ladder.ts). Failed value reads now throw; touches
  lib/league-lineups/data.ts. My check done.
- Piece 9 M-Z06-1-1: second review findings 1 to 5 applied. My check done.
- Piece 10 trade builder: first review (review-trade-builder.md, 1 medium 6 low) and
  second review (review-trade-builder-second.md, 2 low) applied. Covers only the import's
  format reads of #285. Noticed, not fixed (older code): the open-order guard matches on
  share id, so re-running a trade can allow a second unpaid order; an order answered
  while the reader is away is saved silently. Also fixes #1210 (Low): mark it done.
  Site setting row still holds oneBuilder = true: harmless.
- Piece 11 draft room analyzer: first review (1 high, 3 medium, 6 low) and second review
  (1 medium, 4 low) applied. Orchestrator decision: the Signal Check admin setting (12 a
  side today) is the one asset limit; the unreachable 60 limit is gone. Known gap: a
  failed read of that setting looks like the default 12, as in the pipeline itself.
- GATE 12 PASSED on the quiet tree: typecheck, lint (0 and 0), npm test --silent
  (1222 files, 15577 tests), build. verify:idp-invariant: every sampled ordinary league
  identical.
- Step C in progress: audit/fix/commit-map-wave4.json maps every changed file to its
  piece (shared files by hunk). Staging helper: session scratchpad stage.js (snapshot,
  then stage <piece>; shared files rebuilt from HEAD plus owned hunks).

WAVE 4 FIRST ROUND COMMITTED, 2026-12-26 (steps C and D done). Nothing pushed.
- 1640a9b0 M-Z14-1-1; 0e992825 M-Z12-1-1 (also holds all of articles-manager.tsx and
  lib/lost-connection.ts, so it compiles); 9bd86ed4 M-Z11-1-1; d39322e0 M-Z02-1-1;
  0e2c5ffd M-Z01-1-1; e224b1c1 perk code; 47b7a6c0 relay redirects; 81295019 M-Z06-1-1;
  e22db31b FAAB playoff; f5f15f86 trade builder; 2a3b9628 draft room analyzer.
- progress.md AUDIT-FIX-57 to 67 committed alone. audit/ committed as
  "docs(audit): the audit record" (checked for secrets first: none).
- Only lib/site-layout/default-settings.ts was split by hunk (M-Z02-1-1, trade builder).
  Intermediate commits were not gated one by one; gate 12 ran on the combined tree.
- Tree clean after these. NEXT: step E, the 28 Medium batches not started, in waves.

STEP E, WAVE 4A LAUNCHED, 2026-12-26. Common rules: audit/fix/WAVE4-COMMON.md.
Sonnet builders running, one per zone, no shared starting files (checked against
batches.json): M-DEPS-01-1 aadbcd05b892ab890; M-SEO-01-1 afa3296ee89d832a2; M-SEO-04-1
a850484726fb1d5af; M-WF09-1 aa274d99e3f890722; M-WF10-1 a68ecb4f236265e59; M-WF14-1
a5ed464d12aca08fa; M-Z01-1-2 ae3580eeb253b8f0a; M-Z02-2-1 aad07fda4a91e0024; M-Z06-2-1
a172e7bd3117bd100; M-Z08-2-1 a08473102f732c9cc; M-Z09-2-2 aa50f112dbef7f7d4; M-Z10-1-1
a8b8602333aa5472e; M-Z11-2-1 a3552599be560c0c7; M-Z12-2-1 abe829800900b709b.
(Ids resume only inside the session that launched them.)
Each writes audit/fix/reports/build-<batch>.md. Each then gets an Opus review
(review-<batch>.md), fixes by the same builder, my check.
NOT STARTED YET (14): M-Z01-2-1, M-Z06-3-1, M-Z06-4-1, M-Z08-2-2, M-Z08-3-1, M-Z09-3-1,
M-Z10-2-1, M-Z10-4-1, M-Z11-2-2 (heavy: #213, #215 need before and after output
comparison; use Opus), M-Z11-3-1, M-Z11-4-1, M-Z12-4-1, M-Z12-5-1, M-Z12-6-1. Start one
only when the earlier batch of its zone is reviewed and quiet. M-Z08-1-1 is fully covered
by f5f15f86.

WAVE 4A STATUS (update as it moves). Reviewer rules: audit/fix/REVIEWER-RULES.md.
- Built, Opus review running: M-DEPS-01-1, M-SEO-01-1, M-Z11-2-1, M-Z12-2-1, M-WF10-1,
  M-Z02-2-1, M-Z10-1-1, M-Z08-2-1, M-Z06-2-1, M-Z01-1-2.
- Reviewed, builder applying fixes: M-WF09-1 (needs a SECOND review: deletes counter
  rows, 196 of 199 on the first run, record the count first), M-Z09-2-2.
- Still building: M-SEO-04-1, M-WF14-1.
- Second review also owed: M-WF10-1 (deletes contact messages; migration 0425 before
  the deploy).
- Carry to the gate: npm install zod@4.6.7 on a quiet tree (M-DEPS-01-1, check the
  advisory first); verify:idp-invariant (M-Z09-2-2 touched league-pulse.ts, M-Z06-2-1 the
  lineups loader); components/bottom-sheet.tsx holds hunks of M-Z02-2-1 and M-Z06-2-1;
  lib/beacon-brief-feed.ts of M-SEO-01-1 and M-SEO-04-1; lib/relays/load.ts of M-Z02-2-1
  and another; sync-failure.test.tsx of M-Z10-1-1 and M-Z06-2-1; #295 was done inside
  M-Z12-2-1.
- Tell the owner at the commit round: M-Z11-2-1 removed the share buttons from player
  page trade cards (review checking if that goes too far); M-Z06-2-1 keeper leagues no
  longer get a Draft capital grade (Blueprint model 9, stored Blueprints rebuild).
- After-push steps added: scripts/backfill-avatar-strip.ts dry run then --apply (1
  picture), M-Z01-1-2.

WAVE 4A AND 4B STATUS, 2026-12-26 (later). Replaces "WAVE 4A STATUS" above.

Nothing below is committed. Nothing is pushed. No migration is applied.

Wave 4A, built, reviewed, fixes applied, ready for my check and the gate:
- M-DEPS-01-1 (#228). Still owed on a quiet tree: npm install zod@4.6.7, then check
  the diff touches only zod, npm ls zod, npm audit, full gate.
- M-SEO-01-1 (#248, #246, #247). Dashboard step at release (Vercel firewall rule).
- M-SEO-04-1 (#200, #201). Review fixes applied. New route app/api/admin/brief-cache
  (cron secret). Dashboard: rule 1, rule 2 with limited picture routes only, rule 3
  bypass for /api/admin/brief-cache. 17 picture routes with no request limit are
  listed in its report and stay challenged: a follow-up piece adds limits.
- M-WF09-1 (#231). Two reviews, all fixes applied. First cron run after deploy
  deletes 196 of 199 Signal Scout counter rows: record the count first.
- M-Z01-1-2. Fixes applied. Migration 0426_user_avatar_limits.sql: deploy first,
  then scripts/backfill-avatar-strip.ts dry run and --apply (1 picture), then 0426.
- M-Z02-2-1, M-Z08-2-1, M-Z09-2-2, M-Z10-1-1, M-Z11-2-1, M-Z12-2-1: fixes applied.

Wave 4A, still moving:
- M-WF10-1: second review done (1 medium, 3 low), builder applying. Migration 0425
  before the deploy; rerun its update after. Two live rows (About, author forms)
  never expire: owner deletes by hand.
- M-WF14-1: first review done (2 medium, 4 low), builder applying (floor stop per
  format and position; membership form repairable). Needs a SECOND review after.
- M-Z06-2-1: fixes applied; cut count is now the most common of the last three chop
  weeks (23 leagues change). SECOND review running. Two lines in
  lib/power-pulse/engine.ts near 1245 and 1251 should read
  "A {x}% chance of being chopped this week." (send to the M-Z06-4-1 builder).

Wave 4B, built, first review running: M-Z06-3-1 (ledger-8), M-Z06-4-1 (pp-15, scores
kept 1 hour during games is the builder's pick, more Sleeper calls: review decides),
M-Z11-4-1 (migration 0427 index; 60 percent short-board guard; rankings-view.tsx
needs the failed-board sentence), M-Z12-6-1 (hand publish always sends the Discord
card; side effect on unhide of old Relays under review).

Wave 4B, NOT STARTED (10): M-Z01-2-1, M-Z08-2-2, M-Z08-3-1, M-Z09-3-1, M-Z10-2-1,
M-Z10-4-1, M-Z11-2-2 (heavy, Opus), M-Z11-3-1, M-Z12-4-1, M-Z12-5-1. Each waits for
the uncommitted batch that shares its files; simplest is to commit round two first.

Next: finish reviews and fixes, zod install, gate 13, verify:idp-invariant, one
commit per batch (new commit map; shared files by hunk), progress entries from
AUDIT-FIX-68, then launch the ten. Migrations so far unapplied: 0409 to 0427.

Tell the owner at the next commit round: Copy link buttons gone from player page
trade cards; keeper leagues lose the Draft capital grade; chop count rule; game-day
odds change; guide question expiry decision; WF14 ranges table; 17 picture routes.

GATE 13 PASSED, 2026-12-26 about 4:50 am. Replaces the status section above.

Tree quiet. All 18 batches below are built, reviewed (second or closing reviews where
owed), fixes applied. zod 4.6.7 installed (package.json and lock only). Gate on this
tree: typecheck clean, lint clean, npm test --silent 1277 files 16097 tests passed,
build completed, verify:idp-invariant "every sampled ordinary league is identical".
Nothing committed yet from this round, nothing pushed, no migration applied.

To commit, one per batch (shared files by hunk, new commit map
audit/fix/commit-map-wave4b.json being written by a Sonnet agent, with draft
messages): M-DEPS-01-1, M-SEO-01-1, M-SEO-04-1, M-WF09-1, M-WF10-1, M-WF14-1,
M-Z01-1-2, M-Z02-2-1, M-Z06-2-1, M-Z06-3-1, M-Z06-4-1, M-Z08-2-1, M-Z09-2-2,
M-Z10-1-1, M-Z11-2-1, M-Z11-4-1, M-Z12-2-1, M-Z12-6-1.
Then progress.md entries from AUDIT-FIX-68 (alone), then the audit folder commit.

Migrations unapplied: 0409 to 0427. New this round: 0425 (before deploy, rerun its
update after), 0426 (after deploy and after the avatar backfill), 0427 (index, any
time away from sync hours).

NOT STARTED (10): M-Z01-2-1, M-Z08-2-2, M-Z08-3-1, M-Z09-3-1, M-Z10-2-1, M-Z10-4-1,
M-Z11-2-2 (heavy, Opus), M-Z11-3-1, M-Z12-4-1, M-Z12-5-1. Launch after the commits.

Follow-ups noticed, not built: request limits on 17 picture routes (then widen the
firewall rule); admin "accept a real cut" control for the short-board guard; a
ceiling stop for the values job; Trade Ideas shows stale survival odds with no
notice and prices a survival change as one cut; Manager Ledger grades two-cut weeks
against one; a failed approval write on hide can still let an old Discord card post
(owner is warned); guide question expiry (owner decision).

Tell the owner at the commit round: Copy link buttons gone from player page trade
cards; keeper leagues lose the Draft capital grade; chopped cut count rule (24
leagues change); Power Pulse rescoring and game-day odds, scores kept 1 hour during
games; hand-published held reports always send their Discord card; two About and
author form messages never expire (delete by hand); WF14 ranges table; value bands
must be at least 250 wide; short-board guard refuses a cut-off source board.

ROUND TWO COMMITTED, 2026-12-26 about 5:10 am. 18 commits on main, 7f2c400c
(M-DEPS-01-1) to 93ea79b7 (M-Z12-6-1), in the order of audit/fix/commit-map-wave4b.json.
Tree clean outside audit/. Nothing pushed. No migration applied. The gate (gate 13)
ran on the final tree before the commits; single commits were not gated one by one.
Scratchpad stage.js and commit.js now read commit-map-wave4b.json and
commit-msgs-wave4b.json from audit/fix (a new round needs a new map, new message
file, and the two file names changed in those scripts, then "stage.js snapshot").

Owed now: progress.md entries AUDIT-FIX-68 to 85 (a Sonnet agent is writing them;
commit progress.md alone), then the audit folder commit, then a commit-round reply
to the owner with the "tell the owner" list above.

Last wave launched (one per zone): M-Z01-2-1, M-Z08-2-2, M-Z09-3-1, M-Z10-2-1,
M-Z11-2-2 (Opus), M-Z12-4-1. Waiting for their zone: M-Z08-3-1, M-Z10-4-1,
M-Z11-3-1, M-Z12-5-1. Then gate 14, commits, and the strict stop with the safe push.

LAST WAVE STATUS, 2026-12-26 (morning). Replaces the "Owed now" and "Last wave
launched" lines above.

Committed since the round two note: progress.md entries AUDIT-FIX-68 to 85 (alone),
then the audit folder. Nothing pushed. No migration applied (0409 to 0429 unapplied).

All ten remaining Medium groups are now started. State (all uncommitted):
- M-Z09-3-1: two reviews, all fixes applied. Ready for the gate. Owner decision in
  its report: a one-time repair of stored draft snapshots that hold wrong grades
  (picked by condition, 11 rows today), after the deploy. Not run.
- M-Z10-2-1: one review, fixes applied. Ready. "Text for the owner to see" in its
  report (offseason Who Should I Start heading, first paragraph, meta description).
- M-Z10-4-1: one review, fixes applied. Ready. verify:idp-invariant passed in review;
  run it again at the gate.
- M-Z08-2-2: two reviews, all fixes applied. Ready.
- M-Z01-2-1: first review fixes applied; SECOND review running (Supabase fetch layer).
- M-Z11-2-2 (Opus build): first review running. Migrations 0428 and 0429; the
  reviewer is to say whether they must be applied before the deploy, and a one-time
  regrade (npm run calculate:projection-accuracy, writes) after 0429.
- M-Z12-4-1: two reviews; builder applying the second review's four findings
  (worker checks card age at send time; Send again stays a deliberate override;
  held never public sends at any age). Needs a short third check after.
- M-Z08-3-1: built; first review running.
- M-Z12-5-1: built; first review running. Needs getAvailableSourcesStrict from
  M-Z01-2-1's lib/source.ts: commit M-Z01-2-1 first.
- M-Z11-3-1: building.

Shared files to split by hunk at the commit round: app/admin/beacon/actions.ts and
components/admin/signal-weights-table.tsx (M-Z11-2-2 and M-Z01-2-1),
components/rankings/rankings-view.tsx (M-Z01-2-1), app/tools/who-should-i-start/page.tsx
(M-Z10-2-1 and M-Z10-4-1), app/api/cron/recalculate-derived/route.ts (M-Z10-4-1),
components/trade-ideas/trade-verdict.tsx and lib/trade-finder-grade.ts (M-Z08-2-2 and
M-Z08-3-1), lib/league-relay/relay.ts, lib/beacon-brief and lib/relays/write.ts
(M-Z12-4-1), lib/brief-desk/publish.ts and backfill.ts (M-Z12-5-1).

Then: gate 14 on a quiet tree (typecheck, lint, npm test --silent, build,
verify:idp-invariant), a new commit map and messages (commit-map-wave4c.json,
commit-msgs-wave4c.json; change the two file names in the scratchpad stage.js and
commit.js, then "stage.js snapshot"), one commit per batch, progress entries from
AUDIT-FIX-86, the audit folder commit, then step F: the strict stop and safe push.

More for the owner at the final report: Moderation Retry no longer sends a card for
a post public more than a day (Send again still does); the draft snapshot repair;
the offseason Who Should I Start wording; an optional database function for the
Brief Desk bench read (#216).

ROUND THREE COMMITTED AND BUG FIXES, 2026-12-26 (afternoon). NEWEST. Replaces "LAST WAVE STATUS".

Every High and Medium code item is built, reviewed, gated and committed. Nothing is
pushed (origin/main at b689c384). No migration is applied (0409 to 0431 unapplied; the
last applied live migration is dated 2026-12-24).

Gate 14 (quiet tree, before the ten commits): typecheck, lint, 1329 test files and 16518
tests, build, verify:idp-invariant "every sampled ordinary league is identical".
Ten commits in the order of audit/fix/commit-map-wave4c.json: a5415cc6 M-Z01-2-1,
a81d13b6 M-Z09-3-1, 013fd230 M-Z08-2-2, 87fe2de1 M-Z08-3-1, 02ab9e3c M-Z10-2-1,
adb1efad M-Z10-4-1, 591fbd4b M-Z11-2-2 (migrations 0428, 0429), c067a0b1 M-Z11-3-1,
a09f5c96 M-Z12-4-1, b654cdab M-Z12-5-1. Then 41f695af progress entries 86 to 95.

Sweep (audit/fix/reports/sweep-open-high-medium.md): High 37 (33 committed, 4 Skip).
Medium 326 (all committed or already fixed or Skip except #201 and #248, which are the
Vercel firewall dashboard steps, no code). Low remaining 959 (9 fixed along the way),
Suggestion 246. #1323 (signout signs out every device) is Low, not handled.

Two reader bug reports arrived 2026-12-26 and the owner asked for them in this push:
- BUG-RELAY-BADGES, commit 5800535d. Investigation, its review, build, three reviews.
  Migrations 0430 (before deploy) and 0431 (prompt, after deploy). One-time script
  scripts/fix-relay-status-badges.ts (dry run by default; last dry run 1,139 of 1,606
  badges removed, 467 kept; run --apply after the deploy, then hand-set Alex Singleton
  to "Expected to miss time", then clear the caches the build report names). The St.
  Brown headline is already true and is not changed. One known gap is a test.todo.
- BUG-PLUS-EXPIRY, commit b331259e. Investigation, its review, build, three reviews.
  No migration. Owner rule: every coupon expiry is the end of that Eastern day, 11:59 PM.
  Ships together with e224b1c1.
Gate 15 before those two commits: typecheck, lint, 16975 tests passed and 1 todo, build.
Then progress entries BUGFIX-RELAY-BADGES and BUGFIX-PLUS-EXPIRY (committed alone).

Owner decisions, 2026-12-26: all 32 open decisions answered "approved with your
recommendations". The list and the answers are at the top of
audit/fix/reports/open-owner-decisions.md. In this push: terms date moves to the release
day with the privacy date; after the release, repair the 11 draft snapshots, close
correction row 406671d0, repair the league missing its winners bracket. Next round, in
this order: shorter playoff Brief (before 2027-01-12), Super Bowl edition (before
2027-02-09), then guide question cleanup, recheck final weeks, scores on every real
sync, commissioner overrides, late-accepted trades, strip mascot messages, search
highlight, limits on the 17 remaining picture routes. The FAAB redraft eliminated-rivals
rule is also a later change.

Owner instructions added this day: the firewall rules are made through Claude in Chrome
in the Vercel dashboard; progress.md, this handoff and the audit folder are fully
updated and the tree is clean before any push; the owner wants to be at the computer for
migration approval prompts (a reviewer's dry run expired overnight waiting for one).

NEXT: follow audit/fix/RELEASE-RUNBOOK.md (being written by an Opus agent from this
handoff and every migration file) step by step: phase 1 migrations before the push,
types regenerated, final gate, clean tree; phase 2 the push (never force) and the live
check; phase 3 after-deploy migrations, scripts, repairs and dashboard steps. Record row
counts before any statement that deletes or rewrites rows. If a step is not safe or
cannot be verified, do not push that part; stop and tell the owner exactly why. Then
the plain final report. Do not start any Low or Suggestion group.

RELEASE START STATE, 2026-12-26 about 1:05 PM Eastern (runbook step 1.3). Read only.
origin/main is b9b04002 (the earlier note saying b689c384 was wrong; b689c384 is unpushed).
Last applied live migration: 20261224181323 client_error_reports. None of 0409 to 0431 applied.
Counts: player_positional_finishes 26128, player_idp_seasons 14483, player_roster_rates 2794,
player_projection_accuracy 21412, relays with a badge 2293, user_ranking_boards 12 (most for one
person 3), donation_receipts 0, guide_question_submissions 3 (3 with an ip hash).
Runbook step 1.1 done: terms date set to December 26, 2026 (commit on main). The runbook
(audit/fix/RELEASE-RUNBOOK.md) is being reviewed by an Opus agent before any migration is applied.

RELEASE PROGRESS, 2026-12-26 about 1:50 PM Eastern. NEWEST. Follow audit/fix/RELEASE-RUNBOOK.md.
Owner answers this hour: push now, list the 15 Stripe test mode cases as unverified (run
before Beacon Plus starts 2027-02-01); close correction row 406671d0 without changing the
week 12 article. The owner is at the computer for approval prompts; a prompt that expires
(10 minutes) is simply sent again.
Runbook steps DONE: 1.1 (terms date), 1.2 (audit commit), 1.3 (start counts above),
1.4 to 1.20: migrations 0411, 0412, 0413, 0414, 0415, 0416, 0417, 0418, 0419, 0421, 0422,
0424, 0425, 0427, 0428, 0429, 0430 APPLIED LIVE through apply_migration and each check
passed (17 rows in schema_migrations; account_is_active true for a real account, false for
a made-up one; anon reads of the value tables return rows; a live player page loads).
0425 count before its update: 1 row labeled question; after: null 2, question 1.
1.21 types regenerated (lib/database.types.ts, uncommitted) plus one fix in
lib/calculate-projection-accuracy.ts (AccuracyInsert no longer extends the generated type).
1.22 gate: typecheck pass, lint pass, 16975 tests pass and 1 todo; build was running;
verify:idp-invariant still to run.
NOT applied: 0409, 0410, 0420, 0423, 0426, 0431 (0410 is step 1.23, the others phase 3).
NEXT: finish 1.22 (build, verify:idp-invariant), commit the types and the fix, 1.23 (count
finishes per season, apply 0410, npm run calculate:finishes, npm run calculate:idp-seasons
-- --all, counts again, expect about 22,300 finishes, stop outside 21,500 to 23,000),
1.24 (records, clean tree, git fetch, counts), 2.1 git push origin main (never force),
phase 2 live checks, then phase 3 in the runbook's order. Then the plain final report
(Low remaining 959, Suggestion 246; Stripe cases unverified; draft snapshot repair script
not written yet; next round items listed in the section above).

ADDED BEFORE THE PUSH, 2026-12-26 about 2 PM Eastern (owner request): BUG-DEPTH-ROLE. On the
player page an unavailable starter (Bijan Robinson, out, listed 5th) is labeled "Depth
Piece". Fix: no slot-derived role label for an unavailable player (status only); his chip
shows his usual role with the status if depth chart history exists, else the status alone;
one line under the heading says the order changes while a player is out. A Sonnet builder is
on it (report audit/fix/reports/build-BUG-DEPTH-ROLE.md). Then: Opus review, fixes by the
same builder, the full gate again, one commit, a progress entry, then runbook step 1.23.
The types file and the calculate-projection-accuracy.ts fix are still uncommitted: commit
them alone first ("chore(types): regenerate database types after migrations 0411 to 0430").

PROFILE FIXES BEFORE THE PUSH, 2026-12-26 about 3 PM Eastern. NEWEST. All uncommitted.
BUG-DEPTH-ROLE: built, Opus review (pass after fixes), review fixes applied by the builder.
  Includes the Beacon Ranker strip that replaces "Rank him yourself" (owner approved the
  wording). No depth chart history is stored, so an unavailable player's chip is status only.
  Reports: build-/review-BUG-DEPTH-ROLE.md. Left for the owner later: the comparison tool's
  scoring still uses the depth slot for an unavailable player.
BUG-GAMELOG-OPPONENT: built (Sonnet a1f477d6e1c60a794); Opus review a6ffef444f39457f3
  running. Owner rules: opponent from the team schedule for weeks with no stat row; a played
  week keeps its own stored team and opponent always (traded players); a Team column for all
  players and a "Changed teams from X to Y after Week N." line; wider columns, table scrolls
  in its own region. Reports: investigate-/build-/review-BUG-GAMELOG-OPPONENT.md.
The two pieces share files (lib/player-profile.ts, player-profile-cache.ts, defender-tabs):
  split hunks with the scratchpad stage.js map, or make ONE commit "fix(player profile)" if
  hunks cannot be separated cleanly.
THEN: review fixes by the same builder, my check in Chrome on a local build at desktop and
  360 px (game log spacing, strip, chips), full gate again on a quiet tree (typecheck, lint,
  npm test --silent, build, verify:idp-invariant), commits: types (database.types.ts plus
  calculate-projection-accuracy.ts), the profile piece(s), progress.md entries, audit
  records. Then runbook 1.23 onward.

PROFILE FIXES COMMITTED, 2026-12-26. NEWEST.
Depth role, ranker strip and game log: a43d1c76. Types: 56073706. Nothing pushed.
Typecheck, lint, 17027 tests (1 todo) and build passed; checked in a browser locally.
progress.md has the entries, including release migrations 0411 to 0430 (17 applied).
NEXT: runbook 1.23 (migration 0410, finishes and idp-seasons rebuilds with counts),
then 1.24, then the push.

RUNBOOK 1.22 AND 1.23 DONE, 2026-12-26 about 2:45 PM Eastern (19:41 UTC). NEWEST.
1.22 gate on the final tree: typecheck pass, lint pass, 17,027 tests pass and 1 todo (1,340
files), build pass, verify:idp-invariant "every sampled ordinary league is identical".
Commits: chore(types) and fix(player profile) (depth role, Beacon Ranker strip, game log).
1.23: migration 0410 APPLIED LIVE, then npm run calculate:finishes and
npm run calculate:idp-seasons -- --all.
  player_positional_finishes before: 26,128 (2020:3332, 2021:3986, 2022:3808, 2023:3723,
    2024:3773, 2025:3765, 2026:3741). After: 22,305 (2020:3217, 2021:3413, 2022:3169,
    2023:3102, 2024:3122, 2025:3155, 2026:3127). Inside the 21,500 to 23,000 range.
  player_idp_seasons before: 14,483 (2020:1296, 2021:1377, 2022:2399, 2023:2507, 2024:2451,
    2025:2423, 2026:2030). After: 15,712 (2020:1298, 2021:2473, 2022:2403, 2023:2510,
    2024:2468, 2025:2482, 2026:2078). 2021 rose by 1,096 and now matches its neighbors
    (1,308 players); the old 2021 figure was the outlier. The runbook set no figure for this
    table. Worth one look next round: why 2020 has about half the rows of later seasons.
  Step f (open a veteran and a defender page) is folded into the phase 2 page checks: the
  Chrome tab group dropped twice.
18 migrations are now live: 0410 to 0419, 0421, 0422, 0424, 0425, 0427 to 0430 (not 0409,
0420, 0423, 0426, 0431).
NEXT: 1.24 (commit records, clean tree, fetch, counts), 2.1 git push origin main, phase 2
checks, phase 3 in order, then the plain final report.

PUSHED, 2026-12-26 about 2:50 PM Eastern. NEWEST. Runbook 1.24 and 2.1 DONE.
git push origin main: b9b04002..9998e47c, 111 commits, tree clean, origin had nothing new.
Vercel (vercel.com/mjwalsh/ffbeacon/deployments) started building 9998e47 at once.
ROLLBACK TARGET: the previous production deployment, commit b9b0400.
NEXT: 2.2 confirm the deployment is Ready on 9998e47 (and /tools/ask-beam goes to /tools,
terms and privacy show December 26, 2026), 2.3 the seven text and feed paths, 2.4 the page
list signed out and signed in (include a veteran and a defender page for 1.23 f, Bijan
Robinson week 16 = ATL and TB, Kirk Cousins 18 games), client_error_reports, then phase 3
steps 3.0 to 3.27 in order. This section is uncommitted: commit it with the phase 3 records
in the second small push (runbook 3.21).

LIVE, 2026-12-26 about 2:57 PM Eastern (19:57 UTC). NEWEST. Runbook 2.2 to 2.4 mostly DONE.
Deployment of 9998e47 is Ready (3m 33s). Rollback target b9b0400.
2.3 curl: /ads.txt 200, /robots.txt 200, the other five 429 as expected (firewall, fixed in
  3.3); all five return 200 with content from a browser.
2.4 from a signed-in browser, all 200 with no error text: /, /rankings, /brief, /waiver-wire,
  /tools, /tools/who-should-i-start, /tools/trade-calculator, /season, /donate, /plus,
  /privacy and /terms (both show December 26, 2026), /login, /tools/custom-rankings,
  Kirk Cousins; /tools/ask-beam goes to /tools. Bijan Robinson live: week 16 ATL and TB, no
  Depth Piece on him, Beacon Ranker strip shown, finishes RB5, RB2, RB3.
  client_error_reports: no rows since the deploy (2 rows at 19:35 UTC were before it).
STILL TO CHECK in 2.4: a defender page, the week 15 Brief, one Relay page, one league
  overview, and the signed-in pages (a league's Draft, Waivers, Power Pulse, Positional WAR,
  Game Plan, My Beacon, a ranking board, /admin, Relays manager, Moderation).
THEN PHASE 3 in the runbook's order, 3.0 to 3.27. Time limits: 3.5 (0431, badge script
  --apply, Alex Singleton hand-set) before Tuesday's Brief; 3.8 (0409 and its rebuild) before
  2026-12-29 10:00 UTC. 3.3 firewall rules and 3.4 CRON_SECRET in the Vercel dashboard through
  Chrome. 3.24 needs the owner present. End with the second small push (3.21) and the final
  plain report (Low 959 and Suggestion 246 remain; Stripe test cases unverified; draft
  snapshot repair script not written; comparison tool scoring for an unavailable player and
  the 2020 defender season row count are items for the next round).

PHASE 3 LOG, 2026-12-26 from 3:05 PM Eastern. NEWEST. One line per step as it finishes.
3.0 DONE: schema audit_backup created, usage false for anon, authenticated, service_role.
3.3 IN PROGRESS: a Sonnet agent (a708d6e23c9d27506) is setting the Vercel firewall rules in
    Chrome and writes its own section here. 3.4 follows it.
3.1 and 3.2 (Supabase email templates, Stripe endpoint) wait for the browser to be free.
3.5 a DONE: old Relay prompt copied to audit_backup.relay_prompt_before_0431 (1 row, no
    practice_dnp), migration 0431 APPLIED LIVE (its own check passed).
3.5 b DONE: dry run 1,613 with a badge, 1,142 to change (1,125 published), no NOT FOUND.
3.5 c DONE at 22:05 UTC: --apply wrote 1,142 of 1,142. Old values saved outside the repo at
    C:\Users\mjwal\Documents\ffbeacon-release-backups\before-2026-12-26T22-05-42-221Z.json.
    Do NOT run the script again (it could undo hand-set badges).
3.5 d TO DO in Chrome (admin Relays manager): set alex-singleton-out-broncos-bills-ankle-
    procedure to "Expected to miss time", then check availability = sidelined. 3.5 f TO DO:
    the St. Brown and Jeremiyah Love Relay pages show no game status.
Then 3.6, 3.7 (needs a test board made on the live site first), 3.8 (0409, before
2026-12-29 10:00 UTC), 3.9 onward, in the runbook's order.
3.6 DONE: 0 rows to label, nothing written.
3.8 a to c DONE (deadline met): player_roster_rates before 2026: 2,794. Migration 0409
    APPLIED LIVE, npm run calculate:roster-rates wrote 1,649 players for 2026 (the runbook
    expected about 1,650). 3.8 e TO DO: open /waiver-wire, percentages show with the new wording.
Live migrations now: 0409 to 0419, 0421, 0422, 0424, 0425, 0427 to 0431 (not 0420, 0423, 0426).
STILL TO DO, in order: 3.1, 3.2, 3.3 result and 3.4, 3.5 d and f, 3.7, 3.8 e, 3.9 to 3.27.
3.8 d DONE: 2026 has 1,649 rows, window 21.
3.9 DONE in the database: counts were 1, 1, 1, 0; copies in audit_backup (relay_address_relays
    2, relay_address_teams 1, relay_address_posts 2); the block ran with no error (3 old
    addresses, 2 relays, 1 team link, 2 posts). TO DO in Chrome: the three old addresses
    redirect to the new ones (runbook lines 601 to 604).
NEXT: 3.10 (regrade, read the runbook step; not in the 08:30 to 09:00 UTC window), then
3.11 onward. Browser steps waiting: 3.1, 3.2, 3.4 after the firewall agent, 3.5 d and f,
3.7, 3.8 e, 3.9 redirects, the rest of 2.4.
3.10 a: player_projection_accuracy before the regrade, at about 22:20 UTC: 13,966 rows
    (2020:742, 2021:639, 2022:768, 2023:440, 2024:2691, 2025:2824, 2026:5862). NOTE: the
    release start count was 21,412, so something rewrote the table between 18:05 and 22:20 UTC
    (probably the 19:55 UTC projection job, which ran just as the new code went live). CHECK
    after the regrade: per season counts, cron_runs for that job, and whether the totals are
    back near 21,412 or the new figure is the right one under the new grading rules.
3.10 b RUNNING: npm run calculate:projection-accuracy (background task bb9qzkgey).
    CORRECTION to the 3.10 a note: nothing rewrote the table. Every row is still from the
    09:02 UTC nightly run, and the 7,446 rows missing from the per season list have a null
    season (the all-seasons rows). The total is still 21,412. No action needed.
3.10 b, c DONE at about 22:25 UTC: regrade wrote 21,397 rows for 3,050 players in 64 s.
    finished_projection_seasons matches the runbook exactly: 2020 1,785; 2021 1,651; 2022
    1,668; 2023 1,417; 2024 2,152; 2025 2,060.
3.10 d MISMATCH, being investigated (read-only Opus agent): the runbook expected a shown
    availability rate of about 0.67, 0.67, 0.65 for Jalen Hurts, Lamar Jackson and A.J. Brown.
    The 2026 rows say 0.3571 (weeks_ruled_out 9), 0.3571 (9) and 0.2857 (10) for both sources.
    Either the expectation was for another season or row, or the shown rate is wrong. Do not
    regrade again until the report audit/fix/reports/investigate-SHOWN-RATE.md is read.
3.10 e TO DO: the 09:00 UTC nightly run finishes with no error and leaves the finished
    seasons unchanged (check cron_runs on 2026-12-27).
3.11 a to d DONE: 1 picture redrawn as WebP (0 left, 0 rows outside the owner's folder),
    migration 0426 APPLIED LIVE (bucket 524288, image/webp and image/png; constraint count 1).
    3.11 e TO DO by the owner: upload a new profile picture, it saves and shows.
3.12 DONE: 3 rows had a network hash; migration 0423 APPLIED LIVE; check the count is 0.
Live migrations now: 0409 to 0419, 0421 to 0431 except 0420. Only 0420 (step 3.7, needs a
    test board made on the live site first) and the new 0432 (step 3.20) remain.
NEXT: 3.13 league chat keys, 3.14 league errors, 3.15 league results repair (copy 2,360 rows
    first), 3.16 bracket repair, 3.17 (script not written), 3.18, 3.19, 3.20, 3.21 onward.

## RUNBOOK 3.3 FIREWALL, 2026-12-26

DONE and published (Vercel, ffbeacon, Firewall, Rules). The review listed only these 4 changes:
crawler rule modified, crawler rule reordered, "Allow share images" created, "Allow brief
cache clear" created. No other setting was touched. No IP blocking or system bypass rules exist.

Rule list BEFORE (17, all enabled), name | condition | action:
1. Deny bare-referrer league requests | path starts with /leagues/ AND header referer equals https://ffbeacon.com | Deny
2. Challenge Singapore traffic | country equals SG | Challenge
3. Deny proxy and hosting networks | AS number any of 398781, 9009, 212238, 62874, 30058, 154395, 55990 | Deny
4. Deny YouBot | user agent contains YouBot | Deny
5. Allow Beacon Brief desk routine | path starts with /api/brief-desk/ | Bypass
6. Challenge deployment host traffic | host contains .vercel.app AND path does not start with /api/cron/ | Challenge
7. Challenge league scraper spoofed browser builds | JA4 any of t13d1517h2_8daaf6152771_b6f405a00624, t13d1516h2_8daaf6152771_d8a2da3f94cd AND user agent any of 4 exact strings (Chrome 145 Windows, Edge 148 Mac, Chrome 146 Mac, Chrome 149 Mac) | Challenge
8. Challenge Wave Broadband | AS number equals 11404 | Challenge
9. Allow ads.txt and robots.txt | path matches ^/(ads|robots)\.txt$ | Bypass
10. Deny search and AI crawlers on league pages | path starts with /leagues/ AND user agent matches (OAI-SearchBot|GPTBot|ClaudeBot|Claude-SearchBot|PerplexityBot|bingbot|Googlebot|Applebot|Bytespider|CCBot|YandexBot|meta-externalagent|DuckDuckBot|SemrushBot|AhrefsBot|MJ12bot|DotBot|PetalBot) | Deny
11. Deny Meta web indexer | user agent contains meta-webindexer | Deny
12. Deny traffic from Africa | continent equals Africa | Deny
13. Deny traffic from scraper source countries | country any of AZ BD BY CN CO EC HK IN ID IR IQ KZ KP PK RU TH TR UZ VN | Deny
14. Challenge traffic from low-reader countries | country any of BR PH SA AE | Challenge
15. Challenge burst crawler on old Chrome builds | user agent matches the Windows Chrome 150 to 154 pattern AND JA4 equals t13d1517h2_8daaf6152771_cb7bf5808d99 | Challenge
16. Allow email images | path matches ^/img/(ff-beacon-logo-email\.png|email/[a-z0-9-]+\.png)$ | Bypass
17. Challenge league scraper on outdated desktop builds | JA4 equals t13d1516h2_8daaf6152771_d8a2da3f94cd AND user agent matches the old desktop Chrome or Firefox pattern | Challenge

Rule list AFTER (19, all enabled): old 1 to 8 unchanged, then old 10 to 17 unchanged (now 9
to 16), then
17. Allow crawler files and icons (was 9, edited and moved to the end) | path matches expression | Bypass
18. Allow share images | path matches expression | Bypass
19. Allow brief cache clear | path equals /api/admin/brief-cache | Bypass

Saved expressions, each read back from the saved draft and equal to the runbook character for
character before publishing:
17: ^/(robots\.txt|ads\.txt|llms\.txt|llms-full\.txt|be0374e062dc4aaf9603541eb303e58d\.txt|sitemap\.xml|sitemaps/(core|articles|players)\.xml|brief/(rss|relays)\.xml|manifest\.webmanifest|favicon\.ico|img/(favicon\.ico|ff-beacon-mark-96\.png|apple-touch-icon\.png|ff-beacon-logo\.png|author/michael-ff-beacon-founder\.jpg))$
18: ^/api/og/(faab|start-sit|trade/[^/]+|breakdown/[^/]+/[^/]+|league/[0-9]+|team/[0-9]+/[0-9]+|matchup/[0-9]+/[0-9]+/[0-9]+(/share)?)$
19: /api/admin/brief-cache
The description of rule 17 was left as it was (it still speaks of the two files only).

curl results after publishing:
200 /ads.txt
200 /robots.txt
200 /llms.txt
200 /llms-full.txt
200 /be0374e062dc4aaf9603541eb303e58d.txt
200 /brief/rss.xml
200 /brief/relays.xml
200 /sitemap.xml
400 /api/og/faab (body "Invalid player id": the app's own answer to no parameters, so the
    request passed the firewall; the runbook's expected 200 needs a real query)
429 /
429 /api/og/brief/x
405 /api/admin/brief-cache (GET; reached the app. 3.4, the real POST, was not run)
3.3 DONE (see the firewall section the agent wrote): 19 rules, all enabled; curl gives 200 for
    the seven text and feed paths and /sitemap.xml, 429 for / and /api/og/brief/x.
    /api/og/faab answers 400 "Invalid player id" to a bare request: it passed the firewall and
    needs parameters, so the rule works.
3.4 DONE: "Cleared the live site's saved Brief data." The cron secret matches.
3.10 d RESOLVED: the regrade and the code are right; the runbook check named the wrong row.
    0.67, 0.67 and 0.65 are the blended rows (season null, source sleeper): 0.6707, 0.6659,
    0.6456. The 2026 rows (5/14, 5/14, 4/14) are correct and no page reads them. Report:
    audit/fix/reports/investigate-SHOWN-RATE.md.
    NEW BUG FOUND, NOT FIXED (next round, tell the owner): the league Lineups player window
    still shows the old rate (Jalen Hurts 100%) under "Share of weeks played". Fix: pass the
    shown rate through lib/league-lineups/data.ts and build.ts line 284.
3.13 IN PROGRESS: counts before: leagues 2,266; draft cache (league_metadata) 71;
    league_drafts 2,389; draft cache (metadata) 107. Leagues update run 3 times so far; repeat
    each update until its count is 0 (runbook lines 676 to 710).
3.13 DONE: all four counts are 0 (before: 2,266; 71; 2,389; 107). Count again on 2026-12-27:
    it must still be 0.
3.14 DONE: 1 league error shortened (confirm the count is 0).
OWNER ASKED (about 5:45 PM Eastern): fix the Lineups shown rate bug now. BUG-LINEUPS-SHOWN-
    RATE is with a Sonnet builder (a72472f94a8830c3b), report
    audit/fix/reports/build-BUG-LINEUPS-SHOWN-RATE.md. Then: Opus review, fixes, full gate,
    one commit, progress entry, and it ships in the second small push (3.21). Tell the owner
    whether it was already on the audit list and whether other pages show the old rate.
NEXT: 3.15 (runbook line 719: count, copy to audit_backup.league_activity_results, repair),
    3.16, 3.17 (script not written), 3.18, 3.19, 3.20, then the browser steps.
3.15 DONE: 2,355 league results to repair (2,360 expected); copy in
    audit_backup.league_activity_results (50,265 rows, same as live); repair ran; 0 left.
3.16 a: league d8d9d716 frozen_at 2026-11-14 01:11:53.487+00, no brackets. If the repair
    fails, put that frozen_at back.
3.16 DONE: bracket league captured (1 captured, 0 failed), frozen_at 2026-12-26 22:16:49+00,
    winners bracket has 7 entries.
3.17 NOT DONE: the draft snapshot repair script does not exist yet. Build it (Sonnet), one
    Opus review, gate, dry run, --apply. Runbook lines 785 to 800. Can ship in the second push.
3.18 RECORDED: Signal Scout counters 204 total, 196 to delete by the first 10:00 UTC job on
    the new code. After it, to_delete must be 0.
3.19 DONE: correction row 406671d0 approved at 22:17 UTC (owner's answer: close it, no
    article change). 3.19a (optional prompt sentence about initials) NOT RUN: no owner answer.
3.20 WAITS: the Ask BEAM drops (migration 0432) only after the new code has run a day with
    no rollback, so not before 2026-12-27 20:00 UTC. 3.21 (types, second push) follows it;
    the Lineups fix and the records can go in an earlier small push.
BROWSER STEPS STILL TO DO: 3.1 Supabase email templates (owner approves the save and tests
    the link), 3.2 Stripe endpoint event list, 3.5 d Alex Singleton hand-set and 3.5 f two
    Relay pages, 3.7 test board then 0420, 3.8 e /waiver-wire, 3.9 three redirects, rest of
    2.4 (signed-in pages, a defender page), 3.23 live behavior checks, 3.24 with the owner.
AGENTS RUNNING at about 6 PM Eastern (22:20 UTC):
  a72472f94a8830c3b Sonnet: BUG-LINEUPS-SHOWN-RATE build (then Opus review, fixes, gate, commit).
  a38179162ae58f865 Sonnet: live browser checks (Alex Singleton hand-set, two Relay pages,
    three redirects, /waiver-wire, signed-in pages, Stripe event list read only), report
    audit/fix/reports/live-check-2026-12-26.md.
  a5f6a29d50d1e0931 Sonnet: Q6 draft snapshot repair script, dry run only, report
    audit/fix/reports/build-Q6-DRAFT-SNAPSHOT-REPAIR.md (then Opus review, gate, I run --apply).
LEFT FOR ME after they report: 3.1 Supabase email templates (browser, owner approves the save
    and tests the sign-in link), 3.7 (test board on the live site, then 0420), a second small
    push with the Lineups fix, the repair script and the records, then on 2026-12-27 after
    20:00 UTC: 3.20 Ask BEAM drops as 0432, 3.21 types and push, 3.10 e and 3.13 and 3.18
    next-day counts, 3.23 to 3.27, and the final plain report.
STATE at about 6:20 PM Eastern:
  BUG-LINEUPS-SHOWN-RATE built (not on the audit list before). Opus review abab3209e0eaed83d
    running; it also rules on the other places that show or fall back to the old rate (Who
    Should I Start and matchup windows fall back; FAAB, draft value, On The Clock show it).
    Fix every "must be the shown rate" ruling in this piece; bring the owner only real choices.
  Q6 script built: scripts/repair-draft-snapshot-grades.ts, dry run 11 found, 11 would change,
    0 skipped. DO NOT APPLY YET: the builder warns the current engine also drops the
    construction component, so 4 redraft drafts would rest on market value alone and letters
    jump (D to A+). Opus review a7c7f575c6600b7d3 is settling it and may hand back an owner
    decision. Report: audit/fix/reports/review-Q6-DRAFT-SNAPSHOT-REPAIR.md.
  Live browser checks agent a38179162ae58f865 still running.
LIVE BROWSER CHECKS DONE (audit/fix/reports/live-check-2026-12-26.md): everything passed
  except one. 3.5 d DONE (Alex Singleton = sidelined), 3.5 f, 3.8 e, 3.9 redirects, 2.4
  signed-in pages, 3.2 (all 14 Stripe events present, nothing changed), no client error rows.
  Not tested: phone width.
  ONE FAILURE, being fixed: league Lineups, week in progress, shows "0.0 points scored" and a
  negative difference for a player whose game has not been played (Sam LaPorta 0.0, 13.7
  projected, -13.7). Piece BUG-LINEUPS-UNPLAYED-ZERO is with builder a72472f94a8830c3b
  (report build-BUG-LINEUPS-UNPLAYED-ZERO.md), then Opus review.
Q6 review: SAFE TO APPLY to all 11, script unchanged, no owner decision (dropping construction
  is approved issue 136, live in a81d13b6). After the full gate: dry run, then
  npx tsx --env-file=.env.local scripts/repair-draft-snapshot-grades.ts --apply, copy the
  backup file to C:\Users\mjwal\Documents\ffbeacon-release-backups (it holds account names),
  check the runbook 3.17 a query returns no rows. Do not edit grade settings before it.
ORDER FROM HERE: Lineups review back, fixes; unplayed-zero built, reviewed, fixed; full gate;
  Q6 --apply; commits (one per piece: shown rate, unplayed zero, Q6 script), progress.md
  entries, records commit; second push; live check. Then 3.1 emails and 3.7 with the owner.
STATE at about 7 PM Eastern. All uncommitted, three pieces in the tree:
  1. BUG-LINEUPS-SHOWN-RATE plus BUG-SHOWN-RATE-READERS (one topic; builders a72472f94a8830c3b
     and a435713b17fede8fe; first review done and its findings applied).
  2. BUG-LINEUPS-UNPLAYED-ZERO (older bug from 87e2b68a; "Not played yet", no difference).
  3. scripts/repair-draft-snapshot-grades.ts (reviewed, safe to apply to all 11).
  Opus review a766d90e4646e41e8 is reviewing 1 and 2 together and maps files to pieces
  (report review2-SHOWN-RATE-AND-UNPLAYED-ZERO.md). Fixes go to builder a435713b17fede8fe.
  OWNER DECISION ASKED, no answer yet: FAAB "Misses time" line for players who missed time
  only through ruled-out weeks: 1 leave, 2 show the line with no bid change (my pick), 3 show
  and lower the bid. If answered 2 or 3, build it in piece 1 (review file item 9).
  AFTER THE REVIEW: fixes, full gate, Q6 --apply (backup file to Documents\ffbeacon-release-
  backups), commits per piece, progress.md entries, records, second push, live check, then
  rebuild draft_value_targets (find the npm script) so its stored sentences use the new rate.
GATE 17 (about 7:55 PM Eastern, tree with shown rate, unplayed zero and the Q6 script):
  typecheck pass, lint pass, 17,073 tests pass and 1 todo (1,347 files), build pass,
  verify:idp-invariant identical (run by the builder after its last change).
3.17 DONE at 23:01 UTC: Q6 --apply wrote 11 of 11, 0 skipped. The runbook's selecting query
  now returns 0 rows. Old grades saved outside the repo at
  C:\Users\mjwal\Documents\ffbeacon-release-backups\draft-snapshot-grades-before-2026-12-26T23-01-36-771Z.json
  (holds account names). Manager Pulse can show the old score for up to 24 hours.
COMMITS for the second push: the Q6 script alone; shown rate and unplayed zero in ONE commit
  because seven files hold both and three would need hand-split hunks; then records.
AFTER THE SECOND PUSH: confirm the deploy is Ready, npm run calculate:draft-value (not
  before), look at a league Lineups page (Sam LaPorta says "Not played yet"; Jalen Hurts
  share of weeks 67%). Check week 18 kickoffs are stored before January 9.
STILL OPEN: owner answer on FAAB "Misses time" (1, 2 or 3); 3.1 Supabase email templates;
  3.7 test board then 0420; 3.19a optional; on 2026-12-27 after 20:00 UTC 3.20 (0432) and
  3.21; next-day counts 3.10 e, 3.13, 3.18; 3.23 to 3.27; the final plain report.

SECOND PUSH LIVE, 2026-12-26 about 8:10 PM Eastern. NEWEST.
git push origin main: 9998e47c..9838caac (3 commits: Q6 repair script; fix(lineups and
availability); records). Vercel deployment of 9838caa Ready in 2m 51s. Rollback target is now
9998e47.
npm run calculate:draft-value run after the deploy: 3,788 rows across 8 formats for 2026 (two
redraft formats skipped: no FF Beacon rankings, as before).
Live check of the second deploy: Sonnet agent a4473598c5031115f, results appended to
audit/fix/reports/live-check-2026-12-26.md under "Second deploy 9838caa".
This section is uncommitted: it goes in the next records commit (with step 3.21).
OPEN, in order:
  - Owner answer: FAAB "Misses time" line, choice 1, 2 or 3 (my pick 2). Build if 2 or 3.
  - 3.1 Supabase sign-in email templates (browser; the owner approves the save and tests the
    link). 3.7 a test ranking board on the live site, then migration 0420. 3.19a optional.
  - 2026-12-27: 3.10 e (09:00 UTC job ran clean, finished seasons unchanged), 3.13 counts
    still 0, 3.18 to_delete 0 after 10:00 UTC; after 20:00 UTC 3.20 (copies, then 0432 saved
    as a migration file and applied), 3.21 types and a small push, 3.23 behavior checks,
    3.24 supervised account deletion WITH the owner, 3.25 owner-only checks, 3.26 records,
    3.27 remove the audit_backup copies when the owner says.
  - Next round list: comparison tool scoring for an unavailable player; the 2020 defender
    seasons row count; week 18 kickoffs stored before January 9; phone width checks; the
    playoff Brief (before Jan 12), the Super Bowl edition (before Feb 9), Stripe test mode
    cases before Feb 1, and the other approved code items in open-owner-decisions.md.
  - Then the final plain report: Low 959 and Suggestion 246 remain, none started.
LIVE CHECK OF THE SECOND DEPLOY (9838caa): two failures, everything else passed.
  1. Lineups and Who Should I Start say "(BYE)" or "on a bye" for a player with no
     projection, though every team plays in week 16: "Jalen Hurts, QB, PHI, on a bye",
     "NFL OPPONENT (BYE)". Not known yet whether it predates today's deploys. Same family as
     the game log bug (opponent taken from the projection row, empty for a ruled-out player).
  2. client_error_reports: "Minified React error #418" (a hydration mismatch) on
     /leagues/1312224160876863488/lineups at 23:08:35 UTC. Suspect: the new "Not played yet"
     rule compares kickoff with the current time (nowMs in lib/league-lineups/data.ts), which
     can differ between the server render and the browser. Not confirmed.
  A read-only Opus investigator is on both; report
  audit/fix/reports/investigate-LINEUPS-BYE-AND-HYDRATION.md. Then a Sonnet builder, an Opus
  review, the gate, a commit and a third small push.
OWNER ANSWERS at about 8:30 PM Eastern: (1) go ahead with the ranking board migration test
  and the Supabase sign-in email step now; (2) FAAB "Misses time": choice 2, show the line
  for players who missed time only through ruled-out weeks, with NO change to the bid.
RUNNING:
  aedb733d3466ef62b Sonnet: creates test board "AUDIT TEST release" on the live site, lists
    it in audit/TEST-DATA-TO-DELETE.md, keeps its tab open. THEN I apply 0420 (one statement:
    revoke insert on public.user_ranking_boards from public, anon, authenticated), check
    false, true, true (runbook line 533), and message that agent to create a second board
    "AUDIT TEST release 2", which must work; if not: grant insert ... to authenticated.
  afbf1c1b337ef3de2 Sonnet: runbook 3.1, saves the old Magic Link and Confirm signup
    templates to Documents\ffbeacon-release-backups, pastes the new ones, saves, compares.
    THEN the owner asks for a sign-in link and confirms the button signs them in.
  a6a8bf846d20133f1 Sonnet: FAAB-MISSES-TIME-SHOWN build (report
    build-FAAB-MISSES-TIME-SHOWN.md), then Opus review.
  ad35b36e4910c8377 Opus: investigates the false bye and the hydration error (read only).
THIRD SMALL PUSH will carry: the false bye and hydration fixes, FAAB misses time, records.
3.7: first test board made on the live site through /my-beacon/rankings "Start a new board":
  id 322184ef-55e6-4dc8-823f-1e55ff81a047 (listed in audit/TEST-DATA-TO-DELETE.md). Migration
  0420 APPLIED LIVE; privileges false, true, true as expected. The same agent is now creating
  "AUDIT TEST release 2" to prove boards still work. If it fails:
  grant insert on public.user_ranking_boards to authenticated;
ALL 23 release migrations are now live (0409 to 0431). Only the new 0432 (Ask BEAM drops,
  step 3.20, not before 2026-12-27 20:00 UTC) remains.
3.7 DONE: after 0420 a second board was created on the live site
  (81b52b73-7475-4629-be61-9faf174ec2d0, "AUDIT TEST release 2"), and the first board still
  loads and saves a reorder. Both are in audit/TEST-DATA-TO-DELETE.md; delete them with the
  owner present with the other test data.
FAAB-MISSES-TIME-SHOWN built; Opus review a7cf84bbc552bf519 running (it also rules on the
  "What moved it" heading, since a shown-only line does not move the bid).
INVESTIGATION BACK (audit/fix/reports/investigate-LINEUPS-BYE-AND-HYDRATION.md):
  False bye: OLD bug (August and September code), same cause as the game log bug: opponent
    from the projection row, empty for an out or unprojected player, and
    components/league-schedule/format.ts prints empty as a bye. 773 rostered players this
    week, all 1,742 leagues; also matchup pages and their share image. Fix: resolve the
    opponent from the loaded week slate with the waiver wire's resolveOpponent.
  React 418: cause not proven; an old site-wide family (31 earlier rows since December 24),
    NOT today's "Not played yet" rule. The report named no element because the page watcher
    stops at 30 seconds and this came at 44; the checking browser's extension alters the page.
    Fix: extend the watcher so the next one names its element. Reproducing it on
    /season/weather in dev is a next round item.
  Builder a8db9eb149129be45 (Sonnet) is building BUG-FALSE-BYE and HYDRATION-WATCHER, report
  audit/fix/reports/build-BUG-FALSE-BYE.md. Then an Opus review, fixes, the gate.
THIRD PUSH will carry: BUG-FALSE-BYE, HYDRATION-WATCHER, FAAB-MISSES-TIME-SHOWN, records.
TEST DATA DELETED at the owner's request, owner present (about 9 PM Eastern): the two test
  ranking boards (322184ef..., 81b52b73...) and their 2 player rows. Boards back to 12, runs
  still 5. audit/TEST-DATA-TO-DELETE.md now lists nothing open.
3.1 a to c DONE: old Magic Link and Confirm signup templates saved in
  C:\Users\mjwal\Documents\ffbeacon-release-backups (supabase-magic-link-before-2026-12-26.html
  6,711 bytes, supabase-confirm-signup-before-2026-12-26.html 6,698 bytes, subjects file); new
  templates pasted, saved, and matching their files after a reload (6,901 and 6,888
  characters). Subjects unchanged. 3.1 d WAITS FOR THE OWNER: ask for a sign-in link on their
  own account; the link opens a page with a button, and the button signs them in. If it
  fails, paste the saved templates back.
STILL HELD ON PURPOSE (not test data): the audit_backup copies (rollback safety; removed in
  step 3.27 when the owner is satisfied, no later than 14 days after 3.20); the three backup
  files in Documents\ffbeacon-release-backups; the two old About and author form messages the
  owner reads then deletes in admin (C18); the throwaway account for step 3.24, which the
  owner creates and deletes as the test itself.
OWNER DECISION, about 9:05 PM Eastern: step 3.24 (the supervised throwaway account deletion)
  is MARKED OFF. The owner will test account deletion and deal with any bug when a real
  deletion is first needed. Do not ask for it again. In the final report list account
  deletion as built and reviewed but never run end to end on the live site.
OWNER REQUEST, about 9:20 PM Eastern: center the sign-in page design on a computer (it sits
  at the left). Piece UI-SIGN-IN-CENTERED, Sonnet builder a4959b2f427a0ef45, covers /login,
  the page a sign-in link opens, and sibling auth pages that share the layout; CSS only, no
  copy or behavior change. Report audit/fix/reports/build-UI-SIGN-IN-CENTERED.md. Then an
  Opus review, fixes, my look in Chrome on a local build at desktop and phone width.
THIRD PUSH now carries: BUG-FALSE-BYE, HYDRATION-WATCHER, FAAB-MISSES-TIME-SHOWN,
  UI-SIGN-IN-CENTERED, records. One gate on the combined tree, one commit per piece.
3.1 d still waits for the owner's sign-in link test (asked twice; do not nag, just list it).
3.1 DONE: the owner tested it about 9:25 PM Eastern. The magic link email arrived, the link
  opened the page, and the sign-in worked. Step 3.1 is closed; the old template backups stay
  in Documents\ffbeacon-release-backups.
OWNER AWAY from about 9:35 PM Eastern. RULE UNTIL THEY SAY THEY ARE BACK: run NO statement
  that deletes, rewrites or drops anything in the database, and no migration. Read-only
  selects and rebuild-free checks only. Tell every agent the same. Anything that needs such a
  call is left as an OPEN ITEM for the owner's return, listed here:
  OPEN ITEMS NEEDING THE OWNER BACK: (none yet)
  Code work continues: finish the reviews and fixes, the gate, the commits and the third
  push (no migration in it), then the live check.
UI-SIGN-IN-CENTERED: built (/login, /auth/callback/confirm, /reset-password through the new
  components/app-shell/centered-column.tsx, max-w-md, text left aligned, CSS only) and
  REVIEWED by Opus: pass, no required fixes (audit/fix/reports/review-UI-SIGN-IN-CENTERED.md).
  Column sits at 416 to 864 px at 1280 wide, worked out from the CSS, not seen in a browser.
  Two low notes: lib/page-width.ts comment should mention this exception (sent back to the
  builder a4959b2f427a0ef45); long titles may wrap to two lines on a computer (accepted).
  STILL OWED: my own look in Chrome on a local build at computer and phone width.
OWNER INSTRUCTION, about 9:45 PM Eastern (owner away): when every piece has passed its
  review, its review fixes, and the full gate and build, PUSH TO MAIN without waiting for
  them, provided no migration or other database-changing call is pending. The third push
  carries no migration, so it qualifies. Still no destructive database call until they are
  back. After the push: watch the deploy, run the live check, record it.
STATE at about 10 PM Eastern (owner away; no database-changing call; push allowed when
  everything passes, per the owner):
  UI-SIGN-IN-CENTERED: built, reviewed pass, low note applied (lib/page-width.ts comment).
  FAAB-MISSES-TIME-SHOWN: built; Opus review a7cf84bbc552bf519 still running.
  BUG-FALSE-BYE and HYDRATION-WATCHER: built by a8db9eb149129be45 (live false byes 773 to 0,
    Hurts "vs HOU"; watcher runs 2 minutes; new words "opponent not available", "no team",
    "No projection"; report build-BUG-FALSE-BYE.md with follow-ups). Opus review
    af4ae4792108a4fe4 running, report review-BUG-FALSE-BYE.md.
  NEXT: apply review fixes through the same builders (a6a8bf846d20133f1 FAAB,
    a8db9eb149129be45 false bye), then the full gate on a quiet tree (typecheck, lint,
    npm test --silent, build, verify:idp-invariant), my look at /login in Chrome on the
    built site, progress.md entries, commits: one per piece (false bye; hydration watcher;
    FAAB misses time; sign-in centered; docs), push, deploy watch, live check, records.
FAAB-MISSES-TIME-SHOWN review: pass after fixes, one medium
  (audit/fix/reports/review-FAAB-MISSES-TIME-SHOWN.md). Bids compared HEAD against the tree:
  2,746 players with no league and 222 in one FAAB league, 0 differ; chopped league mode not
  compared live. The medium: a shown-only line under "What moved it" with a red down arrow
  implies a cut; fix is tone neutral and the last sentence "This does not change the
  suggested bid." Sent back to the same builder a6a8bf846d20133f1 (fixes running).
FAAB-MISSES-TIME-SHOWN: review fixes applied by the same builder and checked by me in
  lib/faab/signals.ts (a shown-only line is neutral and ends "This does not change the
  suggested bid."; a line the old rate creates keeps its wording). Chopped league test
  added. 725 FAAB tests pass. READY for the gate.
WAITING ONLY ON: the Opus review of BUG-FALSE-BYE and HYDRATION-WATCHER (af4ae4792108a4fe4).
BUG-FALSE-BYE review (audit/fix/reports/review-BUG-FALSE-BYE.md): pass after fixes, 4 medium
  and 4 low; HYDRATION-WATCHER: pass, 1 low test gap. Numbers match HEAD (projections,
  totals, optimizer, verdicts); 773 confirmed. Medium: (1) a failed schedule read looks like
  an empty week and the share image built on it is cached; (2) a traded player's real bye
  shows his old team's game (Jimmy Horn Jr. week 11, 112 rostered player-weeks); (3) a traded
  player's past week shows two games; (4) real byes in 523 leagues from 2023 to 2025 read
  "opponent not available". All 9 sent back to the same builder a8db9eb149129be45.
  THIS PIECE TOOK MANY FIXES: it gets a SECOND Opus review after the fixes, per the run rules.
OWNER REQUEST, about 10:40 PM Eastern (unhappy with how long this is taking; keep replies
  short): piece UI-MOBILE-LEAGUE-AND-MENU. Part A: the top of a league page on a phone is
  messy (league switcher has rounded edges and is off-style, buttons do not align, tab
  buttons float): square the switcher, put the controls on one grid, one orderly tab strip.
  Part B: the slide-in mobile menu has too many bright borders: no border around icons,
  muted rules between items, bright rules only between sections and under titles.
  Sonnet builder launched (report audit/fix/reports/build-UI-MOBILE-LEAGUE-AND-MENU.md),
  then an Opus review, then a look in Chrome at phone width.
  PLAN: do NOT hold the third push for this piece. Push the three ready pieces as soon as the
  false bye fixes pass their second review and the gate; this piece goes in a fourth push.
  False bye builder a8db9eb149129be45 is still applying its 9 review fixes.
BUG-FALSE-BYE review fixes applied by a8db9eb149129be45 (all 9; 1,862 tests, typecheck,
  eslint, idp invariant pass; live read-only: 0 false byes, Horn week 11 a bye, past seasons
  say bye, 30 views equal HEAD). SECOND Opus review launched, report
  audit/fix/reports/review2-BUG-FALSE-BYE.md. When it passes: full gate, my Chrome look at
  /login, progress.md, commits (false bye; hydration watcher; FAAB misses time; sign-in
  centered; docs), push (owner approved pushing while away), deploy watch, live check.
  The mobile cleanup builder is a77e145cf270d7644; its files must NOT go into these commits
  unless it has been reviewed by then (stage by path).
OWNER DECISION, about 11 PM Eastern: HOLD the third push for the mobile cleanup. ONE push
  carries all of it: BUG-FALSE-BYE, HYDRATION-WATCHER, FAAB-MISSES-TIME-SHOWN,
  UI-SIGN-IN-CENTERED, UI-MOBILE-LEAGUE-AND-MENU, records. Order: second review of the false
  bye passes; the mobile cleanup is built, reviewed by Opus and fixed; my Chrome look at
  /login, a league page and the menu at phone width on the built site; full gate on a quiet
  tree; progress.md; one commit per piece; push; deploy watch; live check; records.
UI-MOBILE-LEAGUE-AND-MENU built by a77e145cf270d7644 (phone header aligned, switcher
  squared, section links in one scrolling row on desktop too, menu borders muted; typecheck,
  eslint, 6,322 tests pass; not seen in a browser). Builder flagged two things: the phone
  shows the league sections twice, and the desktop tabs were restyled. Opus review
  a78bae5d6ede82f34 is ruling on both (aim: one presentation, desktop unchanged unless
  clearly cleaner), report audit/fix/reports/review-UI-MOBILE-LEAGUE-AND-MENU.md. Fixes go
  back to a77e145cf270d7644.
STILL RUNNING: second review of the false bye, ad6eb24636da6935a.
UI-MOBILE-LEAGUE-AND-MENU review: pass after fixes, 2 medium and 2 low, nothing for the owner
  (audit/fix/reports/review-UI-MOBILE-LEAGUE-AND-MENU.md). Keep the section row; the real
  duplicate on a phone is the league jobs in the sticky top row and the bottom bar (hide the
  sticky row below lg, only if every job is in the bottom bar); tabs start 16 px off the
  column (overlay the arrows); from lg let the row wrap; tests for square corners and arrows.
  Sent back to the same builder a77e145cf270d7644. Header measured in headless Chrome by the
  reviewer: square, aligned, 48 px, no sideways scroll. Menu checked from classes only.
SECOND REVIEW of BUG-FALSE-BYE (audit/fix/reports/review2-BUG-FALSE-BYE.md): all 9 first
  findings fixed; 220 view runs on ten leagues equal HEAD; 0 false byes; watcher passes.
  Four new, none worse than production: N1 medium a player with no NFL team gets his old
  team's opponent (28 players, 611 roster spots, Najee Harris); N2 medium after a failed
  schedule read three lines still say nothing exists; N3 low an unpublished season reads as a
  failed load; N4 low no test past 1,000 rows. Waiver panel not covered by the comparison.
  Sent back to a8db9eb149129be45. After its fixes I check N1 and N2 myself (no third review
  unless the fixes are large), then the gate.
UI-MOBILE-LEAGUE-AND-MENU: all four review fixes applied by the same builder (the phone job
  row is hidden below lg after confirming the bottom bar has every job; Refresh stays in
  Menu). Typecheck, eslint, 6,330 tests pass. READY for the gate; still owed my Chrome look
  at phone width on the built site.
READY: UI-SIGN-IN-CENTERED, FAAB-MISSES-TIME-SHOWN, UI-MOBILE-LEAGUE-AND-MENU.
WAITING ONLY ON: a8db9eb149129be45 applying N1 to N4 on the false bye. Then: gate, browser
  look, progress.md, commits by path (one per piece), push, deploy watch, live check.
FALSE BYE second review fixes N1 to N4 applied (1,992 tests, typecheck, eslint, idp invariant
  pass; live: 0 false byes, Najee Harris says no team, Horn week 11 a bye, 38 views equal
  HEAD). One extension by the builder: when a complete week's slate does not include the
  player's team it is always a bye (source rows name no team). ALL FIVE PIECES BUILT AND
  REVIEWED. GATE STARTED about 12:10 AM Eastern on a quiet tree.
GATE PASSED on the final tree (times in this section before here were my estimates, not
  clock readings): typecheck pass, lint pass, 17,145 tests pass and 1 todo (1,354 files),
  build pass; idp invariant passed in the false bye builder's last run.
RUNNING: a6d85204677f020be browser look at the built site (login centering, menu borders,
  league header at narrow width); a641b1d9f961cf7df writing the six progress.md entries.
COMMIT PLAN, stage by path, one commit each, owner's voice, no attribution:
  1 sign-in centered: app/login, app/reset-password, app/auth/callback/confirm (pages and
    tests), components/app-shell/centered-column.tsx, lib/page-width.ts
  2 FAAB misses time: lib/faab (5 files), components/faab/signal-list.tsx
  3 hydration watcher: instrumentation-client.ts, lib/client-errors/instrumentation.test.ts
  4 mobile league and menu: app/globals.css, components/app-shell (app-mobile-nav, nav-levels,
    section-subnav, subnav-flyout.test, nav-levels-borders.test), components/copy-link-button,
    components/league-header-actions (+test), components/league-shell/*, league-switcher
    (confirm globals.css and copy-link-button against build-UI-MOBILE-LEAGUE-AND-MENU.md)
  5 false bye: every other code file (app/api/og, app/leagues, app/tools/who-should-i-start,
    components/league-lineups, components/league-schedule, lib/league-lineups,
    lib/league-schedule, lib/start-sit, lib/nfl-opponent, lib/nfl-game-environment,
    lib/og/picture-text.test, lib/sleeper, lib/test-week-slate)
  6 docs: audit/ and progress.md
  Then push (owner approved), watch the deploy, live check, record it.
BROWSER LOOK at the built site (localhost, signed in, narrowest popup 329 px): all pass.
  Login margins 417 and 417 at 1281 px, reset 409 and 409; menu icon border transparent,
  item rules muted, section rules bright, focus ring 3 px, Escape closes; league switcher
  radius 0 and 48 px tall, buttons 48 px on one grid, section row scrolls from the column
  edge, job row hidden with the bottom bar present, no sideways scroll, Lineups shows no
  bye. Not checked: signed-out league view, matchup page, a real iPhone.
THIRD PUSH, 2026-12-26: five code commits (FAAB misses time; client error watcher; sign-in
  centered; mobile league header and menu; false bye) plus this docs commit, pushed to main
  with the owner's approval given while away. No migration in it, no database change made
  while the owner was away. Rollback target is 9838caa.
AFTER THE PUSH: watch the Vercel deploy, live check (Lineups for Jalen Hurts: real opponent,
  no bye; /login centered; menu; league header on a phone; FAAB line for Malik Willis; no new
  client error rows), append to audit/fix/reports/live-check-2026-12-26.md, small records
  commit and push.
STILL OPEN for 2026-12-27: 3.10 e, 3.13, 3.18 counts; after 20:00 UTC 3.20 Ask BEAM drops
  (DELETES tables: owner must be at the computer), 3.21 types and a small push, 3.23 live
  checks, 3.25 owner-only checks, 3.26 final records, 3.27 remove audit_backup when the owner
  says. 3.24 is marked off by the owner. Low 959 and Suggestion 246 remain, none started.
THIRD DEPLOY LIVE: 9b43ead Ready, built in 2m 53s. Rollback target 9838caa. Live check
  (section "Third deploy 9b43ead" in audit/fix/reports/live-check-2026-12-26.md): pass for
  Lineups, matchup, Who Should I Start (real opponent, no false bye, "Not played yet"), the
  league header at 304 px, the menu borders, /login centered column, and four other pages.
  NOT CHECKED: the FAAB "This does not change the suggested bid." line live (the leagues
  tried show Malik Willis as eliminated or chopped, no signals).
  TWO OPEN FINDINGS, NEITHER FIXED, START HERE NEXT SESSION:
  1. The manual FAAB view says "No weekly projections for this player right now" for Malik
     Willis although weeks 16 to 18 exist. Unverified whether old or new today. Needs a
     read-only Opus investigation, then a Sonnet fix, review, gate, commit, push.
  2. One new client error row since the deploy: React error 418 on /season/weather, the old
     site-wide family. The watcher now runs two minutes, so read that row in
     client_error_reports: it should name the element. Then reproduce on /season/weather in
     dev and fix.
  The owner is still away: no database-changing call. Nothing else pending today.

ROUND 5, 2026-12-30. NEWEST. START HERE.

Round 5 finished the items left open after the High and Medium release. Everything is built,
reviewed by Opus reviewers with their findings fixed, and the gate passed. NOTHING IS
COMMITTED OR PUSHED YET. Reports are in audit/fix/reports/ (build, review, spec and
investigate files named R5-*). One entry per piece is in progress.md (AUDIT-R5-*).

PIECES
- R5-ASK-BEAM-DROP: done. Migration 0434 applied live, copies in audit_backup, types
  regenerated. No report file.
- R5-GUIDE-QUESTION-CLEANUP: built, 1 review. If the release day is after December 30, change
  the privacy page date and lib/legal/membership-facts.test.ts together.
- R5-SEARCH-HIGHLIGHT: built, 1 review. Not viewed in a browser.
- R5-OG-LIMITS: built, 3 reviews. Needs the firewall change after the deploy.
- R5-BREAKDOWN-UNAVAILABLE: built, 1 review. It changes comparison scores: name that in the
  final report.
- R5-BRIEF: built, 2 reviews. Migration 0436 written, not applied.
- R5-SYNC (set scores, recheck of finished weeks, scores on every real sync, three week trade
  look back, mascot lines): built, 4 reviews. Migrations 0437 and 0438 written, not applied.
- R5-FAAB (manual mode after week 14; knocked-out rivals in redraft): built, 2 reviews.
- R5-RELEASE-CHECKS: read only, done (investigate-R5-MISC.md items 2 to 8): 2020 defender
  rows are expected; week 18 kickoffs still placeholders; steps 3.10 e, 3.13, 3.18 and 3.23
  reads done; React error 418 stopped.

GATE, on the final tree: typecheck pass, lint pass, 1,397 test files and 17,875 tests passed
with 1 todo, build pass, verify:idp-invariant identical in the builders' last runs.

MIGRATIONS: 0434 applied. 0435 unused (no file). 0436, 0437, 0438 written and NOT applied.

AFTER THE PUSH, in order

1. Confirm the Vercel deploy is Ready.

2. About 15 minutes later apply 0437. Count before, after and again the next day:
     select count(*) as total,
       count(*) filter (where points is distinct from
         round((metadata->>'custom_points')::numeric, 2)) as to_change,
       count(distinct league_id) as leagues
     from public.league_matchups
     where jsonb_typeof(metadata->'custom_points') = 'number';
   Before (read 2026-12-30): total 81, to_change 71, leagues 12. After and next day:
   to_change 0.

3. Then apply 0438. Count before, after and again the next day:
     select count(*) from public.league_users
     where jsonb_typeof(metadata->'metadata') = 'object'
       and exists (select 1 from jsonb_object_keys(metadata->'metadata') k
                   where starts_with(k, 'mascot_message_leg'));
   Before (read 2026-12-30): 202 rows (376 keys, 73 leagues). After and next day: 0.

4. Apply 0436, after the deploy and before Tuesday 2027-01-19, 9 AM Eastern. First:
     select md5(value #>> '{}') from beacon_settings where key = 'bd_brief_instructions';
   Expect fc30d3d3a7a2310f8cad7f1f2fbbd9a5. After applying (one row changes) the same query
   gives 1206589d394b54d3476c5de030cb0814. The migration stops and writes nothing if the
   text was edited. No types to regenerate.

5. Rebuild three stored Manager Ledgers (review3-R5-SYNC.md):
     npm run calculate:manager-ledger -- --sleeper-league-id 1312825732350607360
     npm run calculate:manager-ledger -- --sleeper-league-id 1388744681331892224
     npm run calculate:manager-ledger -- --sleeper-league-id 1389737265726525440

6. Vercel firewall, through Claude in Chrome (project ffbeacon, Firewall, Rules). Edit the
   custom rule "Allow share images". Change only the Request Path expression (Matches
   expression); keep the Bypass action, any other condition and its place at the end of the
   custom rules. The value, one line:
^/api/og/(faab|start-sit|join|trade/[^/]+|breakdown/[^/]+/[^/]+|brief/[^/]+|relay/[^/]+|player/[^/]+|rankings/[^/]+|signal-check/[^/]+|manager-pulse/[^/]+|guide/[^/]+|page/[^/]+|waiver-wire/[^/]+|league/[0-9]+|team/[0-9]+/[0-9]+|matchup/[0-9]+/[0-9]+/[0-9]+(/share)?|war/[0-9]+|decisions/[0-9]+|power-pulse/[0-9]+|leaderboards/[0-9]+(/[^/]+)?|blueprint/[0-9]+/[0-9]+(/share)?)$
   Then: curl one picture of each new family gets 200, a page still gets 429, and paste a
   home page, guide, article and player link into Discord and X. For a few days look for 429
   on /api/og in the Vercel log. This finishes the "Picture routes with no request limit"
   list in build-M-SEO-04-1.md.

7. Live checks: search suggestion highlight (both editions), a manual FAAB bid (week counts,
   no false "No weekly projections" sentence), a comparison with a player on IR, a league
   Sync, a league with a commissioner score (the note shows), the privacy page text.

STILL OPEN
- The audit_backup copies still exist, including the Ask BEAM copies that hold members'
  questions. Remove them with "drop schema audit_backup cascade" (runbook step 3.27) once the
  live site check passes.
- 2027-01-05 after 13:15 UTC (and January 6 if needed), week 18 kickoffs:
     select to_char(kickoff_at at time zone 'America/New_York','Dy YYYY-MM-DD HH24:MI') et,
       count(*) from nfl_game_odds
     where season=2026 and season_type='regular' and week=18 group by 1 order by 1;
  No 00:00 row may remain by January 8. If one does, run npm run sync:odds and read again.
- 2027-01-19: the week 19 edition has game cards and no projection section.
- 2027-02-15 after 09:00 UTC, Super Bowl stats (spec-R5-BRIEF.md):
     select count(*) from player_stats
     where season = 2026 and season_type = 'post' and week = 4;
  Expect about 150. If 0, run before Tuesday 9 AM Eastern:
     npm run sync:stats -- --season 2026 --season-type post --week 4
  Also confirm nfl_game_odds has a season 2026 post week 4 row.
- The 15 Stripe test mode cases (before 2027-02-01) and the other owner-only checks are
  treated as done, by the owner's instruction of 2026-12-30.
- Low 959 and Suggestion 246 remain, none started, in 109 batches.

ROUND 5 CLOSING NOTES, 2026-12-30 (these override the section above where they differ)
- Browser pass on a local production build: audit/fix/reports/browser-R5.md. Two findings fixed
  after it: the Free Agent Finder suggestion list had no background (bg-ground added in
  components/free-agent-finder-panel.tsx), and /guides/how-ff-beacon-works overflowed 10 px at
  375 px (the two inline code names now wrap). Not checked in the browser: a league FAAB bid,
  the Long Shot search box inside a round.
- Final gate on the final tree after those fixes: typecheck pass, lint pass, 1,397 test files
  and 17,875 tests passed with 1 todo, build pass.
- Runbook step 3.27 DONE with the owner instruction of this day: the audit_backup schema held
  exactly the eleven expected tables and was dropped (drop schema audit_backup cascade); 0 left.
  The Ask BEAM data and the release copies are gone for good. STILL OPEN no longer lists it.
- Noticed, not changed: Signal Guide entries on the how it works page are stale (they say one
  guide is live and the glossary has 107 terms; the site has 13 guides and 113 terms). Stored
  content, editable in admin.
- NOTHING IS COMMITTED OR PUSHED. Waiting for the owner to say commit and push. Then follow
  AFTER THE PUSH in the section above.

ROUND 5 RELEASED, 2026-12-30. NEWEST.
- Nine commits pushed to main, 813bdea6 to 47f3b16b (Ask BEAM drop; guide question cleanup;
  search highlight; Brief; who should I start; FAAB; share pictures; league sync; records).
  Vercel deployment of 47f3b16 Ready, built in 3m 6s. Rollback target is d13f8598.
- AFTER THE PUSH, all done:
  0437 applied: commissioner overrides 81 rows in 12 leagues, to_change 71 before, 0 after.
  0438 applied: mascot line rows 202 before, 0 after.
  0436 applied: stored Brief instructions md5 fc30d3d3 before, 1206589d after (the expected text).
  npm run calculate:manager-ledger run for leagues 1312825732350607360, 1388744681331892224 and
  1389737265726525440: scored 1, failed 0 each.
  Vercel firewall rule Allow share images: only the path value changed, published, verified
  after a reload. Old value saved in audit/fix/reports/live-check-R5.md under Rule before.
- Live check (audit/fix/reports/live-check-R5.md): all seven items pass. FAAB with no league:
  Jefferson 18, Aubrey 6, no false no projections line. Picture routes answer 200 image/png.
  Not checked: links pasted into Discord and X.
- NEXT DAY: count 0437 to_change and 0438 rows again, both must still be 0 (queries in the
  migration files). 2027-01-05: week 18 kickoff times stored. 2027-02-15: Super Bowl stats
  stored (spec-R5-BRIEF.md).
- Low 959 and Suggestion 246 remain, none started, 109 batches.

LOW AND SUGGESTION WAVES, 2026-12-30. NEWEST. START HERE.

The owner said to start the Low and Suggestion items on 2026-12-30, in waves, with a stop
and a report after each wave. Each wave: Sonnet builders (Opus for the complex money and
sync units), one Opus review per unit, a Sonnet fix builder for the findings the
orchestrator approves, then one full gate, commits by area, NO PUSH, report, stop.
Common instructions for every agent: audit/fix/LOW-COMMON.md. No migration is applied
during a wave: files are written unapplied and listed here as release steps.

WAVES (batch ids are in audit/fix/batches.json, tier L)
- Wave 1, 29 batches, 136 issues: L-WF01 to L-WF14, L-DATA-01 to 08, L-PRIV-01 and 02,
  L-SEO-01 to 04, L-DEPS-01. Money, sign-in, workflows, data, privacy, search, packages.
- Wave 2, 25 batches, 306 issues: L-Z01 to L-Z07 (account, admin, membership and orders,
  league pages and models, Manager Pulse).
- Wave 3, 30 batches, 301 issues: L-Z08 to L-Z14 (trade tools, drafts, FAAB and lineups,
  rankings and players, Brief and guides, games, database).
- Wave 4, 25 batches, 471 issues: L-COPY-01 to 09 (wording). Last, so it lands on final code.
- Wave 5: independent review of the whole set, final gate, release steps, and the test
  data deletions with the owner at the computer (audit/TEST-DATA-TO-DELETE.md).

WAVE 1 UNITS (report names build-<unit>.md and review-<unit>.md) and migration numbers
  L1-ORDERS-CHECKOUT = L-WF01-1 + L-WF03-1 + L-DATA-08-1 (0439, 0440); L-WF02-1 (0441);
  L-WF07-1 (0442); L-WF08-1 (0443); L1-PRIVACY = L-PRIV-01-1 + L-PRIV-02-1 (0444);
  L-WF04-1 (0445, after L1-ORDERS-CHECKOUT); L-WF09-1 (0446, 0447, after L-DATA-06-1);
  L-WF11-1 (0448); L-WF12-1 (0449); L-WF14-1 (0450); L-DATA-07-1 (0451 to 0453);
  L1-DATA-02-03 = L-DATA-02-1 + L-DATA-03-1; L1-DATA-04-05 = L-DATA-04-1 + L-DATA-05-1;
  L-SEO-03-1 after L-SEO-01-1 and L-SEO-02-1; L-SEO-04-1 after L-SEO-01-1; L-DEPS-01-1
  last and alone; every other batch is its own unit.
WAVE 1 STATUS: done, see LOW WAVE 1 DONE below.

LOW WAVE 1 DONE, 2026-12-30. NEWEST. START HERE.

All 29 wave 1 batches (136 issues) are built, each reviewed by an Opus reviewer, the
approved findings fixed by a fresh builder (two units had a second review: L-WF02-1 and
L1-DATA-04-05). Gate on the final tree: typecheck pass, lint pass, 1,443 test files and
18,454 tests passed with 1 todo, build pass. Committed by area on main. UPDATE: all ten
migrations were applied and main was pushed on 2026-12-30 (see the sections at the end). Reports: audit/fix/reports/build-*, review-* and
review2-* for each unit id listed in the wave plan above, and browser-L1.md. One entry per
unit in progress.md (AUDIT-L1-*). STOPPED for the owner to review before wave 2.

RELEASE STEPS FOR WAVE 1 (when the owner says push). Each build report has the detail.
Before the deploy, in this order, then regenerate lib/database.types.ts:
- 0447_signal_scout_complete_round.sql. REQUIRED FIRST: without it no Signal Scout round can
  end (500, nothing saved). Tested live in one rolled-back call, all cases matched.
- 0442_account_suspension_log.sql (0 suspended accounts today, backfill adds no rows).
- 0443_league_sync_release_by_claim.sql (code falls back to the old release without it).
- 0449_brief_edition_pre_backfill_payload.sql (moves 3 rows; no backfill redo in between).
- 0450_move_source.sql (source up and down buttons error without it; press each once after).
Before or after the deploy:
- 0439_one_open_review_order_per_subject.sql: run the duplicate query in its header first,
  expect no rows (0 open orders on 2026-12-30).
- 0446_signal_scout_stats_hide_admin_columns.sql, then check grants.
- 0451 normally. 0452: first run its two CREATE INDEX CONCURRENTLY statements by hand, one
  per call, outside a transaction, 02:00 to 05:00 UTC, check indisvalid, then apply the
  file. 0453 last, whole, in one call so its 3 second lock timeout holds.
Unused numbers, no file: 0440, 0441, 0444, 0445, 0448.
On the release day:
- Set the real release date together in lib/legal/policy-notice.ts, app/privacy/page.tsx,
  app/terms/page.tsx and lib/legal/membership-facts.test.ts (they say December 30, 2026).
After the deploy:
- Stripe: add checkout.session.async_payment_failed to the donation webhook endpoint and
  refund.failed to the orders webhook endpoint.
- Supabase Auth: turn on the Password changed and Sign-in method linked emails (templates in
  data/auth-email-templates); confirm /auth/callback?flow=email_change is an allowed
  redirect.
- Google Analytics: Admin, Data streams, web stream, Redact data, add query key next.
- Optional rebuild: npm run calculate:defense-splits (#488). The first nightly visitor hash
  cleanup blanks 25 of 30 round hashes and deletes 1,117 of 1,261 sync rows, as intended.
- Before the FF Beacon projection engine is ever switched on: the #492 backfill statement in
  build-L1-DATA-02-03.md, run immediately before the switch, then its count must be 0.
- Live check: click both email change links on a test account; a Signal Scout round to the
  end; a league Sync all; /players; the policy notice; paste links into Discord and X.

WAITING ON THE OWNER (wave 1)
- Search descriptions and titles (#1144, #1145): 29 proposed texts, unshipped, in
  build-L-SEO-02-1.md under OWNER TEXT, final after review.
- #1312: a dispute on the second of two payments now emails the owner and keeps the paid
  twice flag until a full refund or the button. Safe default, built; owner may change it.
- 15 locked draft reviews carry a note with a June 13 date over later pick prices (#495):
  correcting them needs a targeted script and the owner OK.
- Would You Rather: chopped trades have no Discord channel set, so they post to the dynasty
  channel; the first redraft trade picked will post to the redraft channel.
- Policy wording: the promise to announce changes no longer promises advance notice.
- Guest votes are left as they are when a guest signs in (#1333 half skipped on purpose).
- Membership edge left as it is: an admin stop that failed is retried even after the member
  turns the renewal back on (the same reason marks a membership the admin took away).
- Public trade share links survive account deletion (noted by the L-WF11-1 builder).
- Major package upgrades (#1353) are a later step, one at a time with a live check.

NOTED FOR LATER WAVES
- #501 (Brief logs 90 days, finished jobs and counters 30 days) is in batch L-Z14-1-1, wave
  3, not built yet: 7,696 Brief jobs, 14,222 logs and 1,365 league jobs are past the limit.
- board-pulse-panel.tsx omits the 5 percent floor in its full 30 days line; rankings FAQ
  question 3 calls Value a market figure though hand adjustments are part of it.
- Scratch scripts: builders must put their unit id in the file name (LOW-COMMON.md).

NEXT: wave 2 (L-Z01 to L-Z07, 25 batches, 306 issues) when the owner says go.

BROWSER CHECK, 2026-12-30 (after the 13 wave 1 commits): report in
audit/fix/reports/browser-L1.md. 10 of 12 items passed; the 2 fails and 3 accessibility
notes were fixed in one more commit and the gate rerun (1,444 files, 18,456 tests, build).
Those five fixes were not rechecked in a browser and have no Opus review: recheck the home
headline on a first visit, a player page at 360 px, and the donate dialog on a phone.

WAVE 1 MIGRATIONS APPLIED, 2026-12-30

- 0449 count taken BEFORE applying: 3 articles carry metadata.pre_backfill_payload, and all 3
  have a brief_editions row to receive the copy.
- Applied to the live project 02:55 to 02:57 UTC on 2026-12-31 (evening of 2026-12-30
  Eastern), BEFORE the code push. All 10 applied, none skipped, none failed. The names in
  the live migration list have no number prefix.
- 0447 applied. complete_signal_scout_round: execute for service_role only.
- 0442 applied. RLS on, one service_role policy. In a rolled-back test anon and
  authenticated were refused on read and delete; service_role worked. Backfill added 0 rows.
  set_account_suspension: execute for service_role only.
- 0443 applied. try_claim_league_sync and release_league_sync_claim: execute for
  service_role only. The old release_league_sync stays until a later migration drops it.
- 0449 applied. After: 0 articles carry the key, 3 editions hold a copy with a draft. 3 moved.
- 0450 applied. move_source: execute for service_role only. Not called yet: press the source
  up and down buttons once each after the deploy.
- 0439 applied. The duplicate query returned no rows first. Both unique indexes valid.
- 0446 applied. anon, authenticated and public hold no table grant; authenticated reads 18
  columns and not hidden_reason, hidden_at or hidden_by; service_role keeps all.
- 0451 applied. Index valid.
- 0452 applied. Both indexes built CONCURRENTLY by hand first, indisvalid true for both,
  then the file.
- 0453 applied at the first attempt, no lock timeout. The three indexes are gone.
- lib/database.types.ts regenerated, npx tsc --noEmit clean. Not committed when written.
- Security advisor: nothing about the new objects.

WAVE 1 PUSHED, 2026-12-30 (evening, Eastern). All ten migrations applied first, types
regenerated, main pushed. Still to do after the deploy: the Stripe, Supabase Auth and Google
Analytics dashboard steps and the live check listed under RELEASE STEPS FOR WAVE 1 above.
Results are appended below when done.

WAVE 1 POST-DEPLOY, 2026-12-30

- Step 0, deploy: done. https://ffbeacon.com/players answered 200 in the browser. curl got 429
  on that path (200 on robots.txt), so curl cannot be used to check it.
- Step 1, Stripe live webhooks: done. Orders endpoint: refund.failed added, 14 to 15 events.
  Donation endpoint: checkout.session.async_payment_failed added, 2 to 3 events. Both lists
  read back after saving. No endpoint or secret touched otherwise.
- Step 2, Supabase Auth: done. Password changed and Sign-in method linked switched on. Subjects
  and bodies already matched data/auth-email-templates (checked by hash), so nothing pasted.
  The redirect list already has https://ffbeacon.com/**, so nothing added.
- Step 3, Google Analytics web stream, Redact data: done. Redaction was on with 9 keys; next
  added (10) and saved.
- Step 4, admin sources: done. KTC moved up, then down. No error; order after a reload is
  FF Beacon, KTC, FantasyCalc, DynastyProcess, as before.
- Step 5, live check: done, no failures.
  a. /players: one h1, player link opens the player page; at 360 px no sideways scroll
     (scrollWidth equals clientWidth, 345).
  b. Footer Players link is 44 px tall; the search field is named.
  c. /privacy and /terms: Effective December 30, 2026, policy notice with Dismiss.
  d. Donate at about 360 px (opened from the phone menu): Escape closes the form, focus
     returns to the Donate button, the menu stays open. Escape was a scripted key event at
     that width; a real Escape at desktop width also returned focus to the button. Nothing
     submitted.
  e. Signal Scout and Would You Rather load without an error. Not played.
  f. /tools/league-pulse loads; it has no Sync all button. Pressed once on
     /my-beacon/sleeper-leagues instead: "34 leagues are queued. They sync a few at a time and
     you do not need to stay on this page." Minutes later the progress was gone and the button
     showed the next run time, with no failure message.
  g. /plus robots: max-video-preview:-1, max-image-preview:large, max-snippet:-1 (no noindex).
     Purchase buttons are showing, so memberships are on sale and indexing is expected.
  h. No console errors on the home page or a player page.
- Still open: the email change link check on a test account, a Signal Scout round to the end,
  and pasting links into Discord and X.
