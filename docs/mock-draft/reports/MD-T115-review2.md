# MD-T115 review, round 2: the computer drafter

Findings and rulings only. No project code changed, no database writes, no rooms.
Totals: 1 high, 4 medium, 5 low.

How the fixes were tried: a copy of lib/mock-draft in the scratch folder, patched with each rule, played on live players (12 teams, 20 rounds, rookie picks off, 20 random mixed drafts a setup unless said). Points order is Competitor / Balanced / Rebuilder.

## 1. Round 2 numbers

Run again with the kept script, on players read fresh today: 30 drafts for 12 teams, 15 with a kicker and defense, 12 for 16 by 30.

Matches
- 1QB 20 rounds rookies off and 25 rounds rookies on, superflex 20 and 25 rounds, 1QB premium 20 rounds: positions, ages, points and injury counts match to the digit in the setups I compared.
- 16 by 30, both formats: positions, points, injury counts, Achane 73 and 87, Maye 40 and 13, 7.4 and 7.6 first choices.
- Kicker and defense: Rebuilder 3, 7, 5 and 7 of 60 teams under 4 backs, Balanced 1. Both runs past a backup are Goedert, 26 and 29 past.
- 12 teams: 8 runs past a backup (Delp, Goedert, Tremble). 16 by 30: 8.
- Falling players, 1QB: 78 / 91 / 64 percent at 12 past and 95 / 99 / 92 at 24 past. Superflex 84 / 94 / 60 and 99 / 100 / 95.
- First choices: 6.5 (1QB) and 6.2 (superflex) mixed. One mode 4.8 / 6.0 / 4.9 and 5.0 / 5.8 / 4.9.

Does not match, or reads better than it is
- One-mode rooms in the premium formats go as low as 4.6. The report gives 1QB and superflex only.
- "Decent" tight ends at 100 percent with two spots means the second one is inside the top 36. It hides teams whose best tight end is poor (finding 3).
- Lineup shares differ by 1 to 3 points because I ran 30 drafts there and the report 15.
- The script has no check for reaching ahead of price, which is the largest fault left (finding 1).

## 2. Three drafts read pick by pick

Room ids human-a (1QB), human-b (superflex, rookie picks on), human-c (1QB with two tight end spots). C, B and R are the modes. "Rank" is FF Beacon rank.

What reads as human: the first three rounds, quarterback timing in superflex, rookie picks starting near pick 45, Achane in round 6 to 8 with an ACL, bench balance, no pile at any position, no quarterback or tight end run past a backup.

Strange picks, and the rule behind each

Reaches (finding 1)
- 1QB: Kittle at 50 (C, age 33, rank 76, ADP 102). Kelce at 89 (C, age 37, rank 134, ADP 126). Diggs at 107 (C, rank 148, ADP 139). Cousins at 146 (C, age 38, rank 176, ADP 351) while Darnold at rank 142 sat until 175. Vele at 143 (C, rank 194). Keenan Allen at 149 (C, age 34, rank 204). Stevenson at 73 (B, rank 99). Josh Cameron at 150 (R, rank 173, ADP 334).
- Superflex: Kelce at 108, Diggs at 120, Aaron Jones at 145 (all C).
- Two tight ends: Diggs at 99, Kelce at 102, Vele at 166, Keenan Allen at 174, Gesicki at 187 (all C). Adam Randall at 177 (R, rank 230). T.J. Hockenson at 89 (B).
- Diggs, Kelce, Vele and Allen go early in every room. A member who runs three mocks will notice.

Falls nobody took (finding 4)
- Saquon Barkley, listed out with "Neck": pick 145, 210 and 137 (rank 91 and 114, ADP 26 and 40).
- Michael Wilson, "Neck": 112, 178 and 127 (rank 81 and 88). Jayden Reed, "Neck": 204, undrafted, 212.
- No healthy player fell in a way a person would question. Jake Ferguson (ADP 99) went at 233 in 1QB, but our rank for him is 184.

Odd lineup or bench picks (finding 2)
- 1QB, seat 9 (R): Fannin at 33 and Loveland at 40, two tight ends in the first four rounds of a one tight end league with no premium.
- 1QB, seat 9 (R): Bryce Young at 88 as a backup to Daniels, with starting spots still open.

