# MD-T043 review: the room routes

No high findings. 3 medium, 11 low. Read from code, plus two read-only catalog
queries. Nothing was run against a live room.

## Medium

M1. Handing over a room spends another member's room allowance, and frees the giver's.
- Where: lib/mock-draft/server/room-controls.ts handOverRoom; create-room.ts
  readOpenRooms (counts by owner_id); mock_draft_int_hand_over in migration 0472.
  Nothing checks how many rooms the receiver has, or asks them.
- Case: Ann makes 3 rooms, Ben takes a team in each, Ann hands him all 3. Ben is
  refused every new room (too_many_rooms) until he closes Ann's. Ann is back at 0 and
  makes 3 more. With a second account as receiver, 3 open rooms per member is no cap:
  only the 20 rooms an hour limit is left.
- Fix: export readOpenRooms from create-room.ts. In handOverRoom, open the room once,
  find seats.find((s) => s.seat === seat)?.member_id, and when it is set and is not the
  caller, refuse if readOpenRooms(admin, memberId, most).length >= most, where most is
  caller.settings.limits.openRoomsPerMember. Use refuse("too_many_rooms", { message:
  "That person already has as many open rooms as one member may have." }) and do NOT
  pass openRooms: it holds their share codes. Claim the action slot before that read
  (setState claims it now, so pass a flag or do the claim in handOverRoom only once).
  Tests: refused at the limit, no openRooms in the answer, allowed under it. Two
  hand-overs at the same instant can still pass; closing that needs the count inside
  the database function and a migration.

M2. The heartbeat is the one write with no bound at all.
- Where: lib/mock-draft/server/member-view.ts heartbeat; limits.ts header; 0472
  mock_draft_heartbeat.
- Case: a signed-in member in any room loops POST /heartbeat. Every call updates a
  seat row and a view row, and no number stops it. The reason given ("counting it would
  cost as much as doing it") is about normal use, not a loop.
- Fix, no migration: add heartbeat: { bucket: "mock-draft-heartbeat", max: 30,
  windowSeconds: 60 } to ROOM_LIMITS (normal use is 2 a minute per tab) and claim it
  after the room checks and before callRoom. If the extra write per beat is not
  wanted, instead add "and (last_seen_at is null or last_seen_at < clock_timestamp()
  - interval '10 seconds')" to both updates in a new migration. The view update must
  then test for the row with a select, because "not found" there means not_in_room.

M3. A suspended member's bio and picture are still shown.
- Where: lib/mock-draft/server/member-card.ts readMemberCard and readMemberAvatar.
  Neither asks about the person on the card, only about the caller.
- Case: an admin suspends someone for an abusive bio or picture. They keep their seat,
  and everyone in the room can still open both.
- Fix: after findPerson, when memberId is not null, call isAccountSuspended(memberId,
  (task) => after(task)) from lib/account-tracking/suspension.ts (the same call as
  public-boards.ts). When true: the card returns the seat name and badge with
  avatarUrl, memberSince and bio null (a watcher gets scoutFallbackLabel(memberId) and
  no badge), and the avatar returns noPicture(). Add a test for each.
- A deleted account is handled: a seat with no member_id gives its stored name or
  "Former member" and nulls, and a 404 from the account read gives no join month.

## Low

L1. The Beacon Plus board rule is written twice. readBoardChoices in board-choices.ts
repeats refuseBoards in member-view.ts. Extraction, new file
lib/mock-draft/server/board-access.ts:

    import "server-only";
    import { readFeatureAccessForUser, type FeatureAnswer } from "@/lib/membership/access";
    import { hasPermissionForUser } from "@/lib/permissions/check";

    /** May this member use ranking boards in a mock draft (plan 12.19 and 21.3 item 4)? */
    export async function readBoardAccess(userId: string): Promise<FeatureAnswer> {
      const answer = await readFeatureAccessForUser(userId, "mock-draft-boards");
      if (answer === "yes") return "yes";
      return (await hasPermissionForUser(userId, "mock_draft.publish_board")) ? "yes" : answer;
    }

  In member-view.ts refuseBoards becomes:

    const answer = await readBoardAccess(userId);
    if (answer === "yes") return null;
    return refuse(answer === "unknown" ? "failed" : "boards_members_only");

  In board-choices.ts: const answer = await readBoardAccess(caller.userId); if (answer
  !== "yes") { the existing block }. Remove the two imports each file no longer needs
  and the comment that names the other copy.
  The rule itself is right: "unknown" never becomes "member" unless the permission is
  held. hasPermissionForUser answers false on a failed read, so staff without a
  membership may see the offer for that one request. That is the site's existing rule.

