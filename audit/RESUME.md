Audit resume notes

Purpose: if the session stops (usage limit, crash, restart), pick the audit up from here.
Never start again from the beginning. The owner's prompt is Downloads/codebase-audit.txt.

Where things are

- Recon and baseline: audit/recon/ (baseline.md, the five inventories, zones/ file lists)
- Raw findings, one file per reviewer: audit/findings-raw/
- Verifier verdicts, one file per verifier: audit/verify/
- Test data that must be deleted at the very end with the owner present: audit/TEST-DATA-TO-DELETE.md
- Final outputs still to build: audit/FINDINGS.md and audit/report.html

Owner decisions (2026-12-24)

- Swarm size: compromise. Two reviewers per code piece; one reviewer per category on money (Z03),
  platform and login (Z01) and database (Z14).
- Admin pages: code review plus accessibility at 1440 and 390 px. No six-width visual pass.
- Browser testing on the live site, https://ffbeacon.com.
- All 16 live test actions approved, including the Long Shot page load.
- No test item is deleted until the very end.
- If a session limit hits, resume automatically where the work left off.

Runs

1. Code passes and write-flow traces (Phase 1 and 2)
   - Workflow run id: wf_54a5fbb1-389
   - Script: C:\Users\mjwal\.claude\projects\C--Users-mjwal-OneDrive-Desktop-ffbeacon\9d2e59fe-b0fe-48a4-99b0-8ac3f267a91c\workflows\scripts\ffbeacon-code-audit-wf_54a5fbb1-389.js
   - Status: started 2026-12-24. 41 pieces plus 14 write-flow traces, each followed by verifiers.
   - Done when: every piece has its findings-raw files and its verify files.

2. Desk passes: microcopy, SEO, data accuracy, privacy, dependencies (Phase 1 and 2)
   - Workflow run id: wf_ebb4dca8-456
   - Script: C:\Users\mjwal\.claude\projects\C--Users-mjwal-OneDrive-Desktop-ffbeacon\9d2e59fe-b0fe-48a4-99b0-8ac3f267a91c\workflows\scripts\ffbeacon-desk-audit-wf_ebb4dca8-456.js
   - Status: FINISHED 2026-12-24. All 24 reviewers and 24 verifiers done, none failed.
     644 raw findings (528 of them microcopy). Do not rerun.

2b. Phase 3 duplicate merge helper
   - Workflow run id: wf_62c0c337-911
   - Script: C:\Users\mjwal\.claude\projects\C--Users-mjwal-OneDrive-Desktop-ffbeacon\9d2e59fe-b0fe-48a4-99b0-8ac3f267a91c\workflows\scripts\ffbeacon-merge-duplicates-wf_62c0c337-911.js
   - Status: started 2026-12-24 late evening. 15 agents write audit/recon/clusters/<group>.json.
   - Inputs already built by scripts in the session scratchpad: audit/recon/all-findings.json
     (2,077 parsed findings with verdicts and final severity) and audit/recon/digests/.
   - Run 1 note: all 116 raw files and all first verifiers are done. Only the second verifiers
     for Z14-1 and Z14-2 were outstanding when the limit hit; the run picked itself up again.
   - Next: when clusters exist, merge duplicates, assign permanent numbers, write
     audit/FINDINGS.md, then build audit/report.html.

3. Browser passes: accessibility, visual, approved live tests, signed-out pass
   - Status: NOT STARTED. Auto mode blocked the launch (reason given: unauthorized access).
     Waiting for the owner to allow it. Do not attempt it another way.

Current state (2026-12-24, late evening)

- Runs 1, 2 and 2b are FINISHED. Do not rerun any of them.
- Phase 3 done: audit/FINDINGS.md and audit/findings.json hold 1,612 numbered issues
  (37 High, 326 Medium, 989 Low, 260 Suggestion, no Critical). Numbers are permanent:
  audit/tools/consolidate.js keeps existing numbers and gives new issues the next ones.
- Phase 4 done: audit/report.html, also created as a private artifact at
  https://claude.ai/artifact/KtmBfy6stq4iyNhMXF2f9T (slug 98fea852-4ab3-4931-9b62-cd2c7c5fd10a).
- The hourly watchdog was deleted when the report was delivered.
- WAITING ON THE OWNER for two things:
  1. Decisions exported from the report. Phase 5 starts only from those.
  2. Permission for the browser passes (run 3), and whether signed-out pages are checked
     without the browser or with the cookie step. Browser findings become a second batch:
     run parse-findings.js, make-digests.js, consolidate.js, build-report.js from audit/tools
     in that order, then republish the artifact with its slug and latest version.
- Before anything is finalized: delete the items in audit/TEST-DATA-TO-DELETE.md with the
  owner present. It is empty so far because no live test has run.

Pause log

- 2026-12-24: the owner paused runs 1 and 2 at 97 percent of the session limit. Both were
  stopped part way. Finished reviewers kept their files in audit/findings-raw and audit/verify.
- 2026-12-24, after the limit reset: runs 1 and 2 resumed from their run ids.

Watchdog

- An hourly job in the Claude session (cron "17 * * * *") that reads this file. If a run stopped
  before finishing, it resumes it from its run id. If a run is still going, it does nothing.
  If everything is finished, it carries on with Phase 3 and Phase 4, then deletes itself.
- It lives only inside the Claude session. If Claude Code is closed, it is gone: open the
  project and say "resume the audit".
- It never starts the browser passes without the owner's go-ahead.

How to resume a workflow

- Same session: Workflow with scriptPath and resumeFromRunId from above. Finished agents come
  back from cache; only unfinished ones run again.
- New session (run ids no longer resume): do not rerun finished work. List audit/findings-raw
  and audit/verify, work out which reviewer ids are missing, and launch only those, using the
  saved script as the source of the briefs.

After all three runs: Phase 3 (merge duplicates, number issues, write audit/FINDINGS.md), then
Phase 4 (audit/report.html, publish as an artifact), then stop and wait for the owner.
