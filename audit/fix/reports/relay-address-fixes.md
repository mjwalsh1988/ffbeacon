Relay address fixes

RELEASE ORDER
1. Apply 0424_relay_previous_slugs.sql.
2. Regenerate lib/database.types.ts.
3. Deploy, and wait until the new code is live.
4. Record the counts, expecting 1, 1, 1, 0.
5. Run the SQL block.
6. Open the three old addresses. Each must answer 308 to the new one, and that one 200.
The SQL is under RELEASE STEPS. Running the block before the deploy would break two links.

WHAT EXISTED
- /brief/relay/[slug] found a Relay by its current slug only. An old slug was a 404.
- legacy_article_redirects covers old article addresses only, not old Relay addresses.
- Relay pages are noindex and in no sitemap. The sitemap needed no change.
- THE DISCORD CARDS CARRY NO LINK. lib/relays/render.ts and relayCardEmbed in
  lib/beacon-brief/worker.ts put no address, tag or team link on a card, by design. A
  patch re-renders the same card, so there is no old address on Discord to replace and the
  release queues no Discord job.

WHAT WAS BUILT
- supabase/migrations/0424_relay_previous_slugs.sql (NOT APPLIED): old_slug to relay_id,
  service role only.
- lib/relays/previous-slugs.ts: find the current slug, check and record an old one.
- app/brief/relay/[slug]/page.tsx: an old address gets a permanent redirect to the
  current one. A hidden Relay stays a 404.
- app/api/og/relay/[slug]/route.tsx: an old address draws the same card.
- lib/relays/load.ts: loadRelayBySlug and loadRelayStatusBySlug throw on a failed read, so
  the error page shows and not a 404. This is also issue 1258.
- lib/relays/legacy-redirect.ts: an archived article stored under an old Relay address is
  followed to the current one.
- lib/relays/write.ts: a slug change records the old address first and is skipped if that
  fails. A new Relay cannot take an address another Relay used to have.
- Tests: lib/relays/previous-slugs.test.ts (new), lib/relays/write.test.ts (2 added, 1
  extended).
- Canonical and share tags are built from the address opened, which after the redirect is
  the current one.

CHANGED LIVE (Aiyuk, relay 5dce92ab-a555-4ad8-bd03-de3922343128)
Counted first: 1 relay with the tag, 1 relay_teams row, 1 post, 0 pending patch jobs.
- relays: 1 row, tag "Cardinals" removed. Slug left, it is right.
- relay_teams: 1 row deleted (Arizona Cardinals). None left; the post names no team.
- news_ingestions 42b7e1cf-0e52-4970-9273-73590612837c: 1 row, Cardinals removed from
  ai_result tags, teams and resolved.teamIds.
- beacon_brief_queue: 1 discord_patch job, done, no error, log says "patched".
The published week 15 Brief links to this Relay by its unchanged slug.

DECISIONS
- Parsons: the post quotes the Packers account, "today's Week 12 game against the Rams",
  and our game data has GB at LAR in week 12. New slug micah-parsons-active-packers-rams.
  Its tag "Cowboys vs Rams" and its Cowboys team link are wrong too; the SQL block fixes them.
- Smith-Njigba: the old slug was jalin-hyatt-11th-100-yard-game-nfl-record, from the
  "relay written" log row of 2026-12-26 04:10:48 UTC.
- No published article or edition holds the old Vrabel, Parsons or Smith-Njigba address.

RELEASE STEPS
Orders 1 and 2, BEFORE the deploy: apply 0424_relay_previous_slugs.sql, then regenerate
lib/database.types.ts. The new code reads the table: without it an unknown Relay address
shows the error page, and each new Relay gets a suffix on its address. The old code
ignores the table.

Order 4, AFTER the deploy is live: count first, expecting 1, 1, 1, 0.

select
  (select count(*) from relays where slug = 'vrabel-titans-not-seeking-qb-help') as vrabel,
  (select count(*) from relays where slug = 'micah-parsons-active-cowboys-rams') as parsons,
  (select count(*) from relay_teams where relay_id = '49a0dbaa-df6b-4257-b1ee-234e658b0679') as parsons_teams,
  (select count(*) from relay_previous_slugs where old_slug in
    ('vrabel-titans-not-seeking-qb-help','micah-parsons-active-cowboys-rams','jalin-hyatt-11th-100-yard-game-nfl-record')) as old_rows;

Order 5: run this block. It changes everything or nothing. Rows: 3 old addresses,
2 relays, 1 relay_teams, 2 posts.

