# MD-T038 and MD-T039 build report: draft functions and the live channel policy

The functions and the policy are on the live database, but no draft has been run
through them there yet. An updated behavior test passed on a local copy only. Treat the
live functions as untested until it runs there too.

## Waiting for the morning

- 0468_mock_draft_functions.sql and 0469_mock_draft_realtime_policy.sql: APPLIED.
- 0471_mock_draft_undo_order.sql and 0472_mock_draft_function_fixes.sql: NOT APPLIED.
- The full run list, in order, with the current behavior test, is in
  MD-T038-039-fix.md.

## Decisions for the lead

1. Presence cannot be sent yet. The brief said no INSERT policy for members, and the
   research document has one, for presence only. I left it out, because adding it
   later is easy and removing it needs the owner. Without it a browser's track() is
   refused, so MD-T052 must not call track(). last_seen_at from the heartbeat still
   works. To add presence, use a new migration:

```sql
create policy mock_draft_presence_insert on realtime.messages
  for insert to authenticated
  with check (
    extension = 'presence'
    and (select public.mock_draft_topic_open())
  );
```

2. Settled: mock_draft_edit_lobby changes the lobby settings (after 0472).
3. "Seated members only" is strict, in the lobby too. A person with the link and no
   seat cannot join the live channel until they claim one, so their page polls. The
   room owner can always listen, seated or not. A browser that joined while watching
   was allowed keeps receiving until its token is refreshed.

## Function contract

This describes the functions as they will be once 0471 and 0472 are both applied.
"(after 0472)" marks everything that differs from the live database today, whichever of
the two files changes it.

Call them with the service client: supabase.rpc(name, args). lib/database.types.ts has
them all except mock_draft_edit_lobby (after 0472): see "Hand typed until the morning"
at the end of this contract. Every one except the two lease functions returns one mock_draft_result
object, not an array. Every field can be null:

- status: "ok" or a refusal below.
- The room after the call: version, room_status (lobby, live, paused, complete,
  closed), current_pick_no, deadline_at, paused_remaining_ms.
- Only where it applies: pick_no, seq, picked_at, seat, member_key.

A refusal changes nothing and sends nothing. The one exception is set_autopick, noted
below. An `error` from rpc means a mistake in the caller or a broken rule, never a
normal refusal:

- P0001: a missing room id, an unknown action or maker, a missing start option, a
  room whose seat rows do not match its teams, an automatic pause or close with no
  idleSeconds of 1 or more (after 0472), or a lobby edit with a setting missing (after
  0472).
- 23514: a value outside a table check, such as a name that is too long. An actor name
  over 80 characters, in any function that sends an event (after 0472). A team count
  outside 2 to 16 in a lobby edit (after 0472).
- 40P01: a deadlock with an account being deleted. Rare. Retry the call once.
- 23503: an unknown player or member.
- 22P02: a value that is not a uuid or a number.

Refusals any function can return: room_not_found, room_closed, and room_lobby,
room_live, room_paused or room_complete when the action does not fit that status.

Every event raises the version by one. "Then" below means a second event with the
next version. Actor names are public display names, passed by the caller. actor ids
are account ids and are never sent to a browser.

Every state event and every pick_removed event carries lastPickNo (after 0472): the pick
that "undo" takes back next, or null when there is none. A pick event does not carry it:
the browser sets it to that event's pickNo. pick_changed leaves it alone. The state read
must return it too, from the same order: the room's row with the newest created_at, then
the highest pick_no. Never work it out from seq or pickedAt.

### mock_draft_commit_pick

Args: p_room_id, p_expected_pick_no, p_entry, p_made_by, p_actor_id?, p_actor_seat?,
p_actor_name?, p_force? (false).

- p_expected_pick_no is the pick number the browser showed and sent. Never fill it from
  the room the server just read, and never retry with a newer one: that is how a double
  click drafts twice when a team has two picks in a row. Any other number, or none,
  answers pick_moved. The same goes for "Pick for" and "Let the computer pick". The check
  is live today. Only the worker and the tick use the number they read.
- Room must be live. p_entry is what savedPickFields(entry) returns. The caller checks
  that the entry is in the pool.
- p_made_by "member": needs p_actor_id and p_actor_seat. "owner": needs p_actor_id, and
  any seat may be on the clock. "computer": an empty team or a team on autopick.
  "timer": a person whose time ran out.
- "computer" and "timer" need CPU autopick on and a passed deadline. A computer team
  with no deadline counts as due.
- p_force true with p_actor_id is "Let the computer pick". It works before the time and
  with CPU autopick off. The actor must be the room owner, or it answers not_owner (after
  0472).
- p_force true with no p_actor_id is the worker when nobody is present. It skips the time
  but not the switch: with CPU autopick off it answers not_due (after 0472).
