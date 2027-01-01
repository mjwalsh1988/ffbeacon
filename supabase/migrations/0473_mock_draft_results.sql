-- The grades and lineup ranking of a finished mock draft (mock draft plan section
-- 12.7, MD-T059). Additive: one column on mock_draft_rooms.
--
-- Access matrix: unchanged. No table is added here, and the column is covered by
-- the table's own policy, mock_draft_rooms_service_role_all.
--   mock_draft_rooms   anon: none   authenticated: none   service_role: all
-- Members never read it directly. The room service hands it out after its own
-- access check.
--
-- Why it is stored: a grade compares each pick with the values and ADP of the whole
-- player pool as frozen when the draft started, and that pool is deleted once the
-- draft ends. Worked out again later from new values, a finished draft would change
-- its grade.
--
-- The application writes it once, after the last pick and before the pool is
-- deleted, only while it is null (lib/mock-draft/server/finish-room.ts). Null on a
-- finished room means not stored yet, and that room keeps its pool.

-- Safe to run again: each part is skipped when it is already there.
alter table public.mock_draft_rooms
  add column if not exists results jsonb;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'mock_draft_rooms_results_check' and conrelid = 'public.mock_draft_rooms'::regclass
  ) then
    alter table public.mock_draft_rooms
      add constraint mock_draft_rooms_results_check
        check (results is null or (status = 'complete' and jsonb_typeof(results) = 'object'));
  end if;
end $$;

comment on column public.mock_draft_rooms.results is
  'Draft grades and lineup ranking by seat number, stored once when the draft finishes. Holds no member''s name, so none outlives an account. Null on a finished room means not stored yet: keep its pool.';
