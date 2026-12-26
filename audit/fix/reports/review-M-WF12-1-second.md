Second review, batch M-WF12-1: audit 251, 252, 353, 354, 355, 356

Checked by code trace, read-only selects on production, npx vitest run lib/beacon-brief lib/brief-desk lib/relays components/admin (47 files, 509 tests, all pass) and npx eslint on the changed areas (clean). Not checked in a browser. Nothing edited except this file.

VERDICTS

- #251: not safe until finding 1 is fixed.
- #252: safe to commit as built.
- #353: safe to commit as built.
- #354: safe to commit as built.
- #355: not safe until finding 2 is fixed.
- #356: safe to commit as built. One old database row needs a one-time fix (see question 4).

Nothing is blocking. The live settings do not trip the new checks.

FINDINGS

1. #251, should fix. lib/beacon-brief/curate.ts:380 with 509 to 512.
A blank categorize prompt stops the run before any download, so the posts are not held anywhere. The cursor stays, but the age limit does not wait: once the prompt is restored, every post older than bb_max_post_age_minutes (180 today) is recorded as dropped_no_context. Only a failing AI service (aiWasFailing) switches that limit off. A prompt left blank for more than three hours therefore loses posts for good. It can happen: updateBeaconSetting (app/admin/beacon/actions.ts:42) saves an empty string. The first review said "nothing is downloaded or lost" and missed this.
Change: treat a blank prompt like an AI outage, which already holds posts with no age limit.
- In runCuration, when the prompt is blank, do not throw at line 380. Skip classifySystemPrompt and releaseHeldPosts, and start the source loop with holding = true. Every new post then goes through holdPost, and no classify call is made.
- After the loop and before recordAiSuccess, throw "the categorize prompt is empty, so new posts are held and none were sorted". The run is still recorded as failed and emailed.
- Keep the throw in forcePushFilteredPost.
- Change the test at discord-send.test.ts:272: posts are fetched, stored as 'new', not classified, the cursor moves, and the run rejects. Add that a held post older than the age limit is sorted after the prompt returns.
A failed read, or no settings rows at all, should keep stopping the run as built: the on/off switch itself is then unknown.

2. #355, should fix. lib/beacon-brief/worker.ts:841 to 861.
If the review row cannot be written after two tries, the job still finishes and the marker stays, so nothing will ever send the message. The only notice is then the email, and that is throttled with every other failed task for 6 hours. Inside that window the card or edition is lost with only a log line.
Change: send the email when alert.send is true or insertError is set. With insertError set, the email must not say to open Moderation to send it again, because no item is there. Pass a flag and use: "Discord did not confirm the send, and the item for it could not be saved in Moderation. Look at the channel. If the message is not there, post it by hand."
Add a test with the moderation insert failing and a recent last_alert_at.

3. #355, minor. lib/relays/write.ts:747 to 754.
The read of the card's marker ignores its error, so a failed read looks like "nothing wrong" and the retraction reports plain success. Change: read the error too, and when it is set and there is no other warning, return "The Discord card could not be checked. Look at the channel, and edit or delete the card if it still shows this report."

4. #252 and #355, minor, older than this change. lib/beacon-brief/curate.ts, forcePushFilteredPost.
Production has 27 Filtered posts (all from 2026-09-16 or earlier) with a send marker and no message id. Force push reports success, then the worker's marker guard posts no card. Change: when row.discord_webhook_id is set and row.discord_message_id is not, return the warning "The Relay is on the site, but an earlier Discord send for this post was never confirmed, so no card will be sent."

5. #354, minor. lib/beacon-brief/curate.ts, forcePushFilteredPost, catch branch and the news_sources read.
The switched-off source check covers only a card that was not queued. If the write throws after the Relay is saved, or the source read fails, a post from a switched-off source stays 'processing', and the reclaim never looks at it. The Relay is live, so nothing is lost, and the source being switched on again repairs it. Acceptable as built; note it.

6. #355, minor, copy. app/admin/beacon-brief/moderation/page.tsx:175 and lib/beacon-brief/email.ts:117.
Now that a 500 or higher takes this path, "got no answer" is not always true: a 502 is an answer. Change the page sentence to "A Discord message that was never confirmed waits for you to check the channel." and the email title to "Check Discord for a message that was never confirmed".

7. #252, minor, accessibility. components/admin/beacon-brief/moderation-manager.tsx:602.
A warning is shown with error false, in muted text in the polite region. The Relays, Filtered and edition pages show the same kind of warning as an error. It is announced and nothing is lost. Change error: false to error: Boolean(res.warning).

