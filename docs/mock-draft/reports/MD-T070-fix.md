# MD-T070 fix report

Every finding of MD-T070-review.md is resolved and all the wiring edits are in. Migration
0474 was edited, not applied. Nothing was sent to the live database.

## Findings

- M1 fixed, with the review's two patterns (escapes only). One addition: hasBlockedWord now
  cleans the stored word the same way as the text. The saved list is cleaned of fewer
  characters, so with the review's edit alone a blocked emoji typed with its selector
  (U+FE0F) would have stopped matching. A stored word that is only hidden characters
  matches nothing.
- M2 fixed in the SQL, the service, the two routes and the member card. One difference: the
  card's memberKey is filled for a seat only when the reader is the room owner or a chat
  moderator. The review gave it to everyone, which would hand out keys of people who have
  not written. The privacy walker forbids that, and only those two can mute. A card
  asked for by key gives that key back.
- L1 fixed in 0474, for messages and report reasons.
- L2 fixed. The code is "filtered", status 400. The chat panel needed no edit: its own
  "filtered" sentence is the same one.
- L3 fixed in the help text of the blocked words form.
- L4 fixed in access.ts. A chat moderator can open a started drafters only room. Pause and
  close still need mock_draft.manage_rooms.
- L5 fixed. Removing a line from the room answers "Messages from the room cannot be removed."
- L6 accepted as built, and written in the 0474 comment. The reports page must not promise
  "Mute in that room" for a message by the room owner.
- L7 is an order of release: apply 0474 BEFORE deploying this code. Without its column,
  every room owner and chat moderator gets a 503 when opening a room.

## Wiring

- types.ts, read-room.ts, member-view.ts and mutes.ts as the review has them. mayModerate
  moved from chat.ts to access.ts, because the member card needs it too.
- routes.test.ts lists the five chat routes. The privacy walker covers them.
- route-kit.ts passes ownChange: true and logs a tick that failed. The /tick route does
  not pass it.

## For the room shell (MD-T052)

types.ts has one additive change: senderKey: string | null on RoomEventPayloads["chat"].

- chat event: { v, messageId, seat, senderKey, name, badge, text, sentAt }. A system line has
  seat, senderKey, name and badge null. seat is for display only.
- snapshot.chat: the same fields without v, plus own: boolean. Oldest first. The type is
  ChatLine in lib/mock-draft/server/chat.ts. RoomChatLine is gone from read-room.ts.
- snapshot.me has three new fields:
  - muted: boolean. The reader may not write.
  - canModerate: boolean. The owner, or staff who moderate chat.
  - mutedKeys: string[] | null. Null unless canModerate.
  The reader's own key is me.view.memberKey, which equals senderKey on their lines.
- POST heartbeat: data is the room figures plus muted: boolean. Muting sends no event.
- POST chat/mute and chat/unmute: { messageId } or { memberKey }, never both.
  data is { muted: boolean }. A repeat is fine. An unknown key answers not_in_room, "That
  person is not in this room."
- Member card: data.memberKey: string | null. Send it to mute or unmute, and compare it with
  mutedKeys for the card's muted prop. Null means this reader may not mute. onMute and
  onUnmute have not changed.
- A refused send: "filtered" goes to the panel as it is, with no mapping. The rest of the
  mapping in MD-T070-build.md stands.
- chat/remove on a system line answers invalid_input with its own sentence.
- A chat moderator with no team in a drafters only room has me.channel null, so they poll.

## Files

- Created: lib/mock-draft/server/mutes.ts, this report
- Changed, code: supabase/migrations/0474_mock_draft_chat.sql; lib/mock-draft/types.ts and
  announce-lines.ts; in lib/mock-draft/server: access.ts, chat.ts, member-card.ts,
  member-view.ts, names.ts, pending-types.ts, read-room.ts, results.ts;
  app/api/mock-draft/route-kit.ts; app/api/mock-draft/[code]/chat: schemas.ts,
  mute/route.ts, unmute/route.ts; components/mock-draft/member-card.tsx and
  chat/use-chat-toasts.ts; app/admin/mock-draft/blocked-words-form.tsx
- Changed, tests: chat.test.ts, cards.test.ts and room-service.test.ts in
  lib/mock-draft/server; routes.test.ts and snapshot-privacy.test.ts in
  app/api/mock-draft; [code]/chat/routes.test.ts; components/mock-draft/member-card.test.tsx

## Checks

- The new and changed tests against the old code: 46 failed. Some of those failed only
  because muteSender now takes an object.
- After the fixes, vitest on lib/mock-draft, app/api/mock-draft, components/mock-draft/chat,
  the member card, app/admin/mock-draft, lib/permissions and the guard, naming, migration
  and suspension tests: 1516 passed, 7 skipped, 0 failed.
- npx tsc --noEmit -p . and npx eslint on the files above: clean.
- L3 is copy and has no test.
- In-memory Postgres, 0456 to 0474 from the saved files (without 0463 to 0466 and 0470,
  as the builder and the reviewer ran it):
  - 133 row test, original text, before 0474: TOTAL 133 FAILED 0.
  - 133 row test, original text, after 0474: stops with an error, as expected.
  - 133 row test, new text, after 0474: TOTAL 133 FAILED 0.
  - 0474 test, the builder's 31 rows: TOTAL 31 FAILED 0.
  - 0474 test, new text below: TOTAL 43 FAILED 0.

## Unverified

- Anything on the live database: Realtime delivery, and two people acting at once on real
  connections. The in-memory Postgres has one connection.

## Known limit

- The room record of a mute made by key says who muted and when, not who was muted. This
  is the review's SQL. That table may name a person only by seat, and a watcher has none.

## Waiting for the morning

1. After 0472 and BEFORE 0474: run the ORIGINAL 133 row text from MD-T038-039-fix.md.
2. Apply 0473, then supabase/migrations/0474_mock_draft_chat.sql (name mock_draft_chat).
   Both come before this code is deployed (L7). 0474 holds a delete inside a function
   (unmute), so it may ask to confirm. Applying it deletes nothing.
3. After 0474: run the two NEW texts under Morning tests, each as one execute_sql call.
4. Regenerate lib/database.types.ts, then follow step 3 of "Waiting for the morning" in
   MD-T070-build.md. moderation.ts also uses PendingReportColumns.

## Morning tests

