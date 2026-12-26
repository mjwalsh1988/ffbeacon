Reviewed: 34 files, 9606 lines read in full, plus the relevant parts of about 9 more. Skipped: in lib/league-relay the prose and arithmetic modules commentary.ts, deal-commentary tests, takes.ts, voice.ts, header.ts, side-names.ts, types.ts, trade-commentary.ts, trade-impact.ts, waiver-fit.ts, wire-commentary.ts (not opened), and matchup-writeup.ts and trade-writeup.ts (searched for their refusal and poll lines only); in lib/league-activity diff.ts, labels.ts, load.ts, types.ts and writeup.ts (not opened, they send nothing and only feed the on-site log) and the last third of project.ts; app/admin/league-relay/relay-settings-manager.tsx (not opened, the server action re-validates everything it sends); most of lib/league-pulse.ts, lib/league-schedule/data.ts, lib/cron-runs.ts and app/admin/would-you-rather/page.tsx (searched, then read in part). Test files were not reviewed except through search results. The Beacon Brief's own Discord posts are outside this flow.

## Flow map

League Relay

1. An admin opens /admin/league-relay. The page checks the admin flag, reads settings, webhooks (label and on/off only, never the address), nominated leagues and the last 25 messages. app/admin/league-relay/page.tsx:22-45
2. The admin saves settings. Admin check, full schema check, then one settings row is written. app/admin/league-relay/actions.ts:32-44, lib/league-relay/settings.ts:141-184 and 215-231
3. The admin adds a league. Admin check, id shape check, a full Sleeper sync, then a row whose "nothing before this is news" time is set to now. app/admin/league-relay/actions.ts:143-183
4. The admin can pause, remove, rewind 24 hours, preview (sends nothing) or run now (sends for real). app/admin/league-relay/actions.ts:186-316, lib/league-relay/preview.ts:68
5. Every 15 minutes the job runs, only with the cron secret. vercel.json:153-154, app/api/cron/league-relay/route.ts:44-71, lib/cron-auth.ts:20-37
6. The run loads settings (a failed read means "off"), clears abandoned claims, and picks active leagues, least recently synced first. lib/league-relay/relay.ts:126-161, lib/league-relay/settings.ts:198-212, lib/league-relay/post.ts:337-376
7. Each league is resynced from Sleeper and its league facts are read. lib/league-relay/relay.ts:248-282 and 200-237
8. Trades, waivers and pickups since the cutoff are read, those already in the ledger are removed, and busy waiver runs are grouped into one digest. lib/league-relay/relay.ts:405-596, lib/league-relay/waiver-run.ts:95-168
9. In the preview hour and the recap hours the schedule is synced and preview or recap messages are built. Recaps are limited to one per league per hour by an hour claim. lib/league-relay/relay.ts:307-363, 938-989, 1005-1078, lib/league-relay/post.ts:386-398
10. For each message: a ledger row with a unique key is inserted first, then the text is built, then a send lease is written, then it is posted, then the result is recorded. lib/league-relay/post.ts:141-267, supabase/migrations/0234_league_relay.sql:121-153, supabase/migrations/0327_league_relay_send_lease.sql:37
11. The send itself has a 15 second limit, a fixed identity, and permits only listed role pings. lib/discord.ts:171-205 and 268-313
12. The sync in step 7 also writes the on-site league activity log. It sends nothing anywhere. lib/league-pulse.ts:1212-1226, lib/league-activity/project.ts:100-180, lib/league-activity/record.ts:283-327

Would You Rather poll

13. Every hour the job runs, only with the cron secret. It posts if the Eastern hour is a chosen one, then counts closed polls whether or not the post worked. app/api/cron/would-you-rather-discord/route.ts:45-75
14. A trade is picked, built, routed to the channel for its league type, its hour is claimed by a unique key, and the poll is posted. lib/would-you-rather/discord.ts:343-518 and 545-590, lib/would-you-rather/routing.ts:97-104, supabase/migrations/0232_would_you_rather_deleted_polls_and_manual_posts.sql:65-67
15. "Post one now" uses the same path without the hour claim. app/admin/would-you-rather/actions.ts:126-154
16. Closed polls are read back, claimed once, counted by voter where the bot can read voters and by total otherwise, and the trade's Discord totals are recomputed. lib/would-you-rather/discord.ts:627-836 and 1110-1143, lib/discord-poll-voters.ts:56-127, supabase/migrations/0231_would_you_rather_discord_voters.sql:72-107

