-- Migration 0437: league_matchups.points holds a commissioner's score override
--
-- Sleeper lets a commissioner override a team's score for a week. The override
-- arrives as metadata.custom_points and is the official result, 0 included. The
-- sync stored metadata.points instead. This one-time repair writes the override,
-- rounded to 2 decimals, into points. Data only: no table, column or policy
-- changes, and is_final and synced_at are left alone.
--
-- APPLY AFTER THE NEW CODE IS DEPLOYED (about 15 minutes after), so no old
-- request can write the original score back.
--
-- Record first:
--   select count(*) as total,
--          count(*) filter (where points is distinct from round((metadata->>'custom_points')::numeric, 2)) as to_change,
--          count(distinct league_id) as leagues
--     from public.league_matchups
--    where jsonb_typeof(metadata->'custom_points') = 'number';
-- On 2026-12-30: total 81, to_change 71, leagues 12.
-- After applying, to_change must be 0. Check once more the next day.
--
-- Access matrix for league_matchups, unchanged (from 0162):
--   anon          : SELECT
--   authenticated : SELECT
--   service_role  : ALL (pulseLeague writes)
--   client writes : BLOCKED

update public.league_matchups
   set points = round((metadata->>'custom_points')::numeric, 2)
 where jsonb_typeof(metadata->'custom_points') = 'number'
   and points is distinct from round((metadata->>'custom_points')::numeric, 2);
