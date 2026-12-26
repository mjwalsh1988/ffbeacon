Verdict: safe to commit. 0 high, 0 medium, 3 low. The low findings are comment and test upkeep; none blocks.

Review of batch M-Z14-1-1 (issues 94 and 93)

What was run
- Both migrations were run on the project database, each inside one begin and
  rollback call. A later read confirmed nothing persisted (no sync_token column,
  no write_on_the_clock_picks, no test row, metadata still readable by anon).
  The 0422 bodies were run with comments left out and whitespace condensed.
- npx vitest run on the two new test files, the two other sleeper-sync tests and
  the sync route test: 5 files, 52 tests, all passed.
- Not run: two truly simultaneous database sessions (one call is one session),
  a request through the live API after the grant change, tsc, eslint, a browser.

Findings

1. Low. supabase/migrations/0422_on_the_clock_sync_lock_token.sql line 5.
   The access matrix says on_the_clock_pick_cache is "public SELECT". The live
   policy is on_the_clock_pick_cache_select_authenticated, and anon has no SELECT.
   Failure: a later author trusts the matrix and grants anon, or assumes signed-out
   visitors can read picks.
   Fix: change the line to
   "on_the_clock_pick_cache  : anon none, authenticated SELECT, writes by service_role only".

2. Low. lib/security/migration-0421.test.ts lines 30 to 50.
   The test compares the generated columns with the grants in 0421 alone. Failure:
   a later migration adds a column and grants it correctly, types are regenerated,
   and this test fails. The only way to pass is then to edit an applied migration
   or weaken the test. The 0421 header tells authors to grant in a later migration,
   so the two disagree.
   Fix: collect grants for these two tables from every migration numbered 0421 and
   above, and compare the union.
   The reader scan also sees only a literal .from("table") in app, lib and
   components. It misses .from(table) (lib/on-the-clock/board-loader.ts line 52,
   lib/data-freshness.ts line 363) and scripts. Those were checked by hand here
   and are fine.

3. Low. lib/on-the-clock/sleeper-sync.ts lines 226 to 228.
   The comment says "Every write below is conditional on this run's token". The
   draft-selections ledger and the pick-observations writes (lines 484 to 557) are
   not. They run only after the token-checked draft row update succeeds, so a run
   superseded before that point writes nothing. A run superseded during those side
   writes can still finish them. It cannot touch the board, the pick count, the
   cooldown or the newer lock.
   Fix: reword to "Every write to the live board is conditional on this run's
   token; the two ledgers below run only after that check has passed."

Issue 94, checked
- Method: column grants. The table-wide SELECT is revoked from public, anon and
  authenticated by name, then SELECT is granted on every column except metadata.
  The RLS policies stay as they are and policy names follow CLAUDE.md.
- Result in the rolled-back run, the same for anon and authenticated on both tables:
  - metadata, "*", a filter on metadata and an ordering on metadata: permission denied.
  - the player chart query including formula_offset, the value query joined to
    players, and the pick snapshot query: rows returned as before.
  - insert into draft_pick_values: refused by RLS. An update matched no rows.
  - service_role: reads metadata and "*" on both tables.
- Readers: every .from on either table was listed, including variable table names
  and embedded player joins. No visitor read asks for metadata or "*". The two
  metadata reads (app/admin/beacon/rankings/page.tsx and
  lib/calculate-beacon-values.ts, called from the cron route and a script) use the
  service key. The admin overview count selects id. Scripts use the secret key. No
  view, database function or realtime publication uses either table.
- A PostgREST read names the requested columns, so a named read works and a "*"
  read fails outright; none exists. Generated types do not carry grants and do not
  change for 0421.
- rankings.metadata stays public. It holds only the input value and the name of the
  table it came from, so it does not reopen the recipe.
- Noted, not a finding: anon and authenticated still hold table-level insert, update
  and delete rights from Supabase's defaults. RLS blocks them, as before.

Issue 93, checked in the rolled-back run
- A claims and gets a token. A second claim while locked is refused, gets no token
  and does not change A's token.
- The lock expires (a slow or crashed A). B claims and gets a new token. A crash
  therefore blocks others only for the 15 second lock, as today.
- B writes 5 picks. A then writes 3: returns false, 5 rows remain. A's draft row
  update, complete and release change nothing, and B's lock is still held.
- B can store an empty board (reset draft) and complete normally.
- A null token writes nothing. sync_token is not readable by anon or authenticated,
  and neither role can execute any of the four functions.
- True overlap, by reading: the write takes a row lock on the draft row, and a claim
  updates that same row. A claim waits for a write in progress. A write that waited
  for a claim rechecks the token and returns false.
- Migration first, old code: calls without a token behave as before. Old instances
  are not protected until they are replaced by the deploy.
- Code first: no lock_token comes back, so the code takes the old path and sends no
  new argument. Covered by a test.
- For a few seconds after 0422 is applied under new code, the API may not know the
  new function yet. That sync shows "Sync failed" and the lock clears by expiry.
  Applying before the deploy avoids this.
- No sleep and no new rate limit was added. The lock stays at 15 seconds. All
  Sleeper reads still go through lib/sleeper.ts.
- No guard.test.ts or naming.test.ts file is changed in the tree.

Migration numbering
- 0421_value_tables_public_columns.sql (this batch)
- 0422_on_the_clock_sync_lock_token.sql (this batch)
- 0423_clear_contact_message_ip_hashes.sql (another builder)
- 0424_relay_previous_slugs.sql (the relay redirect)
- No clash. No rename needed.

Release order
1. Apply 0421 any time, before or after the deploy. Neither old nor new code reads
   metadata with a visitor's access.
2. Apply 0422 before the deploy. After also works, with the short window above.
3. Regenerate lib/database.types.ts after 0422.
4. Neither depends on 0409 to 0420, so both can go in before the deploy even though
   0420 waits until after it.
5. After applying: confirm an anon API read of metadata fails on both tables, open a
   player page and a breakdown, open admin rankings, and run one live draft sync.

Owner question: the size of a silent value change
- What a stranger could learn: someone who queries the database directly, using the
  public key every browser gets, can see how many points a published value sits
  above or below the market figure, for each player, format and day. 2,450 stored
  rows have a difference today, the largest 2,934 points. They would not see the
  reason, the sources or the written notes once 0421 is applied.
- Choice A: leave it readable. Nothing on the site changes.
- Choice B: hide it too. The player page and the breakdown must first be changed to
  read it with the server key, and that code must be live before the column is hidden.
- Pick: A for now. The value itself is public, so a jump with no matching trend
  already hints at a silent change. The builder's reason is slightly too strong,
  though: the column gives the exact size, where the jump gives only a hint. Choose B
  if the exact size of a silent change must stay private.
