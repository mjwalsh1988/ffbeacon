Review M-SEO-01-1: issues 248, 246, 247

Verdict: fix findings 1 and 2 before commit. What was built is correct, but one read
of the same kind was missed in each of 246 and 247. 0 high, 2 medium, 5 low.

FINDINGS

1. Medium. components/rankings/rankings-view.tsx:112-131 (issue 246)
   The rankings board reads format_configs a second time, ignores the error, and prints
   "Format not found." with status 200 when it gets no row.
   Failure case: /rankings/dynasty-ppr-sflex passes the layout and page checks from the
   60 second memory, then this read fails. A real board says "Format not found." with a
   200 and its normal title and canonical. That is the fault in the issue title.
   Fix: drop the second read and take the row from the list already loaded
   (allFormats.find by slug). ActiveFormatRow has every column used here. Load that list
   with getActiveFormatsStrict, so a failure throws. It sits behind loading.tsx, so the
   status stays 200 in that case, but the reader gets the error page with Try again and
   no false statement.
   Add a test.

2. Medium. lib/sitemap/sections.ts:440 (issue 247)
   The core file uses loadMembershipSettings, which on a failed read returns the last good
   copy or, on a server that has read none, defaults with sales off. Sales are on in the
   live settings now (checked with a SELECT).
   Failure case: a fresh server rebuilds /sitemaps/core.xml, the settings read fails, and
   /plus drops out of the file for an hour. The builder listed this as "not checked".
   Fix: use loadMembershipSettingsStrict, which already throws and is never remembered.
   Update the mock in read-failures.test.ts and add a failing-settings case.

3. Low. lib/sitemap/sections.ts:489 through lib/start-sit/clock.ts:117-120 (issue 247)
   With a season found but the kickoff read failed, the clock falls back to Sleeper, and to
   week 1 when Sleeper also fails. In week 16 that publishes a file with about 15 waiver
   and 15 season week pages missing. It takes two failures, so low.
   Fix: in the sitemap only, call readLastKickoffByWeek(supabase, clock.season), which
   throws on a failed read. Leave resolveSeasonClock unchanged.

4. Low. app/brief/editions/page.tsx:83 and :121 (failed list shown as empty)
   loadCachedPublishedBriefs returns [] on a failed list read. When the count succeeded or
   is still in memory, the page answers 200, indexable, with "No edition has been published
   yet". 15 are published. The page body belongs to M-SEO-04-1, which now has the `failed`
   flag from readPublishedBriefs.
   Fix, in that batch: throw in loadCachedPublishedBriefs when failed is true.

5. Low. app/brief/editions/page.tsx:42
   The count decides only the robots tag, but its throw is a metadata error. In my test app
   a crawler on the html-limited list gets a 500, which is right. A browser gets status 200
   and an error after the body was sent, which should reach app/error.tsx and replace a
   list that loaded well (not observed in a browser). The verifier asked for this throw, so
   it is acceptable. No change required.

6. Low. middleware.ts matcher (issue 248 side effect)
   The matcher skips brief/rss.xml and the llms files, but not brief/relays.xml or the
   IndexNow key file. Once the bot check is bypassed, a request to those two with a made-up
   session cookie runs the session code. /ads.txt and /robots.txt are already open the same
   way, so this is not a new kind of exposure.
   Fix: add brief/relays\.xml$ and the key file name to the matcher, or record it as later.

7. Low. app/brief/rss.xml/route.ts and app/brief/relays.xml/route.ts
   Both ignore a failed read and publish an empty feed, kept for 60 and 15 minutes. Outside
   these briefs, but 248 opens these files to feed readers. Suggest a follow-up: throw, as
   lib/llms/data.ts does.

THE SPECIAL QUESTIONS

lib/beacon-brief-feed.ts and M-SEO-04-1
- No conflict. readArticle throws on a failed article read. cachedBriefRead rethrows it, and
  unstable_cache does not store a thrown result, so a failure is not kept for 24 hours. A
  missing article, or one whose player or team links failed, is returned and not kept.
- The hunks are interleaved: the throw is inside the function the other batch added. Commit
  the file with one batch and say so, or commit M-SEO-04-1 first.
- The comment change in app/rankings/idp/page.tsx is not in this batch's report.

Real missing pages are still 404
- players.slug and articles.slug are unique (checked in the database), so maybeSingle gives
  no error for an unknown slug or for duplicates. Unknown slug: null, then notFound().
- The Brief page still tries the archived-address redirect before its 404.
- The /rankings/[format] check runs in the layout, above loading.tsx, so it is a real 404.

The 500 reaches crawlers
- Traced: the root layout has no Suspense boundary around the page, and the player, article
  and format-layout reads happen before any boundary.
- Measured: a throwaway Next 15.5.31 production build in the scratch folder, with the same
  layout, error.tsx, loading.tsx and htmlLimitedBots shape (not the FF Beacon app). Page
  throw 500, layout throw above loading.tsx 500, missing 404, normal 200, the same for
  Googlebot and Chrome. The error answers carry "no-store" and noindex.
- The four fixed reads store no failure in memory. memoTtl drops a rejected read. Next's
  fetch cache stores only status 200 (patch-fetch.js:624).

The sitemap keeps its last good copy
- Measured in the same test app: a cached route that starts to throw kept serving the last
  good body with 200. Vercel should behave the same; not tested there.
- The first build has no earlier copy, so a failed read then fails the deploy. Put that in
  the release notes.
- sectionLastModified and playersSection can still lose only a date on a failed read. The
  verifier accepted that.

The firewall expression (248)
- Run as a regular expression: it matches all seven paths and nothing else I tried. Refused:
  /, /sitemap.xml, /sitemaps/core.xml, /llms.txt/, /llms.txt.php, /x/llms.txt, /llmsxtxt,
  /brief/rssaxml, /brief/rss.xml/x, /brief, /brief/some-slug, /api/x, /admin, /LLMS.txt.
- All seven exist: public/ads.txt, the key file in public, app/robots.ts, and the four route
  files. All are public, and none reads a session or runs per-visitor work in its route.
- None needs the bot check. The four feed and llms files are served from cache.
- I did not see the live Vercel rule. The builder's "read the live rule first" step stands.

ALSO CONFIRMED
- Issue 246, Relay page: already fixed at lib/relays/load.ts:368-374. The share image route
  catches the throw and returns the generic card with no-store.
- getActiveFormats still gives its other callers [] on a failure, and no longer remembers it.
- The Brief hub catches the editions check. assertNoProjectedSeason keeps the skip for a
  season that is truly absent.
- Tests: 51 passed in 6 files, including the new one. tsc is clean on the whole tree. No
  guard test was changed. No visitor-facing text changed.

NOTICED, NOT IN THESE BRIEFS
- getAvailableSources (lib/source.ts:39) still ignores its error and remembers an empty list
  for 60 seconds. During that minute, boards and player pages have no value source.

NOT CHECKED
- The real app in a browser, the real app's 500, Vercel's own cache, the live firewall.
