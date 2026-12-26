Review, issue 30: On The Clock stored plain IP addresses

VERDICT

Safe to ship. No critical, high or blocking finding in the diff. Ship issue 221 in the same deploy, because one sentence on the privacy page stays false until it does.

FINDINGS, RANKED

1. Medium, not caused by this change. The policy still says the hash is salted and "cannot be reversed back to an IP", and that is false for two forms.
Where: app/privacy/page.tsx:345-348, app/api/guide/submit/route.ts:42-44 and 150, app/api/on-the-clock/report-format/route.ts:38-40.
Scenario: both hash the address with no salt, so anyone holding a stored value can try every IPv4 address and find the original. Three guide_question_submissions rows hold such a hash today, beside a name and message, and nothing deletes them. The report-format hash goes to the shared rate limit table.
The new On The Clock sentence is itself literally true, since report-format does use a hash of the address. It follows the salted promise, though, so a reader will take it as salted.
Change: ship approved issue 221 in the same deploy: hashClientIp with its own purpose in each route. In report-format keep the call inside the existing try. In guide/submit the hash is made outside any try, so catch a missing salt there. As part of 221, clear the old values: update guide_question_submissions set ip_hash = null where ip_hash is not null, run after the deploy. They serve only a 10 minute limit.

2. Low. Plain rows survive the deploy.
Where: on_the_clock_ip_budget (2 rows, both plain) and on_the_clock_lookup_attempts (1 row, plain), counted 2026-12-26 00:24 UTC.
Scenario: the nightly job removes rows older than 24 hours, so a plain address can stay up to about two days while the page says none is stored.
Change: optional, once the new deploy is serving, run:
delete from on_the_clock_ip_budget where regexp_replace(ip_key, '^(pulse|sync):', '') !~ '^[0-9a-f]{64}$';
delete from on_the_clock_lookup_attempts where key !~ '^[0-9a-f]{64}:';
The only effect is that those counters restart.

3. Low, existing wording. "Where you are signed in, the limit is counted against your account identifier" is still not true everywhere.
Where: app/privacy/page.tsx:344-345.
Scenario: a signed-in person who uses the contact or guide form, or whose browser sends an error report, is also limited by the hash of their address. The new sentence names On The Clock as the one exception.
Approved issue 245 may move the guide form to the account key, while 221's verifier says to keep it on the network. Settle that first.
Change, if the guide form stays on the network key: replace the new sentence with "Some limits use the hash of your IP address even when you are signed in: the live draft tool, On The Clock, our contact and question forms, and the error reports described below."

4. Low, existing wording, already covered. "Rate-limit hashes: short-lived, and expire with their window" is not exact.
Where: app/privacy/page.tsx:678.
Scenario: On The Clock rows last until the nightly prune, 24 to 48 hours, against windows of 10 to 60 seconds. Approved issue 1114 covers tables that never delete theirs.
Change: none here. When 1114 rewrites the line, have it say the On The Clock hashes are deleted within about two days.

No other sentence on the page is made false by this change.

THE BUILDER'S 503 NOTE

Harmless today. The browser code acts on "feature-disabled" in one place only, the sync result (app/tools/on-the-clock/on-the-clock-client.tsx:2121). A failed limit check on sync answers 429, so refreshing does not stop. The leagues, snapshot and transactions routes answer 503 with "Try again in a moment.", and the client carries that message through.
No approved issue I found covers those three limit-check answers by name. The nearest are 298 (a failed settings read shown as switched off, which does stop the refresh), 290 (leagues route) and 435 (sync wording). Suggested: when 298 is built, also change those three from 503 to 502 or 500. The new tests pin 503 for them (ip-hash.test.ts ROUTES) and would follow. Issue 435 should know that this diff already adds the sync log line, so only its wording remains.

WHAT WAS CHECKED

- No plain address is left: all six routes use onTheClockIpKey. In app/api/on-the-clock and lib/on-the-clock, the only remaining direct use of the address helper is report-format, which hashes it (finding 1). performDraftSync only passes the key to claimIpBudget. The log calls I found carry error objects or messages, none the address or the key.
- Counters: the old code used the same plain address in every route, so one shared purpose merges nothing new. The Sleeper budget stays shared, pulse: and sync: stay separate, and lookup keys keep their own parts (username, snap: and txns:). Hex is lowercase, so the lower() in the lookup function does not alter it.
- Limits: windows and counts are untouched (40, 120 and 300 per 60 seconds, and the lookup window). The order is unchanged: validate, sign-in, claim, work.
- Salt: required in production. When it is missing or blank the helper throws, every route catches it, and no route gives a bare 500 or runs unlimited. Draft answers 502 even when it holds a cached draft, which is acceptable for a setup fault.
- Salt present in production: strongly indicated, not read directly. client_error_reports has salted-hash rows from 24 different networks over the last 14 days, the newest 2026-12-25 23:48 UTC, and that route throws in production without the salt.
- Header: x-vercel-forwarded-for first, then x-real-ip, then the last x-forwarded-for entry. The first is documented in lib/client-ip.ts as overwritten by Vercel. I did not test this against the live site.
- IPv6: hashed as plain text, no parsing, works. The limit is per full address, so someone with an IPv6 block can rotate addresses. That was so before this change, and the tool needs an account.
- Session sentence: true. All 273 rows in auth.sessions hold an address, get_my_active_sessions returns it for the reader's own sessions, and the account page prints it. The list stops at 20 sessions.
- Account sentence: true. All six routes answer 401 to a signed-out caller before any limit or work.
- Punctuation: plain ASCII in the privacy page, the routes, cache.ts and the new test.
- Tests are real: they run the six routes with the real hash and real limit wrappers, fake only the database call and the sync, compute the expected hash separately, check the address is absent, and cover the missing salt.

RUNS

- npx vitest run app/api/on-the-clock lib/security/client-ip.test.ts lib/client-errors/ip-hash.test.ts: 13 files, 133 tests passed.
- npm run typecheck: clean.
- Not run: lint, full suite, build, browser check. Database access was read-only.
