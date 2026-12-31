-- Migration 0451: index the Beacon Brief worker's "last finished sweep" read.
--
-- Access matrix: UNCHANGED. This adds one index. beacon_brief_queue stays
-- service role only (migration 0087).
--
-- WHY
--   The worker runs every minute and asks for the newest finished
--   deletion_sweep job (ensureDeletionSweepScheduled in
--   lib/beacon-brief/worker.ts). With no index for it, every run read the whole
--   queue and sorted every sweep it had ever done: 48,479 full scans reading 397
--   million rows between 2026-11-27 and 2026-12-30. With this index it is one
--   entry.
--
-- No rows are deleted here. beacon_brief_moderation.queue_job_id cascades
-- (migration 0150), so removing an old job can remove its review item.
--
-- The table holds about 8,800 rows (2 MB), so a plain build takes milliseconds.
create index if not exists idx_beacon_brief_queue_last_sweep
  on public.beacon_brief_queue (updated_at desc)
  where job_type = 'deletion_sweep' and status = 'done';
