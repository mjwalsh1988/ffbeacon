Reviewed: 77 files, 15513 lines. Skipped: nothing.

### Z01-1-HEALTH-01
- Category: Code health
- Severity: Medium
- Title: If the daily schedule health check itself breaks, nobody is emailed
- What is wrong: The daily health check is the only thing that can notice a scheduled job that never ran. When that check itself crashes, or the platform never starts it, no email goes out, because it is left out of its own checks and also left out of the instant failure alerts. The owner would get no email, which looks the same as a healthy day. Other jobs that run and fail still send their own instant alert, but skipped jobs and tables that stop updating would go unseen.
- Location: app/api/cron/cron-health/route.ts:22, 90, 168-172; lib/cron-alerts.ts:39-43 and 63
- Evidence: `const SELF = new Set<string>(["cron-health"]);` in the route, and `NO_IMMEDIATE_ALERT` contains "cron-health" with the reason that it "emails through its own digest". The digest is sent at route.ts:126, after loadCronLedgerState at line 90 (which throws on any read error). A throw there reaches only console.error at line 170 and the ledger row, so the digest that is meant to cover this case is never built.
- How checked: code trace only
- Proposed fix: Let a thrown cron-health run send the normal instant failure email (remove it from NO_IMMEDIATE_ALERT; a normal run that finds problems returns ok and does not throw, so nothing is doubled). For the "never started" case, have one other daily job check that cron-health has a run in the last 26 hours, or use an outside uptime ping.
- What the fix could break: Little. The unit test "never alerts cron-health on itself" in lib/cron-alerts.test.ts records the current choice and would need the owner's agreement to change. A database outage could add one more email per 6 hours.
- Needs database change: no
- Effort: small
- Confidence: high, both exclusions and the order of the calls are explicit in the code

### Z01-1-HEALTH-02
- Category: Code health
- Severity: Medium
- Title: The health check reports success when parts of it could not run, and says it emailed when it may not have
- What is wrong: If the check cannot read some or all of the data tables, or cannot close dead job runs, it still records a green result and sends no email about it. Its record also says an email was sent whenever there was something to report, even if the mail service refused it. The owner could look at a green row and an "emailed" flag while a real warning never reached him.
- Location: app/api/cron/cron-health/route.ts:83-88, 99-106, 126-132, 152-160; lib/data-freshness.ts:326-352; lib/email/cron-health-emails.ts:68-73 and 165
- Evidence: `emailed: anything,` is set without looking at delivery; sendCronHealthEmail returns Promise<void> and drops the result of sendEmail, which reports failures by return value and never throws. A failed table read becomes level "unknown", and the route passes only staleOnly(freshness) onward. A thrown freshness check leaves only a console.warn and tablesChecked: 0, with no error field, unlike abandonError and pruneError.
- How checked: code trace only
- Proposed fix: Return the send result from sendCronHealthEmail and store it as emailed. Add freshnessError and a list of tables that could not be read to the result. Report failed sub-checks through the existing failedSteps field so the run is recorded as failed (this only emails once Z01-1-HEALTH-01 is fixed). Add a route test for these branches; none exists today.
- What the fix could break: A table that is legitimately empty also grades as "unknown", so a failed read must be told apart from an empty table first, or it would raise false alarms.
- Needs database change: no
- Effort: small
- Confidence: high, every branch was read; how often it happens in practice is unknown

### Z01-1-HEALTH-03
- Category: Code health
- Severity: Medium
- Title: Admin health pages say all is well, or that nothing has run, when the lookup failed
- What is wrong: The admin home page says every watched table was written in the last 48 hours whenever none is marked stale, including when the tables could not be read at all. A table that could not be read is labeled "No rows". The scheduled job panels likewise say "No runs yet" or "No cron runs recorded yet" when the read failed. These are the pages the owner opens to find out what is wrong, so during a database problem they mislead him.
- Location: app/admin/page.tsx:115-117, 225, 393-394, 447-453, 583; app/admin/crons/page.tsx:49 and 70-75
- Evidence: `const { data: runs } = await query;` drops the error, then `!runs || runs.length === 0` prints the "No cron runs recorded yet" sentence. On the home page the all-clear sentence depends only on stale.length, and lib/data-freshness.ts:346-352 turns a failed read into "unknown", not "stale".
- How checked: code trace only
- Proposed fix: Read the error on each of these lookups and show "Could not read the run log" (or the same for leagues) in its place. Count unknown tables and say "N tables could not be checked or have no rows" before giving the all-clear sentence.
- What the fix could break: Very little; it changes admin wording only. A watched table that is really empty would now appear in the summary sentence.
- Needs database change: no
- Effort: small
- Confidence: high, the dropped errors are plain in the code