L2. seat/take tells a stranger that a finished drafters-only room exists.
- Where: access.ts openRoom, toTakeSeat.
- Case: POST /seat/take on a finished room with watch "seated" answers 409
  room_complete. A wrong code answers 404. Every other route answers 404 for both.
- Fix: replace toTakeSeat with (toTakeSeat && room.status !== "complete") in allowed.
  A live or paused room must keep answering, because the link lets someone take a
  computer's team.

L3. Leaving a team in a drafters-only room does not move the draft on.
- Where: route-kit.ts handleWrite tick, with [code]/seat/leave/route.ts.
- Case: watch is "seated", the member on the clock leaves. The after() call runs
  tickRoom as that member, who no longer has a team, so openRoom refuses drafters_only
  and the refusal is thrown away. The computer's pick waits for another browser or the
  worker.
- Fix: give tickRoom's options an ownChange flag that calls openRoom with
  { toTakeSeat: true }, and pass it only from handleWrite's after(). The /tick route
  must not pass it. Also log a "failed" answer there. Test with watch "seated".

L4. Costly reads run before any slot is claimed.
- Where: create-room.ts createRoom and editLobby (checkRoomInput reads the account,
  the name and the formats), member-view.ts setOrder (refuseBoards reads membership
  and roles before the board slot).
- Case: a loop of POST /api/mock-draft with { "teams": 11 } is refused every time and
  never counted, with an auth admin call each time.
- Fix: in createRoom claim claimSlot("action", userId) before checkRoomInput and keep
  createBurst and create where they are, so a typing mistake does not use the 5 second
  slot. In editLobby move the existing action claim above checkRoomInput. In setOrder
  claim before refuseBoards. The two small reads in openRoom before a claim are fine.

L5. The player list has the same allowance as small reads.
- Where: read-room.ts readRoomPool, claimSlot("read"), 120 a minute.
- Case: the pool is by far the largest answer (room-pool.ts puts it near 2 MB in
  memory), and one member may fetch it 120 times a minute.
- Fix: add pool: { bucket: "mock-draft-pool", max: 20, windowSeconds: 60 } and claim
  that. A browser needs it once per visit.

L6. The board picker read is under the wrong limit.
- Where: board-choices.ts, claimSlot("read").
- Case: one call lists every offered board and looks up each publisher's account, and
  may run 120 times a minute.
- Fix: add boards: { bucket: "mock-draft-boards", max: 20, windowSeconds: 60 }. Do not
  share "board" (10 a minute): opening the picker would use up the slots for choosing.

L7. The queue saves entry ids that are not in the room.
- Where: member-view.ts setQueue. At most 500 entries of 38 characters (route, service
  and database all check). Repeats are dropped, not refused. A badly formed id is
  refused. A well-formed id outside the pool is saved.
- Case: 500 made-up player ids are stored and sent back. No harm: choose-pick.ts
  filters by the pool, and the row is the member's own.
- Fix: when the room is live or paused, read readFrozenPool after the claim and refuse
  entry_not_in_room if any id is not in it. The lobby has no pool, so leave it as is
  there. Accepting this as it stands is also reasonable.

L8. The card's week count can disagree with its beat rate.
- Where: player-card.ts loadCard, projectedWeeks.
- Projections are read with exactly one source, the pool's, and it is in the cache key.
  The cutoff is not the pool's: the beat rate is frozen at the start of the draft, and
  the week count is read again from player_projection_accuracy as it is now.
- Case: a draft is paused over a nightly grading run. The card says "62% of 42
  projected weeks" when the 62% was measured over 41. MD-T066-068-fix.md asks for the
  same cutoff.
