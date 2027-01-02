# Mock Draft Rooms: plan

Status: BUILD STARTED 2026-12-30. Written 2026-12-28. Task state is in
progress.md and handoff.md.

Task prefix: MD-T. Pitch page for the owner and for outside feedback:
see section 22.

Every claim about existing code in this file comes from four read-only
research passes made on 2026-12-28. File paths and line numbers were correct
that day. Trust the code over this file when they disagree.

## 1. What we are building

A live, multi-person mock draft room for dynasty startup drafts, added to the
existing Draft Room. A signed-in member starts a room, shares a link, and up
to 16 people draft against each other and against computer-run teams. FF
Beacon dynasty values are the default draft order, which answers the problem
that Sleeper dynasty ADP goes stale after the season (section 3.3 shows it is
frozen right now).

In scope for the first build:

- Dynasty startup mocks only, in the four FF Beacon dynasty value formats.
- 10, 12 (default), 14 or 16 teams.
- A server-held pick clock that keeps running when the room owner leaves.
- Computer teams for unclaimed seats, and timeout auto-picks for people.
- Personal player ordering: FF Beacon values, Sleeper ADP, A to Z, the
  member's own Beacon Ranker board, or a board published by staff.
- Optional next-class rookie picks in the pool ("2027 1.01").
- Chat with toasts, a pick log, and owner controls (pause, pick for a team,
  change a pick, remove a pick, roll back).
- A roles and permissions system with member badges, first used for staff
  boards and chat moderation.
- Sign-in required for the room and every route behind it.

Out of scope, but designed for (section 19): redraft mocks, rookie-only mocks,
a public lobby of open rooms, FF Beacon ADP built from finished mocks.

## 2. Owner requirements, each mapped to a section

| Asked for | Where |
| --- | --- |
| Looks like the existing draft room, with a way to start a mock | 5, 12 |
| 12 teams by default, switchable to 10, 14, 16 | 6 |
| Board generated from the team count | 6, 12.3 |
| Timer per pick, or none | 6, 8 |
| CPU autopick switch for timeouts and unclaimed teams | 6, 8.4, 9 |
| CPU uses FF Beacon values and season projections | 9 |
| CPU fills the starting lineup first, doubles up on value | 9.3 |
| Superflex and TE premium nudges, small | 9.3 |
| Dynasty startups only, easy to extend to redraft and rookie mocks | 4, 19 |
| Format chosen at creation, defaulting to the league's format | 6 |
| Each member can re-order the player list | 10 |
| Sort by FF Beacon value, A to Z, Sleeper ADP | 10 |
| Import a Beacon Ranker board, FF Beacon values for the rest | 10.3 |
| Staff can publish a board for everyone to use | 10.4, 11 |
| Custom roles, permissions and name badges | 11 |
| Chat with a toast per message | 13 |
| Log channel listing each pick | 13.3 |
| Sign-in wall on a shared link | 14 |
| 10 to 16 live people with fast updates | 7 |
| Draft finishes when the owner leaves | 8 |
| Owner can pick manually, pause, change and delete picks | 12.6 |
| Rookie picks toggle, taken in order, sized to the team count | 6.3 |
| Rookie picks sorted into the list by value, with filters | 6.3, 10.5 |
| Draft from the board through an adjustable tray, in the member's own order | 12.10 |
| Player name opens a basic profile in the room: past seasons, projection beat rate | 12.11 |
| Member name opens a basic profile in the room: avatar, name, public info | 12.12 |

## 3. What exists today (research summary)

### 3.1 Two draft tools already exist

- On The Clock (OTC) follows a real Sleeper draft and is read-only. It is the
  visual precedent. League tab: `app/leagues/[league_id]/draft/page.tsx`
  and `draft-room.tsx`. Standalone: `app/tools/on-the-clock/`, with the
  4,252-line `on-the-clock-client.tsx`. It requires a free account.
- Draft Tracker is a manual, single-owner board at
  `/my-beacon/draft-tracker`, with a setup wizard, saved picks, undo and
  reassign. It is the precedent for writes and settings. Code:
  `app/my-beacon/draft-tracker/`, `lib/draft-tracker/`.

Neither has a pick clock, a queue, a computer drafter, a Draft button inside
OTC, a shared room, chat, or anything on the server that advances a draft.

### 3.2 Pure code we reuse as is

- Turn order: `lib/on-the-clock/draft-derive.ts` (`seatForPick` L226,
  `pickNoForSeat` L234, `isReversedRound` L218 for snake, linear and
  third-round reversal, `excludeDrafted` L82, `filterPool` L160).
- Player pool: `lib/on-the-clock/board-loader.ts` `loadRankedBoard` L282
  (forces the FF Beacon source, returns value, ranks, age, rookie flag and
  `pickValues`; drops defenders). Cached by `board-cache.ts`.
- Recommendation engine: `lib/on-the-clock/recommend.ts` `recommend()` L670
  with `buildSlotModel` L249, `assignToSlots` L308, `slotFitFor` L356 (1.0
  own slot, 0.7 flex or superflex, 0.25 bench), `reachScoreFor` L1135,
  `youthScore` L605, `dstkRecommendable` L458. Without projections its
  formula is 0.6 value + 0.4 need - 0.15 reach, with QB need x1.25 in
  superflex and TE need x1.15 in TE premium.
- Orderings: `lib/draft-tracker/order.ts` `sortBoard` L91 (value, Sleeper
  ADP, A to Z by last name, nulls sink), `filterBoard` L134,
  `draftSlotLabel` L228.
- Sleeper ADP: `lib/on-the-clock/adp.ts` `adpFormatKeyCandidates` L90 and
  `attachAdpToPlayers`.
- Pick pricing: `lib/league-pick-position.ts` `positionFromDraftSlot` L119,
  `lib/pick-price.ts`, `lib/pick-pricing.ts`.
- After the draft: `lib/on-the-clock/draft-grade.ts` `computeDraftGrades`
  L250, `draft-pulse.ts` `computeDraftPulse` L239.
- Format prefill: `lib/on-the-clock/format-detect.ts` `detectLeagueFormat`
  L112 (same rule as `resolveLeagueContext`).
- Position tags: `lib/on-the-clock/position-colors.ts` L48.
- Realtime join pattern: `on-the-clock-client.tsx` L2313-2390 (dynamic
  import, `realtime.setAuth()` before joining, `system` listener,
  `removeChannel`).
- Polling fallback pattern: `components/manager-pulse/use-capture-progress.ts`.
- Leased worker pattern: `app/api/cron/league-sync-worker/route.ts`,
  `lib/league-sync-wake.ts`, migrations 0264 and 0277.
- Lock token and `for update` RPC pattern: migration 0422.
- Rate limiting: `lib/rate-limit-claim.ts` `claimRateLimitSlot` (supports a
  per-room `sharedKey`).
- Sign-in return: `lib/safe-redirect.ts` `safeRedirectPath`, `?next=`.
- Suspended accounts: `lib/account-tracking/reader-access.ts`.
- Member names: `lib/user-identity.ts` `resolveUserIdentities`,
  `lib/public-name.ts`.

### 3.3 Data facts that shape the plan

- FF Beacon dynasty board: 705 players per format (QB 100, RB 187, WR 208,
  TE 124, K 54, DEF 32). 16 teams x 30 rounds is 480 picks against 619 skill
  players, so the pool is deep enough.
- Values run 0 to 10000 and several players tie at the cap. Order by
  `overall_rank`, never by raw value.
- Dynasty formats with FF Beacon values: `dynasty-ppr-std`,
  `dynasty-ppr-sflex`, `dynasty-ppr-tep-sflex`, `dynasty-ppr-tep`, and
  `bestball-dynasty-ppr-sflex` (an identity copy of superflex). There is no
  dynasty half-PPR or standard board and no IDP value.
- A format does not carry team count or roster slots. The room stores both.
- Sleeper dynasty ADP is synced nightly but the numbers have not moved since
  2026-12-01. There is no TE premium ADP market. 506 of 619 ranked skill
  players have a superflex dynasty ADP.
- No 2027 projections exist. The newest season anywhere is 2026. Full-season
  2026 figures exist in `draft_value_targets` (`projected_points`,
  `points_above_replacement`, 555 of 619 dynasty players).
- Rookie pick values exist in `draft_pick_values` for seasons 2026 to 2029,
  rounds 1 to 4, as early, mid and late only. There is no exact-slot value
  and nothing past round 4.
- `currentNflSeason()` rolls over on March 1, before the rookie draft, so
  "season plus one" is the wrong rule for the next rookie class.
- We already build our own ADP from real startup drafts in
  `draft_market_adp` (113 drafts sampled for superflex TE premium). Thin
  today, useful later (section 19).

### 3.4 Infrastructure facts

- Realtime is used once (postgres_changes on `on_the_clock_pick_cache`). No
  broadcast, presence or private channel exists, and `realtime.messages` has
  no policies. The site-speed audit names Realtime WAL polling as the top
  consumer of database time.
- pg_cron, pg_net and pgmq are not installed. There are no Edge Functions.
  The shortest Vercel cron is every minute.
- Admin is one boolean, `user_preferences.is_admin`, checked by
  `requireAdmin` and `getIsAdmin` in `lib/admin-auth.ts` at about 215 call
  sites. A trigger blocks members from writing it (migration 0133). No RLS
  policy mentions admin.
- There is no profiles table, no username, no chat, no report or block
  feature, no profanity filter, no toast component, and no shared
  member-name component. Only 5 of 176 accounts have a display name.
- Beacon Ranker boards are `user_ranking_boards` (name, scope, optional
  format, tier breaks) plus one row per player in
  `user_ranking_board_players`, keyed by `players.id`. Boards can be
  partial. They cannot hold rookie picks. No public or staff flag exists.
  No other feature reads a member's board today, and the board-with-players
  query is inlined in three places.
- Next migration number: 0432. `max_connections` is 90.

## 4. Design principles

1. The database owns the draft. Every pick is one atomic statement that
   checks the pick number it expects. Two requests for the same pick cannot
   both win.
2. The clock is a stored deadline, not a running process. Anything that
   notices the deadline has passed may ask the server to act, and the server
   decides.
3. Clients receive small events and derive everything else locally. No
   client refetches the board after a pick.
4. One draft engine, many draft kinds. Everything specific to "dynasty
   startup" sits behind a kind definition so redraft and rookie mocks are
   new definitions, not new rooms.
5. Members never write tables directly. Every write goes through a server
   route that re-derives identity, validates, claims a rate limit slot, then
   works.
6. A figure is one text node, a chart has a table, every control has a name,
   and the room is fully usable by keyboard and screen reader. This room is
   louder than any other page on the site, so announcements are a setting.

