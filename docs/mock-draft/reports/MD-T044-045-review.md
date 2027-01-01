MD-T044 and MD-T045 review: the mock draft worker and cleanup jobs

Findings: 0 high, 5 medium, 7 low. No path was found that deletes a pick, or a room
that has a pick. The proof the brief asked for is at the end.

Method: code reading, one read-only query on the live database (function source,
foreign keys, stored settings, room count, which is 0), and the checks listed last.
Neither job was run against a real room.

MEDIUM

M1. A lobby with people in it can be deleted.
- Where: lib/mock-draft/server/cleanup.ts, removeUnusedRooms, lines 78 to 101.
- The builder is right. mock_draft_heartbeat, both the live one and the one in 0472,
  updates last_seen_at on the seat and the member view and never touches
  mock_draft_rooms. The heartbeat service adds nothing. A first visit (enterRoom) and
  queue or list changes do not move last_activity_at either. The delete looks only at
  last_activity_at.
- Failure: an owner makes a room on Sunday for a Monday night draft. Everyone sits down
  within an hour and nobody chats or changes anything. 24 hours later the job deletes
  the room, the seats and the queues while the pages are open.
- The close rule does not have this problem after 0472, because the function checks
  last_seen_at under the lock.
- Fix, in code, no SQL needed. In the chunk loop, before the delete:

      const seen = await fetchAllRows<{ room_id: string }>("mock draft recent visitors", (from, to) =>
        run.admin
          .from("mock_draft_member_views")
          .select("room_id")
          .in("room_id", ids)
          .gte("last_seen_at", cutoff)
          .order("room_id", { ascending: true })
          .order("member_id", { ascending: true })
          .range(from, to),
      );
      const visited = new Set(seen.map((view) => view.room_id));
      const unused = ids.filter((id) => !visited.has(id));
      if (unused.length === 0) continue;

  Then delete with .in("id", unused) and keep every other condition. A failed read
  throws, so that step stops and nothing is deleted. Do not make the heartbeat write
  last_activity_at: that would lock the room row every 30 seconds per person.
- What is left: someone who arrives between this read and the delete, after 24 silent
  hours, gets a closed room. That is a gap of milliseconds and needs no function.
- Tests: a lobby idle 25 hours with a view seen 1 minute ago stays. One seen 25 hours
  ago goes. A failed views read deletes no room and is in failedSteps. The test
  database needs gte and a mock_draft_member_views table.
- Also correct the header, rule 1: "unused" means no change and nobody seen.

M2. A stored time that cannot be used silently becomes the default, and rows are deleted by it.
- Where: app/api/cron/mock-draft-cleanup/route.ts, lines 38 to 40.
- readMockDraftSettingsForEdit answers ok true with invalid true when a stored value is
  out of range or the wrong type, and puts the default in its place. The route ignores
  invalid. Its own comment says the defaults could be shorter than what the admin set.
- Failure: chat days is 365. A later release lowers the allowed maximum to 180. The next
  run uses 30 and deletes 11 months of chat for good.
- Fix: directly after the ok check add
      if (read.invalid) throw new Error("A stored mock draft setting could not be used, so nothing was cleaned up.");
  It also stops for an unrelated bad value, such as a computer weight. That is the safe
  side, and the failed run tells the owner. A key that is only missing is not invalid,
  so today's live row, which has no pausedRoomHours, still gives 72. Test both.

M3. A room that is busy is dropped until the next minute.
- Where: app/api/cron/mock-draft-advance/route.ts, line 122.
- After a pick, a route holds the lease for up to 20 seconds of waiting. If the worker
  arrives then, it gets busy and does not look again in that run.
- Failure: the last person picks at 12:00:01 and closes the page. The worker gets busy
  at 12:00:02. The route's work ends at 12:00:21. The next computer pick waits for the
  12:01 run.
- Fix:
      else if (result.outcome === "busy") {
        counts.busy += 1;
        again(Date.now() + BUSY_RETRY_MS);
      }
  with BUSY_RETRY_MS = 5_000. The queue already stops at stopAt. Test: busy, then
  waiting, gives two calls 5 seconds apart.

