-- Saved waiver wire boards, one copy per week (audit 89).
--
-- Access matrix
--   waiver_wire_boards: anon, authenticated SELECT; service_role ALL
--   No client writes: there is no insert, update or delete policy.
--
-- A past week's page cannot be rebuilt as it stood, because rankings, values
-- and roster rates hold today's figures only. lib/waiver-wire/save-boards.ts
-- saves the live week's board once, before its first kickoff, for each format
-- and value source. The first save wins and is never overwritten. Additive:
-- safe before or after the code that uses it is deployed.

create table if not exists public.waiver_wire_boards (
  season integer not null,
  week integer not null check (week between 1 and 18),
  format_config_id uuid not null references public.format_configs (id) on delete cascade,
  source text not null,
  projection_source text not null,
  board jsonb not null,
  saved_at timestamptz not null default now(),
  primary key (season, week, format_config_id, source)
);

alter table public.waiver_wire_boards enable row level security;

drop policy if exists waiver_wire_boards_select_public on public.waiver_wire_boards;
create policy waiver_wire_boards_select_public on public.waiver_wire_boards
  for select to anon, authenticated using (true);

drop policy if exists waiver_wire_boards_service_role_all on public.waiver_wire_boards;
create policy waiver_wire_boards_service_role_all on public.waiver_wire_boards
  for all to service_role using (true) with check (true);

notify pgrst, 'reload schema';
