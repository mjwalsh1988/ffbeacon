Reviewed: 48 files, about 17,200 lines. Skipped: test files; display and pure helper modules outside the write path (lib/beacon-brief: brief-card, event-key, index-quality, keyword-filter, research-gate, slug, types, volume-guard; lib/brief-desk: blocks, dataset-read, datasets, desk-activity, edition-metadata, game-data, games, instructions-seed, override, period, review-ticks, slug, types, week-results; lib/relays: calendar, eastern-time, extract, facts, feed-params, grounding, legacy-redirect, load, render, review-queue, types, week); the remaining Beacon Brief and Brief desk admin page.tsx files (list, overview, filtered, logs, settings, categories, sources, relays, editions). The articles manager, relays manager, public Brief pages and most migrations were searched or read in part only.

# Flow map

Two things get published. A Relay is one short news item written from one post on X, published automatically. An edition is the weekly Brief, drafted by an outside AI run and published only when an admin approves it.

1. News check, every 5 minutes. app/api/cron/beacon-brief/route.ts:29-46. Only a caller with the cron secret gets in. It works to a 240 second budget.
2. The run loads settings and stops if the pipeline is switched off (lib/beacon-brief/curate.ts:236-250), checks a circuit breaker for outages (288-292), fetches new posts from X for each active source (lib/beacon-brief/ingest-x.ts:260-354), and moves each source's bookmark forward after each post it finishes (curate.ts:400-413).
3. Each post goes through: already seen (curate.ts:1010-1023), too old (1026-1051), an edit of an earlier post (1056-1090), keyword filter (1114-1143), AI classification (1152-1168), then the not-football, relevance and look-back filters (1174-1275). Filtered posts are kept in the Filtered queue.
4. Player and team names are matched to real records (curate.ts:1278), the post is compared with recent stories (1314-1359), and the post row is saved (1373-1396).
5. The Relay is written (curate.ts:1415-1457, lib/relays/write.ts). Code checks that the facts appear in the source post (write.ts:254-286). A Relay that passes is published and its Discord card is queued (444-486). One that fails is saved hidden, with a review row for the admin (421-433). Names that did not match open review rows (curate.ts:1470).
6. Queue worker, every minute. app/api/cron/beacon-brief-worker/route.ts:36-53, cron secret again. It releases stuck jobs (lib/beacon-brief/worker.ts:759-790), schedules the deleted-post check (2271-2307), claims jobs so two workers cannot take the same one (2412-2421) and runs them (2309-2382). A job that keeps failing becomes a "failed task" review row and a throttled email (663-750).
7. Discord. New cards at worker.ts:930-1076, changes to cards at 1116-1386, the sending code at lib/discord.ts:268-387. Relay cards carry no mentions.
8. The older AI article path is off by default (lib/beacon-brief/settings.ts:201; worker.ts:1824-2229). If switched on, it publishes without review, refreshes the home page and notifies search engines.
9. Deleted posts. lib/beacon-brief/deletion.ts:171-296 looks for source posts that were deleted on X and opens a review row. It never takes anything down alone. An admin approval at 299-352 retracts the Relay and queues the card change.
10. Edition bundle. app/api/brief-desk/bundle/route.ts. The outside AI run asks for its material with a bearer token. The token is compared in constant time and a missing token setting refuses everyone (lib/brief-desk/auth.ts:15-27). Asking for a different week also needs an admin session (route.ts:56-61). 10 requests an hour (63).
11. Edition draft. app/api/brief-desk/drafts/route.ts. Token check (56), strict shape check (68), rate limit (80), "is an edition due" (87-99), content validator (101-114), then the draft is saved as in review with its review row, and removed again if a later step fails (165-258). The owner is emailed (128-134). Nothing is public yet.
12. Review. app/admin/brief-desk/actions.ts:93-123 and lib/brief-desk/publish.ts:98-231. Admin only. Approving flips the page live, marks the cited Relays, closes the review row, tells search engines through IndexNow (203) and can queue a Discord post with an everyone mention (208-217). The worker posts it at worker.ts:832-928.
13. Reject, archive and edit: publish.ts:233-363. Replacing a live edition with a backfill draft: lib/brief-desk/backfill.ts:180-358, which rolls back on failure and sends no Discord post or email.
14. Relay manager (hide, unhide, publish anyway, retract, edit): app/admin/brief-desk/actions.ts:223-303 and lib/relays/write.ts:535-771.
15. News source, category, article and moderation actions: app/admin/beacon-brief/actions.ts.

