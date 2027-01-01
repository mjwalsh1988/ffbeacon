# Mock draft proofs: lock races and database size

Run 2027-01-01 against project cilvpyivysjxpxbudkfa.

## Task 1: two-connection lock proof

Result: PASS for all three races.

### The project script, scripts/mock-draft-race-check.ts

Not changed. The current mock_draft_commit_pick signature still matches its
call (the newer entry fields adp, adpAsOf and age are optional).

Run: npx tsx --env-file=.env.local scripts/mock-draft-race-check.ts

What it does:
1. Creates one live 2-team, 10-round room run by the computer.
2. For each of 20 picks, 8 separate database clients send a pick for the same
   turn at the same moment, each for a different player.
3. Passes a pick only if exactly one answer is "ok" and the other seven are
   "pick_moved" ("room_complete" on the last pick).
4. Then checks 20 picks saved, no gap in pick number or sequence, room
   complete, sequence 20, version 21.

How it can fail: without the room lock, two calls would both pass the
pick-number check and the loser would hit a unique key. That answers
"error: ...", not "pick_moved", so the pick is marked FAILED. It also fails if
no two calls overlapped. No lock was actually removed to show this.

Output summary:
- Picks 1 to 19: "1 ok, 7 pick_moved". Pick 20: "1 ok, 7 room_complete".
- Longest overlap per pick 60 to 108 ms.
- "20 of 20 picks were contested."
- "20 of 20 picks saved."
- "Room is complete, sequence 20, version 21."
- "PASSED"

### The other two races (a separate temporary script)

The project script only races picks for one turn. It does not test the same
player on two turns, or a pick against the clock. A temporary script
(session scratchpad, extra-races.mjs, not in the project) ran those with two
connections, 10 rounds each, 30 picks in a second room. Every round had calls
overlapping by 55 to 112 ms.

- Same player, turns N and N+1 sent together: 10 of 10 gave one pick and one
  refusal. Refusal was player_taken 7 times (the second call waited behind the
  first) and pick_moved 3 times (it got in first).
- Same player, same turn: 10 of 10 gave one "ok" and one "pick_moved".
- Clock autopick against another pick, same turn: 10 of 10 gave exactly one
  pick. The autopick won 2, the other pick won 8. The loser was pick_moved 9
  times and room_complete on the last pick.
- End state: 30 picks, 30 different players, complete, sequence 30,
  version 31. PASSED.

Limit: the clock side was sent as advance.ts sends it (computer, not forced,
no actor). The other side was a stand-in (computer, forced), not a signed-in
member's pick, because that would mean putting a real account in a seat. The
room lock and pick-number check run before any check of who is picking. The
"timer" and "member" values of made_by were not raced.

### One session held open

This is the proof the script's header says it cannot give. One SQL session ran
"select ... for update" on the finished first room, slept 6 seconds and rolled
back. A second connection kept calling mock_draft_commit_pick on that room
(always refused, writes nothing). Six earlier calls took a median of 88 ms
(max 197 ms). The call made while the lock was held took 6,077 ms and then
answered room_complete. So commit_pick waits on the room row lock.

## Rooms left behind (delete with the owner present; not run)

Both are finished, have no owner and hold picks of real players in the table
that feeds the ADP.

Code kf7jyrtqoe ("Race check", 20 picks), printed by the project script:

```sql
delete from public.mock_draft_picks where room_id = '12efc728-320c-48f4-947d-f2db58953707';
delete from public.mock_draft_rooms where id = '12efc728-320c-48f4-947d-f2db58953707';
```

Code 4tyggcpn2d ("Race check 2", 30 picks), from the temporary script:

```sql
delete from public.mock_draft_picks where room_id = '3a82f96c-c605-4303-b9d1-73585b98700a';
delete from public.mock_draft_rooms where id = '3a82f96c-c605-4303-b9d1-73585b98700a';
```

Seats, events and the other child rows cascade from the room.

Side effect: both rooms are complete with no results and no pool. If the
cleanup job runs within 48 hours, its "check finished drafts" step will report
them as failed. Deleting them first avoids that.

## Task 2: database size (MD-T063, disk half)

### Tables now (test data)

Bytes. Total includes indexes and TOAST.

| Table | Rows | Table | Indexes | Total |
|---|---|---|---|---|
| mock_draft_picks | 2,176 | 1,204,224 | 565,248 | 1,810,432 |
| mock_draft_rooms | 24 | 147,456 | 114,688 | 393,216 |
| mock_draft_seats | 264 | 32,768 | 90,112 | 163,840 |
| mock_draft_member_views | 21 | 8,192 | 65,536 | 114,688 |
| mock_draft_messages | 6 | 8,192 | 65,536 | 114,688 |
| mock_draft_room_events | 80 | 16,384 | 49,152 | 98,304 |
| mock_draft_message_reports | 0 | 8,192 | 81,920 | 98,304 |
| mock_draft_shares | 0 | 8,192 | 65,536 | 81,920 |
| mock_draft_mutes | 0 | 8,192 | 49,152 | 57,344 |
| mock_draft_room_pools | 0 | 8,192 | 16,384 | 57,344 |
| mock_draft_public_boards | 0 | 8,192 | 32,768 | 49,152 |
| mock_draft_settings | 1 | 8,192 | 32,768 | 49,152 |
| mock_draft_removals | 0 | 8,192 | 32,768 | 40,960 |

All together about 3.1 MB. 11 rooms are complete (9 browser-test rooms and the
2 race rooms). The browser test was still running, so counts move.

### What is deleted and when (cleanup.ts and the stored settings)

- A room with no picks, unused 24 hours: removed.
- An idle lobby is closed after 24 hours, a paused room after 72.
- Chat: deleted 30 days after the room finishes or closes.
- Pool: deleted when the draft finishes (the daily job catches misses).
- A room with a pick is never removed, and no pick is ever deleted. Seats,
  events, member views and results stay for good.

So storage grows with every drafted room, without limit.

### Average per finished room (12 teams, 20 rounds, 240 picks)

- Pool: 0 after finish. While a room is unfinished about 108 KB stored (from
  design-spec-3.md; there were no pool rows to measure).
- Picks: row 153 bytes. About 81 KB lean (rows plus about 180 bytes of index
  each), about 200 KB at today's allocated rate (832 bytes a pick, which
  includes empty space left by deleted test rooms).
- Results: 3.8 to 5.9 KB stored, about 5 KB average (16 to 22 KB as text).
- Room row without results: 1.5 KB.
- Seats, events, member views: about 6 KB (estimate from row sizes of 88, 124
  and 163 bytes plus indexes).
- Chat: 164 bytes a line, about 290 with indexes. Almost none in the test
  rooms. 200 lines would be about 60 KB, gone after 30 days.

Total per finished room: about 95 KB lean, about 215 KB high, before chat.

### Estimate

| Finished rooms | Lean | High |
|---|---|---|
| 1,000 | 95 MB | 215 MB |
| 10,000 | 0.95 GB | 2.15 GB |

Add up to about 60 KB for each busy room finished in the last 30 days. Bigger
leagues or more rounds scale the picks part in a straight line (16 teams by 30
rounds is twice the picks). realtime.messages (72 hours of live events) is not
included and was not measured. Bundle size was not measured.

### Disk limit context

The database is 9.76 GB today. The memory note of 2026-12-01 gives a 12 GB
disk that autoscales to a 20 GB maximum, spend cap off, database then 8.6 GB.
That is about 1.1 GB of growth in a month, faster than the note's estimate of
70 to 100 MB a week. The current disk size was not checked. 10,000 rooms
would be 5 to 11 percent of the 20 GB maximum.
