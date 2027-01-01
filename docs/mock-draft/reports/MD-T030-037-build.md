# MD-T030 to MD-T037 build report: mock draft tables

Eight additive migrations, 0456 to 0463, are applied to the live project. They
make 11 tables, all service role only. No row of test data was left behind.

## Schema contract (read this instead of the SQL)

"?" means nullable. Every time is timestamptz. Tables marked (u) have
updated_at kept by the set_updated_at trigger. Includes the fixes in 0467.

mock_draft_settings (u), 0456
- id text, always 'global'. settings jsonb. created_at, updated_at, updated_by?.
- settings is seeded with: feature.enabled false; limits.openRoomsPerMember 3,
  limits.lobbyIdleHours 24; chat.messagesPerMember 8, chat.windowSeconds 30;
  cpuWeights {} (only what an admin changed); rookieClassYear null (use the
  calendar); injury.minGamesPerSeason 2, injury.repeatSeasons 2,
  injury.highRiskGames 12; retention.chatDays 30, retention.unusedRoomHours 24;
  blockedWords [].
- feature.enabled must be present and a boolean. Code defaults fill any other
  missing key.

mock_draft_rooms (u), 0457
- id uuid (secret, never in a link). share_code text, unique, 10 characters of
  0-9 and a-z. The app makes it, with a secure random source.
- owner_id?, created_by? (auth.users, set null).
- Settings: name (1 to 60), draft_kind, format_slug, teams, rounds, lineup jsonb
  (all eight slot keys, each value a whole number 0 to 9, 0467), draft_order, seat_order, pick_timer_seconds? (null is no
  timer), cpu_autopick, cpu_pick_speed_seconds, rookie_picks, rookie_rounds,
  rookie_class_year? (required when rookie_picks), watch, chat. No defaults, so
  an insert must give all of them.
- State: status (lobby, live, paused, complete), closed_at? (null is open),
  current_pick_no?, pick_deadline_at?, paused_remaining_ms?, version bigint
  (starts at 1), pick_seq integer (starts at 0).
- Lease: lease_token?, lease_expires_at?. Both set or both null.
- Kept for results: rookie_pick_values numeric[]? (at most 64, 1.01 first, a null
  entry has no market value), projection_source?.
- cpu_weights jsonb object? (0467): the full merged weights, frozen at start.
  Null only in the lobby; every other status needs it, so the start function sets
  it in the same statement as the status. Plans are per seat in
  resolved_cpu_plan.
- last_activity_at, started_at?, completed_at?, created_at, updated_at.
- Rules an update must satisfy, in the same statement:
  - current_pick_no is set exactly when status is live or paused.
  - pick_deadline_at only when live and not closed. Pause, finish and close must
    clear it.
  - paused_remaining_ms only when paused.
  - started_at is null exactly in the lobby. completed_at is set exactly when
    complete.
  - pick_seq and version can never be lowered (trigger, error 23514).
- Indexes: share_code; (status, pick_deadline_at) for open live rooms; (owner_id,
  last_activity_at desc); created_by; last_activity_at where pick_seq = 0; last_activity_at for open rooms
  that are not complete (mock_draft_rooms_open_idle_idx, 0467).
- Rules for the app: when a member's time runs out and cpu_autopick is off,
  clear pick_deadline_at under the room lock. Read clock_timestamp() after taking
  the lock for every deadline and "has it passed" check. Owner edits stop at the
  last pick. Cleanup may close, never delete, a paused room idle for 24 hours,
  and may delete only a room with pick_seq 0.

mock_draft_seats (u), 0458
- Key (room_id, seat). seat 1 to 16. Insert every seat when the room is created;
  the column defaults make a computer seat with plan 'mix'.
- member_id?, member_key? uuid, is_computer, display_name? (80), badge_style?,
  badge_label?, badge_role_name?, team_name? (30), cpu_plan?, resolved_cpu_plan?,
  autopick, consecutive_timeouts, last_seen_at?, created_at, updated_at.
