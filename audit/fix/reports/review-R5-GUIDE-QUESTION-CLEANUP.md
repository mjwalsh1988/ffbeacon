# Review R5-GUIDE-QUESTION-CLEANUP

Verdict: PASS. 0 high, 0 medium, 3 low. None blocks the release.

## Findings

1. Low. components/admin/guide-submissions-manager.tsx:46. Stale comment.
   The header comment says a denied question is "kept for the record but removed from the queue". It is now deleted after 12 months.
   Failure case: a later developer trusts the comment and relies on denied questions as a permanent record.
   Fix: "Denied: removed from the queue, and deleted 12 months later (lib/guide/retention.ts)."

2. Low. app/privacy/page.tsx:690-692 with app/admin/signal-guide/actions.ts:411-420. One rare branch the privacy text does not describe.
   Failure case: the entry insert fails, and so does the update that puts the question back to pending. The row stays accepted with resolved_at set and no answer published. It is deleted 12 months later, though we neither published an answer nor decided not to.
   The admin is told at the time to find it under handled, and the handled list says it has no linked answer. Expiring it is still the right choice: the row cannot be told apart from one whose published answer was later deleted, and keeping it would hold a name and email with no end date.
   Fix: none needed in code or copy. Recorded so the choice is known.

3. Low. app/privacy/page.tsx:25-28 and lib/legal/membership-facts.test.ts:201. The date is right only if the release is on December 30, 2026.
   Failure case: a release on December 31 shows an effective date one day before the change was live.
   Fix: on a later release day, change EFFECTIVE_DATE_ISO and the test's expected date together.

## Confirmed

- Rows removed: kind is message or question, AND status is accepted or denied, AND resolved_at is over 12 months old (or resolved_at is null and updated_at is over 12 months old). The count and the delete use the same filters.
- Live schema: status is limited by a check constraint to pending, accepted, denied; kind to question, message or null. A pending or null-kind row cannot match.
- Nothing else goes with a deleted row. No foreign key points at the table and it has no triggers. Its own key to guide_entries runs from the submission to the entry, so the published answer stays.
- First run: 0 rows. The live table has 3 rows, all pending (1 question, 2 with no form). I also sent the same filter through the Supabase API with the secret key, as a count only: 0 today, and 0 with a cutoff in 2027. With pending put in the status filter, the 2027 cutoff finds the 1 question, so the filter does parse and match.
- updated_at for older denied rows: correct. Both ways of closing a row now stamp resolved_at. No code changes updated_at on a closed row (linking the entry and claiming the email do not set it). No live row uses this branch today.
- Rows with no recorded form: keeping them agrees with the privacy page, and the admin list says on each such row that it is not deleted automatically.
- Accepted row whose answer was later deleted: expires 12 months after publishing, as the privacy page says.
- Key and RLS: createAdminClient. service_role bypasses RLS, has the DELETE grant and has an ALL policy. There are no client policies.
- Failures: a failed count or delete throws. It reaches failedSteps, which records the run as an error and emails the owner; if a billing step failed too, it is joined into that thrown error. A failed count deletes nothing.
- Paging: the cleanup reads no rows, only an exact count. The delete returns only a count, so the 1,000 row cap does not apply. The admin list uses fetchAllRows.
- No caller of the old function name or the old contactMessages result field remains in app, lib, components or scripts.
- Changed privacy, admin and cron sentences are true apart from the branch in finding 2, are plain ASCII and American English, and use none of the banned phrasing.
- Tests: the filter assertions are exact, the failure and February 29 cases remain, and one test was added. None was weakened and no guard test was touched. The query client is a fake, so the tests check the filters sent, not the rows Postgres matches; the live count above covers part of that gap.
- Checks run: vitest on the three changed test files, 29 pass; account deletion, admin signal-guide and cron-runs, 87 pass. eslint on the changed files is clean. tsc is clean.

## Could not check

- A real delete against the live table (read-only review, and no row qualifies).
- The changed pages in a browser or with a screen reader. The markup change is text only.
- Copies of a question in the owner's mailbox. The submit route emails each one to the owner, and this cleanup does not reach that copy. This was already so for contact messages.
