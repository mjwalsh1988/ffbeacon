# Second review M-WF10-1 (audit 343, 250, 344, 345)

Verdict: the migration, the scheduled deletion and the once-only email are safe. Fix finding 1 before commit, because it makes a privacy sentence untrue for two real people. No high, 1 medium, 3 low. All ten findings of the first review are applied.

## Findings

### 1. Medium. A message whose form was not recorded is said to expire, and never does

Where: `app/admin/signal-guide/submissions/page.tsx:112-116` and `:94`, `components/admin/guide-submissions-manager.tsx:133-146`, `app/privacy/page.tsx:689-690`.

What is wrong: a row with kind null is kept forever on purpose. Nothing tells the owner. The admin page says "A handled contact message is deleted 12 months later", the row offers "Mark as handled" and then reads "Handled {date}", exactly like a message that will expire. The privacy page says messages sent through a contact form are deleted 12 months after they are handled.

Failure case: 2 of the 3 live rows are null (about 1, author 1). The owner replies, presses Mark as handled, and reasonably expects them to go in 12 months. If either came from the contact form, the name, email and text stay for good and the privacy sentence is false for that person. The same holds for any About, contact or author message saved by the old code before the deploy, or sent from an old open tab after it.

Fix: on a row with `formUnknown`, waiting or handled, add the line "This one is not deleted automatically. Delete it when you are done with it." Add a test for it. At release, the owner should also read the two rows and delete them once answered. Do not set them to 'message' by guess: a guide question would then expire.

### 2. Low. A question can be left marked Published with no answer behind it

Where: `app/admin/signal-guide/actions.ts:411-418`.

What is wrong: accept now moves the row off pending first. If saving the entry fails and putting the row back also fails (one database outage can do both), the result is only logged.

Failure case: the owner reads "Could not create the entry. Please try again." The retry says "That question was already handled." The Handled view says "Published {date}". No answer exists and no email went. A function stopped between the two writes leaves the same state.

Fix: when `backError` is set, return a different message: "The answer was not published, and the question could not be put back in the waiting list. Find it under handled." In the list, show an accepted question with no `resolved_entry_id` as "Accepted {date}, no linked answer". That wording is also true if the entry was later deleted (the link is set to null then) or the link update failed.

### 3. Low. A comment still states the old promise

`components/signal-guide/submit-question-form.tsx:16`: "Email is optional; providing it guarantees a reply." This is the promise that was removed. Change it to "a published answer is emailed to it."

### 4. Low, optional. A searched email address goes into the page address

`app/admin/signal-guide/submissions/page.tsx:135`. The search is a GET form, so finding someone's message by email puts that address in the URL, the browser history and the host's request log. The page exists to honor deletion requests, so keeping a copy there works against it. Filtering in the browser or a POST would avoid it. Admin only, so it can wait.

## 1. Migration 0425

Dry run: done on the live project in one call, begin to rollback, with a 3 second lock limit. Afterwards the table still had 12 columns and 3 rows, so nothing persisted.

- Before: 3 rows, all pending, none with resolved_at: about 1, author 1, league-pulse 1.
- After the update inside the transaction: league-pulse is 'question'; about and author are null. This matches the builder.
- A second run of the update changed 0 rows.
- An insert shaped like the old code's (no kind) succeeded and stored null. So it is safe to apply before the deploy: both columns are nullable with no default, and the check constraint accepts null.
- Classification is right: the contact form appears only on About, contact and the author page, so a row from any other page came from the guide form.
- Rerun after the deploy: it labels only null rows from pages with no contact form. The new code always stores 'question' for those, so the rerun touches only rows the old code saved in between. It cannot overwrite a set value or label a contact page row. Safe and idempotent.
- Order matters: with the new code live and no column, every guide and contact submission would fail to save. Apply first, then deploy.
- Access: RLS is on, with one policy, service_role only. As anon and as authenticated, inside the dry run, 0 rows were visible. No function, grant or policy is created, so search_path and new grants do not apply. anon and authenticated still hold Supabase's default table grants from 0079; RLS is what blocks them. That is older and unchanged.
- The matrix comment is present and correct.
- After it is applied, regenerate types. The `as never` casts in actions.ts, route.ts and retention.ts can then go.

## 2. The scheduled deletion

- The delete requires all of: kind = 'message'; status accepted or denied; resolved_at earlier than the cutoff, or resolved_at null and updated_at earlier than the cutoff.
- It cannot match a guide question, a null row or a waiting row. It touches no other table. The link to guide_entries runs from the submission to the entry, so a published answer cannot be removed by it.
- "Handled" is resolved_at, written from the server clock when the owner presses the button. No client value reaches it, and a second press cannot restamp it. A row put back to waiting has it cleared. updated_at is never null, and the old deny code did stamp it, so the fallback cannot be early. New code can only create a 'message' row that is closed with resolved_at set, so the fallback is a safety net.
- Count and delete use the same filters. The count is logged first, and an error or null count stops before the delete.
- A failure cannot stop the other steps: it runs last and is settled on its own. Alone, it becomes a failedSteps entry, which records the run as an error with its own text and a 200 answer. The "can be charged again" text now excludes it.
- If billing also fails, the run throws with all reasons joined, which is correct.
- Rows matching today: 0, confirmed in the dry run.

## 3. The answer email

- Two guards: only one request can move the row off pending, and the claim is a single update where the column is null. Two presses give one entry and one email.
- A failed claim sends nothing and tells the owner to write by hand. A failed or timed out send keeps the claim, so there is never a second copy, and the notice says it could not be confirmed.
- With no email key nothing is sent, nothing throws, and the owner is told.
- It holds the owner's answer (escaped), fixed text and the registry page title. No name, question or address. The answer box starts empty, so visitor text cannot get in unless the owner types it.
- One recipient, taken from the stored row and never from the request. The address is not returned by the action, not in the redirect, and masked in the logs.

## 4. The form sentences

- True in each branch: "if we publish one" covers denied; the success text adds the email line only when an address was typed; the confirmation email makes the same conditional promise.
- The contact form gets the message wording, not the question wording. A null row is worded as a message, which is the safe side.

## 5. Privacy page

- "Deleted 12 months after we mark them handled" and "until we delete them" match the code, except for finding 1. The Resend item now lists confirmations and answers. The account deletion sentence is unchanged and still true.
- For the owner, not a fault in this batch: the notification email sent to the owner's inbox holds the whole message, and the cleanup does not reach it.

## 6. Admin find and delete

- The page and both actions call requireAdmin on the server before any read or write.
- Delete takes one id and acts only on guide_question_submissions, so it cannot remove a guide entry or anything else. Any kind of submission can be deleted by hand, waiting or handled, which is what the owner asked for. It has a confirm step.
- The search is applied in code, so typed words never enter a database filter.

## Checks run

- vitest on the batch's areas: 24 files, 255 tests pass. tsc clean for the whole tree. No non-ASCII characters in the main batch files.

## Not checked

- A browser, a screen reader, or a real email send.
- The retention filter through the live API, since the column does not exist yet. The same condition ran as SQL in the dry run.
