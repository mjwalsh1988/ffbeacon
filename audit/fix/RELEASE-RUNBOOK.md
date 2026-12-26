RELEASE RUNBOOK

Written 2026-12-26 from audit/HANDOFF.md, migrations 0409 to 0431, the build and review
reports and read-only checks of the live database. Corrected the same day after review.
Tree now: main at fa7f500f, 107 commits ahead of origin/main (b9b04002).
DONE SO FAR: 1.1 and 1.3. NEXT: 1.2, then 1.4.

CHANGES AFTER REVIEW (review-RELEASE-RUNBOOK.md: safe after corrections)

- Every SQL check is now one call, because the SQL tool returns only the last result.
- 1.23: the finishes total falls to about 22,300, not by 1,283.
- 2.6: a rollback also puts the Relay prompt back, and mentions promoting deployments.
- 3.0 (new) makes a private place for copies. 3.5, 3.9, 3.15 and 3.20 copy their rows there
  first, with an undo. 3.27 (new) removes the copies.
- 3.8: 0409 has a deadline, 2026-12-29 10:00 UTC.
- 1.13: two reads as a visitor added. 2.3: the right curl for each shell. 2.2: which rebuild to
  repeat. 3.5: today's dry run totals. 3.10: run it the day of the push.
- The optional prompt sentence moved from 3.22 to 3.19a, before the Ask BEAM removal. There
  is no step 3.22 now. All other numbers are unchanged.
- 1.1, 1.3 and Q10 are done. Q8 and Q9 wait for the owner.

OPEN QUESTIONS FOR THE ORCHESTRATOR

Q1. Starting point. The handoff says origin/main is b689c384. It is b9b04002, checked with
    git ls-remote. b689c384 is unpushed. Reading: the push is 107 commits plus the ones made
    in phase 1. The handoff now says so under RELEASE START STATE.
Q2. When to regrade projection accuracy. build-M-DATA-03-1 says before the push, the newer
    build-M-Z11-2-2 and your task say after. Reading: after (step 3.10).
Q3. 0409 is described both as apply-any-time and as an at-push step. Reading: after the
    deploy, because its rebuild changes live percentages the old page describes differently.
Q4. The two firewall reports each replace the same rule, with different path lists.
    Reading: one combined expression, sitemaps included (step 3.3).
Q5. "All seven paths answer 200" cannot be true right after the push. Only /ads.txt and
    /robots.txt pass today. The other five answer 429 until step 3.3. Test all seven there.
Q6. The 11 draft snapshots: no repair script exists. It must be written, reviewed and
    tested first (step 3.17). It does not block the push.
