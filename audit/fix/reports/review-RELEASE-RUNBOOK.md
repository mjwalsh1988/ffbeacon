# Review of audit/fix/RELEASE-RUNBOOK.md

Reviewed 2026-12-26, about 1 to 2 PM Eastern, against the migration files, HEAD (107 commits
ahead), origin/main (b9b04002) and the live database. Nothing was written to the database.

VERDICT: safe after these corrections. No migration in 1.4 to 1.23 breaks the code that is live
now, and no migration placed after the deploy breaks the new code while it waits. Fix M1 to M4
in the runbook before the step each one names. Phase 1 up to 1.22 can start as written if L1
is followed.

High 0, medium 4, low 8.

## Medium

M1. Step 3.8 (0409) has a deadline the runbook does not give: before Tuesday 2026-12-29 10:00 UTC.
  Failure: that night's derived job rebuilds the roster rates, then saves the week 17 waiver
  boards from them. The first save is permanent (lib/waiver-wire/save-boards.ts: "the first save
  wins"). If 0409 is not applied by then, the old function builds the rates from every stored
  league, most of them stale, and week 17 keeps those percentages for good.
  Correction: in 3.8 and in HOURS TO AVOID, write "0409 must be applied before 2026-12-29 10:00
  UTC. If c cannot be run in time, a and b are enough, because the job rebuilds the rates itself."

M2. Step 2.6 (rollback) leaves out the Relay prompt.
  Failure: after 3.5 a, a rollback puts back code whose answer schema allows only the twelve old
  words (origin/main lib/relays/extract.ts line 61), with a prompt that describes the new ones.
  Every new Relay is pushed toward the nearest wrong status. The header of 0431 warns of this.
  Correction: add to 2.6, "If 0431 is applied, put back the prompt text saved in 3.5 a (admin, or
  an update of beacon_settings key bd_relay_extract_prompt) before the rollback." Also add: after
  an Instant Rollback, Vercel stops giving new pushes the live domain until the rollback is
  undone or a deployment is promoted, so check that before the next push. (That Vercel behavior
  is from general knowledge, not checked in the dashboard.)

M3. Steps 3.9, 3.15 and 3.20 change or delete data with no saved copy.
  - 3.15 overwrites payload and roster_ids on 2,360 league_activity rows. If the result is wrong,
    the old values are gone.
  - 3.9 overwrites ai_result on two news posts, a slug, a tag and a team link.
  - 3.20 drops four tables (83 questions, 74 aliases, 1 settings row) and 9 guide entries.
  Correction: before each one, save the rows. For 3.15 the set is too large to copy by hand, so
  use a schema the site's API does not expose:

    create schema if not exists audit_backup;
    revoke all on schema audit_backup from public, anon, authenticated;
    create table audit_backup.league_activity_results as
      select id, roster_ids, payload from public.league_activity where kind = 'matchup_result';

  Undo: update public.league_activity a set payload = b.payload, roster_ids = b.roster_ids
  from audit_backup.league_activity_results b where a.id = b.id;
  For 3.9 and 3.20, save the select results to a file outside the repo, or copy the rows into the
  same schema. The four Ask BEAM tables, guide_entries for that page and the guide_pages row all
  need it. These are extra tables on the live database, so say so in the final report and drop
  the schema once the owner is satisfied.

M4. Step 1.23 e gives an expectation that the query in step a cannot show.
  Failure: the query counts every scoring type. The 1,283 is PPR alone, and each of those players
  also loses a half PPR and a standard row. The table falls by about 3,820, not 1,283, and an
  orchestrator following the text could stop the release over a correct result.
  Correction: "Expect the total to go from 26,128 to about 22,300: about 1,283 rows fewer in each
  of PPR, half PPR and standard, and about 23 more defender rows (2 in 2020, 20 in 2025, 1 in
  2026). The 464, 938 and 288 are defender rows whose figures change, not a change in count."
  Measured today: 1,282 player seasons with no game played; defender rows 6,982 to 7,005.

## Low

L1. Steps 1.15, 1.19, 3.11 d, 3.20 a and 3.20 e put two selects in one block. The SQL tool returns
  only the last result (seen today), so the first check is silently lost. In 3.20 a that hides the
  counts. Correction: add to the rules, "Send each select in its own call."

