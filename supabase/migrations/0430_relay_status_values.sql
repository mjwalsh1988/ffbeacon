-- Migration 0430: the values a Relay status may hold.
--
-- Adds ten values to relays.availability: no_designation, questionable_return,
-- practice_dnp, practice_limited, practice_full, activated, elevated,
-- return_designated, out_season and sidelined. Every earlier value stays, so
-- stored rows and the running code are unaffected.
--
-- APPLY BEFORE THE DEPLOY. New code against the old constraint fails its insert.
--
-- Access matrix (unchanged by this migration, no policy changes):
--   relays   anon and authenticated SELECT published rows; service_role ALL

alter table public.relays drop constraint if exists relays_availability_check;
alter table public.relays add constraint relays_availability_check
  check (availability in (
    'out', 'doubtful', 'questionable', 'active', 'ir', 'pup', 'released',
    'signed', 'traded', 'suspended', 'waived', 'no_designation',
    'questionable_return', 'practice_dnp', 'practice_limited', 'practice_full',
    'activated', 'elevated', 'return_designated', 'out_season', 'sidelined', 'none'
  ));
