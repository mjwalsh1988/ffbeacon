Review L-WF12-1 (Beacon Brief admin and the Brief desk)

Verdict: pass with fixes. 1 medium, 1 low. Migration 0449 is safe to apply as written.

Findings

1. Medium. lib/brief-desk/discord-post.ts:52-72 and lib/brief-desk/publish.ts:221-228 (#1340).
   Both check only bd_discord_briefs_enabled. The worker also obeys the Beacon Brief's main
   Discord switch, bb_discord_enabled (lib/beacon-brief/worker.ts, postBriefDiscord): when it
   is off, the job is logged as "shadow mode", closed as done, and nothing is sent.
   Failure case: main switch off, edition switch on. The owner presses "Post to Discord" and
   reads "Done. The Discord post is queued." The job is then dropped with no moderation item.
   Approval has the same result. This is the false message #1340 is about. The builder listed
   it under "Noticed, not fixed".
   Today both switches are on in production, so it is not happening now.
   Fix: in queueEditionDiscordPost, also read loadBeaconBriefSettings(admin, { strict: true })
   and refuse when discordEnabled is false, as sendAgain already does
   (lib/beacon-brief/failed-task-resolution.ts:107). In approveEdition, count discordOn only
   when both switches are on. In editions/[id]/page.tsx, pass discordDefault as both switches,
   and make the "off in Settings" wording true for either one, since they are on two settings
   pages. Add a test for the main switch off in both paths.

2. Low. components/admin/beacon-brief/moderation-manager.tsx, DeletionRow (#1157). Some
   sentences are false in the branches that show them, compared with approveDeletion
   (lib/beacon-brief/deletion.ts:311-379):
   a. The Relay read failed (relayUnread): the row says the Relay could not be read, but the
      confirm box says "This marks the post as deleted." Approving retracts the Relay if there
      is one. The reject button likewise says "keep post".
   b. The item has an article and a Relay: the text names only the article, and the Relay is
      not shown. Approving also retracts the Relay.
   c. The item has neither: the text says approving marks the post as deleted. It also queues
      a patch that marks the post's older Discord card as retracted.
   Fix: for a, disable Approve until a reload, or have the confirm say that a Relay for this
   post, if there is one, is retracted too. For b, show the Relay and name both. For c, add
   that its Discord message, if it has one, is marked as retracted.

Confirmed from the code
- #1343: the account id and bookmark clear only on a real handle change, ignoring case. A
  failed or empty read saves nothing. Keeping the bookmark keeps since_id on the next poll
  (ingest-x.ts:299), so a label edit causes no repeat download from X. A new handle behaves as
  it did before.
- #1341: only an article with status published blocks approval. An edition taken down becomes
  archived, so its replacement can be approved. Redos are drafts and are not counted. The match
  is on period_end, the same rule loadPeriodEditions uses. updateArticleContent refuses a
  Brief, so a taken-down edition cannot be republished around the check. No two editions share
  a period_end in production. Two approvals at the same instant could still both pass; the
  brief rules out a database change, and the report says so.
- #1340: a second post is stopped three ways: the posted stamp, the pending or processing job
  check, and the worker's conditional stamp before the send. Two presses at once can queue two
  jobs, but only one sends. A send Discord did not confirm keeps the stamp, so the button stays
  hidden. Every published edition is already stamped, so the button shows on none today.
- #1119: brief_editions has row level security on, one policy (service role) and no anon or
  authenticated grants. No view reads it. The public loader names its columns and does not
  select the new one. articles is readable by anyone when published, which confirms the leak.
- 0449: 3 published articles hold the key, each with one edition row, matching the recorded
  count. The column is not there yet. A second run changes nothing: the copy fills only empty
  rows, and the key is removed only where a copy exists. No triggers on either table.
- Before 0449, the new code refuses to apply a redo and writes nothing; the other paths do not
  read the column. After 0449 with the old code live, only a redo applied in that gap would
  write the key again, and running the two updates again removes it and keeps the first copy.
- #1342: reject writes only while the edition is in review and stops on zero rows. A failed
  notes save puts the edition back. The edit half was already fixed in edition-pair.ts.
- Every action in both files calls requireAdmin first. Approve, reject, archive, edit, delete,
  take down and a deletion approval all clear the article cache tag.
- The new Discord block has a heading, a described button and a focused status message.

Checks
- vitest, 7 files: 131 passed. eslint on the unit's files: clean.
- tsc: no errors in this unit. Errors in lib/signal-scout/route-helpers.test.ts (148, 149)
  belong to another unit.
- No guard test was changed and no existing test was weakened.

Not checked
- The migration was not run. No Discord message was sent and no X request was made.
- The pages were not opened in a browser.
- The changes in lib/beacon-brief/worker.ts, discord-send.test.ts and relay-card-age.test.ts
  (webhook address check) are not in this build report, so they were not reviewed.