What held up in the read:
- Every admin action calls requireAdmin first, and the server reads the admin's identity from the session, not from the request.
- Holding the bearer token lets someone read the bundle and submit a draft. It does not let them publish.
- A double click on Approve cannot publish or post twice (publish.ts:147-157).
- Relays, the queue, moderation, editions and post rows are written by the server only. The job claim function cannot be run by visitors (supabase/migrations/0093_bb_claim_jobs.sql).
- A draft that fails partway through saving is cleaned up.
- The admin preview page needs an admin session. The only exception is a local development address.

What a midway failure leaves behind:
- News check killed between saving a post and writing its Relay: a post marked published with no Relay (WF12-WF-03).
- Approval that fails after the page goes live: the page stays live, and the missed step is logged but not repaired. The Discord queue step is not even logged (WF12-WF-13).
- Discord answers late: a second copy of the same post (WF12-WF-06).

# Manual test steps

The local copy uses the live database, so every step below changes the live site. To keep Discord quiet, turn Discord posting off in the Beacon Brief settings first and turn it back on afterward. Cards skipped while it is off are treated as done and are not sent later.

1. Filtered queue: force push one post. Writes a Relay, may call the paid AI, and queues a real Discord card.
2. Relays manager: hide a Relay, then unhide it. Takes the page down and puts it back.
3. Relays manager: edit a Relay's text. Changes the live page and the Discord card.
4. Relays manager: retract a Relay. Permanent. The page then says it was withdrawn, and the card is edited.
5. Moderation: resolve or dismiss a name match. Resolving links a player or team to the Relay.
6. Moderation: press Retry, then Skip, on a failed "relay_write" item if one exists. Retry should show "No job is linked to this item." (WF12-WF-04).
7. Edition review: edit a line, save and reload to check it stuck. Writes the draft and a revision.
8. Edition review: approve an edition. Publishes it, notifies search engines, and with the box ticked sends an everyone mention.
9. After approving an off-season edition with a chosen title, save any small edit and look at the headline on the public page (WF12-WF-08).
10. Sources: change only a source's label. This clears its bookmark, so posts can be missed (WF12-WF-17).
11. Do not test deleting a source on a real one (WF12-WF-01).

# Findings

### WF12-WF-01
- Category: Write flow
- Severity: High
- Title: Deleting a news source also deletes every Relay it ever produced
- What is wrong: Removing a news source in admin removes its stored posts, and removing those posts removes the published Relays made from them. The confirmation only says the ingestion history is removed too. Live pages would disappear with no undo, player news and edition citations would lose them, and their Discord cards would stay up with no way to correct them.
- Location: app/admin/beacon-brief/actions.ts:96-103; components/admin/beacon-brief/sources-manager.tsx:231-238; supabase/migrations/0086_news_ingestions.sql:26; supabase/migrations/0284_relays.sql:44
- Evidence: 0086:26 "source_id uuid not null references public.news_sources(id) on delete cascade"; 0284:44 "ingestion_id uuid not null unique references public.news_ingestions(id) on delete cascade". deleteSource runs a plain delete with no count or check.
- How checked: code trace only
- Proposed fix: In deleteSource, count the source's Relays and refuse when there are any, pointing the admin to Deactivate. If deletion must stay possible, show the count and say the pages will be removed.
- What the fix could break: A source with published Relays could no longer be deleted from the panel. Deactivating already stops new posts, so little is lost.
- Needs database change: no
- Effort: small
- Confidence: high, both cascade rules and the plain delete are in the code; the live constraints were not queried

