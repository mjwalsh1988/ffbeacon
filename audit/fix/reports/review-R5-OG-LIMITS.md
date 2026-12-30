Review R5-OG-LIMITS (request limits on the 17 unlimited picture routes)

Verdict: pass. No high or medium finding, 5 low. The firewall change can follow the
deploy. Nothing below has to be fixed before it.

Findings

1. LOW. The war picture accepts ids that can never exist, and any query string.
   app/api/og/war/[league_id]/card.tsx:55 (isValidLeagueId) and route.tsx:99-104.
   Case: GET /api/og/war/abc claims a slot, reads the leagues table and draws a 404
   picture, where decisions, power-pulse and leaderboards answer 400 for free.
   GET /api/og/war/<real id>?x=1, ?x=2 and so on are each a new edge cache entry, two
   reads and a chart draw.
   Not cache poisoning: the route reads nothing from the query, and each address keeps
   only its own copy of the correct picture. Cost is bounded at 60 draws a minute for
   each caller. After the firewall change /war/abc is not in the bypass, but
   /war/<digits>?x=1 is, because the rule matches the path only.
   Fix (small, worth doing with this piece): use isLeagueIdSegment, then
   redirectToCanonical(request, "") before the claim. route.test.ts:163 asserts that 64
   letters are valid and has to change with it. That is a rule change, not a weakening.
   Correct the route comment that says two ?source= requests give identical bytes.

2. LOW. The other ten routes that draw again for a junk query (join, guide, page,
   waiver-wire, brief, relay, player, rankings, signal-check, manager-pulse).
   Case: GET /api/og/player/<slug>?x=1, ?x=2. Same cost and bound as above, and no
   poisoning: only brief reads a query (?ratio=, an allow list of three), and an unknown
   value draws the normal 16x9 card.
   Not needed now. A redirect would not close the class: relay, rankings, player and
   manager-pulse draw a card for any made-up path (/api/og/rankings/a1, /a2), so the
   limit is the real bound either way. If it is done later, brief must keep ?ratio=4x3
   and ?ratio=1x1.

3. LOW. One pool of 60 is now shared by 21 routes. lib/og/picture-request.ts:12-15.
   Case: a preview service sends 61 different uncached pictures from one address within
   a minute. The 61st gets 429, and that service may show a card with no picture until it
   asks again. Before this piece league, team and matchup had the pool to themselves.
   Acceptable at present: edge cache hits cost nothing, the 429 is not stored, the pool
   is per address, and 60 equals the trade picture and is three times breakdown, faab
   and start-sit (20). A read of the live ledger found only 3 callers with a row in this
   bucket in about the last day, the highest at 2 in its latest window. All were signed
   in, so there is no bot traffic to judge by yet: bots are still challenged.
   Suggested: after the firewall change, look for 429 on /api/og in the Vercel log for a
   few days. If a known preview bot appears, raise RATE_MAX.

4. LOW, accept. The home, guide, join and fixed page pictures now depend on the
   database. Before, they drew with no database call. Case: the limit call fails and the
   edge has no copy, so /api/og/page/home answers 429. This is the same fail-closed
   direction as every limited route, which is what was asked, and these four keep an edge
   copy for a day.

5. LOW. Comments. middleware.ts:40-58 still says the picture routes never read a session
   and that breakdown is the one exception. All 25 now read it for the limit key (this
   was already untrue for the league pictures). It matters because someone may rely on it.
   The first paragraph of lib/og/picture-request.ts has one overlong unwrapped line.

Confirmed

- All 25 route files under app/api/og have a limit: 21 through refuseOverPictureLimit,
  and trade, breakdown, faab and start-sit through their own claim. There is no
  opengraph-image, twitter-image, icon or apple-icon file, and no picture is drawn by a
  route elsewhere in app/.
- Order in all 17: path check, canonical redirect where the route has one, claim, then
  reads, remote images and drawing. Nothing expensive is before a claim. The Blueprint
  token check before it is a local signature check. No 400, 404 text answer or 308 claims
  a slot. Relay, rankings, Manager Pulse and waiver-wire claim for a bad address because
  they draw a generic card for it, which is right. (The build report leaves waiver-wire
  out of that list.)
- Key: user:<id> only after Supabase Auth verifies the session, else a salted SHA-256 of
  the address. No plain address is stored. The address comes from x-vercel-forwarded-for,
  then x-real-ip, then the last x-forwarded-for hop. Vercel sets the first, so a client
  header does not choose the key on the deployed site.
- 429 answer: same helper, text, no-store and retry-after 60 as the league pictures, and
  the same as the trade, breakdown and start-sit answers. A failed limit check refuses,
  as in all the others.
- Pictures unchanged: the diff in the 17 routes is the import, the renamed request
  argument, the two claim lines and comments. No change to source, format,
  resolveLeagueContext, cache headers or drawing.
- Privacy: no game route is among the pictures. Signal Check still needs is_public, Brief
  still needs published, Relay still uses the public read, and the Blueprint paywall and
  signed link checks still run after the claim on every draw.
- Firewall expression: I ran it against the 25 real paths and all match. /api/og/x,
  /api/og/war/abc, /api/og/player/x/y, a trailing slash and /api/admin/x do not. It opens
  no page and no other API route.
- Tests: every one of the 17 is run over the limit and must claim once with the exact
  bucket and numbers, read no table and return the 429. Sixteen cases check that refused
  and redirected requests claim nothing. The failed-check case is in
  picture-request.test.ts for the shared helper. The six edited test files only gained a
  stub of the limit; no assertion changed.
- Ran: vitest on lib/og, app/api/og and previous-slugs, 17 files, 254 passed. tsc clean.
  eslint clean on app/api/og, lib/og and previous-slugs.test.ts.

Could not check

- The live firewall, real Discord or X previews, and how many addresses those services
  fetch from.
- How the Vercel edge treats a 429 during a background refresh of an expired copy. It
  should keep the old copy, since the 429 is no-store. The league pictures already
  behave the same way, whatever that is.
- A signed-in reader whose session has expired can get a refreshed cookie on a picture
  response. By Vercel's documented rule such a response is not cached at the edge; I did
  not test it. The league pictures already do this.

Older than this piece, not counted

- A failed database read is kept as an answer in some of these routes. rankings ignores
  the read error and keeps the generic card for 6 hours; manager-pulse does the same for
  an hour; player, brief, signal-check, war (the league read) and blueprint (the league
  read) draw "not found". CLAUDE.md says never to cache a result built on a failure.
