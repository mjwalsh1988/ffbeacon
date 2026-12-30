# Build R5-GUIDE-QUESTION-CLEANUP

Guide question records are now deleted 12 months after they are published or denied, by the same hourly step that deletes old contact messages. No new cron entry. No migration (0435 is unused).

## What changed

- `lib/guide/retention.ts`: `deleteExpiredContactMessages` is now `deleteExpiredSubmissions`. Same count, log, delete and throw, with `kind in ('message','question')` in place of `kind = 'message'`. Log prefix `[submission-retention]`. The two `as never` casts are gone (types already have `kind`).
- `app/api/cron/order-maintenance/route.ts`: calls the new name. Result field `contactMessages` is now `guideSubmissions`. A failure is still listed in failedSteps and recorded as an error on the run.
- `lib/cron-runs.ts`: job description.
- `app/admin/signal-guide/submissions/page.tsx`: intro text. `actions.ts`: one comment.
- `app/privacy/page.tsx`: retention item and page date.
- Tests: `lib/guide/retention.test.ts` (new filter, plus a test that only the submission table is touched), `route.test.ts`, `lib/legal/membership-facts.test.ts` (privacy date).

## Rule

- Status values are pending, accepted (published) and denied. Only accepted and denied are matched. A pending row never is.
- Decision time: `resolved_at`, set by both accept and deny. Rows denied before it was stamped use `updated_at`, which nothing changes after a row is closed (no trigger; linking the entry and claiming the email do not touch it). This is the existing contact filter, so no new column or backfill.
- Guide entries are never touched. The foreign key runs from the submission to the entry.
- Rows with no recorded form (kind null) are still never deleted, as the privacy page and admin note already say.
- An accepted row with no linked entry (publishing stopped half way, or the answer was later deleted) also expires after 12 months. The two cases cannot be told apart.

## First run

Read-only count on 2026-12-30: 3 rows, all pending (1 question, 2 with no recorded form). Rows the rule removes today: 0.

## Changed sentences

Privacy, before:
"Messages you send through a contact form: deleted 12 months after we mark them handled, unless we did not record which form sent them. Those, and questions you send through the guide, are kept until we delete them. When an account is deleted we delete the ones sent while signed in to it, and the ones sent with its confirmed email address."

Privacy, after:
"Messages you send through a contact form: deleted 12 months after we mark them handled. Questions you send through the guide: deleted 12 months after we publish an answer or decide not to. A published answer stays in the guide. A message or question we have not dealt with is kept while it waits. If we did not record which form sent one, we keep it until we delete it. When an account is deleted we delete the ones sent while signed in to it, and the ones sent with its confirmed email address."

Privacy date: "Effective December 26, 2026" is now "Effective December 30, 2026". The page's rule is "The day of the page's last change. Set it to the release day." Change it (and the test) if the release is a later day.

Admin page, before: "A handled contact message is deleted 12 months later."
After: "A published or denied question and a handled contact message are deleted 12 months later. A published answer stays in the guide."

Cron job description, before: "Last, it deletes contact messages handled more than 12 months ago. If the error is only about donation receipts or contact messages, orders and memberships were still handled."
After: "Last, it deletes contact messages handled, and guide questions published or denied, more than 12 months ago. If the error is only about donation receipts or old questions and messages, orders and memberships were still handled."

Cron failure, before: "Old contact messages could not be deleted. Orders, memberships and receipts were handled."
After: "Old questions and messages could not be deleted. Orders, memberships and receipts were handled."

## Checks

- vitest: lib/guide, order-maintenance, app/admin/signal-guide, the submissions manager, cron-runs and lib/email: 31 files, 356 tests pass. lib/legal, retention and the cron route rerun after the date change: 3 files, 29 tests pass.
- eslint clean on the changed files.
- tsc: one error, in `app/api/og/blueprint/[league_id]/[roster_id]/card.tsx` (another agent's file). None in these files.
- Not checked in a browser or with a screen reader.

## Noticed, not fixed

- The privacy page says material changes are highlighted on the homepage or in an in-app notice before they take effect. Nothing here adds one.