### WF12-WF-02
- Category: Write flow
- Severity: Medium
- Title: A brief database error can make a news post disappear for good
- What is wrong: When saving a post fails for any reason, the run treats it as "another run already saved it" and moves on. The source's bookmark then moves past that post, so X is never asked for it again. A short database problem can lose a real story, with only a log line as a trace.
- Location: lib/beacon-brief/curate.ts:1387-1395; also 689-697 and 1027, 1121, 1175, 1211, 1252; bookmark at 400-413
- Evidence: "if (insErr || !inserted)" logs "insert skipped" at warn level and returns normally, whatever the error code. The filtered and stale inserts do not look at the error at all.
- How checked: code trace only
- Proposed fix: Treat only the duplicate-key error (23505) as already saved. Throw on any other error so the bookmark stays put and the next run tries again.
- What the fix could break: A post that can never be saved would hold up its source until fixed, so a limit on repeat tries or an alert is needed.
- Needs database change: no
- Effort: small
- Confidence: high, the return path and the bookmark update were both read

### WF12-WF-03
- Category: Write flow
- Severity: Medium
- Title: If the server stops partway, a post is marked published but has no Relay
- What is wrong: The post is saved as published before its Relay is written. An ordinary error between the two is caught and recorded, but a server that is shut down at that moment records nothing. Later runs see the post as already handled and skip it, so the story never appears and nobody is told.
- Location: lib/beacon-brief/curate.ts:1373-1385, 1415-1457, 1010-1023; follow-up posts at 685
- Evidence: The row is inserted with status "published" at 1382 and writeRelay is called at 1416. The code comment at 1410-1414 describes this same outcome for a thrown error, which is the only case it covers. No job that looks for posts without a Relay was found.
- How checked: code trace only
- Proposed fix: Add a small check to the worker for recent posts marked published, or stuck in processing, with no Relay, and write the Relay or open a review row.
- What the fix could break: Some posts have no Relay on purpose (edits, follow-ups that add nothing, posts from before Relays), so the check must leave those out.
- Needs database change: no
- Effort: medium
- Confidence: high on the gap, medium on how often it happens because the run stops itself before the time limit

### WF12-WF-04
- Category: Write flow
- Severity: Medium
- Title: The Retry button on a failed Relay can never work
- What is wrong: When writing a Relay fails, a failed-task item appears in moderation with a Retry button. That item is not linked to any job, so Retry always answers "No job is linked to this item." The post is also in an error state that the Filtered queue refuses, so the panel has no way to publish that story. This path also sends no failure email.
- Location: lib/beacon-brief/curate.ts:824-830, 1444-1450, 1536; lib/beacon-brief/failed-task-resolution.ts:35; components/admin/beacon-brief/moderation-manager.tsx:513-522
- Evidence: The moderation rows are inserted with job_type "relay_write" and no queue job id. forcePushFilteredPost only accepts status "filtered".
- How checked: code trace only
- Proposed fix: For a relay_write item, make Retry run the Relay write again from the stored post and its stored classification. Until then, hide Retry on these items and say why.
- What the fix could break: A retry must first check that no Relay exists for the post. The database already allows only one per post.
- Needs database change: no
- Effort: medium
- Confidence: high, both insert sites and the retry check were read

### WF12-WF-05
- Category: Write flow
- Severity: Medium
- Title: A force push that fails removes the post from the Filtered queue without publishing it
- What is wrong: Force push marks the post published first and writes the Relay second, with nothing to undo the first step. If the Relay write fails, the post leaves the queue, nothing is published, and trying again is refused. Two quick presses can also both run, which can create duplicate name-match items.
- Location: lib/beacon-brief/curate.ts:1536-1537, 1608-1633, 1642
- Evidence: The update at 1608-1619 does not check its result and has no condition on the current status. writeRelay at 1622 is not inside a try block.
- How checked: code trace only
- Proposed fix: Make the update apply only while the status is still filtered and stop when no row changes. Wrap the Relay write and put the post back to filtered, with its old reason, if it throws.
- What the fix could break: If the Relay was in fact written before the error, putting the post back would be wrong, so check for an existing Relay first.
- Needs database change: no
- Effort: small
- Confidence: high, the whole function was read