Q7. The bracket repair needs frozen_at cleared on one league first, because the script skips
    frozen leagues. One other past league (1257441286533693440, season 2025, "incomplete:
    matchups") is unfrozen too. --limit 1 takes only ours. Reading: use --limit 1.
Q8. WAITS FOR THE OWNER. Correction row 406671d0: the owner's approved recommendation was "you decide whether the
    article needs a correction, then close". The report about Davis Allen was withdrawn
    because its source post was deleted. Reading: ask the owner that one question, then
    close with status approved (step 3.19).
Q9. WAITS FOR THE OWNER. The 15 Stripe test mode cases are headed "before release" and were never run. They need
    a Stripe test clock. Reading: tell the owner before the push. If they do not want to
    wait, list them as unverified in the final report.
Q10. DONE. The terms date is December 26, 2026 (commit fa7f500f), the same as the privacy page
    and the test. If the push slips past midnight Eastern, redo step 1.1.
Q11. The schema changes again after the deploy (0409 adds a column, the Ask BEAM drops remove
    tables), so types are regenerated twice and there is a second, small push (step 3.21).
Q12. A tree that is clean at the push means the counts from step 1.23 must be committed
    before the push. Reading: a records-only commit after the gate needs no new gate.
Q13. Supabase security notice emails (#1115) and the Analytics redaction (#1124) are approved
    but Low. Reading: not in this release.
Q14. ANSWERED. The last fixes for M-Z12-5-1 and M-Z08-3-1: the review found both medium findings
    and low 5 fixed in the code. Low 7 ("Check back in December") is still there and does not
    block the push. The other lows were not traced.
Q15. The task calls the Ask BEAM drops SQL steps. Project rules want a schema change saved as
    a migration. Reading: write 0432 (step 3.20).

MIGRATIONS THAT WOULD FAIL: none found against the live schema on 2026-12-26. Every table and
column they use exists, and none of the objects they create does. Three have limits:
- 0431 was never test-run. It raises by design if the prompt text was edited. The old text is
  there exactly once now.
- 0426 fails if any profile breaks its rule (0 do now). Count again first.
- 0409 and 0422 error if applied a second time. Check list_migrations before a retry.
DUPLICATE NUMBERS: none from 0400 to 0431. Older pairs (0028, 0029, 0100 to 0103, 0118, 0120)
are long applied.

RULES FOR EVERY STEP

- Database: project cilvpyivysjxpxbudkfa. Migrations go through apply_migration with
  name = the file name without .sql and the file's exact contents. Everything else goes
  through execute_sql. Long statements never go through the site's API (8 second limit).
- The SQL tool returns only the LAST result of a call. Send each statement below in its own
  call. "Call 1", "Call 2" mark most of them. Sent whole, as one call: a block from begin to rollback
  or commit, a do block, a statement that starts with "with", and a migration file.
- A call that gets no answer: run list_migrations or the step's check first, then send it
  again once only if it did not take.
- One shell command per call. Never a branch, never a force push, never --no-verify, no
  Claude attribution in a commit. Commit messages in the owner's voice.
- Never print a value from .env.local.
- "Prompt likely" means the tool may ask the owner to confirm. They want to be at the computer.
  If a prompt is denied, do not reach the same result another way. Stop and say so.
- Before a statement that deletes or rewrites rows: run the count, write it in
  audit/HANDOFF.md with the time, then run the statement.
- A STOP in phase 1 means do not push. Every migration in 1.4 to 1.20 is safe for the code
  that is live now, so stopping between them leaves the site working.

HOURS TO AVOID (UTC, then Eastern standard time)

- Stats and finishes 09:00 (4:00 AM). Dynasty process 09:15 (4:15 AM). Beacon values 09:30
  (4:30 AM). Derived tables 10:00 (5:00 AM). Market signals 10:30 and 10:50 (5:30, 5:50 AM).
- Projections 12:00 daily (7:00 AM), Sunday 13:15 (8:15 AM); Sunday, Monday and Thursday
  16:45, 19:55 and 23:55 (11:45 AM, 2:55 PM, 6:55 PM); Monday 05:25 (12:25 AM).
- Built projections 14:30 (9:30 AM). Player sync 06:00 (1:00 AM). KTC 07:00 (2:00 AM).
  FantasyCalc 08:00 (3:00 AM).
- Best window for steps 1.4 to 2.4: from 15:30 UTC (10:30 AM) to 08:00 UTC (3:00 AM), outside
  the game-day projection times.
- DEADLINE, Tuesday 2026-12-29 10:00 UTC (5:00 AM). Before it: the new code is live, AND 0409 is
  applied (step 3.8 a and b). That job is the only one that saves the week 17 waiver boards, and
  the first save is permanent. If 3.8 c cannot run in time, a and b are enough, because the job
  rebuilds the rates itself.
- The relay badge steps (3.5) are done before the week 16 Brief is drafted that day.


PHASE 1. BEFORE THE PUSH

1.1 Set the release date. DONE for December 26, 2026 (commit fa7f500f). Repeat only if the push
  happens on a later Eastern day. Who: orchestrator, Edit tool. Prompt: no.
  app/privacy/page.tsx line 28, EFFECTIVE_DATE_ISO: the release day.
  app/terms/page.tsx lines 36 and 37: the release day in words and in ISO form.
  lib/legal/membership-facts.test.ts lines 200 and 201: the same two values.
  Check: npx vitest run lib/legal
  Commit the three files alone.
  If it fails: fix before going on. The gate depends on it.

1.2 Commit the records. Who: orchestrator. Prompt: no.
  Update progress.md and audit/HANDOFF.md, then commit all of audit/
  including this file.
  Check: git status --short prints nothing.

1.3 Record the starting state. DONE 2026-12-26 about 1:05 PM Eastern. The counts are in
  audit/HANDOFF.md under RELEASE START STATE, and none of 0409 to 0431 was applied. Run it again
  only if a day passes before 1.4. The relay badge count there (2,293) includes the value "none".
  Who: Supabase MCP, reads only.
  Run list_migrations: the newest must be client_error_reports. Then run and write down:

select
  (select count(*) from player_positional_finishes) as finishes,
  (select count(*) from player_idp_seasons) as idp_seasons,
  (select count(*) from player_roster_rates) as roster_rates,
  (select count(*) from player_projection_accuracy) as accuracy,
  (select count(*) from relays where availability is not null) as relay_badges,
  (select count(*) from user_ranking_boards) as boards,
  (select max(n) from (select count(*) n from user_ranking_boards group by user_id) x) as max_boards,
  (select count(*) from donation_receipts) as donations,
  (select count(*) from guide_question_submissions) as messages,
  (select count(*) from guide_question_submissions where ip_hash is not null) as message_hashes;

  Expect about 26,128 finishes, 2,794 roster rates, 21,412 accuracy rows, 3 boards at most for
  one person, 0 donations, 3 message hashes.
  STOP if any of 0409 to 0431 is already listed: find out who applied it.

Steps 1.4 to 1.20 are the before-deploy migrations. File names are in supabase/migrations/.
Unless a step says otherwise: orchestrator through apply_migration, no live row deleted or
rewritten, no hour to avoid, and on failure the migration leaves nothing behind, so read the
error and STOP.

1.4 0411_projection_accuracy_shown_availability.sql
  Adds two empty columns to projection accuracy. Old code: safe (review-M-DATA-03-1-second.md).
  Check, expect 2:
select count(*) from information_schema.columns where table_schema='public'
  and table_name='player_projection_accuracy' and column_name in ('shown_availability_rate','weeks_ruled_out');
  Needed by: 3.10.

1.5 0412_waiver_wire_boards.sql. Prompt likely (drop policy).
  Creates the public table of ready-made waiver boards. Old code: safe (same review).
  Check policies, expect waiver_wire_boards_select_public (SELECT) and
  waiver_wire_boards_service_role_all (ALL):
select policyname, cmd, roles from pg_policies where tablename='waiver_wire_boards';
  Check access. A visitor's read returns 0 with no error:
begin; set local role anon; select count(*) from public.waiver_wire_boards; rollback;
  A visitor's write must fail with a row-level security or permission error. If it does not
  fail, the rollback still discards it, and you STOP:
begin; set local role anon; insert into public.waiver_wire_boards default values; rollback;
  Each block is one call. Run both again with authenticated in place of anon.
  A not-null error in place of a permission error is not proof. Policies are checked first
  only for a complete row, so rely on the policy list if you see one.

1.6 0413_donation_money_events.sql
  Adds refund, dispute and alert columns to donation receipts. Before 0418.
  Old code: safe (review-M-WF06-1.md). Without it the new code answers Stripe refund and dispute
  events for donations with an error.
  Check, expect 7:
select count(*) from information_schema.columns where table_schema='public' and table_name='donation_receipts'
  and column_name in ('refunded_cents','refunded_at','dispute_id','dispute_status','disputed_at','dispute_closed_at','owner_alerted_at');

1.7 0414_leagues_capture_attempted.sql
  Adds the time a league capture was last tried. Old code: safe (review-M-WF08-1.md).
  Check, expect 1:
select count(*) from information_schema.columns where table_schema='public' and table_name='leagues' and column_name='capture_attempted_at';

1.8 0415_replace_ranking_board.sql. Prompt likely (revoke).
  Adds one function that replaces a board in one step. Old code: safe (review-M-WF11-1.md).
  Check, expect false, true, true:
select has_function_privilege('anon', p, 'execute'), has_function_privilege('authenticated', p, 'execute'), has_function_privilege('service_role', p, 'execute')
from (select 'public.replace_ranking_board(uuid,uuid[],integer[],uuid,text)'::regprocedure::oid p) x;
  Its use is tested in 3.23.

1.9 0416_ranking_board_account_cap.sql. Prompt likely (drop trigger).
  Stops an account going past 50 boards. Replaced by 0419, but both are applied in order.
  Old code: safe (review-M-WF11-1.md). The most one person has is 3.
  Check, expect 1:
select count(*) from pg_trigger where tgname='trg_user_ranking_boards_cap' and tgrelid='public.user_ranking_boards'::regclass;

1.10 0417_manager_pulse_paused_league.sql. Prompt likely (revoke).
  Marks a paused league as failed when a Manager Pulse report is queued. Old code: safe
  (build-M-WF08-1.md and the file header).
  Check, expect false, false, true:
select has_function_privilege('anon', p, 'execute'), has_function_privilege('authenticated', p, 'execute'), has_function_privilege('service_role', p, 'execute')
from (select 'public.enqueue_manager_pulse_capture(uuid,jsonb,int)'::regprocedure::oid p) x;

1.11 0418_account_deletions.sql. After 0413. Prompt likely (drop policy, revoke).
  Adds the private record of deleted accounts, and makes a session of a deleted account unable
  to write. Old code: safe (review-M-PRIV-02-1-second.md).
  Check policy, expect only account_deletions_service_role_all:
select policyname, cmd, roles from pg_policies where tablename='account_deletions';
  Check access, expect false, false, true:
select has_table_privilege('anon','public.account_deletions','select'), has_table_privilege('authenticated','public.account_deletions','select'), has_table_privilege('service_role','public.account_deletions','insert');
  Check that members still count as active. Each block is one call.
  Call 1, a real account, expect true:
begin;
select set_config('request.jwt.claims', json_build_object('sub',(select id from auth.users order by created_at limit 1),'role','authenticated')::text, true);
set local role authenticated;
select public.account_is_active();
rollback;
  Call 2, a made-up account, expect false:
begin;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;
select public.account_is_active();
rollback;
  The first could be false if that oldest account is suspended. Try a second account before
  judging. STOP if real accounts answer false: members could not save anything. Repair by
  re-running the account_is_active definition from 0393_suspended_accounts_cannot_write.sql.

1.12 0419_ranking_board_membership_limit.sql. After 0415 and 0416. Prompt likely (drop trigger).
  Adds the server-only way to create a board, a double-submit key and a limit of 25 boards.
  Old code: safe (review-board-limit.md, review-M-Z11-1-1-second.md). The new code cannot
  create a board without it.
  Call 1, expect false, false, true:
select has_function_privilege('anon', p, 'execute'), has_function_privilege('authenticated', p, 'execute'), has_function_privilege('service_role', p, 'execute')
from (select 'public.create_ranking_board(uuid,integer,text,text,boolean,uuid,text,uuid[],uuid)'::regprocedure::oid p) x;
  Call 2, expect 1:
select count(*) from pg_indexes where indexname='user_ranking_boards_request_key';
  Do NOT apply 0420 here. The live code still inserts boards itself.

1.13 0421_value_tables_public_columns.sql. Prompt likely (revoke).
  Lets visitors read only the named columns of the two value tables. Old code: safe
  (review-M-Z14-1-1.md).
  Check, expect false, true, false, true:
select has_column_privilege('anon','public.player_value_history','metadata','select'), has_column_privilege('anon','public.player_value_history','value','select'),
  has_column_privilege('authenticated','public.draft_pick_values','metadata','select'), has_column_privilege('authenticated','public.draft_pick_values','value','select');
  Then read both tables as a visitor. Each block is one call and must return a row:
begin; set local role anon; select id, value, formula_offset, captured_at from public.player_value_history limit 1; rollback;
begin; set local role anon; select id, season, round, pick_position, value from public.draft_pick_values limit 1; rollback;
  Then, in Chrome on the live site, open one player page (value chart), one breakdown and the
  admin rankings page. All must load. A cached page can load without reading the table, so the
  two reads above count for more.
  If one breaks, undo and STOP:
grant select on public.player_value_history, public.draft_pick_values to anon, authenticated;

1.14 0422_on_the_clock_sync_lock_token.sql. Prompt likely (drop function).
  Gives each live draft sync a token so an older run cannot overwrite a newer one. Not safe to
  apply twice. Old code: safe (review-M-Z14-1-1.md).
  Check, expect 4 rows, all false, false, true:
select p.oid::regprocedure, has_function_privilege('anon',p.oid,'execute'), has_function_privilege('authenticated',p.oid,'execute'), has_function_privilege('service_role',p.oid,'execute')
from pg_proc p where pronamespace='public'::regnamespace
  and proname in ('claim_on_the_clock_sync','write_on_the_clock_picks','complete_on_the_clock_sync','release_on_the_clock_sync');
  Then open a draft in On The Clock on the live site once and see that it loads. STOP if not.

1.15 0424_relay_previous_slugs.sql. Prompt likely (drop policy, revoke).
  Creates the private table of old Relay addresses. Old code: ignores it
  (review-relay-address-fixes.md). Without it the new code shows an error page for an unknown
  Relay address.
  Call 1, expect one policy, relay_previous_slugs_service_role_all:
select policyname, cmd, roles from pg_policies where tablename='relay_previous_slugs';
  Call 2, expect false and false:
select has_table_privilege('anon','public.relay_previous_slugs','select'), has_table_privilege('authenticated','public.relay_previous_slugs','select');

1.16 0425_guide_answer_email_claim.sql. REWRITES ROWS. Prompt likely (update).
  Records which form sent each message and whether its answer was emailed. The new code cannot
  save a contact message without it. Old code: safe (review-M-WF10-1-second.md).
  Count first (the column does not exist yet), 1 on 2026-12-26:
select count(*) from public.guide_question_submissions where page_key not in ('contact','about','author');
  Check after: question = that count, the rest null (2 on 2026-12-26):
select kind, count(*) from public.guide_question_submissions group by kind;
  Its update runs again in 3.6.

1.17 0427_weekly_projections_source_updated_index.sql
  Adds an index for the newest projection of a source. It blocks writes to that table (about
  245,000 rows) while it builds, so keep away from the projection hours above. Old code: safe
  (review-M-Z11-4-1.md).
  Check, expect true:
select indisvalid from pg_index where indexrelid='public.idx_player_weekly_projections_source_updated'::regclass;

1.18 0428_latest_draft_pick_values.sql. Prompt likely (revoke).
  Adds a function that returns the newest price of each draft pick. Old code: safe
  (review-M-Z11-2-2.md).
  Check, expect false, false, true:
select has_function_privilege('anon', p, 'execute'), has_function_privilege('authenticated', p, 'execute'), has_function_privilege('service_role', p, 'execute')
from (select 'public.latest_draft_pick_values(text,uuid[])'::regprocedure::oid p) x;

1.19 0429_finished_projection_seasons.sql. After 0411. Prompt likely (drop policy, revoke).
  Creates two private tables that keep the graded weeks of finished seasons. Old code: safe
  (review-M-Z11-2-2.md).
  Call 1, expect 2 rows, one service role policy for each table:
select tablename, policyname, cmd, roles from pg_policies where tablename in ('finished_projection_weeks','finished_projection_seasons');
  Call 2, expect four times false:
select has_table_privilege('anon','public.finished_projection_weeks','select'), has_table_privilege('authenticated','public.finished_projection_weeks','select'),
  has_table_privilege('anon','public.finished_projection_seasons','select'), has_table_privilege('authenticated','public.finished_projection_seasons','select');

1.20 0430_relay_status_values.sql. Prompt likely (drop constraint).
  Allows ten new Relay statuses. Old code: safe (review-BUG-RELAY-BADGES.md). The new code
  fails to save a Relay without it.
  Check, expect true:
select pg_get_constraintdef(oid) like '%practice_dnp%' from pg_constraint where conname='relays_availability_check';

1.21 Regenerate the types. Who: orchestrator, Supabase MCP then shell. Prompt: no.
  Call generate_typescript_types. The result is saved to a tool-results text file as JSON.
  Then, with that file's real path:
node -e "const fs=require('fs');fs.writeFileSync('lib/database.types.ts',JSON.parse(fs.readFileSync(process.argv[1],'utf8')).types)" "PATH-TO-THE-SAVED-FILE"
npx --yes prettier@3 --write lib/database.types.ts
  Check: the diff only adds what 1.4 to 1.20 added. npm run typecheck passes.
  Write the migration counts in the handoff. Commit the types, then the records.
  If it fails: STOP. Do not hand-edit the types.

1.22 The gate. Who: orchestrator. Prompt: no. In this order, one command each:
npm run typecheck
npm run lint
npm test --silent
npm run build
npm run verify:idp-invariant
  Never add another test reporter. Expect zero lint warnings, about 16,975 tests and "every
  sampled ordinary league is identical".
  Any failure: fix, commit, run the whole gate again. No push without a full pass.

1.23 The finishes rebuild. LAST step before the push. REWRITES ROWS. Prompt likely.
  Who: orchestrator. Start only when the push can follow the same day, before the next 09:00
  UTC (4:00 AM Eastern) job. That job still runs old code until the deploy.
  a. Count finishes and defender seasons and write them down.
     Call 1:
select season, count(*) from player_positional_finishes group by season order by season;
     Call 2:
select season, count(*) from player_idp_seasons group by season order by season;
  b. Apply 0410_idp_finishes_missing_snaps.sql. It changes two functions only: defender games
     with no snap count are counted, and a player who never played gets no finish. Old code:
     safe (review-0008-second.md).
  c. npm run calculate:finishes
     Deletes and rewrites every finish, in about 22 to 66 seconds.
  d. npm run calculate:idp-seasons -- --all
  e. Run both calls in a again. Expect the finishes total to go from 26,128 to about 22,300.
     That is right: about 1,283 rows go from each of PPR, half PPR and standard (players who never
     played), and about 23 defender rows are added (2 in 2020, 20 in 2025, 1 in 2026). Another
     464, 938 and 288 defender rows in those years keep their place and change their figures.
     STOP if the total is below 21,500 or above 23,000, or a season drops to 0.
  f. Open one veteran's and one defender's player page. Finishes show.
  If c fails: the function runs as one transaction, so the old rows stay. Read the error, run
  once more, then STOP. If d fails: STOP, do not push.

1.24 Final records and the clean tree. Who: orchestrator. Prompt: no.
  Write the 1.23 counts in the handoff and update progress.md. Commit.
git status --short
git fetch origin
git rev-list --count HEAD..origin/main
git rev-list --count origin/main..HEAD
  Expect nothing, then 0, then about 111.
  STOP if the tree is not clean or origin has commits this tree lacks.


PHASE 2. THE PUSH AND THE LIVE CHECK

2.1 Push. Who: orchestrator. Never force.
git push origin main
  If it is rejected: STOP. Fetch, look, tell the owner.

2.2 Wait until it is live. Who: Claude in Chrome, Vercel dashboard, project ffbeacon,
  Deployments. The production deployment must be Ready and carry the pushed commit
  (git rev-parse HEAD). Write down the time and the PREVIOUS production deployment, which is
  the rollback target.
  Second proof on the site: ffbeacon.com/tools/ask-beam goes to /tools, and the privacy and
  terms pages show the release date.
  If the build fails: the old deployment keeps serving and phase 1 is safe for it. Read the
  log, fix, gate, push again. If it cannot be fixed before 09:00 UTC, the old job rewrites
  the finishes with the new
  function, so the finishes stay right, but the current defender season goes back to the old
  rule. Repeat 1.23 d after the deploy. Repeating c is harmless.

2.3 Text and feed paths. Who: orchestrator.
  In the Bash tool:
curl -s -o /dev/null -w "%{http_code} %{content_type}\n" https://ffbeacon.com/ads.txt
  In PowerShell:
curl.exe -s -o NUL -w "%{http_code} %{content_type}\n" https://ffbeacon.com/ads.txt
  Never NUL in Bash: it creates a file and makes the tree dirty. Plain curl in PowerShell is a
  different command.
  Then the same for /robots.txt, /llms.txt, /llms-full.txt,
  /be0374e062dc4aaf9603541eb303e58d.txt, /brief/rss.xml and /brief/relays.xml.
  Expect now: 200 for the first two, 429 for the other five (the firewall, not a fault).
  A 404 or 500 on any of them is a failure. Open the other five in Chrome: each must show its
  content.

2.4 Pages. Who: Claude in Chrome. Curl gets 429 on pages, which proves nothing.
  Signed out: /, /rankings, one offensive and one defender player page, /brief, the week 15
  Brief, one Relay page, /waiver-wire, /tools, /tools/who-should-i-start,
  /tools/trade-calculator, /season, /donate, /plus, /privacy, /terms, /login, one league overview.
  Signed in as the owner: a league's Draft, Waivers, Power Pulse, Positional WAR and Game Plan
  pages, My Beacon, a ranking board, /admin, the Relays manager and Moderation.
  Failure is: an error page, a 500, an empty table that had rows before, a missing value
  shown as zero, or a console error that repeats on reload. Vercel's data cache outlives a
  deploy, so reload once and wait five minutes before calling it a failure.
  Then look for new rows:
select created_at, * from client_error_reports order by created_at desc limit 10;

2.5 Old Relay addresses, before their data exists. Nothing to do yet. The two current
  addresses still open and jalin-hyatt-11th-100-yard-game-nfl-record is a 404. Tested in 3.9.

2.6 If the site is broken. Vercel dashboard, Deployments, previous production deployment,
  Instant Rollback. Only code goes back. The phase 1 migrations stay. From phase 3 on, do
  these FIRST:
  - If 0420 is applied: grant insert on public.user_ranking_boards to authenticated;
  - If the auth email templates were pasted: put the old ones back in Supabase, or every new
    sign-in email links to a 404.
  - If 0426 is applied, old code cannot save JPEG or GIF pictures. Restore the bucket:
    update storage.buckets set file_size_limit = 10485760, allowed_mime_types = array['image/jpeg','image/png','image/webp','image/gif'] where id = 'user-avatars';
  - If 0431 is applied (3.5 a), put the old Relay prompt back, or the old code gives new Relays
    wrong statuses:
    update public.beacon_settings s set value = b.value from audit_backup.relay_prompt_before_0431 b where s.key = b.key;
    Check, expect false:
    select (value #>> '{}') like '%practice_dnp%' from public.beacon_settings where key='bd_relay_extract_prompt';
    When the new code is live again, apply the text of 0431 again through the SQL tool.
  - If 0432 is applied, Ask BEAM works again only if its copy from 3.20 is put back too.
  AFTER a rollback, Vercel normally stops giving new pushes the live domain until the rollback is
  undone or a deployment is promoted. (General knowledge, not checked in this dashboard.) Look at
  that before the next push, or the fix will build and not go live.


PHASE 3. AFTER THE DEPLOY

Phase 2 must have passed. A failed step here stops only the steps that name it.

3.0 A private place for copies. Who: Supabase SQL tool. Prompt possible. Before 3.5, 3.9, 3.15
  and 3.20. The site's API does not serve this schema, and no site role may use it. It holds
  copies only, so it is not a numbered migration. Name it in the final report.
  Call 1:
create schema if not exists audit_backup;
  Call 2:
revoke all on schema audit_backup from public, anon, authenticated, service_role;
  Call 3, expect false, false, false:
select has_schema_privilege('anon','audit_backup','usage'), has_schema_privilege('authenticated','audit_backup','usage'), has_schema_privilege('service_role','audit_backup','usage');
  If it fails or any answer is true: STOP. Do not run 3.5, 3.9, 3.15 or 3.20 without it.
  Each create table below fails if the copy already exists. That is on purpose: never replace a
  copy after the change it protects against has run.

3.1 Sign-in emails. Do this right after 3.0: it closes the longest gap. Who: Claude in Chrome, Supabase
  dashboard, Authentication, Emails. Prompt: the owner approves the save.
  a. Copy the current Magic Link and Confirm signup subjects and bodies to files outside the
     repo.
  b. Paste data/auth-email-templates/magic-link-or-otp.html into Magic Link and
     confirm-sign-up.html into Confirm signup. Subjects are in subjects.json there.
  c. Reload each page and compare with the file.
  d. Ask for a sign-in link for the owner's account. The link opens a page with a button, and
     the button signs in. The owner does this part.
  If it fails: paste the saved templates back. Old links keep working.

3.2 Stripe endpoint. Who: Claude in Chrome, Stripe dashboard, LIVE mode, Webhooks, the orders
  endpoint. Read the event list. It must hold:
  checkout.session.completed, checkout.session.async_payment_succeeded,
  checkout.session.async_payment_failed, checkout.session.expired, charge.refunded,
  charge.dispute.created, charge.dispute.closed, charge.dispute.funds_withdrawn,
  charge.dispute.funds_reinstated, invoice.paid, invoice.payment_failed,
  customer.subscription.updated, customer.subscription.deleted, customer.updated
  Add what is missing with the owner's approval. Do not remove any, and do not open or copy
  the signing secret. Read the list back.

3.3 Vercel firewall. Who: Claude in Chrome, project ffbeacon, Firewall, Rules. The owner has
  approved it.
  a. Read every rule and write its name and order in the handoff.
  b. Edit "Allow ads.txt and robots.txt". Name: Allow crawler files and icons. Request Path,
     Matches expression, action Bypass:
^/(robots\.txt|ads\.txt|llms\.txt|llms-full\.txt|be0374e062dc4aaf9603541eb303e58d\.txt|sitemap\.xml|sitemaps/(core|articles|players)\.xml|brief/(rss|relays)\.xml|manifest\.webmanifest|favicon\.ico|img/(favicon\.ico|ff-beacon-mark-96\.png|apple-touch-icon\.png|ff-beacon-logo\.png|author/michael-ff-beacon-founder\.jpg))$
  c. New rule "Allow share images", same settings:
^/api/og/(faab|start-sit|trade/[^/]+|breakdown/[^/]+/[^/]+|league/[0-9]+|team/[0-9]+/[0-9]+|matchup/[0-9]+/[0-9]+/[0-9]+(/share)?)$
  d. New rule "Allow brief cache clear": Request Path equals /api/admin/brief-cache, Bypass.
  e. All three at the END of the custom rules. Keep "Allow email images" and "Allow Beacon
     Brief desk routine". Every other rule stays as it is.
  f. Set long values with the page's own value setter, because typing drops characters there.
     Read each saved expression back, then Review Changes, Publish. If the review shows a
     change you did not make, discard and start again.
  Check: all seven curls of 2.3 answer 200. So do /sitemap.xml and /api/og/faab.
  https://ffbeacon.com/ still answers 429, and /api/og/brief/x still answers 429.
  If a page answers 200 to curl, a rule is too wide: disable it at once.
  The 17 picture routes with no request limit stay challenged on purpose.

3.4 CRON_SECRET match. After 3.3 d. Who: orchestrator.
npx tsx --env-file=.env.local -e "import('./scripts/_brief-cache').then((m) => (m.clearLiveBriefCache ?? m.default.clearLiveBriefCache)())"
  Expect: Cleared the live site's saved Brief data.
  401 or 403 means the local and Vercel values differ. Tell the owner. Never print either one.
  429 means rule d is not working.

3.5 Relay badges. Before Tuesday's Brief. Needs 0430.
  a. 0431_relay_status_prompt.sql. REWRITES ONE ROW. Prompt likely.
     Save the old text first, inside the database. 2.6 puts it back from there. Call 1:
create table audit_backup.relay_prompt_before_0431 as select key, value from public.beacon_settings where key='bd_relay_extract_prompt';
     Call 2, expect 1 and false. STOP if not:
select count(*), bool_or((value #>> '{}') like '%practice_dnp%') from audit_backup.relay_prompt_before_0431;
     Then apply 0431. The migration tells the model what each status means. It needs the new code.
     Check, expect true, true:
select (value #>> '{}') like '%practice_dnp%', (value #>> '{}') like '%is never "ruled out".%' from public.beacon_settings where key='bd_relay_extract_prompt';
     If it raises: nothing changed. The text was edited. Make the edit in admin by hand.
  b. Dry run:
npx tsx --env-file=.env.local scripts/fix-relay-status-badges.ts
     Expect about 1,607 with a badge, 1,140 to change, 467 kept, 14 set by the built-in hand
     list and no NOT FOUND line. New Relays move the totals a little. STOP this step if the
     number to change is over 1,250.
  c. Write the totals in the handoff. Then REWRITES ROWS:
npx tsx --env-file=.env.local scripts/fix-relay-status-badges.ts --apply
     Expect Rows written: N of N. Copy the backup file it names out of the temp folder to a
     lasting place outside the repo. Run it ONCE, before d: another run could undo badges set
     by hand.
  d. Who: Claude in Chrome, signed in as the owner, admin Relays manager. Open
     alex-singleton-out-broncos-bills-ankle-procedure (now "out"). Set the badge to "Expected
     to miss time" and save. Check, expect sidelined:
select availability from relays where slug='alex-singleton-out-broncos-bills-ankle-procedure';
  e. No cache needs clearing by hand. Home news and Brief pages refresh within five minutes.
     Running 3.4 once more is harmless.
  f. Check /brief/relay/lions-amon-ra-st-brown-rib-injury-practice and
     /brief/relay/cardinals-activate-jeremiyah-love-53-man-roster: neither shows a game status.
     The St. Brown headline is already right. Do not change it.
  To undo c: set the old values from the backup file by relay id.

3.6 Label messages saved between 1.16 and the deploy. REWRITES ROWS. Prompt likely.
  Call 1, the count (often 0). Write it down:
select count(*) from public.guide_question_submissions where kind is null and page_key not in ('contact','about','author');
  Call 2:
update public.guide_question_submissions set kind='question' where kind is null and page_key not in ('contact','about','author');
  Run call 1 again: 0.

3.7 0420_ranking_boards_created_by_server_only.sql. Prompt likely (revoke). Needs 0419.
  First create one board as the owner on the live site, named AUDIT TEST release, and list it in
  audit/TEST-DATA-TO-DELETE.md with its id. Then apply. After it only the server can create a
  board. Check, expect false, true, true:
select has_table_privilege('authenticated','public.user_ranking_boards','insert'), has_table_privilege('authenticated','public.user_ranking_boards','update'), has_table_privilege('service_role','public.user_ranking_boards','insert');
  Then create a second test board on the site. It must work. If not:
grant insert on public.user_ranking_boards to authenticated;

3.8 0409_roster_rates_recent_leagues.sql, then its rebuild. REWRITES ROWS.
  DEADLINE: a and b before Tuesday 2026-12-29 10:00 UTC (5:00 AM Eastern). That job rebuilds the
  rates and saves the week 17 waiver boards from them, once and for good. Without 0409 they keep
  percentages built mostly from leagues nobody has refreshed. If c cannot run in time, a and b
  are enough. If the deadline is near, do this step straight after 2.4.
  Counts a player's roster rate from leagues refreshed in the last weeks only. Old code: safe
  (review-0009.md). Not safe to apply twice.
  a. Count: select season, count(*) from player_roster_rates group by season order by season;
  b. Apply 0409.
  c. npm run calculate:roster-rates
  d. Check. Expect about 1,650 rows for 2026 and a window of 21:
select season, count(*), min(window_days), max(window_days) from player_roster_rates group by season order by season;
  e. Open /waiver-wire. Percentages show, with the new wording.
  If c fails, run it again. The nightly run also rebuilds it.

3.9 Relay addresses. REWRITES ROWS. Prompt likely. Needs 0424 and the new code.
  Count, expect 1, 1, 1, 0:

select
  (select count(*) from relays where slug = 'vrabel-titans-not-seeking-qb-help') as vrabel,
  (select count(*) from relays where slug = 'micah-parsons-active-cowboys-rams') as parsons,
  (select count(*) from relay_teams where relay_id = '49a0dbaa-df6b-4257-b1ee-234e658b0679') as parsons_teams,
  (select count(*) from relay_previous_slugs where old_slug in
    ('vrabel-titans-not-seeking-qb-help','micah-parsons-active-cowboys-rams','jalin-hyatt-11th-100-yard-game-nfl-record')) as old_rows;

  Any other result: STOP this step.
  Otherwise save the rows first. Four calls, expect 2, 1 and 2 from the last:
create table audit_backup.relay_address_relays as select * from public.relays where id in ('7eee91cb-9e1e-4e05-b781-7cc5c7c908d8','49a0dbaa-df6b-4257-b1ee-234e658b0679');
create table audit_backup.relay_address_teams as select * from public.relay_teams where relay_id = '49a0dbaa-df6b-4257-b1ee-234e658b0679';
create table audit_backup.relay_address_posts as select * from public.news_ingestions where id in (select ingestion_id from audit_backup.relay_address_relays);
select (select count(*) from audit_backup.relay_address_relays), (select count(*) from audit_backup.relay_address_teams), (select count(*) from audit_backup.relay_address_posts);
  STOP if those numbers differ. Then run the block, as one call. It changes everything or nothing:
  3 old addresses, 2 relays, 1 team link, 2 posts.

do $$
declare n int;
begin
  insert into relay_previous_slugs (old_slug, relay_id) values
    ('vrabel-titans-not-seeking-qb-help', '7eee91cb-9e1e-4e05-b781-7cc5c7c908d8'),
    ('micah-parsons-active-cowboys-rams', '49a0dbaa-df6b-4257-b1ee-234e658b0679'),
    ('jalin-hyatt-11th-100-yard-game-nfl-record', '5deec52c-fd67-4ca6-93e8-8fc9cda8a3fd');

  update relays set slug = 'vrabel-patriots-not-seeking-qb-help', updated_at = now()
   where id = '7eee91cb-9e1e-4e05-b781-7cc5c7c908d8' and slug = 'vrabel-titans-not-seeking-qb-help';
  get diagnostics n = row_count; if n <> 1 then raise exception 'vrabel relay: %', n; end if;
  update news_ingestions i set ai_result = i.ai_result
      || '{"suggested_slug":"vrabel-patriots-not-seeking-qb-help","suggested_title":"Vrabel says Patriots not seeking outside QB help currently"}'::jsonb
      || jsonb_build_object('relay', (i.ai_result->'relay') || jsonb_build_object('facts', r.facts))
    from relays r where r.id = '7eee91cb-9e1e-4e05-b781-7cc5c7c908d8' and i.id = r.ingestion_id;
  get diagnostics n = row_count; if n <> 1 then raise exception 'vrabel post: %', n; end if;

  update relays set slug = 'micah-parsons-active-packers-rams', tags = array_replace(tags, 'Cowboys vs Rams', 'Packers vs Rams'), updated_at = now()
   where id = '49a0dbaa-df6b-4257-b1ee-234e658b0679' and slug = 'micah-parsons-active-cowboys-rams';
  get diagnostics n = row_count; if n <> 1 then raise exception 'parsons relay: %', n; end if;
  update relay_teams set team_id = '62559b8a-6911-4ea2-b941-7431e4b52bd3'
   where relay_id = '49a0dbaa-df6b-4257-b1ee-234e658b0679' and team_id = '71150fb4-ad6f-4104-9b1e-d80a1bf58c89';
  get diagnostics n = row_count; if n <> 1 then raise exception 'parsons team: %', n; end if;
  update news_ingestions set ai_result = jsonb_set(ai_result
      || '{"suggested_slug":"micah-parsons-active-packers-rams","suggested_title":"Micah Parsons Active for Packers-Rams","teams":["Packers"],"tags":["Micah Parsons","active","Week 12","Packers vs Rams"]}'::jsonb,
      '{resolved,teamIds}', '["62559b8a-6911-4ea2-b941-7431e4b52bd3"]'::jsonb)
   where id = 'f568c806-67cf-4c2a-9243-b2390d4e8cb8';
  get diagnostics n = row_count; if n <> 1 then raise exception 'parsons post: %', n; end if;
end $$;

  Check in Chrome. Curl gets 429. The network panel shows 308 for the old address, 200 for the new:
  - /brief/relay/vrabel-titans-not-seeking-qb-help goes to /brief/relay/vrabel-patriots-not-seeking-qb-help
  - /brief/relay/micah-parsons-active-cowboys-rams goes to /brief/relay/micah-parsons-active-packers-rams
  - /brief/relay/jalin-hyatt-11th-100-yard-game-nfl-record goes to /brief/relay/jaxon-smith-njigba-11th-100-yard-game-nfl-record
  If the block raises, nothing changed. Report the message.
  To undo it after it ran, as one call:
begin;
delete from public.relay_previous_slugs where old_slug in ('vrabel-titans-not-seeking-qb-help','micah-parsons-active-cowboys-rams','jalin-hyatt-11th-100-yard-game-nfl-record');
update public.relays r set slug = b.slug, tags = b.tags, updated_at = now() from audit_backup.relay_address_relays b where r.id = b.id;
update public.relay_teams r set team_id = b.team_id from audit_backup.relay_address_teams b where r.relay_id = b.relay_id;
update public.news_ingestions i set ai_result = b.ai_result from audit_backup.relay_address_posts b where i.id = b.id;
commit;

3.10 Regrade projection accuracy. REWRITES ROWS. Needs 0411, 0428 and 0429. Not from 08:30 to
  10:30 UTC (3:30 to 5:30 AM), not during another projection job. Do it the same day as the push,
  before the first 09:00 UTC stats job on the new code. Until the finished seasons are saved, that
  job reads every season itself. It takes over 120 seconds now and is stopped at 300. It should
  fit, but nobody has measured it. If this step has to wait, check that job in cron_runs.
  a. Count: select season, count(*) from player_projection_accuracy group by season order by season;
  b. npm run calculate:projection-accuracy
  c. Expect rows saved near: 2025 2,060; 2024 2,152; 2023 1,417; 2022 1,668; 2021 1,651;
     2020 1,785. Finished seasons are kept too:
select * from finished_projection_seasons order by season;
  d. Check the shown rate for 2026:
select p.full_name, a.season, a.source, a.shown_availability_rate, a.weeks_ruled_out from player_projection_accuracy a join players p on p.id=a.player_id
where p.full_name in ('Jalen Hurts','Lamar Jackson','A.J. Brown') order by 1,2,3;
     Expect about 0.67, 0.67 and 0.65 for the season the page shows.
  e. The next nightly run (09:00 UTC) must finish without error and leave the finished seasons
     unchanged.
  If b fails, the previous grades may be partly replaced. Run it again; it is safe to repeat.

3.11 Avatars. After 3.10 or before, no dependency.
  a. npx tsx --env-file=.env.local scripts/backfill-avatar-strip.ts
     Expect 1 picture.
  b. REWRITES A STORED FILE: the same command with --apply. Run a again: 0 left. The member's
     picture still shows.
  c. Count, must be 0:
select count(*) from public.user_preferences where avatar_path is not null
  and not (starts_with(avatar_path, user_id::text || '/') and position('/' in substr(avatar_path, length(user_id::text) + 2)) = 0);
  d. 0426_user_avatar_limits.sql. Prompt likely (update, drop constraint). Limits profile pictures
     to 512 KB WebP or PNG in the member's own folder. Old code cannot upload JPEG or GIF after
     it (review-M-Z01-1-2.md), so see 2.6.
     Call 1, expect 524288 and two types:
select file_size_limit, allowed_mime_types from storage.buckets where id='user-avatars';
     Call 2, expect 1:
select count(*) from pg_constraint where conname='user_preferences_avatar_path_own_folder';
  e. The owner uploads a new picture. It saves and shows.
  If b fails: do not apply 0426.

3.12 0423_clear_contact_message_ip_hashes.sql. REWRITES ROWS. Prompt likely (update).
  At least 15 minutes after the deploy, once nothing uses the old deployment.
  Clears the stored network hashes of old contact messages.
  Count (3 on 2026-12-26), apply, count again, expect 0:
select count(*) from public.guide_question_submissions where ip_hash is not null;
  Old code only counted those rows to limit the form (review-M-Z12-1-1.md). If a row appears
  later, run the file's update again.

3.13 Remove stored league chat keys. REWRITES ROWS. Prompt likely. At least 15 minutes after
  the deploy. SQL tool only.
  Count and write down (2,299; 71; 2,425; 107 on 2026-12-26):

select
  (select count(*) from public.leagues where exists (
     select 1 from jsonb_object_keys(case when jsonb_typeof(metadata) = 'object' then metadata else '{}'::jsonb end) k
     where k ~ '^last_(message|author)')) as leagues_rows,
  (select count(*) from public.on_the_clock_draft_cache where exists (
     select 1 from jsonb_object_keys(case when jsonb_typeof(league_metadata) = 'object' then league_metadata else '{}'::jsonb end) k
     where k ~ '^last_(message|author)')) as draft_cache_rows,
  (select count(*) from public.league_drafts where exists (
     select 1 from jsonb_object_keys(case when jsonb_typeof(metadata) = 'object' then metadata else '{}'::jsonb end) k
     where k ~ '^last_(message|author)')) as league_drafts_rows,
  (select count(*) from public.on_the_clock_draft_cache where exists (
     select 1 from jsonb_object_keys(case when jsonb_typeof(metadata) = 'object' then metadata else '{}'::jsonb end) k
     where k ~ '^last_(message|author)')) as draft_cache_draft_rows;

  Run each update alone and repeat it until the count above is 0 for its table (leagues and
  league_drafts take about five runs each):

update public.leagues l
set metadata = (select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb)
                from jsonb_each(l.metadata) e where e.key !~ '^last_(message|author)')
where l.id in (
  select id from public.leagues where exists (
    select 1 from jsonb_object_keys(case when jsonb_typeof(metadata) = 'object' then metadata else '{}'::jsonb end) k
    where k ~ '^last_(message|author)')
  limit 500);

update public.on_the_clock_draft_cache c
set league_metadata = (select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb)
                       from jsonb_each(c.league_metadata) e where e.key !~ '^last_(message|author)')
where exists (
  select 1 from jsonb_object_keys(case when jsonb_typeof(c.league_metadata) = 'object' then c.league_metadata else '{}'::jsonb end) k
  where k ~ '^last_(message|author)');

update public.league_drafts d
set metadata = (select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb)
                from jsonb_each(d.metadata) e where e.key !~ '^last_(message|author)')
where d.id in (
  select id from public.league_drafts where exists (
    select 1 from jsonb_object_keys(case when jsonb_typeof(metadata) = 'object' then metadata else '{}'::jsonb end) k
    where k ~ '^last_(message|author)')
  limit 500);

update public.on_the_clock_draft_cache c
set metadata = (select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb)
                from jsonb_each(c.metadata) e where e.key !~ '^last_(message|author)')
where exists (
  select 1 from jsonb_object_keys(case when jsonb_typeof(c.metadata) = 'object' then c.metadata else '{}'::jsonb end) k
  where k ~ '^last_(message|author)');

  Count again the next day. It must still be 0. If it grew, something still writes the keys.

3.14 Shorten stored league errors. REWRITES ROWS. Prompt likely.
  Call 1, the count (1 on 2026-12-26):
select count(*) from leagues where pulse_error like 'Saving the league failed:%' or pulse_error like 'Failed to %';
  Call 2, the update. Then run call 1 again, expect 0:
update leagues set pulse_error = 'Saving the league failed' where pulse_error like 'Saving the league failed:%' or pulse_error like 'Failed to %';

3.15 Repair recorded league results (#12). REWRITES ROWS. Prompt likely. At least 15 minutes
  after the deploy. SQL tool only, about 25 seconds.
  To count, run the statement below with everything from "update public.league_activity a" to
  the end replaced by: select count(*) from changed
  It was 2,360 on 2026-12-26. Tell the owner the number. STOP this step if it is over 3,000.
  Save the old rows first. Call 1:
create table audit_backup.league_activity_results as
  select id, roster_ids, payload from public.league_activity where kind = 'matchup_result';
  Call 2, expect the same two numbers (about 50,000; a page view between the calls can add a few):
select (select count(*) from audit_backup.league_activity_results), (select count(*) from public.league_activity where kind = 'matchup_result');
  STOP if the copy is empty or far smaller. Then the repair:

with res as (
  select id, league_id, season, week, payload from public.league_activity where kind = 'matchup_result'
), ns as (
  select a.id, m.sleeper_roster_id as rid, round(coalesce(m.points,0),2) as pts,
    case when jsonb_typeof(m.player_points) = 'object' and m.player_points <> '{}'::jsonb then (
      select round(coalesce(sum((p.value #>> '{}')::numeric),0),2) from jsonb_each(m.player_points) p
      where jsonb_typeof(p.value) = 'number'
        and not (case when jsonb_typeof(m.starter_ids) = 'array' then m.starter_ids else '[]'::jsonb end ? p.key)
    ) end as bench
  from res a
  cross join lateral jsonb_array_elements(a.payload->'sides') s
  join public.league_matchups m on m.league_id = a.league_id and m.season = a.season and m.week = a.week and m.sleeper_roster_id = (s->>'rosterId')::int
  where exists (select 1 from public.league_matchups f where f.league_id = a.league_id and f.season = a.season and f.week = a.week and f.is_final)
), built as (
  select id,
    jsonb_agg(jsonb_build_object('rosterId', rid, 'points', pts, 'benchPoints', bench) order by pts desc, rid) as sides,
    array_agg(rid order by pts desc, rid) as roster_ids,
    max(pts) - min(pts) as margin
  from ns group by id having count(*) = 2 and max(pts) > 0
), changed as (
  select b.* from built b join public.league_activity a on a.id = b.id
  where exists (
    select 1 from jsonb_array_elements(a.payload->'sides') s
    where not exists (
      select 1 from jsonb_array_elements(b.sides) n
      where (n->>'rosterId')::int = (s->>'rosterId')::int
        and (n->>'points')::numeric = (s->>'points')::numeric
        and (n->>'benchPoints')::numeric is not distinct from (s->>'benchPoints')::numeric))
)
update public.league_activity a
set payload = a.payload || jsonb_build_object('sides', c.sides, 'margin', c.margin, 'tie', c.margin = 0),
    roster_ids = c.roster_ids
from changed c where a.id = c.id;

  Check: the count form returns 0, or a handful from leagues viewed since.
  A timeout changes nothing. Try once more, then report.
  To undo it (it also puts back results the site corrected itself since the copy):
update public.league_activity a set payload = b.payload, roster_ids = b.roster_ids
from audit_backup.league_activity_results b
where a.id = b.id and (a.payload is distinct from b.payload or a.roster_ids is distinct from b.roster_ids);

3.16 The missing winners bracket. REWRITES ROWS. Prompt likely (update).
  League d8d9d716-c8d7-4345-a9e5-4ca2bcef7f62, Sleeper 1048253662197391360, season 2024.
  a. Expect 1 row, frozen, no bracket:
select id, frozen_at, metadata ? 'brackets' as has_brackets from leagues where id='d8d9d716-c8d7-4345-a9e5-4ca2bcef7f62';
     Write down frozen_at (2026-11-14 01:11:53 UTC when read).
  b. update leagues set frozen_at = null where id='d8d9d716-c8d7-4345-a9e5-4ca2bcef7f62' and frozen_at is not null;
  c. npx tsx --env-file=.env.local scripts/backfill-league-final-capture.ts --dry-run --limit 1
     It must list only 1048253662197391360 (2024). If it lists another, STOP and put frozen_at back.
  d. The same command without --dry-run, keeping --limit 1.
  e. Expect frozen_at set and a number above 0:
select frozen_at, jsonb_array_length(metadata->'brackets'->'winners') from leagues where id='d8d9d716-c8d7-4345-a9e5-4ca2bcef7f62';
  If e has no bracket, Sleeper may no longer hold it. Put the old frozen_at back and report.

3.17 The draft snapshots (Q6). REWRITES ROWS. Prompt likely.
  a. Rows, 11 on 2026-12-26:
select sleeper_draft_id from on_the_clock_draft_snapshots s
where s.snapshot_version = 2
  and case when jsonb_typeof(s.pulse->'weeks') = 'array' then jsonb_array_length(s.pulse->'weeks') = 0 else false end
  and exists (select 1 from jsonb_array_elements(s.grades) g, jsonb_array_elements(g->'components') c where c->>'key' = 'lineup');
  b. Write a one-time script, dry run by default, --apply to write. It picks rows by that
     condition, saves the old grades to a file first, runs computeDraftGrades
     (lib/on-the-clock/draft-grade.ts) on each row's own stored inputs the way
     lib/on-the-clock/draft-snapshot.ts lines 640 to 659 does, checks that the new market, future
     and trades scores equal the saved ones, skips and reports any row that differs, and writes
     only the grades column. Do not delete a snapshot to rebuild it: that would re-price the draft.
  c. Tests, one Opus review, the gate. Then the dry run, record, --apply.
  d. Check: the query in a returns only the skipped rows. Manager Pulse can show the old score
     for up to 24 hours.
  If scores differ on most rows: do not apply. Report.

3.18 Signal Scout counters. Nothing to run. The first 10:00 UTC (5:00 AM) job on the new code
  DELETES counter rows older than eight days. Before that hour write down:
select count(*) as total, count(*) filter (where game_date < (now() at time zone 'America/New_York')::date - 8) as to_delete from signal_scout_activity_counters;
  It was 196 of 204. After the job to_delete is 0.

3.19 The stuck correction item (Q8). WAITS FOR THE OWNER. Do not run it until they answer. The
  steps after it do not depend on it. REWRITES ONE ROW. Prompt likely. The owner first says the
  week 12 Brief needs no correction about Davis Allen, or corrects it. Then, expect 1 row:
update beacon_brief_moderation set status='approved', resolved_at=now()
where id='406671d0-ed79-40a7-bd40-b82739c4f345' and type='brief_correction' and status='pending'
returning id, status, resolved_at;
  Check: it is gone from Moderation. The article is untouched. Approving that Brief again would
  open a new item.

3.19a Optional prompt sentence about initials. REWRITES ONE ROW. Prompt likely. After 3.5 a.
  Call 1, expect 1 and false (the place to insert is there once, the sentence is not):
select (length(value #>> '{}') - length(replace(value #>> '{}', E'\n\nNEVER CORRECT. ', ''))) / length(E'\n\nNEVER CORRECT. '), (value #>> '{}') like '%INITIALS. When%' from beacon_settings where key='bd_relay_extract_prompt';
  Call 2:
update beacon_settings set value = to_jsonb(replace(value #>> '{}', E'\n\nNEVER CORRECT. ', E'\n\n' ||
'INITIALS. When the post is followed by a line that starts with Initials in this post, that line tells you whose initials the post used. Use the full name it gives in the players list and in the headline. It is the one exception to the post being the only source, and it covers the name only. When a post uses initials or a nickname and there is no such line, copy the initials or nickname exactly as the post writes them and never guess the full name.'
|| E'\n\nNEVER CORRECT. '))
where key='bd_relay_extract_prompt' and (value #>> '{}') not like '%INITIALS. When%';
  Run call 1 again: 1 and true. Read the next few Relays that use initials.

3.20 Remove the Ask BEAM data. DELETES ROWS AND TABLES. Prompt certain. Last schema change.
  Only after the new code has run a day without a rollback. While it waits, go on with 3.23 to
  3.25, then come back here and do 3.21.
  a. Call 1, count and write down (83, 0, 74, 1, 9 on 2026-12-26):
select (select count(*) from beam_queries), (select count(*) from beam_learning_requests), (select count(*) from beam_player_aliases), (select count(*) from beam_settings),
  (select count(*) from guide_entries where page_id='3754909e-98b0-4d57-a2de-fbd4383ac1da');
     Call 2, expect that same page id:
select id, page_key from guide_pages where page_key='ask-beam';
  b. Check that no guide question points at those entries, expect 0:
select count(*) from guide_question_submissions where resolved_entry_id in (select id from guide_entries where page_id='3754909e-98b0-4d57-a2de-fbd4383ac1da');
     Then copy every row that will go, inside the database, one call each:
create table audit_backup.beam_queries as select * from public.beam_queries;
create table audit_backup.beam_learning_requests as select * from public.beam_learning_requests;
create table audit_backup.beam_player_aliases as select * from public.beam_player_aliases;
create table audit_backup.beam_settings as select * from public.beam_settings;
create table audit_backup.beam_guide_pages as select * from public.guide_pages where page_key='ask-beam';
create table audit_backup.beam_guide_entries as select * from public.guide_entries where page_id='3754909e-98b0-4d57-a2de-fbd4383ac1da';
     Check, expect the counts of a, then 1 page:
select (select count(*) from audit_backup.beam_queries), (select count(*) from audit_backup.beam_learning_requests), (select count(*) from audit_backup.beam_player_aliases), (select count(*) from audit_backup.beam_settings), (select count(*) from audit_backup.beam_guide_entries), (select count(*) from audit_backup.beam_guide_pages);
     STOP if any number differs. The copy of beam_queries holds members' questions, so 3.27 has a
     time limit. To undo the drop: recreate the tables and functions from migrations 0195 to 0201,
     then insert from these copies.
  c. Save as supabase/migrations/0432_drop_ask_beam.sql with a header comment, then apply:

drop function if exists public.beam_search_players(text, integer, real);
drop function if exists public.cleanup_beam_queries(integer);
drop table if exists public.beam_learning_requests;
drop table if exists public.beam_queries;
drop table if exists public.beam_player_aliases;
drop table if exists public.beam_settings;
delete from public.guide_entries where page_id in (select id from public.guide_pages where page_key = 'ask-beam');
delete from public.guide_pages where page_key = 'ask-beam';

     Never add cascade. If a drop is refused, something depends on it: STOP and find out what.
  d. NEVER DROP: players.search_name, idx_players_search_name_trgm, the pg_trgm extension,
     try_claim_rate_limit. Leave players.search_last_name.
  e. Call 1, expect 0:
select count(*) from pg_class where relnamespace='public'::regnamespace and relname like 'beam_%';
     Call 2, expect true, true, true:
select exists(select 1 from pg_indexes where indexname='idx_players_search_name_trgm'), exists(select 1 from pg_extension where extname='pg_trgm'), exists(select 1 from pg_proc where proname='try_claim_rate_limit');
     Then search for a player on the site and in Long Shot, and open the Signal Guide.

3.21 Types again, then the second push. Who: orchestrator.
  Repeat 1.21. The diff adds window_days and removes the beam objects and nothing else. Commit
  types with 0432, the snapshot script by itself, then progress.md and the handoff. Run the
  gate (1.22), the clean-tree check (1.24), push, and repeat 2.2. If 3.20 waits a day, do this
  step after it. The new code runs correctly with the old types meanwhile.

3.23 Checks on live behavior. Who: orchestrator in Chrome and with reads.
  - npm run donate:receipts -- --dry lists 0.
  - Open the Draft or Waivers page of a league not synced in the last hour. Then
    capture_attempted_at and capture_completed_at are new for it:
select sleeper_league_id, capture_attempted_at, capture_completed_at, capture_error from leagues order by capture_attempted_at desc nulls last limit 5;
  - Import players into the first AUDIT TEST board (tests replace_ranking_board). The rest of the
    owner's boards stay as they were.
  - On the first load as admin, Accounts, press "Create missing records" once.
  - An hour after a sign-in, the account page's session list names the real browser.
  - A trade share link pasted anywhere draws its picture.
  - No plain network addresses remain after two days, expect 0 and 0:
select (select count(*) from on_the_clock_ip_budget where regexp_replace(ip_key, '^(pulse|sync):', '') !~ '^[0-9a-f]{64}$'), (select count(*) from on_the_clock_lookup_attempts where key !~ '^[0-9a-f]{64}:');
  - Every scheduled job in cron_runs succeeds for a full day.
  - Tuesday 2026-12-29 after 10:00 UTC the derived job reports waiverBoards for week 17: 24
    saved; 0 deferred, incomplete and failed.
  - A Brief draft stored before the deploy asks for no missing-data tick. Read its warnings.

3.24 One supervised account deletion. DELETES AN ACCOUNT. With the owner present, on a throwaway
  account they make and name. Before deleting: it has a photo and a bookmark, both of which it
  can change. Keep that session open in another browser. The owner deletes the account in admin,
  under Accounts. Check: the newest row in account_deletions has state finished, no failed step
  and 0 orders; the old browser session cannot upload a photo or save anything.
select account_id, state, failed_step, cardinality(order_ids) as orders, started_at, finished_at from account_deletions order by started_at desc limit 3;
  Never use a real member's account. If a real member's account is deleted while the 3.20 copies
  exist, do 3.27 at once, because their questions are in one of them. If it stops half way, do not delete rows by hand. Report.

3.25 Checks only the owner can do.
  - Screen reader pass: trade builder, sign-in forms, board limit pages, Positional WAR table.
  - The 14 sign-in tests in audit/fix/reports/build-0034.md.
  - Hero label at 360 px wide and the donate share card.
  - Share links pasted in Discord and X.
  - WAITS FOR THE OWNER (Q9): the 15 Stripe test mode cases in audit/fix/reports/build-M-WF-commerce.md.
  - Read, then delete in admin, the two old messages from the About and author forms.
  - Confirm week 18 kickoff times once week 17 is done.
  - Delete the test boards and anything else in audit/TEST-DATA-TO-DELETE.md, together.

3.26 Final records. Who: orchestrator. Update progress.md and the handoff with every count and
  result. Commit and push. git status --short prints nothing. Then the plain final report,
  naming anything skipped or unverified, and saying that the copies in audit_backup still exist.

3.27 Remove the copies. DELETES ROWS AND TABLES. Prompt certain. WAITS FOR THE OWNER: when they are
  satisfied and no rollback is expected, and no later than 14 days after 3.20.
  Call 1, write the list down:
select tablename from pg_tables where schemaname='audit_backup' order by 1;
  Expect only: beam_guide_entries, beam_guide_pages, beam_learning_requests, beam_player_aliases,
  beam_queries, beam_settings, league_activity_results, relay_address_posts, relay_address_relays,
  relay_address_teams, relay_prompt_before_0431. STOP if anything else is in it.
  Call 2 (cascade here reaches only the copies, nothing refers to them):
drop schema audit_backup cascade;
  Call 3, expect 0:
select count(*) from pg_namespace where nspname='audit_backup';
  Record it in the handoff, commit and push.

EXPECTED, NOT A FAULT, IN THE FIRST DAYS
- Source shift emails some nights (1 to 3 boards).
- The league relay's first run may post moves of the last 24 hours, once.
- Manager Pulse, Ledger, Power Pulse and Blueprint results rebuild when first viewed.
- On The Clock limit counters restart once.