A starter left too late (finding 3)
- Two tight ends, seat 10 (B): first tight end at pick 135 (Barner, TE22), second at 154 (Henry, TE28).
- Two tight ends, seat 7 (C): Freiermuth and Okonkwo, TE20 and TE21, at 138 and 151.

Not the engine
- Matthew Golden at 10, 19 and 12 (rank 14 and 18, ADP 95 and 110). Our rank moved up during the season. The 2026 ADP is from 30 and 37 startups with a wide spread, most from before September. Leave it.

## Findings

### 1. HIGH. Teams take players far ahead of both prices
- Where: the draw at the end of chooseCpuPick in cpu.ts. FIRST_ROUND_REACH guards round 1 only.
- Measured: picks more than 18 spots ahead of both rank and ADP in the first 14 rounds, not forced: 10.8 a draft in 1QB, 8.6 in superflex, 9.0 with two tight ends. In all-Competitor and all-Rebuilder 1QB rooms, 22 and 21.
- Cause: production (Competitor) and youth (Rebuilder) outweigh the reach signal, and minShareOfBest of 0.6 lets a much cheaper player into the draw. A person who wants Kelce knows he can wait two rounds.
- Fix: a new profile number reachRounds, 1.5 in all three modes, with an admin rule (0.5 to 10, "Rounds ahead of his price a player may go"). In the draw, when the pick is not forced, drop a player when min(overallRank, adp or Infinity) less playerPickNo is over reachRounds times teams. If that leaves nobody, use the list as it was. Rookie picks are not affected. Keep the round 1 rule. first-numbers-fixture.ts gets 1000, so the pin test holds.
- Tried: 0.00 a draft in every setup, one-mode rooms too. Points 2241 / 1943 / 1540 against 2245 / 1953 / 1528. Diggs moves from 119 to 129, Kelce from 106 to 116. First choices do not change.
- Test: 24 seeded mixed drafts in each format, and 8 for each one-mode room: no unforced pick in rounds 1 to 14 is more than 18 ahead of both prices. Add the count to the script's bench part.

### 2. MEDIUM. A spare quarterback or tight end is drafted while starting spots are open
- Where: isEarlyBackup and the draw in cpu.ts.
- Measured a draft: a backup quarterback 0.45 times (1QB), a spare tight end 3.2 times in both formats, both by the draw and not by the value rule. A second tight end by pick 72 in a one tight end lineup: 0.85.
- Cause: a tight end past the lineup's spots can fill a flex, so he counts as a starter. And the draw accepts bench options while the lineup is open.
- Fix, two parts:
  - isEarlyBackup is also true for a tight end who only fits a flex spot when have.TE >= lineup.TE.
  - In the draw, while the lineup is open and the pick is not forced, leave out quarterbacks and tight ends whose slot is null. The value rule still takes a real bargain.
- Tried together: backup quarterback 0.00, spare tight end 0.65 (1QB) and 1.30 (superflex), early second tight end 0.00 and 0.10. Points hold. Teams whose best tight end is past TE14 fall from 13.8 to 5.8 percent, because fewer are hoarded.
- Test: 1QB, 24 drafts: no backup quarterback before the lineup is full unless the reason is "value". No more than 0.3 second tight ends a draft by pick 72 without premium.

### 3. MEDIUM. Some teams miss a decent tight end (owner item 16)
- Where: scoring in cpu.ts.
- Measured: with two tight end spots, 16.5 percent of teams (40 drafts) have a best tight end past TE18. With one spot, 13.8 percent have one past TE14.
- Cause: scarcity weighs 0.15 and does not know that this team has nobody there yet.
- Fix: a last call rule. For quarterback and tight end, when the team has none, the player is inside the first 1.25 x teams at his position, and the number of those left is no more than the teams still without one, plus 1, add 0.6 to need. Put 0.6 in the profile as lastCall. It comes from teams and picks, so any lineup works.
- Tried: one spot 13.8 to 7.9 percent, and 4.2 with finding 2. Two spots 16.5 to 13.3, and 10.4 with the other fixes. Weights 0.3 and 1 do no better.
- Two spots will not reach zero, because some teams rightly take two good ones.
- Test: usual lineup at most 8 percent past TE14. Two tight ends at most 13 percent past TE18. Also change the script's "decent" line to print the best tight end, not only the last starter.

