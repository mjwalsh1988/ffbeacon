MD-T044 and MD-T045 build report: the mock draft worker and cleanup jobs

Built and tested, NOT SCHEDULED. vercel.json was not touched. No database access of any
kind, and no new migration.

Files created
- app/api/cron/mock-draft-advance/route.ts and route.test.ts
- app/api/cron/mock-draft-cleanup/route.ts and route.test.ts
- lib/mock-draft/server/cleanup.ts and cleanup.test.ts

File changed
- lib/cron-runs.ts: two job names, two entries with an empty schedule, and the comment
  that said no job was unscheduled.

Worker
- One paged read, ordered by id, of every live room that is not closed. Passed deadlines
  go first (oldest first), then the rooms left alone longest. All live rooms are read, not
  only those past a deadline, because plan 8.4 finishes an unattended draft before its
  clock runs out and a computer team can have no deadline. advanceRoom decides what is
  due, with finishUnattended true.
- With computer picking off it first calls pauseUnattended (30 minutes, plan 8.4). The
  database answers not_due while someone is there.
- Bounds: 100 rooms a run, 45 seconds (maxDuration 60), 5 rooms at once, 30 picks and
  8 seconds a call.
- Without waiting, a computer pick at 3 seconds speed would happen once a minute. So the
  run waits, holding no lease, for any deadline that falls inside its 45 seconds, then
  calls that room again. It does not wake itself, so there is a gap of up to about 15
  seconds between runs when no browser is open.
- A failed or thrown room is counted and the rest carry on. Any failure records the run
  as an error (failedSteps).
- Quiet: a run that changed nothing, including every run with the feature off, writes a
  row once an hour only. The hourly row for the off state says mock drafts are switched
  off. A settings read that fails is recorded as a failed run, not as off.

Cleanup rules, in this order
1. Remove rooms with pick_seq 0, in the lobby or closed, unused for
   retention.unusedRoomHours (24). The delete repeats every condition.
2. Close lobbies idle for limits.lobbyIdleHours (24). This only matters when an admin
   sets it shorter than rule 1.
3. Close paused rooms idle for retention.pausedRoomHours (72), with idleSeconds.
4. Delete chat lines retention.chatDays (30) after the room finished or closed.
5. Delete pool snapshots of complete or closed rooms.
- 500 closes a run, 240 seconds for closing. One rule failing does not stop the others.
- It runs with the feature off. It deletes nothing when the settings cannot be read.
- Rooms with a pick are never removed and no pick is deleted.

Decisions to check
- Chat: the brief says lines older than 30 days. Plan 21.2, migration 0461 and the admin
  setting say 30 days after the room finishes, so that is what was built.
- Closed rooms with no pick are removed too (plan 21.2: a room that never made a pick).
- A lobby heartbeat does not appear to move last_activity_at (read from 0472, not tested),
  so a lobby where people only sit for 24 hours with no change can be removed.

Checks
- npx vitest run app/api/cron lib guard.test naming.test: 969 files passed, 1 failed.
  The failure is lib/site.test.ts, "finds no second map from position codes to English
  nouns", on components/mock-draft/setup/lineup-stepper.tsx. Not my file.
- npx tsc --noEmit -p . : one error, lib/mock-draft/server/board-choices.ts line 90. Not
  my file.
- npx eslint on my files, 0 warnings.
- npm run build and the full gate were not run.

Waiting for the morning
- Apply migrations 0471 and 0472 first. Before 0472, idleSeconds is ignored, so an
  automatic pause or close is not checked under the lock.
- Then add to the crons list in vercel.json:
  { "path": "/api/cron/mock-draft-advance", "schedule": "* * * * *" }
  { "path": "/api/cron/mock-draft-cleanup", "schedule": "20 11 * * *" }
  (every minute is what the other workers use; 11:20 UTC is once a day)
- In the same change, in lib/cron-runs.ts, set schedule to the same two strings and add
  addedOn with that day's UTC date to both, or cron-health reports a job that has never
  run. lib/cron-schedule-sync.test.ts fails unless both files agree.
- No guard test requires these routes to be scheduled.
- Not checked: either job against a real database or a real room.