- The worker and the tick never pass p_actor_id, not even the id of the member whose
  browser sent the tick: with "computer" or "timer", any actor who is not the room owner
  is refused with not_owner (after 0472).
- Refusals: pick_moved, not_your_turn, not_your_seat, not_owner, not_due, player_taken,
  entry_not_in_room, no_rookie_picks_left.
- Returns pick_no, seq, picked_at, seat.
- Sends pick. Then seat ("auto") if autopick changed. The second missed pick in a row
  turns autopick on, and the member's own pick turns it off.
- After the last pick the room is complete. nextPickNo is null and there is no state
  event. The caller deletes the pool snapshot.

### mock_draft_change_pick

Args: p_room_id, p_pick_no, p_entry, p_actor_id, p_actor_name?.

- Live or paused, owner only. Refusals: not_owner, pick_not_made, unchanged,
  player_taken, entry_not_in_room, no_rookie_picks_left.
- The pick gets a new seq and picked_at, made_by "owner" and changed true.
- Sends state (paused) first if the room was live, then pick_changed. The room stays
  paused.

### mock_draft_remove_picks

Args: p_room_id, p_action, p_pick_no, p_actor_id, p_actor_name?.

- p_action "remove" (one pick), "undo" (the last one made) or "rewind" (that pick and
  every later one).
- For undo, p_pick_no is the lastPickNo the screen named, sent by the browser. If another
  pick is the last one, or the number is null, it answers pick_moved and removes nothing
  (after 0472). Today the number is ignored and the pick with the highest seq goes.
- The last pick is the one really made last. A changed pick does not become the last one,
  and a refilled pick does (after 0472).
- Live or paused, owner only. Refusals: not_owner, pick_not_made, pick_moved (undo only, after 0472).
- Sends state (paused) first if the room was live, then pick_removed, with
  lastPickNo as it is after the removal (after 0472). Then state again if another pick is on the clock now, with its full time in pausedRemainingMs.
- The next pick is always the lowest number with no pick, so after a refill the draft
  goes back to where it was.

### mock_draft_set_state

Args: p_room_id, p_action, p_actor_id?, p_actor_name?, p_automatic? (false),
p_options? ({}).

| p_action | From | Who | p_options | Extra refusals |
| --- | --- | --- | --- | --- |
| start | lobby | owner | cpuWeights, cpuPlans, rookiePickValues?, poolFor (after 0472) | not_owner, no_pool, settings_moved (after 0472) |
| pause | live | caller decides | idleSeconds, when automatic (after 0472) | not_due (after 0472) |
| resume | paused | caller decides | | |
| settings | lobby, paused | owner | pickTimerSeconds?, cpuAutopick?, cpuPickSpeedSeconds? | not_owner, unchanged |
| reset_clock | live, paused | owner | | not_owner |
| expire_clock | live | server only | | not_due |
| hand_over | lobby, live, paused | owner | seat, displayName (after 0472) | not_owner, seat_empty, seat_moved (after 0472), unchanged |
| close | lobby, live, paused | caller decides | idleSeconds, when automatic (after 0472) | not_due (after 0472) |

- Each sends one state event. "Caller decides": the route must check that this is the
  owner, a moderator or the worker.
- p_automatic true with pause or close needs idleSeconds, the whole number of seconds
  from the settings (hours times 3600). It is checked again under the lock and answers
  not_due when a member was seen in the room within that time. A close also answers
  not_due when the draft is live or anything happened in the room within that time (after
  0472). An owner's or moderator's own pause or close leaves p_automatic false and needs
  none.
- start: always send poolFor, the settings the pool was built from, exactly
  { formatSlug, teams, lineup, rookiePicks, rookieRounds, rookieClassYear }. Copy them from
  the same room row the pool was built from. If the room has other settings now it answers
  settings_moved: build the pool again and try once more (after 0472). The function allows
  poolFor to be left out, but then a stale pool is not noticed.
- hand_over: always send displayName, the name the owner's screen showed for that seat. If
  someone else sits there now it answers seat_moved (after 0472).
- start: save the pool row first. The projection source is copied from it. cpuPlans maps
  every seat number, as text, to resolveCpuPlan("mix", roomId, seat). Pass all of them,
  also for people. The function uses a team's own plan unless it is "mix". That way a
  seat that changes hands or is shuffled during the start still gets a plan.
- start shuffles the seats itself when seat_order is random. The event has no seats, so
  a browser must read state again when the room goes from lobby to live, and load the
  pool.
- resume gives back the time left at the pause. If there was none, a team the computer
  may pick for gets a new clock.
- settings keeps the time left, unless the full time of the current pick changed or no
  time was stored.
- expire_clock is for a room with CPU autopick off whose deadline has passed. It clears
  the deadline. The tick route and the worker call it.
