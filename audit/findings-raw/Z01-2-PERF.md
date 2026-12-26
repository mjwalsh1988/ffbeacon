Reviewed: 123 files, 15255 lines. Skipped: nothing.

### Z01-2-PERF-01
- Category: Performance
- Severity: Medium
- Title: Signed-in pages ask "who is this reader?" up to three times each
- What is wrong: For a signed-in reader, the header, the format and source lookup, and the saved Sleeper name lookup each contact the login server separately. Each one then reads the same preferences row from the database separately. Each lookup remembers its own answer for the page, but none shares it with the others. That is up to six network trips where two would do, on pages such as Who Should I Start and Free Agent Finder. Some of these run at the same time, so the delay to the reader is smaller than the trip count suggests.
- Location: lib/preferences.ts:17-40; lib/sleeper-handle/resolve.ts:91-131; also lib/nav-viewer.ts:51-80 (outside this piece); example page app/tools/who-should-i-start/page.tsx:309 and 900
- Evidence: Three separate cached functions each call `await supabase.auth.getUser()` and then `.from("user_preferences")`. The comments at lib/supabase/server.ts:20-26 and lib/sleeper-handle/resolve.ts:83-86 say this call is a network round trip. `resolveHandleGate` and `resolveFormatSlug` are both called on the example page, and the header calls `getNavViewer`.
- How checked: code trace only
- Proposed fix: Add one request-cached helper that returns the validated user, and one that reads the needed preferences columns once. Have all three functions use them.
- What the fix could break: The three functions treat failure and suspended accounts differently (the Sleeper lookup reports a failed read, the header treats it as signed out). The shared helper must pass the error through so each keeps its own behavior.
- Needs database change: no
- Effort: medium
- Confidence: medium, because the duplicate calls are plain in the code but the time saved was not measured

### Z01-2-PERF-02
- Category: Performance
- Severity: Low
- Title: Every admin page runs the same admin check twice
- What is wrong: The admin layout and the admin page inside it each run the full admin check, and each check contacts the login server and then reads the database. Checking in both places is a deliberate safety choice and should stay. The waste is that the second check repeats the network trips when it could reuse the answer from the same page load.
- Location: lib/admin-auth.ts:24-36 and 47-64; app/admin/layout.tsx:25
- Evidence: `requireAdmin` is a plain async function with no request cache. The layout calls it and nearly every admin page calls it again. The header also reads the same admin flag through lib/nav-viewer.ts.
- How checked: code trace only
- Proposed fix: Move the user and is_admin read into one function wrapped in React `cache()`, and have `requireAdmin` and `getIsAdmin` call it. Keep both call sites and keep the redirects outside the cached part.
- What the fix could break: Little. The cache lasts for one page render only, so a removed admin is still refused on the next request. A cached failed read would apply to both checks, and it still refuses access.
- Needs database change: no
- Effort: small
- Confidence: high, because both calls and the missing cache are visible in the code

### Z01-2-PERF-03
- Category: Performance
- Severity: Low
- Title: Showing a list of names makes one login-server request per person
- What is wrong: To show display names, the site asks the login server about each person one at a time, with no limit on how many requests go out together. A leaderboard page can send about 25 at once, and the Long Shot admin page up to 200 if that many players are hidden. The public leaderboards keep the answer for 60 seconds, which softens this, but the admin pages do not.
- Location: lib/user-identity.ts:141-156; callers lib/signal-scout/leaderboards.ts:224-239, lib/long-shot/leaderboards.ts:151-159, app/admin/long-shot/page.tsx:72 and 113, app/admin/signal-scout/users/page.tsx:115-117
- Evidence: `ids.map(async (id) => { ... admin.auth.admin.getUserById(id)` inside `Promise.all`. A database function that returns email and display name for many accounts in one call already exists: `order_customer_identities` in supabase/migrations/0352_order_customer_lookup.sql:14-25.
- How checked: code trace only
- Proposed fix: Replace the per-person requests with one call to `order_customer_identities`, in batches of a few hundred ids.
- What the fix could break: A single failed call would lose every email and account display name at once, where today only one person is affected. The existing fallback label covers that, but the public boards would cache the fallback for 60 seconds. The function trims display names, so compare results for a few accounts.
- Needs database change: no
- Effort: small
- Confidence: high, because the loop, the callers and the batch function were all read

