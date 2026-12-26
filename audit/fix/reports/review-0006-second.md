Second review of issue 6 (lib/beacon-brief AI outage holding). No files changed except this report.

VERDICT
The loss problem is fixed. I traced every path again and found none where a post is silently lost or published twice. It is safe to ship once findings 1 and 2 are fixed. Both are small. Findings 3 to 5 should go in the same pass if possible, but none of them loses a post.

CHECKS RUN
- npx vitest run lib/beacon-brief lib/relays: 23 files, 318 tests pass.
- npm run typecheck: clean.
- Production logs, read only, last 90 days: about 3,700 classify, follow-up and merge gate calls, none logged as failed. The SDK's own retries were on for all of them and are not logged, so I cannot say how many needed one. The slowest classify took 28.2 seconds, the slowest merge gate 28.3 and the slowest follow-up 4.3. The 99th percentile was under 7 seconds for all three.
- The scenarios below come from reading the code. I did not reproduce them.

FIX BEFORE SHIPPING

1. MEDIUM. One brief AI hiccup on the follow-up or merge gate call can now put out a duplicate story, on the live path as well as in the worker.
Where: followup.ts:480-483, merge.ts:102-105.
- Both calls fail open. Before, the SDK tried three times. Now a single 529, 429 or dropped connection means "no match" or "adds something new", so the post goes out as its own story or adds a repeated update.
- The builder noted the worker. The bigger exposure is the curator (curate.ts, findDuplicateTarget and processRevision), which runs in production. The worker's calls sit on the article path, which is off (bb_article_write_enabled is false).
- Classify is different. Zero retries is right there, because a failure holds the post.
Change: keep maxRetries 0, so the SDK never sleeps on retry-after. Add an option to runStructuredCall, for example retryOnce, that makes one more attempt after a fixed 2 seconds when classifyAiError says transient or rate_limit. Set it on the follow-up and merge gate calls, for both callers. The worker needs nothing more. Use the time limits in finding 3.

2. MEDIUM. The outage email gives the wrong instruction for a spend limit.
Where: email.ts, AI_GUIDANCE.billing.
- Spend limits are now classed as billing, but the text says "The Anthropic account is out of credit. Add credit under Billing". An owner whose own limit was reached would add credit and nothing would change.
Change: "The Anthropic account is out of credit or has reached a spend limit. Add credit or raise the limit at console.anthropic.com. The reported error below says which."

SHOULD FIX

3. MEDIUM. One run can still pass the 300 second limit.
Where: curate.ts:157 and 163, followup.ts:482, merge.ts:104.
- An item may start at 149 seconds, then classify (60), follow-up (60) and merge gate (60). That is about 329 seconds.
- The post is now recovered, so nothing is lost. But the run is recorded as failed at 240, and a kill before the row is saved means X is paid again for that post and the ones after it.
Change: RUN_DEADLINE_MS 120 seconds, classify timeout 30 seconds, follow-up and merge gate 20 seconds each with the one retry from finding 1. Worst case is 120 + 30 + 42 + 42 = 234 seconds, inside the 240 second budget.

4. MEDIUM. A post that breaks a run after it is claimed is retried forever and never reported.
Where: held.ts:259-263 and 306-316.
- noteReleaseFailure only matches status 'new'. If the failure comes after the claim, the row is 'processing', so the count is not saved. Ten minutes later it is reclaimed to 'new' and tried again. The same happens if a post always gets the run killed.
- Each round pays for the AI call again, and nobody is told.
Change: in the "no Relay" branch of reclaimStaleClaims, read filter_detail.release_failures, add one and save it in the same update. When it reaches MAX_RELEASE_FAILURES, call setAsideHeldPost after the row is back to 'new'. saveIngestion already leaves filter_detail alone on a claim, so the count survives.

5. MEDIUM (accessibility, older than this change, but the new Retry goes through it). The result of the last Retry or Skip is not announced, and focus is lost.
Where: moderation-manager.tsx, ModerationManager.
- After a success the page refreshes and the row disappears, with the focused button in it. Focus falls to the top of the page.
- If it was the last item, the component returns the "Nothing needs your attention" paragraph early, so the status line is removed and "Post put back in line." may never be read.
- Every row's buttons are named only "Retry" and "Skip / Ignore", so in a list of buttons they cannot be told apart.
Change:
a. Always render the two status paragraphs, and put the empty message below them.
b. Give the status paragraph tabIndex -1 and move focus to it after a success.
c. Give each row's heading an id and point the buttons' aria-describedby at it.

LOW

