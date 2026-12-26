-- Migration 0424: relay_previous_slugs
--
-- Every address a Relay used to have. When a Relay's slug changes, the old one
-- goes here, and /brief/relay/[slug] answers it with a permanent redirect to
-- the Relay's current address, so a link somebody shared keeps working.
--
-- A row names the Relay, not the new slug, so a second change needs no second
-- edit here: every old address goes straight to the current one.
--
-- Written by lib/relays/write.ts when it changes a slug. A slug changed by hand
-- in SQL needs its row added in the same transaction. Before setting a slug by
-- hand, check that it is not in this table: links to the Relay that used to have
-- it would open the wrong report. Slugs made by the app are checked. Read by the server only,
-- through lib/relays/previous-slugs.ts.
--
-- Apply BEFORE the code that reads it is live. The older code ignores it.
--
-- Access matrix:
--   anon          : NONE
--   authenticated : NONE
--   service_role  : ALL
--   client writes : BLOCKED

create table if not exists public.relay_previous_slugs (
  old_slug text primary key check (old_slug ~ '^[a-z0-9-]{1,120}$'),
  relay_id uuid not null references public.relays(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists relay_previous_slugs_relay_id_idx
  on public.relay_previous_slugs (relay_id);

alter table public.relay_previous_slugs enable row level security;

drop policy if exists relay_previous_slugs_service_role_all on public.relay_previous_slugs;
create policy relay_previous_slugs_service_role_all on public.relay_previous_slugs
  for all to service_role using (true) with check (true);

revoke all on public.relay_previous_slugs from public, anon, authenticated;
grant select, insert, update, delete on public.relay_previous_slugs to service_role;

comment on table public.relay_previous_slugs is
  'Old Relay permalink slugs. /brief/relay/[slug] redirects each one to the current slug of its Relay.';