### WF12-WF-06
- Category: Write flow
- Severity: Medium
- Title: A slow answer from Discord can post the same message twice, including the everyone mention
- What is wrong: If Discord takes more than 15 seconds to answer, the site treats the message as not sent. It clears its "already sent" marker and tries again. If Discord had in fact accepted the first one, the channel gets it twice. For an edition that means two notifications to everyone.
- Location: lib/discord.ts:274-313; lib/beacon-brief/worker.ts:923-926, 1056-1062
- Evidence: A timeout returns ok false with status 0. Both callers then clear the marker for any failure. The comment at worker.ts:1057 says "The send did not create a message", which is not known after a timeout.
- How checked: code trace only
- Proposed fix: Treat a timeout or dropped connection as "unknown". Keep the marker, stop retrying, and open a review row asking the owner to look at the channel. Keep retrying on clear refusals such as a rate limit.
- What the fix could break: A message that truly failed on a timeout would need a manual resend, so the review row needs a "send again" choice.
- Needs database change: no
- Effort: medium
- Confidence: high on the code path, medium on frequency

### WF12-WF-07
- Category: Write flow
- Severity: Medium
- Title: Publishing a held Relay from the manager never sends its Discord card
- What is wrong: A Relay held back by the fact check has no Discord card yet. Pressing Unhide or Publish anyway puts it on the site but sends nothing to Discord, unless it belongs to another post's card. Publishing the same Relay through the edit form does send a card. The button gives no hint of the difference.
- Location: lib/relays/write.ts:727-737 compared with 645-654; app/admin/brief-desk/actions.ts:238-265; components/admin/brief-desk/relays-manager.tsx:459-489
- Evidence: setRelayStatus only touches Discord when discord_card_ingestion_id is set or the Relay is retracted. The success messages are "Unhidden and published." and "Published over the grounding check."
- How checked: code trace only
- Proposed fix: When a Relay is published and its post has no Discord message yet, queue the first card the way updateRelayText does. If the silence is intended, say so in the success message.
- What the fix could break: Unhiding an old Relay would post old news to the channel, so limit it to recent posts.
- Needs database change: no
- Effort: small
- Confidence: medium, the behavior is certain but it may have been chosen on purpose

### WF12-WF-08
- Category: Write flow
- Severity: Medium
- Title: The headline chosen for an off-season edition is undone by the next edit
- What is wrong: Off-season editions are approved by picking one of three titles. The pick is saved on the public page but not in the stored draft. Any later edit, even to one paragraph, writes the draft's old title back over it, and the public headline changes without anyone asking. In the other direction, a title typed into the editor before approval is replaced by the chosen option.
- Location: lib/brief-desk/publish.ts:112-151, 167-175, 300, 351-355; components/admin/brief-desk/edition-review.tsx:334; components/brief-desk/edition-page.tsx:106
- Evidence: approveEdition writes the choice to articles.title only. updateEditionText always writes "title: draft.title". The public page shows article.title.
- How checked: code trace only
- Proposed fix: On approval, also save the chosen title into the stored draft. For editions already approved with a choice, have updateEditionText write the title only when the edit includes one.
- What the fix could break: Little. The original draft title would no longer be in the draft, though the three options still are.
- Needs database change: no
- Effort: small
- Confidence: high, both writes and the public page were read

