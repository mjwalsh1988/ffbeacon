Build report, batch M-WF12-1: audit 251, 252, 353, 354, 355, 356

No migration, no database write, nothing committed. DATABASE STEP: none.

251, settings read failures
- loadBeaconBriefSettings and loadBriefDeskSettings take { strict: true } and then throw on a failed read. Strict callers: runCuration, runWorker, forcePushFilteredPost, the classify prompt, and the Discord switch in approveEdition. Other callers keep the defaults, as the verifier asked.
- The Brief desk loader no longer memoises a failed read.
- runCuration builds the classify prompt once, before any X download, so a failed read cannot stop a run partway and cause posts to be downloaded again.
- approveEdition reads the Discord switch before its first write.
- Files: lib/beacon-brief/settings.ts, lib/brief-desk/settings.ts, lib/beacon-brief/curate.ts, worker.ts, lib/brief-desk/publish.ts.

252, Discord jobs that were not queued
- New lib/beacon-brief/queue.ts enqueueQueueJob: checks the insert, looks for a waiting copy, tries once more, logs, returns true or false.
- Used in lib/relays/write.ts, lib/relays/threads.ts, curate.ts, lib/brief-desk/publish.ts, and also lib/beacon-brief/deletion.ts (legacy retraction, not named in the brief). held.ts already checked its insert.
- A retraction (Relays page or approved source deletion) and an edition approval now show a warning when the Discord job could not be queued.

353, database error loses a post
- Already mostly fixed by audit 6: every ingestion insert goes through saveIngestion, which throws on anything but a duplicate, so the cursor stays.
- Added the limit for a post that can never be saved. Only data errors (Postgres classes 22, 23, 54) count. A cleaned copy (NUL and unpaired surrogates removed) is held, or recorded as dropped if already too old. If that is refused too, the words alone are saved and set aside into Moderation with the existing alert. Other database errors keep the cursor and retry with no limit, so an outage drops nothing.
- Files: held.ts (SaveError, holdUnsavablePost), curate.ts.

354, published with no Relay
- Checked first: since audit 6 a live post stays 'processing' until its Relay is written and reclaimStaleClaims finishes or re-holds it. A read-only query found no published or processing non-revision post from the last 30 days without a Relay.
- One path still had the gap: forcePushFilteredPost marked the post published before writing. It now claims it as processing, returns it to Filtered if the write fails, and stamps published afterwards. A run killed there is reclaimed; that release runs the filters again, so the post may return to the Filtered queue.
- I added no separate worker check, because the curator's reclaim is that check.

355, slow Discord answer
- lib/discord.ts (shared file): only added the optional field unknownOutcome to the failure shape of DiscordPostResult, a mayHaveSent helper with its DROPPED_AFTER_SEND set, and one spread line in the postWebhookMessage catch. Existing fields are unchanged, so league relay and Would You Rather behave as before.
- Set for a timeout or abort and for ECONNRESET, EPIPE, UND_ERR_SOCKET, UND_ERR_HEADERS_TIMEOUT, UND_ERR_BODY_TIMEOUT. Not for DNS or connect failures, or any HTTP response.
- worker.ts: on an unknown outcome the marker stays, a failed_task row with job_type discord_unknown is opened, an email goes out (throttled), and the job is finished.
- "Send again" on that row clears the marker and queues a new discord_post job (failed-task-resolution.ts). This is a new owner-visible control.

356, retracted Relay quoted in an edition
- Chosen design: warning plus explicit override, and a brief_correction item opened at approval for each retracted Relay. Hidden Relays are not treated as retracted.
- The override is the list of retracted ids the owner was shown, so one retracted after the page loaded still stops approval.
- Ids now come from sections and block relay_id (new lib/brief-desk/cited-relays.ts, corrections.ts), in approval, backfill and the review page.
- The owner may prefer only one of the two (block, or correction item alone); this is the choice the verifier left to them.