### Z01-2-PERF-04
- Category: Performance
- Severity: Low
- Title: Rate-limited requests make an extra trip to the login server
- What is wrong: When a request from a signed-in reader is counted against a rate limit, the site contacts the login server to learn who is asking. The page or action that made the request has often just done the same check. This adds a network wait before the real work starts. Guests are not affected.
- Location: lib/rate-limit-actor.ts:45-55; lib/rate-limit-claim.ts (calls it unless the caller supplies its own key)
- Evidence: `resolveRateLimitActorKey` calls `await supabase.auth.getUser()` each time. lib/league-reader.ts:26-29 already gets a verified reader id with `getClaims()`, which the project describes as a local signature check.
- How checked: code trace only
- Proposed fix: Use the `getClaims()` user id for the rate limit key, or let callers pass in the user id they have already verified on the server.
- What the fix could break: A signed-out or deleted session would keep its own per-user limit until its token expires. The key must never come from the request body. Callers and tests that expect `getUser` would need updating.
- Needs database change: no
- Effort: small
- Confidence: medium, because the extra trip is clear but its cost per endpoint was not measured

### Z01-2-PERF-05
- Category: Performance
- Severity: Low
- Title: The header watches every change on every page
- What is wrong: The format and values menu in the header sets up a watcher on the whole page so it can notice a league's format when it appears. It runs on every page, not only league pages, and it is removed and rebuilt each time the menu redraws. The header holds two copies of the menu, one for desktop and one for phones, so the work can happen twice. Each check is quick, but on league pages every batch of page changes triggers a search of the page.
- Location: components/preferences-menu.tsx:37-56; mounted at components/site-header-controls.tsx:213 and 273
- Evidence: The effect has no dependency list and calls `observer.observe(document.body, { childList: true, subtree: true })`.
- How checked: code trace only
- Proposed fix: Read the current path with `usePathname`, make it the effect's dependency, and start the watcher only on league pages. Share the result between the two copies if that stays simple.
- What the fix could break: The watcher currently also catches a move from one league to another and a masthead that arrives late. Stopping it after the first match could leave the old league's format showing, so keep it running while on a league page and test switching leagues.
- Needs database change: no
- Effort: small
- Confidence: medium, because the behavior is clear in the code but no slowdown was measured

### Z01-2-PERF-06
- Category: Performance
- Severity: Suggestion
- Title: The suspicious accounts list reloads every account for each page
- What is wrong: The admin list sorted by suspicion reads up to 5,000 full account records, one block of 1,000 after another, to show a single page. Moving to the next page reads them all again. The code comments show this is a known choice, because the score is worked out in code, so it only matters as the number of accounts grows.
- Location: lib/account-tracking/store.ts:166-220
- Evidence: The loop reads `.range(from, from + READ_PAGE_SIZE - 1)` until the records or MAX_RANKED_ACCOUNTS run out, then slices out one page.
- How checked: code trace only
- Proposed fix: When the account count makes this slow, read only the columns the score needs, then load full records for the page shown. No action is needed while the list is short.
- What the fix could break: If a column used by the score is left out, the order would be wrong without any error.
- Needs database change: no
- Effort: small
- Confidence: medium, because the read pattern is certain but the current number of accounts was not checked

Outside my piece:
- app/api/cron/beacon-brief-worker/route.ts:44: this job runs every minute and does not pass `quietWhen`, so an idle run still writes the job log twice. league-sync-worker already skips those writes.
- lib/nav-viewer.ts:51-80: the third separate login and preferences read described in Z01-2-PERF-01.