Webhooks and membership

17. Webhook addresses are added, changed, switched off and deleted by admins only, and are stored in a table only the server can read. app/admin/system/actions.ts:19-97, supabase/migrations/0081_discord_webhooks.sql:36-41
18. The floating invite asks whether the signed-in reader is already in the Discord. The Discord id comes from the session, never from the request, and only true or false is returned. components/discord-cta.tsx:88-108, app/api/discord/membership/route.ts:20-27, lib/discord-membership.ts:76-142
19. There is no membership role change anywhere in the files read. The bot token is used only to read membership, server figures and poll voters. Nothing on this path grants or removes a Discord role.

What held up: every admin action checks the admin flag itself, both cron routes fail closed without the secret, every table on this path is server only, no user or @everyone ping is possible from these two features, and the claim-before-send order plus the unique key stop two overlapping runs from posting the same transaction, preview slot, recap or scheduled poll hour twice.

## Manual test steps

These touch the live site. Use a private test channel and a league you own.

1. Open /admin/system/webhooks and add a webhook for a private test channel. Writes one webhook row. Sends nothing.
2. Open /admin/league-relay, choose Preview on a league for each message type and read the text. Writes no ledger row and sends nothing.
3. Add a league you own. Writes a community league row and does a full Sleeper sync. Sends nothing by itself.
4. Point Trades at the test channel, turn it on, turn the relay on and save. Writes the settings row. From this point the 15 minute job posts real trades from every active nominated league to that channel.
5. Press Run now twice. The first run posts anything new, the second must post nothing. Writes ledger rows and may send messages. A poll arrives as a second message.
6. To check WF13-WF-01 without posting: compare, for a few recent completed waivers and trades, Sleeper's "created" and "status_updated" values in the stored raw transaction. A read-only look, writes nothing.
7. To check WF13-WF-06: point a message type at a webhook you have deleted inside Discord, then cause one new transaction in the test league. Sends nothing, writes a Failed ledger row. See whether Recent messages tells you why it failed.
8. At /admin/would-you-rather press Post one now with the test channel selected. Sends one poll and writes one poll row. Vote, wait for it to close, and check the count after the next hourly run.
9. Sign in with Discord linked, as a member and as a non-member, and see whether the floating invite shows. Reads only. A new join can take up to 24 hours to be noticed, which is an approved setting.
10. Afterward, turn the relay off, restore the original channels and remove the test league.

## Findings

### WF13-WF-01
- Category: Write flow
- Severity: High
- Title: Trades and waiver claims that took a while to go through may never be posted
- What is wrong: The relay decides whether a move is recent by when it was created on Sleeper, not by when it went through. A trade offer accepted two days later, or a waiver claim placed on Sunday and processed on Wednesday, already looks older than the 24 hour limit when it completes. It is then passed over with no message and no record. The same time is used to group a waiver run, so claims processed together may not be grouped into one digest.
- Location: lib/league-relay/relay.ts:414-431; lib/league-pulse.ts:2090; lib/league-relay/default-settings.ts:180; lib/league-relay/waiver-run.ts:23-26 and 139; lib/sleeper.ts:219-220
- Evidence: The stored time is `created_at_sleeper: t.created ? new Date(t.created).toISOString() : null`. The query then requires `.eq("status", "complete").gt("created_at_sleeper", floor)`. Sleeper also supplies `status_updated`, which is declared in the type and used nowhere in lib, app or scripts.
- How checked: code trace only
- Proposed fix: First compare the two times on stored raw transactions (they are kept in the metadata column). If they differ as expected, use status_updated (falling back to created) for the relay's cutoff, ordering, retry window and run grouping.
- What the fix could break: Older moves edited later by Sleeper could look new, but the ledger key still stops a second post. Moves skipped before the fix and finished in the last 24 hours would post once on the first run. Leave created_at_sleeper itself alone, because trade grading and other pages read it.
- Needs database change: no, if the time is read from the stored raw object; yes, if a new indexed column is preferred
- Effort: medium
- Confidence: medium, because the code path is certain but that Sleeper's created time is the offer or claim time comes from general knowledge of its API and was not checked against stored rows