L2. Step 1.13 checks three pages in Chrome, but a cached page can load without reading the table.
  Correction: also run
    begin; set local role anon; select id, value, formula_offset, captured_at from public.player_value_history limit 1; rollback;
    begin; set local role anon; select id, season, round, pick_position, value from public.draft_pick_values limit 1; rollback;
  Both must return a row.

L3. Step 2.3 uses curl. In PowerShell 5.1 curl is another command and these flags fail; in Git Bash
  NUL creates a file named NUL and makes the tree dirty. Correction: curl.exe in PowerShell, or Git
  Bash with /dev/null.

L4. Steps 1.1 and Q10 are out of date. Terms, privacy and the test all say 2026-12-26 at HEAD.
  Only the midnight rule still matters: if the push is on December 27 Eastern, change all three.

L5. Step 3.10 should be done before the first 09:00 UTC stats job on the new code, or after it.
  Until the finished seasons are saved, that job reads every season and saves them as well, and
  the finishes rebuild in it is slower with 0410 (24 to 66 seconds). It takes 123 to 136 seconds
  now and is stopped at 300. It should fit, but this was not measured. Correction: prefer
  running 3.10 the same day as the push.

L6. Step 2.2 says the old 09:00 job "rewrites the finishes". With 0410 applied it uses the new
  function, so the finishes stay right. Only the current defender season goes back to the old
  rule. Repeating 1.23 d is enough; c is harmless.

L7. Step 3.20 says "last database change" and "only after the new code has run a day", but 3.22
  comes after it and also writes. Correction: do 3.22 before 3.20, or drop "last". Do 3.21 after
  3.20, as 3.21 already says.

L8. Step 3.5 b: today's dry run gives 1,607 with a badge and 1,140 to change (the runbook has 1,606
  and 1,139). 14 are from the hand list and there is no NOT FOUND line. The stop at 1,250 is fine.

## 1. Before the deploy, with the live code

No migration in phase 1 breaks the live site.
- 0410: same signatures and grants. A player who never played loses a finish.
- 0411, 0412, 0413, 0414, 0424, 0428, 0429: new objects or nullable or defaulted columns. The
  only NOT NULL column, refunded_cents, has a default.
- 0415, 0419: new functions. The live code still inserts boards itself, which 0419 allows up to
  25. The most anyone has is 3. No memberLimit is stored, so the 25 default applies.
- 0417: same signature; the live code never sends "paused".
- 0418: every existing account gets the same answer. The check query runs now and returns true.
- 0421: every read of the two tables at origin/main was listed. The only one that reads metadata is
  the admin rankings page, through the service role. The visitor reads name allowed columns only.
- 0422: dropped and recreated in one transaction. Live calls use names and arguments that match.
- 0425, 0430: wider or nullable. No stored Relay breaks the new constraint.
- 0427: the index does not exist under that name. Building it blocks writes for a few seconds.

## 2. After the deploy, before each migration

- 0409: lib/waiver-wire/load.ts reads every column, so the missing one means "no window". See M1.
- 0420, 0423, 0426: they only tighten. The new code does not need them.
- 0431: the old prompt keeps giving old words, which the new code accepts.
- 0411's empty figure: lib/projections/shown-availability.ts falls back to the old one.
No page or job errors or shows a false empty answer in that window. None has to move earlier.

## 3. Order

Matches the handoff: 0413 before 0418; 0415 and 0416 before 0419; 0420 after the deploy; 0424, 0425
and 0430 before it; 0426 after the avatar script; 0428 and 0429 before the regrade; 0430 before
0431. None is out of order.

## 4. Statements that delete or rewrite rows

- 0425 and 3.6: counted, only fills empty values.
- 1.23: counted. Rebuilt from player_stats, so recoverable by running it again.
- 3.5: the script saves the old values. Copy that file out of the temp folder, as written.
- 3.8, 3.10: counted, rebuilt from stored data.
- 3.11: the old picture is removed after the new one reads back. Not reversible, by design.
- 3.12, 3.13: counted, not reversible, by design (personal data). No copy should be kept.
- 3.14: one row. 3.16: frozen_at is written down first. 3.19: one row, reversible.
- 3.18: not reversible, by design.
- 3.9, 3.15, 3.20: see M3.

