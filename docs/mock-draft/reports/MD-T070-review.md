# MD-T070 review: chat send, mute, report, remove

No high findings. 2 medium, 7 low. 0474 is safe to apply after 0471, 0472 and 0473, but
add the M2 and L1 edits first.

## Medium

M1. Invisible characters get past the word filter, and stay in saved messages.
- Where: lib/mock-draft/server/chat.ts line 104 (HIDDEN), names.ts line 24.
- What: only some hidden characters are listed. Variation selectors (U+FE00 to U+FE0F,
  U+E0100 on), Mongolian selectors (U+180B to U+180F) and U+2065 are kept.
- Case: with "darn" blocked, "da", U+FE0F, "rn" looks like "darn" on screen and is sent.
  Reproduced for all three groups. Names have the same hole through hasBlockedWord.
- Fix in chat.ts. The new parts of group 1 keep the selector in a heart or a keycap emoji:

```ts
/** Group 1 is a joiner or selector inside an emoji, which stays. */
const HIDDEN =
  /((?<=[\p{Extended_Pictographic}\p{Emoji_Modifier}\u{FE0F}])\u{200D}(?=\p{Extended_Pictographic})|(?<=\p{Extended_Pictographic})\u{FE0F}|(?<=[0-9#*])\u{FE0F}(?=\u{20E3}))|[\p{Default_Ignorable_Code_Point}\p{Cc}\p{Cf}\p{Cs}\p{Co}\u{2800}]/gu;
```

