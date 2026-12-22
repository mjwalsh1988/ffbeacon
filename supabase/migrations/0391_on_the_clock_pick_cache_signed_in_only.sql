-- 0391: the On The Clock pick cache is readable by signed-in readers only.
--
-- Access matrix after this migration
--   on_the_clock_pick_cache   anon: none   authenticated: SELECT all rows   service_role: all
--
-- Why: On The Clock requires sign in (cockpit decision D11, CK-T309), and 0390
-- already made the draft cache and the draft snapshots server only. This table
-- was left public there because the draft room's Realtime subscription reads
-- it with the browser client, and a guest could still open a room on the live
-- site. A guest no longer can, so the public read goes. A signed-in reader
-- keeps SELECT: Realtime delivers a row only to a role that may read it. Every
-- other read and every write of this table uses the service role client.
--
-- The policy name is outside the usual set ({table}_select_public or _own)
-- because neither describes it: every signed-in reader, all rows.

drop policy if exists on_the_clock_pick_cache_select_public
  on public.on_the_clock_pick_cache;

create policy on_the_clock_pick_cache_select_authenticated
  on public.on_the_clock_pick_cache
  for select
  to authenticated
  using (true);

revoke select on public.on_the_clock_pick_cache from public, anon;