New or changed sentences (admin pages and owner email only)
- "The Discord card change could not be queued, so the card may still show this report. Edit or delete it in Discord."
- "The Discord post could not be queued, so it will not be sent."
- "A correction item for a retracted Relay could not be opened in Moderation."
- "This edition cites retracted Relays: "<headline>". Nothing was published. Reload the page, then tick the box to approve it anyway, or reject the draft."
- "The cited Relays could not be checked. Nothing was published. Try again."
- "The Discord setting could not be read. Nothing was published. Try again."
- "This edition cites retracted Relays (<n>)"
- "Approve anyway. A correction item opens in Moderation for each one."
- "Tick the box about the retracted Relays before approving."
- "The post could not be taken from the Filtered queue. Try again."
- "The Relay could not be written, so the post is still in the Filtered queue. Try again."
- "Check the Discord channel" (task label), "Edition: <title>", "Send again", "Message queued to send again."
- "Discord did not answer, so it is not known whether this message reached the channel. Look at the channel first. Send again posts it again, including any mention. Skip leaves it as it is and removes it from this list."
- "The message could not be queued. Try again."
- Email: subject "Beacon Brief: Check Discord for a Beacon Brief message", preheader "A Discord message may or may not have been posted.", body "Discord did not answer, so it is not known whether a message reached the channel. It has not been sent again. Look at the channel, then open Moderation to send it again or skip it.", button "Open Moderation", row labels "Error" and "Other failures since last alert".

Tests
- New: lib/beacon-brief/discord-send.test.ts, lib/brief-desk/approve-retracted.test.ts. Extended: lib/beacon-brief/held.test.ts (refused post, forced post).
- npx vitest run lib/beacon-brief lib/brief-desk lib/relays lib/league-relay/post.test.ts lib/would-you-rather components/admin: 55 files, 627 tests passed.
- npx eslint on the changed areas: clean.
- npx tsc --noEmit: one error, app/actions/membership-manage.ts(622), not a file I touched.
- No UI test for the two changed admin components, and nothing checked in a browser. The full suite and build were not run.

Noticed, not fixed
- A Moderation "Retry" on a relay_write failed task throws "No job is linked to this item".
- After an unanswered send there is no message id, so a later retraction cannot edit that card if it did post. The review row is the only notice (same limit as the existing lost-id case).
- runCuration ignores errors reading news_sources and news_categories.
- Trade of note for the reviewer: scripts and admin pages still use the non-strict loaders.

Review fixes

Applied review findings 1 to 14, 16 and 17. Finding 15 waits for audit 81. 353 needed no change. Where this section differs from the text above, this section is right.

- 1: a strict caller now also throws on zero settings rows (both loaders), and the curator and force push throw on a blank categorize prompt before any download or classify call. Other missing values keep their defaults.
- 2: tests added for the strict wiring in worker, curator and approval, the edition timeout and 502, Send again, retraction and deletion warnings, the relays read failure, the stale refused post and the backfill block stamp.
- 3: a published Relay whose card was not queued leaves the post 'processing' (live, follow-up, forced). Force push warns, and stamps published for a switched-off source. A failed Relay read no longer counts as "no Relay".
- 4: approveEdition returns queued or off; the page says which. The checkbox label no longer says ticking still queues the post (the wording part of 1340).
- 5: a retraction warns when the card has a send marker and no message id.
- 6: Send again with nothing to clear leaves the item closed and says so.
- 7: the email has a "Message" row; Moderation says "Edition:".
- 8 and 9: the warning and override stay. A correction item opens only for a retracted Relay not acknowledged. The tick is stored with the ids it was given for. applyBackfill still opens one, since it shows no warning.
- 10: the correction row uses brief_id read back from the status update.
- 11: noValidate on the approval form, and the heading always describes the checkbox.
- 12: processed_at is nulled only when the article job was queued.
- 13: the relay_write review row is saved first; without it the post stays 'processing'.
- 14: a 500 or higher counts as possibly sent, like a timeout. Applied to Relay cards as well as edition posts, because either could be doubled (the review suggested editions only). The change is in worker.ts.
- 16: an email when even the words-only copy is refused. It goes through the queue failure throttle.
- 17: the email title and the Moderation page description.
- lib/discord.ts was not touched again, so no other caller of postWebhookMessage (league relay, Would You Rather) changes behavior.
- Also: the Filtered page keeps its status region when the last post leaves, so the force push warning is announced.

Admin and email sentences, final