## 5. Where it lives

- `/tools/mock-draft`: public landing page (indexable, explains the tool).
  Signed-in members see their rooms and a Start button.
- `/mock-draft/new`: the setup form (signed in).
- `/mock-draft/[code]`: the room. `code` is a random 10-character share
  code, not the row id. `force-dynamic`, noindex.
- `/mock-draft/[code]/results`: the finished board, rosters and grades.
- League Draft Room tab: a new "Mock draft" entry in the row of view links
  in `app/leagues/[league_id]/draft/draft-room.tsx`. It opens the setup form
  prefilled with the league's format (`detectLeagueFormat`), team count and
  starting slots. The mock itself is not tied to the league.
- Standalone On The Clock page: a "Start a mock draft" button.
- Nav: an entry beside On The Clock in `lib/nav-tree.ts`.

New code folders: `lib/mock-draft/` (engine, kinds, server services),
`app/mock-draft/`, `app/api/mock-draft/`, `components/mock-draft/`,
`lib/permissions/`, `components/member-name.tsx`.

## 6. Room settings

Set by the owner on the setup form. Everything marked (live) can also be
changed while the draft is paused.

| Setting | Choices | Default |
| --- | --- | --- |
| Room name | 1 to 60 characters | "{name}'s mock draft" |
| Draft kind | Dynasty startup (only choice shown) | Dynasty startup |
| Format | Dynasty PPR 1QB, PPR SF, PPR SF TEP, PPR 1QB TEP | The league's closest format, else the member's saved format if it is dynasty, else PPR SF |
| Teams | 10, 12, 14, 16 | 12 |
| Rounds | 10 to 30 | 20 (owner decision D2) |
| Starting lineup | QB, RB, WR, TE, FLEX, SUPER_FLEX counts; K and DEF off | The league's slots, else 1 QB, 2 RB, 3 WR, 1 TE, 2 FLEX, plus 1 SUPER_FLEX in superflex formats |
| Draft order | Snake, snake with third-round reversal, linear | Snake |
| Seat order | Random at start, or set by hand | Random |
| Pick timer (live) | None, 30 s, 60 s, 90 s, 2 min, 5 min | 60 s |
| CPU autopick (live) | On or off | On |
| CPU pick speed (live) | Instant, 2 s, 5 s | 2 s |
| Rookie picks | Off or on; rounds 1 to 4 | Off; 4 rounds when on |
| Who can watch | Anyone signed in with the link, or seated members only | Anyone with the link |
| Chat | On or off | On |

The owner changed the CPU pick speeds from 3 and 8 seconds to 2 and 5 on 2027-01-01.

### 6.1 Formats

The list is active `format_configs` rows where `league_type = 'dynasty'`,
intersected with the FF Beacon source's `supported_format_slugs`, minus best
ball dynasty (its values are identical to superflex, and a mock has no
lineup to score). Nothing is hardcoded: a fifth dynasty board appears in the
list the day it exists.

The room format drives the computer teams and the default list order. A
member may switch their own list to another FF Beacon dynasty format without
changing the room.

### 6.2 CPU autopick switch

Read literally from the owner's brief: when on, the computer picks for
unclaimed teams and for any person whose timer runs out. When off, nobody is
picked for. A person whose timer runs out stays on the clock, and unclaimed
teams wait for the room owner to pick for them. That makes "off" the mode
for one person who wants to make every pick in the room by hand. Owner
decision D1 confirms or changes this.

### 6.3 Rookie picks

When on, the pool gains one rookie pick per team per rookie round for the
next rookie class. With 12 teams and 4 rounds that is 48 picks, 1.01 to 4.12.

- They are taken strictly in order. The list always offers exactly one:
  "2027 Rookie Pick 1.01, next available". Whoever takes a rookie pick next,
  in any round, gets the next number.
- Next class year: a new function `nextRookieClassYear(now)` in
  `lib/mock-draft/rookie-picks.ts`. The class is the calendar year until the
  NFL draft has happened (cutover May 1), then the year after. It does not
  use `currentNflSeason()`. An admin setting can override it.
- Value: `draft_pick_values` (source FF Beacon, room format, class year,
  round, bucket from `positionFromDraftSlot(slot, teamCount)`). Buckets give
  1.01 to 1.04 the same value, so a new pure function smooths between bucket
  midpoints and the next round's early bucket, strictly decreasing by slot.
  The list labels it "estimated value". Owner decision D4.
- A bucket with no stored value is left out and that pick is shown as "No
  market value", never as zero. It still sorts after the previous pick.
- A rookie pick fills no starting slot. On a roster it shows in a "Rookie
  picks" group.

## 7. Live updates

### 7.1 Transport

Supabase Realtime Broadcast on one private channel per room,
`mock-draft:{room_id}`. Not postgres_changes: that path checks every change
against RLS once per subscriber and is already the top consumer of database
time on this project.

- Events are sent from inside the same database function that commits the
  change (`realtime.send`), so an event exists only if the change did, and
  events leave in commit order.
- `realtime.messages` gets a SELECT policy that lets an authenticated member
  receive on a topic whose room exists and is not closed, checked through a
  SECURITY DEFINER helper. Members get no INSERT policy for broadcast, so a
  browser can never forge a pick or a chat line.
- Presence (who is in the room) needs its own narrow policy. Confirm the
  exact policy shape against the Supabase Realtime authorization docs in
  MD-T002 before writing the migration.
- The room id is a uuid the browser learns only from the server after the
  sign-in and access checks. The share code in the URL is a different value.

### 7.2 Events

Each carries `v`, the room's version number, which goes up by one on every
committed change.

| Event | Payload |
| --- | --- |
| `pick` | pick number, seat, entry id, who made it (member, computer, timer, owner), next pick number, next deadline |
| `pick_changed` | pick number, old entry, new entry |
| `pick_removed` | pick numbers removed, new current pick, new deadline |
| `state` | status (lobby, live, paused, complete), deadline or remaining time, settings that changed |
| `seat` | seat number, display name, badge, computer or person, autopick flag |
| `chat` | message id, seat or member key, name, badge, text, time |
| `chat_removed` | message id |

A pick event is under 300 bytes. A browser applies it to local state: mark
the entry taken, fill the cell, add it to the roster, move the clock.

### 7.3 Joining, gaps and fallback

- On entry the browser calls `GET /api/mock-draft/[code]/state` once. It
  returns the room, seats, picks, the last 100 chat lines, the member's own
  order and queue, and the server time (to correct a wrong device clock).
- The player pool is a separate cached read (`/api/mock-draft/[code]/pool`),
  identical for everyone in the room, about 700 rows.
- If an event arrives with a version more than one ahead, the browser calls
  `state` again. Same after a reconnect or a tab waking up.
- If the channel cannot be joined, the room falls back to polling `state`
  every 3 s with backoff, visibility aware, and says so in a status line.

### 7.4 Capacity

One websocket per open tab. A 16-team, 20-round draft is 320 pick events
plus chat. Supabase plan limits for concurrent Realtime connections and
messages per second were not checked; MD-T002 records them and section 16
load-tests against them.

## 8. The clock, and finishing without the owner

### 8.1 Stored state

`mock_draft_rooms` holds `status`, `current_pick_no`, `pick_deadline_at`,
`paused_remaining_ms` and `version`. A paused room has no deadline. A room
with no timer has no deadline while a person is on the clock.

When the team on the clock is a computer team, the deadline is now plus the
CPU pick speed.

### 8.2 One function advances a room

`advanceRoom(roomId)` in `lib/mock-draft/advance.ts`:

1. Claim a short lease on the room (lock token, as in migration 0422).
2. Read the room. Stop unless it is live and the deadline has passed.
3. Decide the pick in TypeScript (section 9) from the pool snapshot and the
   picks so far.
4. Call `mock_draft_commit_pick(room, expected_pick_no, entry, made_by)`.
   The function locks the room row, refuses if the pick number moved or the
   entry is taken, inserts the pick, advances the room, sets the next
   deadline, bumps the version and sends the event, all in one transaction.
5. Repeat while the next deadline is already due, up to a time budget, then
   release the lease.

A member's own pick calls the same commit function with their choice.

### 8.3 Three things call it

1. Chaining. After any pick commits, the route keeps going in `after()`
   through computer teams whose deadline falls inside its budget.
2. Any open browser. When a browser's countdown reaches zero it posts to
   `/api/mock-draft/[code]/tick`. The server checks its own clock; an early
   tick does nothing. One watcher of any kind is enough to keep the draft on
   time, and it does not need to be the owner. Rate limited per room.
3. The worker. `app/api/cron/mock-draft-worker` runs every minute, finds
   live rooms whose deadline has passed, and advances them. While any room
   has a deadline due inside the next minute it keeps the lease pattern from
   `league-sync-worker`: it waits for the next deadline and wakes itself
   again, so an empty room keeps moving within a few seconds of schedule.
   Waiting for a known deadline is a timer, not a rate limit, but because
   CLAUDE.md bans sleeps as rate limits and crons that walk leagues, owner
   decision D8 confirms this worker is acceptable. Mock rooms are not
   leagues and no Sleeper call is involved.

### 8.4 People who leave

- Each browser sends a heartbeat every 30 s; the seat stores `last_seen_at`.
- A person who times out twice in a row is switched to autopick (when CPU
  autopick is on). Their next action in the room switches it back.
- If nobody at all has been seen for 2 minutes, the worker stops honoring
  timers and finishes the draft at CPU speed. The results are waiting when
  anyone returns.
- With CPU autopick off there is nothing to pick for an absent person, so
  the room pauses itself after 30 minutes of nobody present and closes after
  24 hours.

### 8.5 Pause

Pausing stores the time left and clears the deadline. Resuming sets a new
deadline from the stored time. Owner edits (section 12.6) pause the room
first.

## 9. How the computer picks

One pure function, `chooseCpuPick(input)` in `lib/mock-draft/cpu.ts`, used
for computer teams and for timeout picks. It wraps the existing `recommend()`
parts and adds what that engine lacks: variety, position limits and rookie
picks. It is deterministic for a given seed, so every pick can be replayed
in a test.

### 9.1 Inputs

The room format, the starting lineup, the team's roster so far, the pool
with FF Beacon values, the round and pick number, and a seed made from the
room id and pick number.

### 9.2 Timeout picks for a person

If the person has a queue, the first queued entry still on the board is
taken. Otherwise the same engine below runs on their roster.

### 9.3 Scoring, in order

1. Candidates: the 30 best entries still available by FF Beacon rank, plus
   the next rookie pick when rookie picks are on.
2. Value score, 0 to 1: the entry's value against the best value still on
   the board.