### 4. MEDIUM. A neck listing is treated like a torn ACL
- Where: SEVERE_PARTS in availability.ts.
- Wrong: the feed only says "Neck". Barkley averages pick 148 in 1QB and 173 in superflex, and goes near 170 in all-Competitor rooms. I accepted this last round. Read pick by pick it looks wrong: a person takes the discount by about round 9 or 10.
- Fix: take neck out of SEVERE_PARTS and give it its own rule: always class "out", never shortTerm. He keeps a real markdown (0.84 to 0.88) and still counts toward maxOut. Spine, ACL, Achilles, patellar and Lisfranc stay severe.
- Tried: Barkley 110 (1QB) and 137 (superflex), Wilson 104 and 117. Points hold. Achane does not move.
- Test: neck on IR in January is "out", not "minor" and not "severe".

### 5. MEDIUM. The floors ignore the kicker and defense
- Where: cpu.ts, `picksLeft <= owed + 1`, and spare() in roster-shape.ts.
- Wrong: the last two picks belong to the kicker and defense, but the floor check counts them as free, so it starts two picks late. spare() also leaves those two spots out of its sum.
- Fix:
  - cpu.ts: `picksLeft - roster.open.K - roster.open.DEF <= owed + 1`
  - roster-shape.ts, spare(): start the reduce at `lineup.K + lineup.DEF` in place of 0.
- Tried on the same rooms: teams under 4 backs or receivers go from 3, 8, 5 and 7 to 0, 0, 0 and 0 of 180. Every lineup is full. Rebuilder then has 4 to 5 backs and 5 to 6 receivers. No smaller share of rookie picks is needed.
- Test: kicker, defense and rookie picks on, 20 rounds, all four formats: at least 4 at both positions on every team.

### 6. LOW. Sameness: worth one small step, no more
- The 6.2 to 6.5 counts each team's top score before the 70, 20, 10 draw. The model of people has no draw, so the fair figure is what the teams would really take: 6.8 (1QB) and 6.9 (superflex), against at most 8.5 to 8.9 for people. The gap is about a fifth smaller than it looked.
- Tried alone in 1QB, first choices then real picks: now 6.28 and 6.79. Taste x1.5 to pick 72: 6.59 and 7.08. Taste x2 to pick 72: 6.85 and 7.23. Lean 0.14: 6.37 and 7.05. Taste 0.2 with lean 0.14: 6.78 and 7.25.
- Taste early in the draft only buys nothing over a flat number, and a team's opinion would change mid-draft. Tiers were not tried. An early-quarterback or receiver-heavy team is what positionLean already makes, so raise that number and do not add named strategies.
- Fix, after findings 1 to 5: taste 0.24 and positionLean 0.14 in all three modes. Keep the 0.75 to 1.25 hold.
- With findings 1 to 4 in, 0.24 and 0.14 against 0.16 and 0.08: first choices 6.73 against 6.24 (1QB) and 6.92 against 6.58 (superflex), top three shared 26 and 23 percent. All Competitor 4.26 against 3.54, all Rebuilder 5.24 against 4.76. Points within 2.5 percent of now. The latest round 1 player by his better price is 18 (1QB) and 28 (superflex).
- Findings 1 to 4 alone lower the all-Competitor figure from 4.65 to 3.54, so do not skip this one.
- Leave the rest. A room set to one mode by its owner should look alike.
- Test: raise the bound to at least 6.3 first choices over 24 mixed drafts, and at most 30 percent shared.