- Fix: add gradedWeeks: number | null to DrafterStats, set it in buildPlayerEntries
  from accuracy.weeksPlayed under the same condition as beatRate, and return
  entry.stats?.gradedWeeks ?? null as projectedWeeks. loadAccuracy, and
  pool.projectionSource in the card's cache key, then go from player-card.ts; add
  gradedWeeks to the key, or set projectedWeeks outside the cached part. Rooms started
  before the change read null, which the card already words.
- Nulls are shown in words, and the reads that can pass 1,000 rows are paged.

L9. A picture whose file is missing answers 503 and logs an error on every view.
- Where: member-card.ts readMemberAvatar, download error.
- Case: avatar_path names a file that has been removed. The member's card asks for it
  each time and gets "failed, try again".
- Fix: treat a storage error with status 404 (check status and statusCode, as number
  or text) as noPicture(). Keep throwing on the rest. Also set MAX_AVATAR_BYTES from
  the real limit: the bucket allows 524,288 bytes and png or webp, not 5 MB.

L10. The privacy tests prove less than their names say.
- app/api/mock-draft/routes.test.ts does walk nested values, but every service is
  mocked with the same harmless object, so it can never find a leak.
  snapshot-privacy.test.ts is the real check: it walks nested objects and arrays and
  searches the raw text for ids, but only for GET [code], and its seats have no email
  to leak.
- Case: a member id added under an allowed name, such as publisher.id in the boards
  answer or key in a view answer, passes routes.test.ts.
- Fix: in snapshot-privacy.test.ts run the real services behind GET pool, GET member,
  GET boards, POST order, POST view, POST queue and POST heartbeat, give the fake
  account an email and an avatar path, and assert the raw text has none of OWNER,
  MEMBER, WATCHER, the email or the path. cards.test.ts already does this for the
  owner's id on the card and board reads.
- By reading, no answer holds another member's id, email, queue, board or view.

L11. GET [code] joins, so the room page must not call readRoom while rendering.
- Not a fault in these routes. app/mock-draft/[code] is not built yet.
- Case: if the page calls readRoom in a server component, a router prefetch of a link
  to the room by a signed-in member enters them in the room with last_seen_at set.
- Fix: a rule for MD-T052. The page renders the shell only, and the browser sends the
  GET with the header.

## Ruling: can a prefetch, link preview or crawler join by fetching the address

No. The x-requested-with header is enough, with the session.
- No GET takes a seat. The first read makes only the member's own view row (enterRoom).
- Crawlers and link previews have no session: 401 before any room read.
- A browser prefetch, an img or link tag, or a typed address cannot add the header:
  403 before the service.
- A script on another site that adds it triggers a preflight. No route, middleware or
  next.config sets Access-Control-Allow-Origin, so the browser stops there.
- HEAD runs the same handler and needs the header too.
- The avatar GET has no header check. It joins nobody and changes nothing but the
  caller's own read count.
A separate POST join is not needed. L11 is the one way to undo this.

## Route table

Order in every handler (route-kit.ts admit): feature switch, session, suspension,
header, body, then the service: room and ownership, status, slot, work. Plan section
14 lists the header first; the code follows the order in the brief. "Yes" in checks
means all of feature, session, suspension and header. All limits are per member.