## 5. Hours

The listed times match vercel.json. Not listed and harmless to these steps: 10:45 community
rankings, 11:00 market sync, 13:00 to 15:00 reference and draft value jobs, 17:00 Long Shot, and
the jobs that run every minute to every hour.
If a job fires mid phase: during 1.17 a projection sync waits or fails and runs again next time;
during 1.23 the finishes rebuild is one transaction, so readers see the old rows until it ends;
during 3.10 two regrades would each delete rows without their own stamp, so keep the hours given.

The 2026-12-29 10:00 UTC claim is true. Boards are saved only in the 24 hours before the Wednesday
the claims run. Week 17 starts 2027-01-01 01:15 UTC (Thursday evening Eastern), so that window is
Tuesday 05:00 UTC to Wednesday 05:00 UTC, and the 10:00 job on Tuesday is the only one inside it.
Miss it and the week 17 page never has a saved copy. Nothing else breaks.

## 6. Checks run today

All of these ran and gave the runbook's figures: 1.3 (26,128; 2,794; 21,412; 3; 0; 3), 1.16 (1),
3.9 (1, 1, 1; the fourth needs 0424), 3.11 c (0), 3.13 (2,299; 71; 2,425; 107), 3.14 (1), 3.15
(2,360, all with two sides and no lost keys), 3.16 a, 3.17 a (11), 3.18 (204 and 196), 3.19
(pending), 3.20 a and b (83, 0, 74, 1, 9, 0), 3.22 (1, false), 3.23 (0 and 0), and the 1.11 check.
0431's two anchors are in the live prompt. In 1.3, 2,293 badges counts "none" too, so it does not
match the 1,607 in 3.5. The two posts in 3.9 have the objects its block edits, and the team ids
are the Cowboys and the Packers. The roster rate rebuild would give about 1,649 rows and a 21 day
window today (384 leagues, 214 not dynasty).
Wrong expectation: 1.23 e only (M4).

## 7. Scripts

All exist and read NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY from .env.local.
- fix-relay-status-badges.ts and backfill-avatar-strip.ts: dry run by default. Both dry runs ran.
- backfill-league-final-capture.ts writes by default; --dry-run is needed, as the runbook has it.
  Today it lists 1257441286533693440. Once frozen_at is cleared the 2024 league sorts first, so
  --limit 1 takes only that one.
- calculate:finishes, calculate:idp-seasons, calculate:roster-rates and
  calculate:projection-accuracy write at once, with no dry run. The runbook does not claim one.
- donate:receipts sends unless --dry is passed. npm passes it through in PowerShell here.
- The 3.4 one-liner loads and finds its function. It was not called.
- No script repairs the 11 draft snapshots. Confirmed.

## 8. Anything missing

- Environment: the only new name at HEAD is BRIEF_CACHE_SITE_URL, used by a local script, with a
  default. Vercel needs nothing new. What is set in Vercel was not checked.
- vercel.json is unchanged. No new cron.
- Stripe: the 14 events in 3.2 match the list in app/api/orders/webhook/route.ts. The donation
  endpoint is unchanged. No new Resend requirement.
- Dependencies: next 15.5.31, sharp 0.35.6, zod 4.6.7. The lock file holds the Linux builds of
  next and sharp that Vercel needs.

## 9. The 15 questions

Q1 right. Q2 right, see L5. Q3 right, but add the deadline in M1. Q4 right; the expressions were read, not tested in Vercel. Q5 right.
Q6 right. Q7 right. Q8 right: the approved text leaves the article question to the owner. Q9 right.
Q10 done, see L4. Q11 right. Q12 right. Q13 right. Q14: both medium findings and low 5 of that
review are fixed at HEAD. Low 7 (the "Check back in December" line) is still there and does not
block the push. The other lows were not traced. Q15 right.

## Not checked

Vercel, Stripe and Supabase dashboards; the firewall expressions against live traffic; the gate;
the build on Vercel; any migration by test run; the per season figures in 3.10 c.