- close on a finished draft is refused, so its results stay.

### mock_draft_edit_lobby (after 0472)

Args: p_room_id, p_settings, p_actor_id, p_actor_name?. The whole function is new.

- Lobby, owner only. p_settings has every setting, already checked by
  validateRoomSettings, with rookieClassYear added and draftKind left out: roomName,
  formatSlug, teams, rounds, lineup, draftOrder, seatOrder, pickTimerSeconds, cpuAutopick,
  cpuPickSpeedSeconds, rookiePicks, rookieRounds, rookieClassYear, watch, chat. A null is
  sent as null. A missing key is an error.
- Refusals: not_owner, unchanged, too_many_people (more people than the new team count).
- Fewer teams removes empty seats from the end. A person in one of them moves to the
  lowest open seat. More teams adds computer seats.
- Sends one state event, no seat events. Its settings hold every setting that changed,
  under the names above. A state event in the lobby with any setting in it means the
  browser reads state again, because seats may have moved.
- For the three live settings alone, mock_draft_set_state "settings" still works.

### Seats

- mock_draft_claim_seat(p_room_id, p_seat, p_member_id, p_display_name, p_team_name?,
  p_badge_style?, p_badge_label?, p_badge_role_name?). Lobby, live or paused, also over a
  computer team. Makes the member's view row if it is missing. Refusals: already_seated
  (seat holds the one they have), seat_not_found, seat_taken. Returns seat and
  member_key. Sends seat "take".
- mock_draft_vacate_seat(p_room_id, p_seat, p_action, p_actor_id, p_actor_name?).
  p_action "leave" by the member or "open" by the owner. Refusals: not_owner, seat_empty,
  not_your_seat. Sends seat with that action.
  For "open", the route compares the name in the seat with the one the screen showed just
  before the call.
- mock_draft_set_autopick(p_room_id, p_seat, p_autopick, p_action, p_actor_id,
  p_actor_name?). p_action "autopick" by the owner, or "auto" with false when the member
  comes back. Call "auto" on any action a seated member takes. "unchanged" still resets
  the count of missed picks. Refusals: not_owner, seat_empty, not_your_seat. Sends seat.
- mock_draft_edit_seat(p_room_id, p_seat, p_changes, p_actor_id, p_actor_name?). p_changes
  is teamName and/or displayName by the member in the seat, or cpuPlan by the owner in
  the lobby, never both kinds. Refusals: seat_not_found, not_owner, seat_taken,
  not_your_seat. Sends seat "edit".
- mock_draft_order_seats(p_room_id, p_from, p_actor_id, p_actor_name?). Lobby, owner only.
  p_from has one number per seat: seat i gets the team that was in seat p_from[i].
  Refusals: not_owner, bad_order. Sends seat "edit" for each seat that changed.
- For claim, vacate and set_autopick: if that team is on the clock, its time starts
  again. Then a state event carries the new deadline.

### Chat

- mock_draft_post_message(p_room_id, p_message_id, p_body, p_sender_id?, p_sender_name?,
  p_badge_style?, p_badge_label?, p_badge_role_name?). Works in every open status,
  complete too. Leave out the sender for a system line: name teams by seat number in it.
  Refusals: chat_off, not_in_room, muted (none of these for a system line),
  duplicate_message. Sends chat.
- System lines are not written by the other functions. The route posts them after an
  owner action, because the words need player names.
- mock_draft_remove_message(p_room_id, p_message_id, p_actor_id). The caller decides who
  may. Also works in a closed room. Refusals: room_not_found, message_not_found. Also
  deletes the stored live event that holds the text (after 0472). Sends chat_removed.

### Heartbeat and lease (no event, no version change)

- mock_draft_heartbeat(p_room_id, p_member_id). Updates last_seen_at on the seat and
  then the view, the order an account deletion uses (after 0472), and does not lock the room. Needs a view row, or answers not_in_room. Returns the
  version, so it can also serve as the slow version check.
- try_acquire_mock_draft_lease(p_room_id, p_seconds? (30, held to 5 to 300), p_token?)
  returns the token as text, or null when another worker holds the lease. Pass the token
  to renew.
- release_mock_draft_lease(p_room_id, p_token) returns true if it was still held.

### Room events log

mock_draft_room_events gets a row for: room.start, room.pause, room.resume,
room.settings, room.reset_clock, room.hand_over, room.close, room.complete, pick.owner,
pick.force_computer, pick.change, pick.remove, pick.undo, pick.rewind, seat.take,
seat.leave, seat.open, seat.autopick, chat.remove.

### mock_draft_topic_open()

Used by the policy mock_draft_messages_select on realtime.messages. No argument. True for
a signed-in, unsuspended member on an open room's topic who may watch it.

### Hand typed until the morning

