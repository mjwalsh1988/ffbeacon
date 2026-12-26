Build report: batch M-Z12-4-1 (issues 318, 77, 75, 161, 317, 76, 316)

No database step, no dashboard step, no new migration. Nothing sent to Discord
or X, no paid API call, no script run against data. Not checked in a browser or
with a screen reader.

318 (guide panel download failure): built
- components/signal-guide/signal-guide-mount.tsx, new
  components/signal-guide/guide-error-boundary.tsx.
- React.lazy replaces next/dynamic so each retry makes a new lazy component.
- A panel only warmed by hover or focus fails silently and is retried on the
  next sign of intent. A failed open shows a message by the Guide button. Focus
  stays on that button. "Try again" moves focus to it first, so the panel gives
  focus back to a control that still exists.
- app/layout.tsx did not need a change.
- New text: "The guide could not load." and the button "Try again".

77 (database error shown as page not found): partly fixed earlier, rest built
- Already fixed by 2ba18b5f: readArticle throws (lib/beacon-brief-feed.ts) and
  lookupLegacyArticleRedirect throws (lib/relays/legacy-redirect.ts). That
  commit also settled the build question: a deploy build fails if the database
  is down. Unchanged here.
- Built: resolveCategory, resolvePlayer and resolveTeam throw on a failed read,
  so the answer is not memoised. A slug with a NUL is "no player" with no read.
  loadRelatedArticles catches the category error, so the article still shows.

75 (story whose Relay failed cannot be retried): built
- lib/beacon-brief/curate.ts (retryRelayWrite), failed-task-resolution.ts,
  held.ts (two helpers exported), app/admin/beacon-brief/actions.ts,
  components/admin/beacon-brief/moderation-manager.tsx.
- Checked first: writeRelay returns the existing row for a post and queues
  nothing for it. So a retry on an existing Relay links its players and teams
  and queues the missing card itself.
- A card follows the 24 hour rule. A follow-up joins the story card only inside
  the coalesce window (treated as a model match).
- New admin text:
  "Write the Relay"
  "This post was saved but its Relay was not written, so it is not on the site.
  Retry writes it from the saved post. Skip leaves it unpublished and removes it
  from this list."
  "Relay written."
  "The Relay is on the site. No Discord card will be sent, because the post is
  more than 24 hours old."
  "The Relay was written hidden, so it is not on the site. It is in the Relays
  manager."
  "The Relay is on the site, but its Discord card could not be queued. The next
  runs will try again."
  "The Relay is on the site, but its Discord card could not be queued, so it
  will not be sent."
  "The post could not be read: <reason>"
  "The post for this item no longer exists. Skip the item."
  "This post is being processed. Try again in 10 minutes."
  "This post is no longer waiting for its Relay. Skip the item."
  "The stored sort result for this post is missing, so its Relay cannot be
  written."
  "The post could not be taken for a retry. Try again."
  "The Relay could not be written: <reason>"

161 (forced post stranded): already fixed by d45ca523, no change
- forcePushFilteredPost claims the post as 'processing', writes the Relay in a
  try block and restores 'filtered' when no Relay was written. Test:
  lib/beacon-brief/held.test.ts "goes back to the Filtered queue when the Relay
  cannot be written".