- "The Discord card change could not be queued, so the card may still show this report. Edit or delete it in Discord."
- "The site has no record of this card's Discord message, so it cannot change the card. If the card is in the channel, edit or delete it there."
- "Approved and published." then, when it applies, "The Discord post is queued." or "The Discord post was not queued because Discord posting is off in Settings."
- "(Discord posting is off in Settings, so no post will be queued)"
- "The Discord post could not be queued, so it will not be sent."
- "A correction item for a retracted Relay could not be opened in Moderation."
- "The cited Relays could not be checked again after publishing, so check them for retractions."
- "This edition cites retracted Relays: "<headline>". Nothing was published. Reload the page, then tick the box to approve it anyway, or reject the draft."
- "The cited Relays could not be checked. Nothing was published. Try again."
- "The Discord setting could not be read. Nothing was published. Try again."
- "This edition cites retracted Relays (<n>)"
- "Approve this edition with the retracted Relays still quoted."
- "Tick the box about the retracted Relays before approving."
- "The post could not be taken from the Filtered queue. Try again."
- "The Relay could not be written, so the post is still in the Filtered queue. Try again."
- "The Relay is on the site, but its Discord card could not be queued. The next runs will try again."
- "The Relay is on the site, but its Discord card could not be queued, so it will not be sent."
- "Check the Discord channel"
- "Edition: <title>"
- "Send again"
- "Message queued to send again."
- "Discord did not confirm the send, so it is not known whether this message reached the channel. Look at the channel first. Send again posts it again, including any mention. Skip leaves it as it is and removes it from this list."
- "This message is already recorded as sent, or its post is gone, so nothing was queued."
- "The message could not be queued. Try again."
- Moderation page description, added: "A Discord message that got no answer waits for you to check the channel."
- Run errors shown in cron records and alerts: "the Beacon Brief settings are missing, so nothing was run", "the Brief desk settings are missing", "the categorize prompt is empty, so no posts were sorted".
- Unconfirmed send email: subject "Beacon Brief: Check Discord for a message that got no answer"; preheader "A Discord message may or may not have been posted."; heading "Check Discord for a message that got no answer"; body "Discord did not confirm the send, so it is not known whether a message reached the channel. It has not been sent again. Look at the channel, then open Moderation to send it again or skip it."; rows "Message", "Error", "Other failures since last alert"; button "Open Moderation".
- Unsaved post email: subject "Beacon Brief: A Beacon Brief post could not be saved"; preheader "One source is stopped at a post the database refuses."; heading "A Beacon Brief post could not be saved"; body "The database refuses one post, even with its words alone. Its source is stopped at that post, and each run downloads it again. Check the Logs page."; rows "Post id", "Error"; button "Open Logs".

Results
- vitest on lib/beacon-brief, lib/brief-desk, lib/relays, components/admin, lib/league-relay, lib/would-you-rather: 75 files, 900 tests passed.
- eslint on my areas: clean.
- tsc: three errors in app/my-beacon/orders/[order_id]/page.tsx (ALREADY_OPEN, SELLER_EMAIL), not a file I touched.
- Not checked in a browser. No full suite, build, commit or database write.

Noticed, not fixed
- A source deletion of a post from before Relays (deletion.ts) does not give the "no record of this card" warning; the review named setRelayStatus only.

## Second review fixes

Findings 1, 2, 3, 6, 7 and 8 applied. 4 and 5 not built, as instructed.

- 1 (#251): a blank categorize prompt no longer stops the run before the download. New posts are held at no age limit, nothing is classified or released, and the run then throws. Forced posts still refuse. A failed settings read or no rows still stops the run.
- 2 (#355): when the Moderation item cannot be saved, the email is sent regardless of the throttle, with its own wording and no Moderation link.
- 3: a failed card read on retraction now returns a warning.
- 6: "got no answer" replaced with "was never confirmed".
- 7: Moderation warnings show in the alert region in the warning color (theme token) and take focus.
- 8: tests added for the blank prompt hold and release, forced post with blank prompt, follow-up card not queued, switched-off source, article job not queued, unsaved review row email, failed card read, brief_id read back, queued and off approval results, and a new components/admin/brief-desk/edition-review.test.tsx for the tick tied to Relay ids.

Changed admin and email sentences:

- Run error (health page and owner email): "the categorize prompt is empty, so new posts are held and none were sorted"
- Email title and subject: "Check Discord for a message that was never confirmed" (subject starts "Beacon Brief: ")
- Email when the item could not be saved: "Discord did not confirm the send, and the item for it could not be saved in Moderation. Look at the channel. If the message is not there, post it by hand."
- Moderation page description: "A Discord message that was never confirmed waits for you to check the channel."
- Retraction warning: "The Discord card could not be checked. Look at the channel, and edit or delete the card if it still shows this report."

Checks: tsc clean; eslint clean on changed areas; vitest (lib/beacon-brief, lib/brief-desk, lib/relays, components/admin, lib/league-relay, lib/would-you-rather) 78 files, 936 tests pass. Not checked in a browser. No commit, database write or live call.

Still open for the owner: one pending brief_correction row (406671d0-ed79-40a7-bd40-b82739c4f345, Week 12 edition, Davis Allen) has no button to close it.
