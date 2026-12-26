Review, issue 221: two forms hashed IP addresses with no salt

VERDICT

Safe to ship as built. No critical, high or medium finding in the diff. Run the one SQL statement after the deploy: until it runs, three old unsalted hashes remain and the "cannot be reversed" sentence is not yet true for them.

FINDINGS, RANKED

1. Low, step to do after the deploy. Three old rows still hold unsalted hashes.
Where: guide_question_submissions.ip_hash, 3 rows, newest 2026-11-24, all written before this fix.
Scenario: someone holding those values could work back to the addresses, beside a name and message.
Change: the builder's SQL is right. Run it once the new deploy is serving:
update guide_question_submissions set ip_hash = null where ip_hash is not null;
It is safe: the column allows null, no constraint covers it, the table has no triggers (so updated_at does not move, which issue 345 may rely on), and only the 10 minute limit reads it. If a new message arrives first, clearing its hash only restarts that sender's 10 minute count.
There are no old report-format keys to clear. rate_limit_hits holds none today.

2. Low, already covered by issue 245. The form limit can still be beaten.
Where: app/api/guide/submit/route.ts:122-127 and 150-161.
Scenario: many messages sent at once all see a low count. A failed count is read as zero, so it lets everyone through. Both were so before this change.
Change: none here. Build 245 soon, with the key described under THE 221 AND 245 CONFLICT.

3. Nit. Two new tests clean up on their last line.
Where: app/api/on-the-clock/report-format/route.test.ts, the two new cases.
Scenario: if an assertion fails, the stubbed settings leak into later tests and cause confusing extra failures.
Change: import afterEach, move vi.unstubAllEnvs() and vi.restoreAllMocks() into it, as the guide test does.

THE 221 AND 245 CONFLICT

It does not need to stop this ship, and I do not think it needs the owner. The verifier for 221 says plainly that the limit must stay on the network. The account key in 245 appears only in its proposed fix, and its verifier does not insist on it. Build 245 with its one-step limiter and hashClientIp(req, "guide-submit") as the key.
Two things for whoever builds 245:
- Once the limiter counts for itself, nothing needs ip_hash on the message row. Stop saving it. Then take "a contact message" out of the privacy sentence on how long hashes are kept.
- Refuse when the limiter fails, with the wording that offers the email address.

If the coordinator prefers to ask the owner, in plain words:
The contact form allows five messages in ten minutes. For someone who is signed in, should that be counted per internet connection or per account?
- Per connection (how it works now): one person cannot get around it by making more accounts. People sharing a connection, such as an office, share the five messages.
- Per account: each signed-in person gets their own five. Someone with several accounts gets five for each.
My pick: per connection. The form sends email, so stopping abuse matters more, and five in ten minutes is plenty for a shared connection.

UNSALTED HASHES

None is written by production code. I searched every createHash, createHmac and digest call in app, lib, components, scripts and supabase, and every write to a hash or limit key column. The code that hashes an address is:
- lib/rate-limit-actor.ts, both functions: salted, refuses in production without a salt.
- lib/signal-scout/route-helpers.ts: salted, refuses in production without a salt.
- lib/league-view-gate.ts: salted, refuses in production without a salt.
- lib/account-tracking/signals.ts: salted, stores nothing in production without a salt.
The last two fall back to an empty salt outside production only.

THE 503 PATH

It cannot be used to probe or to skip the limit. It depends only on a server setting, so no request can cause it. It comes after the same-origin, honeypot, validation and suspension checks, and before anything is saved or emailed. The message says nothing about the setting. The contact panel and the guide form both show the route's message.
Order in both routes: validate, then limit, then save or email.

TABLES THAT KEEP AN ADDRESS HASH

Deleted on a schedule:
- rate_limit_hits, on_the_clock_ip_budget, on_the_clock_lookup_attempts: nightly, once older than 24 hours, so up to about two days. The oldest rate_limit_hits row is from 2026-12-24, which fits.
- client_error_reports: 90 days.
- account_login_events: 90 days.
- ranking_guest_boards: 48 hours after the last change, per the policy's own sentence. None held today.
Kept while the account exists:
- account_signup_records.
Kept with no end date:
- guide_question_submissions: 3 rows.
- signal_scout_rounds: 29, oldest July 2026. signal_scout_activity_counters: 20, oldest July 2026.
- would_you_rather_votes: 28, oldest September 2026.
- league_sync_attempts: 1,209, oldest August 2026.
- beam_queries: 83, oldest August 2026, salted. The BEAM tables are due to be dropped after that removal is deployed. beam_learning_requests holds none.
Issue 1114 covers the Signal Scout, vote and league sync tables. It does not list guide_question_submissions. Issue 345 does cover those messages, deleting them 12 months after they are handled.

PRIVACY SENTENCES CHECKED

- "Where you are signed in, most limits are counted against your account identifier.": true.
- "Where you are not, we count it against a salted one-way hash": true for the IP limits. Games also use the guest identifier, which the cookies section mentions.
- "We store the hash, not the address, and the hash cannot be reversed": true for everything written after this deploy, and for old rows once the SQL in finding 1 and the plain On The Clock rows from issue 30 are cleared.
- "Some limits use the hash of your IP address even when you are signed in: ...": true, and I found no signed-in limit missing from the list.
- "Rate-limit hashes: many are deleted within about two days. Some, such as those saved with a contact message, a game or a league sync, are kept longer.": true. "Such as" covers the BEAM rows. It does not say how long, which 1114 and 345 will settle.
- Supabase session address, error reports for 90 days, the sign-in record and its log: still true.
Punctuation is plain ASCII, with no banned characters. The wording is plain and fits the owner's style.

RUNS

- npx vitest run app/api/guide app/api/on-the-clock: 13 files, 136 tests passed.
- npx vitest run lib/account-tracking/suspended-routes.test.ts lib/client-errors/prune.test.ts: 2 files, 9 tests passed.
- npm run typecheck: clean.
- The tests are real: the guide test runs the route with the real hash and checks that the counted and the saved value match a separately computed one. Validation and email are faked there, so it does not prove validation comes first; I read that in the code.
- Not run: lint, full suite, build, browser check. Database access was read-only.