Run the ORIGINAL 133 row text from MD-T038-039-fix.md after 0472 and before 0474. Run the
NEW text here after 0474. The original stops with an error after 0474, and the new one needs
0474. Each test ends with an error on purpose, which rolls everything back.

### The 133 row test, NEW text, after 0474

Good is "TOTAL 133 FAILED 0". Rows marked "want info" are samples.

```sql
begin;
create temp table t (n serial, label text, got text, want text) on commit drop;
grant all on t to public;
grant usage on sequence t_n_seq to public;
do $test$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid();
  c uuid := gen_random_uuid(); d uuid := gen_random_uuid();
  r1 uuid := gen_random_uuid(); r2 uuid := gen_random_uuid(); r3 uuid := gen_random_uuid(); r4 uuid := gen_random_uuid();
  p jsonb[]; rk jsonb := '{"kind":"rookie_pick","entryId":"r:2027","classYear":2027}';
  x public.mock_draft_result; v_ver bigint; m uuid := gen_random_uuid(); tok uuid; k int; s text;
  opts jsonb := '{"cpuWeights":{"candidateCount":8},"cpuPlans":{"1":"rebuild","2":"rebuild","3":"rebuild","4":"rebuild","5":"rebuild"},"rookiePickValues":[100,null]}';
  sets jsonb; line jsonb := '{"QB":1,"RB":2,"WR":3,"TE":1,"FLEX":2,"SUPER_FLEX":1,"K":0,"DEF":0}';
begin
  insert into auth.users (id, instance_id, aud, role, email)
    select u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', u::text || '@example.invalid' from unnest(array[a,b,c,d]) u;
  insert into public.account_signup_records (user_id, signup_at, suspended_at) values (c, now(), now())
    on conflict (user_id) do update set suspended_at = now();
  select array_agg(jsonb_build_object('kind','player','playerId',q.id,'name','Test '||q.i,'position','QB','nflTeam',null,'overallRank',q.i,'value',10.5)) into p
    from (select id, row_number() over (order by id) i from public.players order by id limit 8) q;
  perform set_config('role','service_role',true);
  insert into public.mock_draft_rooms (id, share_code, owner_id, created_by, name, draft_kind, format_slug, teams, rounds, lineup, draft_order, seat_order, pick_timer_seconds, cpu_autopick, cpu_pick_speed_seconds, rookie_picks, rookie_rounds, rookie_class_year, watch, chat)
  values (r1,'zzzzzzzz01',a,a,'T1','dynasty-startup','dynasty-ppr-sf',2,3,line,'snake','manual',60,true,3,true,1,2027,'anyone',true),
         (r2,'zzzzzzzz02',a,a,'T2','dynasty-startup','dynasty-ppr-sf',3,2,line,'snake','manual',60,false,3,false,1,null,'seated',true),
         (r3,'zzzzzzzz03',a,a,'T3','dynasty-startup','dynasty-ppr-sf',5,2,line,'snake','random',60,true,3,false,1,null,'anyone',true),
         (r4,'zzzzzzzz04',a,a,'T4','dynasty-startup','dynasty-ppr-sf',5,2,line,'snake','manual',60,true,3,false,1,null,'anyone',true);
  insert into public.mock_draft_seats (room_id, seat)
    select r1, g from generate_series(1,2) g union all select r2, g from generate_series(1,3) g union all select r3, g from generate_series(1,5) g union all select r4, g from generate_series(1,5) g;

  -- Room 1: a full small draft.
  x := public.mock_draft_claim_seat(r1,1,a,'Al'); insert into t(label,got,want) values ('claim',x.status,'ok');
  x := public.mock_draft_commit_pick(r1,1,p[1],'member',a,1); insert into t(label,got,want) values ('commit in lobby',x.status,'room_lobby');
  x := public.mock_draft_set_state(r1,'start',a,'Al',false,opts); insert into t(label,got,want) values ('start no pool',x.status,'no_pool');
  insert into public.mock_draft_room_pools (room_id, pool, projection_source) values (r1,'[]','sleeper'),(r2,'[]','sleeper'),(r3,'[]','sleeper');
  x := public.mock_draft_set_state(r1,'start',b,'Bo',false,opts); insert into t(label,got,want) values ('start not owner',x.status,'not_owner');
  x := public.mock_draft_set_state(r1,'start',a,'Al',false,opts); insert into t(label,got,want) values ('start',x.status||x.room_status||x.current_pick_no||round(extract(epoch from x.deadline_at-clock_timestamp())),'oklive160');
  insert into t(label,got,want) select 'start saved', r.rookie_pick_values::text||r.projection_source||(select st.resolved_cpu_plan from public.mock_draft_seats st where st.room_id=r1 and st.seat=2), '{100,NULL}sleeperrebuild' from public.mock_draft_rooms r where r.id=r1;
  x := public.mock_draft_commit_pick(r1,1,p[1],'member',a,2); insert into t(label,got,want) values ('wrong seat',x.status,'not_your_turn');
  x := public.mock_draft_commit_pick(r1,1,p[1],'member',b,1); insert into t(label,got,want) values ('wrong member',x.status,'not_your_seat');
  x := public.mock_draft_commit_pick(r1,1,p[1],'timer'); insert into t(label,got,want) values ('timer early',x.status,'not_due');
  x := public.mock_draft_commit_pick(r1,1,p[1],'member',a,1); insert into t(label,got,want) values ('pick 1',x.status||x.current_pick_no||x.seq||round(extract(epoch from x.deadline_at-clock_timestamp())),'ok213');
  x := public.mock_draft_commit_pick(r1,1,p[2],'member',a,1); insert into t(label,got,want) values ('double commit',x.status,'pick_moved');
  x := public.mock_draft_commit_pick(r1,2,p[2],'computer'); insert into t(label,got,want) values ('computer early',x.status,'not_due');
  x := public.mock_draft_commit_pick(r1,2,p[1],'owner',a); insert into t(label,got,want) values ('taken',x.status,'player_taken');
  x := public.mock_draft_commit_pick(r1,2,p[2],'owner',b); insert into t(label,got,want) values ('owner pick by other',x.status,'not_owner');
  x := public.mock_draft_commit_pick(r1,2,p[2],'owner',a,null,'Al'); insert into t(label,got,want) values ('owner pick',x.status||x.seat,'ok2');
  x := public.mock_draft_commit_pick(r1,3,rk,'computer',b,null,null,true); insert into t(label,got,want) values ('forced by another member',x.status,'not_owner');
  x := public.mock_draft_commit_pick(r1,3,rk,'computer',a,null,null,true); insert into t(label,got,want) values ('forced rookie',x.status||x.seat,'ok2');
  x := public.mock_draft_commit_pick(r1,4,rk,'member',a,1); insert into t(label,got,want) values ('rookie 2',x.status,'ok');
  x := public.mock_draft_commit_pick(r1,5,rk,'member',a,1); insert into t(label,got,want) values ('rookie limit',x.status,'no_rookie_picks_left');
  x := public.mock_draft_commit_pick(r1,5,'{"kind":"rookie_pick","classYear":2028}','member',a,1); insert into t(label,got,want) values ('wrong class',x.status,'entry_not_in_room');
  x := public.mock_draft_set_state(r1,'settings',a,'Al',false,'{"pickTimerSeconds":90}'); insert into t(label,got,want) values ('settings live',x.status,'room_live');
  update public.mock_draft_rooms set pick_deadline_at = clock_timestamp()+interval '12.4 seconds' where id=r1;
  x := public.mock_draft_set_state(r1,'pause',a,'Al'); insert into t(label,got,want) values ('pause',x.status||x.room_status||(x.paused_remaining_ms between 12300 and 12400)||(x.deadline_at is null),'okpausedtruetrue');
  x := public.mock_draft_commit_pick(r1,5,p[3],'member',a,1); insert into t(label,got,want) values ('commit paused',x.status,'room_paused');
  x := public.mock_draft_set_state(r1,'settings',a,'Al',false,'{"cpuPickSpeedSeconds":8}'); insert into t(label,got,want) values ('speed keeps time',x.status||(x.paused_remaining_ms between 12300 and 12400),'oktrue');
  x := public.mock_draft_set_state(r1,'settings',a,'Al',false,'{"cpuPickSpeedSeconds":8}'); insert into t(label,got,want) values ('settings same',x.status,'unchanged');
  x := public.mock_draft_set_state(r1,'resume',a,'Al'); insert into t(label,got,want) values ('resume',x.status||(extract(epoch from x.deadline_at-clock_timestamp()) between 12.1 and 12.4),'oktrue');
  x := public.mock_draft_remove_picks(r1,'remove',2,b); insert into t(label,got,want) values ('remove not owner',x.status,'not_owner');
  x := public.mock_draft_remove_picks(r1,'remove',2,a,'Al'); insert into t(label,got,want) values ('remove',x.status||x.room_status||x.current_pick_no||x.paused_remaining_ms,'okpaused28000');
  x := public.mock_draft_remove_picks(r1,'remove',2,a,'Al'); insert into t(label,got,want) values ('remove again',x.status,'pick_not_made');
  x := public.mock_draft_set_state(r1,'resume',a,'Al');
  x := public.mock_draft_commit_pick(r1,2,p[3],'owner',a,null,'Al'); insert into t(label,got,want) values ('refill',x.status||x.seq||x.current_pick_no,'ok55');
  x := public.mock_draft_remove_picks(r1,'undo',null,a,'Al'); insert into t(label,got,want) values ('undo with no number',x.status||x.room_status,'pick_movedlive');
  x := public.mock_draft_remove_picks(r1,'undo',2,a,'Al'); insert into t(label,got,want) values ('undo the refill',x.status||x.pick_no||x.current_pick_no,'ok22');
  x := public.mock_draft_set_state(r1,'resume',a,'Al');
  x := public.mock_draft_commit_pick(r1,2,p[3],'owner',a,null,'Al'); insert into t(label,got,want) values ('refill again',x.status||x.seq||x.current_pick_no,'ok65');
  x := public.mock_draft_change_pick(r1,1,p[3],a,'Al'); insert into t(label,got,want) values ('change taken',x.status||x.room_status,'player_takenlive');
  x := public.mock_draft_change_pick(r1,1,p[2],a,'Al'); insert into t(label,got,want) values ('change',x.status||x.seq||x.room_status,'ok7paused');
  x := public.mock_draft_change_pick(r1,1,p[2],a,'Al'); insert into t(label,got,want) values ('change same',x.status,'unchanged');
  x := public.mock_draft_change_pick(r1,3,p[8],a,'Al'); insert into t(label,got,want) values ('rookie to player',x.status,'ok');
  x := public.mock_draft_change_pick(r1,3,rk,a,'Al'); insert into t(label,got,want) values ('player to rookie',x.status,'ok');
  x := public.mock_draft_remove_picks(r1,'rewind',3,a,'Al'); insert into t(label,got,want) select 'rewind', x.status||x.current_pick_no||count(*),'ok32' from public.mock_draft_picks where room_id=r1;
  x := public.mock_draft_set_state(r1,'resume',a,'Al');
  x := public.mock_draft_commit_pick(r1,3,p[4],'owner',a);
  update public.mock_draft_rooms set pick_deadline_at = clock_timestamp()-interval '1 second' where id=r1;
  x := public.mock_draft_commit_pick(r1,4,p[5],'timer'); insert into t(label,got,want) values ('timeout 1',x.status||round(extract(epoch from x.deadline_at-clock_timestamp())),'ok60');
  update public.mock_draft_rooms set pick_deadline_at = clock_timestamp()-interval '1 second' where id=r1;
  x := public.mock_draft_commit_pick(r1,5,p[6],'timer'); insert into t(label,got,want) select 'timeout 2', x.status||st.autopick||st.consecutive_timeouts,'oktrue2' from public.mock_draft_seats st where st.room_id=r1 and st.seat=1;
  x := public.mock_draft_change_pick(r1,1,p[8],a,'Al');
  x := public.mock_draft_remove_picks(r1,'undo',4,a,'Al'); insert into t(label,got,want) values ('undo names another pick (0471)',x.status,'pick_moved');
  x := public.mock_draft_remove_picks(r1,'undo',5,a,'Al'); insert into t(label,got,want) values ('undo after a change (0471)',x.status||x.pick_no||x.current_pick_no||x.paused_remaining_ms,'ok558000');
  x := public.mock_draft_set_state(r1,'resume',a,'Al');
  x := public.mock_draft_set_autopick(r1,1,false,'auto',b); insert into t(label,got,want) values ('auto by other',x.status,'not_your_seat');
  x := public.mock_draft_set_autopick(r1,1,false,'auto',a,'Al'); insert into t(label,got,want) values ('back again',x.status||round(extract(epoch from x.deadline_at-clock_timestamp())),'ok60');
  x := public.mock_draft_commit_pick(r1,5,p[6],'member',a,1); insert into t(label,got,want) values ('pick 5',x.status,'ok');
  update public.mock_draft_rooms set pick_deadline_at = clock_timestamp()-interval '1 second' where id=r1;
  x := public.mock_draft_commit_pick(r1,6,p[7],'computer'); insert into t(label,got,want) values ('last pick',x.status||x.room_status||coalesce(x.current_pick_no::text,'none')||(x.deadline_at is null),'okcompletenonetrue');
  x := public.mock_draft_commit_pick(r1,7,p[1],'owner',a); insert into t(label,got,want) values ('pick after end',x.status,'room_complete');
  x := public.mock_draft_change_pick(r1,1,p[1],a); insert into t(label,got,want) values ('change after end',x.status,'room_complete');
  x := public.mock_draft_remove_picks(r1,'undo',null,a); insert into t(label,got,want) values ('undo after end',x.status,'room_complete');
  x := public.mock_draft_set_state(r1,'close',a); insert into t(label,got,want) values ('close after end',x.status,'room_complete');

  -- Room 2: seats, CPU autopick off, chat, lease.
  x := public.mock_draft_claim_seat(r2,2,a,'Al',null,'tag_violet','Staff','Staff'); insert into t(label,got,want) values ('claim 2',x.status||(x.member_key is not null),'oktrue');
  x := public.mock_draft_claim_seat(r2,3,a,'Al'); insert into t(label,got,want) values ('second seat',x.status||x.seat,'already_seated2');
  x := public.mock_draft_claim_seat(r2,2,b,'Bo'); insert into t(label,got,want) values ('seat taken',x.status,'seat_taken');
  x := public.mock_draft_claim_seat(r2,9,b,'Bo'); insert into t(label,got,want) values ('no such seat',x.status,'seat_not_found');
  x := public.mock_draft_claim_seat(r2,3,b,'Bo'); insert into t(label,got,want) values ('claim 3',x.status,'ok');
  x := public.mock_draft_order_seats(r2,array[1,1,3],a); insert into t(label,got,want) values ('bad order',x.status,'bad_order');
  x := public.mock_draft_order_seats(r2,null,a); insert into t(label,got,want) values ('null order',x.status,'bad_order');
  v_ver := x.version;
  x := public.mock_draft_order_seats(r2,array[2,1,3],a,'Al'); insert into t(label,got,want) select 'order', x.status||(x.version-v_ver)||string_agg(coalesce(display_name,'cpu'),',' order by seat),'ok2Al,cpu,Bo' from public.mock_draft_seats where room_id=r2;
  x := public.mock_draft_edit_seat(r2,3,'{"teamName":"Bears"}',a); insert into t(label,got,want) values ('edit other',x.status,'not_your_seat');
  x := public.mock_draft_edit_seat(r2,3,'{"teamName":"Bears"}',b,'Bo'); insert into t(label,got,want) values ('edit own',x.status,'ok');
  x := public.mock_draft_edit_seat(r2,2,'{"cpuPlan":"win_now"}',a,'Al'); insert into t(label,got,want) values ('edit plan',x.status,'ok');
  x := public.mock_draft_set_state(r2,'start',a,'Al',false,opts); insert into t(label,got,want) values ('start 2',x.status,'ok');
  x := public.mock_draft_commit_pick(r2,1,p[1],'computer',null,null,null,true); insert into t(label,got,want) values ('worker force, autopick off',x.status,'not_due');
  x := public.mock_draft_set_state(r2,'close',null,null,true,'{"idleSeconds":60}'); insert into t(label,got,want) values ('automatic close while live',x.status||x.room_status,'not_duelive');
  x := public.mock_draft_set_state(r2,'pause',null,null,true,'{"idleSeconds":60}'); insert into t(label,got,want) values ('automatic pause, someone here',x.status||x.room_status,'not_duelive');
  begin
    x := public.mock_draft_set_state(r2,'pause',null,null,true); insert into t(label,got,want) values ('automatic with no idleSeconds','allowed','refused');
  exception when raise_exception then insert into t(label,got,want) values ('automatic with no idleSeconds','refused','refused'); end;
  begin
    x := public.mock_draft_set_state(r2,'pause',a,repeat('n',81)); insert into t(label,got,want) values ('actor name too long','allowed','refused');
  exception when check_violation then insert into t(label,got,want) values ('actor name too long','refused','refused'); end;
  x := public.mock_draft_set_state(r2,'expire_clock'); insert into t(label,got,want) values ('expire early',x.status,'not_due');
  update public.mock_draft_rooms set pick_deadline_at = clock_timestamp()-interval '1 second' where id=r2;
  x := public.mock_draft_commit_pick(r2,1,p[1],'timer'); insert into t(label,got,want) values ('autopick off, timer',x.status,'not_due');
  x := public.mock_draft_set_state(r2,'expire_clock'); insert into t(label,got,want) values ('expire',x.status||(x.deadline_at is null),'oktrue');
  x := public.mock_draft_vacate_seat(r2,1,'leave',b); insert into t(label,got,want) values ('leave other',x.status,'not_your_seat');
  x := public.mock_draft_vacate_seat(r2,1,'leave',a,'Al'); insert into t(label,got,want) select 'leave', x.status||is_computer||resolved_cpu_plan||(x.deadline_at is null),'oktruebalancedtrue' from public.mock_draft_seats where room_id=r2 and seat=1;
  x := public.mock_draft_commit_pick(r2,1,p[1],'owner',a,null,'Al'); insert into t(label,got,want) values ('owner fills empty',x.status||(x.deadline_at is null),'oktrue');
  x := public.mock_draft_claim_seat(r2,2,a,'Al'); insert into t(label,got,want) values ('takeover on clock',x.status||round(extract(epoch from x.deadline_at-clock_timestamp())),'ok60');
  x := public.mock_draft_set_state(r2,'hand_over',a,'Al',false,'{"seat":1}'); insert into t(label,got,want) values ('hand to empty',x.status,'seat_empty');
  x := public.mock_draft_set_state(r2,'hand_over',a,'Al',false,'{"seat":3,"displayName":"Jo"}'); insert into t(label,got,want) values ('hand over, other person there',x.status,'seat_moved');
  x := public.mock_draft_set_state(r2,'hand_over',a,'Al',false,'{"seat":3,"displayName":"Bo"}'); insert into t(label,got,want) values ('hand over',x.status,'ok');
  x := public.mock_draft_set_state(r2,'reset_clock',a); insert into t(label,got,want) values ('old owner',x.status,'not_owner');
  x := public.mock_draft_vacate_seat(r2,2,'open',b,'Bo'); insert into t(label,got,want) values ('open',x.status||(x.deadline_at is null),'oktrue');
  x := public.mock_draft_vacate_seat(r2,2,'open',b,'Bo'); insert into t(label,got,want) values ('open again',x.status,'seat_empty');
  x := public.mock_draft_post_message(r2,m,'hello',b,'Bo','tag_violet','Staff','Staff'); insert into t(label,got,want) values ('chat',x.status||x.seat,'ok3');
  x := public.mock_draft_post_message(r2,m,'hello again',b,'Bo'); insert into t(label,got,want) values ('chat twice',x.status,'duplicate_message');
  x := public.mock_draft_post_message(r2,gen_random_uuid(),'hi',d,'Di'); insert into t(label,got,want) values ('chat stranger',x.status,'not_in_room');
  x := public.mock_draft_post_message(r2,gen_random_uuid(),'hi',a,'Al'); insert into t(label,got,want) values ('chat unseated, seated only',x.status,'not_in_room');
  x := public.mock_draft_post_message(r2,gen_random_uuid(),'Team 2 left.'); insert into t(label,got,want) values ('system line',x.status,'ok');
  update public.mock_draft_rooms set watch = 'anyone' where id = r2;
  insert into public.mock_draft_mutes (room_id, member_id, member_key) select v.room_id, v.member_id, v.member_key from public.mock_draft_member_views v where v.room_id = r2 and v.member_id = a;
  x := public.mock_draft_post_message(r2,gen_random_uuid(),'hi',a,'Al'); insert into t(label,got,want) values ('muted',x.status,'muted');
  update public.mock_draft_rooms set watch = 'seated' where id = r2;
  x := public.mock_draft_remove_message(r2,m,b); insert into t(label,got,want) values ('remove message',x.status,'ok');
  x := public.mock_draft_remove_message(r2,m,b); insert into t(label,got,want) values ('remove message twice',x.status,'message_not_found');
  v_ver := x.version;
  x := public.mock_draft_heartbeat(r2,b); insert into t(label,got,want) values ('heartbeat',x.status||x.seat||(x.version-v_ver),'ok30');
  x := public.mock_draft_heartbeat(r2,d); insert into t(label,got,want) values ('heartbeat stranger',x.status,'not_in_room');
  tok := public.try_acquire_mock_draft_lease(r2,30);
  insert into t(label,got,want) values ('lease',(tok is not null)::text||(public.try_acquire_mock_draft_lease(r2,30) is null)||(public.try_acquire_mock_draft_lease(r2,30,tok)=tok)||public.release_mock_draft_lease(r2,gen_random_uuid())||public.release_mock_draft_lease(r2,tok),'truetruetruefalsetrue');

  -- Room 3: random order.
  x := public.mock_draft_claim_seat(r3,1,a,'Al'); x := public.mock_draft_claim_seat(r3,2,b,'Bo');
  x := public.mock_draft_set_state(r3,'start',a,'Al',false,opts||jsonb_build_object('poolFor',jsonb_build_object('formatSlug','dynasty-ppr-sf','teams',4,'lineup',line,'rookiePicks',false,'rookieRounds',1,'rookieClassYear',null))); insert into t(label,got,want) values ('start, pool for other settings',x.status||x.room_status,'settings_movedlobby');
  x := public.mock_draft_set_state(r3,'start',a,'Al',false,opts||jsonb_build_object('poolFor',jsonb_build_object('formatSlug','dynasty-ppr-sf','teams',5,'lineup',line,'rookiePicks',false,'rookieRounds',1,'rookieClassYear',null)));
  insert into t(label,got,want) select 'random start', x.status||count(member_id)||count(resolved_cpu_plan)||count(*) filter (where is_computer),'ok233' from public.mock_draft_seats where room_id=r3;

  update public.mock_draft_member_views set last_seen_at = clock_timestamp()-interval '2 hours' where room_id=r3;
  x := public.mock_draft_set_state(r3,'pause',null,null,true,'{"idleSeconds":1800}'); insert into t(label,got,want) values ('automatic pause, nobody here',x.status||x.room_status,'okpaused');
  x := public.mock_draft_set_state(r3,'close',null,null,true,'{"idleSeconds":3600}'); insert into t(label,got,want) values ('automatic close too soon',x.status||x.room_status,'not_duepaused');
  update public.mock_draft_rooms set last_activity_at = clock_timestamp()-interval '2 hours' where id=r3;
  x := public.mock_draft_heartbeat(r3,b);
  x := public.mock_draft_set_state(r3,'close',null,null,true,'{"idleSeconds":3600}'); insert into t(label,got,want) values ('automatic close, someone is reading',x.status||x.room_status,'not_duepaused');
  update public.mock_draft_member_views set last_seen_at = clock_timestamp()-interval '2 hours' where room_id=r3;
  x := public.mock_draft_set_state(r3,'close',null,null,true,'{"idleSeconds":3600}'); insert into t(label,got,want) values ('automatic close, idle',x.status||x.room_status,'okclosed');

  -- Room 4: settings in the lobby.
  x := public.mock_draft_claim_seat(r4,5,a,'Al'); x := public.mock_draft_claim_seat(r4,1,b,'Bo');
  sets := jsonb_build_object('roomName','T4','formatSlug','dynasty-ppr-sf','teams',3,'rounds',2,'lineup',line,'draftOrder','snake','seatOrder','manual','pickTimerSeconds',60,'cpuAutopick',true,'cpuPickSpeedSeconds',3,'rookiePicks',false,'rookieRounds',1,'rookieClassYear',null,'watch','anyone','chat',true);
  x := public.mock_draft_edit_lobby(r4,sets,b,'Bo'); insert into t(label,got,want) values ('lobby edit not owner',x.status,'not_owner');
  v_ver := x.version;
  x := public.mock_draft_edit_lobby(r4,sets,a,'Al'); insert into t(label,got,want) select '5 teams to 3', x.status||(x.version-v_ver)||string_agg(coalesce(display_name,'cpu'),',' order by seat),'ok1Bo,Al,cpu' from public.mock_draft_seats where room_id=r4;
  x := public.mock_draft_edit_lobby(r4,sets,a,'Al'); insert into t(label,got,want) values ('same settings',x.status,'unchanged');
  x := public.mock_draft_edit_lobby(r4,sets||'{"teams":5,"pickTimerSeconds":null}',a,'Al'); insert into t(label,got,want) select '3 teams to 5', x.status||count(*)||count(*) filter (where is_computer and cpu_plan='mix')||(select (rm.pick_timer_seconds is null)::text||rm.teams from public.mock_draft_rooms rm where rm.id=r4),'ok53true5' from public.mock_draft_seats where room_id=r4;
  x := public.mock_draft_claim_seat(r4,4,d,'Di');
  x := public.mock_draft_edit_lobby(r4,sets||'{"teams":2}',a,'Al'); insert into t(label,got,want) select '3 people, 2 teams', x.status||count(*),'too_many_people5' from public.mock_draft_seats where room_id=r4;
  begin
    x := public.mock_draft_edit_lobby(r4,sets-'chat',a,'Al'); insert into t(label,got,want) values ('lobby edit, one setting missing','allowed','refused');
  exception when raise_exception then insert into t(label,got,want) values ('lobby edit, one setting missing','refused','refused'); end;

  -- Events: exactly one per version.
  perform set_config('role','postgres',true);
  insert into t(label,got,want) select 'events '||r.name, count(*)||' '||count(distinct msg.payload->>'v')||' '||max((msg.payload->>'v')::int), (r.version-1-(r.id=r2)::int)||' '||(r.version-1-(r.id=r2)::int)||' '||r.version from public.mock_draft_rooms r join realtime.messages msg on msg.topic='mock-draft:'||r.id and msg.private where r.id in (r1,r2,r3,r4) group by r.id;
  insert into t(label,got,want) select 'removed chat event is gone', count(*)::text, '0' from realtime.messages where topic='mock-draft:'||r2 and event='chat' and payload->>'messageId'=m::text;
  insert into t(label,got,want) select 'last pick in the events', string_agg(payload->>'lastPickNo', ',' order by (payload->>'v')::int desc), '4,2,4,4' from realtime.messages where topic='mock-draft:'||r1 and event='pick_removed';
  insert into t(label,got,want) select 'last pick in state, last three', string_agg(q.n, ','), '4,4,4' from (select payload->>'lastPickNo' n from realtime.messages where topic='mock-draft:'||r1 and event='state' order by (payload->>'v')::int desc limit 3) q;
  insert into t(label,got,want) select 'largest pick event, bytes', max(octet_length((payload-'id')::text))::text, 'info' from realtime.messages where topic='mock-draft:'||r1 and event='pick';
  insert into t(label,got,want) select 'sample '||event, max((payload-'id')::text), 'info' from realtime.messages where topic='mock-draft:'||r2 group by event;
  insert into t(label,got,want) select 'names in the log', count(*)::text, '0' from public.mock_draft_room_events where room_id in (r1,r2,r3,r4) and detail::text ~ 'Al|Bo';

  -- The policy. b is seated in room 2 and owns it. a and d have no seat.
  for k, s in select * from (values (1,'owner'),(2,'stranger, seated only'),(3,'stranger, anyone'),(4,'suspended, anyone'),(5,'anon, anyone'),(6,'other topic'),(7,'bad topic'),(8,'presence'),(9,'direct call, no topic'),(10,'seated, not owner'),(11,'closed')) q loop
    perform set_config('role','postgres',true);
    update public.mock_draft_rooms set watch = case when k in (2,10) then 'seated' else 'anyone' end where id = r2;
    if k = 10 then update public.mock_draft_rooms set owner_id = a where id = r2; end if;
    if k = 11 then x := public.mock_draft_set_state(r2,'close',a,'Al'); insert into t(label,got,want) values ('close',x.status||x.room_status,'okclosed'); end if;
    if k = 8 then insert into realtime.messages (topic, extension, private) values ('mock-draft:'||r2,'presence',true); end if;
    perform set_config('request.jwt.claims', json_build_object('sub', case when k in (2,3) then d when k = 4 then c else b end,'role','authenticated')::text, true);
    if k = 5 then perform set_config('request.jwt.claims','{"role":"anon"}',true); end if;
    perform set_config('realtime.topic', case k when 6 then 'mock-draft:'||gen_random_uuid() when 7 then 'mock-draft:nope' when 9 then '' else 'mock-draft:'||r2 end, true);
    perform set_config('role', case when k = 5 then 'anon' else 'authenticated' end, true);
    if k = 9 then
      insert into t(label,got,want) values (s, public.mock_draft_topic_open()::text, 'false');
    else
      insert into t(label,got,want) select s, (count(*)>0)::text, (k in (1,3,8,10))::text from realtime.messages where topic='mock-draft:'||r2 and (k <> 8 or extension='presence');
    end if;
  end loop;
  begin
    insert into realtime.messages (topic, extension, event, payload, private) values ('mock-draft:'||r1,'broadcast','pick','{}',true);
    insert into t(label,got,want) values ('forged event','allowed','refused');
  exception when insufficient_privilege then insert into t(label,got,want) values ('forged event','refused','refused'); end;
  begin
    perform public.mock_draft_heartbeat(r1,b);
    insert into t(label,got,want) values ('member calls a function','allowed','refused');
  exception when insufficient_privilege then insert into t(label,got,want) values ('member calls a function','refused','refused'); end;
  perform set_config('role','service_role',true);
  begin
    perform public.mock_draft_int_restart_clock(r1);
    insert into t(label,got,want) values ('service calls a helper','allowed','refused');
  exception when insufficient_privilege then insert into t(label,got,want) values ('service calls a helper','refused','refused'); end;
  perform set_config('role','postgres',true);
  select 'TOTAL '||count(*)||' FAILED '||count(*) filter (where got is distinct from want and want<>'info')||' :: '||coalesce(string_agg(label||': got '||coalesce(got,'null')||' want '||want, ' ## ' order by n) filter (where got is distinct from want),'') into s from t;
  raise exception '%', s;
end
$test$;
rollback;
```

