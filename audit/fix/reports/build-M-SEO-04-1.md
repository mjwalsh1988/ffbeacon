Build report M-SEO-04-1 (issues 200, 201)

#200: built, step one only

Checked first: the root layout still reads the edition cookie, so no page is
saved. IDP rankings data was already cached.

What changed
- lib/beacon-brief/article-cache.ts (new): 24 hour data cache, tag
  brief-articles, clearBriefArticleCache(). A missing article or a failed read
  is returned and not kept. The key carries the UTC day, because an expired
  unstable_cache entry whose rebuild throws would be served for good.
- lib/beacon-brief/cached-reads.ts (new): the article and the edition list.
- lib/brief-desk/edition-data.ts: the edition row and article metadata are
  cached too (every live article is an edition, so this is the article data).
  Cited Relays and block players are still read fresh, so a Relay retraction
  shows at once.
- lib/beacon-brief-feed.ts (readArticle) and lib/relays/load.ts
  (readPublishedBriefs) report whether the result may be kept. lib/cache-tags.ts.
- app/brief/[slug]/page.tsx and app/brief/editions/page.tsx use the cached reads.
- Misleading comments corrected: those two pages, rankings/idp, contact, terms.
  Privacy had no such comment.

Another builder changed loadArticle during this run so a failed article read
throws. That change is kept; a throw is not cached.

Actions that clear the tag, all tested
- app/admin/beacon-brief/actions.ts: updateArticleContent,
  archiveBriefArticle, updateArticleAssignments, deleteArticle, updateCategory,
  deleteCategory (the article data carries the category name).
- lib/brief-desk/publish.ts: approve, reject, archive, edit text.
- lib/brief-desk/backfill.ts: applyBackfill.
- lib/beacon-brief/deletion.ts approveDeletion (also the retraction of a post).
- lib/beacon-brief/match-resolution.ts (player or team link).
- lib/beacon-brief/worker.ts: published new article, rewrite.

Not cleared: creating or removing hidden drafts (brief-desk drafts route,
startBackfill), which no public read can see. Scripts that write articles
(archive-legacy-articles, remove-brief-articles, backfill-article-seo) run
outside Next and cannot clear it: their changes show within 24 hours.
Player or team renames from syncs also wait up to 24 hours.

No new visitor-facing sentences. No DATABASE STEP.

Tests
- lib/beacon-brief/article-cache.test.ts and article-cache-writes.test.ts (new),
  app/admin/beacon-brief/article-actions.test.ts (extended).
- Brief, relays and admin Brief tests: 731 passed, 1 failed on a test setup
  mistake, fixed; the two cache test files then passed 21 of 21.
- Guard tests 71 of 71. tsc clean. eslint clean on changed files.

#201: dashboard only, no code change

The request limits of #239 and #240 are in the app (lib/og/picture-request.ts
and the trade route), so a firewall bypass does not remove them.

DASHBOARD STEP (Vercel, project ffbeacon, Firewall, Rules). Not done.
1. Check the firewall log first for which services are challenged on these
   paths.
2. Rule 1, new custom rule "Allow crawler files and icons": Request Path,
   Matches expression, action Bypass:
^/(robots\.txt|ads\.txt|llms\.txt|llms-full\.txt|sitemap\.xml|sitemaps/(core|articles|players)\.xml|manifest\.webmanifest|favicon\.ico|img/(favicon\.ico|ff-beacon-mark-96\.png|apple-touch-icon\.png|ff-beacon-logo\.png|author/michael-ff-beacon-founder\.jpg))$
   It replaces "Allow ads.txt and robots.txt". Keep "Allow email images".
3. Rule 2, new custom rule "Allow share images", same settings. Only picture
   routes that already have a request limit:
^/api/og/(faab|start-sit|trade/[^/]+|breakdown/[^/]+/[^/]+|league/[0-9]+|team/[0-9]+/[0-9]+|matchup/[0-9]+/[0-9]+/[0-9]+(/share)?)$
4. Rule 3, "Allow brief cache clear": Request Path equals
   /api/admin/brief-cache, action Bypass (the route checks the secret itself).
   Without it Bot Protection challenges the two scripts and they warn that the
   cache was not cleared.
5. Put them at the END of the custom rules, so deny and challenge rules still
   apply and only Bot Protection is skipped.
6. Verify: curl each family gets 200, a page still gets 429, then paste links
   into Discord and X.

Picture routes with no request limit (leave challenged until limited)
- /api/og/war/[league_id]
- /api/og/decisions/[league_id]
- /api/og/power-pulse/[league_id]
- /api/og/leaderboards/[league_id]
- /api/og/leaderboards/[league_id]/[board]
- /api/og/blueprint/[league_id]/[roster_id]
- /api/og/blueprint/[league_id]/[roster_id]/share
- /api/og/brief/[slug]
- /api/og/relay/[slug]
- /api/og/player/[slug]
- /api/og/rankings/[format]
- /api/og/signal-check/[shareId]
- /api/og/manager-pulse/[handle]
- /api/og/join
- /api/og/guide/[slug]
- /api/og/page/[key]
- /api/og/waiver-wire/[week]

Owner should know
- Until those 17 are limited, previews for the home page, guides, articles,
  Relays, players and rankings keep a challenged picture for any fetcher Vercel
  does not recognize.
- The preview service also has to read the page itself. Pages stay behind Bot
  Protection. If Discord or X shows no card at all, letting pages through is a
  new decision.

Noticed, not fixed
- deleteArticle does not revalidate the Brief paths or clear the
  has-editions memo when it deletes a Brief.
- The IndexNow key file (/be0374e062dc4aaf9603541eb303e58d.txt) and the two
  feeds (/brief/rss.xml, /brief/relays.xml) are not in the owner's list and are
  not in the rules above; they are written for automated readers.

Review fixes

1. Script removals. New POST /api/admin/brief-cache (Bearer CRON_SECRET through
   verifyCronRequest, no parameters) calls clearBriefArticleCache. New
   scripts/_brief-cache.ts calls it on https://ffbeacon.com (override
   BRIEF_CACHE_SITE_URL); remove-brief-articles and archive-legacy-articles
   call it after --apply, also when a write stops part way. A failed call sets a
   non-zero exit and prints the manual step. Scripts not run. It sits under
   api/admin because a new folder under api/cron must be a recorded cron job and
   any other api folder fails the suspension guard. It works only after deploy,
   with rule 3 above, and with the same CRON_SECRET in .env.local and Vercel
   (not checked). backfill-article-seo and hand SQL still wait up to 24 hours.
2. Dashboard step rewritten above. No limits added.
3. The clear now follows the first live write in applyBackfill (the edition
   row) and approveEdition (the publish).
4. Accepted as is, no change (narrow timing windows and the CLI worker).
5. Terms and contact comments now say "within about a minute".
6. Test added: a failed brief_editions read is served and not kept.
Also: /brief/editions no longer says nothing is published when the list read
failed. It shows no edition count and no ItemList then. New visitor-facing
sentence, quoted:
"The list of editions could not be loaded. Reload the page to try again. The
latest reports are on the Brief hub."
Printed by the scripts to the owner only:
"Cleared the live site's saved Brief data."
"WARNING: the live site's saved Brief data was NOT cleared (reason).
Changed or removed articles can stay public until midnight UTC.
To clear it now: sign in as admin, open https://ffbeacon.com/admin/beacon-brief/categories and save any category without changing it."

Checks: 101 test files, 1216 tests passed (Brief, admin, relays, guard,
suspension and cron guards). eslint clean on changed files. tsc reports 4
errors, all in lib/league-power-rankings.test.ts, which this batch did not touch.
