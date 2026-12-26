VERDICT: PASS WITH FIXES. All four issues are fixed. 0 critical, 0 high, 1 medium, 3 low.

Review of batch M-Z12-1-1 (issues 156, 72, 245, 157). Review only, no source file edited.

FINDINGS

1. Medium. The privacy page breaks its own dating rule. app/privacy/page.tsx, lines 26 and 27, against lines 870 to 871.
   The page says "When we do, we will update the "Effective" date at the top of this page." The retention sentence changed here, and commit 10578968 also changed the page on December 26, but the date still says December 25, 2026.
   Failure: after the release a reader sees new text under a date from before it was written.
   Fix: set EFFECTIVE_DATE and EFFECTIVE_DATE_ISO to the day of the release, once, in the release commit. This covers every privacy edit in the push.

2. Low. The archive dialog implies that some other page can put a Brief back. components/admin/beacon-brief/articles-manager.tsx, line 234.
   It says "This page cannot publish it again." No admin page can: approveEdition accepts only in_review (lib/brief-desk/publish.ts line 130). Also, buildBundle blocks only on in_review or published editions (lib/brief-desk/bundle.ts line 837), so archiving the latest week's Brief makes that week due for a new draft. The archived row keeps its slug (unique index), so the new draft needs a different one.
   Failure: the owner archives the current Brief expecting to restore it on the desk, cannot, and a new draft for the week turns up for review.
   Fix: description={`"${article.title}" comes off the public site, and no admin page can put it back. If its week is the latest one, a new draft can be written for review.`}

3. Low. Keyboard focus is lost when an archive fails. components/admin/beacon-brief/articles-manager.tsx, lines 218 to 227 and 236 to 239.
   ConfirmDialog returns focus to the Archive button when it closes, but performArchive starts in the same update, so the button is already disabled and cannot take focus. Success moves focus to the status message. A failure is announced by the alert, but focus is left on the page body. (Read from the code, not tried in a browser.)
   Fix: on the Archive button replace disabled={pending} with aria-disabled={pending}, and start onClick with if (pending) return;. The ss-btn style already covers aria-disabled. The Delete button has the same older problem and can take the same change.

4. Low. The archive flow in the screen has no test. components/admin/beacon-brief/articles-manager.test.tsx.
   The tests check that the button is present, not that it asks first, calls archiveBriefArticle only after confirming, or moves focus to "Brief archived."
   Failure: a later edit could archive on the first press and every test would still pass.
   Fix: add one test that presses Archive this Brief, asserts the action was not called, confirms, then asserts the call and the focused status message. Add one for a failed result.

WHAT WAS CHECKED

#245
- Order: origin, declared size, honeypot, validation, suspended check, network slot, save, team email, address slot, confirmation. The f42542de confirmation limit (salted address key, 3 a day) is not touched by the diff.
- A failed claim or a missing salt answers 503 with the email address offered, and saves nothing. A full limit answers 429. The key is per network, so one busy sender does not block others.
- try_claim_rate_limit is one upsert, so simultaneous requests are counted one by one. Refused requests do not extend the window.
- No ip_hash is written. No code reads that column on this table.
- 32,768 bytes is enough for the longest valid message, even fully escaped. The size check reads the declared length only, as the brief asked.
- Both forms show the server's sentence for 413, 429 and 503.

#72
- The server refuses every Brief in updateArticleContent, whatever its status. The buttons are not the only guard. archiveBriefArticle requires admin, checks the id, and accepts only a published Brief.
- The articles screen is the only caller of updateArticleContent. All 15 live Briefs have an edition row, and the desk edits their words.
- Delete still asks first, in a labeled dialog with a focus trap and Escape. It names what is lost.

#156
- The date is written only when an article goes live with none stored. All 547 articles have a date today.
- The RSS feed and datePublished read published_at, so an edit no longer moves an article. The sitemap and dateModified also read last_updated, which still moves on an edit, as it should.

#157
- lib/chopped/price.ts takes the first band where the fraction is at or above the minimum: 1.0 from 50 percent, 0.45 from 30 up to 50, 0.15 under 30. The guide now says the same.
- The live settings row has no chopped section, so the live tool uses these defaults too.

Checks run
- vitest on the touched areas and suspended-routes: 8 files, 51 tests, all pass.
- eslint on the touched areas: clean.
- tsc: 4 errors, all in app/leagues/[league_id]/game-plan/page.tsx, outside this batch.
- No guard or naming test is changed in the tree.
- Not checked: browser, screen reader, build, real parallel requests.

Migration numbers
- 0421, 0422, 0423 and 0424 each appear once. No clash.

OWNER QUESTIONS

1. Should there be a way to put an archived Brief back?
   Today an archived Brief leaves the public site and no admin page can return it. Its words stay stored.
   Choices: leave it that way with a clear warning, or add a Restore button for Briefs that were approved before.
   Pick: leave it, with the wording in finding 2. Archiving a live Brief should be rare, and a restore can be added when it is needed.

2. Should the privacy page's effective date move?
   Choices: keep December 25, or move it to the release day.
   Pick: move it to the release day. This differs from the builder's pick. The page promises a new date whenever it changes, and dating a policy to its latest text is normal practice. The homepage notice is promised only for material changes. This one is not material: it stores less about people.

RELEASE STEP FOR 0423
- Rows it will change: 3 of 3 stored messages (counted December 26, 2026). The newest is from November 24, 2026.
- Tested in one begin and rollback call: the first run changed 3 rows, a second run changed 0, no other column changed, no hashes were left. The table has no triggers. Nothing was kept.
- Apply it after the new code is live and the old deployment has stopped serving. The old code counts and writes this column. If an old request writes one late, run the same statement again.
- The privacy sentence becomes fully true when 0423 commits. Between the deploy and that moment new messages store no hash, but these 3 rows still do. They date from before the salted hash was added (commit 8c97f210), so 0423 also clears hashes that do not fit the page's "salted" wording.

NOTICED, OUTSIDE THIS BATCH
- deleteArticle refreshes only the admin page, so a deleted Brief can stay on public pages until their caches expire. That is issue 457.
