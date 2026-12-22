-- 0390: On The Clock draft cache and draft snapshots become server only.
--
-- Access matrix after this migration
--   on_the_clock_draft_cache      anon: none   authenticated: none   service_role: all
--   on_the_clock_draft_snapshots  anon: none   authenticated: none   service_role: all
--   on_the_clock_pick_snapshots   anon: none   authenticated: none   service_role: all
--   on_the_clock_pick_cache       unchanged here (public SELECT stays; see below)
--
-- Why: On The Clock now requires sign in (cockpit decision D11, CK-T309). The
-- routes refuse a signed-out caller, but these three tables still carried a
-- public SELECT policy (0107, 0121, and the column grants of 0184), so a
-- signed-out caller could read finished draft grades, awards, boards, league
-- users and rosters straight from the API with the publishable key. Every
-- read of these tables in the app goes through the service role client
-- (lib/on-the-clock/cache.ts, draft-snapshot.ts, sleeper-sync.ts, the snapshot
-- route, the draft trade action, the admin panel), so nothing in the app needs
-- a client policy.
--
-- Not changed here: on_the_clock_pick_cache keeps its public SELECT policy,
-- because the draft room's Realtime subscription reads it with the browser
-- client. Narrowing it to authenticated has to wait until the sign-in rule is
-- live on the site, or a guest's room would stop receiving Realtime picks.

drop policy if exists on_the_clock_draft_cache_select_public
  on public.on_the_clock_draft_cache;
drop policy if exists on_the_clock_draft_snapshots_select_public
  on public.on_the_clock_draft_snapshots;
drop policy if exists on_the_clock_pick_snapshots_select_public
  on public.on_the_clock_pick_snapshots;

-- A table-level revoke also removes the column-level SELECT grants of 0184.
revoke select on public.on_the_clock_draft_cache from public, anon, authenticated;
revoke select on public.on_the_clock_draft_snapshots from public, anon, authenticated;
revoke select on public.on_the_clock_pick_snapshots from public, anon, authenticated;
