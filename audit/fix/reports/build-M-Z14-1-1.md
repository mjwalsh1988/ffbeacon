Build report M-Z14-1-1 (issues 94 and 93)

94. Silent value changes and the value recipe readable by the public

Was wrong: the public read policies on player_value_history and draft_pick_values
hand out every column, including metadata (value inputs, factors, written
reasoning, manual pick changes).

Checked first (read only): anon and authenticated hold table-wide SELECT on both
tables today. No view or function reads them. Every read of metadata is on the
service role (app/admin/beacon/rankings/page.tsx and
lib/calculate-beacon-values.ts). No read selects "*".

Changed: migration 0421 revokes the table SELECT from visitors and grants back
every column except metadata. formula_offset stays readable, as the verifier
directs. No app code change. It can be applied before or after the deploy.

Tests: lib/security/migration-0421.test.ts (the grant lists equal the generated
columns minus metadata; only the two service role files ask for metadata).

93. The draft sync lock can expire and an older sync undo a newer one

Was wrong: complete and release matched on draft id only, and the older run
could delete the newer run's picks.

Changed:
- Migration 0422: sync_token column; claim returns lock_token; complete and
  release take an optional p_token; new write_on_the_clock_picks locks the draft
  row, checks the token, then upserts and deletes reverted picks in one
  transaction. Service role only.
- lib/on-the-clock/cache.ts: lockToken on the claim result, writeSyncPicks,
  token passed to complete and release.
- lib/on-the-clock/sleeper-sync.ts: with a token, picks go through that
  function, the draft row is updated only where sync_token matches, and a
  superseded run returns "synced-by-other" without writing the ledgers,
  completing or releasing.
- Safe in either deploy order. Without the migration the code takes the old
  write path; old code works against the new functions.

The lock stays at 15 seconds. A longer one needs the "lock no longer than the
cooldown" rule relaxed, and the token removes the harm.

Tests: lib/on-the-clock/sleeper-sync-lock-token.test.ts.

Files changed
- supabase/migrations/0421_value_tables_public_columns.sql (new)
- supabase/migrations/0422_on_the_clock_sync_lock_token.sql (new)
- lib/on-the-clock/cache.ts
- lib/on-the-clock/sleeper-sync.ts
- lib/on-the-clock/sleeper-sync-lock-token.test.ts (new)
- lib/security/migration-0421.test.ts (new)

DATABASE STEP
1. Apply supabase/migrations/0421_value_tables_public_columns.sql. Then confirm
   that an anon select of metadata fails on both tables, the player page chart
   and breakdown still load, and the admin rankings page still shows reasons.
2. Apply supabase/migrations/0422_on_the_clock_sync_lock_token.sql, then
   regenerate lib/database.types.ts. Then run one live draft sync.

Owner questions
1. The size of a silent value change stays visible to someone who queries the
   database directly. The trend arrows still hide it. Choices: leave it as is,
   or have the player page and breakdown read it with the server key and hide
   it too. My pick: leave it, since a jump in the public value with no matching
   trend shows the same thing.

Checks
- npx vitest run on migration-0421, lib/on-the-clock, app/api/on-the-clock and
  app/admin/on-the-clock: 661 passed, 2 failed on a parsing mistake in my new
  test. Fixed, and the two new test files rerun: 11 passed.
- npx eslint on the four TypeScript files: clean.
- npx tsc --noEmit: errors only in app/leagues/[league_id]/game-plan/page.tsx,
  which this batch did not touch.

Not checked
- Neither migration has run against a database. The SQL is unexecuted.
- No browser or screen reader pass (no interface change).

Review fixes
1. Migration 0422 header: on_the_clock_pick_cache is now described as anon none,
   authenticated SELECT, writes by service_role only.
2. lib/security/migration-0421.test.ts collects grants from every migration
   numbered 0421 and above and compares the union.
3. lib/on-the-clock/sleeper-sync.ts: the comment now says writes to the live board
   are conditional on the token and the two ledgers run only after that check.
Checks: vitest on migration-0421 and the sleeper-sync tests, 29 passed; eslint
clean; tsc errors only in app/leagues/[league_id]/game-plan/page.tsx (not mine).
