-- Migration 0449: keep a replaced edition's original draft off the public row
--
-- A backfill kept the previous draft, research notes included, in
-- articles.metadata.pre_backfill_payload. The public policy on articles covers
-- every column of a published row, so anyone could read it. The copy now lives
-- on brief_editions, which only the server can read.
--
-- Access matrix (unchanged; the new column takes the table's policy):
--   brief_editions
--     anon          : NONE
--     authenticated : NONE
--     service_role  : ALL
--     client writes : BLOCKED
--
-- Apply BEFORE deploying the code that reads the column. Safe to run again: the
-- copy never overwrites a kept original, and a key is removed from an article
-- only once its edition row holds a copy.

alter table public.brief_editions
  add column if not exists pre_backfill_payload jsonb;

comment on column public.brief_editions.pre_backfill_payload is
  'The draft that was live before the first backfill, as {replaced_at, draft_payload}. Server only.';

update public.brief_editions as e
set pre_backfill_payload = a.metadata -> 'pre_backfill_payload'
from public.articles as a
where a.id = e.article_id
  and a.metadata ? 'pre_backfill_payload'
  and e.pre_backfill_payload is null;

update public.articles as a
set metadata = a.metadata - 'pre_backfill_payload'
where a.metadata ? 'pre_backfill_payload'
  and exists (
    select 1
    from public.brief_editions as e
    where e.article_id = a.id
      and e.pre_backfill_payload is not null
  );
