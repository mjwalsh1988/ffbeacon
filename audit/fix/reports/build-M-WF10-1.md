# Build M-WF10-1 (audit 343, 250, 344, 345)

## 343: contact messages cannot be published

- `app/admin/signal-guide/actions.ts`: createEntryFromSubmission refuses a row whose stored page_key is contact, about or author. denySubmission now stamps resolved_at and only changes a waiting row.
- `app/admin/signal-guide/[pageKey]/page.tsx`: no accept form for a message (old email links); a note links to the list.
- `components/admin/guide-submissions-manager.tsx`: messages get "Reply by email" and "Mark as handled" in place of "Accept & answer" and "Deny".
- `app/api/guide/submit/route.ts`, `lib/email/guide-emails.ts`: the owner email for a message links to the list.
- Design choice: "handled" is stored as status denied (no new status, no database change for this issue). The screen says "Handled" for message rows.

New or changed sentences:
- "This is a contact message, so it cannot be published." / "Reply to it or mark it as handled in the list."
- "That is a contact message, so it cannot be published."
- "Reply by email", "Mark as handled", "Mark as handled: message from {name}", "Reply by email to {name}", "Message from {page}", "Marked the message from {name} as handled.", "Could not mark as handled: {error}", "Deleted the message from {name}.", "Delete this message permanently? This cannot be undone."
- Reply subject: "Your message to FF Beacon"
- Owner email: "Open the list to reply by email or mark it as handled:"

## 250: a failed read is not an empty queue

- `app/admin/signal-guide/submissions/page.tsx`: alert "The messages could not be loaded. Reload to try again."
- `app/admin/signal-guide/page.tsx`: a failed count reads "Waiting count: Not available".
- BEAM pages no longer exist.

## 344: the published answer is emailed once

