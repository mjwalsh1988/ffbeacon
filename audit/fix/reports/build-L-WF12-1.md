Build report L-WF12-1 (Beacon Brief admin and the Brief desk)

#1343 source label rename skips posts: built
- app/admin/beacon-brief/actions.ts: updateSource reads the current handle first and clears
  external_account_id and last_cursor only when the handle changes, ignoring case. A failed
  or empty read saves nothing. curate.ts was not changed.
- New sentence: "The current source could not be read, so nothing was saved. Try again."
- Tests: app/admin/beacon-brief/update-source.test.ts.

#1341 two editions for one week: built (partly already fixed)
- Already done: loadPeriodEditions throws on a failed read (lib/brief-desk/bundle.ts:161-168).
- lib/brief-desk/publish.ts: approval refuses when another edition with the same period_end
  is published, or when that cannot be read. Backfill redos are 'draft' articles and are not
  counted. No unique index (the brief says no database change), so two approvals sent at the
  same instant could both pass.
- New sentences: "The other editions for this period could not be checked. Nothing was
  published. Try again." and "Another edition for this period is already published. Nothing
  was published. Reject this draft."

#1157 moderation wording: built
- app/admin/beacon-brief/moderation/page.tsx loads the Relay (headline, slug, status) for
  name-match and deletion items. moderation-manager.tsx shows the headline as a link (public
  Relay page when published, Relays manager otherwise). Article wording only for items with
  an article. The name-match "still being written" line already named the Relay.
- New sentences:
  "Relay: [headline]" and "Relay (hidden): [headline]" / "Relay (retracted): [headline]"
  "Deleted source post"
  "The source post for this Relay appears to have been deleted. Approve to retract the Relay
  and mark its Discord message as retracted, or reject to keep the Relay as is."
  "The source post appears to have been deleted. The Relay for it could not be read. Reload
  the page before you decide."
  "The source post appears to have been deleted, and no Relay or article is linked to it.
  Approve to mark the post as deleted, or reject to leave it as it is."
  "Approve deletion? This retracts the Relay and its Discord message."
  "Approve deletion? This marks the post as deleted."
  "Reject (keep Relay)", "Reject (keep post)", "Kept the Relay.", "Kept the post."

#1340 Discord post: built (partly already fixed)
- Already done: approval returns queued or off, warns when queuing fails, and the checkbox
  says no post will be queued when the setting is off.
- New lib/brief-desk/discord-post.ts, action postBriefEditionToDiscord
  (app/admin/brief-desk/actions.ts), and a Discord block on a published edition
  (edition-review.tsx, editions/[id]/page.tsx). It queues only for a published edition with
  discord_posted_at empty, no pending or processing job, and the edition setting on (the
  server comment in publish.ts says off blocks).
- New sentences:
  "Discord" (heading), "Post to Discord" (button)
  "This edition has not been posted to Discord. The post has an everyone mention and the link."
  "This edition has not been posted to Discord. Discord posting is off in Settings; turn it
  on there to post it."
  "The Discord post for this edition went out [time]. A send that Discord did not confirm is
  listed on the Moderation page."
  "A Discord post for this edition is waiting to be sent."
  "The Discord queue could not be read. Reload the page to try again."
  "Done. The Discord post is queued."
  Errors, each ending "Nothing was queued.": "The edition could not be read.", "Edition not
  found.", "The edition's article could not be read.", "Only a published edition can be
  posted.", "This edition has already been posted.", "The Discord queue could not be read.",
  "A post for this edition is already waiting to be sent.", "The Discord setting could not be
  read.", "Discord posting for editions is off in Settings.", "The Discord post could not be
  queued."

#1119 replaced draft readable by anyone: built, needs the database step
- Read-only check: 3 published articles hold metadata.pre_backfill_payload today, and all 3
  have a brief_editions row.
- supabase/migrations/0449_brief_edition_pre_backfill_payload.sql (unapplied): adds
  brief_editions.pre_backfill_payload, copies the values, removes the key from articles.
- lib/brief-desk/backfill.ts writes the column (keeps the first copy, moves one still on an
  article). lib/database.types.ts has no such column yet, so there are two local casts.
  Regenerate types after the migration.
- New sentence: "Could not read the kept copy of the original edition, so nothing was
  replaced: [error]"

#1342 half-saved edit or reject: built (edit half already fixed)
- Already done: an edit writes the draft first, checks it, and restores it if the article
  write fails (lib/brief-desk/edition-pair.ts).
- publish.ts rejectEdition: the update requires status in_review and stops when no row
  changes. If the notes cannot be saved the edition goes back to in_review. A failed close of
  the review row is a warning, now passed through by rejectBriefEdition.
- New sentences: "This edition is no longer in review; it was approved or rejected by another
  action. Nothing was rejected.", "Your notes could not be saved, so nothing was rejected:
  [error]", "The edition was rejected, but your notes were not saved, so the next draft will
  not see them.", "The review item in Moderation could not be closed."

DATABASE STEP
- Apply 0449 BEFORE the deploy. Record first: 3 articles hold the key (select count(*) from
  articles where metadata ? 'pre_backfill_payload'). Expect 0 after, and 3 rows with
  pre_backfill_payload set. Do not apply a backfill redo between the migration and the
  deploy; if one is, run the two update statements again after the deploy. Without the
  column the new code refuses to apply a redo. Then regenerate types.

