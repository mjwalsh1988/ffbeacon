Review of issue 6 (lib/beacon-brief AI outage holding). No files changed.

VERDICT
Do not ship as is. The main design works: hold, move the cursor, release oldest first, alert by email. Five problems should be fixed first (findings 1 to 5). Findings 1 and 2 bring back the loss the owner asked to end.

CHECKS RUN
- npx vitest run lib/beacon-brief: 16 files, 176 tests pass.
- npm run typecheck fails, but only in lib/faab/league-faab.ts:406 and lib/faab/league-faab.idp.test.ts. Those belong to another task. Nothing under lib/beacon-brief errors.
- Production, read only:
  - There is one active source, with 12 to 42 posts a day.
  - bb_max_items_per_run is 50, the age limit is 180 minutes and the alert cooldown is 360 minutes.
  - No 'new' rows exist today. The database status checks allow 'new' and 'error', and nothing restricts the health component name, so no migration is needed for the "ai" row.
- Failure scenarios below come from reading the code, the SDK and Anthropic's docs. I did not reproduce them.

HIGH

1. A spend limit reached partway through a release discards up to five good posts.
Where: ai.ts:162-174 (classifyAiError), curate.ts:603-615.
- Anthropic's rate limits page says a spend limit the customer sets returns HTTP 400 invalid_request_error. The message starts "You have reached your specified API usage limits" (or "...specified workspace API usage limits").
- The billing regex does not match that text, so the kind becomes "rejected".
- Scenario: a release run publishes 10 held posts, then the limit is hit. The next 5 get this 400 and do not count as serviceDown, so the loop continues to MAX_HELD_FAILURES. aiAnswers is 10, so all 5 are marked 'error' and never publish.
- Any other account-wide 400 that starts mid-run does the same.
- The tier spend cap is a 429 with error.details.error_code "enforced_spend_limit_reached". It is classed as rate_limit, so it alerts on the third run instead of at once.
Change:
a. In classifyAiError, return billing for /credit balance|billing|API usage limits/i, and for error_code enforced_spend_limit_reached.
b. In releaseHeldPosts, store summary.aiAnswers with each failure when it happens. Set a post aside only if summary.aiAnswers later rose above that number, so an answer came AFTER the refusal. That covers every mid-run outage, whatever the wording.

2. An unusable answer to a new post still ages out after three hours, with no alert, and is downloaded from X again every run.
Where: curate.ts:472-477 catches only AiServiceError; the throw is at 1358-1362.
- A 200 with empty, truncated or non-JSON text throws AiAnswerError. The cursor stays put and the source stops for the run.
- X is asked for that post and every later one again, every 5 minutes for 180 minutes. The post is then filed as dropped_no_context.
- Posts made shortly after it can also pass 180 minutes while blocked, and are dropped without ever being classified.
- Nothing reaches health: aiFailure is null and aiAnswers does not rise. If the service returns garbage for everything, that is the original bug again.
Change: in the inner catch, treat AiAnswerError as "hold this post" too, without setting holding or aiFailure. The release path already handles repeat failures. Correct the comment at 1341-1342.

3. The 60 second timeout does not keep a run inside its limit, and a killed run records nothing.
Where: curate.ts:154-157 and 183, ai.ts:217 and 246.
- The SDK default is 2 retries, so one call can take 3 x 60 seconds plus backoff, about 182 seconds. A release call started at 119 seconds can end near 300. The run is recorded as failed at 240 and the function limit is 300.
- The SDK sleeps for whatever retry-after says, with no upper bound (client.js retryRequest). The 60 second timeout does not cover that sleep.
- The other AI calls in the same run pass no timeout, so they get the SDK default of 10 minutes per attempt: followup.ts:463 and merge.ts:83.
- The new-post loop has no time budget at all.
- recordAiFailure runs only at the end of the run (curate.ts:539). If runs keep being killed, nothing is held, the cursor does not move, X is paid again, consecutive_failures stays 0, no alert goes out, and posts age out at 180 minutes.
Change:
a. Add a maxRetries option to runStructuredCall. Use 0 for classify, or one retry of our own after a short fixed wait. The 5 minute cron is already the retry.
b. Pass timeoutMs and maxRetries on the follow-up and merge gate calls too.
c. Use one run-wide deadline measured from the start of runCuration, about 150 seconds. After it, start no release, and hold remaining new posts instead of classifying them.
d. Record the AI failure when it is first seen, not after the source loop.

