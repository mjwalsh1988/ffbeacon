-- The availability figure readers see counts ruled-out weeks (audit 88).
--
-- Access matrix (unchanged, the table's existing policies apply)
--   player_projection_accuracy: anon, authenticated SELECT; service_role ALL
--
-- availability_rate is left as it is, because the projection engines apply it.
-- shown_availability_rate is for display only. Both columns are filled by the
-- next run of lib/calculate-projection-accuracy.ts. Additive: safe before or
-- after the code that uses it is deployed.

alter table public.player_projection_accuracy
  add column if not exists shown_availability_rate numeric
    check (shown_availability_rate >= 0 and shown_availability_rate <= 1),
  add column if not exists weeks_ruled_out integer check (weeks_ruled_out >= 0);

comment on column public.player_projection_accuracy.shown_availability_rate is
  'Weighted share of finished weeks projected or ruled out in which the player played. Display only.';
comment on column public.player_projection_accuracy.weeks_ruled_out is
  'Finished weeks marked out that shown_availability_rate counts. Unweighted.';

notify pgrst, 'reload schema';