### The 0474 test, NEW text, after 0474

This replaces the 31 row text in MD-T070-build.md. Good is "TOTAL 43 FAILED 0".

```sql
begin;
create temp table t (n serial, label text, got text, want text) on commit drop;
grant all on t to public;
grant usage on sequence t_n_seq to public;
do $test$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); w uuid := gen_random_uuid(); z uuid := gen_random_uuid();
  r uuid := gen_random_uuid(); r2 uuid := gen_random_uuid();
  m1 uuid := gen_random_uuid(); m2 uuid := gen_random_uuid(); m3 uuid := gen_random_uuid(); sys uuid := gen_random_uuid(); m4 uuid := gen_random_uuid();
  x public.mock_draft_result; v_ver bigint; s text;
begin
  insert into auth.users (id, instance_id, aud, role, email)
    select u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', u::text || '@example.invalid' from unnest(array[a,b,w,z]) u;
  perform set_config('role','service_role',true);
  insert into public.mock_draft_rooms (id, share_code, owner_id, created_by, name, draft_kind, format_slug, teams, rounds, lineup, draft_order, seat_order, pick_timer_seconds, cpu_autopick, cpu_pick_speed_seconds, rookie_picks, rookie_rounds, rookie_class_year, watch, chat)
  select q.id, q.code, a, a, 'T', 'dynasty-startup', 'dynasty-ppr-sf', 2, 3, '{"QB":1,"RB":2,"WR":3,"TE":1,"FLEX":2,"SUPER_FLEX":1,"K":0,"DEF":0}', 'snake', 'manual', 60, true, 3, false, 1, null, 'anyone', true
    from (values (r,'zzzzzzzz11'),(r2,'zzzzzzzz12')) q(id, code);
  insert into public.mock_draft_seats (room_id, seat) select q, g from unnest(array[r,r2]) q, generate_series(1,2) g;
  x := public.mock_draft_claim_seat(r,1,a,'Al'); x := public.mock_draft_claim_seat(r,2,b,'Bo'); x := public.mock_draft_claim_seat(r2,1,b,'Bo');
  insert into public.mock_draft_member_views (room_id, member_id) values (r,w);

  x := public.mock_draft_post_message(r,m1,'hello',b,'Bo','tag_violet','Staff','Staff'); insert into t(label,got,want) values ('member writes',x.status||x.seat,'ok2');
  x := public.mock_draft_post_message(r,m2,'hi',w,'Wes'); insert into t(label,got,want) values ('watcher writes',x.status||coalesce(x.seat::text,'none'),'oknone');
  x := public.mock_draft_post_message(r,m3,'hi',a,'Al'); insert into t(label,got,want) values ('owner writes',x.status,'ok');
  x := public.mock_draft_post_message(r,sys,'Team 2 left.'); insert into t(label,got,want) values ('system line',x.status,'ok');
  x := public.mock_draft_post_message(r2,m4,'hello',b,'Bo'); insert into t(label,got,want) values ('same member, other room',x.status,'ok');
  x := public.mock_draft_post_message(r,m1,'again',b,'Bo'); insert into t(label,got,want) values ('same id again',x.status,'duplicate_message');
  x := public.mock_draft_post_message(r,gen_random_uuid(),'hi',z,'Zed'); insert into t(label,got,want) values ('stranger',x.status,'not_in_room');
  begin
    x := public.mock_draft_post_message(r,gen_random_uuid(),repeat('x',281),b,'Bo'); insert into t(label,got,want) values ('281 characters','allowed','refused');
  exception when check_violation then insert into t(label,got,want) values ('281 characters','refused','refused'); end;

  begin
    x := public.mock_draft_post_message(r,gen_random_uuid(),'a'||chr(10)||'b',b,'Bo'); insert into t(label,got,want) values ('line break in a message','allowed','refused');
  exception when check_violation then insert into t(label,got,want) values ('line break in a message','refused','refused'); end;
  begin
    x := public.mock_draft_post_message(r,gen_random_uuid(),'a'||chr(8238)||'b',b,'Bo'); insert into t(label,got,want) values ('text direction character','allowed','refused');
  exception when check_violation then insert into t(label,got,want) values ('text direction character','refused','refused'); end;
  x := public.mock_draft_post_message(r,gen_random_uuid(),chr(128104)||chr(8205)||chr(128105)||' '||chr(10084)||chr(65039),b,'Bo'); insert into t(label,got,want) values ('emoji joiners are allowed',x.status,'ok');

  v_ver := x.version;
  x := public.mock_draft_set_mute(r,m2,true,a); insert into t(label,got,want) values ('mute the watcher, no event',x.status||(x.version-v_ver),'ok0');
  x := public.mock_draft_set_mute(r,m2,true,a); insert into t(label,got,want) values ('mute twice',x.status,'unchanged');
  insert into t(label,got,want) select 'mute holds the room key', (mu.member_id=w and mu.member_key=v.member_key and mu.muted_by=a)::text, 'true' from public.mock_draft_mutes mu join public.mock_draft_member_views v on v.room_id=mu.room_id and v.member_id=mu.member_id where mu.room_id=r;
  x := public.mock_draft_post_message(r,gen_random_uuid(),'hi',w,'Wes'); insert into t(label,got,want) values ('muted writes',x.status,'muted');
  x := public.mock_draft_set_mute(r,m2,false,a); insert into t(label,got,want) values ('unmute',x.status,'ok');
  x := public.mock_draft_set_mute(r,m2,false,a); insert into t(label,got,want) values ('unmute twice',x.status,'unchanged');
  x := public.mock_draft_post_message(r,gen_random_uuid(),'hi',w,'Wes'); insert into t(label,got,want) values ('writes again',x.status,'ok');
  x := public.mock_draft_set_mute(r,null,true,a,(select member_key from public.mock_draft_member_views where room_id=r and member_id=w)); insert into t(label,got,want) values ('mute by key',x.status,'ok');
  insert into t(label,got,want) select 'mute by key holds that key', count(*)::text, '1' from public.mock_draft_mutes mu where mu.room_id=r and mu.member_id=w and mu.member_key=(select member_key from public.mock_draft_member_views where room_id=r and member_id=w);
  x := public.mock_draft_set_mute(r,null,false,a,(select member_key from public.mock_draft_member_views where room_id=r and member_id=w)); insert into t(label,got,want) values ('unmute by key',x.status,'ok');
  x := public.mock_draft_set_mute(r,null,true,a,(select member_key from public.mock_draft_member_views where room_id=r2 and member_id=b)); insert into t(label,got,want) values ('key of another room',x.status,'not_in_room');
  x := public.mock_draft_set_mute(r,null,true,b,(select member_key from public.mock_draft_member_views where room_id=r and member_id=a)); insert into t(label,got,want) values ('mute the owner by key',x.status,'not_owner');
  begin
    x := public.mock_draft_set_mute(r,null,true,a,(select member_key from public.mock_draft_member_views where room_id=r and member_id=a)); insert into t(label,got,want) values ('mute yourself by key','allowed','refused');
  exception when raise_exception then insert into t(label,got,want) values ('mute yourself by key','refused','refused'); end;
  begin
    x := public.mock_draft_set_mute(r,m2,true,a,(select member_key from public.mock_draft_member_views where room_id=r and member_id=w)); insert into t(label,got,want) values ('mute with a message and a key','allowed','refused');
  exception when raise_exception then insert into t(label,got,want) values ('mute with a message and a key','refused','refused'); end;
  begin
    x := public.mock_draft_set_mute(r,null,true,a); insert into t(label,got,want) values ('mute with neither','allowed','refused');
  exception when raise_exception then insert into t(label,got,want) values ('mute with neither','refused','refused'); end;
  x := public.mock_draft_set_mute(r,m3,true,b); insert into t(label,got,want) values ('mute the owner',x.status,'not_owner');
  x := public.mock_draft_set_mute(r,sys,true,a); insert into t(label,got,want) values ('mute a system line',x.status,'message_not_found');
  x := public.mock_draft_set_mute(r,m4,true,a); insert into t(label,got,want) values ('message of another room',x.status,'message_not_found');
  begin
    x := public.mock_draft_set_mute(r,m3,true,a); insert into t(label,got,want) values ('mute yourself','allowed','refused');
  exception when raise_exception then insert into t(label,got,want) values ('mute yourself','refused','refused'); end;
  x := public.mock_draft_set_mute(r,m1,true,a);
  x := public.mock_draft_set_state(r,'hand_over',a,'Al',false,'{"seat":2,"displayName":"Bo"}');
  x := public.mock_draft_post_message(r,gen_random_uuid(),'mine now',b,'Bo'); insert into t(label,got,want) values ('a muted member who becomes the owner writes',x.status,'ok');

  insert into public.mock_draft_message_reports (message_id, reporter_id, reason) values (m1,a,'Rude');
  insert into public.mock_draft_message_reports (message_id, reporter_id, reason) values (m1,a,'Again') on conflict (message_id, reporter_id) do nothing;
  insert into t(label,got,want) select 'one report', count(*)||max(reason), '1Rude' from public.mock_draft_message_reports where message_id=m1;
  begin
    insert into public.mock_draft_message_reports (message_id, reporter_id, reason) values (m1,b,repeat('x',201)); insert into t(label,got,want) values ('long reason','allowed','refused');
  exception when check_violation then insert into t(label,got,want) values ('long reason','refused','refused'); end;
  begin
    insert into public.mock_draft_message_reports (message_id, reporter_id, reason) values (m1,w,'a'||chr(8203)||'b'); insert into t(label,got,want) values ('zero width space in a reason','allowed','refused');
  exception when check_violation then insert into t(label,got,want) values ('zero width space in a reason','refused','refused'); end;
  x := public.mock_draft_remove_message(r,m1,a); insert into t(label,got,want) values ('remove',x.status,'ok');
  x := public.mock_draft_set_state(r,'close',b);
  x := public.mock_draft_set_mute(r,m2,true,b); insert into t(label,got,want) values ('mute in a closed room',x.status,'room_closed');
  insert into t(label,got,want) select 'log', string_agg(action, ',' order by created_at), 'chat.mute,chat.unmute,chat.mute,chat.unmute,chat.mute,chat.remove' from public.mock_draft_room_events where room_id=r and action like 'chat.%';

  perform set_config('role','postgres',true);
  insert into t(label,got,want) select 'chat event fields', string_agg(distinct k, ',' order by k), 'badge,messageId,name,seat,senderKey,sentAt,text,v' from realtime.messages e, jsonb_object_keys(e.payload - 'id') k where e.topic='mock-draft:'||r and e.event='chat';
  insert into t(label,got,want) select 'account ids in any event', count(*)::text, '0' from realtime.messages e where e.topic in ('mock-draft:'||r,'mock-draft:'||r2) and e.payload::text ~ (a||'|'||b||'|'||w||'|'||z);
  insert into t(label,got,want) select 'key matches the view', bool_and(e.payload->>'senderKey' = v.member_key::text)::text, 'true' from realtime.messages e join public.mock_draft_messages m on m.id::text=e.payload->>'messageId' join public.mock_draft_member_views v on v.room_id=m.room_id and v.member_id=m.sender_id where e.topic in ('mock-draft:'||r,'mock-draft:'||r2) and e.event='chat';
  insert into t(label,got,want) select 'keys of one member in two rooms', count(distinct member_key)::text, '2' from public.mock_draft_member_views where member_id=b and room_id in (r,r2);
  insert into t(label,got,want) select 'system line has no key', (e.payload->'senderKey')::text, 'null' from realtime.messages e where e.payload->>'messageId'=sys::text;
  insert into t(label,got,want) select 'who may run them', string_agg(distinct q.rolname, ',' order by q.rolname), 'service_role' from pg_proc p cross join pg_roles q where p.pronamespace='public'::regnamespace and p.proname in ('mock_draft_post_message','mock_draft_set_mute') and q.rolname in ('anon','authenticated','service_role') and has_function_privilege(q.oid,p.oid,'execute');
  select 'TOTAL '||count(*)||' FAILED '||count(*) filter (where got is distinct from want)||' :: '||coalesce(string_agg(label||': got '||coalesce(got,'null')||' want '||want, ' ## ' order by n) filter (where got is distinct from want),'') into s from t;
  raise exception '%', s;
end
$test$;
rollback;
```