8. Tests, minor. These fixes have no test that fails without them: finding 3 for a follow-up post and for a switched-off source, finding 9 (the tick tied to ids, page side), finding 10 (brief_id read back), finding 11, finding 12, finding 4's queued and off results, and the blank prompt check in force push. The code for each was read and is right. Worth adding: the follow-up and switched-off cases, and brief_id.

ANSWERS

1. Applied findings. 1 to 14, 16 and 17 are all in the code as the first review specified. Tests cover 1, 2, 3 (live and forced), 5, 6, 8, 13, 14 and 16; see finding 8 for the rest. Finding 17 is wording and needs none.

2. Finding 1 of the first review.
- Only that stage: a blank prompt stops the curator alone; the worker keeps sending. A failed read or no rows stops both, which is right because both switches are unknown.
- Held: not fully, see finding 1 above.
- Told once: yes. The throw is recorded by recordCronRun as a failed run, which the health page reads, and emailed once per job per cooldown.
- Recovers by itself: yes, the next run reads the settings again. A failed desk read is not remembered.
- Live today: safe. beacon_brief has 55 rows and brief_desk 10. bb_categorize_prompt is 8,253 characters, bd_relay_extract_prompt 4,393. bb_enabled, bb_discord_enabled and bd_discord_briefs_enabled are true, and bb_webhook_id is set. The strict checks need only rows to exist and the categorize prompt not to be blank, so nothing required is missing.

3. A Relay left 'processing'. The reclaim picks it up: every claim sets processed_at, the row is older than 10 minutes, and the source is active. It queues the card once, because queueMissingCard first looks for a discord_post job in any status, which also catches an insert whose answer was lost. The worker's marker is a second guard. The row is then stamped published or revised. If the queue insert fails again the row waits for the next run and nothing is sent, so there is no harmful loop. A follow-up that was detached from the story card gets its own card; one still attached gets a refresh, which can repeat without harm.

4. #356.
- The tick is stored as ids, clears when a new retracted Relay appears, and the server checks the same ids. Correct.
- An acknowledged Relay opens no correction item. Correct.
- Items can still open that nothing can close: a retraction during the approval, a backfill, and a retraction after publishing (older behavior). Moderation still has no button for them. This change adds no way to close the old one.
- One row is pending, so it should be reported for a one-time fix. It is about the Davis Allen ankle sprain report in the Week 12 edition, which is published. The owner should first decide whether that edition's text needs a correction. Select:
  select m.id, m.created_at, a.slug, a.title, m.detail->>'headline' as headline from beacon_brief_moderation m left join articles a on a.id = m.article_id where m.type = 'brief_correction' and m.status = 'pending';
  It returns id 406671d0-ed79-40a7-bd40-b82739c4f345, created 2026-12-07.
- A "Mark as handled" button is the lasting fix. I found no audit issue that covers it.

5. The leftover on a pre-Relay post: not inside these issues, and no change needed. No published or revised row has a marker without a message id, and the deletion watch lasts 7 days, so no post from before Relays can reach that branch in that state.

6. Sentences and focus. Apart from finding 6 the new sentences are plain and true. The result line takes focus on the edition and Relays pages. Moderation and Filtered announce through live regions that stay mounted when the list empties. noValidate is on the form, the error takes focus to the checkbox, and the heading describes it.

THE TWO EXTRAS

- Never resending on a 500 or higher: right for both callers in the worker, the Relay card (including updates posted on their own and the "too old to edit" path) and the edition. A 5xx does not say whether the message exists. The card is not dropped: it gets a Moderation item with Send again, the same as a timeout, apart from finding 2. The cost is that a Discord outage gives one item per card in place of an automatic retry. Production logs show no 5xx on a Discord post so far (three 429 and four 400), so that cost is acceptable. A 429 still retries. Edits to existing cards still retry, which is safe. League relay and Would You Rather are untouched.
- The checkbox label: "Discord posting is off in Settings, so no post will be queued" is true, because the server reads the same switch again. Keeping the status region on the Filtered page is right and needed for the force push warning.

AUDIT 6 RULES

- Held posts go oldest first: unchanged.
- A killed run is recovered by the next run: holds, and now covers forced posts.
- No cleanup deletes 'new' or 'error' posts: nothing in this change deletes a post.
- X posts are not downloaded again on a retry: holds for unsorted and refused posts. The one exception is a post refused even with its words alone, which emails the owner.

LOOKED AT, NOTHING FOUND

- lib/discord.ts: only the named hunks.
- Every changed action still calls requireAdmin first, and the new input is a bounded list of uuids.
- No AI prompt was added in code.
- Non-ASCII characters: none in the changed files scanned.
- deletion.ts ignoring a failed setRelayStatus is #76, approved separately.