Tests and checks
- New: lib/brief-desk/edition-writes.test.ts, app/admin/beacon-brief/update-source.test.ts.
  Added cases: edition-review.test.tsx, moderation-manager.test.tsx. The fake database in
  edit-edition.test.ts and approve-retracted.test.ts now answers the new period list read.
- vitest on the Brief desk and Beacon Brief admin folders plus article-cache-writes: 27
  files, 269 tests; one new test failed on its own fixture, was fixed, and that file passes
  16 of 16.
- eslint on the changed files: clean.
- tsc: no errors in these files. Errors in other builders' files:
  lib/league-relay/post.ts(64), lib/would-you-rather/discord-ingest.test.ts(212, 223).

Skipped: nothing. lib/beacon-brief/worker.ts was not touched.

Noticed, not fixed
- When the Beacon Brief's global Discord switch is off, the worker drops an edition job
  without posting, after the page said it was queued (worker.ts postBriefDiscord).
- archiveEdition updates by id with no status condition.

Review fixes

Finding 1 (both Discord switches)
- lib/brief-desk/discord-post.ts and lib/brief-desk/publish.ts (approveEdition) now need
  bd_discord_briefs_enabled and bb_discord_enabled, both read strictly.
  app/admin/brief-desk/editions/[id]/page.tsx passes discordDefault as both.
- The publish log line now reads "(Discord asked for but a Discord switch is off)".
- Changed sentences (components/admin/brief-desk/edition-review.tsx and discord-post.ts):
  "The Discord post was not queued because Discord posting is switched off. Both Discord
  switches must be on: one in Beacon Brief settings and one in Brief desk settings."
  "(Discord posting is switched off, so no post will be queued. Both Discord switches must be
  on: one in Beacon Brief settings and one in Brief desk settings)"
  "This edition has not been posted to Discord. Discord posting is switched off. Both Discord
  switches must be on: one in Beacon Brief settings and one in Brief desk settings."
  "Discord posting is switched off. Both Discord switches must be on: one in Beacon Brief
  settings and one in Brief desk settings. Nothing was queued."
- Tests: main switch off in both paths (edition-writes.test.ts, approve-retracted.test.ts);
  edition-review.test.tsx updated to the new wording.
- lib/beacon-brief/worker.ts not edited. A switch turned off after a job is queued still
  drops that job.

Finding 2 (deletion wording, components/admin/beacon-brief/moderation-manager.tsx)
- An item with an article and a Relay now shows and names both. Approve stays enabled.
  Every explanation below is preceded by its opening sentence on screen.
- Opening sentences:
  "The source post for this article appears to have been deleted."
  "The source post for this Relay appears to have been deleted."
  "The source post appears to have been deleted."
  "The source post appears to have been deleted, and no Relay or article is linked to it."
- Article and Relay:
  "Approve to unpublish the article, retract the Relay and mark its Discord message, if it has
  one, as retracted, or reject to keep the article and the Relay."
  "Approve deletion? This unpublishes the article, retracts the Relay and marks its Discord
  message, if it has one, as retracted."
  "Reject (keep article and Relay)", "Kept the article and Relay."
- Article, Relay unread:
  "The Relay for it could not be read. Approve to unpublish the article, retract the Relay if
  there is one and mark the Discord message, if there is one, as retracted, or reject to leave
  everything as it is."
  "Approve deletion? This unpublishes the article, retracts the Relay if there is one and
  marks the Discord message, if there is one, as retracted."
  "Reject (keep as is)", "Kept as is."
- Article only:
  "Approve to unpublish the article and mark its Discord message, if it has one, as retracted,
  or reject to keep the article as is."
  "Approve deletion? This unpublishes the article and marks its Discord message, if it has
  one, as retracted."
  "Reject (keep article)", "Kept the article."
- Relay only:
  "Approve to retract the Relay and mark its Discord message, if it has one, as retracted, or
  reject to keep the Relay as is."
  "Approve deletion? This retracts the Relay and marks its Discord message, if it has one, as
  retracted."
  "Reject (keep Relay)", "Kept the Relay."
- Relay unread, no article:
  "The Relay for it could not be read. Approve to retract the Relay if there is one, mark the
  Discord message, if there is one, as retracted and mark the post as deleted, or reject to
  leave everything as it is."
  "Approve deletion? This retracts the Relay if there is one, marks the Discord message, if
  there is one, as retracted and marks the post as deleted."
  "Reject (keep as is)", "Kept as is."
- Neither:
  "Approve to mark the post as deleted and mark its Discord message, if it has one, as
  retracted, or reject to leave it as it is."
  "Approve deletion? This marks the post as deleted and marks its Discord message, if it has
  one, as retracted."
  "Reject (keep post)", "Kept the post."
- Tests: three cases added to moderation-manager.test.tsx.

Checks after the fixes
- vitest on the Brief desk and Beacon Brief admin folders and lib/brief-desk: 23 files, 235
  passed. eslint on the changed files and tsc: clean.
