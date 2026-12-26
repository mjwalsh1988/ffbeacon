Build report, issue 221: two forms hashed IP addresses with no salt

Status: built. Not committed. No database writes.

Files changed

- app/api/guide/submit/route.ts: hashClientIp(req, "guide-submit"); a missing salt answers 503 before anything is saved or emailed.
- app/api/on-the-clock/report-format/route.ts: hashClientIp(req, "report-format"), inside the existing try.
- app/privacy/page.tsx
- app/api/guide/submit/route.test.ts (new)
- app/api/on-the-clock/report-format/route.test.ts

Conflict with issue 245

221's verifier says the form limit must use hashClientIp, so it follows the network even for signed-in people. 245's proposed fix says to use resolveRateLimitActorKey, which counts signed-in people by account. 245's owner note and verifier note do not settle it (the verifier only mentions extending a test mock if a test reaches hashClientIp). I built 221 as written and did not build 245. Suggestion for 245: use its atomic limiter, but give it hashClientIp(req, "guide-submit") as the key. That keeps both.

Changed privacy sentences

1. Was "Where you are signed in, the limit is counted against your account identifier." Now "Where you are signed in, most limits are counted against your account identifier."
2. Was "The live draft tool, On The Clock, needs an account but counts its limits against the hash of your IP address." Now "Some limits use the hash of your IP address even when you are signed in: the live draft tool, On The Clock, our contact and question forms, and the error reports described below."
3. Was "Rate-limit hashes: short-lived, and expire with their window." Now "Rate-limit hashes: many are deleted within about two days. Some, such as those saved with a contact message, a game or a league sync, are kept longer."

Sentence 3 touches issue 1114 (approved): the old line stayed untrue after 221. When 1114 is built it should rewrite it again, and should know that guide_question_submissions.ip_hash is also kept with no deletion, which 1114 does not list.

Other visitor-facing sentence (only if the salt is missing in production): "We could not send your message. Please try again, or email michael@ffbeacon.com." The report form says "Try again in a moment." (existing wording).

Behavior

- Both limits restart once at deploy.
- Old unsalted report-format keys sit in rate_limit_hits until the nightly prune, up to about two days.

Proposed SQL (not run)

Run after the new deploy is serving, so no unsalted value is written afterwards. It only affects a 10 minute limit. Today: 3 rows, all 3 with a hash, newest 2026-11-24, so all are unsalted.

update guide_question_submissions set ip_hash = null where ip_hash is not null;

If run later than the deploy, limit it to old rows: add "and created_at < '<deploy time>'".

Count before and after:

select count(*) as total, count(ip_hash) as with_hash from guide_question_submissions;

Not fixed

- app/api/guide/submit/route.ts still ignores a failed count and counts before inserting. That is issue 245.

Checks

- npx vitest run app/api/guide app/api/on-the-clock/report-format app/api/on-the-clock/ip-hash.test.ts lib/account-tracking/suspended-routes.test.ts guard.test naming.test: 16 files, 104 tests passed.
- npm run typecheck: clean.
- eslint on the changed files: clean.
- Production salt: confirmed indirectly in the issue 30 work and by the review.
- Not run: full suite, build, browser check. No review sub-agents. progress.md not updated (proposed entry: "Audit #221. Contact, question and format report forms hash the IP address with the salt. Privacy page wording on limits and hash retention corrected.").
