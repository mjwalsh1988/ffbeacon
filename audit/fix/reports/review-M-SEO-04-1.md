Review M-SEO-04-1 (issues 200, 201)

Verdict: fix first. #200 is built as the owner asked for every write made on the
site. Two medium findings: the delete and archive scripts (code), and the picture
route bypass (hold the second firewall rule until limits exist). No high finding.

Findings

1. MEDIUM. A removal by script leaves the page public for up to 24 hours.
   scripts/remove-brief-articles.ts:162 (delete), scripts/archive-legacy-articles.ts:88
   (archive). Before this batch the page read the database on every view, so a script
   removal showed at once. Now the saved copy is served until the next UTC midnight.
   Case: the owner runs npm run remove:brief-articles -- --file slugs.txt --apply on a
   published slug that was read today. /brief/<slug> and /brief/editions keep showing it.
   The owner note names archive and delete as changes that must show at once.
   Fix: add a small route guarded by verifyCronRequest that calls
   clearBriefArticleCache(), and have both scripts call it on the live site after
   --apply, printing a clear warning and a non-zero exit when the call fails. Put the
   same call in scripts/backfill-article-seo.ts (a rewrite, so less serious).
   A removal by hand in SQL or by migration (0151, 0178, 0203 did this) has the same
   gap; the route gives it a remedy too.
   Exposure today: all 532 legacy articles are already archived, so
   archive-legacy-articles has nothing left to do. The 15 published rows are editions,
   which remove-brief-articles can still delete.

2. MEDIUM (dashboard step, #201). Bypass rule 2 opens 17 picture routes with no
   request limit. The owner's condition is that the limits stay on the picture routes so
   the bypass cannot be abused. These have none: join, brief, relay, guide, page, player,
   rankings, waiver-wire, signal-check, manager-pulse, decisions, power-pulse, war,
   leaderboards/[id], leaderboards/[id]/[board], blueprint, blueprint share.
   Case: a scraper asks for /api/og/war/<id>?x=1, ?x=2 and so on. The rule matches the
   path only, each query is a new edge cache entry, and each one reads the database and
   draws a picture. The leaderboard board card also fetches many remote images.
   Fix: add refuseOverPictureLimit (lib/og/picture-request.ts) to the league ones first
   (war, decisions, power-pulse, leaderboards both, blueprint both), then the rest that
   read the database (brief, relay, player, rankings, signal-check, manager-pulse).
   join, guide, page and waiver-wire draw from fixed content and are lower risk.
   Until then publish rule 1 and leave the unlimited routes out of rule 2. This is new
   code outside the "no code change" of this batch, so the coordinator decides where it
   goes.

3. LOW. Clear the cache right after the first live write, not after the last.
   The tag is sent when the request ends, so an early call still covers later writes.
   a. lib/brief-desk/backfill.ts:285-333: the live edition row is updated first. When the
      article update then fails, the row is put back and the function returns with no
      clear. A reader in that moment stores the new payload beside the old article text,
      and it stays until UTC midnight. Move the call to just after the edition update.
   b. lib/brief-desk/publish.ts:261: the call comes after several database calls that follow
      the publish at line 197. If the action dies in between, /brief/editions can lack
      the edition until midnight. Move it to just after the published check.

4. LOW, accept or note. Three narrow ways a change can miss the clear:
   a. A reader whose database read began before a write, and whose copy is stored after
      the tag was cleared, stores the old article as fresh. The window is one request.
   b. The worker (lib/beacon-brief/worker.ts:1554) sends the tag only when the cron
      request ends. A rewrite shows up to about a minute late in a normal run. If the
      240 second budget in the route wins the race, or the platform kills the function,
      work done after that never clears.
   c. npm run beacon-brief runs the worker outside Next; a rewrite there waits up to a
      day. It is not a removal. At line 2250, revalidateTag("home") still throws there
      after an insert (older than this batch).
   No fix needed now beyond pressing save on the article to clear by hand.

5. LOW. The new comment in app/terms/page.tsx:17-19 says a saved setting shows "at
   once". lib/membership/settings.ts:40 holds the settings for a minute per server.
   Say "within about a minute". The contact comment ("is current") has the same slip.

6. LOW. The tests do not cover the third cached read (brief-edition-v1 in
   lib/brief-desk/edition-data.ts): add one that a failed brief_editions read is served
   and not kept.

(a) Writers, from my own search of every insert, update, upsert and delete, plus the
database (no SQL function and no trigger writes these tables)
- Clear the tag: updateArticleContent, archiveBriefArticle, updateArticleAssignments,
  deleteArticle, updateCategory, deleteCategory; approve, reject, archive and edit in
  publish.ts; applyBackfill (success); approveDeletion; resolveReferenceMatch; worker
  publish and rewrite.
- Do not clear, and need not: createCategory and toggleCategory (is_active is not in the
  cached data); saveEditionReviewTicks; the discord_posted_at writes in worker.ts:927 and
  :980 and failed-task-resolution.ts:114; hidden draft inserts and deletes in the drafts
  route and startBackfill. None of these columns or rows is in a cached read.
- Relay hide, retract, edit and threads: a cited Relay is read fresh on the edition page,
  so a retraction shows at once. Confirmed in edition-data.ts:206.
- Account deletion: author_id and reviewed_by are set to null and neither is cached.
- Outside Next: the three scripts above, npm run beacon-brief, and player or team name
  changes from the syncs (a day of an old team name in the article's tags is acceptable).
- A server action clears in a finally block, so an action that throws after the clear
  call still clears.

(b) Failed or missing is not kept. Confirmed in the installed Next source: unstable_cache
stores only after the callback resolves. A failed article read throws and goes to the
error page; a missing article, failed links, a failed list and a failed or missing edition
row throw Unkept, which returns the value and stores nothing. The day in the key removes
the case where an expired copy is served while its rebuild keeps throwing, so a copy
lives 24 hours at most.

(c) Shape. All three keys are new and carry v1, so no older object can reach this code.
The largest pair is about 360 KB, under the 2 MB limit.

(d) Privacy. The article and list use the public client on published rows. The edition
read uses the admin client but selects the same columns as before, with no
research_log, validation_report or review_notes. metadata includes pre_backfill_payload,
the earlier published text, which the public client can already read. Nothing personal.

(e) app/rankings/idp, app/contact and app/terms: comments only. They belong, since the
brief asks for the misleading comments to be corrected. No behavior changed.

Shared files. In lib/beacon-brief-feed.ts this batch owns the split into readArticle and
the complete flag; the throw is M-SEO-01-1. In lib/relays/load.ts this batch owns
readPublishedBriefs; the onError parts are M-Z02-2-1, used by the home page. They work
together safely: the throw is not cached, and loadArticle and loadPublishedBriefs keep
their old signatures. onError is optional and is not used by this batch.

#201 expressions. I ran both against the routes in the tree. Rule 2 matches all 25
picture route files and nothing else under /api. Rule 1 matches only files and routes that
exist. Neither matches a page, a league page or another API route. The manifest also names
/img/ff-beacon-logo-email.png, which the existing email rule covers. Placing them last is
right. Limited routes: league, team, matchup (both), trade, breakdown, faab, start-sit.

Checks run: 47 of 47 tests in four files; tsc clean; eslint clean on the new and main
changed files.

Not checked: the live Vercel cache clearing the tag, the live firewall rules and log, link
previews in Discord or X, a browser or a screen reader.

Older than this batch, not counted: deleteArticle and approveDeletion do not clear "home",
so a removed Brief can stay on the home page for up to 5 minutes; updateEditionText
ignores a failed brief_editions write; approveDeletion ignores a failed archive write.