### WF13-WF-02
- Category: Write flow
- Severity: Medium
- Title: After 50 moves in the time window, newer moves in a league stop being seen
- What is wrong: Each run reads only the 50 oldest moves inside the time window, and only then removes the ones already handled. Once 50 handled moves are inside the window, every newer trade and claim is invisible until the old ones age out. The window is 24 hours by default and can be set up to 7 days, where 50 moves is easy to reach. Newer moves are delayed, and some can age out without ever being posted.
- Location: lib/league-relay/relay.ts:419-450; lib/league-relay/default-settings.ts:218
- Evidence: `.order("created_at_sleeper", { ascending: true })` then `.limit(50)`, and the handled keys are filtered from that result afterward at lines 447-449.
- How checked: code trace only
- Proposed fix: Page through the whole window with a stable order, look up the handled keys in chunks, then filter. The per-run message budget already limits how much is posted.
- What the fix could break: A very busy league would read more rows per run. A digest could grow, which makes WF13-WF-08 more likely.
- Needs database change: no
- Effort: small
- Confidence: high, the limit is plainly applied before the filter; how often a league passes 50 was not measured

### WF13-WF-03
- Category: States and resilience
- Severity: Medium
- Title: A failed database read is treated as "nothing to say", and the message is lost for good
- What is wrong: Several reads ignore their error and carry on with an empty answer. If the roster read fails for a moment, every trade in that run is recorded as "There was nothing worth writing about this one" and is never tried again. The retry that exists for failed reads does not notice, because no error is raised. That retry also covers trades only, so a failed read during a waiver, preview or recap closes that message as failed.
- Location: lib/league-relay/load.ts:97-106, 171-175 and 218-224; lib/league-relay/relay.ts:419, 441, 478, 677 and 1033; lib/league-relay/post.ts:173-197
- Evidence: loadRelayTeams reads `const [{ data: rosters }, { data: users }] = await Promise.all([` with no error check. An empty map reaches `if (!teamA || !teamB) return null;`, and a null writeup becomes `fail("skipped", ...)`, a ledger row that blocks later runs.
- How checked: code trace only
- Proposed fix: Throw on a read error in these loaders and in the four ledger and transaction reads in relay.ts. A league whose facts cannot be read is then skipped before any claim is taken, and the next run tries again. Allow the failed-read retry for waivers, previews and recaps as well.
- What the fix could break: A league with a lasting read problem would show errors on every run where it now goes quiet. Retrying previews and recaps must stay inside their own time window.
- Needs database change: no
- Effort: small
- Confidence: high, each unchecked error is visible in the code

### WF13-WF-04
- Category: Write flow
- Severity: Medium
- Title: Waiver claims are marked as covered by a digest that never went out
- What is wrong: When a busy waiver run is posted as one digest, every claim in it is then marked as covered without looking at what happened to the digest. If the digest could not even be claimed, or its send permission could not be written because of a brief database problem, nothing was sent and the digest itself could have been tried again. By then all its claims are marked handled, so the whole run is lost.
- Location: lib/league-relay/relay.ts:529-563; lib/league-relay/post.ts:158-163, 234-237 and 304-307
- Evidence: The result of claimAndSend is only pushed to a list, then `await markCoveredByDigest(admin, p.league.id, rows, digestKey);` runs every time. A failed claim insert returns "error" with no ledger row, and a failed lease write returns "duplicate" while the row is later released for a retry that can no longer find any moves.
- How checked: code trace only
- Proposed fix: Mark the claims as covered only when a digest row exists in a finished state (posted, or a failure that is meant to be final) or was already there from an earlier run. Skip the marking when the claim itself failed or the lease was lost.
- What the fix could break: If the condition is too narrow, a digest that did post could be followed by single reviews of the same claims. The digest key check at relay.ts:473-483 must keep doing its job on the next run.
- Needs database change: no
- Effort: small
- Confidence: high, the marking is unconditional; the trigger is a brief database failure, so it should be rare