No existing function changes its arguments or its return type, so their generated types
stay right. What the generated file does not have yet:

```ts
// REMOVE WHEN TYPES ARE REGENERATED: Database["public"]["Functions"]["mock_draft_edit_lobby"]
interface MockDraftEditLobbyArgs {
  p_room_id: string;
  p_settings: Json; // a LobbySettingsInput
  p_actor_id: string;
  p_actor_name?: string;
}
type MockDraftEditLobbyReturns = Database["public"]["CompositeTypes"]["mock_draft_result"];
```

The generator types jsonb as Json and status as string, so these shapes stay written by
hand after the morning too:

```ts
// p_settings of mock_draft_edit_lobby
type LobbySettingsInput = Omit<RoomSettings, "draftKind"> & { rookieClassYear: number | null };

// p_options of mock_draft_set_state, by p_action
interface StartOptions {
  cpuWeights: CpuWeights;
  cpuPlans: Record<string, ResolvedCpuPlan>; // every seat number as text
  rookiePickValues?: (number | null)[];
  poolFor: {
    formatSlug: string;
    teams: number;
    lineup: LineupSlots;
    rookiePicks: boolean;
    rookieRounds: number;
    rookieClassYear: number | null;
  };
}
interface HandOverOptions { seat: number; displayName: string }
interface AutomaticOptions { idleSeconds: number } // pause and close with p_automatic true

// Refusals that are new, or new for that function
type EditLobbyRefusal = "not_owner" | "unchanged" | "too_many_people"; // and the room_* ones
type StartRefusal = "not_owner" | "no_pool" | "settings_moved";
type HandOverRefusal = "not_owner" | "seat_empty" | "seat_moved" | "unchanged";
type AutomaticRefusal = "not_due";

// Changes to RoomEventPayloads in lib/mock-draft/types.ts (not made by this task)
//   pick_removed: add  lastPickNo: number | null
//   state:        add  lastPickNo: number | null
//   state:        settings becomes  Partial<Omit<RoomSettings, "draftKind"> & { rookieClassYear: number | null }>
```

Until 0471 and 0472 are applied, the live functions ignore poolFor, displayName and
idleSeconds, and lastPickNo is missing from the events, so a browser must read a missing
lastPickNo as "read state".

## Decisions taken where the plan was silent

- A person keeps their pick timer when CPU autopick is off. Only an empty team then has
  no clock. The design spec shows a clock for that team in its banner table (lines 509
  and 510), so those two texts need a "no clock" form.
- Ownership and the member in the seat are checked again under the lock, so a handover or
  a seat change between the route's check and the call cannot slip through.
- A computer or timer pick is refused before its time, so a pick decided before the owner
  reset the clock does not land after it.
- mock_draft_set_autopick, mock_draft_edit_seat and mock_draft_order_seats were not named
  in the brief. The events "autopick", "auto" and "edit" need something in the database
  to send them.
- Following the owner's 72 hour decision, 0468 replaces the comment on closed_at that said
  24 hours. The comment in the 0467 file is history and was left alone.

## Why two picks cannot both win (by reasoning, not yet by test)

- Each commit locks the room row before it reads anything. The second call waits, then
  reads the room as the first left it, sees another pick number and answers pick_moved.
- If that ever failed, the tables refuse the second row: the pick number, the seq and the
  player are each unique in a room.
- Every function that writes picks or seats takes the room lock first, so they run one
  after another. The heartbeat writes one seat row and then one view row (after 0472) and
  never waits for the room.

## Checks

- Catalog, live: 14 functions run by service_role only; 21 internal helpers nobody else
  can run; mock_draft_topic_open run by authenticated only. All 36 set search_path. The
  15 public ones are security definer. anon can run none.
- realtime.messages has one policy, SELECT for authenticated. No INSERT policy.
- The seat order helper, for 3 teams and 6 rounds, was checked by hand against the rule
  in order.ts for snake, third round reversal and linear.
- lib/database.types.ts regenerated and formatted. The diff holds only the new functions
  and type, plus a computed field mock_draft_int_next_pick on the rooms Row type. The
  service role cannot read that field: never select it.
- npx tsc --noEmit -p . : clean. eslint on the race script: clean.

## Unverified

- All behavior on the live database. The updated test passes on a local in-memory Postgres
  with 0471 and 0472 (see MD-T038-039-fix.md).
- Two real sessions racing.
- A real member joining over a websocket.

## Files

- Created: supabase/migrations/0468_mock_draft_functions.sql,
  0469_mock_draft_realtime_policy.sql, 0471_mock_draft_undo_order.sql,
  scripts/mock-draft-race-check.ts
- Changed: lib/database.types.ts

## Behavior test

Replaced by the one in MD-T038-039-fix.md, which matches the functions after 0472.
