Review: L-WF13-1 (league relay and its Discord posts)

Verdict: PASS with 2 low findings. No high or medium. All six briefs are met in the main path.

Findings

1. Low. lib/league-relay/relay.ts, relayOneLeague (problems at line 344, final return at line 479). #1158.
   When the transactions could not be fetched, the league row is saved with sync_status "error", but the run's own note still ends "NAME: synced, 0 posted, 0 not." That note is what Run now reads out (app/admin/league-relay/community-league-manager.tsx, "Ran: ... " plus notes) and what the cron run record keeps.
   Failure case: Sleeper does not answer for one transaction week, an admin presses Run now, and the message says "Ran: 0 posted, 0 skipped, 0 failed. My League: synced, 0 posted, 0 not." That is the "nothing new" reading the brief is about. The error line on the page appears separately.
   Fix: add problems.join(" ") to the returned note when there are any. Scores failures get the same benefit. Assert it in relay-sync-failed.test.ts.

2. Low. lib/would-you-rather/discord-ingest.test.ts, repairAdmin. #1345.
   The fake database records only the column name of each filter, and the tests do not check order. These would all still pass: selecting status 'deleted' in place of 'ingested' (wrongly retiring trades), recomputing before the voter rows are deleted (double count), dropping the 10 minute grace, or recomputing a trade whose rows could not be removed. The first two are the exact risks both verifiers named.
   Fix: record filter values, then assert status = 'ingested' and both time bounds, assert the voter row delete comes before the poll and vote reads of the recompute, and add a failed delete case that expects no tally write and one failure.

Confirmed from the code

- #1159: an inactive or unknown league adds NOT_RUN_NOTE and the action returns it as an error. The all-leagues cron run never adds it.
- #1160: the pattern is anchored at both ends, with a fixed https host list (discord.com, discordapp.com, ptb and canary), a numeric id and a token of letters, digits, _ and -. No userinfo, other host, port, path, query or fragment gets through. The code adds ?wait=true and /messages/ID after the check, so they are unaffected. No code adds thread_id. Read-only count today: 4 stored addresses, 4 pass, so nothing goes silent. Callers trim first. In the Brief, a failing address gives "no active Discord webhook configured" on the post and patch paths, before any posted marker is set, so it is a visible failed job and not a lost post.
- #1158: getAllSleeperTransactions throws when any week's request returns null and accepts []. The upsert throws on a write error. The capture then records "transactions" in capture_error. The relay always passes resynced: true, so capture_error is from this pass (a frozen league has none). Only "transactions" counts. A failed check read is an error, not ok. Nothing from the failed fetch is stored or posted; stored moves still go out and the next run fetches again. core.syncFailed still stops the league.
- #1346: single review gives a skipped row with the reason; a failed players read throws in loadWireFacts before any claim and is retried. The digest counts unknown players on both sides, so an unknown pickup is never "drop", and no lineup verdict is given. Read-only check: 794 player references in the community league's wire moves, 0 missing from players, and all 32 team defenses carry a Sleeper id, so the new skip does not hit normal moves.
- #1344: already fixed. digestParts splits the list, the first part keeps the run's key, and moves are marked covered only from a finished row that lists them.
- #1345: bounded to polls with status 'ingested' counted 10 minutes to 26 hours ago (2 today), paged with a stable order. Unresolved polls lose their own voter rows before the recompute, and the recompute rebuilds from scratch, so a repeat gives the same number. A trade whose rows could not be removed is not recomputed. The route limit is 120 seconds, so the 10 minute grace covers a live worker. 'deleted' and 'error' polls are not flagged. The tally write error is now raised. No existing trade changes flag on the first run (0 ingested, unresolved and unflagged polls).
- The relay cron still reads active community_leagues only, keeps its 240 second budget, and this unit adds one indexed read per league. No new Sleeper request; none bypasses lib/sleeper.ts.
- No guard test or allow list changed. New sentences are plain ASCII and true where shown.

Checks: tsc clean. vitest on lib/league-relay and the touched Discord, Brief and webhook tests: 27 files, 430 tests passed.

Observations, no action needed
- The admin preview shows nothing and no note for a single move with an unknown player.
- A digest standout can say "The most valuable player involved was let go" while an unknown player was added in the same run. The same was already true for any player with no stored value.

Not checked
- Discord's live answers to malformed addresses. Browser view of the admin page.