### 7. LOW. The opt-in 200 draft failure is honest, but write the rule properly
- The made up 1QB pool has 22 quarterbacks in the top 150 and the league holds at most 24. Two teams taking one ranked past 150 leaves two of these over. That is arithmetic, not a fault.
- Do not just allow two. Count drafts: a 1QB quarterback ranked 120 or later may go undrafted in at most 1 percent of drafts, or in 1 draft when fewer than 100 are played, and at most two such players. Any other player in the top 150 must always go.
- Finding 1 may remove the case, since a Competitor will no longer reach for an old passer. Run the 200 once after the fixes and set the drift bounds again.

### 8. LOW. Migration 0477
See the end. Live check, read only: the function is executable by postgres only, 0476 is the latest migration, and the one started room holds takeoverMode.

### 9. LOW. Numbers that differ by draft kind sit outside the profile
- FIRST_ROUND_REACH, EARLY_ROUNDS, STASH_FROM_ROUND and STASH_EVERY in cpu.ts, DEEP_ROSTER, VERY_DEEP_ROSTER and WIDE_SPARES in roster-shape.ts, LATE_SEASON_WEEK in availability.ts.
- Case: a rookie draft of 4 rounds or a chopped league cannot change them from its mode file. In a redraft room drafted in January, short injuries would wrongly be forgiven for the season being played.
- Not needed for launch. When the second kind is added, move them to a `rules` object on the draft kind. New numbers from findings 1 and 3 go in the profile now.

### 10. LOW. The script does not show a draft
- Every fault above was found by reading picks, not averages.
- Fix: add `--parts=print`: one room, each pick with team, mode, position rank, age, rank, ADP, injury, the reason, and a mark when it is more than 18 ahead of both prices or 24 past.

## Rulings on the builder's changed numbers

- Same-team markdown 0.75: right. At 0.92, 7 of 240 teams (1QB) and 4 of 240 (superflex) hold three at one position from one NFL team. At 0.75, none. Points and first choices do not move.
- Competitor fall bonus 0.4: right. A top scorer 12 past his price who fills an open spot is taken 82 percent of the time in 1QB and 80 in superflex, against 74 and 75 at 0.2. At 24 past, 95 and 95 against 85 and 84. Low scorers stay at 0 to 22 percent. My 0.2 was too small.

## Modularity after round 2

- A fourth mode registered in memory: 128 mock draft test files, 2,575 passed, 8 skipped. One file plus its line in list.ts is enough.
- Bench and lineup numbers are in the profile and reach the admin page through tuning.ts.
- No standard lineup is hard-coded. The shape, floors and caps come from the room's lineup, teams, rounds and format.
- What is left is finding 9.

## All fixes together

Findings 1 to 4 with taste 0.24 and lean 0.14, 20 mixed drafts
- 1QB: unforced reaches 0, early backup quarterbacks 0, best tight end past TE14 in 7.5 percent of teams, no team under 4 backs, points 2242 / 1936 / 1554.
- Superflex: 0, 0, 5.8 percent, none, points 2487 / 2141 / 1731.
- Finding 5 was tried apart from these.

## Checks

- tsc: clean. It ran out of memory at Node's default 4 GB while simulations were running, and passed with 8 GB.
- eslint on the named folders and the script: clean.
- vitest, everything matching mock-draft, guard, naming and migration: 146 files, 2,643 passed, 8 skipped (opt-in runs).

## Not verified

- No browser or live room. The premium formats and 16 teams were not tried with the fixes. The opt-in 200 draft run was not repeated.
- The SQL below was not run.

## Migration 0477, for the fix agent

File: supabase/migrations/0477_mock_draft_start_needs_takeover_mode.sql. The signature does not change, so lib/database.types.ts stays the same. The trigger function keeps its fallback, because a person leaving must never fail.