M4. The worker leaves a gap of 15 seconds or more in every minute.
- Where: the same route, lines 12 and 17.
- Plan 8.3 says an empty room keeps moving within a few seconds of schedule, because the
  worker wakes itself. This one works for 45 seconds and then stops. The builder
  reported it.
- How late, with no browser open: about 1 second inside a run, about 16 seconds for a
  deadline that falls after second 44, and more when the scheduler starts a run late
  within its minute. A skipped run adds 60 seconds. M3 can add most of a minute.
- An unattended draft at 3 seconds a pick gets about 15 picks a minute, so 300 computer
  picks take about 20 minutes.
- Fix, simpler than a self wake: RUN_BUDGET_MS = 58_000 and maxDuration = 120. Runs then
  meet end to end. An overlap of a few seconds is safe, because each room has a lease
  and the commit checks the pick number and the deadline under its lock. It needs M3
  first, or the overlap creates busy rooms that are dropped. Update the 45 second
  figures in the tests.

M5. The browser tick is required, and MD-T052 has to be built for it.
- With the worker alone, a pick can be 16 to 75 seconds late, so a room with people in
  it would not feel live.
- MD-T052 must:
  1. Work out zero from deadlineAt and the server time offset, never the device clock.
  2. At zero, POST to tick from every open page, watchers and non-owners included, after
     a random wait of 0 to 500 ms so 16 pages do not land together.
  3. While the deadline is still past, tick again every 2 to 3 seconds on busy, more or
     failed. Stop when an event or a state read brings a new deadline.
  4. On 429, wait at least 10 seconds. The limits are 60 a minute for each member and
     900 for each room.
  5. Tick at once when a hidden tab comes back or the channel reconnects. Browsers slow
     timers in hidden tabs.
  6. Tick with computer picking off too. It clears the passed clock.
  7. Not tick with no deadline or in a room that is not live.
  8. Send the heartbeat every 30 seconds in hidden tabs too. After 2 minutes without one
     the worker stops honoring people's clocks.
- The routes already do their part: start, resume, the three pick routes, seat take,
  leave, open and autopick all pass tick. No route change is needed.

LOW

L1. Cleanup work other than closing has no time bound.
- Where: cleanup.ts, steps 1, 4 and 5, and the cleanup route.
- stopAt is read only in closeIdle. Closing may use 240 of the 300 seconds, and then the
  chat step reads every old line. A run killed by the platform leaves a row that says
  running. One statement can also delete the chat of 100 rooms under an 8 second
  database limit, and a chunk that times out is tried first again the next day.
- Fix: check Date.now() >= run.stopAt before each chunk in all three delete loops and
  count what is left. Use chunks of 20 rooms for the chat delete. Pass
  { timeoutMs: 285_000 } to recordCronRun. Nothing wrong is ever deleted by this.

L2. The chat comment is wrong.
- Where: cleanup.ts, line 158, "has its lines from before it too".
- mock_draft_post_message accepts lines in a complete room, so there can be newer ones.
  The delete also asks for created_at before the cutoff, so a late line stays until it
  is 30 days old itself. That behavior is right: the other way would delete a line sent
  minutes ago.
- Fix: say that in the comment and in header rule 4, and add a test: a room finished 31
  days ago with one line 40 days old and one 5 days old keeps the second.

L3. Rooms that cannot be closed use up the closes.
- Where: cleanup.ts, line 121. A not_due answer takes one of the 500, lobbies go first
  and the order is always by id, so the same rooms are first every day.
- Fix: order by last_activity_at, then id, and lower closesLeft only on ok or failed.
  stopAt still bounds the loop.

L4. Idle rooms can crowd out unattended ones.
- Where: the worker route, inOrder, lines 55 to 63. Among rooms with no passed deadline,
  the ones left alone longest go first. A live room with no timer where people are only
  thinking stays at the front every minute. It takes about 100 of them to matter.
- Fix: put cpu_autopick true before false in the second group. A room with computer
  picking off only needs its 30 minute check.