### WF13-WF-05
- Category: Write flow
- Severity: Medium
- Title: One refusal from Discord loses a message permanently, even when Discord only asked us to wait
- What is wrong: If Discord answers "slow down" or has a short outage, the trade, preview or recap is marked failed and never tried again. Keeping a failed row is a deliberate choice to avoid double posts and hammering Discord. But a "slow down" answer means nothing was posted and says exactly how long to wait, and that wait time is ignored. One run can send up to 10 transaction messages and their polls back to back to one channel, which makes this answer more likely.
- Location: lib/league-relay/post.ts:239-252; lib/discord.ts:247-258 and 281-288; lib/league-relay/default-settings.ts:219
- Evidence: `if (!sent.ok) return fail("error", sent.error);` uses neither status nor retryAfterMs, although postWebhookMessage returns both. The failed row then blocks the key at relay.ts:445-449.
- How checked: code trace only
- Proposed fix: On status 429 only, wait once if the requested time is a few seconds, otherwise release the claim (clearing its lease and payload) so the next run retries inside the age window. Do the same for the poll message. Leave timeouts and other errors as they are, because those may have been delivered.
- What the fix could break: A retry on anything other than 429 could post twice, so the condition must stay narrow. A wait uses part of the run's time budget.
- Needs database change: no
- Effort: small
- Confidence: high, the code ignores the wait time; whether this has happened in practice was not checked

### WF13-WF-06
- Category: States and resilience
- Severity: Medium
- Title: The admin log hides why a message failed, and offers no way to retry it
- What is wrong: The page says the reason is shown next to a failed message. For any message that reached the sending step, the page shows its headline and never the reason. The note that a poll failed to post after its writeup is hidden the same way. The stored instruction says to delete the row to retry, but the page has no control for that, so the only way is to edit the database by hand.
- Location: app/admin/league-relay/page.tsx:143-148 and 198-200; lib/league-relay/post.ts:229-241, 251 and 365
- Evidence: The cell renders `{payload?.title ?? post.error ?? "No message was built."}`, and the payload with its title is always written before the send, so the error is never reached.
- How checked: code trace only
- Proposed fix: Show the title and, when there is one, the error under it. Add an admin-only "Allow retry" button for failed rows that deletes the row, with a warning when the outcome was a timeout that may have been delivered.
- What the fix could break: Showing the text is safe. A retry button can cause a double post if the first message did arrive, so the warning matters. Retrying one claim from a digest would post it as a single review.
- Needs database change: no
- Effort: small
- Confidence: high, the order of the fallback is explicit

### WF13-WF-07
- Category: States and resilience
- Severity: Medium
- Title: Failed Discord runs are recorded as successful and nobody is emailed
- What is wrong: Both jobs catch their own failures and return a summary. The shared job recorder only raises an alarm when a run throws or lists its failed steps, and neither job does that. A deleted webhook or a day of failed league syncs therefore shows as success in the job history and sends no alert email.
- Location: app/api/cron/league-relay/route.ts:53-70; lib/league-relay/relay.ts:156-177; app/api/cron/would-you-rather-discord/route.ts:54-74; lib/cron-runs.ts:492-497 and 665-677
- Evidence: failedStepsOf reads only `result.failedSteps`. The relay returns ok and errors, and the poll job returns post.status and ingest.errors. Neither route adds failedSteps, so the run is finalized as "success".
- How checked: code trace only
- Proposed fix: Return failedSteps from both routes. For the relay, list a failed league read and each failed league or message. For the poll job, list a post with status "error" and any ingestion errors.
- What the fix could break: More alert emails during a Sleeper outage, because the relay runs every 15 minutes. Check the alert's own limit, and consider alerting only when every league failed.
- Needs database change: no
- Effort: small
- Confidence: high, the only field the recorder checks is absent from both results

### WF13-WF-08
- Category: Write flow
- Severity: Low
- Title: The busiest waiver runs can be too long for Discord and are then not posted at all
- What is wrong: A digest lists every move, and Discord limits that text to 4096 characters. When the list is longer the whole message is refused, and every move in it is still marked as covered. The bigger the waiver day, the more likely the league hears nothing. Refusing rather than cutting the list short is deliberate, but losing the run is the result.
- Location: lib/league-relay/waiver-writeup.ts:627-632 and 795-801; lib/league-relay/limits.ts:106-119; lib/league-relay/post.ts:205-207; lib/league-relay/relay.ts:558-563
- Evidence: The intro and the list both have priority 0, compose returns null when only priority 0 sections remain and they overflow, and the send then stops with "The writeup could not be fitted inside Discord's limits."
- How checked: code trace only
- Proposed fix: Split a long list into numbered parts, each a complete message with its own ledger key. Nothing is cut and nothing is lost.
- What the fix could break: A part that fails while another succeeds leaves half a digest in the channel, so each part needs its own key and the keys must stay stable between runs.
- Needs database change: no
- Effort: medium
- Confidence: high on the behavior; my estimate that it takes roughly 25 to 30 moves in one run is arithmetic, not a measurement