317 (reporter correction dropped): built
- lib/beacon-brief/curate.ts.
- A failed AI request already throws and the edit is held (existing test "holds
  a native edit of a story while the service is down").
- Built: an unusable answer, no Relay in the answer, or a refused update opens
  one Moderation item (job type relay_correction). The edited text is saved on
  the post in all three cases, so a correction in the Relays manager is checked
  against it. If the item cannot be saved the edit is not recorded and is tried
  again. A retracted Relay is skipped with no AI call.
- The item has no Retry, only a link and "Mark as checked".
- From review-M-Z12-6-1-third low finding 2: the updateRelayText warning is now
  in the log line, at warn level.
- New admin text:
  "Check a Relay against an edited post"
  "The reporter edited this post and its Relay was not updated to match. Compare
  the edited post with the Relay, correct the Relay if needed, then mark this
  item as checked."
  "Open the Relays manager", "Mark as checked", "Marked as checked.", "Flagged"
  "Relay "<headline>" was not updated: <reason>"

76 (deletion approved while the story stays public): built
- lib/beacon-brief/deletion.ts. Every read and write is checked and throws, so
  the item stays pending. An already retracted Relay counts as done. The post is
  marked deleted after the retraction, not before it.
- New admin text, each followed by ": <reason>. The item is still open, so
  approve it again.":
  "The item could not be read", "The article could not be unpublished",
  "The Relay could not be retracted", "The post could not be marked as
  deleted", "The item could not be closed"

316 (Discord posts skipped on a failed read): built
- lib/beacon-brief/worker.ts, curate.ts, lib/relays/write.ts
  (loadRelayForIngestion throws), lib/relays/threads.ts (loadCardUpdates
  throws, pendingDiscordPost has a strict option used by the worker).
- Post, Relay, webhook, edition, edition article, card update and article reads
  retry the job. A failed edition stamp no longer reads as "another run got
  there first". A failed job claim, source list or category list fails the run.

Tests
- New: lib/beacon-brief-feed.test.ts,
  components/signal-guide/signal-guide-mount.test.tsx. Added to
  lib/beacon-brief/held.test.ts and discord-send.test.ts.
- lib/beacon-brief, lib/relays, lib/sitemap, lib/lost-connection,
  components/signal-guide, the feed test: 694 passed. Brief and admin brief
  tests: 43 passed.
- eslint on my files: clean. tsc: the only errors left are in other builders'
  files (lib/calculate-projection-accuracy.test.ts; an earlier run also showed
  app/tools/who-should-i-start/page.tsx).
- The guide test throws from the panel's render. A rejected chunk download
  reaches the same boundary but was not run.

Skipped: nothing. No lib/brief-desk file was needed.

Noticed, not fixed
- deletion.ts: rejectDeletion ignores its write error, and
  openDeletionModeration ignores a failed insert while the batch is still
  stamped as checked.
- failed-task-resolution.ts: skipFailedTask and the final close ignore write
  errors.
- beacon-brief-feed.ts: loadFeed, loadSidebar, articleIdsForPlayer and
  articleIdsForTeam still show a failed read as empty.
- failOrRetry ignores a failed moderation insert (worker.ts).
- From the earlier review, low 3: a failed edit does not refresh a card that
  shows the Relay as an update.

## Review fixes (review-M-Z12-4-1.md: 3 medium, 5 low)

M1 (#75 cards for old posts)
- reclaimStaleClaims (held.ts) queues a card with no age limit only for a claim
  marked held_back (in filter_detail). Anything else over 24 hours old is
  finished with no card and a log line.
- The mark is set by the held-post release and by a force push of a post with no
  Relay. A Retry claim drops it. Rows claimed before the deploy have no mark, so
  they follow the 24 hour rule.
- A post with an unfinished relay_write item goes back to 'error', not to held.
- retryRelayWrite reads the error of its last status update, and does not say
  "no card" while a discord_post job is already waiting.
- Held-post release and force push: no change to what they send. Both already
  card a never-public post at any age and queue nothing for an existing Relay.
  Only the mark was added, so a later run does the same. Tests cover each.
- One case to know: a held post whose Relay write failed, then retried from
  Moderation, follows the 24 hour rule.

M2 (#76): an already retracted Relay has its card change queued again and a
missing Brief correction item opened (repeatRetractionFollowUps in
lib/relays/write.ts). If either fails, the item stays open.

M3 (#317): an edit first seen past the age limit saves the edited post and opens
one correction item, with no AI call. Failed reads in the earlier-version lookup
now throw.

Low: 4 Moderation is read before the classify call. 5 the slug collision path
retries the job when the article read fails (worker.ts). 6 Try again keeps the
requested guide entry. 7 no "Failed task:" prefix on a correction item. 8 tests
in the new lib/beacon-brief/relay-card-age.test.ts (real curate, held and Relay
write code), discord-send.test.ts and the guide test. The slug collision path
has no test.

New or changed admin sentences
- "Its Discord card is already queued." (now also after Retry)
- "The Relay was written, but the post could not be marked finished. Press Retry
  again."
- "The Relay is retracted, but not everything was saved: <reason>. The item is
  still open, so approve it again." (reason: "the Discord card change could not
  be queued", or the database message)
- "Check a Relay against an edited post" (title, was "Failed task: Check a Relay
  against an edited post")
- "Relay "<headline>" was not updated: the edit was first seen after the age
  limit"

Checks: 753 tests passed in 44 files, tsc clean, eslint clean on these folders.

## Second review fixes

1. held_back mark: reclaim honors it only while the Relay (relays.created_at) is under 24 hours old, and clears filter_detail when it finishes the post. A card queued by reclaim carries public_since, so time waited in the queue counts from when the Relay was written.
2. Worker age check, just before the send, after the already-sent guards: a card job more than 24 hours past public_since (or past when the job was queued) is not sent. The job closes and a Moderation item with Send again is opened. Only Send again marks a job any_age. A held release, force push or hand publish of a never public report queues the job at the moment it becomes public, so it sends whatever the post's age; if that job then waits or is retried after 24 hours, it is held back. The same check covers the new card sent in place of an edit to an old card. The Brief's own post is not checked.
3. Edited post with a refused character: the edit is saved cleaned on the earlier row; any other data refusal is now a SaveError, so the fallback runs.
4. A second deletion approval repeats the card record check and returns the same warning.

Admin sentences, new:

- "This post has been public for more than a day, so no card was sent. Use Send again to send it anyway."
- Item title: "Discord card not sent"
- "Send again posts the card to Discord now. Skip leaves it unsent and removes it from this list."
- "the unsent card could not be put in Moderation: <database message>" (job error)

Admin wording reused on the new item: button "Send again", "Skip / Ignore", date label "Flagged", status "Message queued to send again."

Existing sentences now also shown on a second deletion approval:

- "The site has no record of this card's Discord message, so it cannot change the card. If the card is in the channel, edit or delete it there."
- "The Discord card could not be checked. Look at the channel, and edit or delete the card if it still shows this report."

Checks: vitest 44 files, 763 tests passed; typecheck clean; eslint clean on lib/beacon-brief, lib/relays/write.ts, lib/relays/threads.ts and the moderation manager. Not checked in a browser or with a screen reader. Nothing sent, no paid API, no data written.

## Third check fixes

1. A republished Relay's card job (queueFirstCard unless never public, and republishAttachedRelay always) carries public_since set to source_posted_at, so a delay or Retry past 24 hours from the post holds it back. A report held and never public still counts from the job. This replaces the "queues the job at the moment it becomes public" wording above for republishes. A hidden follow-up is never attached to another card, so the attached route has no never public case.
2. A follow-up posted on its own after its story card is gone is aged from the Relay's created_at.
3. closeOldCard does not open a second pending item for the same post.
4. Send again with Discord off keeps the item open. New admin sentence: "Discord posting is off, so nothing was sent. Turn it on, then press Send again."
5. The comment in retryRelayWrite is corrected.

Checks: vitest 44 files, 771 tests passed; typecheck clean; eslint clean on lib/beacon-brief, lib/relays/write.ts and lib/relays/threads.ts. Not checked in a browser or with a screen reader. Nothing sent, no data written.