3. Need score, 0 to 1: `slotFitFor` on the team's open slots. 1.0 if the
   player takes an open slot at their own position, 0.7 if they take an open
   flex or superflex slot, 0.25 if they would sit on the bench.
4. Format nudge on need only: QB x1.25 in superflex, TE x1.15 in TE premium.
   These are the numbers the recommendation engine already uses. They are
   small on purpose: the format's values already rate QBs and TEs higher.
5. Production score, 0 to 1, weight small: the player's most recent
   full-season points above replacement from `draft_value_targets`. It
   separates two players of similar value toward the one who scores now. A
   rookie or anyone without a figure gets the neutral middle, not zero.
   Exactly one projection source is named, resolved through
   `lib/projections/source.ts`, and it is part of the pool snapshot's cache
   key. When next season's projections exist they replace last season's
   automatically. Owner decision D3.
6. Reach penalty: `reachScoreFor`, for jumping past a value tier.
7. Total while the starting lineup has open slots:
   0.55 value + 0.30 need + 0.10 production - 0.15 reach.
   Total once every starting slot is filled:
   0.80 value + 0.10 production + 0.10 depth balance - 0.15 reach.
8. Value override: if the best value on the board is 12 percent or more
   above the best lineup-filling option, the value wins even at a position
   the team already starts. This is the "third running back when one falls"
   case. An open flex makes it more likely because the player then scores
   0.7 on need, not 0.25.
9. Position limits so a team stays sane: at most 3 QBs in 1QB formats and 4
   in superflex, 4 TEs, and no more than half the roster at one position.
10. Rookie picks: valued by their estimated value, need treated as bench.
    Not taken while the team has more than 2 open starting slots unless the
    value override applies.
11. Kickers and defenses are off in the default lineup. If an owner adds
    them, they are held to the last two rounds.
12. Variety: the top three totals are drawn 70, 20, 10 from the seed. Each
    computer team also gets a mode at room start (Competitor, Balanced or
    Rebuilder), which has its own weights. See section 12.17.

All weights live in a settings object with code defaults and an admin
override, the same shape as `on_the_clock_settings`.

### 9.4 Tests that define "good enough"

- Simulate 200 full drafts per format and team count. No duplicate pick, no
  empty starting slot after the round where the lineup size is reached plus
  three, position limits never exceeded.
- Average pick position per player stays within a set distance of FF Beacon
  rank for the top 150.
- Superflex drafts take more QBs in the first three rounds than 1QB drafts,
  by a bounded amount.
- A fixed seed reproduces the same draft.

### 9.5 Tuning rules added during the build (2026-12-30)

From the reviews of MD-T025 and MD-T026, measured on the live pool. Each is
an admin-tunable weight with a code default.

- A team takes rookie picks for at most 30 percent of its roster (20
  percent for Balanced, 10 for Competitor), and never more than 3 in a row.
- While a team has an open starting spot it holds at most 1 rookie pick, 2
  for Rebuilder and none for Competitor. This narrows item 10 of 9.3.
- The value override uses the lower of the stored value and the
  mode-adjusted value.
- Before the variety draw, candidates worth under 80 percent (Rebuilder 75,
  Competitor 60) of the best
  lineup-filling candidate are dropped, so no team reaches inside a wide
  value tier.
- A starter is forced when a team has as many picks left as open starting
  spots, and so that the lineup is full by its size plus three rounds.
- Weights and plans are resolved once at room start and stored on the room.

## 10. Personal player ordering

Each member's list order is theirs alone and is stored per member per room
(`mock_draft_member_views`). It never changes what others see or how the
computer drafts.

### 10.1 Choices

1. FF Beacon values, room format (default), or another FF Beacon dynasty
   format.
2. Sleeper ADP for the matching market (`adpFormatKeyCandidates`). Players
   with no ADP follow in FF Beacon order. The control says the date the ADP
   last changed.
3. A to Z by last name.
4. My rankings: one of the member's Beacon Ranker boards.
5. Staff rankings: a board published by a staff member.

### 10.2 Queue

Each member has a private queue, reorderable with move up and move down
buttons. It is used for their timeout picks.

### 10.3 Importing a Beacon Ranker board

- New shared loader `loadBoardWithPlayers(boardId)` in
  `lib/ranking-boards/load-board.ts`, ordered by `rank_position, id`. The
  three inlined copies of that query can adopt it later; this plan does not
  touch them.