### WF13-WF-09
- Category: Write flow
- Severity: Medium
- Title: A newly added league can have old games recapped in Discord
- What is wrong: Adding a league promises that nothing already in its history will be posted. That promise is kept for trades and waivers but not for recaps. Recaps cover the last finished regular season week whatever its date, so a league added during the fantasy playoffs would have weeks-old games written up on the next recap day. Switching recaps on late does the same for every league already added.
- Location: lib/league-relay/relay.ts:1005-1015 and 1027-1046; app/admin/league-relay/actions.ts:177-182; app/admin/league-relay/community-league-manager.tsx:274-276
- Evidence: The week is chosen by `p.board.weeks.filter((w) => w.isFinal && !w.isPlayoffWeek)` and the last entry is taken. watermarkAt is never read in relayRecaps, and only the ledger prevents a recap.
- How checked: code trace only
- Proposed fix: Recap a week only if it is the week that just ended (the current week minus one), and only if it ended after the league's cutoff time.
- What the fix could break: Sleeper moves to the next week at its own pace on Tuesday, which the comment at relay.ts:1009-1012 warns about. Compare against the end date of the NFL week rather than the live week number alone, or real recaps could be missed.
- Needs database change: no
- Effort: small
- Confidence: high, no date or cutoff check exists on this path

### WF13-WF-10
- Category: Write flow
- Severity: Medium
- Title: A poll that did reach Discord can be treated as never sent, so its votes are lost and the trade is posted again
- What is wrong: If Discord accepts a poll but the reply times out, or the save right after it fails, the site has no message id. The trade is not marked as posted, so it can be picked again at a later hour. When the first poll closes it is filed as "never landed" and its real votes are never counted. The save result is not checked, so the post is still reported as successful.
- Location: lib/would-you-rather/discord.ts:467-502, 553-571 and 680-694; lib/discord.ts:305-312
- Evidence: On any failure, including status 0 for a timeout, only the poll row is updated and discord_posted_at stays empty. The picker takes trades where `.is("discord_posted_at", null)`. The two success updates run in a Promise.all whose errors are not read.
- How checked: code trace only
- Proposed fix: Treat status 0 as "may have been delivered": mark the trade as posted and set its identity gap flag, so it is not sent again. Check the error on both success updates and retry them once, then log and report it.
- What the fix could break: A trade whose send truly failed on a network error would be held out of the Discord pool. That is a small cost next to a duplicate poll.
- Needs database change: no
- Effort: small
- Confidence: high on the code path; medium on how often it happens, since it needs a timeout or a failed write

### WF13-WF-11
- Category: Write flow
- Severity: Low
- Title: Discord votes can be missing from a trade's total if counting is interrupted
- What is wrong: A closed poll is marked as counted before its votes are added to the trade. If the job stops in between, or the final add-up fails, the poll is never looked at again and the public total stays wrong. The code comment says the next add-up repairs it, but that only happens if the same trade is polled again. An interrupted poll also misses the flag that stops a repeat voter being counted twice.
- Location: lib/would-you-rather/discord.ts:783-829 and 1137-1142
- Evidence: closeOutPoll sets results_ingested_at first, the sweep only reads polls where it is null (line 650), and a recompute error is caught with "the next recompute for this trade rebuilds the tally from scratch". The final update to the trade does not check its error at all.
- How checked: code trace only
- Proposed fix: Check the error on the tally update. At the start of each run, recompute the totals of trades with a poll counted in the last day or so, which is safe because the total is rebuilt and never added to. Flag any of those polls whose voters are unresolved.
- What the fix could break: Little. It adds a few reads an hour.
- Needs database change: no
- Effort: small
- Confidence: high, the order of the steps is explicit; it needs a crash or a failed write to show