4. A run killed after a post is claimed loses that post for good.
Where: curate.ts:1568-1652 and 849-1038.
- A root post is stamped 'published' before writeRelay runs. A follow-up is stamped 'processing', then waits on the merge gate AI call (up to 10 minutes per attempt, see 3), then writes its Relay.
- If the function dies in between, the row is no longer 'new', so release never picks it up, and dedupe skips it. The worker's reaper covers queue jobs only.
- The window existed for new posts before. Release now sends every held post through it, right after an outage when AI calls are most likely to hang.
- Production has no published post without a Relay in the last 60 days, so it has not happened recently.
Change: claim as 'processing' on both paths and set 'published' or 'revised' only after writeRelay returns. At the start of each run, return 'processing' rows that are over 10 minutes old by a claim timestamp, have no Relay and have no open article_write job to 'new'. writeRelay already returns the existing Relay for an ingestion, so a retry cannot create a second one. It does return discordQueued false in that case, so also queue the card if none was queued.

5. The cursor moves past a new post whose row failed to save.
Where: curate.ts:871-879 and 1582-1590, plus the four filtered paths (1314, 1369, 1405, 1446) and the stale insert (1219), which never look at the error.
- On any insert error the code logs "insert skipped" and returns normally. The caller marks the post done and advances the cursor.
- A brief database error loses a new post that was neither published nor held.
- This predates the change, but it breaks the rule you asked me to check. A held post is safe here because its row stays 'new'.
Change: have saveIngestion throw on any error except 23505 on insert and PGRST116 (no row matched) on a held update. Use the same rule for the stale insert.

MEDIUM

6. One refused post in a quiet period sends a false outage alert.
Where: curate.ts:603-615, health.ts:261.
- When the refused post is the only one held, aiAnswers stays 0, so each run records a failure. After three runs the owner is told the AI service is failing. When a normal post arrives, the refused one is set aside and "back" is sent.
- At 12 to 42 posts a day, gaps over 15 minutes are normal.
- Treating a single-post run as an outage is the safe direction for not losing posts. The alert is what is wrong.
Change: if every failure in the release was the post's own fault and nothing was answered, make one classify call with a fixed plain sentence, using the same model, prompt and schema. If it is answered, the service is fine and the refused posts can be set aside. If it is refused, the model or request shape is wrong, so record the outage. This is also the reliable way to tell one bad post from a bad setting.

7. Five bad posts at the head of the queue block everything behind them.
Where: curate.ts:599.
- The loop stops at 5 failures. If the 5 oldest all fail and nothing was answered, none is set aside and the next run repeats the same 5.
- Non-AI errors, such as a database error in matchReferences, also count toward the 5. They are never set aside and never alert. With usable answers present, the run is even recorded as an AI success.
- A single row like that also keeps waiting true, so every new post is held one extra run forever, and that row's AI call is paid for every 5 minutes.
Change: the probe in 6 clears the first case. For the second, keep a failed-release count on the row (filter_detail can hold it) and set the row aside after 3 non-AI failures.

8. Setting a post aside is the right escape, but the owner is barely told and cannot retry.
Where: held.ts:151-179, failed-task-resolution.ts:35, moderation-manager.tsx:496-523.
- Moderation shows a Retry button for these rows. It always fails with "No job is linked to this item."
- The text there says the task "failed on every retry attempt", which is untrue. The job name shows as the raw word "categorize".
- No email is sent, so the owner learns of it only by opening Moderation.
- setAsideHeldPost ignores both database errors. If the update fails, a new Moderation row is added every run. If the Moderation insert fails, the post becomes 'error' with nobody told. Two overlapping runs can add two rows.
My judgment: keep the escape, because one post must not block the rest. But it conflicts with "hold every post" unless it is proven, visible and reversible.
Change:
a. Require proof (1b or 6).
b. Update with .select("id"), and add the Moderation row only if a row was changed. If that insert fails, set the status back to 'new'.
c. In retryFailedTask, when detail.job_type is "categorize", set the ingestion back from 'error' to 'new' and close the item.
d. Add a "Sort the post" label and correct wording.
e. Send the existing failed-task email through shouldEmailQueueFailure.

9. A second outage inside six hours of the first alert is silent.
Where: health.ts:266.
- The cooldown reads last_alert_at across outages. Credit runs out at 1:00 and the owner is emailed. It recovers at 1:30 and "back" is sent. It runs out again at 2:00, and no email goes out until 7:00. The owner believes it is working.
- That late first email would also say "still failing", because alreadyDown is true.
Change: work out announced = last_alert_at >= failing_since, as recordAiSuccess does. If this outage is not announced, alert after a short gap (60 minutes since the last alert). If it is, use the full cooldown. Pass announced as alreadyDown.

10. A failed alert email is never retried within the cooldown.
Where: health.ts:268-291.
- last_alert_at is stamped before sending, and the send helper discards sendEmail's result. One Resend failure means no outage email for 6 hours. The X alert has the same pattern.
Change: return the result from the AI email helper and stamp last_alert_at only on success.

LOW

11. X can still be paid twice for the same post when the budget runs out (curate.ts:448). Release uses 45 of 50, X returns 20, 5 are processed, and 15 are downloaded again next run. Change: when remaining reaches 0 mid-source, hold the rest instead of breaking.

