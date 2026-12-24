-- A member's own Game Plan choices, and the advice rebuilt from them.
--
-- game_plan_choices holds what one account asked for on one of its own teams:
-- players and picks it will not trade, players it does not want, teams it will
-- not trade with, its own direction and the positions it wants. One row per
-- account, league and roster. The Game Plan and Trade Ideas both read it.
--
-- game_plan_personal_results holds the advice parts of a Game Plan rebuilt with
-- those choices. It is a cache for one account. The shared plan stays in
-- league_blueprint_cache, which never holds anything personal.
--
-- order_admin_snapshots gains the choices in force when a team review was
-- ordered. The plan copy beside them becomes optional, because a member can
-- order before a plan was ever stored.
--
-- Access matrix:
--   table                        anon   authenticated                     service_role
--   game_plan_choices            none   SELECT, INSERT, UPDATE, DELETE    ALL
--                                       on own rows (writes only while
--                                       the account is not suspended)
--   game_plan_personal_results   none   none                              ALL
--   order_admin_snapshots        none   none (unchanged)                  ALL
--
-- The server action checks team ownership, membership and every id before it
-- writes. These policies are the second line.

create table if not exists public.game_plan_choices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  league_id uuid not null references public.leagues(id) on delete cascade,
  roster_id integer not null,
  never_trade_player_ids uuid[] not null default '{}',
  never_trade_pick_keys text[] not null default '{}',
  never_target_player_ids uuid[] not null default '{}',
  never_trade_with_roster_ids integer[] not null default '{}',
  direction text,
  want_positions text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint game_plan_choices_one_per_team unique (user_id, league_id, roster_id),
  constraint game_plan_choices_direction_check
    check (direction is null or direction in ('compete', 'rebuild')),
  constraint game_plan_choices_positions_check
    check (want_positions <@ array['QB', 'RB', 'WR', 'TE']::text[] and cardinality(want_positions) <= 4),
  constraint game_plan_choices_caps_check
    check (
      cardinality(never_trade_player_ids) <= 25
      and cardinality(never_trade_pick_keys) <= 25
      and cardinality(never_target_player_ids) <= 25
      and cardinality(never_trade_with_roster_ids) <= 25
    )
);

create index if not exists game_plan_choices_league_idx on public.game_plan_choices (league_id);

alter table public.game_plan_choices enable row level security;

create policy game_plan_choices_service_role_all on public.game_plan_choices
  for all to service_role using (true) with check (true);
create policy game_plan_choices_select_own on public.game_plan_choices
  for select to authenticated using ((select auth.uid()) = user_id);
create policy game_plan_choices_insert_own on public.game_plan_choices
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy game_plan_choices_update_own on public.game_plan_choices
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy game_plan_choices_delete_own on public.game_plan_choices
  for delete to authenticated using ((select auth.uid()) = user_id);

-- The suspended-account backstop every user-owned table carries (0393).
create policy game_plan_choices_active_insert on public.game_plan_choices
  as restrictive for insert to authenticated
  with check ((select public.account_is_active()));
create policy game_plan_choices_active_update on public.game_plan_choices
  as restrictive for update to authenticated
  using ((select public.account_is_active()))
  with check ((select public.account_is_active()));
create policy game_plan_choices_active_delete on public.game_plan_choices
  as restrictive for delete to authenticated
  using ((select public.account_is_active()));

revoke all on table public.game_plan_choices from anon, authenticated;
grant select, insert, update, delete on table public.game_plan_choices to authenticated;

create table if not exists public.game_plan_personal_results (
  user_id uuid not null references auth.users(id) on delete cascade,
  league_id uuid not null references public.leagues(id) on delete cascade,
  roster_id integer not null,
  source text not null,
  fingerprint text not null,
  advice jsonb not null,
  generated_at timestamptz not null default now(),
  primary key (user_id, league_id, roster_id, source)
);

create index if not exists game_plan_personal_results_league_idx
  on public.game_plan_personal_results (league_id);
create index if not exists game_plan_personal_results_generated_idx
  on public.game_plan_personal_results (generated_at);

alter table public.game_plan_personal_results enable row level security;

create policy game_plan_personal_results_service_role_all on public.game_plan_personal_results
  for all to service_role using (true) with check (true);

revoke all on table public.game_plan_personal_results from anon, authenticated;

comment on table public.game_plan_personal_results is
  'Service role only. Advice rebuilt with one member''s choices. Never written to the shared plan.';

alter table public.order_admin_snapshots
  add column if not exists game_plan_choices jsonb,
  alter column blueprint_view drop not null;

comment on column public.order_admin_snapshots.game_plan_choices is
  'The customer''s Game Plan choices when the review was ordered, with names. Null when they had none.';