- Fix in names.ts hasBlockedWord: replace(/\p{Cf}/gu, "") becomes
  replace(/[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu, "").
- Tests: each character above between "da" and "rn" cleans to "darn" and is blocked. A
  heart, a heart on fire, a keycap 1, a pirate flag and a family stay whole. All of this
  passed in a throwaway copy.

M2. A muted person cannot always be unmuted, and a person who has not written cannot be
muted.
- Where: 0474 mock_draft_set_mute, chat.ts setMute, chat/schemas.ts messageBody.
- What: a mute can be named only by a message. The member card has "Mute in this room"
  and "Unmute in this room" (design spec 10.2), and has no message.
- Case: the owner mutes Jo, removes Jo's only message and reloads. mutedKeys still holds
  Jo's key, but no line of Jo's is left, so nothing can undo the mute. The same happens
  once Jo's lines are older than the newest 100.
- Case: a card opened by seat number does not say whose key it is, so the shell cannot
  tell whether that person is muted.
- Fix: also accept the per-room key. It is random and names one person, so it does not
  bring back the seat mistake from MD-T071 H2. SQL edits to 0474:

```sql
-- arguments: add a fifth, last
  p_actor_id uuid,
  p_member_key uuid default null

-- first check in the body
  if p_muted is null or p_actor_id is null or num_nonnulls(p_message_id, p_member_key) <> 1 then
    raise exception 'mock draft mute needs an actor, a choice, and a message or a member key';
  end if;

-- after the select from mock_draft_messages, before "No message here"
    if p_member_key is not null then
      select v.member_id, v.member_key into v_sender_id, v_sender_key
        from public.mock_draft_member_views v
       where v.room_id = p_room_id
         and v.member_key = p_member_key;
    end if;

-- the first refusal
      v_refusal := case when p_member_key is null then 'message_not_found' else 'not_in_room' end;

-- the log detail
    jsonb_strip_nulls(jsonb_build_object('messageId', p_message_id))
```

  Change the signature in the revoke and the grant to (uuid, uuid, boolean, uuid, uuid).
  Run on the in-memory Postgres: the 31 row test and 3 new rows (mute by key, unmute by
  key, a key from another room) all pass.
- Code: the mute and unmute routes take
  z.union([messageBody, z.strictObject({ memberKey: messageId })]). setMute finds the
  author by message or, for a key, from mock_draft_member_views by room_id and member_key,
  then makes the same checks (self, gone). Pass { not_in_room: "That person is not in this
  room." } to callRoom. p_message_id becomes string | null in pending-types.ts.
- Card: add memberKey: string | null to MemberCardData. findPerson returns it: seatOrKey
  itself for a key, or a read of member_views by room_id and member_id for a seat.

## Low

L1. The database checks length but not content.
- Where: 0474 and 0461. A line break or a text direction character is stopped only by
  chat.ts, so a later caller of the function could save one.
- Fix, add to 0474 after the two alter table statements. Both tables are used by nothing
  live and mock_draft_messages has 0 rows. Emoji joiners are allowed. Tested: the 31 rows
  pass and a line break is refused.

```sql
alter table public.mock_draft_messages
  add constraint mock_draft_messages_body_hidden_check
    check (body !~ '[\u0001-\u001F\u007F-\u009F\u200B\u200E\u200F\u2028-\u202E\u2060-\u2069\uFEFF]');
alter table public.mock_draft_message_reports
  add constraint mock_draft_message_reports_reason_hidden_check
    check (reason !~ '[\u0001-\u001F\u007F-\u009F\u200B\u200E\u200F\u2028-\u202E\u2060-\u2069\uFEFF]');
```

L2. A blocked message answers with the code for a bad name.
- Where: chat.ts sendMessage. The sentence is right for a chat message and matches the
  panel's own words. The code is wrong: the contract says "filtered".
- Fix: in results.ts SERVICE_MESSAGES add
  filtered: "That message has a word we do not allow. Change it and send again.",
  in route-kit.ts STATUS add filtered: 400, and in chat.ts return refuse("filtered").
  Correct the comment above sendMessage, chat.test.ts line 211 and the status table in
  chat/routes.test.ts. The shell then passes "filtered" through with no mapping.

L3. The admin is not told that a blocked word also matches inside longer words.
- Where: names.ts hasBlockedWord (plain.includes), app/admin/mock-draft/blocked-words-form.tsx.
- Case: the owner blocks "ass". Every message with "pass" or "class" is refused, in a
  football chat. The plan does not say which way it should work.
- Fix: keep the match and say it in the help text: "One word or phrase per line. Capital
  letters do not matter. A word is also blocked inside a longer word, so a short one can
  stop ordinary words."

L4. Chat moderators cannot moderate in every room.
- Where: access.ts line 65. The permission reads "Remove a chat message or mute a member in
  any room" (plan 11.3), but only mock_draft.manage_rooms opens a started drafters only
  room.
- Case: a moderator with only that permission gets the 404 for such a room.
- Fix: in openRoom, refuse drafters_only only when the caller holds neither
  mock_draft.manage_rooms nor mock_draft.moderate_chat. canManage in read-room.ts still
  asks for manage_rooms, so pause and close do not open up. Correct the header comment.

L5. The room owner can remove a system line by a direct request.
- Where: chat.ts removeMessage. The panel offers no Remove on one, and report and mute
  refuse one.
- Case: an owner erases the line that says they changed a pick. The room record keeps it.
- Fix: call readAuthor before callRoom. Null is message_not_found. isSystem is
  refuse("invalid_input", { message: "Messages from the room cannot be removed." }).

L6. A staff mute does not hold against the room owner. Accept it, and write it down.
- Where: 0474, "not v_owner and exists (...)".
- Case: a moderator mutes Jo, the owner hands Jo the room, and Jo can write again. The
  owner can also undo a staff mute.
- Ruling: right as built. MD-T071 says the owner cannot be muted, and an owner who was
  muted earlier could never undo it. Suspending the account is the site's tool for this.
  The reports page must not promise "Mute in that room" for a message by the room owner.

L7. The room reads the new mute column, so the order of release matters.
- Where: chat.ts readMutedKeys, once wiring edit 3 is in.
- Case: the code goes live before 0474. The read fails, and every owner's room answers 503.
- Fix: apply 0474 before the code that has edit 3 is deployed. Say so in the morning list.

## The 133 row test and 0474

Not an incompatibility. Only the test needs an edit. Run on the in-memory Postgres:
- Before 0474: TOTAL 133 FAILED 0.
- After 0474, unchanged: stops with "null value in column member_key of relation
  mock_draft_mutes". The test adds a mute with no key. No code in the project does that.
- After 0474 with only the key added: 1 failure, "muted: got ok want muted". Room 2 was
  handed to b a few lines earlier, so the test mutes the room owner, whom 0474 now lets
  write on purpose.
- After 0474 with the edit below: TOTAL 133 FAILED 0.

In MD-T038-039-fix.md replace the insert into mock_draft_mutes and the line after it
(lines 314 and 315) with these. They need 0474, so run the original text before it and
this text after it:

```sql
  update public.mock_draft_rooms set watch = 'anyone' where id = r2;
  insert into public.mock_draft_mutes (room_id, member_id, member_key) select v.room_id, v.member_id, v.member_key from public.mock_draft_member_views v where v.room_id = r2 and v.member_id = a;
  x := public.mock_draft_post_message(r2,gen_random_uuid(),'hi',a,'Al'); insert into t(label,got,want) values ('muted',x.status,'muted');
  update public.mock_draft_rooms set watch = 'seated' where id = r2;
```

## Rulings the brief asked for

- senderKey: gen_random_uuid(), made by the database per room and member (0460), with one
  key per person and room. It is not a hash, so knowing an account id does not help.
- Mute: the builder is right. Plan 13.1 has one kind, made by the owner or a moderator for
  the whole room. There is no personal mute, and the list must keep the lines.
- A muted member's old lines: the owner and moderators see them folded, with "Show" and
  "Unmute". Everyone else sees them as before and is not told. The muted member sees their
  own lines and "You are muted in this room."
- Two sends at the same moment: try_claim_rate_limit is one upsert that locks its row, so
  both cannot take the last slot. It is a fixed window, so 16 can pass across its edge.

## Wiring edits

All of these were applied together in a throwaway copy, with M1 and L2. The type check
showed no error from them. 53 test files (the routes, the privacy walker, the room service
and components/mock-draft) passed there, 1032 tests.

1. lib/mock-draft/types.ts, RoomEventPayloads["chat"], after seat:

```ts
    /** The sender's random key in this one room. Null for a system line. */
    senderKey: string | null;
```

   Then drop the "& { senderKey ... }" part of ChatMessage (use-chat-toasts.ts) and
   SpokenChatSource (announce-lines.ts), and in chat.ts:
   export type ChatLine = Omit<RoomEventPayloads["chat"], "v"> & { own: boolean };

2. New file lib/mock-draft/server/mutes.ts. chat.ts already imports member-view.ts, so the
   heartbeat must not import chat.ts, as the build report suggests: that is a circle. Move
   isMuted and isMutedInRoom there unchanged, with import "server-only" and a header.
   Import isMutedInRoom in chat.ts and drop its unused AdminClient import.

3. lib/mock-draft/server/read-room.ts:
   - Delete CHAT_LINES, RoomChatLine and readChat, and the imports left unused:
     RoomEventPayloads, AdminClient, FORMER_MEMBER, toBadge.
   - import { readRoomChat, type ChatLine } from "./chat"; and chat: ChatLine[].
   - In Promise.all, the chat entry becomes readRoomChat(opened.data). It applies the
     reading rule itself. In the answer: chat: chat.lines.
   - Add to me, in the type and in the answer:

```ts
    /** May not write in the chat. */
    muted: boolean;
    /** May remove messages and mute: the owner, or staff who moderate chat. */
    canModerate: boolean;
    /** Sender keys. Null unless canModerate. */
    mutedKeys: string[] | null;

        muted: chat.muted,
        canModerate: chat.canModerate,
        mutedKeys: chat.mutedKeys,
```

4. lib/mock-draft/server/member-view.ts, heartbeat. It answers
   Promise<RoomResult<RoomChange & { muted: boolean }>>, and ends:

```ts
    const beat = await callRoom(admin, "mock_draft_heartbeat", { p_room_id: room.id, p_member_id: caller.userId });
    if (!beat.ok) return beat;
    return ok({ ...beat.data, muted: await isMutedInRoom(admin, room, caller.userId) });
```

5. app/api/mock-draft/routes.test.ts: the names, the vi.mock line and the five CASES in
   MD-T070-build.md item 1 are right as written. With M2, add { memberKey: UUID } to what
   the mute routes accept.

6. app/api/mock-draft/snapshot-privacy.test.ts. "walks every route" now skips the chat
   routes by name. Remove && !file.startsWith("[code]/chat/") and add:

```ts
// beside the other constants. Everyone in the room may read SENDER_KEY.
const SENDER_KEY = "cccccccc-0000-4000-8000-000000000004";
const OWNERS_LINE = "abababab-0000-4000-8000-000000000001";
const MEMBERS_LINE = "abababab-0000-4000-8000-000000000002";

// in setUp, in place of mock_draft_messages
    mock_draft_messages: [
      { id: OWNERS_LINE, sender_id: OWNER, sender_seat: 1, sender_name: "Olive", body: "Good luck" },
      { id: MEMBERS_LINE, sender_id: MEMBER, sender_seat: 2, sender_name: "Max", body: "You too" },
    ].map((line) => ({
      ...line, room_id: ROOM_ID, is_system: false, sender_key: SENDER_KEY, badge_style: null, badge_label: null,
      created_at: "2026-12-31T00:00:00+00:00", removed_at: null,
    })),
    mock_draft_mutes: [
      { room_id: ROOM_ID, member_id: WATCHER, member_key: SENDER_KEY, muted_by: OWNER, created_at: "2026-12-31T00:00:00Z" },
    ],
    mock_draft_message_reports: [],

// add "remove_message", "set_mute" to the rpc list, then this handler
  db.handlers.mock_draft_post_message = (args) => {
    db.tables.mock_draft_messages.push({
      id: args.p_message_id, room_id: ROOM_ID, is_system: false, sender_id: args.p_sender_id, sender_key: SENDER_KEY,
      sender_seat: 2, sender_name: args.p_sender_name, badge_style: null, badge_label: null, body: args.p_body,
      created_at: "2026-12-31T00:01:00+00:00", removed_at: null,
    });
    return answer("ok", { member_id: OWNER, owner_id: OWNER });
  };

// in CASES
  post("chat", { messageId: "abababab-0000-4000-8000-000000000009", text: "Hello" }),
  post("chat/report", { messageId: OWNERS_LINE, reason: "Rude" }),
  post("chat/remove", { messageId: MEMBERS_LINE }, { as: OWNER }),
  post("chat/mute", { messageId: MEMBERS_LINE }, { as: OWNER }),
  post("chat/unmute", { messageId: MEMBERS_LINE }, { as: OWNER }),

// a new test
it("tells who is muted to the owner only, by room key", async () => {
  setUp();
  m.userId = MEMBER;
  expect(await expectNothingPrivate(await send(room("")))).toContain('"mutedKeys":null');
  m.userId = OWNER;
  expect(await (await send(room(""))).text()).toContain(`"mutedKeys":["${SENDER_KEY}"]`);
});
```

## Checks

- npx tsc --noEmit -p . : clean.
- npx eslint lib/mock-draft/server/chat.ts app/api/mock-draft : clean.
- npx vitest run lib/mock-draft/server app/api/mock-draft : 698 passed, 7 skipped, 1
  failed ("lists every route file", which wiring edit 5 fixes).
- Live database, one read-only query: mock_draft_mutes and mock_draft_messages have 0 rows,
  and 0471, 0472 and 0473 are not applied yet. Nothing was written.

## Not verified

- Anything on the live database: Realtime delivery, and two sends or a mute and a send on
  real separate connections. The in-memory Postgres has one connection.
- The M2 route, service and card code, and the L3 to L5 fixes, were not built or run.
