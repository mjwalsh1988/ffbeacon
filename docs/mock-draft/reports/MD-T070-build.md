# MD-T070 build report: chat send, mute, report, remove

The chat server is built. Migration 0474 is saved and not applied. It ran without an
error on a throwaway in-memory Postgres after 0456 to 0473, and the behavior test at the
end passed there. Nothing was written to the live database (one read-only query was sent).

One existing test fails because of this work, and I was not allowed to edit it: see
"Needs a small edit by the lead", item 1.

## Files

- Created: supabase/migrations/0474_mock_draft_chat.sql
- Created: lib/mock-draft/server/chat.ts and chat.test.ts
- Created: app/api/mock-draft/[code]/chat/: route.ts, report/route.ts, remove/route.ts,
  mute/route.ts, unmute/route.ts, schemas.ts, routes.test.ts
- Changed: lib/mock-draft/server/pending-types.ts (additive)

## What 0474 does

- mock_draft_post_message, same arguments: the chat event now carries senderKey, the
  sender's member_key in that room. It is random, not made from the account id, and
  different in every room.
- mock_draft_set_mute(p_room_id, p_message_id, p_muted, p_actor_id), new. It works out the
  person from the message. No event is sent.
- mock_draft_mutes.member_key, new, not null. The table has 0 rows today.
- mock_draft_message_reports.reason, new, optional, 200 characters at most.
- Removing needed nothing new: mock_draft_remove_message (0472) sends chat_removed.

## Needs a small edit by the lead

These files were off limits to me.

1. app/api/mock-draft/routes.test.ts, "lists every route file" FAILS: it wants every route
   in its own table. Add to names: "sendMessage", "reportMessage", "removeMessage",
   "muteSender", "unmuteSender". Add
   vi.mock("@/lib/mock-draft/server/chat", () => m.service);
   and these to CASES:

```ts
withBody("chat", "sendMessage", { messageId: UUID, text: "Hi" }, [{}, { messageId: "1", text: "Hi" }, { messageId: UUID, text: "x".repeat(2001) }, { messageId: UUID, text: "Hi", seat: 2 }]),
withBody("chat/report", "reportMessage", { messageId: UUID, reason: "Rude" }, [{}, { messageId: UUID, reason: 5 }]),
withBody("chat/remove", "removeMessage", { messageId: UUID }, [{}, { messageId: "1" }], { args: [CODE, UUID] }),
withBody("chat/mute", "muteSender", { messageId: UUID }, [{}, { messageId: "1" }], { args: [CODE, UUID] }),
withBody("chat/unmute", "unmuteSender", { messageId: UUID }, [{}, { messageId: "1" }], { args: [CODE, UUID] }),
```

   The chat routes already pass the same checks in their own routes.test.ts.
2. lib/mock-draft/types.ts, RoomEventPayloads["chat"]: add senderKey: string | null.
3. lib/mock-draft/server/read-room.ts: the snapshot still uses its own readChat, which has
   no senderKey. Replace that function with readRoomChat(opened.data) from chat.ts, which
   applies the same reading rule itself. Use its lines as chat, and put its muted,
   canModerate and mutedKeys under me. RoomChatLine becomes ChatLine from chat.ts.
4. lib/mock-draft/server/member-view.ts, heartbeat: add muted to an ok answer, from
   isMutedInRoom(admin, room, caller.userId) in chat.ts.

## For the room shell (MD-T052)

Events
- chat: { v, messageId, seat, senderKey, name, badge, text, sentAt }. A system line has
  name, senderKey, seat and badge null.
- chat_removed: { v, messageId }.
- Muting sends no event and does not raise the version. The muted member learns it from
  the heartbeat or a state read (edits 3 and 4), or from a refused send.

Routes. All are POST under /api/mock-draft/CODE, with the usual header and answers.
- /chat. Body { messageId, text }. data is the saved line: the chat event's fields without
  v, plus own.
- /chat/report. Body { messageId, reason? }. data { reported: true }. A repeat is fine.
- /chat/remove. Body { messageId }. data RoomChange. Owner or chat moderator.
- /chat/mute and /chat/unmute. Body { messageId }. data { muted }. The same people. A
  repeat is fine.

Mapping a refused send to the panel, by code
- rate_limited, muted: as they are. room_closed: "closed". name_not_allowed: "filtered".
- failed (503): "failed", so the same id is used for the retry. One case has its own
  sentence, "Chat is not working right now. Your message was not sent.", when the blocked
  words cannot be read. Pass that one as { problem }.
- chat_off, not_in_room, invalid_input, message_not_found: { problem: error }.
- For remove, treat message_not_found as done.

## Decisions

