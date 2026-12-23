-- Ask BEAM master switch, stored off.
--
-- Data only: no schema change and no policy change.
--
-- Access matrix for public.beam_settings (unchanged):
--   anon           none
--   authenticated  none
--   service_role   all

update public.beam_settings
set settings = jsonb_set(settings, '{feature}', '{"enabled": false}'::jsonb, true),
    updated_at = now()
where id = 'global';