12. An outage that affects only the follow-up or merge gate call is not seen as an outage. Both calls fail open, so the post still publishes, but possibly as a duplicate story. No loss.

13. Held posts of a source that is switched off, or while bb_enabled is off, wait until it is switched back on, and are not counted in the email. Deleting a source deletes its held posts (cascade). Reasonable, but worth knowing.

14. summary.released (curate.ts:587) also counts rows another run claimed, and summary.held counts 23505 repeats. Counts only.

15. The admin Pipeline health page (app/admin/beacon-brief/page.tsx:110) reads only x_api. The AI outage and held count are not shown on the site.

16. Email copy: "None are dropped for age" is true. "They publish on their own" is slightly wrong, because filters still apply. "They go through the normal checks and publish" is accurate. The "rejected" guidance should mention spend limits until finding 1 is fixed.

ANSWERS TO YOUR NINE CHECKS

1. Lost posts.
- Outage starting mid-run: safe for new posts. The failing post and all later ones are held.
- Killed while holding: safe. The row is saved before the cursor moves, and safeCursor never skips an older post.
- Killed while releasing: unsafe after the claim (finding 4).
- Database error while saving a held row: safe. holdPost throws, the cursor stays and the source stops.
- Failed save of a normal row: unsafe (finding 5).
- Retention: no cron or prune job deletes from news_ingestions. The only direct delete is the admin "delete filtered post" action, limited to status 'filtered'. Outage length does not matter.
- Issue 501 covers Brief logs, the Brief queue, league sync jobs and Signal Scout counters, not news_ingestions, so held rows need no entry today. Add one line anyway: never delete news_ingestions rows with status 'new' or 'error'. A held row's created_at is the post time, so it looks older than it is. Set-aside Moderation rows have no queue_job_id, so the queue cleanup cannot cascade to them.

2. Published twice.
- Two overlapping runs cannot both publish a held post. The update requires status = 'new', and the loser gets no row and stops. Relays are also unique per ingestion. The cost is a second AI call.
- A crash after publishing cannot republish, because the status changes before the Relay is written. That same order causes finding 4.
- Rewriting created_at on release is correct for the duplicate windows and the deletion watch. One limit: a held follow-up to a story published more than 72 hours before release gets its own story.
- X is asked again only in findings 2, 3, 5 (when the cursor stays) and 11.

3. Classification.
- Correct: 401, 403, 404 (unknown model), 402, low credit balance (matches the real July log text), 429, 5xx, 529, client timeouts, connection errors and a missing key.
- Wrong: both spend limit shapes (finding 1).
- A 400 that hits every post from the start of a run never sets anything aside, so a bad model setting does not mark posts 'error' one by one. The single-post run is finding 6.

4. See finding 8.

5. State is stored in the database and survives runs. There is one alert, then a reminder per cooldown, and recovery is sent once and only if announced. sendEmail never throws, so email failure cannot break curation. If the health row itself cannot be written, the throttle fails and emails could repeat each run; the X alert already has that weakness. Copy is plain ASCII, gives the held count and uses formatEastern, which includes the zone label. Gaps are 9 and 10.

6. Pacing is safe. The worker sends at most 25 Discord jobs a minute, 1 second apart, and backs off on 429 using retry-after. A three day outage is roughly 60 to 125 posts, so about 2 to 5 runs. New posts wait behind the backlog for that time, which keeps order and is acceptable. The site sorts by the original post time, so old news does not sit above fresh news there, and Relays get the correct week. Discord cards do arrive late, which the owner accepted.

7. Yes, it can still exceed the limit. See finding 3.

8. Missing tests:
- outage starting mid-run after some answers, including the spend limit 400 (finding 1)
- unusable answer on a new post (2)
- holdPost database error leaves the cursor in place
- normal insert error leaves the cursor in place (5)
- two overlapping releases of one row
- crash between claim and Relay (4)
- release time budget and run deadline (3)
- single refused post alone for three runs (6)
- five bad posts at the head (7)
- alert on the third transient run, reminder after the cooldown, no recovery email when unannounced, second outage inside the cooldown (9)
- failed email send (10)
- held native edit, and itemFromHeldRow for retweets and edits
- spend limit and 429 cap messages in the classifier test
The first test also presets consecutive_failures to 1, so a true first failing run is not covered.

9. Yes, the deletion watch is enough. Release sets created_at to now, so the post is due at the 1 hour check. It opens a Moderation item, and the card stays up until the owner approves. Checking X before release would cost a paid read per post, against the owner's note. I agree with the builder.

SUGGESTED ORDER
1 and 2 (small), 5 (small), 3, 4, then 6 with 7, then 8, 9, 10. The low items can go in the same pass.
