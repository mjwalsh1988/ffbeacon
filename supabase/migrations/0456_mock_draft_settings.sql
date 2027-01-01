-- Mock draft settings: one row that holds the feature switch, the limits and
-- every number an admin can tune (mock draft plan sections 9.3, 12.16, 14, 21.2).
--
-- Access matrix
--   mock_draft_settings   anon: none   authenticated: none   service_role: all
--
-- Same shape as on_the_clock_settings (migration 0106): one jsonb document with
-- the id pinned to 'global'. Code defaults fill any key that is missing, so a
-- setting added later needs no migration. The row ships with the feature OFF.
-- updated_by comes from the verified admin session, never from the browser.

create table if not exists public.mock_draft_settings (
  id text primary key default 'global' check (id = 'global'),
  settings jsonb not null check (
    jsonb_typeof(settings) = 'object'
    -- The switch must always be there and be true or false.
    and coalesce(jsonb_typeof(settings #> '{feature,enabled}') = 'boolean', false)
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

create index if not exists mock_draft_settings_updated_by_idx
  on public.mock_draft_settings (updated_by);

alter table public.mock_draft_settings enable row level security;
create policy mock_draft_settings_service_role_all on public.mock_draft_settings
  for all to service_role using (true) with check (true);
revoke all on table public.mock_draft_settings from anon, authenticated;
grant all on table public.mock_draft_settings to service_role;

create trigger mock_draft_settings_set_updated_at
  before update on public.mock_draft_settings
  for each row execute function public.set_updated_at();

comment on table public.mock_draft_settings is
  'Service role only. One row (id = global) of mock draft settings. Code defaults fill any missing key.';

-- cpuWeights holds only the weights an admin changed. rookieClassYear null means
-- the calendar decides. There is no retention number for picks, seats or room
-- settings, because those are kept with no end date.
insert into public.mock_draft_settings (id, settings)
values (
  'global',
  '{
    "feature": { "enabled": false },
    "limits": { "openRoomsPerMember": 3, "lobbyIdleHours": 24 },
    "chat": { "messagesPerMember": 8, "windowSeconds": 30 },
    "cpuWeights": {},
    "rookieClassYear": null,
    "injury": { "minGamesPerSeason": 2, "repeatSeasons": 2, "highRiskGames": 12 },
    "retention": { "chatDays": 30, "unusedRoomHours": 24 },
    "blockedWords": []
  }'::jsonb
)
on conflict (id) do nothing;