- There is one kind of mute. The plan has no private one: the owner or a moderator mutes a
  person in the room for everyone. So the brief's "excluding lines from members the reader
  muted" is NOT done. The reviewed chat screen folds those lines from mutedKeys and offers
  Show and Unmute on them, and it reads a line missing from a state read as "Message
  removed", so leaving them out would be wrong there.
- The room owner cannot be muted. A mute from before someone became the owner does not stop
  them. A muted moderator cannot unmute themself.
- Order of checks: text, room, chat on, drafters only, muted, word list readable, id
  already stored, member limit, room limit, word filter, save. A retry of a saved message
  costs no slot. A filtered message does cost one.
- The member limit counts across all rooms together. The count starts at the first message
  and resets after the window, as every limit on the site does.
- A blocked word answers name_not_allowed, because results.ts has no "filtered" code and
  was off limits.
- A removed message can still be reported, so an owner cannot hide it from staff by
  removing it first.
- A watcher whose name is missing or has a blocked word writes as "Scout-xxxx", as on the
  member card. Someone who first opens a finished room cannot write in it.
- Chat moderators without mock_draft.manage_rooms still cannot open a started drafters only
  room, because access.ts lets in only manage_rooms. The reports page (MD-T073) should act
  by room id and not through these routes, for that and for closed rooms.
- Retention needs nothing: cleanup.ts already deletes lines after retention.chatDays, and
  reports go with them.

## Checks

- npx tsc --noEmit -p . : clean.
- npx eslint on every file above: clean.
- vitest on the two new test files: 84 passed.
- vitest on app/api/mock-draft, lib/mock-draft/server, lib/permissions, every guard and
  naming test, the suspension tests and the migration tests: 851 passed, 7 skipped, 1
  failed (item 1 above).
- 0474 on the in-memory Postgres: TOTAL 31 FAILED 0. That is one connection and stand-ins
  for auth and Realtime. It proves the syntax and the logic, not the live service.

## Unverified

- Anything on the live database, a real event reaching a browser, and two members sending
  at the same moment on real connections.

## Waiting for the morning

1. Run the 133 row behavior test in MD-T038-039-fix.md (its step 4) BEFORE applying 0474.
   After 0474 that test stops with an error: it adds a mute with no member_key, and it
   expects a muted room owner to be refused.
2. Apply supabase/migrations/0474_mock_draft_chat.sql with apply_migration, name
   mock_draft_chat, after 0471, 0472 and 0473. A function in it holds a delete (unmute), so
   it may ask to confirm. Applying it deletes nothing.
3. Regenerate lib/database.types.ts. Then in pending-types.ts remove mock_draft_set_mute,
   mock_draft_remove_message, PendingReportColumns and PendingMuteColumns, add both function
   names to RoomFunction in results.ts, and drop the two casts in chat.ts (the
   "member_key" select and the report upsert).
4. Run the test below as one execute_sql call. It ends with an error on purpose, which
   rolls everything back. Good is "TOTAL 31 FAILED 0".
5. The grants list in step 7 of MD-T038-039-fix.md then has 16 service_role rows, not 15.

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

  v_ver := x.version;
  x := public.mock_draft_set_mute(r,m2,true,a); insert into t(label,got,want) values ('mute the watcher, no event',x.status||(x.version-v_ver),'ok0');
  x := public.mock_draft_set_mute(r,m2,true,a); insert into t(label,got,want) values ('mute twice',x.status,'unchanged');
  insert into t(label,got,want) select 'mute holds the room key', (mu.member_id=w and mu.member_key=v.member_key and mu.muted_by=a)::text, 'true' from public.mock_draft_mutes mu join public.mock_draft_member_views v on v.room_id=mu.room_id and v.member_id=mu.member_id where mu.room_id=r;
  x := public.mock_draft_post_message(r,gen_random_uuid(),'hi',w,'Wes'); insert into t(label,got,want) values ('muted writes',x.status,'muted');
  x := public.mock_draft_set_mute(r,m2,false,a); insert into t(label,got,want) values ('unmute',x.status,'ok');
  x := public.mock_draft_set_mute(r,m2,false,a); insert into t(label,got,want) values ('unmute twice',x.status,'unchanged');
  x := public.mock_draft_post_message(r,gen_random_uuid(),'hi',w,'Wes'); insert into t(label,got,want) values ('writes again',x.status,'ok');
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
  x := public.mock_draft_remove_message(r,m1,a); insert into t(label,got,want) values ('remove',x.status,'ok');
  x := public.mock_draft_set_state(r,'close',b);
  x := public.mock_draft_set_mute(r,m2,true,b); insert into t(label,got,want) values ('mute in a closed room',x.status,'room_closed');
  insert into t(label,got,want) select 'log', string_agg(action, ',' order by created_at), 'chat.mute,chat.unmute,chat.mute,chat.remove' from public.mock_draft_room_events where room_id=r and action like 'chat.%';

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