- A member seat needs member_id, member_key and display_name, is_computer false
  and cpu_plan null. A computer seat needs a cpu_plan and has no member fields.
- The badge is three values or none.
- One seat per member per room: mock_draft_seats_one_per_member, deferrable.
- The start function locks the room row, then all its seat rows (select for
  update), then reads them, and fills resolved_cpu_plan for every computer seat.
  A null plan on a computer seat drafts as balanced.

mock_draft_picks (u), 0459
- Key (room_id, pick_no). round, seat, seq, picked_at, made_by (member, computer,
  timer, owner), player_id?, rookie_class_year?, player_name?, player_position?,
  nfl_team?, overall_rank?, value?, changed, created_at, updated_at.
- Exactly one of player_id and rookie_class_year. A player needs player_name,
  player_position and overall_rank. A rookie pick has none of the saved fields.
- Unique (room_id, seq). Unique (room_id, player_id) where a player is set
  (mock_draft_picks_room_player_key).
- (room_id, seat) must be a real seat.
- picked_at defaults to clock_timestamp() (0467). Set it from clock_timestamp()
  after the room lock, never now().

mock_draft_room_pools, 0460
- room_id key, pool jsonb (the entries array), projection_source, adp_as_of date?,
  captured_at. formatSlug comes from the room.

mock_draft_member_views (u), 0460
- Key (room_id, member_id). member_key uuid, made by default.
- Order: order_id (values, adp, name, my_board, staff_board), order_format_slug?
  (only with values, null is the room's format), order_board_id? (set null when
  the board is deleted).
- Import: imported_player_ids uuid[]?, imported_tier_breaks integer[]?,
  imported_label?, imported_at? are set together or all null. Use {} for no
  tiers. imported_tier_labels jsonb? is optional. Both board orders need an
  import.
- queue text[] of entry ids (at most 500, not checked against the pool).
- announce_picks (all, before_mine, off), announce_clock, announce_chat (all,
  when_closed, off), tray_stop? (collapsed, half, tall), confirm_draft,
  announce_shortcut boolean (default true, Shift and R, 0467), last_seen_at?, created_at, updated_at.
- Keep order_board_id for as long as the import from that board is kept, also
  after switching to another order. When it goes from a value to null with the
  same order_id and imported_at, a trigger sets imported_label to "Imported
  rankings" (0467).

mock_draft_messages, 0461
- id, room_id, is_system, sender_id?, sender_key?, sender_seat? (null for a
  watcher), sender_name?, badge_style?, badge_label?, badge_role_name?, body
  (1 to 280), created_at, removed_at?, removed_by?.
- sender_id, sender_key and sender_name are set together. A system line has no
  sender and no seat. Index (room_id, created_at desc, id desc).
- A system line names a team by seat number in its body, never a person's name.

mock_draft_message_reports, 0461
- id, message_id, reporter_id?, created_at, resolved_at?, resolved_by?,
  resolution? (removed, muted, no_action). One report per member per message.

mock_draft_mutes, 0461
- Key (room_id, member_id). muted_by?, created_at.

mock_draft_room_events, 0462
- id, room_id, room_version, actor_id?, actor_seat?, action (lower case, dots
  allowed), detail jsonb object, created_at.

mock_draft_public_boards (u), 0463
- board_id key, publisher_id, label (1 to 60), published_at, updated_at.

## Notes for the function tasks

- seq: raise mock_draft_rooms.pick_seq by one under the room lock and use the
  result. A removal must not lower it.
- Cleanup may delete a room only where pick_seq = 0. The database refuses to
  delete any room that has picks: the picks foreign keys are restrict.
- Claiming a seat: make sure the member has a view row, then copy its member_key
  to the seat. The key then stays the same for a watcher who sits down.
- The seat and key constraints are deferrable, so one update can shuffle all
  seats (tested). They cannot be an "on conflict" target. Lock the room row and
  check instead.
