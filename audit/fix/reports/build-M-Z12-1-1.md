Build report, batch M-Z12-1-1 (issues 156, 72, 245, 157)

#156 Editing a published article made it look new (built)
- Wrong: updateArticleContent wrote published_at = now on every published save and null otherwise.
- Changed (app/admin/beacon-brief/actions.ts): reads the stored row first (a failed read saves nothing). published_at is written only when an article goes live with no date stored; draft and archived leave it alone. When the article is or was published, /brief, /brief/editions, /brief/[slug] and /brief/rss.xml are refreshed.
- Behavior to know: an archived article published again keeps its first date.
- Tests: app/admin/beacon-brief/article-actions.test.ts.

#72 Articles page could publish a Brief without approval (built, verifier's smaller version)
- Changed: updateArticleContent refuses any Brief (every status, backfill drafts included). New archiveBriefArticle archives a published Brief only, keeps published_at, refreshes the Brief pages, the home cache and the has-editions memo. Assignments and delete still work for Briefs.
- UI (articles-manager.tsx, articles/page.tsx): a Brief row has no content or status form. It has a link to its Brief desk review page (or the editions list when the edition is not found) and, when published, an Archive button with a confirmation. Focus moves to the "Brief archived." status message afterwards.
- New admin sentences: "This is a weekly Brief. Its words and its approval are handled on the Brief desk. You can still change its assignments or delete it here." / "Open this Brief on the Brief desk" / "Open the Brief desk" / "Archive this Brief" / "Archive this Brief?" / "\"<title>\" comes off the public site. This page cannot publish it again." / "Archive Brief" / "Brief archived." / "This is a Brief, so nothing was saved. Edit and approve it on the Brief desk." / "Only a published Brief can be archived here." / "This Brief changed before it could be archived. Reload the page." / "Could not read this article, so nothing was saved. Try again." / "That article was not found."
- Note: the desk treats a week with no edition in review or published as due, so an archived week can be drafted again. Nothing publishes without approval.
- Tests: article-actions.test.ts, components/admin/beacon-brief/articles-manager.test.tsx.

#245 Contact and question form limit (built)
- Wrong: count first, insert later, so simultaneous requests all passed. (The unread-count case was already refused by earlier work.)
- Changed (app/api/guide/submit/route.ts): one try_claim_rate_limit call, bucket "guide-submit-network", key hashClientIp(req, "guide-submit"), 5 per 600 seconds, after the suspended check. A failed claim answers 503 and saves nothing. The rpc is called directly because claimRateLimitSlot cannot tell a failed call from a full limit. ip_hash is no longer saved. A declared body over 32,768 bytes is refused with 413. The f42542de confirmation limit is unchanged.
- New visitor sentence: "That message is too long to send. Shorten it, or email michael@ffbeacon.com."
- Privacy page: now "Some, such as those saved with a game or a league sync, are kept longer." The effective date is unchanged.
- The limit is now a fixed 10 minute window, not a rolling one.
- Tests: route.test.ts (8 at once gives 5 accepted and 3 refused; no hash stored; failed claim; oversized body). lib/account-tracking/suspended-routes.test.ts passes unchanged.

#157 Chopped guide price range (built)
- The chart summary now says "between 30 and 50 percent" (chopped-figures.tsx).
- Test: app/guides/chopped-league-strategy/chopped-figures.test.tsx.

Files changed
- app/admin/beacon-brief/actions.ts
- app/admin/beacon-brief/article-actions.test.ts (new)
- app/admin/beacon-brief/articles/page.tsx
- components/admin/beacon-brief/articles-manager.tsx
- components/admin/beacon-brief/articles-manager.test.tsx (new)
- app/api/guide/submit/route.ts
- app/api/guide/submit/route.test.ts
- app/privacy/page.tsx
- app/guides/chopped-league-strategy/chopped-figures.tsx
- app/guides/chopped-league-strategy/chopped-figures.test.tsx (new)
- supabase/migrations/0423_clear_contact_message_ip_hashes.sql (new, not applied)

DATABASE STEP
- 0423_clear_contact_message_ip_hashes.sql: sets ip_hash to null on stored contact and question messages. Apply after the new code is deployed (the old code counts those rows). No type changes.

Owner questions
1. An archived Brief cannot be put back from admin. Choices: leave it that way, or add a "Restore" button for a Brief that was approved before. Pick: leave it until you need it.
2. The privacy page's retention sentence changed but its effective date did not. Choices: keep the date, or move it to the release day. Pick: keep it.

Checks
- npx vitest run on the touched areas: all pass (38 tests, the 3 manager tests after a test-only DOM shim).
- npx eslint on changed files: clean.
- npx tsc --noEmit: no errors in these files. Errors elsewhere from work in progress: app/leagues/[league_id]/game-plan/page.tsx, components/admin/brief-desk/edition-review.tsx, and several files importing a missing @/lib/lost-connection.

Not checked
- No browser or screen reader pass. The build was not run. No parallel requests against the real database.

Noticed, not fixed
- updateArticleAssignments and deleteArticle still ignore several database errors (separate audit items).

Review fixes (review-M-Z12-1-1.md)
1. Privacy effective date: one constant in app/privacy/page.tsx (EFFECTIVE_DATE_ISO, "2026-12-26"), displayed through formatEasternLongDate. The terms page has its own date and is unchanged. lib/legal/membership-facts.test.ts now expects December 26, 2026 for privacy. This replaces owner question 2.
2. Archive dialog now reads: "\"<title>\" comes off the public site, and no admin page can put it back. If its week is the latest one, a new draft can be written for review." No restore feature added.
3. The Archive button uses aria-disabled and ignores presses while pending. The Delete button took the same change, as the review allows.
4. Two tests added: confirm before archiving with focus moving to "Brief archived.", and a failed archive keeping focus on a usable button. ConfirmDialog is mocked, so its own focus restore is not tested.
Checks: vitest 22 pass (manager and legal tests), eslint clean, tsc clean for the whole project.

At the push
- If the release lands after December 26, 2026, set EFFECTIVE_DATE_ISO in app/privacy/page.tsx to the release day and update the privacy line in lib/legal/membership-facts.test.ts.
- Apply migration 0423 after the new deployment is live and the old one has stopped serving.
