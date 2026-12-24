-- Behavior test: the saved Sleeper account limit (migration 0404 and later
-- replacements of save_sleeper_account, clear_sleeper_account and
-- reset_sleeper_account).
--
-- A member's own team is decided from the saved Sleeper account, so these rules
-- carry money. They live in PostgreSQL functions, which application mocks cannot
-- prove, so this runs the real ones.
--
-- Run (never persists: ephemeral users + rollback):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/security/sleeper_account_limits.test.sql
--
-- Any failed case raises an exception that lists every failure. Case 7 needs the
-- migration after 0404 that treats a save over a record with no stored id, once
-- the username is cleared too, as not a change.
--
-- The Sleeper ids are 30 digits long, so they match no real account.

begin;

do $harness$
declare
  A uuid := gen_random_uuid();
  B uuid := gen_random_uuid();
  L uuid := gen_random_uuid();  -- saved before ids were stored
  ID1 text := '900000000000000000000000000001';
  ID2 text := '900000000000000000000000000002';
  ID3 text := '900000000000000000000000000003';
  ID4 text := '900000000000000000000000000004';
  r jsonb;
  ok boolean;
  n int;
  role_name text;
  sig text;
  failures text := '';
begin
  insert into auth.users(id) values (A), (B), (L);
  execute 'set local role service_role';

  -- 1. The first save is free.
  r := public.save_sleeper_account(A, 'one', ID1, null, null, 'save', null);
  if r->>'status' is distinct from 'saved' or r->>'change' is distinct from 'false'
     or r->>'next_change_at' is not null then
    failures := failures || E'\n [1] first save: ' || r::text;
  end if;

  -- 2. Clear, then the same account: not a change, even under a new username.
  perform public.clear_sleeper_account(A);
  r := public.save_sleeper_account(A, 'one_renamed', ID1, null, null, 'save', null);
  if r->>'status' is distinct from 'saved' or r->>'change' is distinct from 'false' then
    failures := failures || E'\n [2] same account after a clear: ' || r::text;
  end if;

  -- 3. Another FF Beacon account cannot save it, and learns nothing about who has it.
  r := public.save_sleeper_account(B, 'one', ID1, null, null, 'save', ID1);
  if r is distinct from jsonb_build_object('status', 'taken') then
    failures := failures || E'\n [3] a second account: ' || r::text;
  end if;

  -- 4. Clear, then a different account: a change. It is asked first, only the
  --    exact account agreed to counts, and nothing is written until then.
  perform public.clear_sleeper_account(A);
  r := public.save_sleeper_account(A, 'two', ID2, null, null, 'save', null);
  if r->>'status' is distinct from 'confirm' then
    failures := failures || E'\n [4a] different account after a clear: ' || r::text;
  end if;
  r := public.save_sleeper_account(A, 'two', ID2, null, null, 'save', ID3);
  if r->>'status' is distinct from 'confirm' then
    failures := failures || E'\n [4b] confirmed another account: ' || r::text;
  end if;
  select count(*) into n from public.user_preferences
    where user_id = A and coalesce(sleeper_league_settings->>'sleeper_user_id', '') <> '';
  if n <> 0 then failures := failures || E'\n [4c] an unconfirmed change was written'; end if;
  r := public.save_sleeper_account(A, 'two', ID2, null, null, 'save', ID2);
  if r->>'status' is distinct from 'saved' or r->>'change' is distinct from 'true'
     or (r->>'next_change_at')::timestamptz is distinct from now() + interval '30 days' then
    failures := failures || E'\n [4d] confirmed change: ' || r::text;
  end if;

  -- 5. Inside the 30 days another change is locked, confirmed or not, and a clear
  --    does not open it. The same account still saves.
  r := public.save_sleeper_account(A, 'three', ID3, null, null, 'save', ID3);
  if r->>'status' is distinct from 'locked' then
    failures := failures || E'\n [5a] change inside 30 days: ' || r::text;
  end if;
  perform public.clear_sleeper_account(A);
  r := public.save_sleeper_account(A, 'three', ID3, null, null, 'save', ID3);
  if r->>'status' is distinct from 'locked' then
    failures := failures || E'\n [5b] change inside 30 days after a clear: ' || r::text;
  end if;
  r := public.save_sleeper_account(A, 'two', ID2, null, null, 'save', null);
  if r->>'status' is distinct from 'saved' or r->>'change' is distinct from 'false' then
    failures := failures || E'\n [5c] same account while locked: ' || r::text;
  end if;

  -- 6. The change opens at exactly 30 days.
  update public.sleeper_account_limits
    set last_changed_at = now() - interval '30 days' + interval '1 second' where user_id = A;
  r := public.save_sleeper_account(A, 'three', ID3, null, null, 'save', ID3);
  if r->>'status' is distinct from 'locked' then
    failures := failures || E'\n [6a] one second early: ' || r::text;
  end if;
  update public.sleeper_account_limits
    set last_changed_at = now() - interval '30 days' where user_id = A;
  r := public.save_sleeper_account(A, 'three', ID3, null, null, 'save', ID3);
  if r->>'status' is distinct from 'saved' or r->>'change' is distinct from 'true' then
    failures := failures || E'\n [6b] at 30 days: ' || r::text;
  end if;

  -- 7. A username saved before ids were stored: clear, then save it again. Not a
  --    change. The id is stored by that save, so the next different account is one.
  insert into public.user_preferences(user_id, sleeper_league_settings)
    values (L, '{"username":"legacy"}'::jsonb)
    on conflict (user_id) do update set sleeper_league_settings = excluded.sleeper_league_settings;
  insert into public.sleeper_account_limits(user_id) values (L) on conflict (user_id) do nothing;
  perform public.clear_sleeper_account(L);
  r := public.save_sleeper_account(L, 'legacy', ID4, null, null, 'save', null);
  if r->>'status' is distinct from 'saved' or r->>'change' is distinct from 'false' then
    failures := failures || E'\n [7a] legacy username after a clear: ' || r::text;
  end if;
  perform public.clear_sleeper_account(L);
  r := public.save_sleeper_account(L, 'one', ID1, null, null, 'save', null);
  if r->>'status' is distinct from 'confirm' then
    failures := failures || E'\n [7b] a different account after the id was stored: ' || r::text;
  end if;

  -- 8. The backfill never makes a change and never replaces a different username.
  r := public.save_sleeper_account(A, 'four', ID4, null, null, 'backfill', null);
  if r->>'status' is distinct from 'stale' then
    failures := failures || E'\n [8a] backfill of another username: ' || r::text;
  end if;
  r := public.save_sleeper_account(A, 'three', ID1, null, null, 'backfill', ID1);
  if r->>'status' is distinct from 'stale' then
    failures := failures || E'\n [8b] backfill of another id: ' || r::text;
  end if;

  -- 9. An admin reset gives the change back. With a clear, the next save is a
  --    first save. An account that never saved has nothing to reset.
  ok := public.reset_sleeper_account(A, null, false);
  r := public.save_sleeper_account(A, 'two', ID2, null, null, 'save', null);
  if ok is distinct from true or r->>'status' is distinct from 'confirm' then
    failures := failures || E'\n [9a] after a reset: ' || r::text;
  end if;
  ok := public.reset_sleeper_account(A, null, true);
  r := public.save_sleeper_account(A, 'two', ID2, null, null, 'save', null);
  if ok is distinct from true or r->>'status' is distinct from 'saved'
     or r->>'change' is distinct from 'false' then
    failures := failures || E'\n [9b] after a reset with a clear: ' || r::text;
  end if;
  ok := public.reset_sleeper_account(B, null, true);
  if ok is distinct from false then
    failures := failures || E'\n [9c] reset of an account that never saved';
  end if;

  execute 'reset role';

  -- 10. Nobody but the service role can run any of it.
  foreach sig in array array[
    'public.save_sleeper_account(uuid, text, text, text, text, text, text)',
    'public.clear_sleeper_account(uuid)',
    'public.reset_sleeper_account(uuid, uuid, boolean)'
  ] loop
    foreach role_name in array array['anon', 'authenticated'] loop
      if has_function_privilege(role_name, sig, 'EXECUTE') then
        failures := failures || E'\n [10] ' || role_name || ' can run ' || sig;
      end if;
    end loop;
  end loop;

  if failures <> '' then
    raise exception 'Sleeper account limit test FAILED:%', failures;
  end if;
  raise notice 'ALL Sleeper account limit assertions PASSED';
end;
$harness$;

rollback;
