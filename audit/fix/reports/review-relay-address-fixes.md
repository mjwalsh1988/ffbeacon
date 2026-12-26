VERDICT: GO, after findings 1 and 2. No blocker, 0 high, 1 medium, 4 low. The migration and
the release block both ran clean on the live database inside one begin and rollback call.

FINDINGS

1. MEDIUM. app/api/og/relay/[slug]/route.tsx:48 and 147-161. A failed read is cached.
   The catch turns a database failure into the generic Brief card, sent with
   "s-maxage=1800, stale-while-revalidate=1800".
   Scenario: one failed read while Discord or X fetches the preview of a good Relay. The CDN
   then serves the wrong card for 30 minutes, and up to 30 more while it revalidates. The
   preview service may keep its own copy longer. The old code did the same, but this change
   rewrote the line and the comment calls it intended.
   Fix: let briefCard take a cache value, briefCard(cache = CACHE), and pass it to
   renderHeadlineCard. In GET:
     let relay;
     try { relay = await loadCardRelay(slug); } catch { return briefCard("no-store"); }
     if (!relay) return briefCard();
   Add a test for the header on a failed read.

2. LOW. relay-address-fixes.md:94-97, release block. The three Discord jobs are not needed.
   lib/relays/render.ts:27-29 and lib/beacon-brief/worker.ts:505-514 confirm the card has
   no link, tag, slug or team link. It draws kind, headline, facts, source and time, and the
   block changes none of those.
   - Smith-Njigba: row last changed 04:27:18 UTC on 2026-12-26, card patched 04:28:10.
   - Vrabel: row last changed 04:36:44, card patched 04:37:10.
   - Parsons: never patched, but its headline and one fact name no team, so it was never wrong.
   Scenario: each job re-downloads the post's images and re-sends the message. In
   buildMediaAttachments (worker.ts:394-399) an image that fails to download is left out, and
   the edit still goes through, so a job can only leave a card the same or worse.
   Fix: delete lines 94 to 97 of the block and skip step 4's queue check. The block then
   touches 3 old addresses, 2 relays, 1 relay_teams, 2 posts, 0 jobs.

3. LOW. lib/relays/write.ts:708-720 and 848-856. Two publishes at once can lose an address.
   Scenario: a held Relay is published from two tabs. Both read the placeholder slug. The
   first sets "a-b-c". The second finds "a-b-c" taken (by this same Relay), builds
   "a-b-c-1f2e3d" and writes it. Only the placeholder is recorded, so "a-b-c" is a 404.
   Fix: when slug is set, add .eq("slug", relay.slug) to both updates, select the row back,
   and return "This Relay changed while you were publishing it. Reload and try again." when
   no row comes back.

4. LOW. lib/relays/legacy-redirect.ts:38-47. A failed read is still a 404 here.
   The first read ignores its error. The second reads its error, then returns null.
   Scenario: the relays read fails while somebody opens an archived article address.
   app/brief/[slug]/page.tsx:311-313 answers 404 for a good link. A failure one step later,
   in findCurrentRelaySlug, throws as it should.
   Fix: throw on error for both reads, as lib/relays/load.ts now does, and test it.

5. LOW. supabase/migrations/0424_relay_previous_slugs.sql:22-26. The database does not stop a
   Relay taking an address another Relay used to have. Tested: the update was allowed.
   Only uniqueRelaySlug (write.ts:264-271) prevents it, and only for slugs made by the app.
   Scenario: a slug set by hand in SQL to another Relay's old address. The page shows the
   Relay that has it now, and old shared links open the wrong report. There is no loop.
   Fix: none needed for this release. Add to the header comment: "Before setting a slug by
   hand, check that it is not in this table."

CHECKED

1. Migration
   - Access matrix, RLS, required policy name and grants are all in the one file.
   - Service role only is right: the page and the image route read it with the admin client.
   - anon and authenticated: select, insert, update and delete all refused (42501).
   - service_role: all four worked. A second row for the same old slug was refused (23505).
   - Deleting a Relay deletes its old addresses (cascade, read from the definition, not run).
     They then answer 404.
   - 0424 is the only file with that number. 0421, 0422 and 0423 are also new and untracked.
   - After the rollback: no table, no pending queue job.

2. Redirect
   - Page: permanentRedirect. No loading file or Suspense wraps this page, so a real 308 is
     expected. It has not been seen on a running server.
   - Image: an old address draws the current card and does not redirect. That is fine.
   - Rows point at the Relay, not a slug, so two changes make no chain and a change back makes
     no loop. The current slug is looked up first and wins.
   - A failed read throws to the error page. Page reads are held for one request only.
   - A hidden Relay stays a 404 through an old address. A retracted one leads to its
     "retracted" page, which is right.
   - Relays are in no sitemap. Canonical and share tags come from the opened address, which is
     the current one after the redirect.

3. Slug changes
   - The only code that changes a stored slug is slugOnFirstPublish, called by updateRelayText
     and setRelayStatus. The admin actions, curate.ts, deletion.ts and
     scripts/backfill-relays.ts all go through those two. The worker changes no slug.
   - The old slug is recorded in a separate statement before the change, not in the same
     transaction. The order is safe: if the change then fails, the extra row names the Relay's
     own current slug and is ignored.
   - Of the "relay written" log rows (2,289, back to 2026-09-17), the only one that logged a
     slug its Relay no longer has is Smith-Njigba. No other old address is missing.

4. Release block
   - Counts before: 1, 1, 1, 0, as claimed. Rows touched: 3 old addresses, 2 relays,
     1 relay_teams, 2 posts, 3 jobs, as claimed.
   - After it, all three old addresses led to the right published Relay, Parsons was linked to
     GB with the tag "Packers vs Rams", and Vrabel was linked to NE.
   - Parsons source post: "Micah Parsons officially active tonight." supports "active". It
     quotes the packers account, "The inactives for today's Week 12 game against the Rams",
     which supports Packers and Rams. Our player row also has Parsons on GB.
   - No article or article revision holds any of the three old addresses.

5. Without the table
   - Current addresses still work. An unknown or old address shows the error page.
   - Each new Relay gets a suffix on its address.
   - A held Relay published for the first time keeps its placeholder address and logs an error.
   - An archived article whose target slug no longer exists would show the error page. No
     article is in that state now.

6. Aiyuk
   - Removing the Cardinals was right. The post and its quote name Adam Peters, John Keim and
     junksradio, and no team. Our player row has Aiyuk on WAS.

Tests: npx vitest run on lib/relays and the two route folders, 9 files, 145 tests passed.

CONFIRMED RELEASE ORDER
1. Fix finding 1, and remove the three jobs from the release block (finding 2).
2. Apply 0424, then regenerate lib/database.types.ts. The old code ignores the table.
3. Deploy, and wait until the new code is live.
4. Run the count query, expecting 1, 1, 1, 0. Then run the block. Run before the deploy, it
   would make the old Vrabel and Parsons addresses 404 until the new code is live.
5. Open the three old addresses. Each must answer 308 to the new one, and that one 200.