### Z01-1-HEALTH-04
- Category: Code health
- Severity: Medium
- Title: A value source or league format choice can fail to save while the site says it was saved
- What is wrong: When a signed-in reader picks a value source or format, the result of saving it to the account is never checked or logged. If the save fails, the site can still announce "Saved". The account's old choice is read ahead of the cookie and is copied back over it at the next sign-in, so the reader's choice silently reverts. A screen reader user relies on that announcement being true.
- Location: app/actions/preferences.ts:19-25, 42-51, 61-67, 85-94; components/source-toggle.tsx:139-144; components/format-toggle.tsx:126-131; app/auth/callback/route.ts:155-181
- Evidence: `await supabase.from("user_preferences").upsert(...)` has no error check, and the Supabase client returns errors rather than throwing them. The toggles announce failure only from a catch block. A failed lookup at lines 19-25 or 61-67 also returns silently, before even the cookie is set.
- How checked: code trace only
- Proposed fix: Check error on the lookups and the upserts, log it, and throw (or return ok/false) so the "could not be saved" message that already exists is used. Add a test for the failed save; no test of preferences.ts itself was found.
- What the fix could break: Every caller of these two actions must handle a failure. A caller without a catch would start showing an error where it was silent before. The suspended-account path must stay a quiet success, since it is deliberate.
- Needs database change: no
- Effort: small
- Confidence: high, the unchecked results and the message logic are both explicit

### Z01-1-HEALTH-05
- Category: Code health
- Severity: Medium
- Title: A failed Google, Discord or email link sign-in leaves no record on our side, and the sign-in return step has no tests
- What is wrong: Every Google, Discord and emailed link sign-in returns through one step. When it fails, the visitor is sent back to the login page and nothing is written to the site's logs. If a setting change broke sign-in for everyone, the owner would hear it from visitors first. That step also has no test that runs it, so a later edit could break sign-in without the test run noticing.
- Location: app/auth/callback/route.ts:47-58, 119-121, 156-160, 183-185
- Evidence: `if (error) {` at line 54 only redirects with a code; the catches at 119 and 183 are empty apart from a comment. There is no app/auth/callback/route.test.ts, while the sibling routes app/auth/reset and app/auth/signout both have one. The only test reference found, app/login/actions.test.ts:433, reads this file as text and does not run it.
- How checked: code trace only
- Proposed fix: Add one console.error with the error code and status (never the code value, email or address) at line 54, and a console.warn in the two catches. Add a route test for: missing code, failed exchange, unsafe next address, the account-linking return cookie (no sign-in recorded, cookie cleared), and saved preferences copied to cookies.
- What the fix could break: Nothing for visitors. Expired and reused links are normal, so the log line needs the error code in it to be useful and not noise.
- Needs database change: no
- Effort: small
- Confidence: high on the missing logs and tests; Supabase keeps its own auth logs, which would still show some of these failures

### Z01-1-HEALTH-06
- Category: Code health
- Severity: Medium
- Title: Changing a password and disconnecting a sign-in provider have no tests
- What is wrong: These two account actions protect members from having an account taken over and from locking themselves out. No test checks their rules, though the similar password reset and login actions are tested. A small later edit could let a password be changed without the current one, or let someone remove their only way to sign in, and the test run would stay green.
- Location: app/my-beacon/account/actions.ts:74-145 and 159-203
- Evidence: A search of all test files for changePassword and unlinkProviderIdentity found no test that calls them. Untested branches: failed account_has_password lookup (99-104), wrong current password (126-132), current password passed with the update (136-140), and the only-sign-in-method guard (176-196). Line 130 also answers "Current password is incorrect." for every failure, including an outage or a rate limit, with no log.
- How checked: code trace only
- Proposed fix: Add app/my-beacon/account/actions.test.ts with a mocked client covering the branches above. While there, tell a wrong password apart from other failures at line 130 and log the other kind.
- What the fix could break: Tests alone break nothing. The message change must keep refusing the update on every kind of failure.
- Needs database change: no
- Effort: medium
- Confidence: high, based on a text search of the test files; a test that reaches them under another name is unlikely

