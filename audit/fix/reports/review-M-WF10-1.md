# Review M-WF10-1 (audit 343, 250, 344, 345)

Verdict: changes needed before commit. The deletion is safe for unhandled messages and for published answers, and it deletes nothing today. The email claim is atomic. The main fault is how the code decides what is a contact message. No high findings, 3 medium, 7 low.

## Findings

### 1. Medium. A guide question asked on About or an author page is treated as a private contact message

Where: `lib/email/guide-emails.ts:39-44` (CONTACT_PAGE_KEYS), used by `lib/guide/retention.ts:27` and `:42`, `app/admin/signal-guide/actions.ts:366`, `app/admin/signal-guide/submissions/page.tsx:77`, `app/admin/signal-guide/[pageKey]/page.tsx:128`.

What is wrong: page_key says which page the sender was on, not which form they used. `about`, `contact` and `author` are also guide pages (`lib/guide/registry.ts`), and the guide launcher is mounted on every page (`app/layout.tsx:299`). It shows wherever the page has published entries. The live database has 4 published entries for about and 4 for author (0 for contact). The guide's question form there posts the same page_key as the contact form. The wrong wording existed before; this batch makes it matter, because the key now decides publishing and deletion.

Failure case: a visitor on /about opens the guide, sends a question and leaves an email. The form says an answer will be added and sent. In admin it is "Message from About", cannot be published, never gets the answer email, and is deleted 12 months after it is handled. The privacy page says guide questions are kept "until we delete them".

Fix: record which form was used. Migration 0425 is not applied yet, so add a column there, for example `kind text not null default 'question' check (kind in ('question','message'))`, and set the existing about, contact and author rows to 'message' (2 rows today; record the count first). ContactPanel sends the kind and the route validates it. The refusal, list label, email wording and retention filter then read the stored kind. Default an absent kind to 'message' for the three contact keys, so an old open tab cannot make a private message publishable. Keep the suspended-account rule working for contact forms. Add a test: an about question can be published and is not in the retention filter.

### 2. Medium. The guide form still promises a reply that a denied question never gets

Where: `components/signal-guide/submit-question-form.tsx:214-215`. The builder left it open.

It says: "Add your email and we'll reply with the answer once it's ready. Sharing it guarantees a response from our team." Denying sends nothing, so this is false in that branch, and it is the promise #344 is about.

It should say: "Add your email and we'll send you the answer if we publish one."

Three more sentences make the same promise and should change with it:
- Same file, line 117: "We will add a clear answer to the Signal knowledge base." and "Because you shared your email, we will also reply directly once it is answered." Suggested: "We read every question. If we publish an answer, it goes in the guide." and, with an email, "We will also email it to you."
- Same file, line 152: "Send your question and we'll add it to the Signal knowledge base." Suggested: "Send us your question."
- `lib/email/guide-emails.ts:82` and `:91` (the confirmation email) and its preheader at `:99`. Suggested: "We read every question. If we publish an answer, we will email it to you."

### 3. Medium. A failed message cleanup would show the owner a false warning about charging members

Where: `lib/cron-runs.ts:449-454`, not updated by this batch.

What is wrong: the admin description of Order maintenance ends "If the error is only about donation receipts, orders and memberships were still handled. Otherwise, while it fails, a refunded or canceled member can be charged again." A retention failure now fails the run, so that text would be false for it. The description also does not mention that this job deletes messages.

Failure case: the count or delete fails for a day. The job is red every hour and its text says members can be charged again, though that part ran.

Fix: add "It also deletes contact messages handled more than 12 months ago." and change the condition to "If the error is only about donation receipts or contact messages, orders and memberships were still handled."

### 4. Low. Deny and Mark as handled report success when nothing changed

`app/admin/signal-guide/actions.ts:307-319`. The new `.eq("status", "pending")` is right, but zero changed rows still returns ok. Case: a question is published in one tab, then denied in an old tab. The screen says "Denied the question from Ana" while the answer is live. Fix: add `.select("id")` and return "That was already handled. Reload to see it." when no row comes back. Test it.

### 5. Low. Two accepts send one email but still publish two entries

`actions.ts:359-405`. This is an older race, but the same two presses the email claim guards against. Both requests read "pending" and both insert. The update to accepted has no pending filter, so it can also overwrite a deny. Related: if that update fails (`:401`), the email goes out, the row stays waiting, and a second accept publishes a duplicate and says nothing about email. Fix: claim the row first (update to accepted where status is pending, returning id), then insert, and set it back to pending if the insert fails. The builder's double-accept test should then expect one insert.