- `actions.ts`: after accept, claim answer_email_claimed_at (update where null), then send. A failed claim sends nothing.
- `guide-emails.ts`: buildPublishedAnswerEmail. It carries the answer text only, never the question heading (it starts as the visitor's own text) or their name.
- `components/admin/guide-answer-email-notice.tsx` (new) and `guide-submission-accept-form.tsx`: the landing page says whether the email went.
- A failed send is not retried; the owner writes by hand (address is under Handled).

New sentences:
- Subject "Your question has an answer | FF Beacon"; heading "Your question has an answer"; preheader "We published an answer to the question you sent."
- "You asked a question through the guide on FF Beacon, and we have published an answer."
- "The answer is also in the guide on every page of FF Beacon." / "The answer is also in the guide on the {page} page of FF Beacon."
- "Have a follow-up? Reply to this email."
- "Answer published and emailed to the person who asked."
- "Answer published, but the email was not sent. Write to the person who asked." / "Find their address under handled"

## 345: 12 month deletion and finding old messages

- `lib/guide/retention.ts` (new): counts, logs the count, then deletes contact-form rows that are not pending and were handled (resolved_at, else updated_at) over 12 months ago.
- `app/api/cron/order-maintenance/route.ts`: runs it hourly as its own settled step; result field contactMessages.
- Submissions page: Waiting and Handled views, search by name, email or message text, delete on every row, paged read past 1,000.
- `app/privacy/page.tsx`: "Messages you send through a contact form: deleted 12 months after we mark them handled. Questions you send through the guide: until we delete them." The rest of the item and the effective date are unchanged.

New admin sentences:
- "Questions and messages" (h1 and card), title "Questions and Messages | Signal Guide"
- "Guide questions and contact form messages from visitors."
- "Guide questions can be published as an answer. Contact messages are private: reply by email, then mark them as handled. A handled contact message is deleted 12 months later."
- "Waiting", "Handled", "Search by name, email or words in the message", "Search"
- "{n} waiting." / "{n} handled." / "{n} {view} matching "{q}"." / "The newest 200 are shown. Search to find an older one."
- "Nothing matches that search." / "Nothing is waiting. New questions and messages appear here." / "Nothing has been handled yet."
- "Published {date}", "Denied {date}", "Handled {date}"

Reading of the owner note: "contact messages" taken as the contact, about and author forms. Guide questions are not auto-deleted. The owner can widen this.

Read-only check (2026-12-26): 3 rows, all pending (2 contact, 1 guide). The first run deletes nothing.

## DATABASE STEP

`supabase/migrations/0425_guide_answer_email_claim.sql` (adds answer_email_claimed_at; RLS unchanged). Apply BEFORE the deploy, then regenerate types; the two `as never` casts in sendAnswerOnce can then go. No row count needed. Not applied.

## Tests

New: `app/admin/signal-guide/actions.test.ts`, `lib/guide/retention.test.ts`, `components/admin/guide-submissions-manager.test.tsx`. Extended: `lib/email/guide-emails.test.ts`, `order-maintenance/route.test.ts`. Updated for new props: `lib/lost-connection.test.tsx`.
Targeted vitest: 32 files, 329 tests pass (earlier wider run incl. account deletion: 366 pass). ESLint clean on changed files. tsc: no errors in these files; errors remain in other builders' files (membership settings actions.test, membership fulfillment.test, ranking-boards/settings.ts).
Not checked in a browser or with a screen reader.

## Noticed, not fixed

- `components/signal-guide/submit-question-form.tsx` says "Sharing it guarantees a response from our team." A denied question still gets no email. Proposed: "Add your email and we'll send you the answer if we publish one." Owner's call; not changed.
- `[pageKey]/page.tsx` ignores read errors on entries and on the submission.

## Review fixes

Applies review-M-WF10-1.md, findings 1 to 10. Where this differs from the text above, this section is right.

1. The form used is now stored: new column kind ('question', 'message' or null) in 0425. Publishing, the answer email, the confirmation wording and the deletion read it, never page_key. The contact panel sends "message", the guide form "question". A page with no contact form can only be "question". An old open tab on About, contact or author saves null. A null row is private, cannot be published and is never deleted. New file lib/guide/form-kind.ts. page_key still says which pages have a contact form (intake and the suspended account rule only).
2. Final sentences:
   - Email hint: "Add your email and we'll send you the answer if we publish one."
   - Success: "Thanks, {name}. We read every question. If we publish an answer, it goes in the guide." plus, with an email, "We will also email it to you."
   - Form intro: "Didn't find what you needed on {page}? Send us your question."
   - Confirmation email and preheader: "We read every question. If we publish an answer, we will email it to you." / "We got your question. If we publish an answer, we will email it to you."
3. A cleanup failure alone is now a failed step: "Old contact messages could not be deleted. Orders, memberships and receipts were handled. {detail}". The route answers 200 and the run is recorded as an error. Admin description: "Then it emails the owner once about donation receipts that have not gone out after an hour. Last, it deletes contact messages handled more than 12 months ago. If the error is only about donation receipts or contact messages, orders and memberships were still handled."
4. Deny or handled on a closed row: "That was already handled. Reload to see it."
5. Accept moves the row off pending first, then publishes, and puts it back if publishing fails. Two accepts give one entry and one email.
6. "Answer published, but we could not confirm the email was sent. Write to the person who asked."
7. A null count reads "Not available".
8. The cutoff clamps to the month's last day.
9. Privacy, Resend item: "... a payment, a cancellation, a plan change or the end of a membership, and confirmations and answers to questions you send us."
10. Tests added for the cron step, the submissions page (failed read, handled search), kind at intake, and the items above.

Other new sentences: "It is not known which form sent this, so it cannot be published." and "Sent from {page}, form not recorded".

### DATABASE STEP (replaces the one above)

Apply 0425_guide_answer_email_claim.sql BEFORE the deploy. Without it the new code cannot save a contact message or question. Then regenerate types. After the deploy, run its update statement once more, to label rows the old code saved in between.

Existing rows: kind = 'question' for every page except about, contact and author; those three stay null. Read-only count on 2026-12-26: 3 rows, all pending: question 1 (league-pulse), null 2 (about 1, author 1). The first cron run deletes nothing.

The 2 null rows never expire. The owner can read them and delete them in admin.

### Checks

38 test files, 448 tests pass. tsc clean for the whole tree. ESLint clean on changed files. Not checked in a browser or with a screen reader.

## Second review fixes

1. A row with no recorded form says in admin, waiting or handled: "This one is not deleted automatically. Delete it when you are done with it." Privacy sentence, final: "Messages you send through a contact form: deleted 12 months after we mark them handled, unless we did not record which form sent them. Those, and questions you send through the guide, are kept until we delete them."
2. If publishing and the put-back both fail: "The answer was not published, and the question could not be put back in the waiting list. Find it under handled." An accepted question with no linked entry reads "Accepted {date}, no linked answer. Check the guide on that page. If the answer is not there, add it and write to them."
3. Comment in submit-question-form.tsx corrected.
4. The search now filters in the browser as you type. No form, no Search button, nothing in the URL. The count line is "{n} waiting." or "{n} handled.", with " matching your search" while searching, and no longer repeats the typed words.

Release step for the owner: read the two rows with no recorded form and delete them once answered. Do not label them by guess.

Tests added for 1, 2 and 4. 33 files, 344 tests pass. tsc and ESLint clean. Not checked in a browser or with a screen reader.