### WF12-WF-09
- Category: Write flow
- Severity: Medium
- Title: The general Articles editor can publish an unreviewed edition and resets the publish date on every save
- What is wrong: The Articles page lists editions next to old articles and offers a Published status. Saving an edition there puts it live without the approval steps: its review item stays open and its Relays are not marked. Saving any article that is already live also resets its publish date to now, so an old piece jumps to the top of the lists and the news feed.
- Location: app/admin/beacon-brief/actions.ts:181-211; app/admin/beacon-brief/articles/page.tsx:83-91; components/admin/beacon-brief/articles-manager.tsx:88, 211-241; lib/beacon-brief-feed.ts:205
- Evidence: "published_at: fields.status === \"published\" ? new Date().toISOString() : null" runs on every save. There is no check of where the article came from. Body edits made here do not reach an edition's page, which is drawn from its stored draft.
- How checked: code trace only
- Proposed fix: Refuse Brief desk editions in updateArticleContent and link to the edition review page. For other articles, set the publish date only when the status first becomes published.
- What the fix could break: Anyone using this form to bump an article to the top would lose that. Unpublishing an edition would need its own button, since none was found on the edition page.
- Needs database change: no
- Effort: small
- Confidence: high, the action and the form were read

### WF12-WF-10
- Category: Write flow
- Severity: Medium
- Title: A retracted Relay can still be quoted in an edition with no correction notice
- What is wrong: When a Relay is retracted, the site opens a correction item for the edition that cites it, but only if that edition is already approved. A Relay retracted while the draft waits for review opens nothing, and approval does not check for it. Relays quoted only inside a data block are never linked to the edition, so retracting one later opens nothing either.
- Location: lib/relays/write.ts:752; lib/brief-desk/publish.ts:178-185; lib/brief-desk/validate-draft.ts:242; components/admin/brief-desk/edition-review.tsx:126-127
- Evidence: citedRelayIds is built from draft.sections only, and the update that marks them does not look at their status. The review page does print "(retracted)", but only next to section citations.
- How checked: code trace only
- Proposed fix: On approval, collect Relay ids from sections and blocks, load their status, and refuse with a list if any is no longer published. Mark all of them with the edition.
- What the fix could break: Approval would be blocked until the text is edited, so the citation itself must be removable or the admin needs an explicit override.
- Needs database change: no
- Effort: medium
- Confidence: high, the approval and retraction code were both read

### WF12-WF-11
- Category: Write flow
- Severity: Medium
- Title: Approving the removal of a deleted post is marked done even when the removal failed
- What is wrong: When a reporter deletes a post, the owner approves taking our version down. That action does not check whether any step worked, and it always closes the item. If the retraction fails, the Relay stays live, the item is gone, and the post is no longer watched for deletion.
- Location: lib/beacon-brief/deletion.ts:311-351
- Evidence: The result of setRelayStatus at 328 is ignored, the updates at 312-321 are not checked, and the row is set to "approved" at 344-351 every time. The function returns nothing, so the page cannot report a problem.
- How checked: code trace only
- Proposed fix: Retract the Relay first and check the result, then mark the post deleted, then close the item. Return the error to the page and leave the item open on failure.
- What the fix could break: A Relay that was already retracted returns an error, so treat that case as success.
- Needs database change: no
- Effort: small
- Confidence: high, the whole function was read

### WF12-WF-12
- Category: States and resilience
- Severity: Medium
- Title: If the settings cannot be read, the news pipeline runs even when you switched it off
- What is wrong: A failed settings read is treated as "use the built-in defaults". Those defaults say the pipeline is on and Discord is on, and they hold no AI prompts. So one failed read can restart a pipeline that was switched off, or classify posts with no instructions and publish the result.
- Location: lib/beacon-brief/settings.ts:192-258, 335; lib/beacon-brief/curate.ts:236-250; same pattern in lib/brief-desk/settings.ts:92
- Evidence: settings.ts:335 returns the defaults on error, with enabled and discordEnabled true and an empty webhook id. In lib/brief-desk/settings.ts:87-92 the fallback is returned from inside a one-minute memory cache, so it can be reused for that minute.
- How checked: code trace only
- Proposed fix: Throw on a read error so the run stops and the next one tries again. Keep the defaults only for a setting whose row is missing.
- What the fix could break: Admin pages that load settings would show an error during an outage instead of default values, which is more honest.
- Needs database change: no
- Effort: small
- Confidence: high on the fallback, medium on frequency