- Leaving or opening a seat: set member_id to null and nothing else. The trigger
  clears the name, badge, team name, key, autopick, timeouts and last seen. It
  makes a computer team: mix in the lobby, balanced after the start.
- Stalled clock case: an account deleted in a live room with no timer, while that
  member is on the clock, leaves a computer team with no deadline. The trigger
  does not touch the room, to avoid a deadlock. The worker (MD-T042, MD-T044)
  should also look for open live rooms with no deadline whose seat on the clock
  is a computer, when cpu_autopick is on.
- Finished seats of a deleted account have is_computer false and no name. Show
  words such as "Former member". If a finished room is ever reopened, turn such
  a seat into a computer team first.
- "Nobody present" is the newest last_seen_at over seats and member views.
- Room status "closed" exists in types.ts but not here. Map it from closed_at.
- adp_as_of is a date. If a loader has a time, convert it to the Eastern date
  first, or it can be a day off.
- Room event detail names people by seat number only.
- A removed message keeps its body for the report queue. Never send that body to
  the room.

## Choices and why

- Room settings are typed columns, not one jsonb. The three live settings are
  cheap to update, SQL functions read the timer and speed directly, each value
  has its own check, and a future ADP can filter by format and size. Only the
  lineup is jsonb, because it is always read whole.
- Number checks on rooms are outer bounds (teams 2 to 16, rounds 1 to 30, timer 5
  to 3600 s). settings.ts holds the exact choices. A redraft or rookie kind then
  needs only the draft_kind check widened, and the load test can use a 5 s timer.
- Name removal on account deletion is done by triggers, because the foreign key
  only clears the id. It covers the seat name, badge and team name, and chat
  names. It also resets the room name to "Mock draft" when its creator or owner
  is deleted, since the default room name holds that person's name.
- created_by was added beside owner_id so the room name is still reset after the
  room was handed to someone else.
- The league a room was prefilled from is not stored. Nothing in the plan reads it.
- Player deletes are restricted while a pick points at the player. No code or
  database function was found that deletes players.
- last_seen_at was added to member views, so watchers count as present.
- tray_stop is null until chosen, because the design spec gives seated members
  and watchers different defaults.

## Checks

- Policies: 11, one {table}_service_role_all per table, all for service_role.
  RLS is on for all 11. Grants to anon, authenticated and public: 0.
- One rolled-back call, as service_role: 14 bad writes were refused, including a
  duplicate pick number, player and seq, and a second seat for one member. A seat
  swap in one update worked.
- Same call, as anon and authenticated: select, insert and update refused on all
  11 tables (66 of 66). Delete was not tried; it is covered by the zero grants.
- Same call: clearing the member, sender and owner ids cleared the names.
- lib/database.types.ts regenerated and formatted. npx tsc --noEmit -p . : clean
  (a first run stopped on another agent's temporary file that had just gone).

## Unverified

- No row was deleted, because the build rules bar it. So a real account deletion
  and a refused room delete were not run. The triggers were tested with the same
  update the foreign key makes, and the delete rules were read from pg_constraint.

## Question for the lead

- Section 12.6 lets the owner change or undo a pick, but 21.2 deletes the pool
  when the draft ends. After the last pick there is no pool to choose from. Either
  owner edits stop at the last pick, or the pool is deleted a little later (for
  example when the cleanup job next runs). The tables allow both.

## Waiting for the owner

- Nothing.

## Files

- Created: supabase/migrations/0456_mock_draft_settings.sql,
  0457_mock_draft_rooms.sql, 0458_mock_draft_seats.sql,
  0459_mock_draft_picks.sql, 0460_mock_draft_pools_and_views.sql,
  0461_mock_draft_chat.sql, 0462_mock_draft_room_events.sql,
  0463_mock_draft_public_boards.sql
- Changed: lib/database.types.ts
