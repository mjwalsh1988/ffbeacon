# Current work: Mock Draft Rooms build (started 2026-12-30)

Plan: docs/mock-draft/mock-draft-plan.md (task prefix MD-T, stages 0 to 7;
stage 8 is separately approved and NOT part of this build). Task lines:
progress.md, heading "Mock Draft Rooms build". Read the plan, this section and
that progress heading first when resuming.

## BUILD RULES FROM THE OWNER (2026-12-30). DO NOT REMOVE OR EDIT THESE RULES UNTIL THE WHOLE MOCK DRAFT BUILD IS DONE (every MD-T task complete, stage 7 finished, final report given).

1. The lead session is the orchestrator and project manager. It hands out
   tasks and does not build features itself.
2. Sonnet sub-agents do execution, build and code tasks. Opus sub-agents do
   complex code tasks, reviews, audits and research. Never a Fable sub-agent,
   never a named agent, never team_name.
3. Every task has three sub tasks: build, review, review fixes. After each
   build task an Opus sub-agent reviews that work. When the reviewer comes
   back, a NEW sub-agent resolves the findings. Only when the fixes are in is
   the task marked done. If the review has no findings, the fixes sub task is
   marked "none needed".
4. progress.md is updated after every sub task (build, review, fixes), so it
   is always current if the connection drops or a session limit is reached.
   One atomic task per entry.
5. handoff.md (this section) is updated whenever the state a new session
   needs has changed: what is running, what is next, what waits on the owner.
6. Destructive SQL (drop, delete, truncate, destructive alter, removing a
   policy) and destructive migrations are NOT run by the lead or any agent.
   They are saved in the "Waiting for the owner at the computer" list below
   and run only when the owner is present. Additive migrations (create
   table, create function, create policy, add column) may be applied.
7. Do not message the owner after each sub-agent finishes. Message the owner
   ONLY with questions, or with the final report when the build is done.
8. Run the full gate (typecheck, lint, npm test --silent, build) as few
   times as possible. Wait until the task or stage in hand is ready and its
   browser checks and their fixes are done, then run the gate once. During
   iteration use targeted checks only (tsc, eslint on touched files, the
   touched test files). Never the dot reporter.
9. Be efficient with the owner's time, tokens and context: small focused
   agents, briefs that point at files, no repeated reads, no redundant runs.
10. Standing project rules still apply (CLAUDE.md): one shell command per
    call, ASCII punctuation, American English, Signal Sheet tokens, WCAG 2.2
    AA, no hidden data on phones, Eastern time through lib/datetime.ts,
    source and format resolution, guard tests never edited to pass, design
    spec (Opus) before a new visual build, clean up test rows only with the
    owner present, commit at the end of a stage on main, never push, never
    create a branch, no Claude attribution in commits.
11. Only the lead runs the full gate, npm run build and git commit. Agents
    share one working tree, so parallel agents get disjoint files.
12. Added by the owner 2026-12-31. The owner is often away from the
    computer, and a sub-agent request that needs approval (most often a
    database call that writes, even inside begin and rollback) waits and
    then expires after about 10 minutes. Every sub-agent brief must carry
    this rule (it is also in docs/mock-draft/agent-rules.md): if a request
    does not return or did not apply, send it again ONCE; if it still does
    not return, do not wait or loop: finish everything else and list that
    check in the report as unverified with the exact SQL, so the lead can
    run it later. The lead watches for an agent that runs far longer than
    its peers, messages it to resend and hand back, and replaces it with a
    fresh agent if it stays silent.

## Mock draft: decisions

ANSWERED by the owner 2026-12-30: D1, D2, D3, D4, D6, D8 and D9 as the plan
recommends. D5 per plan 12.19. D7 changed: picks, seats and room settings are
kept forever (they feed a future FF Beacon ADP), the results page stays as
long as the picks do, chat is deleted after 30 days, the pool snapshot at the
end of the draft, and only rooms with no pick at all are removed after 24
hours. Plan section 21.2 has the full text and overrides 12.7 and the
retention line in section 15. The owner also confirmed: names on old results are kept, and a
deleted account has its name removed from old seats.

Task id clash fixed: plan sections 12.16 and 12.17 reused MD-T070 to MD-T073,
which stage 5 (chat) also uses. Injury history is now MD-T100 (derived table
and script) and MD-T101 (flag levels and card section). Computer team plans
are MD-T102 (weights and tests) and MD-T103 (lobby control and tags).

Migration numbers: the plan says 0432, but the audit used up to 0453. Mock
draft migrations start at 0454.

BUILD RULE 13 (owner, 2026-12-31, in force until the owner says they are
back): the owner is away overnight. No migration is applied and no SQL
that writes is sent, by the lead or by any agent, because the approval
request would sit unanswered. Migrations are written as numbered files in
supabase/migrations/ and collected in the list below; code is built
against them with hand typed stand-ins marked REMOVE WHEN TYPES ARE
REGENERATED. Get as far as possible, and when the only work left needs a
migration applied, STOP and wait. In the morning, with the owner present:
apply the saved migrations in order, regenerate lib/database.types.ts,
remove the stand-ins, run the held writes, then carry on. The same text is
in docs/mock-draft/agent-rules.md.

Saved for the morning (keep this list current):
- A later additive migration must correct the seed in 0456 (it seeds the
  High risk total as 12; the live row already holds 16) and the 24 hour
  comment from 0467 (the rule is 72 hours). Never edit 0456 or 0467.
- 0468 (room functions) and 0469 (Realtime policy) ARE applied. Saved, not
  applied: supabase/migrations/0471_mock_draft_undo_order.sql. Then run the
  rolled-back behavior test at the end of
  docs/mock-draft/reports/MD-T038-039-build.md, then
  scripts/mock-draft-race-check.ts (it leaves one finished room; delete it
  with the owner present using the two statements it prints).
- Being written 2026-12-31 night (fix agent for MD-T038): 0471 is edited
  and supabase/migrations/0472_mock_draft_function_fixes.sql is new (owner
  check on computer picks, recheck under the lock, pick number on a pick,
  the lobby settings function, the 0456 seed and 0467 comment
  corrections). Neither is applied. The full run list is the Morning run
  list in docs/mock-draft/reports/MD-T038-039-fix.md (or -review.md if the
  fix report is missing). 0473 is reserved for the room service agent.
- The room service types changed functions by hand in one file under
  lib/mock-draft/server/ marked REMOVE WHEN TYPES ARE REGENERATED.
- After 0471 and 0472 are applied and types regenerated: delete
  lib/mock-draft/server/pending-types.ts and its use in results.ts. Do not
  turn on the worker or the cleanup job before 0472 is applied.
- After 0471 and 0472 are live, add the mock draft rooms step to
  lib/account-deletion/delete-account.ts (exact edit in
  docs/mock-draft/reports/MD-T041-042-review.md), then run the 13 morning
  checks listed there.
- After 0471 and 0472 are live, schedule the two cron routes (exact
  entries in docs/mock-draft/reports/MD-T044-045-build.md); they are built
  but not in vercel.json.
- 0473 is now taken: saved results (grades and lineups stored when a
  draft completes), being written by the MD-T059 fix agent, not applied.
- 0474 is taken: the chat event change (senderKey) and chat functions,
  being written by the MD-T070 agent, not applied.
- RELEASE ORDER: all four saved migrations are applied BEFORE any of this
  code is pushed or deployed (0474 first or room owners get a 503). After
  0474 run the NEW 133 row text and the 43 row chat test from
  MD-T070-fix.md, not the 31 row one.
- MORNING ORDER: apply 0471, 0472; run the 133 row behavior test from
  MD-T038-039-fix.md (it must run BEFORE 0474); apply 0473, then 0474;
  regenerate types; remove the stand-ins in
  lib/mock-draft/server/pending-types.ts; run the 31 row chat test from
  MD-T070-build.md; then the lock proof, the race check, the
  account deletion step and the cron schedules. Check each fix report for
  later edits to a saved migration before applying it.
- Next free migration number: 0475.
- (add each further saved migration file here)

## Mock draft: owner back 2027-01-01

The owner is back and approved applying 0471 to 0474 now. Build rule 13
(overnight) is LIFTED; rules 1 to 12 stay. Owner decisions are in plan
section 21.4. New work from them: MD-T110 re-center grades, MD-T111 public
share card (design spec first), MD-T112 terms sentences and profile bio
line, MD-T113 tools registration, entry points and ad bars, MD-T114 Run it
again carries every setting. Setup from a league is dropped (future idea).
Goal: finish the build today.

MIGRATIONS 0471 to 0474 ARE LIVE (2027-01-01), types regenerated, stand-ins
removed. 0475 mock_draft_shares is also LIVE. 0476 (seat mode format check) is also LIVE. 0478 (chat closes 30 minutes after the finish) is LIVE; 0477 belongs to the auto pick round 3 agent (check progress.md). Next free migration number: 0479.
Still owed: lock proof, race check, cron schedules, real room browser and
screen reader passes, the one gate, the commit. The switch is still OFF.

OWNER RULE 2027-01-01: finish with every mock draft switch ON and both cron
jobs scheduled, so the push launches the feature. Turn the feature switch
on in admin (never by SQL, so caches refresh) before the browser pass, and
leave it on. This replaces the earlier keep the switch off notes.

REMIND THE OWNER AFTER THE PUSH (their tasks, do not do them): move Mock
Draft after On The Clock in /admin/site-layout (all three lists); publish a
staff ranking board.

OWNER PRIORITY 2027-01-01 (plan 21.4 item 13): the computer auto pick must
build logical teams, respect injuries, make each mode (rebuilder, balanced,
competitor) behave as named, and keep modes modular so new ones (redraft,
chopped, rookie) load as profiles. Audit task MD-T115; the browser pass and
final reviews must include it, used as a real user would.

THE FEATURE SWITCH IS ON (set in admin 2027-01-01). Test rooms in the live
database to delete with the owner before the push: 956mb5u3nd, n13ex1wjg5,
8jvdom1o3s, qgqfpguiiw, 8m54xgkgf1, 2j5mwcfurv, k97z7gwk84, cypxczknn8,
wktjqy3982 (plus any from later browser passes, listed in
progress.md under MD-T091).

STATE 2027-01-01 evening: migrations 0471 to 0483 are all LIVE (next free 0484; MD-T128 may take it). Built, reviewed, fixed since the owner returned: shared grading
(MD-T110, grades shown C- and spoken C minus, MD-T116), public share card
(MD-T111), legal copy (MD-T112), tools registry and ad bars (MD-T113), Run
it again (MD-T114), chat lobby to 30 minutes after the finish (MD-T117),
computer auto pick profiles and three fix rounds (MD-T115). Both cron jobs
are scheduled in vercel.json. STILL OWED, in order: browser pass 2 (running;
check speed of computer picks, chat between two browsers, everything fixed
since pass 1), fixes from it, final reviews MD-T093 (implementation,
accessibility, security; include MD-T115 round 3 loosened bounds, MD-T114,
MD-T116), MD-T063 bundle and disk measurement, the lock proof and race
check, ONE full gate (typecheck, lint, npm test --silent, build), delete
test rooms with the owner, commit on main (no push, no attribution), final
report with the owner reminders. Owner decisions are in plan 21.4 items 1
to 18.

ADDED 2027-01-01 late: owner approved premium visuals (plan 21.4 items 25
and 26): build every idea in docs/mock-draft/design-spec-3.md plus the lead
list in item 26, before launch, each reviewed and fixed, THEN the last
browser check, the full gate, test room deletion with the owner, commit.
Other owner rulings today are plan 21.4 items 19 to 24 (accepted auto pick
shortfalls, rebuilder 1 to 3, autopick ends only on a pick or Take back
control, muted Draft buttons off the clock, permanent removal MD-T119,
blocked words saved MD-T122).

VISUALS BUILD ORDER (see progress.md MD-T123 to MD-T127): spec is
docs/mock-draft/design-spec-3.md. MD-T124 results side, MD-T125 live room,
MD-T126 three new features, MD-T127 other pages; each gets an Opus review
and a fix agent; then the last browser check, measurements, full gate.
Test rooms qawv0a6c3k and so9tfr1p9w added to the delete list (the admin
account is at the 3 open rooms cap until rooms are closed). Migrations 0471
to 0485 are LIVE (next free 0486). Gate note: tsc needs more than 4 GB.

STATE 2027-01-01 night: built, reviewed and fixed: MD-T119 permanent removal,
MD-T124 results visuals, MD-T125 live room visuals, MD-T126A and B nine
new features, MD-T128 grade sentence and pick facts, MD-T129 loading page.
RUNNING: MD-T127 other pages, browser pass 3. OPEN OWNER QUESTIONS: make
room creation one save (L9 in MD-T129-fix2.md, lead pick yes, migration
0485); Queue or Target (lead pick Queue, code keeps Queue). THEN: fixes
from pass 3, MD-T063 measurements, lock proof and race check, ONE full
gate (npm run typecheck now has 8192 MB), delete test rooms with the
owner, commit on main (no push, no attribution), final report with owner
reminders (site layout order, staff board, practice drafts in the draft
value model, stray file named nothing in the Git folder).

## Mock draft: state

Updated 2027-01-01 early morning (overnight run). progress.md has every
task line; this is the summary. Build rule 13 is in force: no migration
and no SQL write until the owner says they are back.

- Stages 0, 1, 2: done.
- Stage 3 (server): tables done. Functions 0468 and Realtime policy 0469
  applied. Saved, NOT applied: 0471, 0472 (function fixes, lobby settings),
  0473 (stored results), 0474 (chat). Room service (MD-T041, T042), routes
  (MD-T043, 34 routes plus 5 chat routes), worker and cleanup crons
  (MD-T044, T045, built, NOT scheduled), settings page (MD-T046): built,
  reviewed, fixed. None of it has run against a real room.
- Stage 4 (room screens): ALL BUILT, reviewed and fixed, including
  MD-T052 the room shell, /mock-draft/[code], /mock-draft/new, and
  MD-T052B and T052C: the results page, /tools/mock-draft with Your mock
  drafts, the share picture (members only), the gated listings.
- Stage 5 (chat): MD-T070 server, T071 panel, T073 reports admin page:
  done. Stage 6: done, MD-T077B included.
- Injury history: MD-T100 and MD-T104 done and live.
- Cross-check with no file mid-edit (2027-01-01): tsc clean, 3,528 mock
  draft, guard and naming tests pass, eslint clean on the six folders.
- NOT BUILT, needs owner answers: setup from a league (odd lineups,
  rounds, redraft leagues). Entry points that can wait: home card,
  footer, search, Draft Room and On The Clock buttons.
- NOT STARTED, all need the saved migrations applied first: MD-T063 disk
  and bundle measurement (needs the production build), Stage 7 (load
  test, browser pass, screen reader pass, final reviews, delete test
  rows with the owner).

Nothing has run in a browser or against a real room. STOPPED here on
2027-01-01: no agent is running. Wait for the owner (build rule 13), then
follow the morning order below.

Owner notes to raise in the final report: the grading scale (an average
team is a D plus, about 1 in 4 an F); people in a room can see a member
bio and join month; terms and legal copy for mock drafts (sentences in
MD-T075-077-review.md section 3); who may see the share picture
(MD-T052B-fix.md); a staff board must be offered at launch or the Plus
page sentence about staff boards is untrue; setup from a league.

No gate has been run and nothing is committed. Run one gate (typecheck,
lint, npm test --silent, build) at a quiet point with no agent mid-edit,
after removing lib/mock-draft/zz-measure.test.ts if it still exists.
Never push.

## Mock draft: waiting for the owner at the computer

- ANSWERED 2026-12-31, choice A: High risk means all three seasons, or two
  seasons with 16 or more games missed in total (plan 21.3 item 10). The 2024 and 2025 history is loaded
  (21,095 rows) and the levels were rebuilt live on 2026-12-31 with the
  new rule.
- Otherwise no open question as of 2026-12-31. The owner answered nine decisions
  that day; they are in plan section 21.3 (nflverse history for 2024 and
  2025 approved as MD-T104; a completed draft is final; a paused room
  closes after 72 hours, not 24; publish_board holders get ranking boards
  without Beacon Plus; the Plus switch stays on by default; rookie pick
  limits; no confirm step when the owner fills an empty team; chat spoken
  by default; a failed injury rebuild does not alert).
- Migration 0467 has a column comment that says 24 hours for the paused
  room close. The rule is 72 hours and lives in settings; correct the
  comment in a later additive migration (comment on column).
- Injury tables were filled on 2026-12-30 (2,520 players, 2026 only).

## Mock draft: notes for the next session

- Realtime research is in docs/mock-draft/research/realtime-and-limits.md.
  Three changes to the plan come from it and every later brief must carry
  them: (1) the Realtime policy helper keeps EXECUTE for authenticated, or
  every join fails with 42501; this is the one exception to the revoke rule
  (MD-T039). (2) realtime.send swallows its own errors, so a pick can commit
  with no event: the room also runs a slow version check every 20 to 30 s
  besides the gap check (MD-T052). (3) access is checked only at join, so
  closing a room sends a closed state event and the browser leaves
  (MD-T041, MD-T052). Leave Allow public access on in Realtime settings,
  On The Clock needs it.
- A closed room is closed_at timestamptz on mock_draft_rooms (null means
  open); the rooms migration must add it. Status values stay lobby, live,
  paused, complete.
- Rookie picks: a pick row stores only the class year and a commit sequence
  (seq); the number shown is derived by ordering rookie picks by seq. The
  browser sends the token r:{classYear} to take the next one.
- Tables are applied: migrations 0456 to 0463. The schema contract is in
  docs/mock-draft/reports/MD-T030-037-build.md. 0464 (projection_source on
  draft_value_targets) is applied too. 0465 (injury history tables) is
  applied too. 0466 (role change
  functions) and 0467 (table fixes) follow; 0468 and 0469 are reserved for
  MD-T038 and MD-T039. Next free number after those: 0470.
- Owner edits (change, remove, roll back) stop when a draft completes. A
  completed draft is final, which also protects the future ADP.
- Worker must also catch a computer team left on the clock with no deadline
  (a member deleted their account in a no-timer room).
- The design spec is final: docs/mock-draft/design-spec.md. Section 23 is
  the UI build order, section 20 the file owners, section 21 the data gaps
  server tasks must cover (why a room paused itself, a Shift and R setting
  column on mock_draft_member_views, a watcher member key in the types and
  chat event, projected week count, player slug and results photo id).
- Agents stall when the owner is away: an execute_sql call that writes
  (even inside begin and rollback) can wait for approval and expire after
  10 minutes. Briefs must say: if a database request does not return, do
  not wait or loop; finish the rest and list the check as unverified.
- Not yet proven: a real member websocket join on a private channel, live
  presence, token refresh. Test in MD-T039 with the owner signed in.
- Lead ruling for MD-T012: is_admin counts as holding the Admin system
  role, so the owner shows the Admin badge.

# Earlier work: audit fix phase (started 2026-12-25)

The live handoff for the code base audit fixes is audit/HANDOFF.md. Read it
first when resuming. It holds what is done, what is running, what waits on the
owner, and the database steps that wait for the push. The owner's decisions
are in audit/DECISIONS.txt and each issue has a brief in audit/fix/issues/.
Task lines: progress.md, entries AUDIT-01 and AUDIT-FIX-*.

The Beacon Plus handoff below is kept because it still lists open items.

# Handoff: Beacon Profile removal, Ask BEAM switch, Beacon Plus

Started 2026-12-23 from the owner's prompt (Downloads/beacon-plus.txt). The
previous handoff (League Pulse integrity fixes) was complete and is in git
history. Task lines: progress.md, heading "Beacon Profile removal, Ask BEAM
switch, Beacon Plus".

Working rules for this build, from the owner:
- The lead session orchestrates and reviews first. Sonnet sub-agents build,
  Opus sub-agents research, review and audit. Never a named agent.
- Update progress.md and this file after each atomic task.
- Commit at the end of each stage. Never push unless the owner says so.
- Open questions go to the owner in chat, grouped, in plain words. Stop and
  wait for the answers. Never leave questions only in a file.

## State

| Task | Status | What |
| --- | --- | --- |
| BP-01 | done | Three Opus audits |
| BP-02 | done | Ask BEAM master switch, stored off, migration 0397 applied |
| BP-03 | done | Beacon Profile removed from the code |
| BP-04 | done | Opus review of BP-02 and BP-03, findings fixed |
| BP-05 | done | Beacon Profile database cleanup, migration 0407 applied, both buckets removed, guide entries deleted and reworded, types regenerated |
| BP-06 | done | Beacon Plus: owner answers, docs/beacon-plus-plan.md, migration 0398 applied, types regenerated |
| BP-07 | done, lead reviewed | Pure rule modules in lib/membership/ (142 tests). Lead added: a season ending before the program start is never sold, a season window never starts before the program start, a remainder under 50 cents is waived (waivedCents), renewal reminder default 21 days. Opus review still owed (fold into the Stage B review). |
| BP-08 | done | docs/beacon-plus-design.md: the design and final copy for /plus, checkout, the locked Game Plan, ads, the menu mark and /my-beacon/membership. Section 8 lists old "no subscription" copy to change. Stages C and D build from it. |
| NAV-01 | done, committed | Phone menu sub menus fixed, menu descriptions shortened, Opus reviewed and followed up. Own commit, not pushed. Not yet checked: Beacon Brief category lines wrapping on a phone. |
| BP-09 | running | Stage B part 1 (Sonnet): membership orders through the store: types, products, locked and recurring coupons, settings, store reads, access, eligibility, grants, perk codes, fulfill (called from markPaidIfWon), emails, app/actions/membership.ts. lib/membership/renewal-start.ts is left as a marked stub for part 2. |
| BP-10 | next | Stage B part 2 (Sonnet): Stripe subscriptions, webhook events, renewals, cron, emails |
| BP-11+ | later | Stages C (customer pages), D (gate, preview, ads), E (admin), F (testing) |

- Stages A and the commits so far: 0398 and the plan are NOT committed yet;
  commit them with Stage A once BP-07 passes review.
- Agents share one working tree. Only the lead runs npm run build and commits.
- TEST_STRIPE_SECRET_KEY was not in .env.local on 2026-12-23 (owner told).
  Needed only for Stage F. Run the dev server with STRIPE_SECRET_KEY set from
  it in the process environment; never edit .env.local for the test.
- No publishable key is needed: checkout is Stripe's hosted page.
- ANSWERED by the owner 2026-12-23: (1) approved, the mid-season season pass
  takes 7.50 off for every season month already gone, starting in October
  (September stays full; October 29.99, November 22.49, December 14.99,
  January 7.49 on a 44.99 list). (2) approved, 21 days. (3) the owner says
  TEST_STRIPE_SECRET_KEY is now in .env.local.
- Stage A and Stage B part 1 are COMMITTED (not pushed), gate passed. BP-09
  is done. Running after that commit: BP-10 (Sonnet, Stage B part 2 plus the
  new season price rule), BP-11 (Sonnet, Stage D gate, preview, ads, menu
  mark, copy), and an Opus review of the committed Stage A and B1 writing its
  findings to the session scratchpad file review-b1.md. Then: a fix agent for
  the review findings, Stage C (customer pages: /plus, checkout,
  /my-beacon/membership), Stage E (admin members, settings, analytics),
  Stage F (testing).
- Opus review of the Stage A/B1 commit is DONE: 4 must fix, 10 should fix, 8
  optional, in the session scratchpad review-b1.md
  (C:\Users\mjwal\AppData\Local\Temp\claude\s\588894711782\scratchpad\review-b1.md).
  Must fix 1 (the coupon trigger refused expired -> paid, live on prod) is
  FIXED by migration 0399, applied 2026-12-23, file saved, uncommitted.
  Still to fix by an agent once B2a is back: a season order paid after its
  season ended; two upgrade orders using the same credit; the upgrade
  revoke-then-insert with no retry; then the should-fix list. Asked the
  owner: a yearly plan made free by a 100 percent coupon gets no Premium
  Review (lead pick), and a season payment landing after the season is
  flagged for the admin to refund (lead pick).
- D3 (menu mark and copy) is DONE, uncommitted, not yet lead reviewed or Opus
  reviewed: typecheck and lint clean, 935 tests. Mark shows whenever the
  premium switch is on (outline version for members), also on the phone
  bottom bar. Terms has a new "Beacon Plus memberships" section. Open items:
  no browser check of the mark on the narrow bottom bar; legal wording needs
  the owner's read; the Privacy page has no section on membership data yet
  (Stripe customer id, subscription state) and needs one.
- B2a (Stripe subscription module) is DONE, uncommitted, not yet reviewed:
  lib/membership/stripe.ts exports createSubscriptionForOrder(admin, {id})
  (created, existing, not-needed, no-card, past-renewal, superseded; throws
  when retryable), cancelSubscriptionNow(admin, row, reason, by?),
  cancelSubscriptionAtPeriodEnd, resumeSubscription, changeRenewalPlan(admin,
  row, plan, by?), ensureStripeCustomer. A newer purchase cancels any earlier
  live renewal. Webhook rules: fulfill invoice.paid only when billing_reason
  is subscription_cycle; Stripe status trialing counts as active; read
  current_period_end from the subscription items. Open: a failed cancel on
  refund only logs subscription_cancel_failed; the cron should retry it.
  B2b (webhook, Sonnet) launched next.
- D1 (Game Plan gate and locked page) is DONE, uncommitted, not reviewed:
  lib/membership/copy.ts, game-plan-gate.ts, locked-notice.ts,
  components/membership/locked-game-plan*.tsx, example-game-plan.tsx,
  game-plan-includes.tsx. Open: a non-member who orders a team review gets
  the full Game Plan snapshot in orders.context, readable through the API
  under their own RLS (decide: strip it from the owner-readable column or
  accept); switching the feature on after the date can serve cached full
  share images for about 25 hours; signed-out and between-season states are
  untested. D2 (ads, Sonnet) launched next.
- IMPORTANT: the context monitor hook reports the LEAD session's usage to
  sub-agents, so once the lead is past about 77 percent every sub-agent is
  told to stop after a few tool calls (one stopped at 5 calls and 87k
  tokens). A fresh lead session fixes this. Until then every brief must say
  the hook figure is the lead's and to keep working.
- D2 ads split in two: D2a (Sonnet, running) builds lib/membership/offers.ts
  and the ad components under components/membership from design lines 772 to
  937, no page edits. D2b (not launched) wires them: one slot at the end of
  LeagueShell keyed by league tab (design 4.8), BlueprintFeatureStrip on the
  static home page plus a signed-in paragraph in CockpitHome (4.3),
  blueprint-cta.tsx NEW_UNTIL removed (4.4), PostDraftOffer (4.10), the
  member Game Plan page (4.9). With sales off every page must stay exactly
  as today. No membership ad for a member or a reader with a pending
  membership order.
- D2a is DONE, uncommitted, not reviewed: lib/membership/offers.ts
  (offerFor, LEAGUE_TAB_OFFERS), lib/datetime.ts formatEasternLongDate, and
  components/membership/plus-home-strip.tsx, plus-overview-block.tsx,
  plus-league-note.tsx, review-row.tsx, review-league-note.tsx (plain props,
  nothing wired into a page yet). The home strip takes the old strip's
  preview as a prop. D2b wiring is still to launch.
- B2b (renewal webhook events) is DONE, not Opus reviewed:
  lib/membership/renewals.ts, notify.ts, lib/email/membership-emails.ts, the
  webhook route handles invoice.paid, invoice.payment_failed,
  customer.subscription.updated and .deleted. Open: when Stripe's deleted
  event beats our own row update during an upgrade or plan change the reason
  reads "customer" and an ended email goes out (set cancel_reason on the row
  BEFORE calling Stripe); the emails link to /my-beacon/membership, which
  does not exist yet (Stage C); a paid renewal whose fulfillment failed needs
  the repair cron (B2c); grace starts at past_due_since.
- 2026-12-23 STOPPING POINT for a fresh session. Everything above was run
  through the gate and committed as one commit (not pushed). The lead fixed
  one guard failure after D1: refuseLeagueView in
  components/league-view-refused.tsx takes a fourth argument, a rewrite of
  the sign-in notice, which the Game Plan page uses for the membership words.
- The context hook ~/.claude/hooks/gsd-context-monitor.js was changed at the
  owner's request: silent for sub-agents, warning at 12 percent remaining,
  critical at 6. If a sub-agent still reports a context warning early, the
  sub-agent detection in that file (agent_id, agent_type, transcript path)
  needs another look.
- OWNER DECISIONS, ANSWERED 2026-12-23 (final, do not ask again; also in
  docs/beacon-plus-plan.md under "Owner decisions, 2026-12-23"):
  A. Coupons and the included review. Only a membership a coupon makes
     FREE (nothing left to pay) includes NO team review of any kind. A
     coupon that only discounts the price still includes the review of the
     plan's tier (Basic with a season pass, Premium with a year), confirmed
     by the owner. For the free case, checkout says so clearly at the
     time of purchase, and offers an "upgrade" toggle to add a Basic Review
     or a Premium Review as an add-on at a discount. The discount is 10
     percent by default and the percentage is editable in admin (membership
     settings). Add-on prices come from the products table, never a literal.
     This sits beside the earlier rule for mid-season reduced prices (no included
     review, with a toggle to pay full price and get it).
  B. A season pass payment that lands after its season ended moves to the
     NEXT season automatically (no refund flag). Admin gets a button on that
     order that sends the customer an email saying the payment was applied
     late and that their access covers the next season, with its dates. The
     email is sent only when the owner presses the button, once, and is
     logged as a membership event.
  C. The Game Plan snapshot saved with a team review order moves off the
     customer-readable orders.context into a place only the admin (service
     role) can read. Needs a migration plus a backfill of existing orders.
- NEXT SESSION, in order: (1) build decisions A, B and C above (A touches
  perks.ts, pricing.ts, checkout and the settings; B replaces must-fix item
  2 of the review; C is a migration); (2) Opus fix agent for
  the three remaining must-fix items and the should-fix list in review-b1.md
  (copy that scratchpad file into the new session's brief early, the
  scratchpad can be cleared); (3) B2c housekeeping cron and the cancel,
  resume, change-plan actions with their emails; (4) D2b ad wiring; (5) Opus
  reviews (implementation, accessibility, security) of B2a, B2b, D1, D2a,
  D3, none of which has been reviewed beyond the lead's gate; (6) Stage C
  customer pages /plus and /my-beacon/membership; (7) Stage E admin under
  /admin/membership; (8) Stage F testing with TEST_STRIPE_SECRET_KEY and
  test clocks, the browser pass, then the live webhook event list; (9) a
  Privacy page section on membership data; (10) BP-05 after a push.
- LESSON: a context monitor hook stops sub-agents at about 77 percent, and
  two big Sonnet briefs died after only reading. Keep every agent brief
  narrow, name the exact files to read, and split stages into pieces.
- State at the last update (all uncommitted on top of the Stage A/B1 commit):
  new season price rule done in seasons.ts with tests; stripeRequest accepts
  DELETE. Running: B2a (Sonnet) lib/membership/stripe.ts, the session body
  change, renewal-start, refund cancel; D1 (Sonnet) Game Plan gate and locked
  page; D3 (Sonnet) menu mark and copy; Opus review of the commit writing
  review-b1.md in the scratchpad.
- Still to launch, in this order: B2b webhook events invoice.paid,
  invoice.payment_failed, customer.subscription.updated and .deleted in
  lib/membership/renewals.ts with their emails (per-invoice dedupe on the
  failed email; test-db needs unique stripe_invoice_id); B2c housekeeping
  (repair, expiry and renewal reminders, grace end; IssuedPerkCode needs a
  created flag so a code is emailed once; access.ts grace window reads the
  own subscription row) plus the customer actions cancel, resume, change
  plan and their emails; D2 ads (after D1; spec sections 4 of the design
  doc, components/membership, sales.enabled off means no membership ads, the
  home page is static so use settings and isFeaturePremium only); the fix
  agent for review-b1.md; Stage C; Stage E; Stage F.
- Earlier question text, kept for the record (asked 2026-12-23, both are admin
  settings): (1) from October the reduced season pass (37.49) costs more than
  paying monthly for the months left (31.96); the design agent suggests 7.50
  off per season month already gone (15.00 off in October). (2) renewal
  reminder moved from 7 to 21 days for season and yearly because some states
  want 15 to 45 days of notice on yearly renewals.
- Stage B part 2 brief (not yet written into a prompt): lib/stripe/client.ts
  gains DELETE; lib/membership/stripe.ts (ensure Stripe Customer in
  stripe_customers, ensure Stripe Product by fixed id per plan, add customer
  and payment_intent_data.setup_future_usage=off_session to a membership
  order's Checkout session, createSubscriptionForOrder with trial_end = the
  paid period's end (season: the August 1 after the covered season starts),
  price_data from renewalAmount, default_payment_method from the paid
  PaymentIntent, idempotency key by order id, metadata product
  ffbeacon_membership); cancel at period end, resume, immediate cancel on
  upgrade or full refund, downgrade as a price and interval change with no
  proration; webhook events invoice.paid (renewal order unique on
  stripe_invoice_id, markPaid path, grant, perk, receipt then code email),
  invoice.payment_failed (past_due, email), customer.subscription.updated
  and .deleted; cron steps in the hourly order-maintenance run: repair
  fulfillment for paid membership orders missing a period, code or
  subscription, expiry reminders, renewal reminders, end access after
  graceDays; emails for each; tests. The existing webhook test asserts
  invoice.paid is unhandled and must be updated legitimately.

## Session 2 (2026-12-23, later the same day)

Read this block first; it is newer than everything above.

- Migrations 0400 (order_admin_snapshots, service role only: the full Game
  Plan view of a team review order) and 0401 (grant_membership_period, a
  one-transaction grant under a per-account lock; uniq_orders_open_membership,
  one open membership order per account; membership_periods
  .replaced_by_order_id) are APPLIED to production, files saved, types
  regenerated. Policies and grants checked: anon and authenticated can
  neither read the table nor execute the function.
- lib/membership/types.ts MembershipContext gained optional freeByCoupon,
  reviewAddOnKind, movedFromSeasonYear.
- Decision A as built: "free by coupon" = the membership price (list minus
  the mid-season reduction) less the coupon is zero or under 50 cents, before
  any upgrade credit. Then no included review; the buyer may add ONE review
  (Basic or Premium) at the review product's live price less
  settings.perks.freeAddOnDiscountPercent (default 10). The coupon never
  comes off the add-on. Action input is reviewAddOn: basic, premium or null.
- Decision C as built: orders.context.blueprint keeps generatedAt, overall,
  statusLabel, modelVersion; the view lives in order_admin_snapshots. Readers
  fall back to the legacy context field until the backfill runs.
  AFTER THE NEXT PUSH AND DEPLOY: run scripts/backfill-order-admin-snapshots.ts
  once (one order had a view on 2026-12-23). Not before: the live code still
  reads and writes the old place.