### Z01-1-HEALTH-07
- Category: Code health
- Severity: Medium
- Title: The accounts admin page understates what suspending someone does
- What is wrong: The page says suspending an account closes league pages "and nothing else" and that the rest of the site works as before. In fact it also blocks My Beacon and the tools that use the account. The owner could suspend a member believing it is a much milder step than it is.
- Location: app/admin/system/accounts/page.tsx:105-106; app/admin/system/page.tsx:32; compare app/admin/system/accounts/actions.ts:25-27, app/admin/system/accounts/suspension-form.tsx:60 and lib/account-tracking/suspension.ts:5-9
- Evidence: The page reads "Suspending an account closes league pages for it and nothing else." The form's own success message on the same page reads "They are blocked from league pages, My Beacon and account tools within five minutes."
- How checked: code trace only
- Proposed fix: Reword to: "Suspending an account closes league pages, My Beacon and the tools that use the account. It stays signed in, and public pages and paid orders stay open." Update the card text on the system page to match.
- What the fix could break: Nothing; wording only.
- Needs database change: no
- Effort: small
- Confidence: high, the two statements contradict each other and the code comments side with the form

### Z01-1-HEALTH-08
- Category: Code health
- Severity: Low
- Title: Filtered posts that hit the article limit are described in two opposite ways
- What is wrong: For a Beacon Brief post held back because a player already had too many articles, the admin card first says its Discord card was posted as normal, then says the post was held back from Discord. The first is the true one. The owner cannot tell from the page whether the post reached Discord. The same standard sentence also follows posts caught at the writing stage, just after saying their Discord card was removed.
- Location: components/admin/beacon-brief/filtered-manager.tsx:134-145, 175-180 and 183-187
- Evidence: Line 142 says "its Discord card was posted as normal"; line 184, shown for every reason, says "This post was held back from Discord". lib/beacon-brief/volume-guard.ts:17-18 confirms the card "has already gone out and stays out".
- How checked: code trace only
- Proposed fix: For volume_cap, and for items caught at the writing stage, show "This post was not turned into an article." and leave out the Discord claim.
- What the fix could break: Nothing; wording only.
- Needs database change: no
- Effort: small
- Confidence: high, both sentences render for the same item

### Z01-1-HEALTH-09
- Category: Code health
- Severity: Low
- Title: The article editor can stay on "Loading" forever with no message
- What is wrong: When the owner opens an article in the Beacon Brief admin, its players, teams and history load in the background. If that request fails (a dropped connection, or a deploy in the middle), nothing handles it. The section stays on its loading text with saving disabled and no explanation.
- Location: components/admin/beacon-brief/articles-manager.tsx:105-117
- Evidence: `getArticleDetail(article.id).then((d) => {` has no catch, and detailLoaded, which enables saving, is only set inside the then.
- How checked: code trace only
- Proposed fix: Add a catch that sets an error in the existing alert region and offers a "Try again" button. Keep saving disabled until a real load succeeds.
- What the fix could break: Very little. Saving must not become enabled after a failed load, because saving replaces all links (see Outside my piece).
- Needs database change: no
- Effort: small
- Confidence: high, there is no catch on the call

### Z01-1-HEALTH-10
- Category: Code health
- Severity: Low
- Title: The AI model picker's built-in list is older than the models the site already knows
- What is wrong: The model dropdown for Beacon settings describes itself as the current model tiers, but another part of the site already handles newer ones. The owner can still type a newer name by hand, where the page itself warns that a typo makes AI calls fail.
- Location: components/admin/ai-model-field.tsx:7-19; compare lib/beacon-brief/ai.ts:102-111
- Evidence: The presets are claude-haiku-4-5, claude-sonnet-4-6 and claude-opus-4-8, while lib/beacon-brief/ai.ts names claude-sonnet-5 and claude-opus-5.
- How checked: code trace only
- Proposed fix: Keep one shared list of model names and labels, used by both places, and drop cost or ability claims from the labels unless they are kept up to date.
- What the fix could break: The code that sends Beacon requests must accept the newer models' request options before they are offered here; that was not checked.
- Needs database change: no
- Effort: small
- Confidence: medium, the two lists clearly differ, but whether newer models suit this feature was not checked

Outside my piece

- app/admin/beacon-brief/actions.ts:390-426 with 234-248: getArticleDetail ignores failed player and team reads and returns empty lists as if they were real. The editor then enables "Save assignments", and saving deletes the article's existing player and team links, ignoring any delete errors. One failed read followed by a save silently wipes an article's links. Worth treating as a real data loss risk.
- app/admin/beacon-brief/actions.ts:370-375 and 449-457: a failed player search reads as "No players found.", and a failed log payload read returns blanks, so the "could not load" message never shows.
- app/login/login-form.tsx:548 (in my piece, but a display bug and not a code health issue): there is no space between "Check" and the email address in the confirmation message.