### 6. Low. "The email was not sent" can be untrue after a timeout

`components/admin/guide-answer-email-notice.tsx:15`. `sendEmail` gives up after 10 seconds, and the provider may already have taken the message. Keeping the claim is the right choice, since releasing it could send twice. Suggested: "Answer published, but we could not confirm the email was sent. Write to the person who asked."

### 7. Low. The admin landing page can still show a failed count as nothing waiting

`app/admin/signal-guide/page.tsx:35`. `pendingError ? null : (pendingCount ?? 0)` turns a null count with no error into 0. The retention code treats a null count as a failure, and this should match: `pendingError ? null : pendingCount`.

### 8. Low. The 12 months can be one day short on February 29

`lib/guide/retention.ts:18-19`. On 2028-02-29, going back 12 months gives 2027-03-01, so a message handled early on 2027-03-01 is deleted a day early. Fix: clamp to the last day of the target month, or accept it. Add a test if fixed.

### 9. Low. The privacy page does not list this email use

`app/privacy/page.tsx:590-594`. The Resend item lists what it delivers and leaves out replies to guide questions and contact messages. The confirmation gap is older; the answer email is new. Fix: add "confirmations and answers to questions you send us". The effective date is already 2026-12-26 and is to be set to the release day.

### 10. Low. Tests leave two rules unproved

- `app/api/cron/order-maintenance/route.test.ts:57-61` checks only the 500 when the message step fails. It should also check that orders, membership and donations were called.
- No test covers the submissions page: the failed-read alert (#250) or the handled view and search (#345).

## The deletion, checked in the code and the live database

- Rows it can delete: page_key in contact, about or author, status accepted or denied, and resolved_at more than 12 months ago (or updated_at when resolved_at is null). Nothing else. Finding 1 is the one way a wrong kind of row gets in.
- "Handled" means the owner pressed Mark as handled (stored as denied), or an older contact message that was published before this change. The 12 months run from resolved_at, which is now stamped on that press. No trigger touches updated_at.
- An unhandled message is never deleted: both the count and the delete require accepted or denied.
- A published guide answer is never deleted: answers live in guide_entries. The foreign key goes from the message to the answer, so deleting the message leaves the answer.
- The count is logged before the delete, and a failed or null count stops before the delete.
- A failed delete cannot stop the other cron steps: it runs last and is settled on its own. It does mark the whole run failed (finding 3).
- First run today: 0 rows match. The table has 3 rows, all pending: about 1, author 1, league-pulse 1. The build report's "2 contact, 1 guide" agrees.
- Admin find and delete: the page and both actions call requireAdmin on the server. The table is service role only, with one policy.
- The privacy sentence matches the code for contact form messages. It is wrong only for finding 1.

## Owner decision: should guide questions expire too?

The builder's limit follows the owner note, which says "contact messages". The brief's problem statement also covers names, emails and messages from the guide form, and those still have no end date. The privacy page says so honestly. This is an owner decision, not a fault. Recommended: yes, delete a guide question's row 12 months after it is published or denied. The published answer stays.

## Also confirmed

- 344: the claim is one conditional update (where the column is null), so only one request can win. A failed claim sends nothing. A failed send keeps the claim and tells the owner to write by hand. With no email key, nothing is sent, nothing throws, and the owner is told it was not sent. That claim is also kept, so it is not retried.
- 344: the email holds the owner's answer (escaped), fixed text and the page title. It has no name and no question. It has one recipient, and the address appears only on admin pages.
- 343: refusal reads the stored page_key, and old email links show no publish form. Nothing public reads this table, in any status. No notice is sent on deny or handled.
- 250: a failed list read shows an alert. The list reads past 1,000 rows in a stable order.
- Admin pages are not measured by Google Analytics, so a searched email address does not reach it.
- Migration 0425: adds one nullable column, access unchanged, and must be applied before the deploy.
- Checks run: 32 test files, 329 tests pass. Typecheck clean for the whole tree. ESLint clean on the batch files. No guard test or allow list changed.

## Not checked

- Browser, screen reader, or a real email send.
- The retention filter against the live API. The same filter shape is already used in `lib/calculate-trends.ts:193`; I ran the equivalent condition as SQL.
