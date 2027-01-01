-- The projection engine each draft value row was built from.
--
-- Additive and nullable. No backfill: existing rows stay null until the next
-- nightly build writes them. Access is unchanged (the table's existing
-- policies apply to the new column).

alter table public.draft_value_targets
  add column if not exists projection_source text;

comment on column public.draft_value_targets.projection_source is
  'Slug of the projection engine behind projected_points, points_above_replacement and the accuracy figures on this row. Null on rows written before the column existed.';
