Build report: L-WF13-1 (league relay and its Discord posts)

#1159 Run now on a paused league: built
- lib/league-relay/relay.ts: NOT_RUN_NOTE is added to the notes when one league was asked for and no active row matched.
- app/admin/league-relay/actions.ts: runRelayNowAction returns it as an error. The button component already shows errors.
- New sentence (admin): "That league is paused or not nominated."
- Test in lib/league-relay/relay-sync-failed.test.ts.

#1160 Webhook address with extra text: built
- Stored address check (read-only, counts only): 4 rows, 4 active, 4 match the full shape, 0 trailing slash, 0 with a query or fragment. Tightening silences nothing.
- New lib/discord-webhook-url.ts (isDiscordWebhookUrl): numeric id, token, nothing after. No /api/vN segment.
- Used on save (app/admin/system/actions.ts) and before sending (lib/league-relay/post.ts, lib/would-you-rather/discord.ts, lib/beacon-brief/worker.ts). The Brief had no send check before; it now trims and checks, and a failing address is treated as no webhook, with a console.error.
- lib/discord.ts unchanged. The Brief's delete path (app/admin/beacon-brief/actions.ts resolveWebhookUrl) unchanged: it only deletes messages.
- New sentence (admin): "Enter the webhook URL exactly as Discord gives it (https://discord.com/api/webhooks/ID/TOKEN), with nothing after the token."
- Tests: lib/discord-webhook-url.test.ts. Fixture URL in discord-send.test.ts and relay-card-age.test.ts changed from example.invalid to a Discord-shaped one.

#1158 League shows synced when transactions failed: built
- lib/league-relay/relay.ts reads leagues.capture_error after the derived pass (verifier's smaller fix). lib/league-pulse.ts untouched. Only "transactions" counts. core.syncFailed was already reported.
- A failed check read is recorded as an error, not as ok. Posting of stored moves continues.
- New sentences (admin sync detail): "The league synced, but its transactions could not be fetched." and "The league synced, but the relay could not check whether its transactions arrived." The scores sentence is unchanged and is appended when both apply.
- Tests in relay-sync-failed.test.ts.

#1346 Unknown player announced as a cut: built
- Single review: relay.ts throws SkipWriteup (new, lib/league-relay/post.ts), so the ledger row is 'skipped' with: "A player in this move is not on file, so no review was written." buildWaiverFor also returns null, so the admin preview shows no review.
- A failed players read already throws before any claim and is retried next run (loadWireFacts); unchanged.
- Digest: lib/league-relay/waiver-writeup.ts counts them. New wording: "a player we do not have on file" or "N players we do not have on file". Such a move gets no lineup verdict.
- Sleeper's transaction data carries no names, so the fallback wording is used.
- Tests in relay-delivery.test.ts.

#1344 Long digest refused: already fixed, nothing changed for it
- lib/league-relay/relay.ts: digestParts (line 872) splits into numbered parts keyed by first move, the first part keeping the run's key; the send loop (line 790) marks moves covered only from a finished row.
- Covered by relay-delivery.test.ts line 349 and neighbors.

#1345 Discord votes missing after an interrupted count: built
- lib/would-you-rather/discord.ts: the tally update's error is checked. New repairRecentTallies runs at the start of each ingest: polls with status 'ingested' counted in the last 26 hours (and more than 10 minutes ago, so a count in progress is left alone) have their trades recomputed. Unresolved ones have their voter rows removed first and their trade flagged. 'deleted' and 'error' polls are excluded. If rows cannot be removed, that trade is not recomputed and the run lists a failure.
- Tests in discord-ingest.test.ts (fixture now answers the repair read separately).

Checks
- vitest (lib/league-relay, lib/would-you-rather/discord*, lib/beacon-brief, lib/discord-webhook-url, app/admin/league-relay): 53 files, 907 tests passed.
- eslint on changed source and test files: clean. discord-send.test.ts and relay-card-age.test.ts (one-line fixture edits) were linted in the first pass, clean.
- tsc: two errors, both in files I did not touch: lib/league-power-pulse.test.ts(1522) and lib/relays/load.ts(345).
- verify:idp-invariant not run: no League Pulse loader or engine changed.

DATABASE STEP: none. DASHBOARD STEP: none.

Noticed, not fixed
- None.

Review fixes
- Finding 1 (lib/league-relay/relay.ts): the league's run note now ends with the transactions and scores problem sentences, so Run now and the cron record say them. Example: "My League: synced, 0 posted, 0 not. The league synced, but its transactions could not be fetched." New test in relay-sync-failed.test.ts (its ./load and league-matchups mocks now return values).
- Finding 2 (lib/would-you-rather/discord-ingest.test.ts): the repair fake records each filter with its value. New tests: status 'ingested' and both time bounds, voter row delete before the recompute reads, and a failed delete (no tally write, one failure). lib/would-you-rather/discord.ts unchanged: no bug found.