| Route under /api/mock-draft | Method | Checks | Body | Limit | Service | Findings |
| --- | --- | --- | --- | --- | --- | --- |
| (root) | POST | Yes | roomSettingsBody | 1 per 5 s, 20 per hour, 3 open rooms | createRoom | M1, L4 |
| boards | GET | Yes | none | read 120/min | readBoardChoices | L1, L6 |
| [code] | GET | Yes | none | read 120/min | readRoom | L11 |
| [code]/pool | GET | Yes | none | read 120/min | readRoomPool | L5 |
| [code]/player/[playerId] | GET | Yes | id pattern | read 120/min | readPlayerCard | L8 |
| [code]/member/[seatOrKey] | GET | Yes | seat or key pattern | read 120/min | readMemberCard | M3 |
| [code]/member/[seatOrKey]/avatar | GET | No header, by design | seat or key pattern | read 120/min | readMemberAvatar | M3, L9 |
| [code]/heartbeat | POST | Yes | empty | none | heartbeat | M2 |
| [code]/tick | POST | Yes | empty | tick 60/min, room 900/min | tickRoom | none |
| [code]/start | POST | Yes | empty | start 6 per 5 min | startRoom | none |
| [code]/pause | POST | Yes | empty | action 60/min | pauseRoom | none |
| [code]/resume | POST | Yes | empty | action 60/min | resumeRoom | none |
| [code]/close | POST | Yes | empty | action 60/min | closeRoom | none |
| [code]/reset-clock | POST | Yes | empty | action 60/min | resetClock | none |
| [code]/settings | POST | Yes | roomSettingsBody | action 60/min | editLobby | L4 |
| [code]/live-settings | POST | Yes | liveSettingsBody | action 60/min | changeLiveSettings | none |
| [code]/hand-over | POST | Yes | namedSeatBody | action 60/min | handOverRoom | M1 |
| [code]/pick | POST | Yes | pickBody | pick 60/min | makePick | none |
| [code]/pick/for-team | POST | Yes | pickBody | pick 60/min | pickForTeam | none |
| [code]/pick/computer | POST | Yes | pickNoBody | pick 60/min | letComputerPick | none |
| [code]/pick/change | POST | Yes | pickBody | pick 60/min | changePick | none |
| [code]/pick/remove | POST | Yes | pickNoBody | action 60/min | removePick | none |
| [code]/pick/undo | POST | Yes | pickNoBody | action 60/min | undoLastPick | none |
| [code]/pick/roll-back | POST | Yes | pickNoBody | action 60/min | rollBackTo | none |
| [code]/seat/take | POST | Yes | takeSeatBody | action 60/min, 3 per 10 min per room once live | takeSeat | L2 |
| [code]/seat/leave | POST | Yes | empty | action 60/min | leaveSeat | L3 |
| [code]/seat/rename | POST | Yes | renameSeatBody | action 60/min | renameSeat | none |
| [code]/seat/open | POST | Yes | namedSeatBody | action 60/min | openSeat | none |
| [code]/seat/autopick | POST | Yes | autopickBody | action 60/min | setAutopick | none |
| [code]/seat/plan | POST | Yes | planBody | action 60/min | setSeatPlan | none |
| [code]/seat/order | POST | Yes | seatOrderBody | action 60/min | orderSeats | none |
| [code]/queue | POST | Yes | queueBody, 500 at most | view 120/min | setQueue | L7 |
| [code]/order | POST | Yes | listOrderBody | view 120/min, boards 10/min | setOrder | L1, L4 |
| [code]/view | POST | Yes | viewSettingsBody | view 120/min | setViewSettings | none |

Answers to the brief that are not findings:
- Unknown body fields are refused with 400, not dropped. That is stricter.
- Wrong code, closed room, drafters only and feature off give the same 404 bytes,
  except L2. A hidden room costs up to two more small reads than a wrong code. With
  36 to the power of 10 codes that timing cannot be used to find one.
- Limiter: claimRateLimitSlot, keyed user:{verified id}, refuses when it cannot count.
  Nobody can spend another member's slots. The avatar address on another site sends no
  cookie with an img tag. The 900 a minute room tick limit needs 15 accounts to fill.
- Avatar: the key is a random uuid made per room by the database, so it says nothing
  about the account. The path must be in the member's own folder, no address comes from
  input, the type comes from the bytes, and the answer is private and no-store. It
  shows pictures only for people in a room the caller may open. Anyone signed in with
  the link to a watchable room may open it (D6). Pictures are already public on the
  Signal Scout and Long Shot leaderboards.
- Member card: name, badge, picture address, join month, bio, seat. That is the list
  in plan 12.12 (not section 13) and nothing else.
- A suspended publisher's board is left out of the list and refused by setOrder.

## Checks

- npx tsc --noEmit -p . : clean.
- npx eslint app/api/mock-draft lib/mock-draft/server : clean.
- npx vitest run on both folders, every guard and naming test, the suspension coverage
  test and datetime: 22 files, 613 passed, 7 skipped (cases that do not apply).
- Other tests that scan app/api (suspended routes, security, player search callers,
  cron schedule and others) and lib/site.test.ts: 36 files, 615 passed. The site.test
  failure in the build report is gone.

## Not verified

No route was called over HTTP. Findings come from reading the code, and none was
reproduced with a running test.