### WF12-WF-13
- Category: Write flow
- Severity: Medium
- Title: The page can say an edition's Discord post is queued when it is not, and it cannot be sent later
- What is wrong: When Discord posting for editions is off, the approval box says ticking it still queues the post. The server ignores the tick, yet the page reports that the post is queued. The same false message appears if queuing fails. Approval can only be done once and no other button to send the post was found, so the announcement is lost.
- Location: components/admin/brief-desk/edition-review.tsx:786, 831; lib/brief-desk/publish.ts:105, 208-217
- Evidence: Line 831 says "ticking this still queues the post". Server line 209 is "input.postToDiscord && deskSettings.discordBriefsEnabled", and the insert at 211 is not checked.
- How checked: code trace only
- Proposed fix: Return whether the post was queued and base the message on it. Correct the checkbox wording. Add a "Post to Discord" button on a published edition that has not been posted.
- What the fix could break: Little. The worker already refuses to post an edition twice.
- Needs database change: no
- Effort: small
- Confidence: high, both sides were read

### WF12-WF-14
- Category: Write flow
- Severity: Low
- Title: Two drafts for the same week can both be stored and both approved
- What is wrong: The site checks whether a draft already exists for the week and then saves the new one, with nothing in the database to stop two arriving together. A failed read of existing editions also counts as "none exist". Approval does not check for another published edition for the same week, so both could go live unless they share a web address.
- Location: app/api/brief-desk/drafts/route.ts:87-116; lib/brief-desk/bundle.ts:141-148, 835-837; supabase/migrations/0287_brief_editions.sql:59-60; lib/brief-desk/publish.ts:98-157
- Evidence: The index on the period in 0287 is not unique. loadPeriodEditions does not look at the read error.
- How checked: code trace only
- Proposed fix: Stop on a failed read. At approval, refuse when another edition for the same period is already published.
- What the fix could break: Backfill drafts share a period with a live edition on purpose, so they must be left out of the check.
- Needs database change: no
- Effort: small
- Confidence: medium, it needs two runs at nearly the same time or a failed read

### WF12-WF-15
- Category: Write flow
- Severity: Low
- Title: Saving or rejecting an edition can report success when only half of it worked
- What is wrong: An edit is saved in two places, but only the first save is checked. The public page is drawn from the second, so the page can stay unchanged while the editor says saved. Rejecting also does not confirm the edition is still in review at the moment it writes, so a reject that lands just after an approve can take a live edition down.
- Location: lib/brief-desk/publish.ts:243-254, 352-357
- Evidence: The brief_editions update at 357 has no error check. The reject update at 243 filters by id only, while approve at 151 also filters by status.
- How checked: code trace only
- Proposed fix: Save the stored draft first and check it, then the article row. Add the in-review condition to the reject update and stop when no row changes.
- What the fix could break: Nothing expected.
- Needs database change: no
- Effort: small
- Confidence: high, both functions were read in full

### WF12-WF-16
- Category: States and resilience
- Severity: Low
- Title: A Discord update that could not be queued leaves no trace
- What is wrong: Several places add a Discord job without checking that it was saved. If it was not, the card is never sent or corrected. The worst case is a retraction: the site withdraws the report while the Discord card keeps showing it, and nobody is told.
- Location: lib/relays/write.ts:479-485, 639-653, 746-751; lib/beacon-brief/curate.ts:213-218; lib/relays/threads.ts:316-321; lib/brief-desk/publish.ts:211-216
- Evidence: Each site awaits an insert into beacon_brief_queue and does not act on the returned error. The brief_correction insert a few lines below write.ts:746 does check its error, so the pattern is known.
- How checked: code trace only
- Proposed fix: Use one shared helper that checks the insert, tries once more, logs an error, and returns whether it worked. Show a warning to the admin when a retraction's card change could not be queued.
- What the fix could break: Nothing expected.
- Needs database change: no
- Effort: small
- Confidence: high, the insert sites were read

