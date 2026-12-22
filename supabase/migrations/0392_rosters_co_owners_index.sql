-- Index for finding the rosters a Sleeper account co-owns:
--   co_owners @> '["<sleeper user id>"]'
--
-- "Also free in" on the Waivers page asks this with no league filter, over
-- every stored roster. jsonb_path_ops serves containment only, which is the one
-- operator used, and is smaller than the default jsonb operator class.
--
-- Access matrix: unchanged. No table, column or policy changes.

create index if not exists idx_rosters_co_owners
  on public.rosters using gin (co_owners jsonb_path_ops);
