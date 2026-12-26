Review, batch M-WF12-1: audit 251, 252, 353, 354, 355, 356

Checked by code trace, read-only selects on production, npx vitest run lib/beacon-brief lib/brief-desk lib/relays components/admin (44 files, 476 tests, all pass) and npx eslint on the changed areas (clean). Not checked in a browser. Nothing edited.

VERDICTS

- #251: not safe until finding 1 is fixed. Finding 2 (tests) should go in with it.
- #252: not safe until findings 3 and 4 are fixed.
- #353: safe to commit as built.
- #354: safe to commit once finding 3 is fixed (it is the same few lines). The missing worker check leaves no gap for the case in the brief.
- #355: not safe until findings 5, 6 and 7 are fixed.
- #356: not safe until findings 8 and 9 are fixed.

No finding is blocking in the sense of losing data or double posting.

OWNER DECISION (#356)

The verifier asked for one of two things: a warning with an override, OR a correction item at approval, and left the choice to the owner. The builder made both, which goes beyond the brief. Recommendation: keep the warning with the override and drop the correction item for a report the owner has just ticked. Reason: a correction item has no button that closes it. BriefReviewRow shows only a link, no code ever changes a brief_correction row, and production has one still pending since 2026-12-07. Each approval over the warning would add one more item that can never be cleared.

If the owner is asked, one question is enough: "If you approve an edition after ticking that you know it quotes a withdrawn report, should Moderation also list it as needing a correction? My pick: no, you have already seen it."

FINDINGS

1. #251, should fix. lib/beacon-brief/settings.ts:341 and lib/beacon-brief/curate.ts:342.
The strict loader throws on a failed read, but a successful read with no rows, or with bb_categorize_prompt missing or blank, still gives the defaults: pipeline on, Discord on, empty prompt. withRelaySection then sends the relay section alone, so posts are classified with no sorting instructions, which is the harm the brief describes. Today the row is present in production, so this is a guard, not a live fault.
Change: in the strict branch throw when data.length is 0 as well. In runCuration, before classifySystemPrompt, and in forcePushFilteredPost, before its classify call, throw when settings.prompts.categorize.trim() is empty: "the categorize prompt is empty, so no posts were sorted". This runs before any X call, so nothing is downloaded or lost. Other missing or malformed values should keep their defaults, as the brief says; one bad number must not stop the Brief, and as built it does not.

2. #251, #252, #355 and #356, should fix. Tests that would still pass with the fix removed.
- discord-send.test.ts:179 tests only the loaders. Removing { strict: true } from runWorker, runCuration or approveEdition fails nothing. Add: runWorker and runCuration reject on a failed beacon_settings read, with no source fetched and no job claimed; approveEdition with postToDiscord writes nothing when that read fails.
- The edition branch in postBriefDiscord, which is the everyone mention case in the brief, has no test. Add: timeout keeps discord_posted_at, opens a row with article_id, finishes the job; Send again clears the stamp and queues kind "brief".
- No test that a retraction or a deletion approval returns the warning when its job is not queued, that approval writes nothing when the relays read fails, that a refused post already past the age limit is recorded as dropped, or that applyBackfill stamps a block-only Relay.

3. #252 and #354, should fix. lib/beacon-brief/curate.ts:1716 and 1752 (live post), 1079 and 1123 (follow-up), 1966 to 1980 (forced post).
When writeRelay publishes a Relay but its card job cannot be queued, it returns discordQueued false. The callers still stamp the post published or revised, so the card is never sent and only a log line remains. reclaimStaleClaims already handles this ("Left claimed when the card could not be queued, for the next run"), but only for rows still 'processing'. The forced path is worse: it returns ok, and the admin reads "Force-pushed back into the pipeline."
Change: when written.status is "published" and written.discordQueued is false, skip the final status update so the row stays 'processing' and the next runs queue the card. queueMissingCard looks for an existing job first, so this cannot double post. For a forced post also return a warning: "The Relay is on the site, but its Discord card could not be queued. The next runs will try again." reclaimStaleClaims covers active sources only, so for a forced post from a switched-off source stamp it published and say "The Relay is on the site, but its Discord card could not be queued, so it will not be sent."
This also covers forcePushFilteredPost:1950, where a failed read in loadRelayForIngestion looks like "no Relay" and puts a post with a live Relay back in Filtered.

4. #252, should fix. components/admin/brief-desk/edition-review.tsx:809 with 528.
When the job is not queued the result line reads "Approved and published, and the Discord post is queued. The Discord post could not be queued, so it will not be sent." The first sentence is false, and it is also false when the Discord switch is off (#1340).
Change: make the base message "Approved and published." and have approveEdition return whether the post was queued, so the client adds "The Discord post is queued." only when it was. With the switch off add "The Discord post was not queued because Discord posting is off in Settings." That closes the wording half of #1340.

5. #355, should fix. lib/relays/write.ts:729 to 739 and lib/beacon-brief/worker.ts:1307 to 1331.
After an unanswered send the post has a marker and no message id. If the Relay is then retracted, the patch job finds "nothing to patch" and finishes, and the retraction reports plain success while the card may still be in the channel. The builder lists this as noticed. It is the worst case named in #252, and #355 makes the state more likely.
Change: in setRelayStatus, on a retraction, read discord_message_id and discord_webhook_id for the card's post (relay.discord_card_ingestion_id or relay.ingestion_id). If the marker is set and the id is not, return: "The site has no record of this card's Discord message, so it cannot change the card. If the card is in the channel, edit or delete it there."

6. #355, should fix. lib/beacon-brief/failed-task-resolution.ts:106 to 116.
The marker update in sendAgain checks for an error but not for zero rows. With zero rows (a message id has been recorded since, or the row is gone) a job is queued that does nothing, and the owner is told "Message queued to send again."
Change: add .select("id") to both updates. On zero rows leave the item closed and throw "This message is already recorded as sent, or its post is gone, so nothing was queued."

7. #355, should fix. lib/beacon-brief/email.ts:113 to 134 and moderation-manager.tsx:497.
The email never says which message to look for, so the owner has to open Moderation before looking at the channel. Pass the Relay headline or edition title from the two call sites in worker.ts and add a "Message" row, first in the list and in the plain text. The Moderation row labels an edition "Article: <title>"; the report says "Edition: <title>", which was not built. Use "Edition:" when isUnknownSend.

8. #356, should fix (see the owner decision). lib/brief-desk/publish.ts:232 to 239, lib/brief-desk/corrections.ts, edition-review.tsx:875.
Change: open correction items only for Relays in toCorrect that are not in input.acknowledgedRetracted, which covers a retraction that lands during the approval itself. Keep the brief_id stamp for all cited Relays. Leave applyBackfill as built: that path shows no warning, so its correction item is the only notice.
Checkbox now: "Approve anyway. A correction item opens in Moderation for each one."
Replace with: "Approve this edition with the retracted Relays still quoted."
If the owner wants both, keep the code and add a "Mark as handled" button for brief_correction rows in Moderation first.

9. #356, should fix. edition-review.tsx:508, 549 and 796.
retractedSeen is one yes or no, but the list can change after a refresh (saving any text refreshes the page). A box ticked for one Relay stays ticked when a second appears, and the second is sent as acknowledged without the owner agreeing to it.
Change: store the ids shown when the box was ticked; treat the box as ticked only when every id in retracted is in that set, and send that set.

10. #356, minor. publish.ts:232 comment and lib/relays/write.ts:681 to 740.
The comment says a retraction after the stamp sees brief_id. setRelayStatus reads brief_id before its own update, so a retraction that started before the stamp and finished after the second read opens nothing. Change: add .select("brief_id").maybeSingle() to the status update and use that value for the correction row.

11. #356, minor, accessibility. edition-review.tsx:786 and 862.
The native required attribute stops the form before onSubmit, so "Tick the box about the retracted Relays before approving." is never shown or announced; the browser's own message appears. The title radios already have the same fault. Change: add noValidate to the form. Also always include the heading id in the checkbox's aria-describedby, so the reason for the box is read when tabbing to it.

12. #252 and #354, minor. curate.ts:1753 and 1972.
On the legacy article path (off in production) a row whose article job was not queued still gets processed_at null, so it stays 'processing' and is never reclaimed. Change: use the null branch only when makeArticle and queued are both true.

13. #354, minor. curate.ts:1086 to 1100 and 1720 to 1733.
The relay_write review row is inserted without a check. If the status update to 'error' works and the insert fails, the post is out of the pipeline and nobody is told. Change: insert the review row first and set 'error' only when it saved; otherwise leave the row 'processing' for the reclaim. The Retry button that cannot work on these rows is #75, approved separately, and does not belong in this commit.

14. #355, minor. worker.ts:1100 and 963.
A 500, 502, 503 or 504 from Discord is not a clear refusal, and the message may exist. The Brief still clears its marker and resends on these, while the relay's new delivery.ts treats "Discord post 5xx" as may have arrived. The verifier asked only for timeouts and drops, so this is beyond the brief. If wanted, treat status 500 and above as unknown for the edition post alone, where a repeat pings everyone.

15. #252, minor. write.ts:625, 631, 639 and 643, threads.ts:310 and 316.
An admin edit, unhide or publish whose card job is not queued is logged but not shown. The brief asks for a warning on a retraction only. #81 changes the same path, so add it there.

16. #353, minor. held.ts:199.
When even the words-only copy is refused, the source stays stopped, X bills each new download, and only the log says so. No real post should reach this. If a line is wanted, call shouldEmailQueueFailure and sendBeaconBriefFailureEmail there.

17. Copy, minor.
- Email subject "Beacon Brief: Check Discord for a Beacon Brief message" repeats the name. Use the title "Check Discord for a message that got no answer".
- app/admin/beacon-brief/moderation/page.tsx:175, page description: add "A Discord message that got no answer waits for you to check the channel."
- The other new sentences are plain and true. "Reload the page, then tick the box" matches what the page does.

ANSWERS TO THE QUESTIONS ASKED

- #251 failure visibility: a throw is recorded by recordCronRun as a failed run and emailed through the cron alert with its cooldown. Settings are read before any claim, X call or job claim, so the next run starts clean. A strict caller never gets defaults from a failed read, and the desk memo drops a rejected read.
- #252 inserts: every Discord and article insert named in the brief goes through enqueueQueueJob or checks its own error. An insert that returns no error has written its row, so there is no zero-row case. The second try follows the verifier: only after a coded error, or after a look that found no waiting job. ensureDeletionSweepScheduled is unchecked but runs again every minute. Warnings are announced: the result line is a status region that takes focus on the edition, Relays and Moderation pages.
- #353: true that audit 6 fixed it. All inserts go through saveIngestion or holdPost, both throw on anything but a duplicate, and the cursor then stays. The new fallback cannot loop: a refused post is stored as held, or set aside, or dropped if too old, and the cursor moves on, so X is not billed again. A held copy that keeps failing at release is set aside at the third failure, at the cost of at most three AI calls. An outage code never enters the fallback.
- #354: true for live posts and follow-ups. The row is 'processing' until the Relay is written; a killed run is reclaimed after 10 minutes, third time into Moderation. Folded follow-ups, native edits and old posts are not touched. Production has no published, processing or error post without a Relay in the last 30 days, revisions aside. The forced path now has the same protection.
- #355 design: matches both verifiers. The marker stays, the job finishes, a review row opens, and the row insert is tried twice. The owner is told by Moderation and by a throttled email. It cannot double post by itself: the marker blocks any retry, and Send again closes the row first, so two presses send once. Send again takes only the row id from the browser and rebuilds the message on the server from current data, so a Relay retracted since is not posted. The worker's 50 second budget sits well under the route's 300 seconds, so a slow send does not get the run killed before the row is written.
- Callers of postWebhookMessage: the Brief worker (two), the league relay (writeup and poll) and Would You Rather. Relay cards and edition cards are the two worker calls; I found no report card caller. The relay and Would You Rather do not read unknownOutcome; both treat status 0 as may have arrived and never retry it, so their behavior is unchanged and safe. They could read the new field later to tell a DNS failure from a timeout.
- lib/discord.ts: the diff holds only the hunks the builder named. The relay work so far does not touch the file. A collision would come only from someone editing the DiscordPostResult failure type or the postWebhookMessage catch; adding a second field for the same meaning is the thing to avoid.

LOOKED AT, NOTHING FOUND

- Audit 6 rules: held posts are released oldest first, no cleanup deletes 'new' or 'error' rows, the outage email logic is untouched, and building the classify prompt once per run changes nothing in the probe or the native edit path.
- Security: every changed action still calls requireAdmin first, the new input is a bounded list of uuids, and no table or policy changed. No AI prompt was added in code.
- Hidden Relays are left alone, as the verifier asked.
- Punctuation in the changed files I scanned is plain ASCII. The new checkbox label is 44 px high and the error takes focus through the ref.
