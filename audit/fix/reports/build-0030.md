Build report, issue 30: IP addresses stored as they are by On The Clock

Status: built. Not committed. No database writes, no migration.

The issue

The privacy policy says the site stores a salted hash of an IP address, not the address. On The Clock passed the plain address to its rate limit tables (on_the_clock_ip_budget and on_the_clock_lookup_attempts, the second joined to the Sleeper username looked up).

Files changed

- lib/on-the-clock/ip-key.ts (new): onTheClockIpKey, hashClientIp with one shared purpose, "on-the-clock"
- app/api/on-the-clock/leagues/route.ts
- app/api/on-the-clock/draft/route.ts
- app/api/on-the-clock/draft/snapshot/route.ts
- app/api/on-the-clock/draft/sync/route.ts
- app/api/on-the-clock/pulse/route.ts
- app/api/on-the-clock/transactions/route.ts
- lib/on-the-clock/cache.ts (comment only)
- app/privacy/page.tsx
- app/api/on-the-clock/ip-hash.test.ts (new)
- app/api/on-the-clock/leagues/league-card-characterization.test.ts (expects the hash)

Checked and found (read-only selects)

- Production salt: the newest salted hash in client_error_reports is 2026-12-25 23:48 UTC. That code throws in production without a salt, so the setting is present. .env.local also names SIGNAL_SCOUT_IP_SALT.
- Stored today: 2 budget rows and 1 lookup row, all plain. The nightly prune removes rows older than 24 hours.
- Sessions: 273 of 273 rows in auth.sessions hold an address. auth.audit_log_entries is empty, so the sign-in sentence does not leave out an address log there.

Behavior the owner will see

- Current On The Clock limit counters restart once at deploy.
- Privacy page, new paragraph (the approved sentence): "Our sign-in provider, Supabase, keeps the IP address of each active session, and your account page shows it to you."
- Privacy page, added to the rate limit paragraph: "The live draft tool, On The Clock, needs an account but counts its limits against the hash of your IP address."
- If the salt were ever missing in production, the draft route answers 502 "Try again in a moment." (existing wording). The other routes answer as they already do when a limit check fails.
- The effective date already read December 25, 2026.

Deviations and choices

- The second privacy sentence is one more than the owner note asked for. Without it the policy still says signed-in people are limited by account, which the brief lists as part of the fault and which stays false for On The Clock. Delete that sentence if unwanted.
- The pulse route is hashed too (in the brief's Where list, not in the verifier's route list).
- The sync route now logs a failed limit check, which it did silently before.
- progress.md not updated: other agents share the tree and entry numbers would collide. Proposed entry:
  "Audit #30. On The Clock limits store a salted hash of the IP address, not the address. Privacy page says the sign-in provider keeps each session's address."
- No review sub-agents were run.

Proposed SQL

None required. The old plain rows clear themselves. Count select to confirm after the deploy (both should reach 0 within about two days):

select
  (select count(*) from on_the_clock_ip_budget
    where regexp_replace(ip_key, '^(pulse|sync):', '') !~ '^[0-9a-f]{64}$') as budget_plain,
  (select count(*) from on_the_clock_lookup_attempts
    where key !~ '^[0-9a-f]{64}:') as lookup_plain;

Related, not fixed

- app/api/on-the-clock/report-format/route.ts and app/api/guide/submit/route.ts hash the address with no salt. This is issue 221. Until it is fixed the policy's "cannot be reversed" is not true for those two.
- lib/account-tracking/signals.ts and lib/league-view-gate.ts fall back to an empty salt when none is set, where lib/rate-limit-actor.ts throws. Production has a salt, so no effect today.
- lib/on-the-clock/client.ts reads every 503 as "feature switched off", while the leagues, snapshot and transactions routes also answer 503 when a limit check fails.

Checks

- npx vitest run app/api/on-the-clock lib/on-the-clock/sleeper-sync-ip-budget.test.ts: 12 files, 133 tests passed.
- npx vitest run guard.test naming.test: 11 files, 71 tests passed.
- npm run typecheck: clean.
- eslint on the changed files: clean.
- verify:idp-invariant: not needed, no League Pulse code touched.
- Full test suite, build and a browser check: not run.