### WF12-WF-17
- Category: Write flow
- Severity: Low
- Title: Renaming a news source's label makes the site skip posts
- What is wrong: Saving a source always clears its bookmark, even when only the label changed. On the next run the source starts fresh, and by default a fresh start takes no older posts. Anything posted between the last run and that one is missed without a message.
- Location: app/admin/beacon-brief/actions.ts:65-74; lib/beacon-brief/curate.ts:330-347, 427
- Evidence: The comment says "Changing the handle invalidates the resolved account id + cursor", but the code sets both to null on every save without comparing handles.
- How checked: code trace only
- Proposed fix: Read the current handle first and clear the account id and bookmark only when it changed.
- What the fix could break: Saving without changes would no longer work as a way to reset a source.
- Needs database change: no
- Effort: small
- Confidence: high, the save and the fresh-start path were read

### WF12-WF-18
- Category: Security
- Severity: Low
- Title: The old draft of a replaced edition, research notes included, can be read by anyone
- What is wrong: When a live edition is replaced by a backfill, the whole previous draft is kept on the public article row. Visitors may read every column of a published article through the database's public interface, so the research log and unused titles in that draft are readable too. Another file states these notes never reach the public.
- Location: lib/brief-desk/backfill.ts:277; supabase/migrations/0005_articles.sql:55-58; lib/brief-desk/edition-data.ts:9-10
- Evidence: "metadata.pre_backfill_payload = liveMeta.pre_backfill_payload ?? { replaced_at: now, draft_payload: ... }". The public policy on articles covers whole rows, and a search of the migrations showed no column limit on metadata.
- How checked: code trace only
- Proposed fix: Keep the previous draft on brief_editions, which only the server can read, and move any existing copies there.
- What the fix could break: Any undo that reads the old location would need the new one. A search of app, lib, components and scripts found no reader besides backfill.ts itself.
- Needs database change: yes
- Effort: small
- Confidence: medium, the code and policy are clear but the live grants and whether any row holds this data were not checked

### WF12-WF-19
- Category: States and resilience
- Severity: Low
- Title: A deleted source post can go unreported until a later check
- What is wrong: When the check finds that a reporter deleted a post, it opens a review item without confirming the item was saved. It then marks the post as checked either way. If the save failed, the owner hears nothing until the post comes up for its next check, which can be about a week away for older posts.
- Location: lib/beacon-brief/deletion.ts:132-141, 279-286
- Evidence: The moderation insert result is not read, and the whole batch is stamped as checked afterward.
- How checked: code trace only
- Proposed fix: Check the insert and leave a post out of the "checked" stamp when its review item was not saved.
- What the fix could break: Nothing expected. The post is looked up again on the next pass.
- Needs database change: no
- Effort: small
- Confidence: high, both steps were read

### WF12-WF-20
- Category: States and resilience
- Severity: Low
- Title: Moderation items describe articles that no longer get written
- What is wrong: The site now publishes Relays and the older article writer is off by default. Name-match items still say the article is still being written, and deleted-post items show "(untitled article)". The owner cannot tell from the item which published report it is about, and is told to expect something that will not come.
- Location: components/admin/beacon-brief/moderation-manager.tsx:176, 290-295; app/admin/beacon-brief/moderation/page.tsx:121
- Evidence: Both texts depend on a linked article, and items opened for Relays have none.
- How checked: code trace only
- Proposed fix: Load the Relay for the item's post and show its headline with a link. Keep the article wording only for items that have an article.
- What the fix could break: Nothing expected.
- Needs database change: no
- Effort: small
- Confidence: high on the wording, medium on the live setting, which was not read