- Wave 1 is DONE and lead reviewed, uncommitted (commit after wave 2 and the
  gate):
  W1 Opus: grantPeriodForOrder goes through the RPC with 3 stale retries
  (the real function was exercised on production inside a rolled-back
  transaction: granted, existing, stale all correct); decision B
  (seasonForPayment in seasons.ts, context.movedFromSeasonYear, event
  payment_applied_late); findings 5, 6, 7 (events refund_after_upgrade,
  period_restored, revoke_failed), 10 (loadMembershipSettingsStrict, now
  used by create, reopen, renewals and stripe), 11, 16. Lead added: a window
  that starts after paid_at replaces nothing (no gap when a late pass moves
  to a coming season).
  W2 Sonnet: decision A, findings 2a (checkMembershipReopen rewrites an
  expired order from a fresh quote), 3a, 8, 15, 17, 18.
  W3 Sonnet: decision C (BP-18).
  W4 Sonnet: D2b ads on pages. lib/membership/ad-state.ts: ads need sales
  on; state "before" (paywall date ahead, "Free until" copy) or "on"; none
  for a member, an admin, a pending order or a failed read. With sales off
  nothing membership shows. Two visible changes even with sales off, both
  from the design: the NEW flag on the overview Game Plan link is gone, and
  the post-draft offer's check list is one line ("One payment. It does not
  renew."). The static home page reads no reader, so a signed-in member can
  see the guest strip when the cockpit member home is off.
- Wave 2 RUNNING (three Sonnet agents): (a) admin order side: the decision
  B button and email (event late_payment_email, once per order), findings
  7A and 3b notices, 12, 13, 14, 19, 20, 21, 22; (b) housekeeping in
  lib/membership/maintenance.ts hooked into the hourly order-maintenance
  cron (repair, expiry and renewal reminders, grace end, cancel retry);
  (c) app/actions/membership-manage.ts: cancel, resume, downgrade, with
  emails. The freeAddOnDiscountPercent admin field waits for Stage E.
- OPEN QUESTION for the owner (finding 9): a member with a monthly card
  renewal buys a season pass ahead of the season. Today a card purchase
  cancels the monthly renewal at once (a gap until August); a PayPal or
  Venmo purchase leaves monthly billing through the season (paying twice).
  Lead pick: monthly keeps renewing until the season pass starts, then
  stops by itself. Not built.
- Known and accepted, tell the owner: a reduced January pass paid late gets
  the whole next season (decision B read literally).
- After wave 2: gate, commit, three Opus reviews (implementation,
  accessibility, security) of everything since f8c91bdd, Stage C, Stage E,
  Stage F, Privacy section, BP-05.

## Session 3 (2026-12-23, a fresh lead session)

Read this block first; it is newer than everything above.

- STRIPE TEST KEYS: .env.local now holds both TEST_STRIPE_SECRET_KEY and
  TEST_STRIPE_PUBLISHABLE_KEY (the owner added the publishable key on
  2026-12-23). Both are for Stage F testing only. Run the dev server with
  STRIPE_SECRET_KEY (and NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY if a page needs
  it) set from the test pair in the process environment; never edit
  .env.local for the test. Any older line that says only the secret key
  exists, or that the publishable key must be asked for, is out of date.
- Wave 2 was found COMPLETE on disk when this session started (the earlier
  session died while it ran): the admin late-payment button and email,
  lib/membership/maintenance.ts in the hourly cron, and
  app/actions/membership-manage.ts (cancel, resume, change plan) with their
  emails. Lead read maintenance.ts and membership-manage.ts; typecheck and
  lint clean.
- SECOND OPEN QUESTION for the owner (from membership-manage.ts): may a
  suspended account still cancel its renewal? The design says yes (a person
  must always be able to stop a charge); today it is refused like every
  other action, because allowing it needs an owner-approved exemption in
  suspension-coverage.test.ts. Lead pick: allow cancel only.

- Wave 1 and wave 2 are COMMITTED as da664412 (gate passed, not pushed).
- RUNNING after that commit (ten agents, all unnamed):
  Sonnet builders: C1 /plus sales page (app/plus), C2 /plus/checkout, C3
  /my-beacon/membership (plus the My Beacon menu entry and a block on the
  orders page), E1 /admin/membership members list, member page, grant,
  extend, remove, change actions, the admin menu entry and section layout,
  E2 /admin/membership/settings, E3 /admin/membership/analytics with
  lib/membership/analytics.ts.
  Opus reviewers of f8c91bdd..da664412, findings written to the session
  scratchpad (C:\Users\mjwal\AppData\Local\Temp\claude\s\746819922944\scratchpad):
  review-impl.md, review-a11y.md, review-security.md.
  Opus research: Game Plan customization options (see GP-CUSTOM below).
- When they return: lead review of each builder's work, fix agents for the
  three review files, gate, commit Stage C and Stage E, then Opus reviews of
  Stage C and E, then Stage F testing, the Privacy section, BP-05.
- GP-CUSTOM (new owner task, 2026-12-23): let a member customize their own
  Game Plan, for example mark players never to be offered in its trade
  suggestions. Order the owner set: (1) Opus research of how the Game Plan
  works, (2) the lead gives the owner a list of possible customizations with
  picks, (3) STOP for the owner to approve or deny each, (4) Sonnet build,
  (5) Opus review, (6) its OWN commit, separate from the membership commits.

- GP-CUSTOM research is BACK (Opus, 2026-12-23) and the list was put to the
  owner; WAITING for approve or deny per item. Facts for the build brief:
  - Engine is lib/league-blueprint/ (loader data.ts:119, rebuild data.ts:198,
    assembler build.ts:145, calls.ts, strategy.ts, partners.ts,
    priorities.ts, grades.ts). Values are always FF Beacon's. No waiver
    section exists.
  - One stored row per league, roster, season and source, shared by every
    reader, 12 hours (cache.ts:248). types.ts rule 3: a stored view never
    depends on who is looking. The grade teaser, share images and the team
    review snapshot read that row. A personal result must NEVER be written
    there: keep a second, per-member result (calls, buys, strategy,
    partners, priorities only) whose fingerprint is the shared fingerprint
    plus a hash of the choices. The in-flight key at data.ts:179 has no
    user in it; personal builds need their own. No choice may change
    grades, standing, ranks or values.
  - Never trade away: exclude in givablePool and anchorCandidates
    (lib/trade-finder/packages.ts:538, 639), not only protectedIds
    (data.ts:377, filters after the 40-result cap); computeCalls must stop
    saying Sell or Cut for a kept player; new empty-shape wording
    (strategy.ts:118). Never target: filter acquirablePool
    (packages.ts:333). Never trade with a team: skip in both engine loops
    (lib/trade-finder/engine.ts:1024, 1173), buy targets and partners,
    without removing the team from league baselines. Direction override:
    trades already take it (data.ts:391), calls, partners and priorities
    need it too, dynasty only, worded as the member's chosen plan. Wanted
    positions: findTrades already takes wantPositions and givePositions.
    Not interested: excludeKeys plus the existing trade_suggestion_declines
    table (14 days, shared with Trade Ideas); the stored card has no deal
    key yet (strategy.ts:232). Players to move: offerPlayerIds sends all
    named players together, so it needs one run per player and its own
    block.
  - Storage: a new user-owned table (user, Sleeper league, roster; own-row
    policies, no anon) for choices; a service-role-only table for personal
    results, pruned like the shared cache. Apply only to the member's own
    team, matched on the saved Sleeper handle, not the page's ?username=
    own flag (page.tsx:241). Show "Customized by you" with a reset and a
    link to the standard plan.

- ALL SIX page builds are BACK, uncommitted. Lead reviewed: /plus (and
  /plus/example), /admin/membership/settings. Not yet lead reviewed:
  /plus/checkout, /my-beacon/membership, /admin/membership (members),
  /admin/membership/analytics. None opened in a browser.
- ALL THREE Opus reviews of f8c91bdd..da664412 are BACK. Accessibility: a
  fix agent took all of it (design wins on the Plus mark: shown only while
  the paywall is really in force). Implementation (5 must, 11 should, 5
  optional) and data safety (1 must, 5 should, 10 optional) are copied in
  full at the END of this file under "Session 3 review findings".
- OWNER ANSWERS 2026-12-23 (final):
  D. A monthly card member who buys a season pass before the season starts
     gets a CHOICE at checkout, nicely designed: (a) end the monthly renewal
     at the end of its current cycle, or (b) keep monthly running until the
     season starts, when monthly ends and the season pass takes over.
  E. A suspended account CAN cancel a renewal or a payment (cancel only).
     This is the owner-approved exemption suspension-coverage.test.ts asks
     for.
