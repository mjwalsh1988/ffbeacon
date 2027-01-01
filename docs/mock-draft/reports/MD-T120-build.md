# MD-T120 build report: migrations 0471 to 0474 applied, types regenerated

All four saved migrations are live, every rolled-back test passed, the hand typed
stand-ins are gone and account deletion now leaves mock draft rooms. Nothing was
committed, scheduled or switched on, and no room row exists.

## Applied to the live database

0470 (player_injury_reports) was already in. In this order:

- 0471, as mock_draft_undo_order (20261231204355)
- 0472, as mock_draft_function_fixes (20261231204548)
- 0473, as mock_draft_results (20261231204710)
- 0474, as mock_draft_chat (20261231204735)

The bodies of all 13 functions in 0471, 0472 and 0474 were compared with the files by
hash after applying: all the same. The four new check constraints read back as written.

## Rolled-back tests

- Original 133 row test, after 0472 and before 0473 and 0474: TOTAL 133 FAILED 0
- New 133 row test, after 0474: TOTAL 133 FAILED 0
- 43 row chat test, after 0474: TOTAL 43 FAILED 0
- 0473 check (MD-T059-062-fix.md, item 4): a lobby room cannot take results, and anon and
  authenticated cannot read or write the column
- One extra call, written for this task: settings from 12 teams to 10 and back with two
  people seated, a start with rookie picks on for matching and for changed settings, and
  the database side of leaving rooms followed by deleting the account. All as intended.

Counted afterwards: 0 rooms, picks, pools, mutes, test accounts and live events.

## Policies and grants

- Each of the 11 mock_draft tables has its one policy, {table}_service_role_all, and row
  level security on. realtime.messages has mock_draft_messages_select for authenticated.
- Nothing is open to public or anon. authenticated can run only mock_draft_topic_open.
- mock_draft_edit_lobby and mock_draft_set_mute (new): service_role only.
  mock_draft_int_last_pick (new) is an internal helper that not even service_role may run,
  as 0471 intends.
- The run list expected 16 service_role rows after 0474. The query gives 21: the 16, plus
  five trigger functions from earlier migrations (four named forget, and the counters
  guard). Triggers cannot be called directly, so nothing needs changing.

## Morning run list (MD-T038-039-fix.md)

- Done: steps 1, 2, 3, 4 and 7.
- Not done: step 5 (lock proof, needs two open connections and saved rows), step 6 (race
  check, left to the lead), step 8 (needs the room page and a signed-in browser).

## The 13 morning checks (MD-T041-042-review.md)

- Done: 1, and 4 in SQL with rookie picks on and off.
- Database side passed rolled back, the rest needs a real room:
  - 2: 12 teams to 10 and back. Not the full draft, the start time or the pool size.
  - 8: the last pick number after a change and an undo. Not readRoom against the event.
  - 9: time runs out with Wait, and the owner picks for an empty team. Not the reload.
  - 11: leave, hand over, close, then the deletion: no seat, owner or name left. This was
    direct SQL, not leaveAllRooms itself, and rate_limit_hits was not looked at.
  - 12: automatic pause and close with idleSeconds. Not the copied boards.
- Need a real room or the running app: 3, 5, 6, 7, 10.
- 13: the worker and cleanup job are still off. There are no test rows to delete.

## Code

- lib/database.types.ts: regenerated and formatted. The only differences are what 0471 to
  0474 add.
- Deleted lib/mock-draft/server/pending-types.ts. results.ts, chat.ts, cleanup.ts,
  finish-room.ts and moderation.ts use the generated types.
- One cast stays, in chat.ts: a mute by key sends a null message id, and generated types
  never say an argument may be null. It has a comment.
- lib/account-deletion/delete-account.ts: the "mock draft rooms" step, after clearUnlinked
  and before "orders changed during the deletion", with a line in the header.
- lib/account-deletion/delete-account.test.ts: two tests. It runs once and before the
  account goes. A failure keeps the account, names the step, and a second run finishes.

## Checks

- npx tsc --noEmit -p .: clean
- npx eslint on lib/mock-draft/server and lib/account-deletion: clean
- npx vitest run on lib/mock-draft, app/api/mock-draft, app/admin/mock-draft, the mock
  draft cron routes, lib/account-deletion, the accounts admin page and the guard, naming,
  migration and suspension tests: 75 files, 1,643 passed, 8 skipped, 0 failed

## Left for the lead

- The lock proof, the race check, the cron schedules, the feature switch and the commit.
- app/privacy/page.tsx still says nothing about mock drafts. The delete-account.ts header
  says the privacy and terms pages follow that file, so that copy should ship with it.