### WF13-WF-12
- Category: Write flow
- Severity: Low
- Title: Picking up a player the site does not know is announced as a cut
- What is wrong: When a claimed player is missing from the site's player list, he is silently left out of the message. If the same move dropped somebody, the post says the team released a player and got nothing back. That is a false statement about a real manager, posted in their own channel. If nobody was dropped, the move is skipped for good.
- Location: lib/league-relay/relay.ts:856-861 and 888-894; lib/league-relay/waiver-writeup.ts:414-416 and 438-439; lib/league-relay/load.ts:218-232
- Evidence: Unknown ids are removed with `.filter((x): x is WaiverPlayer => Boolean(x))`, and the writer then decides `const isCut = input.added.length === 0;`. The original number of added players is never compared.
- How checked: code trace only
- Proposed fix: If any added or dropped id cannot be matched to a player, do not build a single review, and record the reason. In a digest, name the player from Sleeper's own data if available, or say "a player we do not have on file".
- What the fix could break: A few moves that now post, wrongly, would be skipped or worded differently.
- Needs database change: no
- Effort: small
- Confidence: medium, the wrong wording is certain when a player is missing, but how often a claimed player is missing was not checked

### WF13-WF-13
- Category: States and resilience
- Severity: Low
- Title: A league shows as synced even when its transactions could not be fetched
- What is wrong: After refreshing a league, the relay marks it as synced and clears any earlier error without knowing whether the transactions arrived. If that part fails, no moves are posted, and the admin page says everything is fine.
- Location: lib/league-relay/relay.ts:262-274; lib/league-pulse.ts:1183-1202 and 1295-1301
- Evidence: captureLeagueRawData returns `transactions: "ok" | "failed"`, its result is not used at the call in the derived pass, and relay.ts then writes `sync_status: "ok", sync_detail: null` every time.
- How checked: code trace only
- Proposed fix: Pass the transactions result back from the derived pass and store an error status with a plain reason when it failed. The next run already tries again.
- What the fix could break: The derived pass is shared with league pages, so adding a return value must not change what those callers do.
- Needs database change: no
- Effort: small
- Confidence: medium, the ignored result is certain, but the inside of captureLeagueRawData was read only in part

### WF13-WF-14
- Category: States and resilience
- Severity: Low
- Title: "Run now" on a paused league says it ran, when it did nothing
- What is wrong: The Run now button stays available on a paused league. The run only looks at active leagues, so it finds none and reports "Ran: 0 posted, 0 skipped, 0 failed" with no explanation. An admin testing a league could take that as "nothing new" and not see that the league is paused.
- Location: app/admin/league-relay/community-league-manager.tsx:314-332; lib/league-relay/relay.ts:146-161
- Evidence: The query has `.eq("is_active", true)` and the league filter is added on top, so a paused league returns no rows and adds no note. The button is disabled only by `disabled={busy}`.
- How checked: code trace only
- Proposed fix: In runLeagueRelay, when a league id was given and no row matched, add the note "That league is paused or not nominated." Return it as an error in runRelayNowAction.
- What the fix could break: Nothing expected.
- Needs database change: no
- Effort: small
- Confidence: high, both halves are visible in the code

### WF13-WF-15
- Category: States and resilience
- Severity: Low
- Title: A webhook address with extra text on the end is accepted and then breaks poll counting
- What is wrong: The admin form checks only how the address starts. An address copied with a thread setting on the end (a question mark and a thread id) is accepted. The site then adds its own question mark, which makes the request malformed: Discord may not return the message id, and without it a poll's votes can never be read back.
- Location: app/admin/system/actions.ts:12-17; lib/discord.ts:274 and 412-413; lib/league-relay/post.ts:60; lib/would-you-rather/discord.ts:257 and 680-694
- Evidence: The pattern ends at `/api/webhooks\//` with no check on the rest, and the send builds the address as `${webhookUrl}?wait=true`.
- How checked: code trace only
- Proposed fix: Require the full shape, a numeric id and a token with nothing after them, when saving and before sending. If thread posting is wanted, store the thread id separately and build the address with a URL builder.
- What the fix could break: A stored address with a trailing slash or thread setting would be refused until it is re-entered. Check the stored addresses for that shape first, without printing them.
- Needs database change: no
- Effort: small
- Confidence: medium, the weak check is certain, but Discord's exact answer to the malformed address was not tested
