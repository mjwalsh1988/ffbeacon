-- Migration 0438: remove stored Sleeper "mascot message" lines from league_users
--
-- Sleeper's member object carries the lines managers write at opponents, under
-- metadata->'metadata' as mascot_message_leg_N. league_users is public, and the
-- sync no longer stores them (lib/sleeper-mascot-lines.ts). This one-time
-- cleanup removes the ones already stored. The on/off setting (mascot_message),
-- the pose names (mascot_message_emotion_leg_N) and the item ids stay: they do
-- not start with the prefix below, and none is written text.
-- Data only: no table, column or policy changes. The removed text cannot be
-- restored from our side, which is the intent.
--
-- APPLY AFTER THE NEW CODE IS DEPLOYED (about 15 minutes after), so no old
-- request can write a line back.
--
-- Record first, and expect 0 afterwards. Count again the next day:
--   select count(*) from public.league_users
--    where jsonb_typeof(metadata->'metadata') = 'object'
--      and exists (select 1 from jsonb_object_keys(metadata->'metadata') k
--                   where starts_with(k, 'mascot_message_leg'));
-- On 2026-12-30: 202 rows, holding 376 such keys, in 73 leagues.
--
-- Access matrix for league_users, unchanged (from 0021):
--   anon          : SELECT
--   authenticated : SELECT
--   service_role  : ALL
--   client writes : BLOCKED

update public.league_users
   set metadata = jsonb_set(metadata, '{metadata}', (
         select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb)
           from jsonb_each(metadata->'metadata') e
          where not starts_with(e.key, 'mascot_message_leg')))
 where jsonb_typeof(metadata->'metadata') = 'object'
   and exists (select 1 from jsonb_object_keys(metadata->'metadata') k
                where starts_with(k, 'mascot_message_leg'));