6. Two overlapping runs can reclaim over each other. Run A returns a stale row to 'new' and claims it again. Run B, which read the row earlier, then matches status 'processing' and resets A's fresh claim. The unique Relay per post still prevents a second story or card, but the final status could be wrong. Change: add .lt("processed_at", cutoff) to both updates in reclaimStaleClaims (held.ts:308-316 and 321-328).

7. A card can be missed after a reclaim. In queueMissingCard, a failed job lookup, a failed insert or a false result from enqueueCardRefresh is ignored, and the row is then given its final status. Change: return true or false, and skip the final status on false so the next run tries again.

8. A Relay finished by the reclaim may lack its player and team links. writeRelay saves the Relay first and the links after it. A run killed between the two leaves a Relay that does not show on player or team pages. Change: in the "Relay written" branch, upsert relay_players and relay_teams from ai_result.resolved, ignoring rows that exist. The window is very short.

9. Admin page: the AI service reads "working" when no call was ever recorded, directly above "No call recorded yet." It also reads "working" during the first two failing runs of a passing fault. Change: show "not checked yet" when there is no row, and "having trouble" when consecutive_failures is above 0 and the status is still ok.

10. Three failures that are not the AI's fault set a post aside after about 15 minutes. A database fault that blocks only the claim could set aside good posts, up to five per three runs. They are visible, emailed and can be retried, so I accept this as built.

11. The header comment in failed-task-resolution.ts is broken: the new sentence was placed in the middle of "Mirrors the resolveReferenceMatch". Move it above that sentence.

12. state.relayDies in held.test.ts is declared but never set to true. Use it or remove it.

THE SIXTEEN FINDINGS
1 closed. Both spend limit shapes are billing, and setting aside needs an answer after the failure, or the probe.
2 closed.
3 mostly closed. See findings 1 and 3 above. The AI failure is now recorded when first seen.
4 closed. See 4, 6, 7 and 8 above for edges.
5 closed, including the stale insert and the filtered paths.
6 closed.
7 closed. See 4 above for failures after the claim.
8 closed, apart from the announcement in 5 above.
9 closed.
10 closed.
11 closed.
12 documented as fail open. Finding 1 above limits it.
13 documented in the held.ts header.
14 closed.
15 closed. See 9 above for wording.
16 closed, apart from the billing text in 2 above.

YOUR QUESTIONS

processed_at as the claim time
- Nothing in app, lib, scripts or components reads processed_at except the new reclaim. Everything else only writes it. The only migration that mentions it is the one that created the column. Duplicate windows, the deletion watch and the admin lists use created_at, so nothing breaks.
- The legacy article path keeps it null while its job runs, so those rows are never reclaimed.
- Ten minutes is safe. A claim is made during a run and a cron run cannot live past 300 seconds.
- Two runs cannot publish the same row twice. The release claim needs status 'new' and Relays are unique per post. Finding 6 closes the remaining status mix-up.

Can the reclaim queue a second Discord card
- No. It queues one only when there is no message id and no discord_post job in any status, finished ones included. The worker also refuses to post when its pre-send marker is set.
- A Relay on another post's card only triggers a re-render of that card, which is safe to repeat.

Zero retries for the follow-up and merge gate
- Yes, duplicates become more likely, on the live path too. Keep one retry of our own. See finding 1.

Alert timing
- A billing, key or unknown model failure alerts on the first failing run when no alert went out in the last 60 minutes.
- A transient failure alerts on the third failing run in a row, under the same condition.
- A new outage inside that hour alerts once the hour is up. Reminders follow the full cooldown.

The probe
- It costs at most one extra AI call per run, and only when a refused or unusable post has no later answer as proof. The builder's deviation is correct, and it is what makes the rule safe.
- It cannot be misread. A spend limit, key, model or timeout failure on the probe is recorded as the outage and nothing is set aside. An unusable probe answer also counts as an outage.

Three failures and Moderation retry
- Retry returns the post from 'error' to 'new', clears the count and closes the item. The post time is untouched, so it goes back to its old place in line.
- The label "Sort the post" and the explanation are clear. Announcement and focus need finding 5.

The admin page
- Heading levels are correct: one h2 and no skipped level. Each figure is one text node. The copy is plain ASCII. Times use formatEastern with the zone label. State is given in words, not color alone.

The new tests
- They are real. They run the actual curator, health and held code against a small fake database, and cover nearly all of my list.
- Still missing:
  - a finished discord_post job with no message id queues no second card (the current card test runs twice, but the second run sees a finished row, so it never reaches that check)
  - the row is 'processing' at the moment writeRelay runs
  - a follow-up or merge gate failure, once finding 1 adds a retry
  - the reclaim count from finding 4
  - an unusable probe answer records an outage and sets nothing aside