```sql
-- A mock draft start must name its takeover mode (mock draft plan section 21.4, item 13).
-- One function with the same arguments. No table, column or policy changes.
--
-- Access matrix
--   mock_draft_int_start   anon: none   authenticated: none   service_role: none
--                          Internal helper, called by the room functions only.
--
-- What changes
--   - The start raises an error when the room's weights hold no takeoverMode, or one
--     that is not a mode slug. Before, it fell back to 'balanced', which would hide the
--     mistake in a draft kind that has no such mode.

create or replace function public.mock_draft_int_start(
  p_room public.mock_draft_rooms,
  p_actor_id uuid,
  p_actor_name text,
  p_options jsonb
)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_seats integer;
  v_projection_source text;
  v_values numeric[];
  v_takeover_mode text;
begin
  if jsonb_typeof(p_options -> 'cpuWeights') is distinct from 'object'
     or jsonb_typeof(p_options -> 'cpuPlans') is distinct from 'object' then
    raise exception 'mock draft start needs cpuWeights and cpuPlans';
  end if;
  v_takeover_mode := p_options -> 'cpuWeights' ->> 'takeoverMode';
  if v_takeover_mode is null
     or v_takeover_mode !~ '^[a-z][a-z0-9_-]{0,31}$'
     or v_takeover_mode = 'mix' then
    raise exception 'mock draft start needs cpuWeights.takeoverMode';
  end if;
  select p.projection_source into v_projection_source
    from public.mock_draft_room_pools p
   where p.room_id = p_room.id;
  if not found then
    return 'no_pool';
  end if;
  if p_options ? 'poolFor'
     and p_options -> 'poolFor' is distinct from jsonb_build_object(
       'formatSlug', p_room.format_slug,
       'teams', p_room.teams,
       'lineup', p_room.lineup,
       'rookiePicks', p_room.rookie_picks,
       'rookieRounds', p_room.rookie_rounds,
       'rookieClassYear', p_room.rookie_class_year
     ) then
    return 'settings_moved';
  end if;

  perform 1 from public.mock_draft_seats s where s.room_id = p_room.id for update;
  select count(*) into v_seats
    from public.mock_draft_seats s
   where s.room_id = p_room.id;
  if v_seats <> p_room.teams then
    raise exception 'mock draft room has % seats for % teams', v_seats, p_room.teams;
  end if;

  if p_room.seat_order = 'random' then
    perform public.mock_draft_int_move_seats(
      p_room.id,
      (select array_agg(n order by random()) from generate_series(1, p_room.teams) n)
    );
  end if;
  update public.mock_draft_seats s
     set resolved_cpu_plan = s.cpu_plan
   where s.room_id = p_room.id
     and s.is_computer
     and s.cpu_plan <> 'mix';
  update public.mock_draft_seats s
     set resolved_cpu_plan = coalesce(
           p_options -> 'cpuPlans' ->> d.turn::text,
           v_takeover_mode
         )
    from (
      select r.seat, row_number() over (order by r.seat) as turn
        from public.mock_draft_seats r
       where r.room_id = p_room.id
         and r.is_computer
         and r.cpu_plan = 'mix'
    ) d
   where s.room_id = p_room.id
     and s.seat = d.seat;

  if jsonb_typeof(p_options -> 'rookiePickValues') = 'array' then
    v_values := array(
      select (e.item #>> '{}')::numeric
        from jsonb_array_elements(p_options -> 'rookiePickValues') with ordinality e(item, spot)
       order by e.spot
    );
  end if;
  update public.mock_draft_rooms r
     set status = 'live',
         started_at = clock_timestamp(),
         current_pick_no = 1,
         cpu_weights = p_options -> 'cpuWeights',
         rookie_pick_values = v_values,
         projection_source = v_projection_source
   where r.id = p_room.id;
  perform public.mock_draft_int_restart_clock(p_room.id);
  perform public.mock_draft_int_send_state(p_room.id, p_actor_name);
  perform public.mock_draft_int_log(p_room.id, p_actor_id, 'room.start');
  return 'ok';
end;
$$;

revoke execute on function public.mock_draft_int_start(public.mock_draft_rooms, uuid, text, jsonb)
  from public, anon, authenticated, service_role;
```

After applying: proacl for the function should read {postgres=X/postgres}. In one begin and rollback, a start without takeoverMode should raise and a normal start should return ok.

Scripts: C:\Users\mjwal\AppData\Local\Temp\claude\s\327477766575\scratchpad\cpu-review2 (t.ts prints a draft, study.ts and study2.ts try the fixes, k.ts is finding 5, m2.ts the fall bonus, patch.mjs and patch2.mjs the exact changes tried). A temp folder.