L5. A worker run that hangs leaves no trace.
- Where: the worker route, recordCronRun options. The quiet path writes no row at the
  start, so a killed run is invisible.
- Fix: add timeoutMs, 110_000 with M4 or 55_000 without it.

L6. Missing safety tests in cleanup.test.ts.
- Add: a failed rooms read deletes no room, no chat and no pool. A pool or a chat line
  whose room is not in the rooms read stays. A room that starts between the read and
  the delete stays, by changing the row after the first read.

L7. lib/site.test.ts fails on components/mock-draft/setup/lineup-stepper.tsx, lines 8 to 17.
- The guard refuses any "QB: quarterback" style map outside lib/site.ts. Exact fix:

      import { LINEUP_SLOT_LIMITS, type LineupSlotKey } from "@/lib/mock-draft/types";
      import { positionNounMap } from "@/lib/site";

      const SLOT_LABELS: Record<LineupSlotKey, string> = {
        ...positionNounMap(["QB", "RB", "WR", "TE", "K", "DEF"] as const, { heading: true }),
        FLEX: "Flex (RB, WR or TE)",
        SUPER_FLEX: "Superflex (QB, RB, WR or TE)",
      };

- The words stay the same: "Quarterback", "Kicker", "Team defense". So the stepper and
  setup form tests need no change. Do not pass short: the file says "Team defense" in
  full. No other mock draft component uses SLOT_LABELS, so export can go. Do not touch
  the test or its allow list.

RULES AND THE MORNING ENTRIES

- Both routes and cleanup.ts say in a header comment that they go through mock draft
  rooms, not leagues.
- vercel.json has no mock draft entry. Both registry entries have an empty schedule, so
  cron-health skips them and cron-schedule-sync.test.ts passes over them.
- The two entries the builder gives are right. Other jobs already run every minute, and
  20 11 * * * is a free slot. addedOn must be the UTC date of the deploy.
- In that change also remove the sentence in lib/cron-runs.ts, lines 138 and 139, that
  says the two mock draft jobs are not scheduled.
- Do not schedule either job before 0472 is applied. The live mock_draft_set_state
  ignores idleSeconds. The worker would pause every live room with computer picking off
  on its first look, with people in it, and cleanup could close a paused room someone
  had come back to.
- One run a day means the 24 and 72 hour times can take up to 24 hours longer. The plan
  says daily, so this is not a finding.

PROOF FOR DELETION

- Only four deletes exist: rooms, chat lines and pools in cleanup.ts, and pools through
  closeUnattended. None names mock_draft_picks.
- The room delete repeats pick_seq 0, the age, and lobby or closed in the statement
  itself. If a start or a pick holds the row, the delete waits and checks the new row.
- pick_seq cannot be stale: mock_draft_commit_pick inserts the pick and raises it in one
  transaction, and it is the only function that adds a pick. Nothing lowers it. A room
  rolled back to no picks keeps a number above 0 and is kept, which is safer than
  counting rows.
- If pick_seq were ever wrong, the database refuses the delete. Both foreign keys from
  picks, to the room and to the seat, are ON DELETE RESTRICT on the live database. The
  whole statement fails, seats and member views included.
- A failed page throws in fetchAllRows, so a partial list never reaches a delete. The
  chat and pool steps act only on rooms that were read and had ended. A missing room
  means keep. Complete and closed are final, so that answer cannot go out of date.
- Clocks: rooms use last_activity_at (see M1). Chat uses completed_at, then closed_at.
  Paused rooms use last_activity_at, which the pause itself sets, and last_seen_at under
  the lock after 0472.

WORKER POINTS THAT HOLD

- The secret check is verifyCronRequest, as on the other routes. The read is paged and
  ordered by id. A room that fails or throws is counted and the rest go on. With the
  feature off it reads the settings and stops. No actor id is passed on any path.

CHECKS

- npx tsc --noEmit -p . : no errors. The board-choices.ts line 90 error is gone.
- npx eslint on the two routes, cleanup.ts, their tests and lib/cron-runs.ts: clean.
- npx vitest run on the four paths in the brief: 36 passed, 1 failed, which is L7.