do $$
declare n int;
begin
  insert into relay_previous_slugs (old_slug, relay_id) values
    ('vrabel-titans-not-seeking-qb-help', '7eee91cb-9e1e-4e05-b781-7cc5c7c908d8'),
    ('micah-parsons-active-cowboys-rams', '49a0dbaa-df6b-4257-b1ee-234e658b0679'),
    ('jalin-hyatt-11th-100-yard-game-nfl-record', '5deec52c-fd67-4ca6-93e8-8fc9cda8a3fd');

  update relays set slug = 'vrabel-patriots-not-seeking-qb-help', updated_at = now()
   where id = '7eee91cb-9e1e-4e05-b781-7cc5c7c908d8' and slug = 'vrabel-titans-not-seeking-qb-help';
  get diagnostics n = row_count; if n <> 1 then raise exception 'vrabel relay: %', n; end if;
  update news_ingestions i set ai_result = i.ai_result
      || '{"suggested_slug":"vrabel-patriots-not-seeking-qb-help","suggested_title":"Vrabel says Patriots not seeking outside QB help currently"}'::jsonb
      || jsonb_build_object('relay', (i.ai_result->'relay') || jsonb_build_object('facts', r.facts))
    from relays r where r.id = '7eee91cb-9e1e-4e05-b781-7cc5c7c908d8' and i.id = r.ingestion_id;
  get diagnostics n = row_count; if n <> 1 then raise exception 'vrabel post: %', n; end if;

  update relays set slug = 'micah-parsons-active-packers-rams', tags = array_replace(tags, 'Cowboys vs Rams', 'Packers vs Rams'), updated_at = now()
   where id = '49a0dbaa-df6b-4257-b1ee-234e658b0679' and slug = 'micah-parsons-active-cowboys-rams';
  get diagnostics n = row_count; if n <> 1 then raise exception 'parsons relay: %', n; end if;
  update relay_teams set team_id = '62559b8a-6911-4ea2-b941-7431e4b52bd3'
   where relay_id = '49a0dbaa-df6b-4257-b1ee-234e658b0679' and team_id = '71150fb4-ad6f-4104-9b1e-d80a1bf58c89';
  get diagnostics n = row_count; if n <> 1 then raise exception 'parsons team: %', n; end if;
  update news_ingestions set ai_result = jsonb_set(ai_result
      || '{"suggested_slug":"micah-parsons-active-packers-rams","suggested_title":"Micah Parsons Active for Packers-Rams","teams":["Packers"],"tags":["Micah Parsons","active","Week 12","Packers vs Rams"]}'::jsonb,
      '{resolved,teamIds}', '["62559b8a-6911-4ea2-b941-7431e4b52bd3"]'::jsonb)
   where id = 'f568c806-67cf-4c2a-9243-b2390d4e8cb8';
  get diagnostics n = row_count; if n <> 1 then raise exception 'parsons post: %', n; end if;
end $$;

Order 6: each address must answer 308 to the one after it, and that one 200:
- /brief/relay/vrabel-titans-not-seeking-qb-help to /brief/relay/vrabel-patriots-not-seeking-qb-help
- /brief/relay/micah-parsons-active-cowboys-rams to /brief/relay/micah-parsons-active-packers-rams
- /brief/relay/jalin-hyatt-11th-100-yard-game-nfl-record to /brief/relay/jaxon-smith-njigba-11th-100-yard-game-nfl-record

A slug changed later by hand in SQL needs its old one added to relay_previous_slugs in the
same transaction.

CHECKS
- The table, its policy and grants, and the whole SQL block (then with three Discord jobs,
  since removed) were run on the live
  database in one transaction that was rolled back. Every count matched, and anon and
  authenticated had no access. Confirmed after: no table, both old slugs still live, no
  pending job. The index and comment in the migration were not part of that run.
- vitest lib/relays lib/beacon-brief: 30 files, 576 tests passed. eslint clean.
- tsc: no errors in these files. Four errors in app/leagues/[league_id]/game-plan/page.tsx,
  which another builder is editing.
- The redirect was tested in code only, not in a browser or against a running server.

REVIEW FIXES (review-relay-address-fixes.md)
1. app/api/og/relay/[slug]/route.tsx: a failed read sends the Brief card with no-store and
   logs the error. Test added.
2. The three Discord jobs are out of the SQL block. The release order is at the top.
3. lib/relays/write.ts: both publishes write only while the Relay still has the address that
   was recorded. The later one returns "This Relay changed while you were publishing it.
   Reload and try again." (new admin text). Test added for both.
4. lib/relays/legacy-redirect.ts: every failed read throws, so /brief/[slug] shows the error
   page. A thrown render is not stored by that page's five minute cache (Next.js behavior,
   not tested on a server). Test added.
5. Header note added to migration 0424. The review asked for no code change: slugs made by
   the app already refuse another Relay's old address, and a test covers it. A slug set by
   hand in SQL is still not stopped by the database.
Checks: vitest lib/relays, lib/beacon-brief, app/brief, app/api/og/relay: 30 files, 579
tests passed. eslint clean on these files. tsc has no errors. The migration is not applied
and no live row changed.