- Fix work split by file so agents do not collide:
  A1 (Opus) renewals.ts, the webhook, access.ts: impl M1, M2, S1 (grant by
     the billed plan), S2, S8, S9 (renewals side), O1; safety O10.
  A2 (Opus) stripe.ts, renewal-start.ts, maintenance.ts,
     membership-manage.ts, lib/stripe/client.ts: impl M4, M5, S1 (refuse a
     plan change while a cycle invoice is draft or open), S7, S9 (stripe
     side), S10, O2, O3, O4; safety S1 (test and live mode kept apart), O2,
     O3, O8; owner answer E.
  B (Opus) grants.ts, eligibility.ts, store.ts, seasons.ts, reopen.ts,
     settings.ts, lib/commerce/stripe.ts, app/actions/membership.ts, admin
     order actions: impl S4, S5, S6, S11; safety S2, S5, O1, O4, O5, O6.
  THEN, after those three: agent C for impl M3 (a live smaller renewal is
     replaced by a bigger purchase with any payment method) together with
     owner answer D (it spans eligibility, context, renewal-start and the
     checkout form), plus the checkout follow-ups below.
  LEAD, migration 0402: revoke default grants on the service-role-only
     membership tables (safety O7); block deleting a subscription row that
     is still live so an account delete cannot orphan a Stripe renewal
     (safety S4); a service-role function for an admin comp grant under the
     same per-account lock (admin members agent's note).
- Checkout follow-ups not yet decided by the owner (lead picks in force
  unless they object): store the renewal consent time and sentence with the
  order; send a card buyer to /my-beacon/membership?welcome=1 after paying
  (design 2.8). Member page follow-ups, asked 2026-12-23, no answer yet: an
  "Update your card" button (Stripe billing portal) and a "Keep my current
  plan" button to undo a scheduled move down.
- OWNER ANSWER 2026-12-23: both member page follow-ups are APPROVED: build
  the "Update your card" button (Stripe's hosted billing portal) and the
  "Keep my current plan" button that undoes a scheduled move down at no
  charge.
- GP-CUSTOM APPROVED by the owner 2026-12-23: build ideas 1 to 6 (players I
  will not trade, incl. own picks; not interested, show another; players I
  do not want; teams I will not trade with; my direction, dynasty only;
  positions I want). Ideas 7 to 14 are NOT approved. Decisions A, B, C were
  not answered, so the lead picks stand and are reported: A the never-trade,
  never-target and never-team choices also apply on Trade Ideas; B a team
  review order shows the member's choices to the admin; C members only,
  and signed-in readers too while the Game Plan is still free. Process the
  owner set: one Opus build agent (split if needed), lead review and fixes,
  a separate Opus review, fixes, then its OWN commit, no push.
  OWNER 2026-12-23, final: picks A, B and C are all APPROVED, and the
  sequencing below is approved. Added requirement: on BOTH the Game Plan
  and the Trade Ideas page the member has an easy way to see their current
  choices and change them freely, and each place says plainly that a
  change applies everywhere on the site (Game Plan and Trade Ideas), not
  only on the page they are on. One shared panel component, one stored set
  of choices.
  OWNER 2026-12-23, HARD RULE: customizations apply ONLY to the member's
  OWN team, on the Game Plan and on Trade Ideas. A member can never
  customize another team's Game Plan they can view (it would let people
  hand out tailored plans to friends). Enforce on the server on every save
  and every personal build: the roster must belong to the Sleeper account
  saved on the signed-in account. Never trust the page's "own" flag, which
  follows ?username= in the link (game-plan page.tsx:241), and never trust
  a roster id from the request. No panel, no personal result and no
  "Customized by you" on any other team. The build agent must also report
  how a saved Sleeper handle is set and changed (can one account save
  several, or swap freely to a friend's?), since that is the remaining way
  around the rule.
  OWNER 2026-12-23, HARD RULE on sharing (part of the GP-CUSTOM build):
  once the paywall is in force, the shareable Game Plan image is available
  ONLY to a member for their OWN team (same server-side ownership rule as
  the customizations). No share control at all on another team's Game
  Plan. What a member shares is the image, or a link to the image, never a
  link to the Game Plan page, because nobody else can open that page. The
  image link must only be obtainable by the owner (minted on the server
  after the ownership and membership check, not a guessable public URL by
  league and roster id). The build agent must first read how sharing works
  today (the two routes under app/api/og/blueprint, the share button on the
  Game Plan page, page metadata and og:image, lib/membership/
  game-plan-gate.ts) and report what changes. ASKED the owner, no answer
  yet: may a member still OPEN the full Game Plan of other teams in their
  league (accepted default so far: yes), lead pick yes with no sharing and
  no customizing there.
  OWNER 2026-12-23, ANSWERED, HARD RULE (replaces the accepted default "a
  member can open any team's Game Plan in a league they can view"): once
  the paywall is in force a member can open the full Game Plan ONLY for
  their OWN teams (the roster owned by the Sleeper account saved on their
  FF Beacon account, checked on the server). Every other team shows the
  locked preview with the overall grade, exactly as a non-member sees it.
  Admins keep full access. Before the paywall date nothing changes (free
  for everyone, every team). Part of the GP-CUSTOM build, since it shares
  the ownership helper. Copy to fix with it: /plus "Open it for any team in
  a league you can view" (components/membership/plus-page-view.tsx), the
  locked page and ads wherever they promise other teams,
  docs/beacon-plus-plan.md ("A member can open any team's Game Plan") and
  docs/beacon-plus-design.md. The locked page for a member looking at
  another team needs its own words (they are a member; this plan is for
  that team's manager), not a sales pitch.
  SEQUENCING: launch it on a clean tree right after the membership pages
  and review fixes are gated and committed, so its commit can be split out
  by path (it edits the Game Plan page, which has uncommitted membership
  changes until then). Migration number: next free at that time.
- Accessibility fixes are DONE (all 18), full suite 11,751 passing. Needs a
  browser check: the Plus tag on a 360 px phone tab and at 200 percent
  text. Design doc still has old copy in 3.3, 3.4, 4.4 and 4.6 to bring in
  line with the fixed pages.
- COMMITTED (not pushed), gate passed: the six pages, all review fixes from
  A1, A2 and B, the accessibility fixes, and migration 0402 (applied,
  checked, types regenerated; grant_comp_period exercised on production in
  a rolled-back transaction). The tree was clean after this commit.
- RUNNING on top of that commit (three agents):
  GP-1 (Opus): the Game Plan own-team rule (a member opens the full plan
    only for their own teams), the sharing rule (image or image link only,
    own team only, server-made link) and the copy that promised otherwise.
    Builds the shared ownership helper. Reports how a saved Sleeper
    identity is set and changed. Possible migration 0403.
  C (Opus): review finding M3, the owner's checkout choice for a monthly
    member buying a season pass ahead, storing the renewal consent, and
    landing on /my-beacon/membership?welcome=1 after a card payment.
  D (Sonnet): "Update your card" (Stripe billing portal), "Keep my current
    plan", the welcome line, the cancel button for a suspended account.
- NEXT: lead review of GP-1, then GP-2 (Opus): customizations 1 to 6 with
  the shared panel on the Game Plan and Trade Ideas, reusing GP-1's helper.
  Then lead review, an Opus review of all Game Plan work, fixes, and the
  Game Plan work in its OWN commit (stage by path: the files GP-1 and GP-2
  list; C and D touch different files and go in a membership commit).
  Then Opus reviews of Stage C, E and the C and D work; Stage F testing;
  the Privacy section; BP-05.
- D is BACK (uncommitted, lead read the report and the suspension parts):
  updateMembershipCardAction (Stripe billing portal, then
  applyMembershipCardAction on return moves the renewal to the new card),
  keepMembershipPlanAction, the welcome line, cancel for a suspended
  account. OWNER MANUAL STEP before launch: Stripe dashboard, Settings,
  Billing, Customer portal, save the configuration with payment method
  updates on, in test and in live. Gap: a member who closes the tab before
  returning from Stripe keeps the old card on the renewal; a
  customer.updated webhook would close it.
  ASKED the owner, no answer yet: may a SUSPENDED account also update its
  card (built as yes, two entries in suspension-coverage.test.ts marked
  pending; the owner approved cancel only). If no: remove both entries,
  refuse in both card actions, hide the button for a suspended account.
- GP-1 is BACK, lead reviewed (own-team.ts, game-plan-reader.ts,
  share-picture-token.ts read and accepted), uncommitted, no migration.
  Files (for the Game Plan commit): lib/membership/own-team.ts,
  game-plan-reader.ts, share-picture-token.ts and their tests;
  components/membership/member-game-plan-cta.tsx; components/
  share-strip.tsx and its test; app/api/og/blueprint/[league_id]/
  [roster_id]/card.tsx, card.gate.test.ts, share/route.tsx;
  app/leagues/[league_id]/game-plan/page.tsx, locked.test.tsx, page.tsx,
  review/page.tsx; components/commerce/checkout-form.tsx,
  league-header-actions.tsx, league-shell/league-shell.tsx;
  components/membership/locked-game-plan.tsx and test,
  locked-game-plan-cta.tsx, plus-home-strip.tsx, plus-page-view.tsx;
  lib/membership/plus-page.ts; docs/beacon-plus-plan.md and
  beacon-plus-design.md; one copy line in member-status-panel.tsx (that
  file otherwise belongs to D, so it rides in the membership commit).
  Share link: /share?t=token, HMAC keyed from SUPABASE_SECRET_KEY over
  league, roster, a hashed account tag and an expiry on a day boundary; 7
  to 8 days; a missing or bad token gets the grade-only picture. A link
  already handed out works until it expires. Needs a browser check: the
  locked page as a member, and a signed picture pasted into a chat app.
  Terms do not state the own-team rule yet.
- SLEEPER IDENTITY LOOPHOLE, asked of the owner 2026-12-23, no answer yet:
  an account saves one Sleeper username at a time with no proof it is
  theirs, can change it at any time (6 saves a minute), and two accounts
  may save the same one. A member could save a friend's username, open and
  share the friend's plan, and switch back. 115 accounts have a saved
  Sleeper id today, none shared. Lead pick: one FF Beacon account per
  Sleeper account, plus a member may change their saved Sleeper account
  once every 30 days (admin can reset).
- GP-2 (Opus) RUNNING: customizations 1 to 6, the shared panel on the Game
  Plan and Trade Ideas, migration 0403, choices shown on a team review
  order for the admin. Then: lead review, an Opus review of GP-1 and GP-2
  together, fixes, the Game Plan commit staged by path.
- C is BACK (uncommitted, lead read season-switch.ts): M3 fixed (a bigger
  plan names the live smaller renewal on the order; the paid step cancels
  it for any payment method); owner decision D built (required choice,
  lib/membership/season-switch.ts and monthly-charges.ts,
  checkout-monthly-field.tsx; "keep monthly" sets Stripe cancel_at to the
  season start and Stripe prorates the last month; under 50 cents means no
  charge and a stated gap; a card pass's own renewal is created by a new
  hourly step after monthly stops); consent stored (lib/membership/
  consent.ts, server-built sentence and time, shown on the admin order
  page); card payments return to /my-beacon/membership?welcome=1.
  To know: an expired card order whose renewal date moved can no longer be
  reopened (consent was for the old date; the buyer starts again);
  refunding the pass does not restart monthly. STAGE F MUST run "keep
  monthly" and a cancel during the draft hour on a Stripe test clock.
- E2 (Sonnet) RUNNING: member page follow-ups (kept-monthly state, the
  stale "Come back then" line, welcome reconcile, /plus member line and
  past-due member, /plus in llms.txt, manualActivationHours wired into
  membership copy).
- E2 is BACK (uncommitted): kept-monthly state on the member page, the
  stale line replaced, welcome reconcile (member-reconcile.ts), /plus
  treats a declined card in grace as a member, /plus in llms.txt,
  manualActivationHours used at checkout, member page, order page and pay
  panel. Still fixed "24 hours": lib/email/order-emails.ts
  (manualMembershipNote) and the locked Game Plan notice.
- RUNNING NOW (four agents): GP-2 (Opus, customizations, migration 0403)
  and a SECOND ROUND of three Opus reviews of everything since da664412
  including uncommitted membership work and the Game Plan access rule,
  writing to the session scratchpad
  (C:\Users\mjwal\AppData\Local\Temp\claude\s\746819922944\scratchpad):
  review2-impl.md, review2-a11y.md, review2-security.md. Copy the open
  findings into this file as soon as they land.
- THE LEAD SESSION IS NEAR ITS CONTEXT LIMIT (88 percent at this note). A
  fresh session should: (1) read this Session 3 block; (2) collect GP-2's
  report and the three review2 files; (3) lead review GP-2, then one Opus
  review of GP-1 plus GP-2 together, fix; (4) launch fix agents for the
  review2 findings, split by file as before; (5) run the gate (typecheck,
  lint, npm test, build; npm run verify:idp-invariant because GP-2 touches
  a League Pulse engine); (6) make TWO commits, no push: the Game Plan
  commit staged by path (GP-1's file list above plus GP-2's reported
  list, including migration 0403 and lib/database.types.ts), and a
  membership commit with the rest (C, D, E2 and the review2 fixes);
  docs/beacon-plus-design.md and member-status-panel.tsx carry lines from
  both and can ride in either; (7) update progress.md (BP-33 onward: C,
  D, E2, GP-1, GP-2, review round two); (8) Stage F testing with the
  Stripe test keys and test clocks (keep monthly until the season, cancel
  during the draft hour, renewals, declined card, upgrade by each method),
  a browser pass of every new page at 360 px, the Stripe customer portal
  setting and the live webhook event list; (9) the Privacy page section
  and the own-team rule in Terms; (10) the backfill of order snapshots and
  BP-05 only after the owner pushes and the deploy is live.
- review2-security is BACK (1 must, 1 should, 2 optional) and is copied in
  full at the very END of this file. Nothing fixed yet. Must fix M1 is the
  Sleeper identity loophole (waits for the owner's answer; the review
  lists four details the fix needs). S1: the admin member search puts a
  customer's email in the page address, and Google Analytics runs on
  /admin; fix with a server action lookup that redirects to the member
  page, and leave the Google tag off /admin (orders search has the same
  pattern). O1: add the membership admin pages and actions to
  lib/security/order-pages-auth.test.ts coverage only by making the guard
  see them, never by an allow-list. O2: claim the rate limit slot before
  the pricing reads in createMembershipOrderAction.
- review2-a11y is BACK (5 must, 16 should, 9 optional), copied in full at
  the very END of this file after the security review. Nothing fixed yet.
  Musts: M1 season pass to monthly states the wrong access end
  (member-state.ts 671 to 687); M2 the yearly to season pass dialog says
  nothing changes until August 1 (member-state.ts 665, 546); M3 focus
  reads the old status sentence after an action (member-announcer.tsx 24
  to 35); M4 Remove on a checkout code loses focus
  (checkout-code-field.tsx 66 to 77); M5 the /plus notice gives the wrong
  season pass start date (plus-page.ts 190 to 197, 146 to 150). M1 and M2
  follow docs/beacon-plus-design.md 6.5 and 6.7, so fix the document too.
  Fix all 30 with one Opus agent once GP-2 and review2-impl are back (S16
  touches a hook shared with the order pages).
- review2-impl is BACK (2 must, 7 should, 8 optional), copied in full at
  the very END of this file after the accessibility review. Nothing fixed
  yet; found by reading, not reproduced. M1: the renewal is set up at the
  live product price, not the price the buyer agreed to
  (lib/membership/stripe.ts 1134 should use context.renewalCents). M2:
  canceling a monthly renewal kept until the season says no more charges,
  but the hourly step then creates the season pass renewal (stripe.ts
  468, membership-manage.ts 182 to 220, maintenance.ts 799); ASKED the
  owner which behavior they want, lead pick: cancel stops both. S1 to S7
  are all in the kept-monthly and renewal paths; fix with one Opus agent
  that owns lib/membership money files, and a second Opus agent for the
  accessibility findings (pages and components), after GP-2 is back.
- TWO OPUS FIX AGENTS RUNNING (launched after all three review2 reports):
  FIX-MONEY owns lib/membership (not plus-page, own-team,
  game-plan-reader, share-picture-token, locked-grade),
  app/actions/membership*.ts, lib/commerce, lib/stripe,
  lib/email/membership-*, the webhook: all review2-impl findings, the rate
  limit order; for M2 it only makes the words true and leaves ONE switch
  for "cancel stops both" (it reports where). FIX-PAGES owns
  components/membership (not locked-*, member-game-plan-cta),
  components/admin/membership-*, components/commerce, app/my-beacon,
  app/plus, app/admin/membership, plus-page.ts, the design document: all
  30 review2-a11y findings, the admin email search and Google tag off
  /admin, page parts of impl S1, S4, S5. Each reports changes it needs in
  the other's files; the lead applies those, then runs the gate.
- OWNER DECIDED 2026-12-23 (impl M2): cancel by a kept-monthly member
  stops MONTHLY ONLY; the message says a season pass renewal is still
  active and they canceled monthly only, and offers to cancel both.
  FIX-MONEY was told to build the server side (an option on cancel to stop
  the waiting season pass renewal too, and a path to stop it later) and to
  report the action names and result fields; THE MEMBER PAGE PART (the
  choice in the confirm dialog and after) IS NOT BUILT YET and goes to a
  page agent once both fix agents are back. The question below about this
  is ANSWERED; the lists of remaining owner questions were sent in chat
  (Sleeper limits, suspended card update, share links after a membership
  ends, own-team rule in Terms, expired card orders, refund of a pass and
  monthly, customizations for free readers after the paywall date).
- OWNER APPROVED ALL NINE LEAD PICKS 2026-12-23. NO OWNER QUESTION IS
  OPEN (ignore the older "open" notes in this block):
  1. Sleeper identity: BOTH limits. One FF Beacon account per Sleeper
     account (enforced in the database), one change every 30 days with an
     admin reset from day one; keep the last change date where clearing
     the username cannot erase it; same rule for the id backfill in
     lib/sleeper-handle/resolve.ts. NOT BUILT: needs a migration (0404 if
     GP-2 took 0403) and an Opus agent after GP-2 is back; check for
     existing duplicates first (none of 115 today).
     OWNER NOTE ON 1 (2026-12-23, binding): the limits apply ONLY to the
     Sleeper account SAVED on the FF Beacon account (the identity that
     membership benefits attach to). Anyone can still SEARCH or VIEW any
     other Sleeper username on every tool, exactly as today (?username=,
     the tool pages' username fields), with no limit and no 30 day rule.
     Member benefits (full Game Plan, customizations, share image) never
     carry over to a searched username; they apply only to the saved
     account's own teams. So: do not block, limit or rate a username
     lookup; split "save as my account" from "look up a username" wherever
     one field does both today (some tool pages save the handle on search:
     the agent must find those and make a search not overwrite or require
     the saved account once it is set), and say in the UI which is which.
     SECOND OWNER NOTE ON 1 (2026-12-23, binding): the limit must be
     OBVIOUS before it is used. Wherever a person saves "my Sleeper
     account", the first time included, the form says before the button:
     this must be your own Sleeper username; Beacon Plus benefits you buy
     are locked to it; you can change it once every 30 days. Saving or
     changing needs a confirm step that names the username, says this uses
     the one change, and gives the date the next change is allowed. When a
     change is not yet allowed, say the date it opens (Eastern, through
     lib/datetime.ts), keep searching available, and point to contact for
     a mistake (admin reset). OWNER CORRECTED THE LEAD 2026-12-23: the
     FIRST save does NOT count toward the limit. After the first save the
     person still has one change available at once; the 30 days start
     when a CHANGE is made (from one saved username to another), and the
     next change is allowed 30 days after that. The first-save form still
     shows the three warnings and says they will have one change, then one
     every 30 days. Clearing the username and saving again counts as a
     change (it must not reset anything). The 115 accounts that already
     have a saved Sleeper account are treated as having made their first
     save, with their one change available.
     Confirm dialog accessible: focus in, trapped, Escape, returns; result
     announced by aria-live.
  2. A suspended account may only cancel, never update its card. Sent to
     both fix agents (actions refuse, exemptions removed, button hidden).
  3. Share image links: check the membership and ownership on every image
     request so a link stops at once; fall back to the week-long link only
     if that slows the image. NOT BUILT: the token carries a hashed
     account tag, so the route needs a way to find the account (store the
     user id in the token or a lookup); part of the Game Plan commit.
  4. Terms: add the own-team rule and the sharing rule. NOT BUILT.
  5. Expired unpaid card orders stay not reopenable. Sent to FIX-MONEY.
  6. Refunding a season pass never restarts monthly; the member can buy
     any plan again at once. Sent to FIX-MONEY (S3).
  7. Customizations after the paywall date: members only (as built).
  8. Admin orders search: email out of the address too. Sent to FIX-PAGES.
  9. The lead saves the Stripe customer portal setting (payment method
     updates on, test and live) through Chrome during Stage F and reports
     what changed.
  Also still to build: the member page choice for canceling a kept
  monthly (monthly only, or both), from FIX-MONEY's reported action names.
- GP-2 is BACK (uncommitted, NOT yet lead reviewed; 1,664 tests passed in
  its folders, verify:idp-invariant identical, no browser check).
  Migration 0403_game_plan_choices.sql APPLIED to production (choices
  table own-row RLS, game_plan_personal_results service role only;
  order_admin_snapshots.blueprint_view made optional). Files for the Game
  Plan commit, CREATED: supabase/migrations/0403_game_plan_choices.sql;
  app/actions/game-plan-choices.ts and test; lib/league-blueprint/
  choices.ts, choices-store.ts, personal.ts with tests, choice-groups.ts;
  lib/trade-finder/limits.test.ts; components/game-plan-choices/ (8
  files). CHANGED: lib/league-blueprint build, calls, data, partners,
  strategy, types; lib/trade-finder engine, packages, types;
  lib/trade-finder-cross-league.ts and test; lib/trade-finder-declines.ts;
  lib/league-maintenance.ts and test; lib/database.types.ts;
  lib/commerce/order-snapshot.ts and test; app/actions/commerce.ts;
  app/actions/trade-finder.ts and test; app/leagues/[league_id]/
  trade-ideas/page.tsx; components/trade-finder.tsx;
  components/league-blueprint calls-panel, partners-list,
  priorities-panel, strategy-panel; plus game-plan/page.tsx,
  locked.test.tsx, app/admin/orders/[order_id]/page.tsx and
  docs/beacon-plus-plan.md (these four also carry membership lines).
  Standard view is ?plan=standard. The carry to a new season's league is
  tested for filtering only, not the database step. Typecheck was failing
  in the fix agents' files at that moment (membership-manage.ts,
  checkout-copy.test.ts, two email tests): recheck after they finish.
- RUNNING after GP-2: GP-REVIEW (Opus, read-only, writes
  review-gameplan.md in the scratchpad) and GP-3 (Opus build: the Sleeper
  identity limits with both owner notes above, migration 0404, and share
  image links that stop when membership or ownership ends), plus the two
  fix agents.
- FIX-MONEY is BACK (uncommitted, not lead reviewed; typecheck and eslint
  clean, 1,288 tests passed): every review2-impl finding fixed except the
  page parts; new lib/membership/waiting-renewal.ts;
  cancelMembershipRenewalAction({ scope: current | both | season })
  returning seasonRenewal { stillOn, renewsAt, amountCents };
  setMemberRenewal(admin, change, on, scope); both card actions refuse a
  suspended account and the two exemptions are gone; a refunded pass
  leaves monthly stopped and any plan can be bought. Its page hand-over
  (cancel dialog with both choices, season cancel button, refunded-pass
  state, admin scope UI, checkout-copy O1 O3 O6, S5 check, plus-page FAQ
  O2) was SENT to FIX-PAGES, still running. Stripe was only stubbed:
  default card, part-month proration and invoice dates need Stage F.
- GP-REVIEW is BACK (1 must, 10 should, 7 optional; no way found to reach
  another team's plan or choices, no leak into the shared row), copied in
  full at the very END of this file. GP-FIX (Opus) RUNNING on all of it:
  M1 the add-a-player lists save on every arrow key press
  (choice-controls.tsx through player-picker.tsx), S1 to S10, the three
  test gaps. Its files join the Game Plan commit. Running at this note:
  GP-FIX, GP-3 (Sleeper identity and share links, migration 0404),
  FIX-PAGES (with the money agent's hand-over). When all three are back:
  lead review, gate (typecheck, lint, npm test, build,
  verify:idp-invariant), two commits staged by path, no push.
- FIX-PAGES is BACK (uncommitted, not lead reviewed; typecheck and eslint
  clean, 475 tests in its folders): all 30 review2-a11y findings, impl S5
  and O2, the money agent's hand-over (cancel dialog: monthly only, both,
  keep both; season pass renewal row with its own cancel; refunded-pass
  state; admin scope), suspended card button hidden, admin member and
  orders searches through a server action with account ids in the address
  (new app/admin/orders/search-action.ts, customer-orders.ts;
  components/admin/order-search.tsx DELETED, lookup-form.tsx added),
  Google Analytics off /admin (app/layout.tsx, lib/analytics.ts),
  components/slide-up-dialog.tsx describedBy. The lead then fixed the two
  items it left: the customer link on app/admin/orders/[order_id]/page.tsx
  now uses ?customer=user id, and the plan change email no longer says
  "Nothing changes until". Small leftover: customer-orders.ts copies
  LIST_COLUMNS from lib/commerce/orders.ts (export it instead).
  Still RUNNING: GP-FIX and GP-3.
- GP-FIX is BACK (uncommitted, not lead reviewed; eslint clean, 1,225
  tests, verify:idp-invariant identical): 17 of 18 Game Plan review
  findings fixed. The lead added its S7 call in
  app/admin/orders/actions.ts (saveOrderChoicesForCustomer after
  saveOrderBlueprintView; arguments league, input.rosterId, input.userId
  were taken from the agent's report and are NOT yet typechecked: check
  at the gate). STILL TO DO from it: O6 goes into the next migration
  (alter table public.game_plan_choices add constraint
  game_plan_choices_pick_keys_length_check check
  (char_length(array_to_string(never_trade_pick_keys, ',')) <= 500));
  failed reads in lib/sleeper-handle/resolve.ts and
  lib/membership/access.ts read as "no account" and "not a member" and so
  silently drop choices (keep failed apart from none); passes are stored
  per league, so two teams in one league share them (needs roster_id on
  trade_suggestion_declines; decide after the commit). Typecheck was
  failing only in GP-3's in-progress sleeper-handle tests and
  league-pulse-form.test.tsx. Only GP-3 is still RUNNING; the owner
  reported its migration approval prompt may have timed out and GP-3 was
  told to send it again. Confirm 0404 on the live database before the
  gate.
- GP-3 is BACK (uncommitted, not lead reviewed; typecheck clean, 2,159
  tests). ALL AGENTS ARE DONE; nothing is running. Migration 0404 APPLIED
  LIVE (two entries, 20261224013216 and a correction 20261224013224; the
  file holds the combined SQL): unique saved Sleeper id, a limits table
  clearing cannot reset, the function save_sleeper_account decides every
  save and the id backfill; 120 accounts seeded. AFTER DEPLOY rerun the
  seed insert in 0404 (safe to repeat). CHECK BEFORE ANYTHING ELSE: the
  LIVE site still runs the OLD code against the new database (0403 and
  0404 applied, nothing pushed); confirm the old code can still save a
  Sleeper username (0404 took the saved-account column away from
  signed-in users) and tell the owner if it cannot.
  Admin reset: System, Accounts, "Saved Sleeper accounts". Search no
  longer saves on League Pulse, On The Clock, FAAB, Who Should I Start;
  Free Agent Finder and trade import got a separate lookup. Share links
  are version 2 (encrypted account id, each uncached request rechecks
  membership and ownership, copies last 1 to 2 minutes).
  GP-3 FILES (Game Plan commit): supabase/migrations/0404_*.sql;
  lib/sleeper-handle (limit.ts, admin-accounts.ts, resolve, types);
  components/sleeper-handle/*; app/admin/system/accounts/*;
  app/actions/sleeper-handle.ts; lib/sleeper-league-settings*.ts;
  lib/membership access, own-team, share-picture-token;
  components/cockpit (5 files); components/free-agent-finder-panel.tsx
  (free-agent-finder-connect-form.tsx DELETED);
  components/trade-builder/calculator-league-picker.tsx; app/my-beacon
  sleeper-leagues and profile; app/tools league-pulse, on-the-clock,
  faab, who-should-i-start, free-agent-finder, trade-calculator;
  app/api/og/blueprint; lib/database.types.ts; tests beside them.
  NEXT: lead review of the unreviewed returns, gate (typecheck, lint, npm
  test, build, verify:idp-invariant), two commits by path, no push. If
  splitting by path is not clean (many files carry both kinds of lines),
  say so to the owner before committing.
- LIVE CHECK ANSWERED (by reading and live grants, not by running): the
  old live code still saves, changes, clears and backfills a Sleeper
  username (service role writes; 0404 adds no trigger there). Only
  difference today: a username another account already holds is refused
  with a generic message, which is the intended rule. Old writes skip the
  limits table, so AFTER DEPLOY rerun the 0404 seed insert ending with
  "on conflict (user_id) do update set sleeper_user_id =
  excluded.sleeper_user_id, updated_at = now();" (not "do nothing").
  GATE so far: typecheck clean, lint clean; npm test running.
- ===== START HERE (written last, 2026-12-23; this note beats every older
  note in this block) =====
  STATE: all agents finished; everything is in ONE commit, 532e1ab1, on
  main (the owner chose one commit over a separate Game Plan commit). NOT
  PUSHED; never push unless the owner says so. Gate passed on that tree
  (typecheck, lint, npm test, build). Migrations 0402, 0403 and 0404 are
  live. No owner question is open. The review copies at the end of this
  file are all FIXED; they are history, do not redo them.
  NOT LEAD REVIEWED line by line (the session ran out of context): the
  customizations (GP-2, GP-FIX), the Sleeper limits and share links
  (GP-3), FIX-MONEY and FIX-PAGES. Start with one Opus review of each of
  those three areas, fix what is real.
  REMAINING WORK, in order:
  1. Stripe test mode run. Keys: TEST_STRIPE_SECRET_KEY and
     TEST_STRIPE_PUBLISHABLE_KEY in .env.local; pass them to the test
     process as STRIPE_SECRET_KEY and NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY,
     never edit .env.local, never print values. Use Stripe test clocks.
     Cases: buy each plan by card; renewal; declined card, grace, ended;
     update your card (and the old card gap if the tab is closed; add a
     customer.updated webhook if needed); upgrade by each payment method
     cancels the smaller renewal; keep monthly until the season (last
     part month amount, under 50 cents, the pass renewal created after);
     cancel monthly only, cancel both, cancel the season renewal later;
     cancel during the hour a renewal invoice is in draft; refund of a
     pass; renewal at the agreed price after a price change; test and live
     modes kept apart. Delete every test row afterward.
  2. Stripe dashboard, through Chrome, in TEST and LIVE (owner approved
     the lead doing this; report what changed): Settings, Billing,
     Customer portal, save with payment method updates on. Check the live
     webhook endpoint listens for every event the code handles (list them
     from app/api/orders/webhook/route.ts) and add any missing.
  3. Browser pass of every new page, signed out, signed in, member, admin,
     at desktop and 360 px, keyboard only, both editions: /plus,
     /plus/example, /plus/checkout (the monthly choice), 
     /my-beacon/membership (every state, the cancel dialog choices),
     the Game Plan as member on own team, on another team, locked; the
     choices panel on the Game Plan and Trade Ideas (arrowing the player
     list must save nothing; focus and announcements after add, remove,
     reset, pass); saving and changing a Sleeper account with the confirm
     dialog; lookups on League Pulse, On The Clock, FAAB, Who Should I
     Start, Free Agent Finder, trade import; a real signed share picture;
     admin membership pages, the Sleeper account reset, admin order page
     choices block. See the memory notes on 360 px checks and the
     signed-out cookie stash. Clean every test row afterward.
  4. Terms: the own-team rule and the sharing rule. Privacy: a membership
     data section, saved Game Plan choices, the saved Sleeper account.
  5. Small code items: O6 length check on never_trade_pick_keys in the
     next migration; keep a failed read apart from "no account" and "not
     a member" in lib/sleeper-handle/resolve.ts and
     lib/membership/access.ts; passes are per league so two teams in one
     league share them (ask the owner before adding roster_id to
     trade_suggestion_declines); export LIST_COLUMNS from
     lib/commerce/orders.ts; "24 hours" still fixed in
     lib/email/order-emails.ts and the locked Game Plan notice; stale
     design document sections.
  6. Only AFTER the owner pushes and the deploy is live: rerun the 0404
     seed insert ending "on conflict (user_id) do update set
     sleeper_user_id = excluded.sleeper_user_id, updated_at = now();";
     npm run backfill:order-snapshots; then BP-05 (tell the owner first,
     it deletes data).
  SESSION 4 UPDATE (2026-12-23, later; read this before the list above):
  STEP 1 of the owner's five steps is DONE except its commit. Fifteen
  Opus slice reviews (168 findings, in "Session 4 review findings" at the
  end of this file, each marked FIXED, PART, NOT REAL or OPEN), then
  sixteen plus three Opus fix agents. Migration 0405 applied by the lead
  and verified live (choices writes are server only, the grant step
  rechecks paid, late email unique index, Sleeper re-save over a missing
  id is free, grants tightened); the 10-case Sleeper limit test in
  supabase/tests/security/sleeper_account_limits.test.sql passed in a
  rolled-back transaction. Gate passed BEFORE 0405 and the last records
  edits: typecheck, lint, npm test (12,913), build, verify:idp-invariant.
  NEXT: rerun typecheck and npm test if lib/database.types.ts changed,
  commit Step 1 (no push), then Step 2.
  THE MEMBERSHIP PAGE BUG (B1/F15): /my-beacon/membership failed for every
  signed-in user (orders.subscription_id is not granted). Fixed in
  lib/membership/waiting-renewal.ts; the three reads were checked live as
  role authenticated. Not yet seen in a browser: check it first in Step 4.
  STEP 2 additions to the Stripe test clock list (do not change code for
  these before trying them): A7 (trial_end over two years ahead, on
  create and on update), A8 (session expiry floor, now 31 minutes), B3
  (monthly still in its first month, kept until the season: is the part
  month charged), F2 (last part month declined: status past_due with
  cancel_at_period_end true), the customer.updated card follow, and
  what Stripe does after all retries fail (set it to cancel).
  STEP 3: the webhook route now handles 14 event types (listed in the
  header of app/api/orders/webhook/route.ts); customer.updated is new and
  must be added to the Stripe endpoint in test and live.
  STEP 4 extra checks: Copy image click and its announcement; "See the
  standard plan" and "Go back to your plan" links really change the
  page; focus after a lookup on each tool; N2, N3, N4; every focus and
  announcement fix in the choices panel and Trade Ideas.
  STEP 5: Terms and Privacy lists T1-T8, P1-P8 and the points to add are
  in the slice N group at the end of this file. app/terms/page.tsx
  lines near 368 and 472 still say "free to use" and type the paywall
  date. Check the account deletion path against a live renewal and the
  Google Analytics setting that strips usernames from page addresses.
  OWNER DECISIONS TO BRING (lead picks are built unless noted):
  C1 monthly bought while holding a coming season pass with no renewal
  (NOT built; choices a stop at season start, b one payment, c refuse;
  also whether a first month running into the season is full price);
  C2 unused review code after a refunded late upgrade (unchanged);
  credit when an included review was used (unchanged); an open
  chargeback does not stop the renewal (unchanged); G1 paywall date can
  move after sales, with a warning and confirm (built); G2 admin may
  turn a stopped renewal back on, member is emailed (built); H1 renewals
  set to stop are left out of recurring revenue (built); H4 free by
  code is a member, not a payment (built); I8 /plus listed only while
  sales are on (built); J3 an old free grade is dated, not rebuilt
  (built); L15 direction saves on a button (built); On The Clock draft
  room still says "your" for a looked-up team (NOT built, about 14
  components); lookup limits 20 a minute League Pulse, 10 Free Agent
  Finder (built); hourly job limit raised to 180 seconds (built).
  OWNER DECISIONS, ALL ANSWERED 2026-12-23 (the owner took the lead's
  pick on every one; these replace "OWNER DECISIONS TO BRING" above):
  1. Monthly bought while holding a coming season pass that does not
     renew: monthly runs until the season starts, then stops, with a
     cheaper last part month. A first month that runs past the season
     start is full price. TO BUILD (finding C1), with tests.
  2. A refunded late upgrade does not give back the old plan's unused
     review code. Already so; nothing to build (C2 closed).
  3. A season pass whose included review was used, moving to yearly:
     the review's value (4.95) comes off the credit. TO BUILD.
  4. An open chargeback stops the next renewal until the dispute is
     settled. TO BUILD (say what happens when the dispute is won).
  5. The paywall date can move after sales, with a warning and a
     confirm. Built.
  6. Admin may turn a stopped renewal back on; the member is emailed.
     Built.
  7. Recurring revenue leaves out renewals set to stop; a membership
     made free by a coupon is a member, not a payment. Built.
  8. The Plus page is listed for search engines only while sales are
     on. Built.
  9. A non-member's stored free grade is shown with its date, not
     rebuilt. Built.
  10. The Game Plan direction saves only on the Save direction button.
      Built.
  11. On The Clock draft room "your" wording for a looked-up team:
      AFTER LAUNCH. Do not build now.
  12. Lookup limits stay: 20 a minute League Pulse, 10 a minute Free
      Agent Finder. Built.
  Build 1, 3 and 4 with Opus fix agents BEFORE the Stripe test run, so
  the run covers them, then run the gate and commit.
  SESSION 4 ENDED HERE: Step 1 committed (e66de88e), nothing pushed, no
  Stripe test rows or objects were created. Next session starts at the
  three builds above, then STEP 2.
  SESSION 5 (2026-12-23): stopped by the usage limit before any code
  changed. Four Opus agents (the three builds, and the Terms and Privacy
  text) were started and then stopped by the lead; the tree was clean
  afterward and no migration was applied (0405 is still the newest).
  Start again at the three builds. Found for STEP 2: none of the Beacon
  Plus commits is pushed, so the live site runs no membership code; the
  membership tables are empty and membership_settings has no row (a test
  row with sales on can be inserted and deleted again); the Stripe CLI
  is not installed, so the test run needs a small script that reads
  test events from Stripe and posts them, signed with a local secret,
  to a local server started with the test keys and an empty
  RESEND_API_KEY; a customer on a test clock must be created at Stripe
  first and stored in stripe_customers so checkout reuses it; hosted
  Checkout has to be paid in Chrome (no API can pay a session).
  SESSION 6 (2026-12-23, late): built the three owner decisions and the
  Terms and Privacy text, uncommitted, and ended without a note here.
  Migration 0406 (membership_subscriptions.renewal_held_at) was applied
  and its types regenerated. It wrote the event forwarder for the Stripe
  test run at
  C:\Users\mjwal\AppData\Local\Temp\claude\s\449382294159\scratchpad\forward-events.mjs
  (usage in its header). No test rows were left in the database.
  SESSION 7 (2026-12-24): found the session 6 tree passing typecheck,
  lint and npm test (13,119). Three Opus reviews of the uncommitted work
  (implementation, access and data safety, accessibility and copy): 1
  must fix and 7 should fix in the renewal and chargeback code, 1 must
  fix and 9 should fix in copy, emails and checkout. All fixed by two
  Opus agents with a test each, plus two more points found while
  fixing (BP-43 to BP-47 in progress.md). Gate passed (13,162 tests)
  and the work is committed, not pushed. No migration after 0406.
  NEXT: STEP 2, the Stripe test run. Add to its list: the update in
  resumeHeldRenewal filtered on metadata->>cancel_at being null; a
  dispute opened, won and lost on a test payment, including two
  disputes on one payment; a held monthly with a season stop date.
  Known and left: if the server stops between Stripe accepting a stop
  date and our saving it, in the same moment a hold lands, nothing
  notices the stop was undone (very unlikely).
  CONFIRMED BY THE OWNER 2026-12-24, stays as built (an exception to
  decision 4, nothing left to ask): a renewal
  that was already past due, or whose charge had already started, when
  the chargeback opened is ended at once and does not come back after a
  win; the member buys again. Reason in the header of
  lib/membership/chargeback-hold.ts.
  STEP 2 STARTED 2026-12-24. TEST OBJECTS TO CLEAN UP WHEN DONE: Stripe
  test clock clock_1Uq4u2Kczl6r6N4oObwPRkUs (deleting it deletes its
  customer cus_VroXfzcZ2u2PME and subscriptions; the first clock is
  already deleted); also delete payment_webhook_events rows with
  livemode false from the test hours; database rows:
  stripe_customers for the admin account with livemode false, the
  membership_settings row "global" (sales on, program start
  2026-12-01, test only, delete it), and every membership order,
  period, renewal, event and perk code the test account gets. Local
  server: port 3100, scripts run-local.mjs, forward-events.mjs and
  stripe.mjs in the session scratchpad
  C:\Users\mjwal\AppData\Local\Temp\claude\s\600252937402\scratchpad.
  STEP 2 RESULTS SO FAR (2026-12-24, real Stripe test mode, test clock):
  PASS: monthly by card (order, access, renewal with trial to the next
  month); a renewal on the clock; card changed at Stripe is followed
  (only a NEWER card, by design); declined renewal shows payment failed
  with the last day; Update your card opens Stripe's page and the next
  retry recovers; ended after the grace days by the hourly job (Stripe
  subscription canceled, open invoice voided); upgrade monthly to
  yearly by card (credit, monthly ended, review code issued); dispute
  opened, hold placed by the hourly job, WON lifts it at Stripe (the
  metadata cancel_at filter ran); dispute LOST refunds the order,
  removes access, restores the replaced month, switches the code off.
  NOTES: Stripe's dispute test card raises the dispute in the same
  second as the payment, before the renewal exists, so the webhook
  cannot hold it and the hourly job does; a real dispute comes days
  later. A purchase on a clock already advanced past today fails with
  "trial_end" (clock artifact): use a fresh clock per scenario.
  DEFECT FOUND AND FIXED (tests added, gate passed, not yet rerun
  against real Stripe): a hold landing in the same second as an upgrade
  overwrote the monthly renewal's cancel reason ("upgrade" became
  "admin"), left a held mark on a canceled row and queued the
  membership ended email. The hold now leaves alone a renewal another
  path is ending. Files: lib/membership/stripe.ts (endHeldNow),
  chargeback-hold.ts, renewals.ts (handleDeleted).
  ALSO PASS: monthly bought while holding a coming season pass. The
  checkout showed six full charges, then about $2.04 on July 24, and
  the stop on August 1, 2027; Stripe holds that stop date (cancel_at)
  on the renewal. The last part month charge itself was not run on a
  clock.
  CLEANUP DONE 2026-12-24: both test clocks deleted at Stripe (with
  their customers and subscriptions); every test row removed
  (orders, periods, renewals, events, codes, the test stripe_customers
  row, test webhook events, the membership_settings "global" row);
  local server and forwarder stopped. The cleanup list above is
  finished. Order numbers FFB-100003 to FFB-100010 were used up by
  test orders; the sequence was not reset.
  STILL TO RUN (start a local server and a fresh clock again): the
  last part month charge on a clock (A7, B3, F2); season pass
  and yearly renewals; PayPal or Venmo purchase confirmed in admin;
  cancel, resume, move to a smaller plan; refund of a pass from admin;
  renewal at the agreed price after a price change; cancel in the hour
  a renewal invoice is in draft.
  SESSION 8 (2026-12-24, owner asleep): STEP 2 AND STEP 4 ARE DONE.
  STRIPE RUN, all on fresh test clocks, PASS: rerun of the upgrade with
  a disputed yearly payment (old monthly ended as "upgrade", no held
  mark, no ended email; the hold landed only on the new yearly); season
  pass by card with the Basic Review add-on; its renewal at the agreed
  $44.99 after the product price was raised; a full refund made at
  Stripe (order refunded, period revoked, renewal canceled, code off;
  the admin order page records a refund, it does not move money);
  yearly by card, cancel renewal, turn it back on, switch to the season
  pass and undo, switch to monthly and its first monthly charge on the
  yearly end date; yearly renewal; cancel in the hour the renewal
  invoice is in draft (ended at Stripe at once, draft never charged);
  season pass by PayPal confirmed in admin (no renewal); monthly kept
  until a season pass (stop date at Stripe, last part month $3.07 as
  checkout said, declined then paid, the waiting pass renewal created by
  the hourly job with its first charge on the next season start).
  A8 PASS (30 minute sessions accepted). B3 NOT A DEFECT (a trial with a
  stop date inside its first paid month is billed pro rata). F2: a
  declined part month is past_due at Stripe with cancel_at set; at the
  stop date Stripe cancels and leaves the invoice open.
  TEST LIMIT, not a bug: webhook events from a test clock carry the real
  creation time, so handleDeleted cannot see that the season has begun
  and records "customer" and queues the ended email. In real use the
  event time and the stop time match. Not verifiable on a clock.
  A7 WAS A REAL DEFECT, FIXED: Stripe refuses a trial end more than 730
  days ahead on create and on update. A card purchase whose first
  renewal is over 729 days away is now sold as one payment (checkout
  says so, no consent asked); createSubscriptionForOrder records
  renewal_too_far once and stops; a move to a smaller plan that far
  ahead is not offered and is refused with a message. See
  lib/membership/first-charge.ts.
  BROWSER PASS: /plus, /plus/example, checkout, membership, orders,
  Terms, Privacy, Game Plan, Trade Ideas, the six tools and the admin
  membership and order pages, at 1280 and 360 px, both editions, signed
  out (cookie stash), signed in not a member, lapsed, member and admin.
  Keyboard: choices panel (arrowing saves nothing; add, remove, team
  checkbox, reset with confirm, pass), standard plan links, Copy image
  and its announcement, the signed share picture (a bad or missing
  token gets the small generic picture), Sleeper account change dialog
  (not confirmed), League Pulse lookup, N2 and N4 confirmed, admin
  remove access dialog. N3 could not be reached (the league panel is
  not shown this week). Admin sees every state as a member, so the
  locked and member views were checked with is_admin switched off for
  a few minutes and switched back on (verified true).
  FIXED FROM THE PASS: every league page scrolled sideways at 360 px
  (the Plus mark's screen reader text escaped the sub menu row); three
  tap targets under 44 px.
  THREE OPUS REVIEWS of these fixes and of commit 915ad0ff: no high
  findings. FIXED: the card choice said "Renews on its own" for a one
  payment order; the one payment sentence is now in the checkout
  announcement; "Checking the code." is announced; a repeated code
  refusal is read again; the server builds the order terms once and
  reads the consent sentence from them; a page that disagrees with the
  server about renewal is sent back as "stale" both ways; a reopened
  order whose renewal changed or went away is refused; a won dispute no
  longer turns back on a renewal an upgrade is ending, and takes the
  hold's own "admin" reason off one it does turn on; a lost dispute
  clears a held mark left on a row ended elsewhere.
  LEFT, small: membershipContext words a reopened one payment card
  order as paid by hand (summary only, the grant rewrites it); a hold
  whose Stripe call is in flight while an upgrade finishes can leave a
  stray "stopped" event; no test for the two hidden plan change rows;
  the dev server once logged "Maximum update depth exceeded" on Trade
  Ideas or the Game Plan and once crashed a Game Plan refresh while a
  script waited on the clipboard; neither came back in five tries and
  the review found no cause (one unproven lead: useLeagueFormat in
  components/preferences-menu.tsx has an effect with no dependency
  list). Not rechecked on a production build.
  OWNER DECISIONS OPEN: (1) upgrade credit for a payment under an open
  chargeback: today a member can dispute a pass, upgrade by PayPal or
  Venmo with the disputed money as credit, and keep the upgrade if the
  dispute is lost (lib/membership/store.ts loadPeriodPayments; lead
  pick: count no credit while the dispute is open). (2) After a LOST
  dispute the member can still turn their own renewal back on (lead
  pick: leave it, they pay for it). (3) A season pass bought mid season
  is dated from the season or program start on the receipt and Stripe
  page while checkout says "from today" (lead pick: leave it). (4) The
  two year rule above (lead pick as built).
  FOR STEP 3 (Stripe dashboard, owner): the test mode checkout offers
  "Bank" because sessions send no payment method list; check the live
  payment method settings and turn bank off, since the site says card,
  Apple Pay or Google Pay.
  NEXT: the owner's Step 3, push and deploy, then item 6 of the list
  above. Test rows and Stripe test objects: see the session report; the
  one delete step was left waiting for the owner's confirmation.
  OPEN, RAISED BY THE OWNER 2026-12-24: the emails he received for the
  test membership orders spoke of order details and when to expect the
  review. In the code a membership order never places a review order:
  the grant makes one PLUS code and E14 (buildReviewCode in
  lib/email/order-emails.ts) tells the member to place the review
  themselves. buildMembershipReceipt has no review timing in it. The
  wording he saw ("when to expect the review") exists only in the
  review receipt (buildReceipt, same file). NOT YET EXPLAINED. Lead
  theory, unproven: the local server had no Resend key, so the live
  site, still on older code and reading the same database, sent the
  test orders' emails. TO DO before launch: get one of those emails
  from the owner (subject and first lines), find which builder wrote
  it, then read every membership string in checkout, the order page,
  the receipt, E14 and the reminder emails for the same promise: the
  member gets a code, and the review is ordered when they choose.
  EMAIL QUESTION ANSWERED 2026-12-24 from the owner's screenshot: the
  email for FFB-100015 had the subject "your Beacon Plus Yearly is paid
  for" and the rows "Review" and "Team: undefined in undefined". That
  is the review receipt (buildReceipt). This build's membership receipt
  has the subject "your Beacon Plus Yearly membership is paid for" and
  no Review or Team row, so the email came from the live site on older
  code. It goes away with the deploy. STILL TO DO: after deploy, place
  one test membership order and read the real emails; and the wording
  read of every membership string (code, not an order) noted above.
  OWNER DECISIONS 2026-12-24, NOT BUILT YET, each needs a test:
  D1. No upgrade credit for a payment while its chargeback is open
      (lib/membership/store.ts loadPeriodPayments; also an order priced
      before the dispute opened needs a check at payment or grant).
  D2. After a LOST chargeback the member cannot turn a renewal back on
      or buy by card. An admin can lift the block for that member on
      demand from the admin member page. Blocked by default. Needs a
      place to store the lift (likely a migration) and an event.
  D3. Season pass receipt dates: leave as is.
  D4. The two year rule: keep as built.
  D5. Program start is 2027-02-01. Memberships can be bought before
      then and start that day; team reviews stay on sale throughout.
      The settings row was deleted with the test data, so write
      membership_settings "global" again with programStartsOn
      2027-02-01 and sales enabled, and CHECK FIRST what a membership
      bought before the start date gets (starts 2027-02-01, not
      today) and what checkout, receipt and emails say about it.
      Also wanted if it is not a large change: a small notice on the
      Game Plan page that it becomes a paid feature after the 2026
      season, with a link to buy ahead. Report back if it is large.
  D6. Email logo: use a clean version of the logo with no black circle
      and give it a tidy frame, so it reads well when the mail client
      shows the email in light mode. Check dark and light in Gmail.
  SESSION 9 (2026-12-24, owner present): D1 TO D6 ARE BUILT. This note
  replaces the "NOT BUILT YET" list above.
  BUILT, with tests, three Opus reviews (no high findings) and their
  fixes, gate passed (typecheck, lint, 13,338 tests, build):
  - D1. A membership payment under an open OR lost chargeback gives no
    upgrade credit, carried credit included (lib/membership/
    disputed-credit.ts, store.ts). The order stores the disputes its
    price already left out. A PayPal or Venmo confirm is refused; a
    card payment that lands is recorded and waits (credit_disputed),
    with an admin email and order notice; a win grants it whenever it
    comes, access counted from the grant; a loss is a credit conflict.
  - D2. After a LOST membership chargeback, Beacon Plus card
    purchases, paying an unpaid membership order by card, resume, keep
    plan and plan change are refused, and open card pages are closed.
    Admin member page has a Card payments section to allow or turn
    off; the state is two membership_events kinds (card_block_lifted,
    card_block_restored) with livemode. Team reviews and donations by
    card are NOT blocked (owner's call). PayPal and Venmo stay open.
  - D5. Program start 2027-02-01. membership_settings "global" is
    {"sales":{"enabled":true},"programStartsOn":"2027-02-01"}.
    Monthly and yearly bought ahead start that day; a season pass
    bought now covers 2027-08-01 to 2028-01-31 only (owner: leave).
    Game Plan notice built (lib/membership/game-plan-notice.ts).
    The included review is worded everywhere as a code the member
    uses when they choose. Review code months count from the later of
    payment and program start (perkCodeExpiry).
  - D6. Email logo: public/img/email/ff-beacon-logo.png in a framed
    white tile (lib/email/layout.ts). It MUST stay under /img/email/,
    the only path the Vercel bot rule lets mail proxies load. The 13
    Supabase auth templates were regenerated and pasted into the
    dashboard; they show the alt text until the deploy.
  - Bank payments: Stripe's page offers Bank (Link instant bank).
    Tested in test mode, ACH and Link: access, code and renewal all
    work, no logic change. Wording made method-neutral: consent says
    "my payment method", labels say Stripe or payment. An unpaid
    order with the old "my card" consent is closed and sent back to
    checkout when its pay button is pressed. products.features text
    updated in the database to "by card or bank".
  STRIPE DASHBOARD, live, done 2026-12-24: orders webhook had 9 of 14
  event types; added invoice.paid, invoice.payment_failed,
  customer.subscription.updated, customer.subscription.deleted and
  customer.updated. Portal payment method updates were on. After all
  retries fail Stripe cancels the subscription (as the site expects).
  Branding: brand and accent #5A1EF5 (were #a855f7 and #22d3ee),
  checkout background #121019, button #5A1EF5, font Inter, shapes
  rectangular (were brand colors on, system font, rounded). Payment
  method settings were NOT changed (account-wide).
  NOT TESTED: no browser pass of today's UI (card payments panel,
  Game Plan notice, blocked member page); no Stripe run of D1 or D2;
  a year-two bank renewal, a failed or disputed bank payment; season
  and monthly by bank; real inbox rendering of the new logo.
  TEST DATA: all removed. Note for next time: a PayPal or Venmo test
  order has livemode null, so a cleanup keyed on livemode = false
  misses it and the hourly job grants it again. A live renewal row
  must be set to canceled before it can be deleted. Deleting a test
  Stripe customer and its stripe_customers row within 24 hours makes
  the next checkout fail once (idempotency replay), then heal.
  AFTER DEPLOY: rerun the 0404 seed; npm run backfill:order-snapshots;
  BP-05; confirm https://ffbeacon.com/img/email/ff-beacon-logo.png
  loads and read one real email in Gmail light and dark; place one
  test membership order and read its emails; check the live site.
  SESSION 9, LATER (2026-12-24): DEPLOYED AND LIVE. The owner pushed;
  the after-deploy list is done: 0404 seed rerun (nothing to correct),
  order snapshot backfill (1 of 2 filled), BP-05 applied as migration
  0407, email logo loads on the live site, the owner removed the
  GIPHY key from Vercel and the profiles sitemap from Search Console.
  A read-only check of the live pages found wording only; fixed with
  one Opus review (BP-54): Plus page code months counted from the
  program start; a pass too far ahead to renew shown as one payment on
  the Plus page and in the Terms; the block after a dispute says card
  and bank because checkout leaves out the whole Stripe choice;
  Terms and Privacy dated December 24, 2026.
  LEFT FOR THE OWNER, his choice of when: one real membership purchase
  to read the live emails and the logo in Gmail light and dark; a
  Stripe run of the two chargeback rules; a year-two bank renewal.
  Terms and Privacy promise a notice on the homepage or in the app
  before material changes take effect; none was checked for.
  NOT SEEN IN A BROWSER: the admin Card payments section (needs a
  lost chargeback), the blocked member page, locked and signed-out
  views after today's changes.
  OPEN, found 2026-12-24 after the third deploy (ORD-FIX-01, live and
  confirmed): the customer order page /my-beacon/orders/[order_id]
  logged React error 418 (hydration mismatch, args "HTML" and empty)
  on 2 of about 10 direct loads on the live site. The page looked and
  read correctly each time. Cause NOT established, and it is not known
  whether it predates the deploy. Leads: the args point at the html
  element, which a browser extension or the edition attribute script
  can change before hydration (the test browser runs an extension);
  the breadcrumb label is guarded until hydration. TO DO: reload the
  page repeatedly in npm run dev, read which element mismatches, and
  try once in a browser profile with no extensions.
  CORRECTION to the 418 lead above: in React the "HTML" argument means
  an element did not match (the other value is "text"). It does not point
  at the html tag, so which element mismatched is still unknown.
  BROWSER ERROR REPORTS (2026-12-24, migration 0408): uncaught browser
  errors, hydration mismatches included, are caught by
  instrumentation-client.ts (production builds only), sent to
  /api/client-errors and saved in client_error_reports (service role
  only). The owner is emailed at most once per message and page per 6
  hours and about 10 times a day. To read them in the SQL editor:
  select created_at, kind, path, message, noise, user_agent, details
  from client_error_reports order by created_at desc limit 50;
  Also 2 emails a day per network, one "limit reached" email a day, and
  rows are deleted after 90 days (the league-view-alerts run).
  details.extensionDetected, extensionIds, htmlTags and bodyTags say
  whether something we did not ship was on the page.
  HYDRATION 418, state at end of 2026-12-24: one real report so far
  (/players/jaylen-waddle-7526, Chrome on Linux). Not reproduced in 5
  local loads, 12 live loads of that page and 12 live loads of the
  order page, so the cause is still unknown. A hydration report now
  carries details.rebuilt (where, server, browser, difference: the
  part of the page React rebuilt, as tag and class names, and the
  first element that differs) and details.translated. Read the next
  report's details.rebuilt.difference before looking anywhere else.
  ===== END START HERE =====
- OPEN OWNER QUESTIONS at this note: when a kept-monthly member cancels,
  stop the season pass renewal too (lead pick: yes, both); the Sleeper identity limits (lead
  pick: both), and whether a suspended account may update its card (lead
  pick: no).
- Small cleanups queued: wire settings.manualActivationHours into the fixed
  "24 hours" copy; add /plus to llms.txt; /plus member line should use the
  end of all coverage, not the first window; a past-due member in grace
  with no running period sees the non-member /plus page.
- DO NOT use the Stripe test keys against this database until safety S1
  (A2) is fixed and committed.

## BP-05: database cleanup, only after the owner has pushed and the deploy is live

The live site still reads the signal tables (My Beacon layout, Long Shot
leaderboard, sign-out, sitemap, and its prebuild reads
signal_reserved_handles). Dropping first breaks production. It permanently
deletes 13 claimed handles (3 published: bigkahuna, kylethecaveman, mjwalsh),
3 posts, 1 reaction and 6 uploaded images. Tell the owner before running it.

One migration, next free number, saved and applied together, then regenerate
lib/database.types.ts and rerun the gate:
- Drop policies user_ranking_boards_select_profile_public and
  user_ranking_board_players_select_profile_public.
- Drop tables signals, signal_posts, signal_post_images, signal_comments,
  signal_follows, signal_handle_history, signal_reactions,
  signal_reaction_counts, signal_reaction_types, signal_reports,
  signal_reserved_handles.
- Drop functions signal_comments_enforce_limits, signal_follows_sync_count,
  signal_post_images_block_when_gif, signal_posts_block_gif_when_images,
  signal_posts_enforce_limits, signal_reactions_sync_count,
  signal_reports_dismiss_on_comment_delete,
  signal_reports_dismiss_on_post_delete, signal_reports_enforce_insert,
  signals_guard_handle, signals_record_handle_change,
  signal_target_publicly_viewable(text, uuid), signal_gif_valid(jsonb),
  signal_links_valid(jsonb).
- user_ranking_boards: drop constraints chk_ranking_board_primary_visible and
  user_ranking_boards_profile_top_n_check, indexes
  idx_user_ranking_boards_profile and uniq_user_ranking_boards_primary,
  columns profile_visible, profile_is_primary, profile_sort, profile_top_n.
- user_preferences.sleeper_league_settings: strip keys featured_league_id,
  shown_league_ids, signal_league_ids; update the column comment. Keep bio and
  avatar_path.
- storage.objects policies signal_media_select_own, _insert_own, _update_own,
  _delete_own. Empty and remove buckets signal-media (6 objects) and
  signal-reaction-emojis through the Storage API. Keep user-avatars and
  order-files.
- Guide content. Delete guide_pages my-signal and creator-profile (entries
  cascade). Delete entries 0aa6b4bd-2a92-4f75-91ba-9b2344a522ce,
  8f7b7b71-68f6-4e7b-974d-abbf2a03dff0, d095f260-48c4-46f8-adc4-e0cd0066e366,
  6dc0141c-4236-47d7-9d2f-6e127d6dc25f, b3650877-8345-49ee-8baf-17815f292401,
  c8c69cd5-1d62-498b-a9c0-f3753acbad4a, 632bbb8b-2095-4988-be15-006f7d82c7c5.
  Reword to drop the profile: c6f20e06-95a7-42af-881f-8d306edfc497,
  dba6511c-7cde-476a-9001-0d9cec56c033, 12243522-e587-4569-a2d1-4160262e2f50,
  92d7355f-7e3d-487d-9c11-bbb5cf3406f4, d7de88cf-edef-4214-ad8d-f20f873a0c9a,
  ea4b9e8e-04c5-447d-92c0-fcce596e25be, 144f55ef-edb6-467c-8afa-dec399f8bef4,
  aea0f510-0990-4a84-8e15-5cb1417a3f0f, c508c6ec-6bd4-4f95-9548-8b85653d0459.
- Verify: pg_policies, anon and signed-in reads of ranking boards, 404 on the
  three old profile URLs, editor redirects, the sitemap index, My Signal home,
  sleeper-leagues, My Beacon and Long Shot pages.
- Owner afterwards: remove GIPHY_API_KEY from Vercel, and remove
  /sitemaps/profiles.xml in Search Console if it was submitted on its own.

## BP-06: Beacon Plus, facts the design rests on

Prices: monthly 7.99, yearly 89.99, season pass 44.99 (August 1 through
January 31). Name: Beacon Plus. It gates the Game Plan first; later features
join the same membership, so entitlements are central and feature-keyed.

From the audit (2026-12-23):
- No subscription, membership or entitlement code exists. Stripe is REST with
  no SDK (lib/stripe/client.ts, GET and POST only), mode "payment" only, no
  Stripe Customer. PayPal and Venmo are links confirmed by hand in admin.
- One order row is one payment. markPaidIfWon in lib/commerce/orders.ts is the
  single paid path (RPC try_mark_order_paid), which always queues review work
  and sets due_at; a membership order must not enter the review queue or count
  toward maxOpenOrders.
- Every order today needs a team or a trade (CHECKs on products.intake_form
  and placements, the order input union in lib/commerce/intake.ts,
  describe.ts, order-sheet.tsx, emails).
- Coupons (lib/commerce/coupons.ts): no account lock, no code generator,
  redemptions counted from orders, count-then-insert is not atomic.
- Webhook app/api/orders/webhook/route.ts handles checkout session, refund and
  dispute events; route.test.ts 213-218 asserts invoice.paid is unhandled.
- Guard: lib/security/order-pages-auth.test.ts expects exactly six admin order
  pages and requireAdmin at the top of every admin action.
- Game Plan page app/leagues/[league_id]/game-plan/page.tsx renders on the
  server; gate before readCachedBlueprint (237) and loadBlueprint (425).
  Ungated today: both share image routes under app/api/og/blueprint, page
  metadata, the grade in BlueprintCta on the league overview, and the
  Blueprint snapshot inside a team review order.
- Nav: components/league-shell/jobs.ts LEAGUE_JOBS (Game Plan 82-89).
- Ads today: components/commerce/review-strip.tsx, review-rail.tsx,
  review-offer-section.tsx, post-draft-offer.tsx, trade-review-offer.tsx,
  components/blueprint-feature-strip.tsx (guest home),
  components/league-blueprint/blueprint-cta.tsx.
- Reminder cron: app/api/cron/order-maintenance (hourly),
  lib/commerce/maintenance.ts. Emails: lib/email/order-emails.ts.
- Copy that says free or no subscription must be reread: app/terms/page.tsx
  374-383, 414-415, 437; app/leagues/[league_id]/review/page.tsx 231, 265;
  components/blueprint-feature-strip.tsx 80; review-offer-section.tsx 116;
  post-draft-offer.tsx 130; app/api/og/blueprint card tagline; others listed
  in the audit (about, contact, donate, home, privacy, llms, json-ld).

Nine decisions asked of the owner on 2026-12-23, with the lead's pick:
1. Paywall start date: February 1, 2027 (not January 1), editable in admin.
2. Season pass by card renews every August 1.
3. Monthly is card only; Venmo and PayPal for season and yearly.
4. Coupons apply to the first payment only.
5. A new account-locked review code with every paid season or year, valid 12
   months.
6. Mid-season season pass price steps down 7.50 on the first of each month
   from October; only a full-price pass earns the free basic review.
7. Non-members still see the overall grade on the league overview.
8. Season pass is 44.99.
9. Stripe: test mode keys available? May the lead change the webhook event
   list through the API?

Defaults stated to the owner (in force unless they object): rewrite the Terms
recurring-charge sections; all sales final, cancel keeps access to period end;
7 days of access during failed-renewal retries; manual payments start access
on admin confirmation; upgrades credit unused days, downgrades apply at period
end; season to yearly swaps an unused basic code for a premium one; members
can open any team's Game Plan in a league they can view; admins always have
access; membership orders stay out of the review queue and open-order limit;
reminders 14 and 3 days before a non-renewing end and 7 days before a yearly
or season renewal.

Answers from the owner, 2026-12-23 (these override the picks above):
1. Paywall starts February 1, 2027, editable in admin.
2. Any card purchase (monthly, season, yearly) starts an auto-renewing
   subscription, with renewal reminder emails.
3. Venmo and PayPal ARE offered on every plan, monthly included, but subtly
   (not advertised; the card subscription is pushed). A manual payment buys
   one period with no renewal. Show a note that it is a one-time payment for
   one period and that activation can take up to 24 hours because the owner
   marks it paid by hand. Reminders tell them to pay again to extend.
4. A coupon can be created as first payment only or as a recurring discount.
5. A new account-locked review code with every paid season or year, renewals
   included. Each renewal sends the receipt plus a second email with the code.
6. Mid-season season pass: full price August and September, then 7.50 off on
   the first of each month from October. A reduced pass has no free review by
   default; a toggle adds the free basic review back for
   min(the discount, the basic review's live price from the products table).
   Never hardcode the review price.
7. Non-members see the real overall grade plus a detailed teaser built from
   EXAMPLE content (an example trade idea and so on), never from their real
   Game Plan, with a sales list of what is included.
8. Season pass is 44.99.
9. TEST_STRIPE_SECRET_KEY and TEST_STRIPE_PUBLISHABLE_KEY are both in
   .env.local for testing (publishable key added later the same day). The lead may change
   the Stripe webhook event list (dashboard through Chrome, account Mjwalsh
   LLC, or the API). Ask the owner only if a publishable key is truly needed.
The stated defaults stand (no objection).

## Review B1 findings still open

Copied 2026-12-23 from the Opus review of commit f8c91bdd (the scratchpad
copy can vanish). Line numbers are that commit. Must fix 1 is FIXED
(migration 0399). Must fix 2 is REPLACED by owner decision B (move a late
season payment to the next season). The two owner decisions at the end are
ANSWERED (decisions A and B above). Mark each item here when it is fixed.

#### . A season pass can be paid for after its season is over
- Where: lib/membership/reopen.ts:61-74, lib/membership/grants.ts:56-63, lib/membership/periods.ts:121-130, and the callers in app/actions/commerce.ts (startStripeCheckoutAction, switchPaymentMethodAction).
- Scenario A, reopen: a season order placed in September 2027 (season 2027, 44.99) expires. In March 2028 the customer pays it from the order page. membershipReopenRefusal drafts for now, so it prices season 2028, also 44.99. The amounts match and it is allowed, but the stored context still says seasonYear 2027. The grant writes August 1, 2027 to February 1, 2028: already ended. Charged, no access.
- Scenario B, late confirmation: a Venmo season order placed January 28 is confirmed February 3. Same result.
- Fix: (a) when an expired membership order is reopened, compare seasonYear, replacesPeriodIds, upgradeFromPlan, includedReview, credit and coupon amounts as well as the total, and refuse if any differ (or rewrite the whole context from the new draft in the same update that reopens it). (b) In grantPeriodForOrder, if the computed window ends at or before paid_at, do not insert it silently: throw so fulfillment_failed is recorded and alert the admin. (c) In the admin confirm action, refuse a season order whose season has ended and say why.

#### . The same unused time can be credited to two upgrade orders
- Where: app/actions/membership.ts:100-111 (open order check, then a later insert) and lib/membership/grants.ts:46-54 (an already revoked period is ignored).
- Scenario A, in sequence: a season member places a yearly upgrade by Venmo with a 40.00 credit. It expires unconfirmed. They place a second upgrade by card with about the same credit and pay it; the season period is revoked. The admin later finds the Venmo payment and confirms the first order, which is allowed from expired. Its revoke matches nothing, its period is stacked after the first, and the 40.00 is credited twice. A second Premium code is issued too.
- Scenario B, race: two create requests at once both pass the open order check, and both orders are payable.
- Fix: (a) a partial unique index on orders(user_id) where context->>'kind' = 'membership' and payment_status in ('unpaid','awaiting_confirmation') and stripe_invoice_id is null; on 23505 redirect to the open order. Check for existing duplicates first. Reopening an expired order must handle the same error. (b) At grant time, check that every id in replacesPeriodIds is either live or was revoked by THIS order. If another order consumed one, do not grant silently: record it for the admin with the credit amount, and warn before a manual confirm. This needs a record of which order replaced a period, for example a replaced_by_order_id column.

#### . An upgrade can end the old access without starting the new
- Where: lib/membership/grants.ts:46-88.
- Scenario: the update revoking the old periods succeeds, then loadPeriods or the insert fails. The customer has paid twice and has no access. markPaidIfWon only wins once, and nothing in this commit calls fulfillMembershipOrder again (the hourly cron is a later stage).
- Related: two different orders for one account granted at the same moment both read the same coverage end and get overlapping windows, losing paid time.
- Fix: do the grant in one database function (service_role only, search_path set, execute revoked from public, anon and authenticated) that takes a per-user advisory lock, returns the existing period for the order if there is one, revokes, computes or verifies the window, and inserts in one transaction. If the window stays in TypeScript, pass it in along with the coverage end it was based on, and retry if that changed. Ship the retry cron before sales open.

### Should fix

#### . A mid-season pass is credited as if it had been used since August 1
- Where: lib/membership/periods.ts:124-130 with lib/membership/credit.ts:27-37 and eligibility.ts:107-114.
- Scenario: a pass bought December 1 gets a period starting August 1. Upgrading on December 2 credits about 61 of 184 days, one third of the payment, although the customer has used one day of the 62 they bought. The plan says to credit the unused part of what was paid.
- Fix: for credit, measure from the later of the period start and the order's paid_at. loadPeriodPayments already reads the order, so return paid_at with the amount. Alternatively start the granted period at max(season start, program start, paid_at).

#### . Credit is lost on a second upgrade
- Where: lib/membership/store.ts:87-92.
- Scenario: monthly 7.99, upgraded at once to a season pass with 7.99 credit, so amount_cents is 3700. Upgrading to yearly the next day credits from 3700, not 4499. The 7.99 paid is gone.
- Fix: net paid = amount_cents + context.creditCents (the credit used) - refunded_cents.

#### . Refunds around an upgrade go wrong in both directions
- Where: lib/commerce/orders.ts recordRefund (the membership block), lib/membership/grants.ts:127-155, app/admin/orders/actions.ts:338.
- Scenario A: a season pass is upgraded with a 43.00 credit, then the admin refunds the old season order in full. The customer keeps yearly access, the 43.00 credit and the 44.99 refund. A lost chargeback on the old order does the same.
- Scenario B: the upgrade order is fully refunded. The yearly period is revoked, but the season pass it replaced stays revoked and its unused Basic code stays off. The customer paid 44.99 and has no access.
- Fix: for B, when an upgrade order is fully refunded, clear the revocation on periods that order replaced and that have not ended, and switch their unused codes back on (use the link from finding 3). For A, warn the admin on an order whose period was revoked for 'upgrade', state the credit already given, and require confirmation; on a chargeback, write a membership event and an admin notice.

#### . Coupon codes can be guessed through the create action without a limit
- Where: app/actions/membership.ts:113-159. The older createOrderAction in app/actions/commerce.ts:163 and 196 has the same order.
- Scenario: a signed-in caller posts a candidate code with a wrong expectedCents. A bad code returns "That code is not valid."; a good one returns "stale". Neither reaches claimRateLimitSlot, so the preview action's limit is bypassed. Short admin codes are exposed. (Included-review codes are account locked, answer with the same message, and have about 31^10 values, so they are safe.)
- Fix: when a code is typed, claim the order-coupon-preview slot after normalizeCode and before resolveCoupon, in both actions. Leave the order-checkout claim where it is.

#### . A lower renewing plan can be left running beside a new purchase
- Where: lib/membership/eligibility.ts:47-60 and 91-128.
- Scenario: a member with a live monthly renewal buys a season pass in March. The season window (August) does not overlap the current month, so the purchase is kind 'purchase' with nothing replaced. Monthly keeps billing, including August to January, and the season subscription then hits uniq_membership_subscriptions_live.
- Related: a monthly renewal that lands while a Venmo upgrade waits creates a period not in replacesPeriodIds, so the upgrade starts after that month instead of now.
- Fix: decide explicitly what a live lower subscription means for a non-overlapping purchase, and carry its id in the context so the paid step cancels or reschedules it. At grant time recompute the replaced set from live lower-plan periods.

#### 0. Settings fall back to defaults when a price or a grant depends on them
- Where: lib/membership/settings.ts:19-33, used by draftMembership, grants.ts:56 and fulfill.ts.
- Scenario: the admin has changed the program start, season dates or review products. One failed settings read is memoized as the code defaults for a minute, and an order granted in that minute gets a permanently wrong window or code. If the start was moved EARLIER than February 1, 2027, the gate also opens for that minute.
- Fix: keep the fallback for display only. Add a strict loader that throws on a read or parse failure (a missing row may still mean defaults), use it for pricing and fulfillment, and do not memoize a failed read.

#### 1. A code swap that fails is never retried
- Where: lib/membership/perk-codes.ts:57-64 and 106-113.
- Scenario: a season to yearly upgrade issues the Premium code, then replaceEarlierCodes fails. The error is logged and swallowed. A rerun returns early because the code exists, so the Basic and Premium codes both work.
- Fix: run replaceEarlierCodes on the "already issued" and "raced" paths too (it is idempotent), and report its failure as a failed step without losing the issued code.

#### 2. Hand-confirmed card orders still promise a renewal
- Where: app/admin/orders/actions.ts:158-200 and lib/membership/renewal-start.ts.
- Scenario: a customer with an unpaid card order pays by Venmo directly and the admin confirms it. payment_method stays 'stripe' and context.autoRenew stays true, so the receipt says it renews automatically though no card was saved, and the next stage will try to start a subscription with no payment method.
- Fix: when a membership card order is confirmed without a verified Stripe payment, set autoRenew false and renewsAt and renewalCents null before marking it paid. In the renewal step, require a verified payment intent with a saved payment method.

#### 3. Unconfirmed PayPal and Venmo orders show dates that will change [UI pass]
- Where: components/commerce/membership-order-details.ts:18 and 22, used at components/commerce/order-sheet.tsx:285 and on the admin order page; also context.summary.
- Scenario: a monthly Venmo order placed March 1 shows access from March 1; it is confirmed March 3 and both dates move. The "Set when the payment is confirmed" fallback never appears because checkout always fills the dates.
- Fix: for a manual order not yet paid, show that fallback, "It does not renew.", and the plan name alone as the subject.

#### 4. The end date differs by one day on the same page [UI pass]
- Where: lib/commerce/describe.ts:86-91 against accessWindowWords at line 64.
- Scenario: a PayPal season pass says "through Jan 31, 2028" in the access row and "ends on" February 1, 2028 below it, because the exclusive end is printed as a date.
- Fix: when the end is midnight Eastern, print the last covered day in both, through one shared helper.

### Optional

15. A free order can be stranded. app/actions/membership.ts:198-207: if try_mark_order_paid errors, the zero-total order stays unpaid with no expiry and holds its code, and later purchases redirect to it until the customer cancels it. Check marked.error, cancel the order and return an error.
16. A redeemed code can come back. perk-codes.ts:164 skips a code held by an order. If the membership is refunded and that review order is later canceled, the code is active again. On membership revocation, switch off every code from that order; an order already holding it is unaffected.
17. A recurring coupon can bring a renewal under 50 cents (pricing.ts:104-112), for example 7.50 off 7.99. Refuse such a coupon for a card purchase, or apply the same waiver as the first payment.
18. pricing.ts:27 is missing a space after "=" (formatting only).
19. Every inactive review code reads "replaced", including one ended by a refund (perk-codes.ts:233 and components/commerce/included-review-state.tsx). Say "This code no longer works." [UI pass]
20. A refunded membership still shows its full access window in the order header (order-sheet.tsx:285). Omit it or label it as before the refund. [UI pass]
21. The coupon account lookup in app/admin/orders/actions.ts (writeCoupon, about line 829) reads a failed search as "No account has that email address", and a substring search capped at 20 accounts can miss an exact address. Use an exact, case-insensitive lookup that keeps failure apart from no match. [UI pass]
22. A coupon scoped to a review product accepts "recurring", which does nothing. Reject it or store "first". [UI pass]

### Owner decisions

- A yearly membership taken with a 100 percent coupon still issues a free Premium Review. The plan says each PAID year includes one. Recommendation: no included review when the total is zero because of a coupon; keep it when the total is zero because of upgrade credit.
- A season payment that lands after the season ended (finding 2). Recommendation: refund it, and do not move it to the next season without asking the customer.

### Checked, no defect found

- RLS is on for all five tables and the live policies match the matrix in the migration. anon and authenticated cannot execute either function; search_path is set on both. Row reads as anon and authenticated were not exercised.
- Nothing admin-only is on membership_periods or membership_subscriptions.
- Plan is an enum; price, user and coupon are derived on the server; a changed total is refused as stale. Order actions go through ownedOrder.
- Sales off is bypassed only for admins. An access period read failure denies.
- Membership orders skip the queue, the due date and the open-order count.
- Program start is respected, including inside a season. Month-end clamping, leap years and Eastern midnights read correctly.
- Two new orders racing for one code are held correctly by the advisory lock.
- UI pass, from the diffs: no wrong headings, labels, small-screen hiding, hardcoded colors, unescaped email values or non-ASCII punctuation found.

### Important cases with no test (judged from test names)

- Paying an expired order whose code was used by someone else (1).
- Reopening an expired season order after that season; confirming one late (2).
- Two upgrade orders paid against the same periods; concurrent creates (3).
- The insert failing after the revoke, then a retry (4). The existing tests cover only the order of the two steps and the lost insert race.
- Credit for a pass bought mid-season, and for a chain of two upgrades (5, 6).
- Refund of an upgrade order and of the order it replaced (7).
- A live lower subscription with a non-overlapping purchase (9).
- Failed settings read during a grant (10); swap retry (11).
- Admin confirming a card membership order (12); order page for an unconfirmed manual order (13); access row and end sentence agreeing (14).
- Coupon lock admin action: unknown email, clearing a lock.
- lib/membership/test-db.ts ignores or(), gt() and order(), and has no 1,000-row cap, so tests on it cannot prove those.
- The trigger and try_mark_order_paid have no SQL-level test in this commit.

## Session 3 review findings (copied 2026-12-23; mark each when fixed)

Beacon Plus implementation review, f8c91bdd (exclusive) to da664412 (inclusive)

Method: read by hand at da664412. No tests, build, database or Stripe calls were run, so every scenario below is reasoned from the code, not reproduced. Line numbers are da664412.

Stripe facts several findings rest on (from Stripe's docs through a web search, not tested here):
- At a renewal date T, Stripe rolls the subscription to the next period and creates a DRAFT invoice. It finalizes and charges it about one hour later.
- Canceling a subscription outright turns off automatic collection on its draft and open invoices. cancel_at_period_end does not touch the draft already made for the new period (this second half is my reading of the docs). Confirm both with a Stage F test clock.

Counts: 5 must fix, 11 should fix, 5 optional.


MUST FIX

M1. A renewal is charged but never recorded when its plan is off sale
Where: lib/membership/renewals.ts:204-206 (createRenewalOrder), through loadMembershipProducts in lib/commerce/products.ts, which reads active products only.
Scenario: the admin switches Beacon Plus Monthly off sale to stop new sales. Existing monthly subscriptions keep running at Stripe. On the next renewal the card is charged, invoice.paid arrives, there is no active product, and the handler throws. The webhook answers 500 on every retry for about three days, then Stripe gives up. The member has paid, with no order, no period, no receipt and no review code. The only trace is a console line.
Fix: load the product for a renewal by membership_plan without the is_active filter, as renewalTerms in stripe.ts:158-164 already does. Keep the active filter for new purchases. Add a test with is_active false.

M2. Every renewing member loses access for about an hour at renewal
Where: lib/membership/access.ts (hasFeatureAccess and inGrace). inGrace answers only for status past_due.
Scenario: a card member's period ends at T, which is also the Stripe trial_end. Stripe drafts the invoice at T and charges about an hour later. Until invoice.paid is handled there is no live period, and the row says active, not past_due, so the Game Plan shows the locked sales page to a member in good standing. A season member is locked out for the first hour of August 1. A webhook outage makes the gap as long as the outage. (Later monthly renewals mostly hide this, because the new period starts at the paid time and so ends about an hour after the next T.)
Fix: treat a renewal in progress as access: the row is active, cancel_at_period_end is false, and the renewal date it was waiting for passed a short time ago (for example 24 hours). current_period_end cannot be used alone, because customer.subscription.updated moves it to the next period at T. Use the end of the newest period linked to the subscription; for a season pass use the current season's start. Apply the same rule in loadAdReader and readPlusMark, so the member is not sold to in that hour.

M3. Buying a bigger plan by PayPal, Venmo or a 100 percent coupon can leave the smaller plan's card renewal charging
Where: lib/membership/renewal-start.ts:20-22 with lib/membership/eligibility.ts:91-128.
The old renewal is canceled on a non-card purchase only when context.upgradeFromPlan is set. planPurchase sets that only when a smaller plan's PERIOD overlaps the new window. It never looks at the live smaller SUBSCRIPTION.
Scenario A: a season pass member whose card renews August 1, 2028 buys a yearly membership by Venmo in March 2028. The season period ended January 31, so nothing overlaps and the order is kind "purchase" with upgradeFromPlan null. On August 1 the card is charged 44.99 for a season the paid year already covers. This is the normal state of every renewing season member from February to July.
Scenario B: a monthly member's card is declined, the month has ended and the row is past_due. They buy a year by PayPal to fix it. Stripe keeps retrying the monthly card, and a later success charges them and restarts monthly renewals beside the year.
This is wider than open question 9 in handoff.md, which covers only a monthly member buying a season pass ahead of time.
Fix: put the live lower subscription's id in the draft and context whenever the new window covers its next charge, and have startRenewalForOrder replace that renewal for any payment method. The "season bought ahead" case can still wait for the owner's answer.

M4. A failed cancel of the old renewal is never retried when the upgrade was not paid by card
Where: lib/membership/maintenance.ts, missingFrom (the noRenewal test), with renewal-start.ts:21 and stripe.ts:430-432.
Scenario: a monthly card member upgrades to yearly by Venmo, or the credit or a coupon covers the whole price. Stripe times out on the DELETE, replaceEarlierRenewal throws and the renewal step is recorded as failed. The hourly repair selects an order for its renewal only when payment_method is stripe and autoRenew is true, so this order never qualifies. retryCancels reads only subscription_cancel_failed events, which only a refund writes. The monthly card is charged every month beside the paid year.
Fix: when replaceEarlierRenewal fails, write subscription_cancel_failed with the old subscription's id, and store the reason in the event so retryCancels cancels with "upgrade" and not its fixed "refund". Or have missingFrom also select a paid order with upgradeFromPlan whose account still has a live subscription from an earlier order. Test: a Venmo upgrade, Stripe 500 once, then the cron.

M5. Canceling in the hour after a renewal date says "You will not be charged again", then the card is charged
Where: app/actions/membership-manage.ts (cancelMembershipRenewalAction, the atOnce choice) and lib/membership/stripe.ts:263-287.
Scenario: a yearly member's renewal date is 10:00. At 10:20 they cancel. The row is active, so the code sets cancel_at_period_end at Stripe, which now applies to the NEW year. The draft invoice is finalized near 11:00 and 89.99 is charged. The email already said no more charges. The M2 lockout in the same hour makes a cancel then more likely.
Fix: before choosing, read the subscription and its latest invoice at Stripe. If a subscription_cycle invoice is draft or open, cancel at once with cancelSubscriptionNow (paid periods are not touched), and delete the draft or void the open invoice if its automatic collection is still on. If the invoice is already paid, set cancel_at_period_end and state the new end date.


SHOULD FIX

S1. A renewal is granted by the plan on our row, not the plan that was billed
Where: lib/membership/renewals.ts:203 (plan = row.plan), with changeRenewalPlan in stripe.ts:347-374.
Scenario A: a yearly member moves to monthly. Stripe accepts the change, then the updateRow at stripe.ts:362 fails. The action says "Nothing changed". The updated webhook syncs status, dates and the cancel flag but not the plan. The next invoice is 7.99, the row still says yearly, and the member gets a full year and a Premium Review code. Only a renewal_amount_mismatch event is written.
Scenario B: in the draft hour after a yearly renewal date the member moves to monthly. row.plan becomes monthly, then the drafted 89.99 invoice is paid and one month is granted for 89.99.
Fix: take the plan from the invoice line (the product id maps through STRIPE_PRODUCTS). In handleUpdated, sync plan and amount from the subscription item. In changeRenewalPlan, refuse while a cycle invoice is draft or open.

S2. Subscription events are trusted in whatever order they arrive
Where: lib/membership/renewals.ts:423-439 (handleUpdated).
Scenario A: a season renewal is declined on August 1. customer.subscription.updated (past_due) is handled, but invoice.payment_failed hits a database error and waits for Stripe's retry. The row is past_due with past_due_since null. graceEndsAt then has only the period that ended January 31, so grace looks over since February. The next hourly run cancels the renewal at Stripe and emails that the membership ended, with no grace days and no card retries.
Scenario B: an older "updated" event is retried after a newer one. A stale "active" ends grace access for a past_due member. A stale "past_due" after a paid yearly renewal leaves the row past_due: resume and plan change are refused, and no renewal reminder goes out while it stays that way. A stale cancel flag can show "canceled" on a renewal that will charge.
Fix: in handleUpdated, read the subscription from Stripe and write that, as handleInvoicePaid does. Set past_due_since when the status becomes past_due and it is null. In endGrace, skip a row with no past_due_since.

S3. The declined-card date is months in the past for a season pass
Where: lib/membership/renewals.ts:395-399 and declined() in app/actions/membership-manage.ts.
Both add graceDays to the end of the latest period. graceEndsAt in access.ts, which decides real access, uses the later of that end and past_due_since.
Scenario: a season renewal is declined August 1, 2028. The email says "Your access continues until February 8, 2028." Resume or change plan says "Update it by February 8, 2028 to keep Beacon Plus." The real end is August 8.
Fix: use graceEndsAt in both places, with the past_due_since just written.

S4. Before the paywall date, an upgrade credits a period without ending it
Where: lib/membership/grants.ts:142-144 (replaces is empty whenever window.startsAt is after paidAt).
Every window bought before February 1, 2027 starts later than its payment, so no upgrade in the launch period ends what it replaced.
Scenario A: in January 2027 a member buys monthly (February 1 to March 1), then upgrades to yearly with a 7.99 credit. The monthly period is not revoked. If its order is refunded later there is no "credit already given" check or refund_after_upgrade event, because both look for revoked_reason upgrade. The same with a 44.99 season pass gives 44.99 of credit and a 44.99 refund.
Scenario B: two yearly orders credited for the same month (one Venmo order expired and confirmed later, one paid by card) both grant. The replaced_elsewhere guard checks only p_replaces, which is empty. This is earlier finding 3 again for the whole pre-launch period.
Fix: pass every replaced period that loses nothing by ending now: one that has not started, or whose remaining time begins at or after window.startsAt. Leave out only a period giving access now when the new window starts later (the late season case). In that case the order still carries the credit, so also check for double credit there.

S5. Upgrade credit pays back a review add-on the customer keeps
Where: lib/membership/store.ts:123-127 (netPaidCents is the whole charge), used by eligibility.ts.
Scenario: a 100 percent coupon makes a season pass free, and the buyer adds a Premium Review for its price less 10 percent. They redeem the code at once, then upgrade to yearly the next day. The credit is nearly the full add-on price although nothing was paid for the membership. They keep the used review and also get the yearly plan's Premium Review.
Fix: when context.freeByCoupon is true, subtract reviewAddOnCents (after any credit applied to it) from netPaidCents. Decide the same question for the mid-season Basic add-back when its code has been used.

S6. A late confirmation can give a second period for a season already held
Where: lib/membership/seasons.ts:78 (seasonForPayment returns the ordered year without checking held years).
Scenario: a Venmo season order for 2027 expires unconfirmed. The customer buys the same season by card. The admin then finds the Venmo payment and confirms the expired order. Season 2027 has not ended, so a second 2027 period is written over the first. The customer paid twice for one season and nobody is told. A Basic code is issued for each.
Fix: treat a held ordered year like an ended one and use the next free season, with the same movedFromSeasonYear record. The words "paid after the season ended" in the event, admin notice and email then need a second wording. Or stop with an admin notice and let the admin refund.

S7. The hourly repair misses two kinds of unfinished fulfillment
Where: lib/membership/maintenance.ts, end of missingFrom (period && !noCode && !noRenewal returns nothing).
Case A: a season to yearly upgrade issues the Premium code but switching off the old Basic code fails (swapError). perk-codes.ts says the next run finishes it, but the code, period and renewal all exist, so no run selects the order. Both codes stay usable. Earlier finding 11 is fixed only for a manual rerun.
Case B: a PayPal season order moves to the next season, the period is written, then writeContext fails. The period exists, no code is missing and a manual order needs no renewal, so repairContext never runs. The order page keeps the drafted dates, and the late payment button never appears because movedFromSeasonYear was not saved.
Fix: also select an order whose newest fulfillment_failed event is newer than its last complete run (write a small fulfillment_completed event), or compare context.windowStartsAt and windowEndsAt with the period and look for active codes on replaced orders.

S8. A renewal's receipt and review code emails can be lost
Where: lib/membership/renewals.ts:309-361. followUp is returned only at the end, after more database writes.
Scenario: a yearly renewal is marked paid and its Premium code is issued. Then updateLive at 333 or 337 throws on a brief database error. The route answers 500 and never schedules followUp. On the retry the order is already paid, so followUp is undefined. The receipt has its own hourly retry, but the code email is sent only by the call that created the code, so it never goes. The admin's paid notice is lost too.
Fix: catch errors after the order is won, so followUp is always returned, and let a later event sync the row. Better, record that the code email was sent and let the cron send any code with no such record.

S9. A Stripe subscription we do not recognize is ignored for good, and one path creates it
Where: lib/membership/stripe.ts:619-623 and renewals.ts:163-164.
Scenario: the member cancels, or the admin refunds, while createSubscriptionForOrder waits on Stripe. The row is canceled first, then the subscription is created. The code calls deleteAtStripe but ignores a false answer. If that delete fails, a live subscription exists whose id is on no row. At its trial end the card is charged, findRow returns null, and invoice.paid is answered 200 "no-subscription". No order, no alert, repeated every period.
Fix: check the result of deleteAtStripe; on failure store the Stripe id on the row and write subscription_cancel_failed, and let retryCancels take a canceled row that has that event. In ourInvoice, when the metadata product is ours but no row has the id, look the row up by metadata.subscription_row_id. If there is still none, write a membership event and notify the admin.

S10. Nothing finds a renewal whose webhook never arrived
Where: lib/membership/maintenance.ts (no such step). First payments have reconcileStripeOrder; renewals have nothing.
Scenario: the webhook secret is wrong, or the new event types were never added to the endpoint, for longer than Stripe retries. Members are charged and lose access when their period ends. The rows stay active, so the cron sees nothing wrong and expiry reminders are held back.
Fix: an hourly capped step over active and past_due rows whose newest linked period ended more than three hours ago, or whose current_period_end has passed. Read the subscription's latest paid cycle invoice at Stripe and pass it to handleRenewalEvent, which is already safe to repeat.

S11. A hand-confirmed payment starts access on the typed payment date, not at confirmation
Where: confirmManualPaymentAction in app/admin/orders/actions.ts (paidAtIso) into grants.ts:115 and 128. The plan says access runs from the moment the admin confirms.
Scenario A: a Venmo month is paid Monday and confirmed Wednesday with Monday typed as the received date. The month runs from Monday, so the customer loses two days they had no access for.
Scenario B: a season pass is received January 30 and confirmed February 3 with the January 30 date. seasonForPayment sees January 30, before the season's end, and grants the season that is already over. The customer paid and has nothing. This is the case owner decision B was meant to cover, and it works only when the date is left at now.
A date in the future is also accepted, and would start access late.
Fix: keep paid_at for the books, but grant a manual payment from the later of paid_at and the current time, stored so a retry uses the same instant. Refuse a future date.


OPTIONAL

O1. The "membership ended" email can go out twice. lib/membership/notify.ts reads for an earlier send, sends, then records. endGrace (and an at-once cancel by the member) deletes the subscription at Stripe and sends its own email while Stripe's deleted event arrives seconds later and does the same. Both can pass the read. Claim the key with an insert under a unique index before sending.

O2. A failed read while canceling a refunded renewal leaves it running. In cancelRenewalForOrder (stripe.ts:680-682) the outer catch only logs. If the order or subscription read fails after a refund, no subscription_cancel_failed event exists, so nothing retries and the refunded customer is charged again. Write an event with the order id there and have retryCancels resolve it. Rare, but it costs the customer money.

O3. An order page keeps promising a renewal that will not happen. When the renewal is skipped (renewal_no_card, renewal_date_passed, or superseded) the context keeps autoRenew true and renewsAt, so renewalSentence still says "It renews automatically on ...". Clear those fields when the skip is recorded.

O4. A yearly plan bought on August 1 and moved to the season pass skips a year. nextSeasonStart (stripe.ts:306-310) takes the first season start on or after the period end. A year that ends August 1, 2028 at 10:00 is ten hours past that season's start, so the next charge is August 1, 2029 and the 2028 season is missed. This is the literal rule in the plan, but August 1 is a likely purchase day. Compare by Eastern calendar date.

O5. The ended email names the day after the last covered day. buildMembershipEndedEmail prints the exclusive end: "ended on February 1, 2028" where every other page says January 31. Use lastCoveredInstant.


EARLIER REVIEW B1 FIXES, CHECKED BY READING
Hold: 2 (the reopen path rewrites from a fresh quote), 4 (one transaction), 5 (credit from the paid date), 6 (credit chains), 8 (code guessing is metered), 10 (strict settings for pricing and grants), 12 (hand-confirmed card orders do not renew), 13, 15, 16, 17, 21, 22.
Hold with a gap: 2 for a late confirmation with a typed date (S11), 3 and 7A before the paywall date (S4), 11 (S7), 14 except the ended email (O5).
Still open: 9. See M3 for the part that goes past the owner question.
Not checked: 18, 19 and 20 in detail.


NO DEFECT FOUND
- A second season pass bought during a held season covers August 1 of the next year up to February 1 after it, at full price, and its card renewal is the August 1 after that.
- The October to January price steps change at Eastern midnight. Month-end clamping and the clock changes read correctly.
- One order per invoice holds through the unique index, and a redelivered or concurrent invoice.paid finishes the same order.
- The Game Plan page checks access before any read of the full plan. A non-member gets only the overall grade, a failed period read denies, and league_blueprint_cache is service role only in its migration.
- New team review orders keep only the grade and label on the order row. Older orders still expose the full view to their owner until the backfill runs (already noted in handoff.md).
- Reads past 1,000 rows in maintenance.ts are paged with a stable order. Prices are worked out on the server. No date formatting without a time zone was seen in the files read.


IMPORTANT CASES WITH NO TEST (from test names and the test files read)
- A renewal for a plan that is off sale (M1).
- Access between the period end and invoice.paid (M2).
- A live lower subscription whose period has ended, with a yearly bought by Venmo (M3).
- The cron after a failed cancel on a non-card upgrade (M4).
- Cancel and plan change while a renewal invoice is a draft (M5, S1).
- An invoice amount that belongs to another plan (S1). The current test checks only the mismatch event.
- past_due arriving through "updated" with no payment_failed; events out of order (S2).
- The date in the payment failed email for a season pass (S3).
- An upgrade granted before the paywall date, checking the replaced period is revoked (S4). eligibility.test.ts covers the quote, not the grant.
- A database failure after a renewal is marked paid (S8).
- invoice.paid through the real fulfillment: renewals.test.ts mocks fulfillMembershipOrder, so no test there shows a paid invoice producing a period that follows the last one.
- A confirmation with a typed past or future date (S11).


WHERE THE STAND-IN (lib/membership/test-db.ts) IS MORE FORGIVING THAN POSTGRES
- No uniq_orders_open_membership, and unique columns are checked on insert only, never on update. A test cannot show that a second open order, or reopening an expired one, is refused.
- maybeSingle() returns the first row when several match. PostgREST returns an error. Code that expects one live subscription passes with two.
- No CHECK constraints: plan, status, cancel_reason and event kind values, renewal amount not above list, amount = list - discount, and ends_at after starts_at are never tested.
- select() ignores its column list, so a misspelled or missing column passes.
- or() is a no-op, and there is no 1,000-row cap. maintenance.test.ts pages past its own page size, not the cap.
- Timestamps are compared as text. Two spellings of one instant ("Z" and "+00:00") are equal in Postgres and different here, and gt or lte on mixed formats can sort wrongly.
- grant_membership_period is re-implemented by hand with no lock, so the concurrency tests check the stand-in, not the SQL. handoff.md says the real function was exercised once in a rolled-back transaction; nothing repeats that.
- renewals.test.ts replaces rpc with its own version of try_mark_order_paid, which refuses only an already paid order. The real one also refuses canceled and refunded orders.
BEACON PLUS PRE-LAUNCH SECURITY REVIEW
Range: f8c91bdd (exclusive) to da664412 (inclusive). Read-only. Live database checked with SELECT queries only.
Findings come from reading code and live policies. Nothing was run against Stripe and no scenario was executed.

Counts: must fix 1, should fix 5, optional 10. One known owner decision is listed separately and not counted.

MUST FIX

M1. A renewal is charged but never recorded when its plan is switched off
Where: lib/membership/renewals.ts 203-206 (createRenewalOrder), using loadMembershipProducts in lib/commerce/products.ts 54-62, which returns active rows only. The admin product form can set is_active false on a membership row (saveProduct, products.ts 136).
Scenario: the owner takes the yearly plan off sale. Members who already renew on it keep their Stripe subscription. On the renewal date Stripe charges the card and sends invoice.paid. createRenewalOrder throws "There is no active product", the webhook answers 500, and Stripe retries for about three days, then stops. The member has paid and has no order, no access period, no review code and no receipt. The hourly cron cannot repair it, because it only looks at orders that exist. A later refund finds no order either.
Fix: in createRenewalOrder read the product by membership_plan whatever its is_active is (renewalTerms in lib/membership/stripe.ts already does this). "Off sale" should stop new purchases only. Add a test with the product inactive. Also consider a cron check for paid Stripe invoices with no order.

SHOULD FIX

S1. Test mode and live mode are not kept apart once a subscription or order row exists
Where: lib/membership/stripe.ts: deleteAtStripe 213-219, cancelSubscriptionNow 221-261, setCancelAtPeriodEnd 263, changeRenewalPlan 320, createSubscriptionForOrder 475. lib/membership/maintenance.ts: repairFulfillment, endGrace, retryCancels. membership_subscriptions.livemode and orders.livemode are stored and never compared with the key in use.
Scenario A: a server using a test key is pointed at the production database (local testing does this) and a cancel, an upgrade or the cron acts on a live subscription row. Stripe answers 404 because that id does not exist in test mode. deleteAtStripe treats 404 as "already gone", so the row is marked canceled while the live subscription keeps charging the card.
Scenario B: the owner makes a test mode purchase against the production database. The production cron finds the paid test order with its renewal missing and works on it with the live key: it can mark the account's earlier subscription canceled, then fails to read the payment intent and reports a failure on each hourly run.
Fix: before any Stripe call on an existing row, compare row.livemode with the mode of the key and refuse when they differ. Treat 404 as "gone" only when the modes match. In the cron, skip orders and subscriptions of the other mode. Do this before test mode work starts.

S2. An unpaid card order can hold its price and upgrade credit for as long as the customer keeps it open
Where: lib/membership/reopen.ts 80-88 (an order that is not expired is quoted as of created_at), with startStripeCheckoutAction in app/actions/commerce.ts 494 and startStripeCheckout in lib/commerce/stripe.ts 189-202, which pushes expires_at forward on each new session. Nothing limits the order's total age. grant_membership_period does not check that the credited time is still unused.
Scenario: a signed-in member with a 44.99 season pass starts a yearly upgrade on August 1 and gets close to 44.99 of credit. They do not pay. A small script calls the "open card page" action before each session ends (60 minutes by default), so the order never expires. On January 31 they pay about 45.00 for a year, with full credit for a season they have used. switchPaymentMethodAction followed by "I sent the payment" also holds the order open, though there the admin has to confirm it.
Fix: give a membership order a fixed maximum age from created_at (24 hours by card, the manual window for PayPal and Venmo). Past that, treat it as expired and quote it again.

S3. One existing order still exposes the full Game Plan to its customer
Where: orders.context, blueprint.view. Live data: 1 paid team review order (889cd07d-d381-4248-8b08-8712b72b9151) still has blueprint.view, and there are 0 rows in order_admin_snapshots, so the backfill has not run.
Scenario: the customer on that order can read the whole Game Plan view (as it was at order time) from their own orders row through the Supabase API, because context is in the authenticated column grant. It is one team at one moment, and nobody else can read it. The paywall date has not arrived, so nothing paid is exposed today.
Fix: once da664412 is live, run npm run backfill:order-snapshots, then confirm no order has blueprint.view. Do it before the paywall date.

S4. Deleting an account in the Supabase dashboard leaves its Stripe subscription charging
Where: supabase/migrations/0398_beacon_plus.sql 53 (membership_subscriptions.user_id is on delete cascade, and stripe_customers too).
Scenario: the owner deletes a member's auth user. The subscription row goes with it, Stripe keeps charging the card, and the webhook answers "no-subscription". Nothing on the site shows it. A search found no deletion path inside the app, so this needs a manual action.
Fix: block the delete while a live subscription row exists, or write down a cancel-first step.

S5. Monthly time can be credited twice when a season pass is bought before its season starts
Where: lib/membership/grants.ts 142-144 against lib/membership/eligibility.ts 91-118.
Scenario: a monthly member whose month runs July 15 to August 15 buys the season pass in July. The quote takes off the unused part of the month. At the grant the season window starts later than the payment, so p_replaces is empty and the monthly period stays on. The member keeps the credited month, and a later yearly upgrade credits that month again as well as the season pass. The loss is at most about one monthly price per case.
Fix: when the new window starts later, give no credit, or end the replaced period at the new window's start and credit only the time after that. The quote and the grant must follow the same rule.

OPTIONAL

O1. Paywall settings fall back to the code defaults on a failed read (lib/membership/settings.ts 48-55, used by access.ts 109 and game-plan-gate.ts 25). The default is premium from 2027-02-01, so after that date a failed read denies. If the owner moves the date earlier in admin, a failed read before February 1 opens the Game Plan and the full share pictures for that request, and a picture can stay cached. Fix: fall back to the last good value, or deny when the settings cannot be read.
O2. Stripe error bodies are logged, up to 500 characters (lib/stripe/client.ts 154). Customer creation now sends an email address, and an error such as "Invalid email address: ..." would put it in the logs. Fix: log error.type, error.code, error.param and the request id only.
O3. The customer creation idempotency key contains the email address (lib/membership/stripe.ts 102). Stripe advises against personal data in these keys. Fix: use a hash of the address.
O4. previewMembershipQuoteAction (app/actions/membership.ts 288) is not rate limited when no code is typed. A signed-in account can loop it, at several database reads a call. Fix: a generous limit on the no-code path.
O5. A new team review order still stores blueprint.statusLabel in orders.context (lib/commerce/context.ts 174-181). A non-member can place an unpaid order and read the status label of the Game Plan, which the paywall otherwise hides. Migration 0400 allows this on purpose, but it disagrees with "only the overall grade". Fix: move the label to the snapshot, or record that it is accepted.
O6. membership_periods.revoked_reason can be 'dispute' and is customer readable, while the rest of the code keeps chargeback records internal. The customer opened the chargeback, so the harm is small. Fix: store 'refund' there and keep the detail in membership_events.
O7. The five tables in 0398 keep Supabase's default table grants for anon and authenticated. RLS blocks every row read and write, so this is not a leak. 0400 revoked them on its own table. Fix: revoke all on the service-role-only tables, and leave SELECT only on the two customer readable ones.
O8. changeMembershipPlanAction does not check that the target plan is on sale (renewalTerms reads the product without is_active). A direct call can move a renewal to a plan the owner has switched off, which would then hit M1. Fix: refuse an inactive target plan.
O9. If the owner moves the paywall date earlier, or turns the switch on after the date, full share pictures already cached can be served for about a day (lib/membership/game-plan-gate.ts 45-53, one hour fresh plus one day stale). Fix: purge the CDN when the setting changes, or shorten the stale time.
O10. handleUpdated (lib/membership/renewals.ts 423-439) writes status and cancel_at_period_end from the event body. A delayed older event can overwrite newer state, for example showing renewal off while Stripe will charge. Fix: read the subscription from Stripe before writing.

OPEN OWNER DECISION (already in handoff.md, not counted)

A suspended account cannot stop its own renewal (app/actions/membership-manage.ts 161-172), so its card is still charged at the next renewal. Recommended: let a suspended account cancel, and only cancel.

CHECKED AND SOUND

Row level security and functions (live database)
- RLS is on for all eight tables, and the policies match the migration headers. Periods and subscriptions are select own only. Settings, events, stripe_customers, order_admin_snapshots and coupons are service role only. No client write policy exists on any of them.
- orders has a column-level SELECT grant that leaves out the chargeback, duplicate, mismatch, refund note, receipt, metadata, subscription and invoice columns.
- grant_membership_period, try_mark_order_paid and orders_enforce_coupon_limits have a fixed search_path, and neither anon nor authenticated can execute them. The live coupon trigger function matches 0399.
- league_blueprint_cache has no client policy, so the stored Game Plan cannot be read through the API.
- is_admin has no client insert or update grant, and a trigger guards it.

Actions and routes
- Every customer action takes the user from the session on the server. Order actions re-read the order and compare user_id. The manage actions take no id at all and find the subscription by user.
- Prices, dates, credit, coupon and account are worked out on the server. expectedCents is only compared.
- Input is validated before a rate limit slot is claimed.
- Every admin order action calls requireAdmin first, and the admin order page calls it before reading the snapshot.
- The cron needs CRON_SECRET, compared in constant time, and fails closed.
- The webhook checks the signature on the raw body, with a five minute tolerance, before parsing. Events are recorded by id. A replayed event cannot grant twice: the ledger, the unique invoice index and one period per order stop it. Late, out of order events are O10.

Game Plan paywall
- A non-member's page returns before the stored view is read. Only the overall grade reaches the locked page. The preview is fixed example content.
- Page metadata and both share image routes show the grade only once the feature is premium, and the full view is not read. The cache lifetime of full pictures is cut to end at the paywall date.
- The page is rendered per request, so no page is shared between a member and a non-member.
- A failed period or grace read denies access.
- The league overview sends only the overall grade to a non-member.

Order snapshot
- New team review orders, customer and admin made, store the full view in order_admin_snapshots only. A failed snapshot write never puts it back on the order.

Codes and coupons
- The account lock, the total limit and the per-user limit are enforced in the database under a lock.
- Codes have 10 random characters from a 31 character set, made with node crypto.
- An unknown code and a code locked to another account get the same message, in the check and in the database error.
- Code entry is rate limited per account in the preview and the create actions.

Secrets, personal data and Stripe
- The Stripe key stays on the server. No key or token is logged or sent to the browser.
- Membership emails escape every interpolated value.
- Stored Stripe data is an allow-listed projection, and the redaction drops customer fields from invoices too.
- Apart from O2, membership log lines name ids and not addresses.
- Checkout sessions, customers and subscriptions use idempotency keys. Products use fixed ids.
- stripe_customers is keyed by account and mode.
- Session, invoice and subscription events are ignored unless our metadata matches. Refunds and disputes are matched by a payment intent we stored.

NOT COVERED
- No Stripe call, webhook delivery, test or browser session was run.
- RLS was confirmed from the live policies and grants, not by querying as anon or authenticated.
- Not read: lib/membership/review-prices.ts and offers.ts, most of the small ad components, and the customer order pages.
- Uncommitted files and the new pages being built are out of scope.
BEACON PLUS SECURITY REVIEW, ROUND TWO
Range: everything after da664412 (commit 766638c8) plus the uncommitted working tree, read at its current state on 2026-12-23.
Read-only. Findings come from reading the code and from SELECT queries on the live database. No scenario was executed, no test was run, and nothing was sent to Stripe.

Counts: must fix 1 (already with the owner as an open question), should fix 1, optional 2.


MUST FIX (before the paywall date)

M1. "Own team" rests on a Sleeper username nobody has to prove is theirs
Status: already recorded in handoff.md ("SLEEPER IDENTITY LOOPHOLE") and waiting for the owner. Confirmed here from the code. The details on the planned fix are new.
Where: app/actions/sleeper-handle.ts 118-191 (saveSleeperHandle) and 194-225 (clearSleeperHandle), read by lib/membership/own-team.ts 33-56.
Scenario: a paying member types a league mate's Sleeper username into their own FF Beacon account. saveSleeperHandle checks only that Sleeper has such a user, and stores that user's id. loadOwnTeam then reports the league mate's team as the member's own. The member opens that full Game Plan, copies the signed picture link, and saves the next username. The limit is 6 saves a minute, so a 12 team league takes a few minutes. Each link then works for 7 to 8 days for anyone who has it, even after the member switches back. This is the abuse the owner's own-team rule is meant to stop, and any feature that reuses own-team.ts inherits it.
The rest of the ownership check is sound: nothing in the page request can influence it, and the browser cannot write the saved id directly.
Recommended fix: the lead's pick (one FF Beacon account per Sleeper account, and a change at most once every 30 days with an admin reset), with these points covered:
- The date of the last change must be stored where clearing does not erase it. clearSleeperHandle nulls all five identity keys, handle_verified_at included, so a limit based on that key is bypassed by clear then save.
- Count a clear followed by a different username as a change. Compare Sleeper user ids, not usernames.
- Enforce one account per Sleeper id in the database (a unique index or a claim table). A read before the write lets two requests through together.
- The uniqueness rule alone does not close the hole. A league mate with no FF Beacon account can still be claimed. The 30 day limit is what stops the walk through a league.
- Uniqueness also lets someone claim a username first and lock out its real owner, so the admin reset has to exist on day one.
- lib/sleeper-handle/resolve.ts 326-384 (ensureSleeperUserId) also writes the id, for old rows. It must follow the same uniqueness rule.
A cheaper variant is to apply the limits only to what the Game Plan uses, by fixing the Sleeper id for membership purposes when the member first opens a paid Game Plan. The free tools could then keep switching freely.


SHOULD FIX

S1. Searching for a member puts their email address in the page address, which goes to Google Analytics and request logs
Where: app/admin/membership/page.tsx 97-114 (a GET form with name="q" holding an exact email) and 78-79 (the pager repeats q in its links). app/layout.tsx 226 and 304-308 render Google Analytics on every production page, and I saw no exclusion for /admin.
Scenario: the admin looks up customer@example.com. The browser opens /admin/membership?q=customer%40example.com. The Google tag reports the full page address as the page location, and the address also appears in hosting request logs and browser history. The customer's address has left the site for a third party that has no need of it. Google Analytics has its own email redaction setting; I did not check whether it is on for this property, and it would not cover the logs.
components/admin/order-search.tsx uses the same GET pattern, so an email typed there has the same result. That file predates this work.
Fix: do the lookup in a server action (requireAdmin first) that redirects to /admin/membership/{user id}. Also leave the Google tag off /admin pages, which covers the orders search too.


OPTIONAL

O1. The admin page guard does not know about the membership section
Where: lib/security/order-pages-auth.test.ts 24, 37 and 79-86.
The guard lists app/admin/orders only. The four membership pages, the two membership action files and lib/membership are outside its requireAdmin, listUsers and "no email in a log line" checks. Every page and action passes today, and app/admin/membership/actions.test.ts and settings/actions.test.ts test the actions' refusal of a non-admin. No test covers the pages.
Scenario: a later page added under app/admin/membership without requireAdmin renders customer data from a service role read, and no test fails. The admin layout also redirects, but lib/admin-auth.ts explains why the layout alone is not enough.
Fix: extend the guard to app/admin/membership (pages and both action files) and add lib/membership, app/plus, app/my-beacon/membership and components/membership to its source list.

O2. The create order action can be looped without meeting a rate limit
Where: app/actions/membership.ts 100-206. The "order-checkout" slot is claimed at line 200, after draftMembership at 157 and after the price, monthly choice and consent refusals.
Scenario: with sales on, a signed-in account posts createMembershipOrderAction repeatedly with no code and a wrong expectedCents. Each call does the settings, product, open order, period, payment and subscription reads, then answers "stale" with no slot claimed. The preview action was given a limit for this same reason (QUOTES_PER_MINUTE), so this is the way around it. The cost is database load only. No order is written and no price is wrong.
Fix: claim the generous "membership-quote-preview" slot before draftMembership, and keep the strict checkout slot where it is.


OPEN OR ACCEPTED ELSEWHERE, NOT COUNTED

- May a suspended account update its card. The code allows it, and the owner has been asked.
- A signed picture link keeps working until it expires, including after a refund, after the admin removes access and after the saved Sleeper account changes. handoff.md records this. The link shows one team's picture, updated as its stored plan is rebuilt.
- One older order still holds the full Game Plan in its customer-readable context, and order_admin_snapshots has 0 rows (checked live today). The backfill is already on the list for after the deploy. It must run before the paywall date.
- O9 of the last review still stands: when the paywall switch is off after the start date, full pictures may be served stale for up to a day after it is turned on.


CHECKED AND SOUND

1. Admin section
- All four pages call requireAdmin before any read, and all six actions call it as their first statement. It reads the session and user_preferences.is_admin on the server.
- User ids and period ids must be UUIDs. Dates must be real dates. Lengths, plans and days are closed sets or bounded. Notes are capped at 2,000 characters and rendered as text.
- An email lookup needs an exact, case-insensitive match. A partial or failed search is refused, so a grant cannot land on a similar address.
- Removing a period filters on both the user id and the period id. Renewal actions find the subscription by user id.
- Notes go only to membership_events, which has no client policy and no client grant.
- Settings are validated in full, and the review products are checked against the database before a save.

2. Member actions
- Every action takes the user from auth.getUser(). No manage action accepts a row, customer or subscription id. The plan is a closed set.
- Cancel, resume, change plan, keep plan and both card actions find the live subscription by the session's user id. The plan that "keep my plan" restores comes from the member's own periods, and its price from the stored plan change event or today's product.
- The rate limit slot is claimed before any Stripe call.
- The billing portal customer comes from stripe_customers by user id and mode. The return addresses are built from SITE.url, so there is no open redirect.
- applyMembershipCardAction takes no input. It reads the default card of that same stored customer, so it cannot attach someone else's card.
- Order creation works out the price, dates, credit and consent sentence on the server. The browser's price and sentence are only compared, and the stored sentence is the server's. A required monthly choice that is missing is refused. Reopening an expired order checks the choice and the consent again. Switching to PayPal or Venmo turns renewal off.
- ?welcome=1 does more than show a message: it asks Stripe about the account's own newest unpaid card order and may record it as paid. That is safe. The order is found by the session's user id, the amount must match, the check has a time window, and it is rate limited.
- ?card=updated runs applyMembershipCardAction once. A link sent to a member can only move that member's renewal to their own newly added default card.

3. Member page
- Reads of the reader's rows use the session client and also filter by user id. The service role reads (codes, pricing, the subscription for "keep my plan") are filtered by the session's user id.
- The props passed to the client components seen from this page are words, amounts, dates and the member's own order ids. No event, note or Stripe id was seen among them.

4. Checkout page
- The browser gets quotes, review prices, method names and two settings. The sign-in return address is built from a closed plan list and a fixed flag, and the login form passes next through safeRedirectPath.
- The sales-off bypass uses getIsAdmin on the server, in the page, the preview, the create action and the reopen check.

5. Game Plan access
- loadOwnTeam passes no username to the resolver, so ?username= and ?roster= cannot affect ownership. An unknown team, a failed read, no saved account and a suspended account all deny.
- The page returns the locked view before the stored plan is read or built for display. A non-member, or a member on another team, gets the overall grade and fixed example content.
- Of the callers of the stored plan found by search, only the page, the two picture routes, the locked grade and the review order use it. The review order keeps the grade on the customer's row and the full plan on the admin-only table.
- The token is an HMAC-SHA256 over the league, roster, account tag and expiry, compared in constant time after a strict shape check. It cannot be moved to another league or roster, and the expiry cannot be changed without breaking it.
- The key is an HMAC of SUPABASE_SECRET_KEY with a fixed label. That is a sound derivation: a link does not reveal the secret, and the label keeps this key separate from other uses. Rotating the Supabase key breaks every link already shared. A dedicated secret would avoid that and is not needed for safety.
- Only the share route accepts a token. The link preview route ignores it. A missing, wrong or expired token is redirected to the plain address, which draws the grade only.
- Tokenized and plain pictures have different addresses, so a cache that keys on the whole address keeps them apart. The signed copy's fresh time is cut to the expiry. Pictures drawn before the paywall cannot be served past the scheduled start.
- Page metadata and og:image use the plain address, and the premium description names no figure.

6. Migration 0402, confirmed in the live database
- grant_comp_period and membership_subscriptions_block_live_delete have search_path set to empty and can be executed by postgres and service_role only.
- anon and authenticated hold no grant on membership_settings, membership_events or stripe_customers. authenticated holds SELECT only on membership_periods and membership_subscriptions, and anon holds nothing there.
- RLS is on for all five tables, and the two customer policies are auth.uid() = user_id.
- The delete trigger exists and is enabled. uniq_membership_events_email_key exists as written. No period has the reason 'dispute'.

7. Secrets and personal data
- Stripe failures log the status, type, code, param and request id, never the body. The customer idempotency key hashes the address.
- The membership log lines listed by search name ids and error messages, not addresses or cards. Resend errors are scrubbed first.
- The membership email builders pass every paragraph through esc().
- The member list and analytics page read addresses only after requireAdmin.

Earlier findings verified as fixed by reading: test and live mode separation in stripe.ts and maintenance.ts, the 24 hour limit on an unpaid card order, the account deletion guard, the paywall settings fallback, Stripe error logging, the email in the idempotency key, the preview rate limit, the status label on review orders, the off-sale target plan, the 'dispute' wording and the default table grants.


NOT COVERED
- Not run: tests, a build, a browser session, any Stripe call, any webhook, and any query as the anon or authenticated role. Grants and policies were read from the catalog.
- The webhook and the renewal and maintenance modules were not re-read line by line. In those I searched only for the mode checks.
- Not read in full: the member, checkout and admin client components, plus-page-data.ts, plus-page.ts, perk-codes.ts, the analytics figures and the lower part of the analytics page.
- Left out as instructed: lib/league-blueprint, lib/trade-finder, app/actions/trade-finder.ts, components/league-blueprint, the trade ideas page and the Game Plan choices code with migration 0403. Whether they enforce the own-team rule was not checked.
- The Stripe portal configuration and the Google Analytics property settings were not looked at.
BEACON PLUS ACCESSIBILITY AND COPY REVIEW

Method: source read only. Nothing was run in a browser or with a screen reader. Line numbers are from the working tree on 2026-12-23.
Totals: 5 must fix, 16 should fix, 9 optional.


MUST FIX

M1. Season pass to monthly states the wrong access end and hides about six months without access
Where: components/membership/member-state.ts lines 671 to 687.
What happens: a season pass renewal has currentPeriodEnd of the next August 1 (see the fixture in member-state.test.ts line 216 and the between-seasons case). The row prints lastCoveredDay(renewEnd), so in season the member hears "Your season pass runs through July 31, 2028. Monthly then starts for $7.99 a month." Access really ends January 31, 2028. The dialog then says "Nothing changes until August 1, 2028", though access stops on February 1. The "Your access" list on the same page says January 31, so the page contradicts itself.
Fix: for a season renewal use the access end (throughWords / coveredThrough) and state the gap. Row: "Your season pass runs through January 31, 2028. You will not have access from February 1, 2028 through July 31, 2028. Monthly then starts August 1, 2028 for $7.99 a month." Dialog: "Your season pass still runs through January 31, 2028. You will not have access from February 1, 2028 through July 31, 2028. On August 1, 2028 you pay $7.99 and monthly starts." Print the gap sentence only when through is earlier than renewEnd. Add a test with season periods and an August 1 currentPeriodEnd.

M2. Yearly to season pass: the dialog says nothing changes, but access stops
Where: components/membership/member-state.ts line 665 (the row at 653 to 659 is right).
What happens: the row warns of the gap, but the dialog, the last thing read before confirming, says "Nothing changes until August 1, 2028. That day you pay $44.99 and the season pass starts." When the year ends earlier, access stops then and stays off until August 1.
Fix: "Your yearly plan runs through {last day}.{gap} On {starts} you pay {price} and the season pass starts." Reuse the gap string already built. Add the same gap sentence to the "Changing to" row at line 546, which also omits it after the switch.

M3. After cancel, resume, plan change or card update, focus reads the old status sentence
Where: components/membership/member-announcer.tsx lines 24 to 35; callers member-confirm-button.tsx lines 47 to 49, member-resume-button.tsx (announce then router.refresh), member-card-return.tsx (announce then router.replace).
What happens: announce() commits at once and its effect focuses the status sentence. router.refresh() finishes later, and none of the actions in app/actions/membership-manage.ts call revalidatePath, so the focused text is still the old one. Someone who just canceled hears "You have Beacon Plus. It renews January 23, 2027 for $7.99." The focus speech can also cut off the polite "Renewal canceled" message. When the text is replaced later nothing is read. The owner would reasonably think the cancel failed.
Fix: move focus to the message. Give the visible note paragraph tabIndex={-1}, focus that paragraph in the effect, and drop role="status" from it so it is read once. The status sentence is then the next text down and is current by the time it is reached. If focus must go to the status sentence, wait for the refresh to finish first (run router.refresh in a transition and focus when pending turns false).

M4. Removing a code at checkout loses keyboard focus
Where: components/membership/checkout-code-field.tsx lines 66 to 77.
What happens: pressing Remove clears `applied`, which unmounts the Remove button being pressed. Focus falls to the document body, so a keyboard user has lost their place in the form.
Fix: hold a ref on the code input and call inputRef.current?.focus() in the Remove handler before onRemove(). "Code removed." still comes from the status line.

M5. The notice on /plus gives the wrong start date for the season pass
Where: lib/membership/plus-page.ts lines 190 to 197 and 146 to 150. This is the state of the page today, before the paywall date.
What happens: the notice says "If you join before then, you pay today and your membership starts on February 1, 2027". A season pass bought now is for the 2027 season (targetSeasonYear skips a season that ends as the program opens), so its row says "Access from August 1, 2027 through January 31, 2028". A buyer who believed the notice pays $44.99 and gets nothing for six more months. The line "The pass starts August 1. For access before then, choose monthly." is missing too, because its test uses calendar months and is false in December and January.
Fix: notice: "If you join before then, you pay today. Monthly and yearly start on {paywallDate}. The season pass starts on {window start}." Name only the plans on sale, and keep the current wording when the season start is not after the paywall date. Show accessNote whenever bought.startsAt is after both now and opensAt, in place of the month test.


SHOULD FIX

S1. The checkout does not take the reader to the unanswered monthly choice
Where: components/membership/checkout-form.tsx lines 233 to 236; checkout-monthly-field.tsx line 44.
What happens: pressing Pay with no choice focuses the alert just above the button. The question is several sections back, before the code, payment and summary, and Tab from the alert goes to Pay again. Nothing says where the question is.
Fix: for this error focus the first monthlyChoice radio. The fieldset already gets aria-describedby="checkout-alert", so the error is read on entry. Do not also focus the alert.

S2. Errors at checkout can be read twice
Where: components/membership/checkout-form.tsx lines 123 to 126 and 419 to 427.
What happens: the message is inserted into a role="alert" element that then receives focus, which gives two readings in most screen readers.
Fix: keep the focus and remove role="alert" from this element, or keep the role and move focus only to a field.

S3. Buttons turn `disabled` while they hold focus
Where: member-confirm-button.tsx line 89, member-card-button.tsx line 34, member-resume-button.tsx line 39.
What happens: pressing the button disables it, so browsers can drop focus. Inside the dialog a failed action can leave the reader outside the focus trap. "Working" and "Opening" are never announced.
Fix: use aria-disabled={pending} with `if (pending) return;`, as the checkout and pay panel do, and add an sr-only role="status" that says "Working on it."

S4. Opening a member dialog does not read what will happen
Where: member-confirm-button.tsx lines 69 to 81; components/slide-up-dialog.tsx.
What happens: focus goes to the Close button, so the reader hears "Cancel renewal? dialog, Close, button". The sentence with the dates and the charge is not linked to the dialog and must be found by hand.
Fix: add an optional describedBy prop to SlideUpDialog that sets aria-describedby on the role="dialog" element, and pass the id of the text paragraph. The admin dialog already does this.

S5. "Now" runs into the year
Where: components/membership/member-access-panel.tsx lines 16 and 17.
What happens: JSX leaves no space between the date text and the tag, so the text is "January 31, 2028Now".
Fix: put {" "} before the tag.

S6. The declined card alert re-reads itself, and its error is an alert inside an alert
Where: components/membership/member-status-panel.tsx lines 39 to 48.
What happens: MemberCardButton sits inside role="alert", which is atomic. When the label changes to "Opening", or its own role="alert" error appears, the whole block can be read again and the error twice.
Fix: keep only the paragraph inside role="alert". Put the button after it, inside the same bordered box.

S7. The renewal date and price come after the button that turns renewal on
Where: components/membership/member-status-panel.tsx lines 89 to 94.
What happens: "Turn renewal back on" has no confirm step, and "Renews {date} for {amount} if you do." is read only after the button.
Fix: put the paragraph before the button.

S8. An unpaid PayPal or Venmo order says it is waiting for us
Where: components/membership/member-state.ts line 264.
What happens: before the buyer reports a payment, the page says "Order X is waiting for us to confirm your payment", followed by a button "Finish your payment". A buyer can conclude there is nothing left to do.
Fix: when waitingOrder.reportedAt is null: "Order X is waiting for your payment." Keep the present sentence once it is reported.

S9. The season pass row describes a choice some readers will not get
Where: components/membership/member-state.ts lines 616 to 627.
What happens: it says "choose there whether monthly stops at the end of the month or runs until the season starts". The checkout asks only when a live monthly card renewal is not canceled (lib/membership/eligibility.ts lines 113 to 115). A PayPal or Venmo member, or one with renewal off, is told of a choice that never appears.
Fix: use that sentence only when live && !live.cancelAtPeriodEnd. Otherwise: "You can buy the season pass now. It starts {date}, and your monthly access ends {through}."

S10. The Orders page can announce a charge that will not happen
Where: components/membership/member-orders-summary.tsx lines 33 to 39.
What happens: a monthly renewal kept until a season has stopsAt set and cancelAtPeriodEnd false. This block ignores stopsAt, so it says "Your membership renews {date} for $7.99" when the last charge is partial, or when no charge is left. The membership page says otherwise.
Fix: when sub.stopsAt is ahead, say "Monthly stops {date}, then your season pass takes over." Or reuse memberState's sentence.

S11. The customer's order page leaves out the monthly choice they made
Where: components/commerce/order-sheet.tsx lines 334 to 352.
What happens: the admin order page prints monthlyEnding.text and the customer's page does not. Someone returning to an unpaid card order hears only the season pass renewal before "Open the card payment page", with nothing about further monthly charges or days without access.
Fix: after the renewal line add, when membership.monthlyEnding exists, "Your monthly plan: {text}".

S12. /plus tells a member whose access has not begun that they have it now
Where: components/membership/plus-page-data.ts lines 51 and 52; lib/membership/plus-page.ts line 200.
What happens: anyone who buys before the paywall date hears "You have Beacon Plus through February 28, 2027", while the membership page says "Your membership starts February 1, 2027."
Fix: return the start date for a future window and print "Your membership starts {start} and runs through {through}."

S13. The switching answer on /plus is wrong for monthly to season pass
Where: lib/membership/plus-page.ts lines 242 to 245.
What happens: "When you move up to a longer plan it starts right away" is false for a season pass bought between seasons, which starts August 1 and asks what to do with monthly.
Fix: add "A season pass bought between seasons starts {firstSeasonDay}, and you choose at checkout what happens to your monthly plan until then."

S14. PayPal and Venmo are both named when only one is on
Where: checkout-payment-field.tsx line 65; checkout-form.tsx line 242; components/commerce/pay-panel.tsx lines 164 and 170.
What happens: with Venmo off, the button "Pay with PayPal or Venmo instead" and the consent error both offer a method that is not there. /plus already builds these words from what is on.
Fix: build the words from the available methods, as manualWords does in plus-page.ts.

S15. The result of a code copy is invisible
Where: components/membership/member-copy-code.tsx line 34.
What happens: the message is sr-only. A sighted keyboard user gets no confirmation, and "Clipboard unavailable. Select the code and copy it." is never seen.
Fix: show the status text beside the button (text-sm text-ink) and keep role="status".

S16. Admin results can be cut off by the move to the h1
Where: components/admin/order-action.tsx lines 49 to 55, used by the grant, extend, remove and renewal controls.
What happens: the polite result is set and focus moves to the page h1 on the next frame. The heading's speech can interrupt or replace it, so the owner may hear only the member's email and not "Access granted" with its dates. The written result stays far down the page. This is the shared order page pattern, but these pages put the forms further from the h1.
Fix: on success focus the result paragraph in ActionStatus (tabIndex={-1}), as the failure path does. Test on the order page too, since the hook is shared.


OPTIONAL

O1. components/membership/member-welcome.tsx line 42: "Your Basic Review code is on its way by email. It is also listed below." The panel below may still say "On its way" with no code. Say "It will also be listed below."

O2. components/membership/member-review-rows.ts lines 100 to 103: "Your next one, on August 1, does." is said even to a member whose pass does not renew, and the date is fixed text. Say "A season pass at full price does."

O3. components/membership/checkout-copy.ts line 115 and lib/membership/consent.ts line 458: "every August 1" is fixed text while the season start is an admin setting. Derive the month and day from renewsAt.

O4. components/membership/plus-page-plans.tsx line 22: "All three plans" is wrong when a plan is off sale. Use "The plans open the same features." when fewer than three show.

O5. lib/membership/plus-page.ts line 300: the closing block has a card price and a button but not the word "renews" (design rule 7.1.5). Say "Monthly is $7.99 a month by card and renews until you cancel. Try it on every team you have."

O6. components/membership/checkout-form.tsx lines 104 and 403: a change of plan or code after ticking the agreement clears the box silently. Add "Check the renewal box again." to the delayed announcement when that happens.

O7. components/membership/checkout-form.tsx line 229: pressing Pay while a quote is loading does nothing and says nothing. Put "Checking the price." in the status line.

O8. components/admin/membership-analytics-table.tsx lines 17 to 21: each table is its own region landmark and tab stop, up to fifteen on the page, and the caption is read twice (region name, then caption). Use role="group" in place of "region", and aria-labelledby pointing at the caption.

O9. components/admin/membership-settings-form.tsx line 254: "Saving..." has trailing dots, which design rule 7.1.11 excludes. Use "Saving".


CHECKED, NO PROBLEM FOUND

- The 12-month bar: it is aria-hidden, and the access sentence gives the same dates in words. It needs no text of its own, once M5 is fixed.
- The checkout before the button: the total today, the access dates, the renewal date and amount, the fate of an earlier renewal and the agreement box are all read before Pay.
- One h1 per page and no skipped heading levels on /plus, /plus/example, /plus/checkout, /my-beacon/membership (the h1 comes from the layout, or from the page for a suspended account) and the three admin membership pages.
- The admin sub navigation has aria-current and 48 px targets. The admin remove dialog is native, is described by its text and starts on the safe answer.
- Settings fields tie help and errors to each control, and a refused save moves focus to the first bad field.
- Analytics tables have captions and scoped headers, and a missing share is written in words.
- No hardcoded colors were seen in the files read. A search of app/plus, app/my-beacon/membership, app/admin/membership, components/membership, components/admin and lib/membership found no non-ASCII characters.
- Contrast was judged from the token values only and was not measured on screen.
Beacon Plus correctness review: work since da664412 (766638c8 plus the uncommitted tree)

Counts: 2 must fix, 7 should fix, 8 optional.

How this was checked: by reading the code. No finding was reproduced by a failing test or against Stripe. Statements about Stripe behavior (draft invoice for about an hour, proration for cancel_at, period rollover events) are from knowledge of Stripe, not from a test here. The membership, orders webhook, /plus and admin membership tests were run once: 42 files, 765 tests, all pass, so none of the findings below is caught by an existing test. No typecheck, lint or build was run. Nothing in the project, database or Stripe was changed.
Not read: the admin membership page components, most test bodies (names only), the 0401 migration, lib/membership/locked-grade.ts, commerce reconcile and orders.


MUST FIX

M1. The renewal can be set up at a different price from the one the buyer agreed to
Where: lib/membership/stripe.ts:1134 (createSubscriptionForOrder), used at 1148-1149 and 1175. renewalTerms (186) reads the live product price.
Scenario: a monthly member buys a season pass by card in March, keeps monthly until the season, and ticks consent to 44.99 every August 1. The pass's renewal is only created by the hourly step after monthly stops on August 1. The owner raises the pass to 54.99 in June. The subscription is created at 54.99. The stored consent, the order page and the /plus FAQ all say 44.99. The admin settings page also says a membership already renewing keeps its price. A shorter version affects any order placed before a price change and paid within its 24 hours, or a failed setup retried later.
Fix: use context.renewalCents for the amount and context.listCents for the list price, with the coupon the order carries. Use renewalTerms only when the context has no renewal amount. Test: change the product price between the order and the setup, both direct and waited.

M2. Canceling a monthly renewal kept until the season says nothing more will be charged, then a season renewal is created
Where: lib/membership/stripe.ts:468 (ends monthly at once), app/actions/membership-manage.ts:182-220, lib/email/membership-change-emails.ts:42-50, lib/membership/maintenance.ts:799 (startWaitingRenewals). The admin's switch off has the same effect, lib/membership/admin.ts:593.
Scenario: a member holds a season pass with renewal and kept monthly. They cancel in May. The page and email say the renewal is canceled and they will not be charged again. Monthly is gone, so within the hour the waiting step creates the pass's renewal, which charges the card the following August 1.
Fix: either cancel both (set the waiting order's autoRenew to false and record that the wait is over), or say in the dialog, message and email that the season pass still renews, with its date and amount, and offer to turn that off as well. The admin action needs the same. Test: cancel while a pass waits, then run the hourly step.


SHOULD FIX

S1. The cancel message and email give the wrong end of access when a later period is held
Where: app/actions/membership-manage.ts:117-120 (accessEnd takes the latest period), used at 189, 198 and 220.
Scenario: the member in M2 cancels in May and is told they have Beacon Plus through January 31. Access stops at the end of the paid month and starts again August 1. The dialog text in components/membership/member-state.ts uses the continuous run and is right, so the two disagree.
Fix: use coverageEnd, and name the gap and the season start when a later period exists.

S2. A kept-monthly member loses access for about an hour at the start of the last part month
Where: lib/membership/renewing.ts:52 with lib/membership/renewals.ts:139-143 and 715.
Scenario: monthly renews July 15 and is set to stop August 1. On July 15 Stripe moves to the last period and sends customer.subscription.updated. cancel_at now falls inside that period, so cancel_at_period_end is stored as true before the charge is made. renewalUnderway answers false for that flag, so the Game Plan locks until the payment is recorded.
Fix: when metadata.cancel_at is later than the due date, treat the renewal as still underway (select metadata in loadRenewalUnderway), or do not store the flag for a scheduled end. Test: a scheduled end inside the period that has just begun.

S3. Refunding or removing the season pass leaves monthly stuck
Where: lib/membership/eligibility.ts:147, lib/membership/stripe.ts:513, components/membership/member-state.ts:271-281.
Scenario: a kept-monthly member gets the pass refunded. metadata.cancel_at stays. Monthly still ends August 1, resume is refused, checkout refuses a new pass with "You already have the next season pass", and the membership page still says the pass they bought takes over.
Fix: when the pass is revoked, clear cancel_at at Stripe and on the row, or allow resume and show the true state. In eligibility, check the seasons really held before refusing.

S4. Renewal orders of a kept monthly promise a charge that will not happen
Where: lib/membership/renewals.ts:425 and 444 (createRenewalOrder), read by lib/commerce/describe.ts:92.
Scenario: the last, smaller order says "It renews automatically on" August 1 at the full monthly price, though monthly stops that day. The order before it states the full price although the next charge is smaller.
Fix: set autoRenew false when the granted window reaches the scheduled end. Leave out the amount, or state the smaller one, when the next charge is partial.

S5. The membership page and /plus do not know a renewal is being processed
Where: components/membership/member-state.ts:337-357, app/my-beacon/membership/page.tsx, components/membership/plus-page-data.ts (loadMember). Feature access and ads do use renewalUnderway.
Scenario: in the hour after a monthly or yearly renewal date the page says "Your membership ended" and offers the plans, while access is on. On August 1 a renewing season member is told access starts again the next August 1. /plus shows the sales page. A member could buy again.
Fix: pass the renewalUnderway answer from both pages and add a state that says the renewal is being processed.

S6. The waiting season renewal uses the old card
Where: lib/membership/stripe.ts:1108-1120 and 1174; applyNewCard at 817.
Scenario: a member with a waiting pass uses "Update your card" in June. Only the monthly subscription moves. In August the pass renewal is created on the card from the original payment. If that card was removed, creation fails every hour.
Fix: for a renewal that waited, prefer the customer's invoice default card, then the ended monthly subscription's card, then the original one.

S7. A bigger plan confirmed late leaves a newer, smaller renewal charging
Where: lib/membership/renewal-start.ts:26-31, lib/membership/stripe.ts:867-880 (replaceEarlierRenewal).
Scenario: a yearly order by Venmo expires. The member then buys monthly by card. The admin later confirms the yearly payment. The order names no earlier renewal because none existed when it was placed, so monthly keeps charging beside the paid year.
Fix: at the paid step read the live renewal and end it, or alert the admin, whenever its plan ranks below the plan just paid.


OPTIONAL

O1. lib/membership/monthly-charges.ts:57 and eligibility.ts:121. When the only monthly charge before the season would be under 50 cents, no choice is offered, monthly simply ends, and checkout does not mention the gap of a day or two. Fix: state the gap.

O2. lib/membership/plus-page.ts:242-244. The FAQ says a move up starts right away with credit. A season pass bought before August starts August 1 with no credit. Fix: add that case.

O3. lib/membership/consent.ts (about line 24) and components/membership/checkout-copy.ts (about line 115). "every August 1" is fixed text, but the admin can change the season start. Fix: build the date from the settings.

O4. lib/membership/admin.ts:617 and changeRenewalPlan. The admin can change the plan of a renewal already set to stop and is told "The renewal is now ..." although it will not renew. The customer action refuses this. Fix: refuse it here too.

O5. lib/membership/analytics.ts. A move down that was undone still counts as a downgrade (470-474). Expected income uses the full price for a last partial month (621-635). Access ending at midnight February 1 is counted in February (478-482, 581). A renewing season member counts as ended every winter.

O6. A season pass paid by PayPal or Venmo with "stop monthly now": the radio description and stored text say monthly is not charged again, which is false if a monthly date passes before the payment is confirmed. The checkout summary does say it keeps charging until then. Fix: use the same condition in both.

O7. lib/membership/stripe.ts:965. Keeping monthly stores cancel_reason "upgrade" on a live row. If Stripe later ends it after failed retries, no "membership ended" email goes out, though there is a gap until the season. Fix: store the reason when it really ends.

O8. lib/membership/maintenance.ts, endGrace and retryCancels. Rows that always fail are retried oldest first, so 20 (or 10) stuck rows would hold every slot. findMissedRenewals already rotates. Fix: do the same.


IMPORTANT CASES WITH NO TEST (judged from test names)
- Product price changed between the order and the renewal setup.
- Canceling a kept monthly from the member action, its message and email, and the hourly step after it. A test in stripe.test.ts covers only the cancel itself.
- renewalUnderway with a scheduled end.
- Season pass refunded while monthly is kept.
- Order wording for the last part month.
- Card updated while the pass renewal waits.
- Late confirmation of a bigger plan with a newer smaller renewal.
- The membership page and /plus in the hour after a renewal date.
- A real Stripe test clock run of keep monthly, and of a cancel in the draft hour.


EARLIER FIXES READ AGAIN, NO NEW PROBLEM FOUND
The fixes for earlier M1 (plan off sale), M4 and M5, S1 to S11 and safety S1 and S2 hold as far as reading shows. M2 holds for ordinary renewals but not for a kept monthly (S2 above). M3 holds for a renewal named on the order but not for one that began later (S7 above).
Also read with no defect found: month-end date clamping, a season starting on a renewal date, a decline while monthly is kept, paged analytics and maintenance reads, test mode left out of analytics, webhook retries, the order of validation, rate limit and work in the actions, and the checkout form.
REVIEW: Game Plan customizations and the own-team access rule
Working tree state, 2026-12-23. Read only. 1 must fix, 10 should fix, 7 optional.
All findings come from reading the code, plus read-only queries where stated. Nothing was tried in a browser.

MUST FIX

M1. Arrowing the "add" list saves a player on every key press
File: components/game-plan-choices/choice-controls.tsx lines 107-119 and 127-139, through components/player-picker.tsx (the select at the foot, onChange).
Scenario: on Windows, Chrome and Edge change the value of a closed select on each Down arrow and fire change each time. The picker is told value="" and its onChange adds at once. A keyboard or screen reader user types a filter, presses Enter ("Enter jumps to the list"), lands on the select and presses Down to hear the names. Each press adds and saves the next player to "Players I will not trade" or "Players I do not want", up to the cap of 25. Trade Ideas uses the same picker, but there nothing runs until Search. Here each press is a stored choice. This is also WCAG 3.2.2 (On Input).
Certainty: from the code and the known behavior of a native select on Windows, not reproduced live. Try it once with the keyboard before and after the fix.
Fix: give PlayerPicker an "add button" mode for this panel. The select keeps its own pending value in local state, and a separate "Add" button (44 px, named "Add to players I will not trade") calls onChange. The drawn match buttons and Enter on a single match can still add directly.

SHOULD FIX

S1. A saved direction is announced as in effect when the season being done switched it off
Files: app/leagues/[league_id]/trade-ideas/page.tsx lines 815-820 and the notice block (describeChoices call); lib/league-blueprint/data.ts lines 287-296; app/leagues/[league_id]/game-plan/page.tsx chosenPlan passed to StrategyPanel.
Scenario: a dynasty league is complete, or the member's team is out of the playoffs, so seasonDone is true. That is the usual dynasty state in February, when the paywall starts. The member saves "I am competing". Trade Ideas ignores it (chosenStrategy is null and dealLimits carries no direction), yet the notice says "In effect: your plan to compete." On the Game Plan the calls do follow the choice, but inferStrategy returns "value" for the trade board, and the board's helper says "This follows the plan you chose: competing."
Fix: on Trade Ideas, when a direction is saved and seasonDone or seasonComplete is true, call describeChoices with direction null and add a sentence: "Your saved direction is not used here because your games are done for this season, so deals are ranked on value." On the Game Plan, do not pass chosenPlan to StrategyPanel when the board did not use it. That needs the fact stored with the personal advice or worked out on the page.

S2. A result with no trades does not say the member's choices caused it
Files: components/trade-finder.tsx EmptyState (the consideredTeams === 0 branch); lib/league-blueprint/strategy.ts emptyTexts.
Scenario: a member leaves out every team, or puts everything the search would send on the "will not trade" list. The engine returns consideredTeams 0, and Trade Ideas says "No other team has a piece it would move yet", which is false. The Game Plan says "No downtier worth proposing this week." The buy targets and partners lists already explain this case. The trade parts do not.
Fix: pass TradeFinder a flag that saved limits were applied. When it is set and nothing was found, say "Your saved choices leave nothing to suggest. Remove one to see more." In buildStrategy, take a "limited" flag and add "with your choices applied" to the empty sentence.

S3. "Your plan is up to date" is announced when the member's version was not built
Files: components/game-plan-choices/choices-panel.tsx lines 98-101; pass-deal.tsx lines 42-59; lib/league-blueprint/personal.ts line 160.
Scenario A: the build slot is refused (12 a minute, shared with ordinary rebuilds) or the build fails. The page falls back to the standard plan with a notice, while the live region says "Your plan is up to date."
Scenario B: the member passed deal A, then passes its replacement B, and that build is refused. The page shows the standard plan, which still holds A. PassDeal sees a key other than B and says "Passed. Here is another:" followed by A, the deal already refused.
Fix: pass the panel and PassDeal whether the member's version was applied. The panel then says "Saved, but your version could not be built just now. This is the standard plan." PassDeal says "Passed. Another one could not be found just now." PassDeal should also be given the passed keys, so it never offers one of them as new.

S4. On Trade Ideas, a run of changes can make the panel itself disappear
File: app/leagues/[league_id]/trade-ideas/page.tsx lines 697-705; ChoicesSection is drawn inside TradeFinderSection, after that gate.
Scenario: every settled change refreshes the page, and each refresh claims one of 12 suggestion slots a minute. Loads and refreshes share that limit. When it is refused, the section returns only "You have loaded a lot of suggestions". The choices panel, its status line and the focused control are removed from the page.
Fix: draw the choices section outside the slot gate, so a refusal replaces only the suggestions.

S5. Kickers and defenses cannot be put on either player list, but they are traded
File: lib/league-blueprint/choices-store.ts lines 175-177 (positions: BLUEPRINT_POSITIONS, which is QB, RB, WR, TE).
Evidence: the ffbeacon values hold 49 kickers and 32 defenses in every format, worth up to 1,477 in redraft and 246 in dynasty. The finder does not filter positions, so any priced player can enter a deal.
Scenario: a redraft member does not want to send their kicker or receive one. The player is missing from both pickers and the save action refuses the id, while the hint promises "No trade idea will send them away."
Fix: load the players with QB, RB, WR, TE, K and DEF (loadPlayers' default offensive set). Keep the four positions for "Positions I want".

S6. A failed ownership read silently drops the member's choices
File: lib/league-blueprint/choices-store.ts lines 63 and 345.
Scenario: the Game Plan is free, or the reader is a member on Trade Ideas, and the rosters read in loadOwnTeam fails. The answer is unknown with reason "failed", so choicesAccess refuses and loadMemberChoices returns "none". The panel vanishes with no notice, and Search and the all-leagues walk run without the member's limits. That breaks the promise in savedDealLimits that a search is refused when choices cannot be read. Nothing leaks: access is still denied.
Fix: return a separate reason, "team-unread", when team.reason is "failed". Have loadMemberChoices return { kind: "failed" } for it, so pages show "could not be read" and searches are refused. Keep "no-account" as "none".

S7. A free review the admin sets up does not keep the customer's choices
File: app/admin/orders/actions.ts line 1184, createComplimentaryOrderAction.
Scenario: the owner creates a complimentary team review for a member who has choices. saveOrderBlueprintView runs and saveOrderChoices does not, so the order page shows no choices and gives no hint that any exist. Rule G covers team review orders. Calling saveOrderChoices there as written would be wrong, because it reads through the admin's own session.
Fix: add an admin version that takes the customer's user id, proves the roster with loadSleeperHandleForUser plus rosterOwnedBy, reads game_plan_choices and the live passes with the service role, and stores the same words.

S8. Last season's choices can be carried onto the wrong team
File: lib/league-blueprint/choices-store.ts line 290, the "data.length === 1 ? data[0]" fallback.
Scenario: a member runs rosters 1 and 5 (one as co-owner) and saved choices for roster 1 only. In the new season they open roster 5 first. No old row matches roster 5, there is exactly one old row, and roster 1's direction, positions, unwanted players and left-out teams are written to roster 5.
Fix: use the fallback only when the old row's roster id is not another of the member's own rosters in the new league. Pass in the known rosterIds from loadOwnTeam.

S9. Search on Trade Ideas ignores the team the page is showing
File: components/trade-finder.tsx lines 362-373. findLeagueTrade accepts rosterId and the component never sends it.
This was there before the feature, but it now applies the wrong team's choices.
Scenario: a member who runs two teams opens /trade-ideas?roster=5. The page loads roster 5's choices. Pressing Search sends no roster, so the action picks their main team, applies that team's choices and returns that team's deals under roster 5's page.
Fix: send rosterId: props.myRosterId. savedDealLimits still proves ownership on the server.

S10. Clearing passes does not bring the trades back when the page opened with none
File: app/leagues/[league_id]/trade-ideas/page.tsx line 992 (the TradeFinder key); components/trade-finder.tsx lines 302-306.
Scenario: the page loads with 0 passes. The member passes on a trade, then removes the pass in the panel. The refreshed page again has 0 passes, so the key is unchanged and TradeFinder keeps its shortened list. The panel says "Your trade ideas are up to date", but the trade is missing until they press Search.
Fix: when PASSES_CLEARED_EVENT fires, reset the shortlist as well, for example by counting clears in a small client wrapper and adding the count to the key.

OPTIONAL

O1. components/player-picker.tsx: Enter on a single match announces "X selected. Moving to the list." and then the panel announces "X added. Saved." With no match it says "Only the Anyone option is left", but this list's empty option is "Add a player". Fix: in the add mode from M1 stay silent on Enter, and use anyLabel in the sentence.

O2. lib/league-blueprint/strategy.ts lines 465-477: with a wanted position saved, a repeat of a passed player at another price beats a fresh deal from the ordinary search, because "wanted" is taken without checking repeatKeys. "Show me another" can return the same player. Fix: accept a wanted deal that is a repeat only when the ordinary search has nothing fresh for that shape.

O3. lib/league-blueprint/calls.ts (bestSurplus) and partners.ts (surplusPoints for the member): players on the "will not trade" list still set the buy target value window and count as "depth to spare" in a partner's reason. A partner can be suggested because of a player the member will not move. Fix: leave neverGiveIds out of the member's surplus in these two places only.

O4. components/game-plan-choices/choice-controls.tsx line 206: "Buy targets and trade ideas look here first" is true on the Game Plan. On Trade Ideas the positions are a hard filter with no fallback. Fix: on Trade Ideas say "Trade ideas start with these positions filled in."

O5. app/actions/game-plan-choices.ts lines 141-156: each save reads the row, changes it and writes it all back. Two tabs saving at the same moment can lose one change, though the comment in choices.ts says they never overwrite each other. Fix: compare updated_at on the write and retry once, or correct the comment.

O6. Migration 0403: a signed-in account can write its own rows directly through the API, and the text in never_trade_pick_keys has no length or shape check. It affects only that account's row, but it allows large junk values. Fix: a CHECK on the length of array_to_string(never_trade_pick_keys, ',').

O7. "Reset everything" clears every choice and every pass in one press with no confirmation or undo (choices-panel.tsx lines 181-192). Fix: a second press to confirm, or an Undo for the visit.

TESTS MISSING

- carryForward itself, the database step: only the pure carryChoices is tested. Needed: the joined read finds last season's row, the row is written once, an existing new row is not overwritten, an empty new roster writes nothing and is tried again, a failed read reports "failed", and S8.
- savedDealLimits, and findLeagueTrade with saved limits: a named player who is ruled out, unreadable choices refusing the search, standardPlan leaving limits out, and another team's roster id giving none.
- assembleView with personal input: that direction, limits and passes reach findTrades, and that rebuildBlueprint never receives them.
- The season-done case in S1, on both pages.
- The behavior of the panel and PassDeal: focus after add, remove, reset and pass, one announcement per result, and a refused save going back to the stored list. The current tests check static markup only.
- pass and restore-passes succeeding in the save action (only refusals and reset are tested).

CHECKED AND FOUND SOUND

- Ownership: choicesAccess, loadMemberChoices, savedDealLimits, the Game Plan page, the review page and the share link all rest on loadOwnTeam, which reads the saved Sleeper account and stored rosters only. ?username=, ?roster=, ?plan= and a posted roster id give nothing for another team. Unknown denies. An admin can open every plan but gets choices and a share link for their own team only.
- The all-leagues search takes a Sleeper id from the request, but each league's limits are proven separately, so another person's id gets no choices applied.
- Separation: personal results go only to game_plan_personal_results, keyed by account, league, roster and source. The in-flight key includes the account id. The non-member grade, the share picture and the order's plan copy read the shared row. The laid-over parts exclude grades, standing, header, ranks and lineup, and shared player values win.
- Stale results: the personal fingerprint covers the shared row's fingerprint and build time, the choices and the live passes, so a change to any of them rebuilds. Nothing is built on an old shared view, and a failed build stores nothing.
- Defaults: with no choices the shared build passes no limits, no positions and no excluded keys, and repeatKeys is absent. Tests confirm identical output.
- Engine: players, picks, unwanted players and left-out teams are filtered in every pool, including the coverage pass. Left-out teams still count in the league baselines and in partner scoring.
- Plans stored before the change have no deal key, so they show no pass button until they are rebuilt (12 hours at most by default). Nothing breaks.
- Save action: shape, suspension, league, access, rate limit, then ids. Ids are checked against the stored rosters, the caps match the table, and a direction is refused outside dynasty.
- The 1,000 row cap: the largest league has 32 rosters, players are read in chunks of 200, names in at most 50 ids, and passes are capped at 300.
- Migration 0403 on the live database: RLS is on for both new tables. anon has no grants. authenticated has the four row grants on game_plan_choices with own-row and suspended-account policies, and nothing on game_plan_personal_results or order_admin_snapshots. blueprint_view is nullable and game_plan_choices exists. Names describe the product.
- The share link: signed over league, roster, account tag and expiry, compared in constant time, and refused for another roster, after expiry or on the preview route. Extra parameters are dropped.
- Accessibility read in code: heading order at both levels, fieldsets with legends, named remove buttons, focus placement after remove, reset and pass, 44 px rows, theme tokens, plain ASCII in the new files checked, and nothing hidden on phones.
- Tests run: 54 files, 654 tests, all passing. They cover the choices, engine, access, share, order snapshot, maintenance and trade finder files.

NOT COVERED

- No browser, screen reader or phone-width check, and no build, typecheck or lint.
- The policies were read, not exercised with anon or signed-in sessions. Both new tables were empty.
- lib/trade-finder/engine.ts was read in the changed parts and up to about line 860, not line by line to the end.
- Membership checkout, renewal and member page files, as instructed.

## Session 4 review findings (2026-12-23; fifteen slice reviews; mark each when fixed)

Full detail for each finding was in the session scratchpad and may be gone, so
each entry here must stand alone. Slice N was added.

### Slice A: Stripe money core

- [FIXED] A1 HIGH correctness. lib/membership/stripe.ts:1031-1056 (latestCard,
  used at 1203-1205).
  What: a season renewal that waited for monthly is put on the customer
  default card, else monthly's card, before the card that paid the pass,
  without checking either is newer. Monthly's card always exists, so an older
  card A is charged though the member paid the pass with card B and agreed to
  "my card".
  Fix: use another card only when its "created" is later than order.paid_at
  (expand the payment method on customer and subscription), else keep the
  payment intent's card. Rewrite the undated test at stripe.test.ts:862 with
  older default, older monthly and newer cards on each.

- [FIXED] A2 MEDIUM correctness. lib/commerce/stripe.ts:183-221.
  What: the Checkout Session idempotency key is order id plus attempts + 1, and
  attempts moves only when the session is stored. After a timeout, a Stripe 500
  or a failed store, the retry reuses the key with a new expires_at and Stripe
  refuses it for about 24 hours, so card payment on that order is dead.
  Fix: claim the attempt first (update stripe_session_attempts where it still
  equals the old value, stop if no row), then call Stripe. Test a failed
  create, a failed store write, and two calls reading the same attempts.

- [FIXED] A3 MEDIUM correctness. lib/membership/stripe.ts:735-805
  (restoreRenewalPlan).
  What: "Keep yearly" after a move down never checks scheduledEnd(row). Stripe
  keeps cancel_at (season start) while projection() drops it from our metadata,
  so a yearly member who also bought a season pass is prorated about a third of
  the yearly price, the renewal ends August 1 and our row says it renews.
  Fix: refuse in restoreRenewalPlan when scheduledEnd is set, return null from
  scheduledMoveFrom (components/membership/member-state.ts), and keep
  cancel_at when metadata is rewritten. Test: a row with metadata.cancel_at
  makes no Stripe call and returns ok false.
  Confidence: likely (proration is from Stripe's docs)

- [FIXED] A4 LOW correctness. lib/membership/stripe.ts:356-363
  (cancelSubscriptionNow).
  What: a timed out DELETE is treated as failed and cancel_reason is restored,
  but Stripe may have done it. After an upgrade the deleted event then records
  "customer", sends the "membership ended" email and counts a member cancel.
  Fix: restore the old reason only on a clear HTTP refusal, or read the
  subscription once and go by its status. Test: DELETE times out, the deleted
  event arrives, reason stays "upgrade" and no email goes out.
  Confidence: likely

- [FIXED] A5 LOW copy. lib/membership/stripe.ts:407-415, 614-641, 768-795 and
  app/actions/membership-manage.ts:90.
  What: when Stripe accepted a cancel, resume, plan change or keep but our
  write failed (or the request timed out), the member reads "Nothing changed".
  The plan_changed event with the old price is also never written, so a later
  "Keep my current plan" uses today's price.
  Fix: say "We could not confirm that change. Reload this page to see where it
  stands." and write previous terms before calling Stripe, or retry the row and
  event writes. Test: POST 200 and the row write fails.

- [FIXED] A6 LOW correctness. lib/membership/stripe.ts:105-145
  (ensureStripeCustomer).
  What: the stored Stripe customer id is used forever. A customer deleted in
  the dashboard makes every renewing card checkout fail, and a changed account
  email never reaches Stripe (Checkout prefills the old one, not editable).
  Fix: send the current email when it differs, and replace the id when the
  customer is missing or deleted. Test both.

- [OPEN] A7 LOW correctness. lib/membership/stripe.ts:1268, 622, 776.
  What: the next charge is always sent as trial_end. Stripe documents a two
  year limit from the billing anchor on updates, so a far off move to monthly,
  or a yearly renewal for an account holding two years of time, may be refused
  every time.
  Fix: try both on a Stripe test clock before changing code. If refused, use a
  subscription schedule or move the anchor, and cap how far ahead a renewing
  plan can be bought.
  Confidence: unsure
  Waits for the Stripe test clock run.

- [FIXED] A8 LOW correctness. lib/commerce/stripe.ts:78-82 (sessionExpiresAt).
  What: near the 24 hour deadline the session gets exactly 30 minutes, rounded
  down, so Stripe may see slightly under its 30 minute minimum and refuse.
  Fix: use a 31 minute floor, try the present value once in test mode, and
  update the test "down to Stripe's 30 minutes" (lib/commerce/stripe.test.ts).
  Confidence: unsure

- Untested (A): real test clock runs of the last part month (cancel_at with
  proration_behavior none, about 50 cents) and a cancel in the draft hour.

### Slice B: renewals and seasons

- [FIXED] B1 HIGH correctness. lib/membership/waiting-renewal.ts:47
  (loadWaitingRenewal), called with the session client by
  app/my-beacon/membership/page.tsx:104 and
  components/membership/member-orders-summary.tsx:35.
  What: it selects orders.subscription_id, which the authenticated role has no
  SELECT grant on (checked live). The membership page, where members cancel,
  errors for every signed-in account; the Orders block silently disappears.
  Fix: do not select subscription_id (the membership_subscriptions
  origin_order_id check already covers it), or grant it in a migration. Test:
  a fake database that refuses ungranted orders columns for a session client.

- [FIXED] B2 HIGH correctness. lib/membership/renewals.ts:445-472,
  periods.ts:174-181 (nextPeriodWindow), grants.ts:216-218.
  What: a monthly renewal is granted one calendar month from last access,
  clamped to short months, while Stripe bills from a fixed anchor day. After
  February a month-end buyer's access ends up to about 3 days before the next
  charge (lockout past the 24 hour underway window); 30 day months leave about
  24 hours.
  Fix: put the billed line's period.end in the order context (paidThrough) and
  extend the window end to it when later, never shorten, keeping the
  accessUntil clamp. Tests: paidThrough from both invoice line shapes, and a
  grant chain from January 31 through April, and the evening of January 31
  Eastern.

- [OPEN] B3 MEDIUM correctness. lib/membership/season-switch.ts:9-13,
  monthly-charges.ts:50-58, stripe.ts:1002-1008.
  What: the promised part month charge is assumed for every until-season
  choice, but a first period after a trial shortened by cancel_at may invoice
  in full (classic billing) or not at all (flexible). A first-month monthly
  member could pay 7.99 for 12 days, or get no invoice and no access.
  Fix: add this case (still trialing, season inside the first period after the
  trial) to the Stripe test clock run; if wrong, set proration behavior and
  billing_mode explicitly. Also have createRenewalOrder write
  renewal_amount_mismatch on a full charge for a period cut by scheduledEnd.
  Try on a Stripe test clock first.
  Confidence: unsure
  Waits for the Stripe test clock run.

- [FIXED] B4 LOW correctness. lib/membership/renewals.ts:125-131, 734-742
  (handleUpdated).
  What: Stripe "unpaid" is stored as canceled with no canceled_at, reason,
  event or email, and the subscription still exists at Stripe (no deleted event
  follows). Depends on the account's retry setting, not read.
  Fix: keep the row past_due so endGrace ends it, or call
  cancelSubscriptionNow with payment_failed; check Stripe is set to cancel
  after retries. Test: an unpaid update yields one ended email and canceled_at;
  change "maps unpaid to canceled" (renewals.test.ts:459).

- [FIXED] B5 LOW copy. lib/membership/renewals.ts:684-691,
  lib/email/membership-emails.ts:41-44.
  What: the declined card email says "access continues for a few more days"
  when there is no paid window (access rule gives none), and gives an early end
  date to a member whose other access runs longer.
  Fix: omit the access sentence when until is null, else use the later of grace
  end and coverageEnd(periods, now). Test both.

### Slice C: grants and pricing

- [OPEN] C1 MEDIUM correctness. lib/membership/eligibility.ts:137-160,
  263-273; periods.ts:174-183; checkout.ts:134-137.
  What: a renewing monthly can be bought while holding a coming season pass
  with no card renewal (PayPal, Venmo or free code). No warning, monthly does
  not stop at the season, so up to 20 days are paid twice and later months are
  granted after the pass.
  Fix: end the new month and renewal at the season start, or sell one payment
  without renewal and say the pass starts then, or at least refuse naming the
  season start. Test monthly with a held future pass, and a renewal grant
  landing inside the season. Remedy may be the owner's choice.
  Waits for the owner's decision; not built.

- [OPEN] C2 MEDIUM correctness. lib/membership/grants.ts:340-358
  (restoreReplacedPeriods).
  What: refunding an upgrade restores the replaced plan's unused review code
  only if its period still has time, so an ended season pass loses a paid,
  unexpired Basic Review code.
  Fix: reactivate codes of any replaced order not itself refunded, before the
  ends_at test (expires_at still applies). Rewrite the test near
  fulfillment.test.ts:482 to: period stays ended, code comes back. Confirm the
  intent, since that test pins today's behavior.
  Waits for the owner's decision; unchanged.

- [FIXED] C3 MEDIUM correctness. lib/membership/grants.ts:253-265
  (credit_conflict), fulfill.ts:48-66, maintenance.ts:211-212.
  What: on a credit conflict (or a repeatedly failing grant) the customer has
  paid and has nothing, the hourly repair skips it and the admin is never told;
  only an event row is written and Confirm says "Payment confirmed."
  Fix: notifyMembershipAdmin once when the conflict event is first written
  (dynamic import), have confirm say access was not given, and add
  fulfillment_failed with no later completion to loadMembershipNotices. Test
  one notice on conflict, none on repeat.

- [PART] C4 MEDIUM correctness. lib/membership/grants.ts:446-463
  (revokePeriodForOrder).
  What: a failed revoke after a refund is swallowed and never retried, its
  event has userId null and no notice shows it, so a refunded customer keeps
  access for the rest of the term.
  Fix: put the account id on the event, add revoke_failed to order notices,
  notify the admin, and have the hourly run revoke again for refunded orders
  with a standing period. Test: fail the update once, run housekeeping, period
  revoked.
  Left: the admin is not emailed when a revoke fails; it shows on the order and the hourly run retries it.

- [FIXED] C5 MEDIUM copy. lib/membership/checkout.ts:101-131, reopen.ts:122-131,
  app/actions/commerce.ts:627-646 (switchPaymentMethodAction).
  What: a card order switched to PayPal or Venmo, or rewritten on reopening,
  keeps the card wording for the monthly choice ("Monthly is not charged
  again"), though monthly stops only when payment is confirmed.
  Fix: rebuild monthlyEnding.text with manual wording on switch (redraft, or
  keep the needed monthlySwitch fields on the order). Test in
  commerce.membership.test.ts that switching changes the stored sentence.

- [FIXED] C6 LOW correctness. lib/membership/grants.ts:172-243; migration 0401
  (grant_membership_period).
  What: the database function does not check the order is still paid, so a full
  refund landing during a grant leaves a refunded order with access.
  Fix: new migration: select the order for update under the lock and return
  "not_paid" unless paid. Test with the beforeGrant helper.
  Database side: migration 0405, applied and verified by the lead.

- [FIXED] C7 LOW copy. lib/membership/consent.ts:29-35, pricing.ts:150-160,
  components/membership/checkout-copy.ts (renewalSentence).
  What: a free-forever code plus a paid review add-on makes the buyer consent
  to "$0.00 will be charged to my card" and the summary reads "Renews at
  $0.00".
  Fix: when renewalCents is 0, say the plan renews free with this code and the
  card is not charged, in the shared sentence the server compares. Test
  consent.test.ts with 0.

- [FIXED] C8 LOW correctness. lib/membership/grants.ts:130-146, 183-186,
  268-271, 288-308.
  What: grant events are written after the database step. A crash between means
  repair never writes credit_for_kept_access or payment_applied_late, so the
  admin can refund already credited time without the warning.
  Fix: in repairContext write missing events (check by order id and kind).
  Test: existing period, unrepaired context, kept credited period.

- [FIXED] C9 LOW correctness. lib/membership/test-db.ts:17-24, 143-205.
  What: the fake database has no 1,000 row cap, or() is a no-op, the one open
  membership order index and the amount CHECK are not imitated, and uniqueness
  is checked on insert only.
  Fix: cap selects at 1,000, make or() throw, add the partial unique index and
  check uniqueness on update.

### Slice D: payment webhook and hourly housekeeping

- [FIXED] D1 HIGH performance. lib/membership/maintenance.ts:390-404
  (expiryReminders), 881-928 (step order).
  What: each renewing member costs two reads every hour before being skipped,
  and skips do not count toward the cap of 40. Near a season end about 1,000
  renewing members exceed the 52 second deadline, so later steps (grace end,
  cancel retries, missed renewals) never run.
  Fix: read subscriptions and periods per page of 100 accounts and drop
  renewing ones in memory; run money steps before reminders. Test 1,100
  renewing plus one not: bounded queries, one reminder, cancel still retried.
  Confidence: certain on the path; the member count is an estimate

- [FIXED] D2 HIGH correctness. app/api/orders/webhook/route.ts:151-186
  (findOrderForSession, findOrderByIntent), lib/commerce/orders.ts:342.
  What: the lookups drop the database error, so a failed read answers 200
  "no-order", stamps the event done and Stripe never resends. A lost refund or
  chargeback keeps access and renewal; a lost completion loses a payment.
  Fix: throw on error in both lookups and use a throwing read for the metadata
  fallback (the catch answers 500). Test charge.refunded, dispute.closed and
  session.completed with a failed read: 500, completed_at null, redelivery ok.

- [FIXED] D3 HIGH correctness. app/api/orders/webhook/route.ts:376-388,
  lib/commerce/orders.ts:1010-1052, lib/membership/grants.ts:440-464,
  maintenance.ts:260-271.
  What: a full refund is written first and access, code and renewal are taken
  back after. A crash or failure between leaves them on: redelivery answers
  "refund-already-recorded", the repair reads only paid orders and nothing
  reads revoke_failed.
  Fix: hourly step over membership orders refunded in 30 days with a standing
  period or live subscription, calling revokePeriodForOrder (respect a "keep
  access" choice if any), and revoke again from the webhook when the refund is
  already recorded. Test both.

- [FIXED] D4 MEDIUM correctness. lib/commerce/maintenance.ts:127-150
  (expireStripe).
  What: a first payment whose event never arrived is found only if a person
  opens the order; the hourly job sees a complete session and moves on. Buyer
  is charged with no access, receipt or email.
  Fix: run the paid path of reconcileStripeOrder from the hourly job (amount
  check first, no per-visitor rate limit, past 48 hours) and order the
  limit-100 read. Test complete and paid becomes paid with one receipt;
  complete but unpaid stays open.

- [FIXED] D5 MEDIUM correctness. lib/membership/maintenance.ts:311-339
  (deliver), lib/commerce/customers.ts:37.
  What: a failed identity read returns a null email, taken as "no address", so
  the reminder is counted sent and never retried (same for a throw or kill
  after the claim). A yearly member can miss the pre-charge notice.
  Fix: identity read that throws, release the claim in a catch, count only
  sent. Test a failed read leaves renewal_reminder_sent_for and reminders_sent
  unchanged and the next run sends.

- [PART] D6 MEDIUM correctness. app/api/orders/webhook/route.ts:66 (no
  customer.updated), lib/membership/stripe.ts:844-867 (applyNewCard).
  What: a new card saved at Stripe is moved to the subscription only if the
  member's browser returns to us, so a closed tab means retries use the old
  card and the membership ends.
  Fix: handle customer.updated (find the user in stripe_customers and set the
  subscription's default card when it differs), add the event to the Stripe
  endpoint. Test changed card, unrelated change, unknown customer.
  Left: add customer.updated to the Stripe webhook endpoint (account setting).

- [FIXED] D7 MEDIUM correctness. lib/membership/maintenance.ts:578-628
  (findMissedRenewals).
  What: lost-event recovery looks only for paid invoices. A lost deleted,
  updated or payment_failed event is never recovered: a declined member gets no
  email or grace, and an ended renewal stays active and is queried hourly.
  Fix: for a late row with no paid invoice, pass a synthetic updated (or
  deleted when canceled) event to handleRenewalEvent, and send the declined
  email for past_due keyed by invoice. Test each case.

- [FIXED] D8 MEDIUM correctness. lib/membership/renewals.ts:125-131 (statusOf),
  734-742.
  What: "unpaid" is stored canceled but nothing is canceled at Stripe, no date,
  reason, event or ended email, and the member can buy again while the old
  subscription exists (if the account marks unpaid before our grace ends).
  Fix: on "unpaid" call cancelSubscriptionNow with payment_failed and follow
  the deleted path; set Stripe to cancel after all retries. Test one ended
  email.
  Confidence: likely (account setting not read)

- [FIXED] D9 LOW correctness. app/api/orders/webhook/route.ts:354-355,
  lib/membership/maintenance.ts:527-576, renewals.ts:579-614.
  What: a refund arriving before its renewal is recorded is dropped as
  "no-order"; the later recording grants a period, receipt and review code.
  Fix: when recording a renewal, read the charge and record the refund right
  after. Test a fully refunded paid invoice ends refunded with no period.
  Confidence: likely

- [FIXED] D10 LOW correctness. lib/membership/maintenance.ts:279-282.
  What: orders that failed once sort last and are not rotated, so ten stuck
  orders push a new buyer's failed grant past the cap until they age out.
  Fix: orders with no period first, then rotate repeat failures. Test ten
  permanent failures plus one with no period.

- [FIXED] D11 LOW performance. lib/membership/maintenance.ts:260-271.
  What: every hour reads full rows (metadata and context) of every paid
  membership order of 30 days, then four reads per 100.
  Fix: select only id, user_id, context, payment_method, subscription_id,
  livemode.

- [FIXED] D12 LOW correctness. app/api/cron/order-maintenance/route.ts:34,
  lib/membership/maintenance.ts:875.
  What: the deadline is checked before a row at 52 of 60 seconds, but one row
  can make several 10 second calls, so the run is killed, unrecorded, with a
  lost reminder claim.
  Fix: stop Stripe and email steps at about 35 seconds, or raise maxDuration.
  Confidence: likely

- [FIXED] D13 LOW correctness. lib/membership/notify.ts:91-112.
  What: ended and declined-card emails are claimed "sending" and sent once; a
  crash or provider outage means the member is never told.
  Fix: hourly retry of failed ones and of "sending" older than an hour, for a
  few days. Test a failed ended email goes on the next run, once.

- [FIXED] D14 LOW correctness. lib/commerce/disputes.ts:78-88, 138-141.
  What: a late charge.dispute.created overwrites a closed chargeback result
  (lost or won goes back to open).
  Fix: write "open" only when no closed status exists for that dispute id. Test
  closed then created stays closed.

- [FIXED] D15 LOW safety. Live table payment_webhook_events.
  What: anon and authenticated still hold all table privileges including
  TRUNCATE; row level security is the only guard.
  Fix: migration revoking all from anon and authenticated.
  Database side: migration 0405, applied and verified by the lead.

- [FIXED] D16 LOW copy. lib/cron-runs.ts:452.
  What: the order-maintenance job description names only unpaid orders and the
  PayPal and Venmo reminder, not the Beacon Plus housekeeping it runs.
  Fix: add the membership work to the description.

- Test gaps (D): the webhook route test's fake never returns a read error; no
  refund or chargeback test uses a membership order; no maintenance test with
  many renewing members or a failed identity read.

### Slice E: checkout

- [FIXED] E1 HIGH copy. app/actions/commerce.ts:613-645
  (switchPaymentMethodAction); shown at components/commerce/order-sheet.tsx:344
  and app/admin/orders/[order_id]/page.tsx:329.
  What: switching a card order to PayPal or Venmo keeps the card wording of
  monthlyEnding.text, so the order says monthly is not charged again although
  it stops only on payment confirmation. Reopening has the same gap.
  Fix: rebuild the text with manual wording (have checkMembershipReopen return
  monthlySwitch, or store a manual text beside the card one). Test switching,
  unexpired and expired, stores "Monthly stops when we confirm your payment."

- [FIXED] E2 MEDIUM correctness. app/actions/membership.ts:88-98
  (readOpenOrder), app/plus/checkout/load.ts:55-71,
  app/actions/commerce.ts:674-728 (cancelOwnOrderAction).
  What: both open-order reads omit .is("stripe_invoice_id", null), so an unpaid
  renewal order (brief marking failure after the card was charged) blocks an
  upgrade, and the member can cancel it; the retry then never marks it paid.
  Fix: add the filter to both reads and refuse cancel when stripe_invoice_id is
  set. Test in load.test.ts and membership.test.ts plus a cancel refusal.
  Confidence: certain on the missing guards; likely on the end result

- [FIXED] E3 MEDIUM copy. components/membership/checkout-copy.ts:205-217
  (appliedMessage), checkout-form.tsx:177-194, 390-393.
  What: the code message can state false amounts: a recurring percent code on a
  reduced pass says today's discount also applies to renewals (it is off full
  price), ticking the add-on does not rewrite it, and PayPal shows renewals.
  Fix: derive it at render from the current quote and method; for recurring say
  "$X off this payment. Renewals are $Y." from quote.renewalCents; no renewals
  when manual. Test the three cases and the add-on tick.

- [FIXED] E4 MEDIUM copy. components/membership/checkout-form.tsx:319-323.
  What: the upgrade description says the new plan starts today and what is left
  of "your monthly" comes off, which is false for PayPal or Venmo and when
  credit is zero, and is ungrammatical.
  Fix: for manual say it starts when payment is confirmed; add the credit
  sentence only when creditCents > 0, "What is left of your monthly plan comes
  off the price." Test kind upgrade with credit 0 and startManual.

- [FIXED] E5 MEDIUM accessibility. components/membership/checkout-form.tsx:208-
  213 and 156-162 (resetQuote).
  What: a refused second code silently removes the applied code and unticks the
  review add-on, so a screen reader user can pay without the review chosen.
  Fix: on refusal keep code, add-on and quote and say "That code is not valid.
  SAVE20 is still applied." Test good then bad code, submitted values same.

- [FIXED] E6 LOW correctness. app/actions/membership.ts:194,
  checkout-form.tsx:285-287.
  What: a missing monthly choice is "refused", and only "stale" refreshes
  quotes, so if the choice became needed after load the reader is told to pick
  something not on the page, until a reload.
  Fix: return code "stale" for NO_CHOICE; update the test in
  app/actions/membership.test.ts that expects "refused".

- [FIXED] E7 LOW correctness. components/membership/checkout-form.tsx:260-279.
  What: placing turns false while the browser is still navigating, so a second
  press can push to the order page over the move to Stripe, or show an error
  after success (no double charge). checkout-parts.tsx has the same pattern.
  Fix: set a "leaving" flag treated like placing. Test two submits call once.
  Confidence: likely

- [FIXED] E8 LOW performance. app/plus/checkout/load.ts:72-84,
  lib/membership/checkout.ts:64-72.
  What: each page view runs draftMembership per plan (repeating the same reads)
  plus another review price read, unlimited, about three times a preview.
  Fix: load the account facts once and quote purely per plan. Test loadCheckout
  reads membership_periods once.

- [FIXED] E9 LOW copy. components/membership/checkout-form.tsx:105, 377-381,
  checkout-copy.ts:107-110.
  What: a zero total is credited to the code even when upgrade credit did most
  of it ("Your code covers this period").
  Fix: name the code only when creditCents is 0, the credit only when the code
  discount is 0, else "Your code and credit cover this period." Test.

- Test gap (E): checkout-form.test.tsx never exercises "stale", the code field
  or the add-on.

### Slice F: member page

- [FIXED] F15 HIGH correctness. lib/membership/waiting-renewal.ts:47, session
  client at app/my-beacon/membership/page.tsx:104 and
  components/membership/member-orders-summary.tsx:35.
  What: confirmed live: selecting orders.subscription_id as authenticated gives
  "permission denied", so the membership page should fail for every signed-in
  user (no cancel, card update or welcome); Orders hides its block.
  Fix: pass the admin client at both sites (user id is from the session and
  queries filter on it), or grant the column in a migration; correct the header
  comment. Test a guard comparing session-client columns with grants, then
  load the page signed in.

- [FIXED] F1 HIGH correctness. components/membership/member-state.ts:194, 384-
  419, 740-960; also member-orders-summary.tsx (last "through" branch).
  What: outside the waiting states only the first run of access is known.
  Monthly now plus a paid season later tells the member they have no access
  during the season they bought, in the status, move down and cancel dialogs.
  Fix: compute gaps from every run in accessTimeline up to the renewal date and
  name the later start; use the paid run's end for move down; keep the "season
  pass stays" words whenever a later paid period exists (model:
  accessSentence). Tests with live season renewal, cancelAtPeriodEnd, none, and
  the three dialogs.

- [FIXED] F2 HIGH correctness. components/membership/member-state.ts:906.
  What: a kept monthly in its last part month with a declined card has
  past_due and cancelAtPeriodEnd true, so no cancel row is drawn and the
  member (also suspended) cannot stop retries.
  Fix: also show the row when status is past_due. Test with and without a
  waiting season renewal. Worth one Stripe test clock run.
  Confidence: certain on our code, likely that Stripe reports this state

- [FIXED] F3 MEDIUM accessibility. components/membership/member-confirm-
  button.tsx and member-resume-button.tsx (refused branch).
  What: a refusal writes its message in the dialog and refreshes at once; the
  refresh removes the row, the message is lost and focus falls to the body.
  Fix: for a refresh case close the dialog and send the message through
  announce(); keep validation errors in place. Test in member-focus.test.tsx
  that focus lands on the message.
  Confidence: likely

- [FIXED] F4 MEDIUM copy. components/membership/member-welcome.tsx,
  app/my-beacon/membership/page.tsx:237-255.
  What: every confirmed purchase gets the focused heading "You have Beacon
  Plus", even before access begins (every launch period buyer).
  Fix: for starts-later use "Your payment went through". Test in
  member-page-states.test.tsx.

- [FIXED] F5 MEDIUM copy. components/membership/member-state.ts:257, 268.
  What: after a move down the Plan fact and sentence name the plan to come, not
  the one the member is on.
  Fix: use the current period's plan unless an admin grant, and say "Your plan
  changes to monthly <date> for $7.99." Test Plan reads "Yearly".

- [FIXED] F6 MEDIUM copy. components/membership/member-state.ts:298-315.
  What: the declined text gives $7.99 for a part month charge, and says access
  ends at grace end while other access (admin grant) runs later, contradicting
  the cancel dialog.
  Fix: leave the amount out for the part month with stopsAt; when
  coveredThrough is after graceEnd say the plan stops renewing then and access
  runs to the later date. Test both.

- [FIXED] F7 MEDIUM performance. app/my-beacon/membership/page.tsx:140-168,
  lib/membership/checkout.ts (draftMembership).
  What: each load prices three plans, repeating 10 of 15 reads; one view is 25
  to 35 reads and repeats after every action refresh.
  Fix: load the account rows once and pass them in. Test three offers read each
  table once.

- [FIXED] F8 LOW correctness. components/membership/member-data.ts:176
  (readMembershipPayments), page.tsx:69.
  What: a failed read (or a page past the end) returns no rows, so Payments and
  the welcome vanish silently.
  Fix: return failed and say "Your payments could not be loaded. Refresh the
  page to try again."; read the last page when past the end. Test both.
  Confidence: certain for failed read, likely for page number

- [FIXED] F9 LOW accessibility. components/membership/member-confirm-button.tsx.
  What: while pending, Escape, Close and "Keep my plan" close the dialog though
  the request continues, and a failure is set in the closed dialog, unheard.
  Fix: ignore close while pending and announce() failures that land closed.
  Test close during a pending action.

- [FIXED] F10 LOW copy. app/actions/membership-manage.ts:293, 309-319,
  lib/email/membership-change-emails.ts:48.
  What: "Cancel both" with a failed season part says "You canceled monthly
  only", as if the member chose that.
  Fix: say monthly canceled, season pass renewal could not be canceled, try
  again, with the charge, in message and email. Rewrite the pinning test at
  membership-manage.test.ts:420.

- [FIXED] F11 LOW copy. components/membership/member-state.ts:477-483.
  What: refunding an already expired period says membership ended on the refund
  day.
  Fix: use that sentence only when revokedAt is before endsAt. Test.

- [FIXED] F12 LOW accessibility. components/membership/member-state.ts:264,
  member-status-panel.tsx.
  What: the resume sentence now precedes the button but still ends "if you do",
  pointing at nothing.
  Fix: "If you turn renewal back on, you pay $7.99 on <date>." Update
  member-state.test.ts:104.

- [FIXED] F13 LOW copy. components/membership/member-state.ts:304-311,
  member-status-panel.tsx.
  What: a suspended member with a declined card is told to update it, but the
  button is hidden and the action refuses.
  Fix: for suspended show only "Your card was declined." with the access end.
  Test member-page-states.test.tsx.

- [FIXED] F14 LOW copy. app/actions/membership-manage.ts:227-233,
  lib/email/membership-change-emails.ts:92-94.
  What: canceling only the season renewal can say "You will not be charged
  again" when setting monthly's stop date failed, though monthly still charges.
  Fix: when a live row is not set to stop, say monthly renewal is still on with
  its next charge. Test scope season with a live monthly row, no cancel_at.
  Confidence: likely (narrow window)

### Slice G: admin membership

- [FIXED] G1 MEDIUM correctness. components/admin/membership-settings-form.tsx,
  app/admin/membership/settings/actions.ts:19-60; effect in access.ts:105-107
  and periods.ts:174-182.
  What: period dates are fixed at grant time, but the paywall date can be moved
  with no check, locking out paying members or burning paid months. The help
  text claims otherwise.
  Fix: when the date changes, count unended order periods starting at the old
  date and refuse or require confirmation with the count; correct the help
  text. Test in settings/actions.test.ts. Whether the date may move after sales
  is an owner decision.

- [FIXED] G2 MEDIUM correctness. lib/membership/admin.ts:619-720,
  components/admin/membership-renewal-panel.tsx.
  What: admin cancel, resume and plan change send no email and say nothing
  about it; resume restarts card charges the member had stopped.
  Fix: send the same three emails from admin paths (or say none is sent).
  Test admin-renewal.test.ts for an email_sent event. Owner to say whether an
  admin may resume a canceled renewal at all.

- [FIXED] G3 MEDIUM accessibility. components/admin/order-action.tsx:55-75
  (useOrderAction.run).
  What: a rejected server action is uncaught, the general error page replaces
  the member page, and whether the change happened is unknown.
  Fix: catch, set failed, say the answer did not arrive, reload to check
  (rethrow redirects). Test alert and focus.
  Confidence: likely

- [FIXED] G4 MEDIUM correctness. lib/membership/admin.ts:148, 167-171
  (summarizeMember), app/admin/membership/page.tsx:173-175.
  What: a revoked coming period gives a backward access range with "Ended",
  which every pre-launch refund or removal produces.
  Fix: skip periods whose effective end is at or before start; none left gives
  window null and "Never started". Test summarizeMember.

- [FIXED] G5 LOW correctness. components/admin/membership-season-options.ts:7-8,
  membership-grant-form.tsx:30.
  What: season options ignore the paywall date, so today "One season"
  preselects 2026, which is always refused until February 2027.
  Fix: advance the first year while seasonWindow(first).endsAt <= program
  start. Test December 2026 gives 2027.

- [FIXED] G6 LOW correctness. lib/membership/admin.ts:431 (grantFreeAccess).
  What: a failed renewal read after the grant was written reports failure, and
  pressing again grants twice the time.
  Fix: read before writing or swallow that failure. Test.

- [FIXED] G7 LOW correctness. app/admin/membership/page.tsx:32-41
  (renewalWords), lib/membership/admin.ts:157.
  What: the list ignores scheduledEnd and shows a monthly kept until a season
  as renewing at full price on a date that may never be charged.
  Fix: use scheduledEnd and share the member page sentence. Test a row with
  metadata.cancel_at.

- [FIXED] G8 LOW copy. lib/membership/admin.ts:154-161,
  app/admin/membership/page.tsx:90, 169, [user_id]/page.tsx:151-154.
  What: members whose access is still to come have no state, cannot be
  filtered, and the intro says "Everyone who has had" access.
  Fix: add a "starts-later" state and reword the intro to include coming
  access. Test summarizeMember.

- [FIXED] G9 LOW copy. components/admin/membership-settings-form.tsx ("Days
  before a renewal" help).
  What: it implies all renewals get a notice; only season and yearly do.
  Fix: say season pass or yearly, monthly renewals get no reminder.

- [FIXED] G10 LOW copy. lib/membership/admin.ts:682-686, stripe.ts:504-512,
  access.ts:58-68.
  What: turning renewal off for a declined member ends grace access at once
  with no warning.
  Fix: when past_due say so in panel and result. Test.

- [FIXED] G11 LOW correctness. app/admin/membership/[user_id]/page.tsx:132-137.
  What: smaller plans are offered when renewal is off (always refused), and a
  plan change has no confirmation or undo.
  Fix: require not cancel_at_period_end and confirm the change. Test.

- [FIXED] G12 LOW correctness. app/admin/membership/[user_id]/page.tsx:85,
  lib/membership/admin.ts:255-263.
  What: an events page past the end errors and fails the whole member page.
  Fix: count and clamp, or treat PGRST103 as empty. Test.
  Confidence: likely

- [FIXED] G13 LOW correctness. lib/membership/events.ts
  (insertMembershipEvent), used by admin.ts.
  What: a failed event write is only logged, so the admin note and audit record
  are lost while success is reported.
  Fix: return success and add "The history entry could not be saved". Test.

- [FIXED] G14 LOW performance. lib/membership/admin.ts:181-214 (loadMembers).
  What: every view reads all periods and live renewals and matches with find
  per account to show 50.
  Fix: index renewals in a Map and select needed columns. Test over 1,000
  periods.

- [FIXED] G15 LOW safety. lib/security/order-pages-auth.test.ts:24-86.
  What: the admin guard still covers app/admin/orders only; nothing checks the
  membership pages call requireAdmin or that lib/membership logs no email.
  Fix: extend it to app/admin/membership (pages and actions) and
  lib/membership.

- [FIXED] G16 LOW correctness. app/admin/membership/settings/actions.ts:30-44.
  What: an off-sale review product (no codes get issued) or the same product
  twice can be saved.
  Fix: refuse off-sale while sales are on and refuse duplicates. Test both.
  Confidence: certain for off sale; likely for same or swapped

- Test gaps (G): removeAccess with a period not of the renewal, and with a
  failing update after cancel; extendAccess by a new or earlier last day;
  direct tests of summarizeMember and loadMembers.

### Slice H: admin analytics and admin orders

- [FIXED] H1 MEDIUM correctness. lib/membership/analytics.ts:156 (willRenew),
  182-263; app/admin/membership/analytics/page.tsx:171.
  What: a monthly kept until a season counts in full as recurring and times 12
  in the yearly run rate.
  Fix: treat scheduledEnd rows as not recurring and count them as set to
  cancel. Test recurringFigures. Say if a waiting season renewal should count.

- [FIXED] H2 MEDIUM correctness. lib/membership/analytics.ts:572-586
  (cardChurn).
  What: a declined renewal then canceled by member or admin is counted nowhere
  (current_period_end has moved on), so churn reads too low.
  Fix: a canceled row (payment_failed, customer or admin) with past_due_since
  set counts as declined that month, before the date test. Test.
  Confidence: likely

- [FIXED] H3 MEDIUM copy. app/admin/membership/analytics/page.tsx:255.
  What: the definition says a season pass ends with its season even when it
  renews; the code leaves out renewing or already held next seasons.
  Fix: "A season pass counts as ended with its season only when no card
  renewal is on and the next season is not already held."

- [FIXED] H4 LOW correctness. lib/membership/analytics.ts:292-321, 477-490,
  analytics/page.tsx:206, 255.
  What: coupon-free $0 orders count as payments and new members, and hide a
  later first real payment from "new members".
  Fix: leave amount 0 out of payments, and out of firstPaid or say they are
  included. Test. Definition is the owner's choice.

- [FIXED] H5 LOW correctness. lib/membership/analytics.ts:89-111,
  app/admin/orders/actions.ts:239-250.
  What: a test mode card order confirmed by hand (or coupon-free test checkout)
  is not marked livemode false and counts as real money.
  Fix: pass livemode from the configured key's mode on hand confirm. Test in
  membership-actions.test.ts.
  Confidence: likely

- [FIXED] H6 LOW correctness. app/admin/orders/actions.ts:867-915
  (sendLatePaymentEmailAction).
  What: check, send and record are unclaimed steps, so two tabs or admins (or a
  failed record) email the customer twice.
  Fix: migration with a partial unique index on membership_events (order_id)
  for late_payment_email; insert as claim, 23505 means sent, delete on send
  failure. Test.
  Database side: migration 0405, applied and verified by the lead.

- [FIXED] H7 LOW correctness. app/admin/orders/search-action.ts:24-25,
  lib/commerce/customers.ts:77-80, app/admin/orders/customer-orders.ts:34-39,
  orders/page.tsx.
  What: a failed search or order read says no customer or no orders.
  Fix: throw or return failed and say "The search failed. Try again."; a
  failed flag for orders. Test search-action.test.ts with an rpc error.

- [FIXED] H8 LOW correctness. lib/commerce/order-snapshot.ts:141-153,
  app/admin/orders/[order_id]/page.tsx:184-187, 357.
  What: a failed snapshot read returns null, so the Record row silently
  vanishes.
  Fix: return "unavailable" and show "Could not be read just now". Test in
  order-snapshot.test.ts.

### Slice I: sales pages and ads

- [FIXED] I1 MEDIUM correctness. lib/membership/plus-page.ts:104-193,
  components/membership/plus-page-data.ts:71-101.
  What: a signed-in member sees plans priced as if they held nothing: wrong
  price and dates (held 2027 pass shows $29.99 from today; checkout quotes
  2028 at $44.99) and buttons checkout refuses. Money is safe.
  Fix: give members no buy control and point to the membership page, or, if
  they must buy from /plus (member page links there), pass their periods to
  buildPlusPage and use planPurchase. Test plus-page.test.ts.

- [PART] I2 MEDIUM copy. app/games/would-you-rather/written-sections.tsx:65,
  app/tools/custom-rankings/written-sections.tsx:70,
  app/guides/fantasy-football-draft-guide/page.tsx:769,
  app/terms/page.tsx:368.
  What: "Everything on FF Beacon is free" (and similar) becomes false with the
  paywall.
  Fix: name the thing ("This game is free", "Custom rankings are free", "The
  rankings and draft tools are free", "Most of FF Beacon is free to use") and
  add a source test rejecting the blanket sentence.
  Left: app/terms/page.tsx still says "FF Beacon is free to use" (with the Terms text, T1).

- [FIXED] I3 MEDIUM correctness. components/league-shell/read-plus-mark.ts:22-33.
  What: the mark uses isMember, ignoring grace, so a past_due member who can
  open the Game Plan is told it is a Beacon Plus feature; a failed periods read
  also shows the non-member mark.
  Fix: use hasFeatureAccess("game-plan") and have getMembershipAccess report a
  failed read so no mark shows. Test plus-mark.test.tsx for both.

- [FIXED] I4 MEDIUM performance. app/page.tsx:287-289,
  lib/membership/ad-state.ts:88-109, lib/commerce/products.ts:43-65.
  What: with sales on the guest home awaits loadHomeAd before rendering, with
  an uncached products read per request and sequential steps.
  Fix: memoTtl the membership products for 60 s (clear on save), run loadHomeAd
  beside loadHomeContent, skip the price read in "before". Test two calls, one
  read.

- [FIXED] I5 LOW performance. lib/membership/ad-state.ts:48-85,
  league-plus-slot.tsx, app/leagues/[league_id]/page.tsx.
  What: loadAdReader is uncached and repeats the access reads, about seven
  sequential round trips for one note.
  Fix: build on getMembershipAccess, parallel the past_due and pending order
  reads, wrap in cache(), still null on failed read.

- [FIXED] I6 LOW copy. lib/membership/plus-page.ts:138-157, 244-279.
  What: with card off and PayPal on, the FAQ still offers card renewal and
  cancel, and rows say access from today though confirmation takes hours.
  Fix: with no card say each payment covers one period and access starts on
  confirmation, keeping the cancel answer for existing card members. Test.

- [FIXED] I7 LOW copy. lib/membership/plus-page.ts:70, 224-225, 305.
  What: "not on sale yet" shows whenever sales are off, even after launch.
  Fix: NOT_ON_SALE_YET before the paywall date, NOT_ON_SALE_NOW after. Test.

- [FIXED] I8 LOW copy. lib/llms/context.ts:38, llms-txt.ts:128-132,
  lib/sitemap/sections.ts:132, app/about/page.tsx:446,
  app/contact/page.tsx:165, app/terms/page.tsx:472.
  What: February 1, 2027 is typed into copy though the date is an admin
  setting, and /plus is listed while sales are off.
  Fix: pass the date from settings (or list Terms as a manual change in admin
  help). Owner to say whether /plus is listed before sales.

- [FIXED] I9 LOW copy. lib/membership/plus-page.ts:273, 317.
  What: "up to 1 hours" and "for 1 months".
  Fix: use hoursWords and a month helper. Test with both at 1.

- [FIXED] I10 LOW copy. lib/membership/plus-page.ts:317,
  components/membership/plus-page-view.tsx:82-93.
  What: the review section always promises Basic and Premium codes even when a
  review product or plan is off sale.
  Fix: build from what is on sale, omit if none. Test premium price null.

- [FIXED] I11 LOW copy. components/membership/league-plus-slot.tsx:28-63.
  What: a chopped or empty team still gets "What to do about your ranking" on
  other league tabs, leading to the chopped notice.
  Fix: apply blueprintBlock to the viewer's roster before the note. Test.
  Confidence: likely

- Test gap (I): loadAdReader and loadHomeAd have no direct tests.

### Slice J: Game Plan access and share links

No path was found that sends the full Game Plan to a locked out reader.

- [FIXED] J1 MEDIUM correctness. lib/membership/access.ts:75-131,
  game-plan-reader.ts:30, app/leagues/[league_id]/game-plan/page.tsx:350-362.
  What: a failed periods, renewal or grace read becomes "not a member", so a
  paid member is shown buy buttons with no hint the check failed.
  Fix: carry a checkFailed state, add reader kind "unknown" that opens and
  shares nothing, render locked with no offer and "We could not check your
  membership just now. Reload the page to try again." Handle it in the
  overview BlueprintCtaSection too. Tests in access, game-plan-reader, locked.

- [FIXED] J2 MEDIUM copy. app/leagues/[league_id]/game-plan/page.tsx:164-171,
  lib/league-reader.ts:214.
  What: signed-out metadata for the premium Game Plan says a free account opens
  it, which shows in chat unfurls.
  Fix: a metadataDescription on LockedLeaguePage ("The overall grade is free to
  see with an account. The full plan is part of Beacon Plus."). Extend the
  metadata test in locked.test.tsx to reject "to open it".

- [FIXED] J3 MEDIUM correctness. lib/membership/locked-grade.ts:28-29,
  lib/league-blueprint/cta-data.ts:34-53, locked-game-plan.tsx:73-76.
  What: any stored grade of the current model is used however old, so a team
  with no member keeps its first grade all season, called "your real grade".
  Fix: pass the stored row to loadBlueprint (rebuild stale behind the rate
  limit, fall back to stored), or show "As of <date>". Test stale rebuild and
  refused rebuild; locked.test.tsx expectations change (keep the no-leak
  check).

- [FIXED] J4 MEDIUM correctness. components/copy-image-button.tsx:186-187,
  share-strip.tsx:84, lib/membership/share-picture-token.ts:92-100.
  What: Copy image fetches with force-cache, so an expired or grade-only answer
  at the same daily signed address is copied while the announcement describes
  the current full plan.
  Fix: use cache "default" and mark a grade-only answer (response header) so
  the button can say so. Test the fetch does not force-cache.
  Confidence: likely

- [FIXED] J5 LOW copy. app/leagues/[league_id]/game-plan/page.tsx:259,
  components/membership/locked-game-plan.tsx:74-75.
  What: for a non-member "own" follows ?username=, so a friend's team is
  called theirs.
  Fix: own only when the viewer is the saved account or the address names the
  saved username. Test with member false.

- [FIXED] J6 LOW correctness. app/leagues/[league_id]/game-plan/page.tsx:420-424,
  access.ts:118.
  What: in grace the reader is a member but isMember is false, so the page shows
  review sales and hides their included unused review code.
  Fix: memberView = reader.kind "member", or isMember while the plan is free.
  Test a past_due member in grace.

- [FIXED] J7 LOW copy. app/leagues/[league_id]/game-plan/page.tsx:574.
  What: "This page opens only for you." is false for co-owners and admins.
  Fix: "This page opens only for this team's managers who have Beacon Plus."

- [FIXED] J8 LOW performance. app/leagues/[league_id]/game-plan/page.tsx:323.
  What: a missing grade is built in the page body, holding back the whole
  locked page including the buttons until the build ends.
  Fix: async child under Suspense with "Working out this team's grade." in a
  status region. Test the page returns with the build pending.

- [FIXED] J9 LOW safety. lib/membership/game-plan-gate.ts:45-53,
  app/admin/membership/settings/actions.ts:46.
  What: full pictures drawn while free are cached up to about 25 hours and
  never purged if the paywall date is moved earlier or the switch turned on.
  Fix: shorten the stale time in fullPictureCache, or tell the admin it takes a
  day. Update card.gate.test.ts.
  Confidence: certain on headers; CDN not tested

### Slice K: customizations engine

- [FIXED] K1 MEDIUM correctness. lib/trade-finder-declines.ts:41-56
  (loadDeclinedKeys); used by choices-store.ts:434-439,
  app/actions/game-plan-choices.ts:149-160, personal.ts:156-171.
  What: a failed passes read returns [], so a build without the passes is made
  and cached over the good plan, spending a slot.
  Fix: a throwing readDeclinedKeys for loadMemberChoices (returns "failed") and
  do not report an unread count in the save action. Tests in choices-store and
  trade-finder-declines.

- [FIXED] K2 MEDIUM correctness. lib/league-blueprint/choices-store.ts:64-76,
  426-431; access.ts:75-118; lib/sleeper-handle/resolve.ts:79-101.
  What: a failed periods or preferences read looks like "not a member" or "no
  account", so a search runs with no limits (kept players in deals) and saves
  give false messages.
  Fix: report failed reads (readIdentityRow, loadOwnTeam "failed", access
  readFailed with a retry reason), still denying. Test each: "failed",
  savedDealLimits throws, save says try again.

- [FIXED] K3 MEDIUM correctness. lib/league-blueprint/choices-store.ts:289-342
  (carryChoices, carryForward).
  What: left-out teams and pick keys are carried to the new season by roster
  number, so after renumbering a different team is left out and the intended
  one returns.
  Fix: map by owner_user_id between seasons (also pick original roster), drop
  unmappable; at least drop both in the fallback branch. Extend "follows a
  renumbered team".
  Confidence: certain in code; renumbering frequency unsure

- [FIXED] K4 LOW copy. lib/league-blueprint/choices.ts:158-178, personal.ts:146.
  What: "In effect" counts items that no longer apply (traded kept player).
  Fix: count only applying items or word it "Saved". Test.

- [FIXED] K5 LOW copy. lib/trade-finder/engine.ts:1017-1033, 1322-1329,
  app/actions/trade-finder.ts:404-417.
  What: naming a player on a left-out team (stale tab) answers with a false
  "no trade value" sentence.
  Fix: in findLeagueTrade refuse with "<name> is on a team you left out.
  Remove that team from your list to search for a deal." Test.

- [FIXED] K6 LOW correctness. app/actions/game-plan-choices.ts:137-163.
  What: reset deletes passes first; if the write fails the member is told
  nothing was saved but the passes are gone.
  Fix: write empty choices first, then clear; report a failed clear plainly.
  Test cleared stays 0 on write failure.

- [FIXED] K7 LOW performance. lib/league-blueprint/strategy.ts:223-253,
  blueprint-settings-manager.tsx:310, data.ts:18.
  What: a wanted position can make six finder searches per build, past the
  admin setting of three.
  Fix: skip the base run when every shape has a fresh wanted deal, count goal
  runs against a limit, correct comments. Test runs.

- [PART] K8 LOW performance. app/actions/game-plan-choices.ts:122, 149,
  choices-store.ts:64-76, app/actions/trade-finder.ts:569.
  What: React cache() does not dedupe in server actions, so one save repeats
  auth, admin, period and ownership reads several times.
  Fix: pass the proven access into the second read.
  Confidence: likely (not measured)
  Left: the cross-league trade search checks the reader once per league; extra work only, left for after launch.

- [FIXED] K9 LOW safety. supabase/migrations/0403_game_plan_choices.sql:33.
  What: never_trade_pick_keys has no length check live, so an account can write
  25 huge strings to its own row by the API.
  Fix: next migration: CHECK on length of array_to_string(keys, ','), 500
  characters (see the earlier O6 entry above).
  Database side: migration 0405, applied and verified by the lead.

- [FIXED] K10 LOW performance. lib/league-blueprint/personal.ts:149-156.
  What: every personal plan load reads the whole shared view just for its
  fingerprint and date.
  Fix: select fingerprint and generated_at only.

### Slice L: customizations panel and Trade Ideas

- [FIXED] L1 MEDIUM accessibility. components/game-plan-choices/choices-
  panel.tsx:150-153, 250-255.
  What: a repeated save error leaves the live region text unchanged, so nothing
  is spoken while the box unchecks.
  Fix: set "" or "Saving." when a change starts (or key by attempt). Test two
  refusals in a row in choices-behavior.test.tsx.

- [FIXED] L2 MEDIUM correctness. components/game-plan-choices/choices-
  panel.tsx:113-158.
  What: a failed save's message is overwritten by the next success, so the item
  silently reverts, and the error names nothing.
  Fix: keep failures of a run until the next change, naming the item. Test
  first of two refused is still named.

- [FIXED] L3 MEDIUM accessibility. components/game-plan-choices/choices-
  notice.tsx:75-84.
  What: switching standard and personal plan removes the pressed link, so focus
  falls to the body and nothing is announced.
  Fix: a client component keeping one link mounted plus a status or focused
  notice. Test focus and announcement.
  Confidence: likely

- [FIXED] L4 MEDIUM copy. app/leagues/[league_id]/trade-ideas/season-view.ts:87,
  lib/league-blueprint/choices.ts:173-175.
  What: Trade Ideas calls a saved position "a lean" though it is a hard filter.
  Fix: say "only trades that bring back tight ends" there, keep "lean" for the
  Game Plan. Test season-view.test.ts.

- [FIXED] L5 MEDIUM copy. components/trade-finder.tsx:1611-1612 (EmptyState),
  app/leagues/[league_id]/trade-ideas/page.tsx.
  What: a position filter yielding zero teams says "No other team has a piece
  it would move yet", which is false.
  Fix: check positionAsk first or word that branch for positions, saying when
  they came from saved choices. Test trade-finder.choices.test.tsx.

- [FIXED] L6 MEDIUM accessibility. trade-ideas/page.tsx (TradeFinder key),
  choices-panel.tsx:122-128.
  What: each saved choice remounts the whole finder on refresh, dropping focus,
  typed names, filters and tabs.
  Fix: keep it mounted and apply new initial values by effect, leaving filters
  and focus (or move focus to its heading and say so). Test focus survives.
  Confidence: certain on remount, likely on frequency

- [FIXED] L7 MEDIUM accessibility. components/trade-finder.tsx:366-373, 622,
  1077-1079.
  What: passing the last trade, or a Search with no result or error, drops
  focus to the body.
  Fix: focus emptyRef (or the error) whenever there is no card, set focusNext on
  the last pass, aria-disabled on Search. Test.
  Confidence: certain for pass, likely for search

- [FIXED] L8 MEDIUM correctness. components/trade-finder.tsx:629-632.
  What: stored false or a rejected declineSuggestion is ignored; the member
  hears "Passed." and the deal returns.
  Fix: catch and say "Passed for this visit only. It could not be saved, so it
  may come back." Test both.

- [FIXED] L9 LOW accessibility. choice-controls.tsx:24-36, 103-108,
  choices-panel.tsx:147.
  What: a refused 25th addition removes the focused full note, focus to body.
  Fix: focus the picker filter or panel heading. Test refused save.

- [FIXED] L10 LOW copy. choices-panel.tsx:113-120.
  What: "Your plan is up to date." can be said while a later change is unsaved.
  Fix: skip when waiting.current > 0 or owed. Test.
  Confidence: likely

- [FIXED] L11 LOW accessibility. components/trade-finder.tsx:1145-1161.
  What: links to /trade-ideas#my-choices land at the top because the heading
  streams later.
  Fix: a plain anchor, or ChoicesPanel focuses its heading on that hash.
  Confidence: likely

- [FIXED] L12 LOW correctness. choices-panel.tsx:162-181, 223.
  What: confirming stays on after choices empty another way, so the reset
  question reappears on the next add.
  Fix: clear confirming when nothingSet. Test.

- [FIXED] L13 LOW copy. components/game-plan-choices/pass-deal.tsx:58-106.
  What: "Passed. Here is another: X" stays after X is replaced.
  Fix: clear when dealKey changes outside its own pass. Test.

- [FIXED] L14 LOW accessibility. choices-panel.tsx:249-268.
  What: a save result shows only above the long control column; at 360 px the
  reason for a reverted box is off screen.
  Fix: draw the error beside the failed group with aria-describedby, one live
  region still speaking.
  Confidence: certain on order, likely on distance

- [FIXED] L15 LOW accessibility. choice-controls.tsx:184-202.
  What: direction radios save on each arrow press, so hearing options stores
  them and rebuilds.
  Fix: pending pick with "Save direction", or save on leaving the group. Test.
  Design call.

- [FIXED] L16 LOW accessibility. components/game-plan-choices/choices-
  section.tsx:43-66.
  What: a failed read on the post-save refresh swaps the panel for Unreadable,
  removing the live region and focus.
  Fix: ChoicesPanel takes nullable options and draws the message itself.
  Confidence: likely

- [FIXED] L17 LOW copy. components/trade-finder.tsx:1627.
  What: empty state says "Switch to Value"; the options are Compete and
  Rebuild.
  Fix: use strategyLabel("value") ("Rebuild").

- [FIXED] L18 LOW copy. components/player-picker.tsx:247-260, 470-472,
  choice-controls.tsx:109-122.
  What: the list with draft picks counts them all as players.
  Fix: optional noun prop, "players and picks" here.

### Slice M: Sleeper account limits

- [FIXED] M1 MEDIUM correctness. app/actions/sleeper-handle.ts:175-189.
  What: a failed Sleeper request is reported as "no account called X".
  Fix: use lookupSleeperUser (lib/sleeper.ts:282); "failed" returns "Sleeper
  did not answer, so nothing was saved. Try again in a minute." Rewrite the
  test that mocks null to not-found, covering found, not_found, failed.

- [FIXED] M2 MEDIUM correctness. lib/sleeper-handle/resolve.ts:82-91, 129-136;
  app/my-beacon/profile/page.tsx:101-103, sleeper-leagues/page.tsx:130-193,
  handle-gate.tsx:177.
  What: a failed preferences read says nothing is saved, hides disconnect, and
  own-team reports "no-account", denying a paying member.
  Fix: carry "failed" in both functions; pages and gate say it could not be
  read, own-team returns "failed". Test resolve.test.ts and both pages.

- [FIXED] M3 LOW copy. app/actions/sleeper-handle.ts:227,
  components/sleeper-handle/save-rules-copy.ts:24, 37, 50.
  What: the lock opens at an exact time but only a date is shown, so "change
  again on January 22" is said on January 22.
  Fix: date and time via formatEastern, or open at the start of the Eastern
  day. Update limit.test.ts and add the opening day case.

- [FIXED] M4 LOW correctness. supabase/migrations/
  0404_sleeper_account_limits.sql:137-227, save-rules-copy.ts:59.
  What: for 5 live accounts with a username but no id, disconnect then re-save
  of the same name counts as a change, against the dialog's promise. The
  promise is also false if another account saved it meanwhile.
  Fix: keep the last username in sleeper_account_limits, or backfill the 5 ids
  before launch; say "without using a change, unless another FF Beacon account
  has saved it."
  Database side: migration 0405, applied and verified by the lead.

- [FIXED] M5 LOW copy. components/cockpit/cockpit-leagues.tsx:179-182.
  What: the "could not confirm" state says the first save is free to someone
  already saved, hiding a lock date.
  Fix: pass loadSleeperSaveLimit and make limitSentence(null) true for saved
  users. Test cockpit-leagues.test.tsx.

- [FIXED] M6 LOW copy. lib/sleeper-handle/resolve.ts:391-404,
  lib/cockpit/member-leagues.ts:131, 194.
  What: an id backfill refused as "taken" reads as a failed lookup, "reload in
  a minute" forever, spending a Sleeper call each load.
  Fix: pass "taken" back and show the save form sentence and contact link. Test.
  Confidence: certain on path; no live row checked

- [FIXED] M7 LOW correctness. app/actions/sleeper-handle.ts:191-206.
  What: the typed text is stored, so a pasted numeric user id shows as the
  username.
  Fix: store sleeperUser.username when it passes normalizeSleeperHandle. Test.
  Confidence: likely

- [FIXED] M8 LOW copy. lib/sleeper-handle/admin-accounts.ts:17, 78-86,
  app/admin/system/accounts/sleeper-account-reset.tsx:39-40.
  What: a search capped at 20 says "20 accounts found".
  Fix: return a cut flag and say the first 20 are shown, narrow it. Test.

- [PART] M9 LOW correctness. migration 0404:96-203,
  lib/sleeper-handle/limit.test.ts.
  What: the save function has no behavior test (mocks and string checks only).
  Fix: a rolled-back transaction test: clear then other is a change, clear then
  same is not, locked inside 30 days, taken, backfill, admin clear.
  Left: the SQL test supabase/tests/security/sleeper_account_limits.test.sql is written but no report says it was run.

### Slice O: migrations and live database

- [FIXED] O1 MEDIUM safety. supabase/migrations/0403_game_plan_choices.sql:44,
  68-93; choices-store.ts:139 (writeChoices).
  What: any signed-in account can write game_plan_choices via REST, skipping
  membership, ownership and rate checks: unlimited rows and megabyte strings.
  No access to the Game Plan is gained.
  Fix: make writes server only (admin client, drop insert, update and delete
  policies and grants, keep select own, note the departure in the access
  matrix), or add roster_id range, no-null and length checks. Test that
  authenticated cannot insert.
  Database side: migration 0405, applied and verified by the lead.

- [FIXED] O2 LOW correctness. migration 0404 (save_sleeper_account,
  clear_sleeper_account).
  What: a username saved without an id, cleared and saved again, counts as a
  change (5 live accounts).
  Fix: when v_has_limit, v_id null and v_username empty, treat as no change, or
  backfill the 5 ids after deploy. Test.
  Database side: migration 0405, applied and verified by the lead.

- [FIXED] O3 LOW correctness. migration 0402:83-103
  (membership_subscriptions_block_live_delete).
  What: a canceled row whose Stripe cancel failed can be deleted with the auth
  user, so Stripe may still charge the card.
  Fix: also refuse a canceled row whose newest subscription_cancel_failed is
  after its newest subscription_canceled. Rolled-back SQL check.
  Confidence: likely
  Database side: migration 0405, applied and verified by the lead.

- [FIXED] O4 LOW correctness. migration 0402:107-111,
  lib/membership/notify.ts:68-116.
  What: a "sending" claim is never released, so a crash blocks that email for
  good.
  Fix: mark a "sending" row over about 15 minutes failed before claiming. Test
  old taken over, fresh not.

- [FIXED] O5 LOW correctness. migration 0401 (grant_membership_period),
  lib/membership/fulfill.ts:35-64, grants.ts (endPeriod).
  What: the function does not recheck the order under its lock, so a refund
  between read and grant leaves a refunded customer with access.
  Fix: select the order for update, require paid and matching user, else
  "not_paid". Test refund between read and RPC gives no period.
  Confidence: likely
  Database side: migration 0405, applied and verified by the lead.

- [FIXED] O6 LOW performance. migration 0398.
  What: membership_events is filtered by order_id and subscription_id with no
  index, nor membership_periods.subscription_id.
  Fix: partial indexes where not null on those three.
  Database side: migration 0405, applied and verified by the lead.

- [FIXED] O7 LOW safety. Live grants on coupons, payment_webhook_events,
  league_blueprint_cache; also orders, products, order_events.
  What: anon and authenticated keep default grants on internal tables, and
  write grants on orders, products and order_events; only row level security
  blocks them.
  Fix: check no session-client code depends on them, then revoke all on the
  internal tables and writes on the other three.
  Database side: migration 0405, applied and verified by the lead.

- [FIXED] O8 LOW performance. migration 0398
  (membership_periods_select_own, membership_subscriptions_select_own).
  What: bare auth.uid() in both policies.
  Fix: recreate with (select auth.uid()).
  Database side: migration 0405, applied and verified by the lead.

- Note (O): 0403 and 0404 cannot be run twice (no drop policy if exists). The
  order_admin_snapshots backfill is still to run after deploy, before the
  paywall date.

### Slice N: tool pages, emails, Terms and Privacy

From reading the code only; line numbers are from HEAD 532e1ab1.

- [FIXED] N1 MEDIUM copy. components/free-agent-finder-panel.tsx:214-229, 289,
  810-821 (also 652-662, 698, ReportSummary, the 127 error).
  What: the finder can act for a looked up username, but these parts still say
  "your" leagues and rosters and say to press Sync all, which only syncs the
  reader's own saved account, so it is a dead end.
  Fix: pass the looked up username into those parts, name their leagues, and
  point to /tools/league-pulse?username= in place of Sync all. Test that a
  looked up render has no "Sync all" and no "your leagues".

- [FIXED] N2 MEDIUM accessibility. app/tools/free-agent-finder/page.tsx:283-323,
  finder-handle-gate.tsx (FinderLookupForm).
  What: a lookup is a full page load to ?username=; focus does not move to the
  result or error, the title does not change, and a role="alert" in the first
  HTML is not reliably announced.
  Fix: focus the search heading or error after a requested lookup, as League
  Pulse does with ScrollToResults. Test both targets.
  Confidence: likely (needs a screen reader check)

- [FIXED] N3 MEDIUM accessibility. components/sleeper-handle/
  sleeper-username-form.tsx:95; app/tools/who-should-i-start/
  league-panel.tsx:424 and 393-402.
  What: the submit button is natively disabled during a lookup, so focus drops
  to the body (FAAB, finder, trade import, Breakdown). The Breakdown username
  input also has no aria-invalid or aria-describedby link to its error.
  Fix: use aria-disabled with a guard in the submit handler and link the
  error. Test the button never gets the disabled attribute while busy.
  Confidence: likely

- [FIXED] N4 HIGH accessibility. app/tools/trade-calculator/
  sleeper-import-panel.tsx:334-348 (loadLeagueTrades), 593-706.
  What: the "Loading trades" status and the trades error render only when
  loadedLeagueId is set, which happens only on success, so a failed or first
  load shows and announces nothing. The bug predates this build.
  Fix: render the loading status and error outside the loadedLeagueId block.
  Test that a listLeagueTrades failure shows its sentence in a role="alert".

- [FIXED] N5 MEDIUM safety. app/tools/trade-calculator/
  import-actions.ts:378-386 and 514-524.
  What: listLeagueTrades and importAndAnalyze take lookupUserId from the
  browser and call userOwnsLeague (a Sleeper request) before claimImportSlot,
  and a refusal spends no slot, so the calls are never limited.
  Fix: claim the slot after validation and the session check, before
  userOwnsLeague, in both. Test that a refused claim means no Sleeper read.
  The saved path of listImportLeagues is also unmetered (older than build).

- [FIXED] N6 MEDIUM correctness. app/tools/faab/league-panel.tsx:479-491 and
  584-588 (autoRanRef).
  What: the auto-run is skipped once any lookup has run, so after looking up
  another name and then saving your own, the card names you while the leagues
  and bids shown are still the other account's.
  Fix: on a save, run the saved lookup unless the names match. Test lookup of
  one name, save of another, list belongs to the saved one.
  Confidence: likely

- [PART] N7 MEDIUM copy. app/tools/faab/league-panel.tsx and
  app/tools/who-should-i-start/league-panel.tsx (SleeperHandleGate).
  What: neither passes `showing` to the gate, so after a lookup the card names
  the saved account beside "Your league" labels for the other account, with no
  way back to the reader's own leagues.
  Fix: pass showing={{ username, what: "leagues" }}, reword labels for a looked
  up account and add "Show my own leagues". Test the labels after a lookup.
  Left: the On The Clock draft room wording for a looked-up team; waits for the owner's decision.

- [FIXED] N8 LOW correctness. app/tools/faab/league-panel.tsx:351-359
  (ownLeagues).
  What: a typed lookup counts as the reader's own, so "Use this league" puts a
  rival's league in the "Working in" bar until the next load.
  Fix: announce only when the acting username equals the saved one. Test with a
  typed lookup.
  Confidence: likely

- [FIXED] N9 LOW correctness. app/tools/trade-calculator/
  sleeper-import-panel.tsx (loadLeagueTrades, selectLeague, showOwnLeagues,
  pickTrade, focusPickerRef at 207).
  What: a running trade load is not discarded when the reader switches league
  or list, pickTrade sends leagueId instead of loadedLeagueId, and a failed
  own-list load places focus nowhere.
  Fix: ignore a response whose request is no longer current and send
  loadedLeagueId. Test a late response.
  Confidence: likely

- [FIXED] N10 LOW correctness. app/tools/trade-calculator/
  sleeper-import-panel.tsx (lookUp, loadLeagues); app/tools/faab/
  league-panel.tsx (performLookup).
  What: server action calls inside the transition have no try/catch, so a
  dropped connection hits the error boundary and loses the tool and any trade
  in progress.
  Fix: catch and show the "could not reach" sentence. Test a rejected action.
  Confidence: likely

- [FIXED] N11 MEDIUM correctness. app/tools/league-pulse/page.tsx:139-152
  (older than this build); app/tools/free-agent-finder/page.tsx:180-208.
  What: a Sleeper failure reads as "not found" or no leagues, ?username= has no
  per-visitor limit (League Pulse even signed out), and the season from the
  address goes unvalidated into the Sleeper path.
  Fix: use lookupSleeperUser and getSleeperLeaguesOrNull, accept a four digit
  season only, validate the name, then claim a rate limit slot. Test failed vs
  not found and a bad season.

- [FIXED] N12 LOW copy. components/sleeper-handle/identity-card.tsx;
  app/tools/free-agent-finder/page.tsx:292;
  app/tools/league-pulse/page.tsx:463-470.
  What: a typed lookup says "from this link", the finder's "try again" link
  drops the looked up username, and a signed in reader with nothing saved is
  told to sign in.
  Fix: say "Showing @name", keep ?username= in the retry link and show the sign
  in hint to guests only. Test each.

- [FIXED] N13 HIGH copy. lib/commerce/order-emails.ts:228-273
  (buildMembershipReceipt).
  What: card and renewal receipts say it renews, with date and amount, but not
  how to cancel, and the button goes to the order page. Monthly members get no
  reminder, so no email ever says how to stop.
  Fix: when the order renews, add "To cancel, open your membership page in My
  Beacon" with the /my-beacon/membership link in HTML and text. Test both, and
  that a one-time payment omits it.

- [FIXED] N14 MEDIUM copy. lib/email/membership-emails.ts:40-42
  (buildPaymentFailedEmail); lib/membership/renewals.ts:684-691.
  What: with a null access date (no valid period) the email says "Your access
  continues for a few more days."
  Fix: say "You do not have Beacon Plus access right now." when the date is
  null, and consider naming the declined amount. Test it.
  Confidence: likely

- [FIXED] N15 MEDIUM copy. lib/membership/maintenance.ts:438-499
  (renewalReminders); lib/membership/stripe.ts:629-637 (changeRenewalPlan).
  What: a move to a smaller plan stores the new plan at once, so a yearly to
  monthly member gets no reminder though the Terms promise one, and yearly to
  season is told a season pass "renews".
  Fix: also select renewals with a scheduled change and word it as the change
  (what ends, what starts, when, how much). Test both cases.
  Confidence: likely

- [FIXED] N16 LOW copy. lib/membership/maintenance.ts (expiryReminders);
  lib/commerce/order-emails.ts.
  What: a season pass ends January 31 and renews August 1, but a member with a
  live renewal gets no expiry email and the receipt does not state the gap.
  Fix: add "Your access ends January 31. It starts again August 1 when the pass
  renews." to the season receipt and reminder, dates built from the period and
  settings. Test it.
  Confidence: likely

- [PART] N17 LOW copy. lib/commerce/order-emails.ts:148;
  components/membership/locked-game-plan.tsx:122; app/terms/page.tsx:472, 492,
  496; app/about, app/contact.
  What: "24 hours", "7 days" and "February 1, 2027" are fixed words though
  admin can change the hours, grace days and start date.
  Fix: pass settings.manualActivationHours into the email and locked page; in
  the Terms read the settings or use wording true for any value. Test the email
  with 48.
  Left: the fixed hours, grace days and start date in app/terms/page.tsx (with the Terms text, T6).

Terms statements that are false or incomplete (T1 to T8), app/terms/page.tsx,
HIGH as a group:

- [OPEN] T1 line 368 (and metadata, 98-101): "Free to use and is funded
  personally" and section 9 being only donations are false once memberships
  sell.
- [OPEN] T2 "Nothing more is charged" after canceling is not always true: a
  kept monthly canceled alone leaves the season pass to charge, and a charge
  already processing can still go through (likely).
- [OPEN] T3 Purchases (428-429 and nearby) is written for reviews only ("one
  time", "the review and your receipt live there", seven day unpaid close,
  which is set in admin).
- [OPEN] T4 "All sales are final except where the law requires" conflicts with
  "We consider refund requests case by case" on the page and in emails.
- [OPEN] T5 season pass: access ends January 31, next charge August 1; the gap
  is not stated.
- [OPEN] T6 fixed numbers for confirmation hours, grace days and start date
  (see N17).
- [OPEN] T7 section 7 (340-346): "disconnect at any time by clearing" omits
  that Beacon Plus stops with no saved account and the 30 day limit is not
  reset.
- [OPEN] T8 section 12: deletion mentions preferences and voting history only,
  not a membership, a live renewal or payment records kept.

Terms points to add (1 to 17):

- [OPEN] 1. Full Game Plan only for teams owned by the member's own saved
  Sleeper account, from the paywall date.
- [OPEN] 2. A member shares a picture of their own team only; the link rechecks
  membership and ownership when opened, so it can stop working.
- [OPEN] 3. The saved Sleeper account must be the member's own; one Sleeper
  account per FF Beacon account and the reverse.
- [OPEN] 4. First save free, then one change, then once every 30 days;
  disconnecting does not reset this; contact us for a mistake.
- [OPEN] 5. Looking up any username stays free, never changes the saved account
  and carries no Plus benefits; benefits follow the saved account.
- [OPEN] 6. Season dates, the gap between seasons, the lower part-season price.
- [OPEN] 7. A bigger plan is bought at checkout with credit for unused time and
  ends the smaller renewal; a smaller plan starts at the next renewal.
- [OPEN] 8. Buying a season pass ahead while monthly: end monthly with the
  current month or run it to the season, and what the last charge covers.
- [OPEN] 9. Two renewals can exist at once, canceled separately or together.
- [OPEN] 10. Renewal is at the price agreed at purchase; how a price change
  would be announced.
- [OPEN] 11. The card is saved by Stripe and charged automatically; PayPal and
  Venmo are one payment and never renew.
- [OPEN] 12. Season and yearly members get a renewal reminder; monthly none.
- [OPEN] 13. Included team review: one use, tied to the account, expires, not
  included when a code makes the membership free.
- [OPEN] 14. A season pass payment too late for its season moves to the next.
- [OPEN] 15. What a refund or payment dispute does to access.
- [OPEN] 16. What suspension does to a paid membership; a suspended account can
  still cancel its renewal.
- [OPEN] 17. Account deletion: whether the renewal is canceled for the person
  or must be canceled first. Check what the delete path does in Stripe before
  writing this.

Privacy statements that are false or incomplete (P1 to P8),
app/privacy/page.tsx, MEDIUM as a group:

- [OPEN] P1 line 425: "Paying for the service without a paywall" is false once
  the paywall starts.
- [OPEN] P2 lines 143 and 463: Stripe is described for donations only; it also
  handles purchases, memberships and renewals. Rename any "Donations" heading
  covering purchases.
- [OPEN] P3 "We do not store any payment instrument" is true of our database,
  but Stripe now saves a member's card for renewals. Say so.
- [OPEN] P4 lines 346-357: Google Analytics action list omits review checkout
  started and order paid (tier, method, amount), review offer views, Long Shot
  and FAAB events.
- [OPEN] P5 Resend omits receipts, renewal reminders, declined payment and
  membership ended emails.
- [OPEN] P6 section 2 gives no legal basis for purchases and memberships.
- [OPEN] P7 retention covers orders, not memberships, renewals, access periods
  or membership history.
- [OPEN] P8 preferences list has the Sleeper username but not the Sleeper id,
  display name, avatar or Game Plan choices.

Privacy points to add (1 to 9):

- [OPEN] 1. Membership records: plan, status, renewal date and amount, access
  periods, codes used, history of changes and emails sent.
- [OPEN] 2. The stored Stripe customer and subscription ids; we send Stripe the
  email and our account id to create the customer.
- [OPEN] 3. Refund and dispute records.
- [OPEN] 4. Game Plan choices (players and picks never to trade, players not
  wanted, teams not to deal with, direction, positions wanted) and the personal
  advice stored from them.
- [OPEN] 5. The Game Plan copy saved with a review order, admin readable only.
- [OPEN] 6. The last saved Sleeper account and when it changed, kept after
  clearing to enforce limits, and any admin reset record; deleted with the
  account.
- [OPEN] 7. Signed share links: anyone with a working link can see the picture.
- [OPEN] 8. Retention and what remains after deletion: per migration 0398,
  renewal, access period and Stripe customer rows are deleted, history rows
  stay without the user id, and Stripe keeps its own customer record.
- [OPEN] 9. Unsure, outside this build: whether the hashed address and usage
  counts in lib/account-tracking are described well enough.

Slice N, not checked by the reviewer:

- The Google Analytics property setting that strips usernames from page
  addresses (nothing in code does it; the finder's ?username= depends on it).
- The account deletion path and what it does to a live renewal at Stripe.
- N2, N3 and N4 need confirming in a browser.

### Same problem reported by more than one reviewer

- B5 and N14: the declined card email promises days the member does not have.
- B1 and F15: membership page reads an ungranted orders column.
- C5 and E1: card wording of the monthly choice survives a payment switch.
- C4 and D3: a failed or interrupted revoke after a refund is never retried.
- B4 and D8: Stripe "unpaid" stored as canceled but not canceled at Stripe.
- C6 and O5: the grant function does not recheck that the order is paid.
- D13 and O4: a "sending" email claim is never released.
- D15 and O7: default table grants on payment_webhook_events.
- K9 and O1: game_plan_choices accepts junk written straight to the API.
- K6 and a note in slice L: reset deletes passes before writing choices.
- M4 and O2: clearing a username saved without an id counts as a change.
- M2, K2 and J1: a failed read is treated as "not a member" or "no account"
  (same root cause in access.ts and sleeper-handle/resolve.ts; I3 also).
- I3 and J6: grace days are left out of isMember.
- E8 and F7: draftMembership repeats the same reads per plan.
- G7 and H1: scheduledEnd is ignored (admin list, analytics).

### Owner decisions raised by reviewers

- C1: whether monthly bought while holding a coming season pass should end at
  the season, be sold as one payment, or be refused.
- C2: confirm a refunded upgrade should give back the old plan's unused review
  code even after that period ended.
- Slice C, not counted: should a season pass moved to yearly be credited in
  full when its included Basic Review was already used (worth 4.95)?
- Slice D: should an open chargeback stop the renewal (today it does not, and
  the admin is emailed)?
- G1: whether the paywall date may be moved after memberships are sold.
- G2: whether an admin may turn a canceled renewal back on at all.
- H1: whether a season renewal waiting to be set up counts as recurring money.
- H4: whether free coupon memberships count as payments and new members.
- I1: whether members should be able to buy from the /plus page at all.
- I8: whether /plus should be listed before sales open.
- J3: whether an old locked page grade is rebuilt or shown with its date.
- L15: whether the direction choice should save on each arrow press.

### To try in the Stripe test run before changing code

- A7: trial_end more than two years ahead, on create and on update.
- A8: a Checkout Session with exactly the 30 minute expiry.
- B3: monthly still trialing, season starts inside the first paid period.
- F2 (worth one run): kept monthly, last part month declined, check status
  past_due with cancel_at_period_end true.
- Settings to read, not a code trial: what Stripe does after all retries fail
  (B4, D8).

### Session 4 status after the fix passes (2026-12-23)

- FIXED: 157. PART: 7. NOT REAL: 0. OPEN: 46.
- PART: C4, D6, I2, K8, M9, N7, N17.
- OPEN findings: A7, B3, C1, C2.
- OPEN Terms and Privacy items: T1 to T8, Terms points 1 to 17, P1 to P8, Privacy points 1 to 9.
