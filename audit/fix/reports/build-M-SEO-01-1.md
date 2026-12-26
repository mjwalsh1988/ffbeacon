Build report M-SEO-01-1: issues 248, 246, 247

Issue 248 (news feeds and AI guide file blocked by the bot check)
No code change. The bot check and its bypass rules live only in the Vercel
dashboard. The five files exist: app/brief/rss.xml/route.ts,
app/brief/relays.xml/route.ts, app/llms.txt/route.ts,
app/llms-full.txt/route.ts and public/be0374e062dc4aaf9603541eb303e58d.txt
(the IndexNow key file).

DASHBOARD STEP (Vercel, project ffbeacon, Firewall, Rules)
1. Open the existing custom rule "Allow ads.txt and robots.txt" (condition:
   Request Path matches expression ^/(ads|robots).txt$, action Bypass). This is
   from the session notes of 2026-11-13; read the live rule first.
2. Replace the expression with:
   ^/((ads|robots|llms|llms-full|be0374e062dc4aaf9603541eb303e58d)\.txt|brief/(rss|relays)\.xml)$
3. Keep the action Bypass. Rename to "Allow feed and text files". Save, then
   Publish in Review Changes. Read the saved expression back.
4. Exact paths this covers: /ads.txt, /robots.txt, /llms.txt, /llms-full.txt,
   /be0374e062dc4aaf9603541eb303e58d.txt, /brief/rss.xml, /brief/relays.xml.
   Sitemaps stay out.
5. Check: curl each of the seven paths and expect 200; curl / and /sitemap.xml
   and expect 429 as before. A bypass also skips the other custom rules
   (network and crawler denies) for these paths.

Issue 246 (database failure answers "not found")
- /players/[slug]: lib/player-profile.ts throws when the player read fails.
  app/players/[slug]/page.tsx does the same in generateMetadata, so a failed
  read is not titled "Player not found".
- /rankings/[format]: new getActiveFormatsStrict in lib/source.ts, used by the
  layout and by the page's own format check (the page has the same notFound).
  getActiveFormats still returns [] on a failed read and now logs it; a failed
  read is no longer remembered for 60 seconds for anyone.
- /brief/[slug]: loadArticle throws on a failed read. Another builder added
  readArticle around the same code while this ran; the throw is inside it.
  lookupLegacyArticleRedirect already throws.
- /brief/relay/[slug]: already fixed by 47b7a6c0. lib/relays/load.ts:354-375
  throws, and app/api/og/relay/[slug]/route.tsx:48-54 catches it. No change.

Issue 247 (failed read silently removes sitemap pages)
- lib/sitemap/sections.ts: the five core reads throw on error;
  hasPublishedEditions throws on a failed count (the rejection is not
  remembered); when the season clock finds no season, the new
  assertNoProjectedSeason repeats the read and throws if it failed or if a
  season exists. A truly absent season still skips those pages.
  resolveSeasonClock is unchanged.
- components/beacon-brief/brief-feed.tsx: catches the editions check, so the
  /brief hub renders without the editions link.
- app/sitemap.xml/route.ts and app/brief/editions/page.tsx need no edit: the
  throw reaches them. A failed read during a deploy build fails the build.

New or changed visitor-facing sentences: none.
DATABASE STEP: none.

Tests
New lib/sitemap/read-failures.test.ts (core reads, season, editions count,
formats, player, article). 47 test files, 622 tests passed across sitemap,
source, rankings, brief, brief-desk, relays, projections and the guards, and
the sitemap, app/brief and brief-desk set was run again at the end. ESLint is
clean on the changed files. tsc reports errors only in files not touched here:
components/admin/guide-submission-accept-form.tsx,
components/player-profile/trades-tab.tsx, lib/lost-connection.test.tsx.
Not checked: the 500 status in a running app, and no browser or screen reader
check. The two page files have no test of their own.

Noticed, not fixed
- resolveSeasonClock ignores read errors, and loadLastKickoffByWeek returns an
  empty map on failure, so the sitemap could list the wrong number of weeks if
  only the kickoff read failed and Sleeper also did.
- loadMembershipSettings in coreSection was not checked for how it treats a
  failed read.
- app/brief/editions/page.tsx body: loadPublishedBriefs was not checked for
  the same.

Review fixes
1. components/rankings/rankings-view.tsx: the second format_configs read is gone.
   The row comes from the list already loaded, read with getActiveFormatsStrict,
   so a failed read shows the error page and not "Format not found."
2. lib/sitemap/sections.ts: the core file uses loadMembershipSettingsStrict, so
   a failed read throws and does not drop /plus.
3. lib/sitemap/sections.ts: readLastKickoffByWeek is read before the week lists,
   so a failed kickoff read throws. resolveSeasonClock is unchanged.
4. /brief/editions list: not edited (M-SEO-04-1's code). See below.
5. No change required by the review.
6. middleware.ts matcher now skips brief/relays.xml and the IndexNow key file.
7. app/brief/rss.xml/route.ts and relays.xml/route.ts throw on a failed read and
   no longer publish an empty feed.

Changed visitor-facing sentences: none. No sentence was added, removed or
reworded. "Format not found." is still shown for a slug that has no format.

Tests: added cases to lib/sitemap/read-failures.test.ts (settings, kickoff,
rankings board, both feeds) and lib/llms/crawlability.test.ts (matcher).
23 files, 313 tests passed. tsc clean on the whole tree (this replaces the
errors listed above). ESLint clean.

Release note
A failed database read during a deploy build now fails the build (sitemap,
feeds, editions page). This is kept on purpose: the old site stays up, which is
better than publishing empty pages.

Noticed, not fixed
- app/brief/editions/page.tsx can say "No edition has been published yet" when
  the list read failed. It belongs to M-SEO-04-1: throw in
  loadCachedPublishedBriefs when readPublishedBriefs reports failed.
- The first three items under "Noticed, not fixed" above: the kickoff and
  membership ones are now fixed; the editions one is this item.
- getAvailableSources (lib/source.ts) still ignores its read error and
  remembers an empty list for 60 seconds.