- The picker lists the member's boards with name, size, scope and format,
  and marks a mismatch in words ("Built for Redraft 1QB PPR", "Ranks only
  running backs").
- On import the order is copied into the member's view for this room. Later
  edits or deletion of the board do not change a draft in progress. A
  "Refresh from my board" button copies it again.
- The list shows the board's players first in board order, with the board's
  tier lines. Everyone not on the board follows in FF Beacon order for the
  room format. Board players who are not in the pool (defenders, or kickers
  when the room has none) are skipped and counted in a note.
- Rookie picks cannot be on a board today. The next rookie pick is placed
  where its FF Beacon value would put it among the players around it.
  Letting a board hold picks is a schema change, left for later.

### 10.4 Staff boards

- A member with the `mock_draft.publish_board` permission sees "Offer this
  board in mock drafts" on their board in My Rankings, with a public label
  ("Michael's Rankings").
- The publication is a row in a new server-written table,
  `mock_draft_public_boards`. It is not a column on the board, because a
  member may update any column on their own board row through the API.
- Signed-in members read published boards through a server loader on the
  admin client. No new policy is added to the two board tables.
- The picker shows the label, the publisher's name and badge, the format and
  the date last changed. Import snapshots it like a personal board.
- Unpublishing removes it from the picker. Rooms that already imported it
  keep their copy.

### 10.5 Filters and search

Search by name. Position chips: All, QB, RB, WR, TE, Rookie picks, plus
"Rookies" (first-year players) and K and DEF when the room has those slots.
"Rookie picks" shows every remaining pick in order with its estimated value,
with only the first one draftable.

## 11. Roles, permissions and badges

### 11.1 Model

- `roles`: id, slug, name, description, badge_style, badge_label,
  sort_order, is_system.
- `role_permissions`: role_id, permission_key.
- `user_roles`: user_id, role_id, granted_by, granted_at.
- Permission keys are a typed list in `lib/permissions/keys.ts`, each with a
  plain description and a group. The admin screen renders them as labeled
  checkboxes. A key that is not in the list cannot be granted.
- All three tables are service role only. No client policy.

### 11.2 Checks

- `hasPermission(key)` and `requirePermission(key)` in
  `lib/permissions/check.ts`, cached per request, failing closed.
- `user_preferences.is_admin` stays as the owner flag and passes every
  permission check. It keeps its trigger and cannot be granted from the
  roles screen. `requireAdmin` and its 215 call sites are not touched in
  this build.

### 11.3 First permissions

| Key | Allows |
| --- | --- |
| `mock_draft.publish_board` | Offer a ranking board to all mock drafters |
| `mock_draft.moderate_chat` | Remove a chat message or mute a member in any room |
| `mock_draft.manage_rooms` | Pause or close any room |
| `members.show_badge` | The role's badge appears beside the member's name |

### 11.4 Later stage: admin sections

Giving a staff role part of the admin area (for example the Brief desk but
not orders) means mapping each admin section to a key and replacing
`requireAdmin` there with `requirePermission`. That is a separate stage
(section 18, stage 8) with its own review, because a mistake exposes admin
data. The model above is built to carry it without change.

### 11.5 Badges

- Two system roles ship: Admin (full-color FF Beacon mark) and Staff (the
  same mark in outline, ink-muted). The owner can create more, each with a
  badge style from a fixed set (mark full, mark outline, or a text tag in
  violet, lamp, flare or outline) and a short label.
- New shared component `components/member-name.tsx`: the name, then the
  badge. The badge image is decorative and the role name is real text beside
  it for screen readers ("Michael, Admin"). One text node per name.
- Adopted in the mock draft room, and in the three places a member's name
  shows today (Signal Scout and Long Shot leaderboards).
- The server resolves name and badge once when a member takes a seat and
  stores them on the seat row. Raw user ids never reach a browser.
- A member with several roles shows the badge of the role with the lowest
  `sort_order`.

### 11.6 Admin screen

`/admin/system/roles`: list, create, edit, delete a role; choose its badge;
tick its permissions; and on the existing accounts screen, add or remove a
member's roles. Every change is written to an audit table with who and when.
Deleting a role removes it from its members after a confirmation that names
how many members have it.

## 12. The room

### 12.1 Access

Signed in, not suspended, feature switch on. See section 14.

### 12.2 Lobby

Before the start: the room name and settings as a readable summary, the
share link with a Copy button, the seat list with Claim and Leave buttons, a
team name field for each seated member, and for the owner the settings form,
seat order controls and Start. Empty seats at the start become computer
teams. A person can still claim a computer team after the start and takes
over its roster.

A member with no display name is asked for one when they claim a seat. It is
cleaned by `lib/public-name.ts` and the chat word filter.

### 12.3 Layout while drafting

Same parts and classes as On The Clock, in the Signal Sheet look.

1. Command header: room name, status word, "You, Seat 6", and for the owner
   the room controls.
2. On-the-clock banner: team, pick ("pick 19 overall, R2.07") and the time
   left. On the member's turn it becomes the filled band: "You are on the
   clock. Make your pick."
3. A row of view links: Draft, Board, Teams, Chat and log.
4. Draft view: the available list on the left, and a right rail with the
   clock, the member's queue, the member's roster by slot, and the chat.
5. Board view: the same native table as OTC. Seats across, rounds down,
   sticky Round column, fixed seat columns, pick numbers showing the snake.
   Cells stay flat; the position tag carries the position. The current cell
   has the lamp outline. A rookie pick cell shows a "PICK" tag (dashed
   violet outline, new) and "2027 1.01".
6. Teams view: every roster by starting slot, then bench, then rookie picks.

### 12.4 Available list

Columns: Player (photo, name, position tag, team, age), Order (rank in the
member's chosen order), Value, ADP, and actions Draft and Queue. Ten rows,
then "Show 25 more". No virtual scrolling, which breaks screen reader table
navigation.

Draft is enabled only on the member's turn (or always for the owner picking
for a team). It uses `aria-disabled` with a reason when it is not their
turn. A confirm step is on by default and can be turned off.

When a row disappears because someone else drafted that player, focus moves
to the next row, using the Draft Tracker's row handoff
(`use-row-handoff`).

### 12.5 Announcements

One polite announcer and one assertive announcer for the whole room, mounted
above the views so they survive a view change.

| Event | Default | Setting |
| --- | --- | --- |
| Your turn | Assertive, always | Cannot be turned off |
| Each pick | Polite: "Pick 18, Team 7: Ashton Jeanty, running back" | All picks, only picks before mine, off |
| Clock | "30 seconds left" and "10 seconds left", only on your turn | On or off |
| Chat | Polite: "Jo: nice pick" | All, only when the chat is closed, off |
| Paused, resumed, pick changed | Polite | Always |

The countdown number is never in a live region. "Read the room" (Shift and
R) from OTC is kept: it reads who is on the clock, the time left, the last
three picks and the member's next pick.

### 12.6 Owner controls

- Start, pause, resume.
- Pick for any team (opens the list with a "Picking for Team 4" note).
- Force the computer to pick for the team on the clock.
- Undo the last pick.
- Change a pick: choose any made pick and replace its player. The replaced
  player goes back to the pool.
- Remove a pick: the cell empties and that team goes on the clock for it.
  The draft then returns to where it was.
- Roll back to a pick: removes that pick and every pick after it.
- Reset the clock, change the timer, CPU autopick and CPU speed.
- Turn autopick on or off for one team, open a seat (the team becomes a
  computer team), and hand the room to another seated member.
- Close the room.

Rookie pick numbering is recomputed after a change, removal or rollback so
the numbers always run in order of pick time. Every owner action is written
to `mock_draft_room_events` and appears as a system line in the chat.

### 12.7 Results

After the last pick: the full board, every roster, a draft grade per team
(`computeDraftGrades`) and a lineup ranking (`computeDraftPulse`) with a
table under each chart, "Copy results as text", "Run it again with the same
settings", and an FF Beacon branded share image. Results stay for 90 days
(owner decision D7).

### 12.8 Phone

Below `lg` the four views become a bottom bar: Draft, Board, Teams, Chat.
The clock and the on-the-clock team stay pinned under the header. The board
scrolls sideways in its own box and has a List toggle (one row per pick) so
nothing is hidden. The queue and roster open in the existing bottom sheet.

### 12.9 Design direction (added 2026-12-28 after the owner's review)

The owner found the first examples plain and asked for the premium feel of
the Game Plan page, with player photos and team logos. The pitch page was
redrawn to this direction and the build follows it. No feature changed.

- Setup is a walkthrough, not a form: a step rail (Format, Size, Clock,
  Extras, Invite), each step a row of large choice tiles with the chosen
  tile filled lamp, and a filled "Your room" panel beside them that updates
  live, led by the total pick count as a hero figure and a dotted-leader
  summary (the `Leader` pattern from `components/league-blueprint/sheet.tsx`).
  One step per screen on a phone. Each tile group is a labeled radio group.
- The room opens with a letterhead-style header and a filled clock band:
  the pulsing square, a display-size message, a large lamp countdown and a
  thin progress bar.
- A "Best available" spotlight card leads the Draft view, modeled on
  `components/league-blueprint/spotlight-card.tsx`: a 132 px photo, the name
  in display type, team logo line, the value as a hero figure and the Draft
  button.
- Player photos (`PlayerHeadshot`) and team logos (`NflTeamLogo`) appear on
  every player row, board cell, queue row, lineup slot, log line and
  computer-pick card. An open lineup slot is a dashed box of the same size.
- A rookie pick is drawn as a dashed violet square holding its slot number,
  the same size as a photo, so it sits in any list a player can.
- Badges use the real FF Beacon mark (`/img/ff-beacon-mark-96.png`): full
  color for Admin, the same image in grayscale for Staff.
- The one stamp in the feature marks the computer's chosen player in the
  "how the computer picks" explainer.

### 12.10 Draft tray on the Board view (added 2026-12-28)

A member can draft without leaving the board.

- A tray docked to the bottom of the Board view on every screen size. It
  holds a compact version of the available list (photo, name, position tag,
  value, Draft) and the member's queue (each with Draft).
- The list is in the member's own order from section 10. Order is per
  member, never a room setting, and the tray shows which order is active
  with a control to change it. Search and the position filters are
  available in a compact row.
- Height: three stops (collapsed to its header, half, tall). Changed by
  dragging the grip or by the Taller and Shorter buttons, so nothing needs
  a drag. The header stays visible when collapsed and shows who is on the
  clock. The chosen stop is remembered per member in
  `mock_draft_member_views`.
- The tray is a labeled region, not a dialog: the board stays readable and
  focusable beside it. The board's scroll box gets bottom padding equal to
  the tray's height so the last round is never covered.
- Draft follows the same rules as the Draft view (own turn only, confirm
  step, `aria-disabled` with a reason otherwise). Row handoff applies when
  another member's pick removes the focused row.
- It reuses the Draft view's list data and components. No new route.

### 12.11 Player card (added 2026-12-28)

Every player name in the room (list, tray, board cell, queue, roster, log,
chat system lines) is a button that opens a player card over the room.

- Built on `components/slide-up-dialog.tsx`, the pattern already used by
  `components/league-schedule/player-detail-dialog.tsx`: a side panel from
  `lg`, a bottom sheet below it. The visible h2 is the dialog's name. Focus
  returns to the name that opened it. The draft keeps running underneath
  and announcements continue.
- Content, in order: photo, name, position tag, team logo, age and season
  count; FF Beacon value and position rank for the room format, and Sleeper
  ADP; "Beats his projection", the share of projected weeks he met or beat
  his number (the existing `beatRate` in `BreakdownReliability`,
  `lib/breakdown/types.ts`), with the number of weeks it is based on; a
  table of his last three seasons (games, points in the room format's
  scoring, points per game, position finish); Draft and Add to queue; and a
  link to the full profile at `/players/[slug]` that opens in a new tab.
- Beat rate reads `player_projection_accuracy` through
  `lib/projections/source.ts`, naming exactly one projection source, which
  is part of the cache key. It uses the model the breakdown already owns
  and is not recomputed a second way. A rookie, or anyone with too few
  projected weeks, reads "Not enough games yet", never 0 percent.
- A null stat reads "Not available". Played games with no points count as
  zero (stored null in `player_stats`).
- New route `GET /api/mock-draft/[code]/player/[playerId]`, with the same
  checks as section 14, cached per player, format and projection source.
  The existing `app/api/on-the-clock/player-brief` route is the model.
- A rookie pick has no card. Its name is plain text.

### 12.12 Member card (added 2026-12-28)

Every member name in the room (seat header, chat, log, lobby) is a button
that opens a member card in the same slide-up dialog. Deliberately basic,
to be expanded later.

- Content: avatar, display name, role badge, "Member since" month and year,
  the bio from `user_preferences.bio` when filled in, and their seat and
  pick count in this room.
- The server builds it from an allow-list of fields and nothing else. No
  email, no first or last name, no raw user id. The browser asks by seat
  number (or by the per-room member key for a watcher without a seat).
- The avatar comes from the private `user-avatars` bucket through an address
  on our own site: the server reads the file and returns the picture. No
  storage or signed address reaches the browser, because its path holds the
  account id. A member without one gets the initial tile.
- New route `GET /api/mock-draft/[code]/member/[seatOrKey]`, same checks as
  section 14, rate limited.
- A computer team has no card.
- Owner note: bio is the only public field a member can fill in today
  beyond name and avatar. Adding more is future work on the profile page.

### 12.13 Drafter stats lead, the value figure does not (added 2026-12-28)

Feedback from a reviewer, accepted by the owner: the FF Beacon value number
means little to someone drafting. FF Beacon values still set the default
order and still drive the computer teams. Only what is displayed changes.
This section overrides the "Value" column in 12.4, the value hero figure in
12.9 and the value in the tray in 12.10.

What a player shows in the drafting screens:

| Stat | Shown as | Where |
| --- | --- | --- |
| Position finish | "QB3 in 2026" | List row, spotlight card, tray, player card |
| Points per game | "24.8 PPG" | List row, spotlight card, tray, player card |
| Projection beat rate | "62% beat rate" | List row, spotlight card, player card |
| Total fantasy points | "372.4" | Player card |
| Recent finishes | Last three seasons | Player card table |

- Season rule: while a season is being played (at least one settled week
  and the season not over), finish, points per game and total are for the
  current season, labeled with the year. Otherwise they are for the last
  completed season. The season clock is the one the start and sit tool's
  in-progress mark already reads; do not add a second rule.
- Scoring: points use the room format's scoring type, and the tight end
  bonus is added in TE premium formats, so the finish matches the format
  the room is drafting.
- Sources: season points and games from `player_stats` (a played game with
  null points counts as zero); finish is the rank of total points among
  the position. Beat rate as in 12.11. These are added to the pool snapshot
  in `mock_draft_room_pools`, so rows cost no extra request, and the
  projection source stays part of its cache key.
- Nulls are words: a rookie shows "Rookie, no games yet"; a veteran who
  did not play shows "Did not play in 2026"; too few projected weeks shows
  "Not enough games yet" for beat rate. Never a zero.
- The list row drops the Value column. Its columns are Player (photo,
  name, tag, team logo, age), Order (rank in the member's chosen order),
  the three stats, then Draft and Queue.
- The spotlight card's hero figures are finish, points per game and beat
  rate.
- The tray row shows finish and points per game.
- The player card leads with finish, points per game and total points,
  then beat rate, then past seasons. FF Beacon value, dynasty position
  rank and Sleeper ADP sit together lower down under "Dynasty market", at
  the same type size as the other figures but after them.
- A rookie pick shows roughly where it ranks among all players ("Ranks
  about 36th overall"), not a value number.
- The ordering choice is named "FF Beacon rankings" in the room. It is the
  same order as before.
- A short line under the list explains beat rate and PPG in plain words.

### 12.14 Third round reversal, 3RR (added 2026-12-28)

Section 6 already lists "snake with third-round reversal" as a draft order.
The owner asked for it to be a first-class, visible option.

- Rule: round 1 runs seat 1 to seat N. Round 2 runs N to 1. With 3RR on,
  round 3 also runs N to 1. Round 4 runs 1 to N, and the draft alternates
  from there. The seat that picks last in round 1 picks first in rounds 2
  and 3. The existing `isReversedRound`, `seatForPick` and `pickNoForSeat`
  in `lib/on-the-clock/draft-derive.ts` already implement this; the room
  passes the setting through and adds no second copy of the rule.
- Setup: a "Draft order" choice in the walkthrough with two tiles, Snake
  and 3RR, each with a one-line explanation. Default Snake. Linear stays
  available under the advanced options. The "Your room" summary shows the
  order. It cannot change once the draft has started.
- Room header: a "3RR" tag beside the format tags when it is on.
- Board: every round's row header carries a direction arrow (a drawn SVG,
  `aria-hidden`) with the direction as real text for screen readers
  ("Round 3, right to left, third round reversal"). Round 3 also carries a
  3RR tag. The board caption says "3RR on. Round 3 runs the same way as
  round 2." The arrows show for every order type, so direction is always
  readable, and they are the only thing that differs visually between a
  snake and a 3RR board apart from the pick numbers.
- Everything that names a pick derives from the same order functions: the
  clock band, "your next pick", picks-until-your-turn, the log labels, the
  on-the-clock cell, the tray header and Read the room. When round 2 ends
  and round 3 starts on the same side, the on-the-clock highlight stays in
  that column and moves down one row, and the announcement says "Round 3,
  third round reversal: Team 12 picks first."
- The computer drafter needs no change. It is given the pick and the roster.
- Rookie pick numbering is unaffected. It follows the order rookie picks
  are taken in.
- Tests: pick-to-seat tables for 10, 12, 14 and 16 teams with 3RR on and
  off, covering rounds 1 to 5, and a full simulated draft with 3RR on.
- Task: MD-T069, 3RR setup choice, board arrows and tag, and the tests.

### 12.15 Injury flag (added 2026-12-28)

Confirmed for the build: the current injury status.

- A small flag after the player's name wherever a name shows (list, tray,
  spotlight card, board cell, queue, roster) and an "Injury" line on the
  player card. No flag when nothing is reported; the card then reads
  "None reported".
- Source: the same current status and body part the full player profile
  already shows. Reuse that reader and its wording; do not add a second
  one. It joins the pool snapshot and is refreshed when the room starts.
- The flag is a button with an accessible name that is the full sentence
  ("Injury. Questionable with an ankle injury. Listed this week."). A
  custom tooltip shows the same sentence on hover and on keyboard focus,
  closes on Escape, and stays open while the pointer is over it (WCAG
  1.4.13). On touch, a tap opens it. Target at least 24 by 24 CSS px
  inline, 44 in the player card.
- The flag has its own shape, so its meaning never depends on color.

Not yet approved, researched on 2026-12-28 and waiting on the owner:

- Severity colors from injury history. Finding: `player_weekly_projections`
  holds a weekly `injury_status` for the Sleeper source for every season
  from 2020 to 2026 (Questionable, Doubtful, Out, IR, PUP; also Sus and NA,
  which are not injuries). That is enough to count, per player and season,
  the weeks listed Out, IR or PUP, and so to grade history. Limits: seasons
  before 2026 cover about 260 to 310 players each, there is no body part
  in the history, and nothing before 2020. No free outside API was needed
  or checked.
  Proposed rule if approved: grey for a current injury with no pattern;
  lamp for time missed through injury in two of the last three seasons;
  flare for three of the last three or 12 or more missed weeks in that
  span [replaced, see section 21.3 item 10]. A player with history but healthy today would show the lamp or
  flare flag with "Not hurt now" in its sentence. Thresholds would be
  admin settings, and "WAR"-style naming rules do not apply.
- Owner-set build for each computer team (compete now, balanced, rebuild)
  [built as modes, see section 12.17].
  Finding: possible without next season's projections. Section 9.3 item 12
  already gives each computer team one of these three styles at random,
  reusing the recommendation engine's compete, balanced and rebuild modes.
  Letting the owner choose per team in the lobby is a small addition.
  Compete would weight last season's points per game and accept older
  players; rebuild would weight `youthScore`, discount age harder and take
  rookie picks earlier; balanced is the default weights. All three run on
  values, age and last season's production, which exist today.

### 12.16 Injury history levels (approved 2026-12-28)

The research notes at the end of 12.15 are now approved and built as below.

- Three levels, worked out per player from the last three seasons:
  - Level 1, "Hurt now" (grey, outlined flag): a current injury, no pattern.
  - Level 2, "Repeat injuries" (lamp, solid flag): games missed to injury
    in two of the last three seasons.
  - Level 3, "High risk" (flare, solid flag with a heavy border): games
    missed in all three, or 12 or more games missed in that span
    [replaced, see section 21.3 item 10].
- A missed game is a week with status Out, IR or PUP in
  `player_weekly_projections` for the Sleeper source. Sus, NA, DNR,
  Questionable and Doubtful do not count. A season with fewer than two
  missed games does not count as a season with missed time. The three
  thresholds are admin settings.
- Levels 2 and 3 show even when the player is healthy today; the sentence
  then ends "Not hurt now". No history and no current injury: no flag.
- A player with no rows in a season (the history covers about 260 to 310
  players a season before 2026) is treated as no missed games, and a
  player with fewer than two seasons of data can only reach level 1. The
  card then says "Limited history".
- Each level has its own shape as well as its own color.
- Tooltip and accessible name, one sentence set: level name, the reason
  with the counts, then the current status. Example: "Repeat injuries.
  Missed games in 2 of the last 3 seasons: 4 in 2025, 2 in 2026. Not hurt
  now."
- Player card: an "Injuries" section with the current status in words, a
  table of games missed per season for the last three, and a one-line key
  (Grey: hurt now. Yellow: repeat injuries. Red: high risk.).
- Derived table `player_injury_history` (player, season, games missed,
  level), rebuilt by a script chained after the nightly sync, public read,
  service-role write. The room reads it into the pool snapshot.
- The computer drafter uses injuries (section 21.4 item 13). A long injury
  (ACL, Achilles and the like) is marked down by mode, more from age 27, or
  25 for a running back. Any other player listed out is marked down less, and
  hardly at all from week 15 until the next season's week 1, when it will have
  healed. "Personal" and "Illness" are not injuries. High risk and repeat
  injuries are marked down too. An injury we could not read is unknown, never
  healthy. A team holds at most 1 player listed out in its first 10 picks, and
  1 (Competitor) or 2 in all, plus 1 for each 5 rounds past 20.
- Tasks: MD-T070 derived table, script and tests for each threshold;
  MD-T071 flag levels, tooltip and the card section.

### 12.17 Computer team modes (approved 2026-12-28, rebuilt 2027-01-01)

Extends section 9.3 item 12 and follows section 21.4 items 13 and 14.

- A mode is one object in its own file in `lib/mock-draft/cpu-modes`, listed
  in `list.ts`. The engine, lobby, setup form, API check, admin page and
  explainer read the list, so a new mode needs only its file and that line.
  A mode names the draft kinds and formats that offer it.
- In the lobby the owner sets each computer team to Random (the default),
  Competitor, Balanced or Rebuilder. Stored per seat. Locked once the draft
  starts. The start deals the modes evenly over the random teams. A team that
  becomes computer-run mid-draft is Balanced.
- Competitor: the most points this season, whatever the age. Avoids hurt
  players and rookie picks. Takes a falling player only when he fills an
  open starting spot and scores more than 70 percent of the other options.
- Balanced: value first, with need and points. Takes a falling player.
- Rebuilder: young players, upside and rookie picks. Takes a falling player,
  and marks down a young player with a long injury the least.
- Injuries: see the last bullets of 12.16.
- Each team has its own fixed opinion of each player and a lean toward some
  positions, from the room and the team alone, so teams on one mode do not
  chase the same players and an undo changes nothing. Nobody spends a round 1
  pick on a player our rank and ADP both put past round 2 and a half.
- Rosters have a floor, a target and a cap at each position, worked out from
  the room's own lineup, format, teams and rounds. No usual lineup is assumed.
  Two quarterback spots count the same as superflex, each extra tight end or
  quarterback spot raises that position's numbers by one, and tight end
  premium makes room for a third tight end sooner. Backs and receivers together have a
  floor of their own. A third player at one position from one NFL team is
  marked down.
- Starters running out: a player who fills an open spot scores higher the
  worse the starters left at his position will be once every team has filled
  its own open spots there. Two tight end spots raise this for tight ends.
- The bench has rules in each mode's profile. A backup at every position is
  normal. A bench quarterback or tight end right after another one is worth
  half as much, half again for each more in a row and for the same position,
  unless he has fallen 2 rounds past both his rank and ADP. A bench pick never
  leaves a team with more than 2 backs for each receiver, or 2 receivers for
  each back. Kickers and defenses go only in the last 2 rounds, as many as the
  lineup starts. Rookie picks never take the last 4 bench spots.
- The mode's numbers are admin settings, kept separately for each mode, and a
  room keeps the numbers it started with.
- The mode shows as a tag on the team's seat header and in its member list
  row, and results name it.
- Tests: `cpu-human.test.ts`, `cpu-lineups.test.ts`, `starter-need.test.ts`, `simulation.test.ts` and
  `cpu-modes/new-mode.test.tsx`. `npm run sim:mock-draft-cpu` measures the
  same on live players.
- Tasks: MD-T072, MD-T073, MD-T115.

### 12.18 Wording rules for the whole feature (owner rule 2026-12-28)

Applies to every label, tooltip, help line, announcement and error.

- Plain words a non-fantasy-expert understands. No jargon without a
  plain explanation the first time it shows (PPG, 3RR, beat rate).
- As short as it can be while still clear. Clarity wins over brevity:
  never cut a word the meaning depends on.
- Labels: one to three words. Help lines: one sentence. Tooltips: say
  what it is, then why, then the current state.
- Say what happens, not how it works.
- Every new string is reviewed against these rules in the accessibility
  review, alongside the Writing quality and Punctuation rules.

### 12.19 Ranking boards in a mock are a Beacon Plus feature (owner rule 2026-12-29)

Using your own Beacon Ranker board (10.3) or a staff member's board (10.4)
as your list order is a Beacon Plus benefit. It answers the ranker part of
decision D5: the rest of the mock draft stays free.

- Built into the existing Beacon Plus system, with no subscription logic
  of its own. One new entry in `PREMIUM_FEATURES` in
  `lib/membership/features.ts`, key `mock-draft-boards`, with its default
  in `lib/membership/default-settings.ts` and the key added to
  `FeatureKey` in `lib/membership/types.ts`. Name "Mock draft ranking
  boards". Switch label "Ranking boards in mock drafts are premium".
  Open text "Free for everyone". Premium text "For members only".
- The admin switch appears with the other feature switches in the
  membership settings form, automatically, from the registry. Like the
  others it only takes effect from the paywall start date
  (`isFeaturePremium`).
- Switch off: everyone can use their own boards and staff boards.
- Switch on: a free member still sees "My rankings" and "Staff rankings"
  in the order control (setup, room list, tray), each with a "Beacon
  Plus" tag. Choosing one opens a short offer with the Get Beacon Plus
  link (`components/membership/get-plus-link.tsx`) and does not change
  their order. Their list stays on its current order. A member chooses a
  board and drafts.
- The server decides. The route that sets a member's order checks
  `hasFeatureAccessForUser(userId, "mock-draft-boards")` and refuses a
  board order without access, whatever the browser sends. The check is
  per member, not per room, since order is per member.
- A membership that ends mid-draft: the board order already applied to
  that room stays until the draft ends; a new choice is checked again.
- Staff and admins always have access, through the same rule the other
  features use.
- The offer is a labeled region with a real link, announced when it
  opens, and never a disabled control with no explanation.
- Selling surfaces to update, all fed from the registry where they
  already are: the Beacon Plus page (`lib/membership/plus-page.ts`,
  `components/membership/plus-page-view.tsx`), the home offer and strip
  (`plus-home-offer.tsx`, `plus-home-strip.tsx`), the overview block, the
  cockpit line, the admin buyer view, the membership emails that list
  benefits, and `lib/legal/membership-facts.ts`. Sweep for any hardcoded
  benefit list and add the line there. Copy: "Draft from your own
  rankings, or a staff member's, in any mock draft."
- Tests: the feature state table (off, on before the start date, on
  after it) for a free member, a member and staff; the route refusal;
  the Plus page data test gains the new benefit.
- Tasks: MD-T074 registry entry, default and types; MD-T075 server check
  on the order route with tests; MD-T076 tags and the offer in the order
  control; MD-T077 benefit copy on every selling surface.

## 13. Chat, toasts and the log

### 13.1 Chat

- Table `mock_draft_messages`. Text only, 1 to 280 characters, control and
  hidden characters stripped, links shown as plain text.
- Sent through `POST /api/mock-draft/[code]/chat`: signed in, not
  suspended, in the room, not muted, then a rate limit claim (8 messages per
  30 s per member and a per-room ceiling), then the word filter, then the
  insert, which sends the event.
- The word filter list is stored in the database and editable in admin.
- Any member can report a message. Reports land in an admin queue. The room
  owner and anyone with `mock_draft.moderate_chat` can remove a message or
  mute a member for the room.
- Names show with badges through `member-name.tsx`.
- The list is `role="log"`. Whether new lines are announced follows the
  setting in 12.5.
- Chat lines are deleted 30 days after the room finishes.

### 13.2 Toasts

A new small component, `components/toast.tsx`, with no library: a stack in
the lower corner, each toast a short line that leaves after 6 seconds, stays
while hovered or focused, and has a Dismiss button. Toast text is announced
through the room's polite announcer, not by the toast itself, so nothing is
read twice. A chat toast appears only when the chat is not on screen.
Respects reduced motion.

### 13.3 Log

A second tab beside Chat. One line per pick, newest first, nothing else:
"2.06 (18) Team 7: Ashton Jeanty, RB, LV". It is derived from the picks the
browser already holds, so it costs nothing extra. A changed pick shows its
new player with "(changed)".

## 14. Sign-in and safety

- `/mock-draft/[code]` for a signed-out visitor renders an invite notice,
  not the room: "You have been invited to a mock draft on FF Beacon. Sign in
  or create a free account to join." with Sign in and Create account
  buttons, both carrying `?next=/mock-draft/{code}` through
  `safeRedirectPath`. No room detail is shown.
- Every API route checks, in order: the `x-requested-with` header, the
  session, suspension (`suspendedJson`), the feature switch, the member's
  right to the room, then the rate limit, then the work.
- A pick request names only the entry. The server derives the member, their
  seat and whether it is their turn.
- All mock draft tables are service role only. Browsers read through routes
  and receive through the private channel.
- Limits: 3 open rooms per member, 1 seat per member per room, rooms unused
  in the lobby for 24 hours close.
- A feature switch and settings row (`mock_draft_settings`) follow the OTC
  pattern, with an admin page.

## 15. Database

Migrations from 0432, one table or concern per file, policies in the same
file, access matrix in the header comment. All tables below are admin or
internal data: `{table}_service_role_all` only.

| Table | Holds |
| --- | --- |
| `roles`, `role_permissions`, `user_roles`, `role_audit` | Section 11 |
| `mock_draft_rooms` | Settings, status, current pick, deadline, version, kind, format, owner |
| `mock_draft_seats` | Seat number, member or computer, name and badge snapshot, team name, style, autopick, last seen |
| `mock_draft_picks` | Pick number, round, seat, player id or rookie pick (season, round, slot), who made it. Unique on (room, pick number) and on (room, player id) |
| `mock_draft_room_pools` | The pool snapshot for the room: entries with values, ADP and production figures, the projection source and the capture time, in `pool` jsonb |
| `mock_draft_member_views` | Per member per room: order choice, imported order, queue, announcement settings |
| `mock_draft_messages`, `mock_draft_message_reports`, `mock_draft_mutes` | Chat |
| `mock_draft_room_events` | Owner actions and state changes |
| `mock_draft_public_boards` | Staff-published boards |
| `mock_draft_settings` | Feature switch, limits, CPU weights, word filter |

Functions (SECURITY DEFINER, `search_path` set, execute revoked from public,
anon and authenticated, granted to service_role):
`mock_draft_commit_pick`, `mock_draft_change_pick`,
`mock_draft_remove_picks`, `mock_draft_set_state`, `mock_draft_claim_seat`,
`mock_draft_post_message`, `try_acquire_mock_draft_lease`, and the helper
the Realtime policy calls.

The pool is snapshotted when the room starts, so values cannot shift in the
middle of a draft and every member sorts the same numbers.

Disk: a finished 16-team, 30-round room is about 480 pick rows, one pool
snapshot near 150 kB and its chat. Pool snapshots are deleted when the room
finishes (results keep the names and values on the pick rows). A daily
cleanup removes rooms past retention. The project has a 20 GB disk ceiling,
so MD-T063 measures a real room before launch.

## 16. Performance plan

- Events only; no refetch after a pick. Board cells and list rows are
  memoized on the entry id and taken flag.
- The pool is fetched once per room and cached at the edge per room.
- One database round trip per pick. Indexes on (room, pick number) and
  (status, pick_deadline_at) for the worker.
- The room bundle is its own route chunk. OTC's heavy engines stay lazy;
  the room imports only the pure helpers it needs. Target under 250 kB of
  first-load JavaScript for the room, measured with `npm run measure:bundle`.
- Load test before launch (`scripts/mock-draft-load.ts`): 20 rooms of 16
  simulated members with 5 s timers. Pass marks: an event reaches every
  member within 500 ms at the 95th percentile, no missed or duplicated pick,
  database connections stay under 40 of 90.

## 17. Built to extend

`lib/mock-draft/kinds/` holds one definition per draft kind:

```ts
type DraftKind = {
  slug: "dynasty-startup"; // later "redraft", "rookie"
  label: string;
  formats(): Promise<FormatChoice[]>;
  defaultLineup(format: FormatChoice): LineupSlots;
  buildPool(input: PoolInput): Promise<PoolEntry[]>;
  orderings: OrderingChoice[];
  cpuProfile: CpuWeights;
  supportsRookiePicks: boolean;
};
```

The room, clock, events, chat, roles and owner controls never mention
dynasty. `mock_draft_rooms.draft_kind` is a text column checked against the
kinds that exist. Redraft needs a definition whose pool is ordered by
projections or our own ADP once those exist; a rookie mock needs one whose
pool is the rookie class. Neither needs a migration to the room tables.

## 18. Build stages and tasks

Each stage ends with the gate (typecheck, lint, tests, build), the three
review passes, a commit, and no push until the owner has looked.

Stage 0, groundwork
- MD-T001 Record the owner's answers to section 21 in this file.
- MD-T002 Read the Supabase docs for Realtime broadcast from the database,
  private channel authorization and presence; record plan limits; prove a
  private channel with 16 simulated members on a throwaway table, then drop
  it.
- MD-T003 Confirm the Vercel function time limit and cron limits in use.

Stage 1, roles, permissions and badges
- MD-T010 Migration: roles, role_permissions, user_roles, role_audit, with
  the Admin and Staff system roles.
- MD-T011 `lib/permissions/keys.ts` and its naming test.
- MD-T012 `lib/permissions/check.ts` with tests (fails closed, admin passes).
- MD-T013 Admin roles screen.
- MD-T014 Role assignment on the accounts screen.
- MD-T015 Badge assets and `components/member-name.tsx`.
- MD-T016 Adopt it on the Signal Scout board.
- MD-T017 Adopt it on the Long Shot board row.
- MD-T018 Adopt it on the Long Shot podium.

Stage 2, engine (pure, no database)
- MD-T020 Kind definition type and the dynasty startup kind.
- MD-T021 Pool builder: players, values, ADP, production figures.
- MD-T022 `nextRookieClassYear` with tests around May 1 and March 1.
- MD-T023 Rookie pick sequence and smoothed values.
- MD-T024 Pick order and roster slot model for a room.
- MD-T025 `chooseCpuPick` with unit tests for each rule in 9.3.
- MD-T026 Full-draft simulation tests (9.4).
- MD-T027 Orderings: value, ADP, A to Z, imported board with fallback.
- MD-T028 Admin-tunable CPU weights with code defaults.

Stage 3, database and server
- MD-T030 to MD-T037 One migration per table group in section 15.
- MD-T038 Commit, change and remove functions with SQL tests for races.
- MD-T039 Realtime policy and helper, tested for anon, a member and a
  stranger.
- MD-T040 Regenerate `lib/database.types.ts`.
- MD-T041 Room service: create, read state, claim seat, start.
- MD-T042 `advanceRoom` and the lease.
- MD-T043 Routes: state, pool, pick, tick, heartbeat, owner actions.
- MD-T044 Worker cron, `CRON_JOBS` entry and `vercel.json`.
- MD-T045 Cleanup job for old rooms.
- MD-T046 Settings row, feature switch and admin page.

Stage 4, the room
- MD-T050 Setup form and the prefill from a league.
- MD-T051 Lobby.
- MD-T052 Room shell, channel hook, gap recovery and polling fallback.
- MD-T053 Command header, banner and clock.
- MD-T054 Available list with Draft, Queue, search and filters.
- MD-T055 Board view, with the rookie pick tag added to the tag set.
- MD-T056 Teams view and the member's roster panel.
- MD-T057 Announcers, announcement settings and Read the room.
- MD-T058 Owner controls.
- MD-T059 Results page and share image.
- MD-T060 Phone layout.
- MD-T061 Invite notice for signed-out visitors.
- MD-T062 Landing page, nav entries and the Draft Room tab link.
- MD-T063 Measure a real room's disk use and bundle size.
- MD-T064 Draft tray on the Board view (12.10).
- MD-T065 Player card route, with tests for the one-source rule and the
  "Not enough games yet" case.
- MD-T066 Player card dialog, and player names as buttons across the room.
- MD-T067 Member card route (allow-listed fields, avatar served from our own route) with
  tests that no private field is returned.
- MD-T068 Member card dialog, and member names as buttons across the room.

Stage 5, chat
- MD-T070 Chat send route, word filter and rate limits.
- MD-T071 Chat panel and log tab.
- MD-T072 Toast component.
- MD-T073 Report, remove and mute, with the admin queue.

Stage 6, rankings
- MD-T080 Shared board loader.
- MD-T081 Import picker and snapshot.
- MD-T082 Publish control in My Rankings and the public boards table.
- MD-T083 Staff board picker.

Stage 7, proof
- MD-T090 Load test script and a recorded run.
- MD-T091 Browser pass at 360 px, 768 px and desktop, both editions.
- MD-T092 Screen reader pass of a full solo draft and a two-person draft.
- MD-T093 Review passes: implementation, accessibility, security.
- MD-T094 Delete every test room and row made in production.

Stage 8, later and separately approved
- Admin sections behind permissions (11.4).

## 19. Later, not in this build

- Redraft mocks, when next season's projections or our own ADP are ready.
- Rookie-only mocks (`docs/rookie-class-rankings-plan.md` phase 5).
- FF Beacon mock ADP. Every pick already records whether a person or the
  computer made it, so a nightly job can average where people take each
  player. That is fresh dynasty ADP in the months Sleeper's is frozen.
- A public lobby of rooms that are about to start, and a Discord post when
  one opens.
- Rookie picks on Beacon Ranker boards.
- Two rookie classes in one startup.
- Pick trading during a mock.
- Keeping a favorite set of room settings.

## 20. Risks and notes

1. Realtime authorization is new to this project. MD-T002 proves it before
   any table is created. If private channels cannot be made to work, the
   fallback is polling `state` every 2 s, which is correct but slower.
2. The worker's wait-for-deadline loop needs the owner's approval (D8).
   Without it an empty room can be up to a minute late per pick, which the
   2-minute "nobody here, finish fast" rule mostly hides.
3. Computer teams use last season's production until next season's
   projections exist. Values carry almost all the weight, so this is a
   tiebreaker, and it is stated on the room's help text.
4. Rookie pick values by exact slot are estimates smoothed from three
   buckets. They are labeled as estimates.
5. Sleeper ADP is offered as an order although it is stale. The control
   shows its date so a member can judge.
6. Chat is the first member-to-member text on the site since the social
   tables were dropped in migration 0407. It needs the filter, reports and
   mutes on day one, and the owner should expect a small moderation load.
7. Only 5 of 176 accounts have a display name. The join step asks for one;
   until then the fallback is first name and last initial, then "Scout-xxxx".
8. `docs/README.md` says the cockpit is not started, while `progress.md`
   marks its Stage 3 tasks complete and the league Draft Room tab exists in
   code. This plan follows the code.
9. `requireAdmin` text is asserted by `lib/security/order-pages-auth.test.ts`.
   Stage 8 must not rename it there.

## 21. Owner decisions

D1. CPU autopick turned off. With it off, nobody is picked for: a person out
of time stays on the clock and empty teams wait for the room owner to pick.
The other choice is that empty teams always pick by computer and the switch
only covers people. Recommended: as written, so one person can run every
team by hand.

D2. Default length. A dynasty startup is often 25 to 30 rounds, which is a
long sit for a mock. Choices: 20 rounds by default with 10 to 30 allowed, or
25 by default. Recommended: 20.

D3. Computer teams and projections. There are no 2027 projections yet.
Choices: values lead and last season's production breaks close calls until
2027 projections arrive (recommended), or values only.

D4. Rookie pick values. We hold early, mid and late values, not one per
slot. Choices: smooth them so 1.01 is worth more than 1.02 and label them
estimates (recommended), or show the same value for a group of four.

D5. Price. Choices: free for every signed-in member with 3 open rooms each
(recommended, and the Plus design already says the draft room stays free),
or some part reserved for Beacon+.

D6. Watching. Choices: anyone signed in with the link can watch and chat,
and the owner can switch that off (recommended), or seated members only.

D7. Keeping records. Choices: results kept 90 days and chat 30 days
(recommended), or shorter to save database space.

D8. The background worker. To keep a draft moving when nobody has the room
open, a job runs every minute and stays awake between picks. It makes no
Sleeper calls and does not walk leagues. Choices: allow it (recommended), or
accept picks up to a minute late in an empty room.

D9. Permissions scope. Choices: build roles, badges and the mock draft
permissions now and open parts of the admin area to staff in a later stage
(recommended), or do the admin area in the same build.

### 21.1 Answers recorded 2026-12-30 (MD-T001)

The owner said on 2026-12-30 to build this plan in its entirety and did not
answer D1 to D9 one by one. The recommended choice is taken for each, and the
owner confirms or changes them at the final report. Each is a default or a
switch that is cheap to change.

- D1: as written. With CPU autopick off, nobody is picked for.
- D2: 20 rounds by default, 10 to 30 allowed.
- D3: values lead, last season production breaks close calls.
- D4: smoothed rookie pick values, labeled estimates.
- D5: answered by the owner in 12.19. Free, 3 open rooms each, ranking
  boards in a mock are a Beacon Plus feature.
- D6: anyone signed in with the link can watch and chat; the owner can
  switch that off.
- D7: results kept 90 days, chat 30 days.
- D8: the worker is allowed.
- D9: roles, badges and mock draft permissions now; admin sections later.

Task ids: sections 12.16 and 12.17 reused MD-T070 to MD-T073, which stage 5
also uses. Injury history is MD-T100 and MD-T101. Computer team plans are
MD-T102 and MD-T103. Migrations start at 0454, not 0432.

### 21.2 Owner answers, 2026-12-30

The owner confirmed D1, D2, D3, D4, D6, D8 and D9 as recommended. D7 is
changed, because picks feed a future FF Beacon ADP (section 19):

- Picks, seats and room settings of every room that made at least one pick
  are kept with no end date, with who made each pick (member, computer,
  timer, owner). No cleanup job deletes them.
- The results page stays viewable as long as the picks exist. This
  replaces the 90 days in 12.7 and the retention cleanup in section 15.
- Chat lines are deleted 30 days after the room finishes.
- The pool snapshot is deleted when the draft ends.
- A room that never made a pick is removed 24 hours after it was last
  used. A started and abandoned draft keeps its picks.
- Names on old results are kept (confirmed by the owner 2026-12-30). When
  an account is deleted its name is removed from old seats.

### 21.3 Owner answers, 2026-12-31

1. Injury history for past seasons: load 2024 and 2025 once from nflverse
   (free, CC BY 4.0), with a credit line on the site. Task MD-T104. This
   replaces the data premise in 12.15 and 12.16; our own weekly statuses
   are real only from 2026.
2. A completed draft is final. Owner edits (change, remove, roll back)
   work only before the last pick.
3. A paused room that nobody returns to closes after 72 hours (not 24).
   Its picks are kept. The number is an admin setting.
4. A member whose role carries mock_draft.publish_board can use ranking
   boards in mocks without Beacon Plus. The owner always can.
5. The ranking boards Beacon Plus switch stays on by default and takes
   effect on the paywall start date. The selling copy (MD-T077) ships
   before then.
6. Computer teams: rookie picks are at most 10 percent of a Competitor
   roster, 20 percent of a Balanced one and 30 percent of a Rebuilder one,
   never more than 3 in a row (section 9.5).
7. When the owner fills an empty team with computer picks off, choosing a
   player drafts at once with no confirm step. Undo last pick reverses it.
8. Chat lines are spoken by a screen reader by default, with settings for
   only when the chat is closed, and off.
9. A failed nightly injury rebuild shows in the run record and logs and
   does not fail the projections sync or send its alert email.

10. High risk injury flag (answered 2026-12-31, replaces the level 3 rule
    in 12.16): a player is High risk when he missed time in all three
    seasons, or in at least two seasons with 16 or more games missed in
    total. Repeat injuries stays at two seasons; a season counts at 2 or
    more games missed. One long absence alone gives no history flag.

## 22. Pitch page

A one-page pitch with HTML examples of every screen was published on
2026-12-28 as a private Claude artifact titled "FF Beacon mock draft pitch".
Its link is recorded in the progress.md entry for this plan.

### 21.4 Owner decisions, 2027-01-01 (owner back at the computer; the overnight rule is lifted)

1. Grading scale: re-center it so an average team gets a C, with fewer F grades.
2. Share picture: BUILD NOW a public share card. Each team can turn on public sharing for its own draft. The card shows the team, the grade, any awards and draft steals, with designed player cards and visuals, as polished as the Game Plan share image. It never shows the room code or another member. Design spec first.
3. Terms page: add the three proposed sentences as written (MD-T075-077-review.md section 3), shown only while mock drafts are on.
4. Staff board: the Plus wording stays. Publishing a staff board is the owner task, not part of this build.
5. Setup from a league: NOT built. A member chooses settings each time. Unusual positions and redraft leagues are future ideas only.
6. Member card in a room: keep name, badge, bio and join month; add a line on the profile page saying the bio is visible to people you draft with.
7. Entry points: BUILD NOW. Register mock drafts in the tools system so the home card, footer link, tools page entry and search come from it. Add designed ad bars linking to mock drafts from other tools and guides where it fits, one on the member main My Signal page, and a thin ad bar on the home page about mock drafts and preparing for a 2027 dynasty startup, with redraft and rookie drafts coming soon (heading, button, like the League Pulse ad bars). All hidden while the switch is off.
8. Run it again: carry every setting, after the migrations are in.
9. Reported messages admin page: admins only for launch.

1a. Grading, owner addition 2027-01-01: the re-centered scale applies to the full On The Clock system as well. Mock drafts and On The Clock use ONE shared grading code path and one scale. No second code base, and the two must never show different grades for the same inputs.

10. Launch state, owner 2027-01-01: when the build is done, every switch that enables mock drafts is ON (the feature switch, chat, the two scheduled jobs in vercel.json, the listings and bars that follow the switch), so that pushing launches the whole feature. The owner will test alone in a room first, then with other people. Do not ship it disabled.

11. Legal effective dates, owner 2027-01-01: leave the effective date on the terms and privacy pages as it is. Do not change it for the mock draft copy.

12. Tool order, owner 2027-01-01: the owner moves Mock Draft in /admin/site-layout themselves. The lead does NOT change the order, and reminds the owner after the push. Publishing a staff board (item 4) is also an owner task to be reminded of.

13. Computer auto pick, owner 2027-01-01 (a top priority for testing and review):
- The whole feature is tested by using it as a user would, in addition to tests and reviews.
- The computer must build logical fantasy teams, never just take whoever is available: sensible position balance, a startable lineup, no hoarding of one position, backups in sensible numbers.
- It takes injuries into account: a player with a severe or season ending injury, or a high risk history, is not drafted high. It weighs what a normal drafter would weigh.
- Each mode behaves as named. Rebuilder: younger, high upside players and draft picks. Balanced: balanced. Competitor: who scores the most fantasy points now.
- Modes are modular, like loading a profile for the bot: a mode is a self-contained definition that the engine loads, so new modes (redraft, chopped, rookie drafts) can be added later without changing the engine. Build everything in this feature so it can be extended; it is not a one-off.
- Review steps now include: a simulation audit of each mode with real player data (roster shape, age, injury handling, projected points), and a check that adding a new mode needs only a new profile.

14. Computer auto pick, owner additions 2027-01-01:
- It drafts as close to a real human as possible. When value drops it grabs the value, unless the team is a hard competitor, which stays focused on production now.
- Each computer team has its own focus. By default every computer team gets a RANDOM mode, so the bots do not all chase the same players.
- The room owner can set each computer team to a specific mode (rebuilder, balanced, competitor) in place of random.

15. Computer auto pick, bench shape, owner 2027-01-01 (emphasis):
- After the starting lineup is filled, the computer still picks its bench intelligently, not by value alone. Applies to every mode, competitor included.
- A backup quarterback is normal, perhaps two. A pile of quarterbacks is not.
- It does not spend several rounds back to back on single-slot positions (QB, TE, DEF, K) unless massive value is falling.
- The whole roster keeps a normal team shape through the bench: never something like 9 backup running backs and 1 receiver.
- The draft must feel like humans are in it.

16. Computer auto pick, any lineup, owner 2027-01-01:
- The logic adapts to whatever roster structure and format the room uses. It is never tuned only for the standard lineup.
- When a lineup needs more of a position (for example two tight end slots that must start every week) or pays it more (tight end premium), the computer gives that position more priority: it makes sure it gets at least one decent starter there and keeps filling the starting lineup. Values handle most of this; the lineup rules add the rest.
- Starter need, bench depth and position limits are all derived from the room lineup, format, team count and round count.

17. Grade letters, owner 2027-01-01: a grade is always shown as the letter with its sign, C-, C+ or C. Never the words C MINUS or C PLUS, anywhere: On The Clock, mock draft results, the share card and pictures, copied text, announcements.

17a. Owner addition: the grade is SEEN as C-, C+ or C and SPOKEN by a screen reader as C minus, C plus or C. Built as one element with the single text node and an accessible name (role img with aria-label), never a hidden copy plus a second copy.

18. Chat window, owner 2027-01-01: chat is available from the lobby, through the whole draft, and for 30 minutes after the draft finalizes so people can make closing comments. Then the chat locks completely (read only). The 30 minutes is an admin setting with 30 as the default.

19. Computer auto pick, accepted as is, owner 2027-01-01: in two tight end slot rooms some teams ending without a top 18 tight end (6 to 9 percent), and a one quarterback team sometimes taking a backup quarterback a little early (about 0.6 times a draft), are ACCEPTED. Real drafts do this. It is fine as long as it is not frequent. Do not spend more fix rounds on these two.

20. Computer auto pick, accepted as is, owner 2027-01-01: when a room owner sets every computer team to the same mode, those teams drafting similar players is ACCEPTED. That was the room owner decision. The default stays random mixed modes. No more fix rounds on sameness.

21. Random mode deal, rebuilder floor and ceiling, owner 2027-01-01: when a room has more than one computer team, the random deal always gives at least 1 computer team the rebuilder mode and never more than 3 in one draft. With a single computer team the mode is fully random. Teams the room owner set by hand are never overridden.

22. Autopick, owner 2027-01-01 (this replaces the rule in section 8.4 that any next action ends autopick): when autopick is on, ONLY making a pick or pressing Take back control turns it off. Chat, queue changes, list order, settings and renaming a team do not change it.

23. Draft buttons when not on the clock, owner 2027-01-01: only the team on the clock can make a pick. For everyone else every Draft or pick button must be obviously unavailable: muted in color and brightness (or hidden or disabled), in both editions, and announced as unavailable with the reason. The final accessibility review must confirm the visual muting, with contrast still readable.

24. Owner 2027-01-01: the late second tight end in two tight end rooms is ACCEPTED (no more fix rounds). Removal from a room by the room owner is PERMANENT for that room (build it; one migration). The blocked words list is for severe slurs only, not ordinary cursing; the owner enters it in admin.

25. Premium visuals, owner 2027-01-01: the last browser check also looks at EVERY mock draft page as a user sees it, desktop and phone, for clean, organized, lined up layout. And the product must feel premium like the Game Plan page (meters, gauges, graphs): wherever a plain number is shown, look for a visual (example from the owner: a tiny unlabeled line beside a season projection beat rate showing the per game beats), and a branded animation when someone makes a steal pick (a NICE PICK pop with facts about the steal). An agent lists ideas, the lead adds its own, the owner sees the list. Every visual follows Signal Sheet and the accessibility rules (reduced motion, spoken once, a chart is role img with a summary).

26. Premium visuals APPROVED TO BUILD, owner 2027-01-01: build all of the lead ideas (a clock that drains as a lamp yellow bar and turns flare red in the last seconds; an on the clock sweep on the team whose turn it is; a lineup meter per team; reach and steal shading on the board; tier break lines in the available list; a position run strip; on results a grade gauge, a value by pick bar chart and position strength bars against the room; an awards reveal), the owner two examples (the tiny per game line beside a rate; the NICE PICK steal moment with facts), AND whatever the design reviewer adds in design-spec-3.md. It must feel super premium. All before launch unless an idea needs data the room does not have (then tell the owner). Accessibility rules in item 25 apply to every one.

27. New feature ideas, owner 2027-01-01: the design reviewer also lists (design-spec-3.md part 3) brand new things useful to a fantasy drafter that the mock draft does not have at all. NOT approved to build: the owner and the lead choose from the list together.

28. Four new features APPROVED TO BUILD, owner 2027-01-01: (a) a predictor of who is likely gone before your next pick; (b) live warnings when a position is running thin; (c) a target list with alerts when a target is at risk; (d) comparing this mock to your past mocks. They must not slow the room. Specs are in design-spec-3.md part 3A. The rest of part 3 is still for the owner to choose.

29. Correction to item 28, owner 2027-01-01: (a) predictor, (b) thin position warnings and (c) target list with alerts are APPROVED. (d) comparing to past mocks is NOT approved yet: research what the stored data allows today and what must be added to make it useful (design-spec-3.md part 3B), then the owner decides.

30. Owner 2027-01-01: (a) REWORD the written grade review sentence in the shared grading code for both tools (mock drafts and On The Clock) so it compares the team with the room average in plain terms, never a raw points of value figure. (b) Past mocks comparison: a small version AFTER launch with no new tables; but NOW start saving with every pick the player expected draft position and age at the time.

31. New ideas, owner 2027-01-01 (design-spec-3.md part 3 numbering). APPROVED TO BUILD NOW: 2 compare two or three players side by side; 3 where real drafts take a player (left out where the site has no data, such as one quarterback TE premium); 4 a 30 day value arrow (confirm the value history exists first; tell the owner if it does not); 5 a win now or later meter; 6 try a player in my lineup; 8 stacks with your quarterback. DENIED: 1 mock my real Sleeper league; 7 draft again from this pick.

32. Owner 2027-01-01: the site keeps player value history for far longer than 30 days, so the 30 day value arrow is doable (the builder finds the table and reads it once at draft start, by the room value source and format). The lead may split the new features into separate tasks.

33. Room creation loading page, owner 2027-01-01: if opening a fresh room after the setup form takes longer than about 1 to 2 seconds, show a designed loading page with a FUNCTIONAL progress bar and plain language labels for what is happening (building the room and lobby), so people know it is working and not frozen.

34. Owner 2027-01-01: (a) make room creation ONE save (one additive database function that saves the room and its teams together; no teamless room can be left behind). (b) Keep the word Queue. The button SHOWS "+ Queue" (the plus sign is decoration, hidden from screen readers) and is SPOKEN "Add [player name] to queue". When the player is already queued the button shows "Queued" with a check mark and is spoken "Remove [player name] from queue" (lead suggestion, owner may change).

35. Owner 2027-01-01: CONFIRMED the queued state in item 34: the button shows "Queued" with a check mark and is spoken "Remove [player name] from queue".

36. Owner idea 2027-01-01, queued button on hover: a queued player button shows "Queued" with a check mark; when a mouse hovers it OR keyboard focus lands on it, it shows "Remove" and takes the flare red token, so it is obvious a press removes the player. The button keeps one fixed width so nothing shifts. The text changes as well as the color (never color alone). On touch screens there is no hover, so it stays "Queued". The spoken name does not change on hover; it is "Queued. Remove [player name] from queue" so the visible word is inside the spoken name for voice control.

37. Owner 2027-01-01, final wording of the queued button spoken name (replaces the spoken name in items 35 and 36): "Queued. Click to remove [player name] from queue."

38. Owner 2027-01-01, FINAL queue button wording (replaces item 37). Not queued: shows "+ Queue", spoken "Add [player name] to queue" (unchanged). Queued: shows "Queued" with a check mark ("Remove" in flare red on hover or keyboard focus), spoken "Queued. Press to remove [player name] from queue."

39. Computer auto pick, when quarterbacks and tight ends go, owner 2027-01-01 (MD-T138):
- In superflex people wait on quarterback. A few stars go in rounds 1 and 2, the rest are put off, and a run starts when one or two teams begin it. Target for a 12 team superflex startup: 3 to 5 quarterbacks over rounds 1 and 2 together, spread out, and not the same in every draft.
- In tight end premium Brock Bowers goes in round 1 or early in round 2, and is not nearly always first overall. Usually 2 or 3 tight ends go in rounds 1 and 2.
- Built in lib/mock-draft/patience.ts: a team holds back part of the worth of a quarterback or tight end who is not a star while it can wait, by its own patience. Good options left, a run, his price and its open back and receiver spots decide how much. Values falling far enough still win.
- A run ends. After three in a row teams look elsewhere for a pick or two, unless he is a star. Each room also waits more or less than the next, so the run does not come in the same round every time.
- How far a first round player may fall varies by room and player. The best three never wait longer than the mode says.
- A room that started before this was built finishes on the numbers it froze. New rooms use the new ones.
- The numbers are in the admin page and the measurements in reports/MD-T138-build.md and reports/MD-T138-fix.md.
