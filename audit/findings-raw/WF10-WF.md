Reviewed: 61 files, 9742 lines. Skipped: the parts of BEAM that only read public data and work out answers (lib/beam/capabilities, lib/beam/answers, lib/beam/interpret, lib/beam/stats, lib/beam/projections, lib/beam/clock.ts, lib/beam/examples.ts), components/beam/beam-answer-card.tsx, beam-clarify.tsx, beam-panel.tsx and beam-launcher.tsx, components/signal-guide/guide-panel.tsx, the BEAM aliases admin page and manager, and all test files (names or search hits only). Read in part: app/privacy/page.tsx, app/api/cron/recalculate-derived/route.ts, app/api/cron/league-view-alerts/route.ts, components/admin/beam-settings-manager.tsx.

## Flow map

Guide questions and contact messages

1. A visitor fills in the contact form (components/contact-panel.tsx:53, used on /contact, /about and /author/michael) or the "Ask the Signal team" form in the guide panel (components/signal-guide/submit-question-form.tsx:73). The guide form fills in a signed-in reader's own name and email from app/api/guide/viewer/route.ts:12.
2. Both post to app/api/guide/submit/route.ts:70. Checks in order: same origin (:71), hidden bot field (:86), length and shape (:90, lib/guide/validate.ts:76), suspended account for guide questions only (:102), then a count of recent rows from the same network (:111).
3. The row is written with the service role to guide_question_submissions (:142). The table has row level security on and only a service role policy (supabase/migrations/0079_signal_guide_global_and_submissions.sql:71). It stores name, optional email, the text, the account id if signed in, and a hash of the network address.
4. After the response, one email goes to the owner and, if an address was typed, one goes to that address (:178 to :208, lib/email/guide-emails.ts:80 and :117, lib/email/send.ts:72). Results are not checked.
5. The owner reads pending rows at /admin/signal-guide/submissions (app/admin/signal-guide/submissions/page.tsx:21) and denies, deletes or accepts them (app/admin/signal-guide/actions.ts:295, :309, :324). Accepting publishes a guide entry (:355) and then marks the row accepted (:370).
6. Guide content is served to everybody by app/api/guide/[pageKey]/route.ts:19 and kept in the edge cache.

Ask BEAM

7. The chat posts to app/api/beam/ask/route.ts:76. Checks in order: master switch (:79), custom header (:86), declared size (:94), length (:112), suspended account (:118), a per-person limit (:148), a limit for all guests or all members (:169). Both limits refuse when the database cannot answer (:278).
8. The engine works out an answer from the site's own data (lib/beam/engine.ts:105) and logs the question with contact details removed (lib/beam/log.ts:67) to beam_queries, which only the service role can reach (supabase/migrations/0196_beam_queries.sql:71).
9. There is no AI cost. The engine always uses the built-in interpreter (lib/beam/engine.ts:122), and nothing in lib/beam calls an AI provider. The stored "llm" strategy is not read by the engine.
10. "Help BEAM learn this" posts to app/api/beam/learn/route.ts:100: switch, same origin, size, bot field, validation, suspended account, a per-person limit that refuses on failure (:152), a check that the logged question belongs to the sender (:193), the insert (:210), then emails to the owner and to the typed address (:240).
11. The owner reads these at /admin/beam/requests and /admin/beam/gaps. Every admin page and action checks for an admin itself (lib/admin-auth.ts:47).
12. Migration 0397 stored the BEAM master switch as off. Whether it is on today is in the database and was not checked.

Browser error reports

13. instrumentation-client.ts:74 listens for errors in production only and sends at most three per page load, plus one that is not ours.
14. app/api/client-errors/route.ts:76 checks same origin, size, an exact shape and suspended accounts, removes emails and query strings again (:92), claims limits per network and for the site (:102 to :121, all refuse on failure), then inserts to client_error_reports (:130). The answer is always 204.
15. lib/client-errors/alert.ts:90 emails the owner at most once per error and page in 6 hours, 2 a day from one network and 10 a day in all.
16. Reports older than 90 days are deleted by app/api/cron/league-view-alerts/route.ts:197. No admin page reads this table.

Checked and found sound: visitor text is drawn as plain text in the admin pages reviewed (no raw HTML is used in the BEAM, guide or matching admin folders), every visitor value placed in an email body is escaped (lib/email/layout.ts:55, :197 and :252), the three visitor tables have no policy for visitors, the player search builds its filter only from letters, digits and spaces (lib/beam/resolve/player.ts:154), and the error report route holds up well.

## Manual test steps

These all write to the live database. Note each one so it can be deleted afterwards.

1. Send a message on /contact with a name and your own email. Writes one guide_question_submissions row. Sends two emails: one to the owner address, one to you.
2. Send one with no email. Writes one row and sends one email, to the owner.
3. Send a guide question from the guide panel on /rankings. Writes one row and sends the "question" wording.
4. Send a sixth message within ten minutes. It should be refused with a "several messages" notice, with no row and no email.
5. Open /admin/signal-guide/submissions, press Accept on a test guide question, and publish. This writes a guide entry the public can see and marks the row accepted. No email goes to the person who asked (see WF10-WF-02). Delete the entry afterwards. Do not do this with a contact message.
6. Deny and delete the other test rows from the same page. Accepted and denied rows leave the page, so those can only be removed in the database.
7. If BEAM is switched on, ask it something it cannot answer. Writes one beam_queries row and a rate limit counter. Then send the "Help BEAM learn this" form with your own email. Writes one beam_learning_requests row and sends two emails.
8. Set that request to Shipped at /admin/beam/requests. It updates the row. No email is sent.
9. Browser error reports have no safe button to press. Any real error on the live site writes a client_error_reports row and may email the owner.

## Findings

### WF10-SEC-01
- Category: Security
- Severity: High
- Title: The contact form's sending limit can be skipped, and each message sends real email
- What is wrong: The contact and guide forms allow five messages in ten minutes from one network, but the check counts saved rows first and saves the new one later. Many requests sent at the same moment all see a low count and all pass. If the count itself fails, the form also treats that as zero and lets everything through. Each accepted message sends up to two emails from the site's own address, so a script could flood the owner's inbox and use up the email allowance that order and membership emails also depend on.
- Location: app/api/guide/submit/route.ts:113 to :118 and :142; emails at :178; compare app/api/beam/learn/route.ts:268 to :286 and lib/rate-limit-claim.ts:36
- Evidence: `const { count } = await admin` drops the error, then `if ((count ?? 0) >= RATE_MAX)`. The count and the insert are separate calls with nothing holding them together. The origin check stops other websites, but a script can set that header itself.
- How checked: code trace only
- Proposed fix: Replace the count with claimRateLimitSlot (one atomic step that refuses on failure), keyed to the network with hashClientIp, 5 per 600 seconds. Add a second claim with a shared key as a daily ceiling for the whole site.
- What the fix could break: If the limit check is unavailable, real messages are refused until it recovers. The error text should then give the direct email address. A site-wide ceiling set too low could block real people on a busy day.
- Needs database change: no
- Effort: small
- Confidence: high, the read and the write are plainly separate and the error is ignored

### WF10-SEC-02
- Category: Security
- Severity: Medium
- Title: Anyone can make the site email a stranger with text they wrote
- What is wrong: The contact, guide and BEAM feedback forms send a confirmation to whatever address is typed, with no proof that it belongs to the sender. The email carries the sender's own words, up to 2000 characters, under the FF Beacon name and logo. Someone could use this to send spam or scam links that look like they come from the site, which could also hurt delivery of real order emails.
- Location: app/api/guide/submit/route.ts:193 to :205; app/api/beam/learn/route.ts:251 to :261; lib/email/guide-emails.ts:49, :53 and :84; lib/email/beam-emails.ts:31 to :40
- Evidence: `to: v.value.email` uses the typed address, and `{ label: "Your message", value: data.question }` puts the typed text in the email. HTML is escaped, but many mail apps turn a plain web address into a link by themselves.
- How checked: code trace only
- Proposed fix: Take the visitor's own text, and the name in the heading, out of the confirmation, leaving a fixed "we got your message" note. Also limit confirmations to one or two a day per recipient, with the address hashed as the limit key.
- What the fix could break: People would no longer get a copy of what they sent. The pages that promise a confirmation stay true.
- Needs database change: no
- Effort: small
- Confidence: high, both routes send to the unverified address with the typed text

### WF10-WF-01
- Category: Write flow
- Severity: Medium
- Title: Private contact messages land in a queue whose main button publishes them
- What is wrong: Messages from the contact, about and author pages go into the same list as guide questions. The owner email says "Review this message", but the link opens a form headed "Answer this community question", with the private message already filled in as the public question and a "Publish answer" button. There is no "replied" or "done" choice, only publish, deny or delete. A privacy request or bug report could be published on the site by mistake.
- Location: app/admin/signal-guide/[pageKey]/page.tsx:124 and :148; components/admin/guide-submission-accept-form.tsx:47, :94 and :231; components/admin/guide-submissions-manager.tsx:146 to :174; lib/email/guide-emails.ts:35 and :134
- Evidence: `const [heading, setHeading] = useState(questionText);` and no check of isContactMessage anywhere in the admin pages or actions.
- How checked: code trace only
- Proposed fix: In the admin list, use isContactMessage(page_key) to label these rows as messages, and give them "Reply by email" and "Mark as handled" in place of "Accept and answer". Refuse them in createEntryFromSubmission. Point the owner email for messages at the list.
- What the fix could break: If the owner ever wants to turn a contact message into a guide entry, he would create the entry by hand.
- Needs database change: no, if "handled" reuses the existing denied status; yes if a new status is wanted, because the table only allows pending, accepted and denied
- Effort: medium
- Confidence: high, the forms and the shared table are explicit

### WF10-WF-02
- Category: Write flow
- Severity: Medium
- Title: People are promised a reply by email that nothing sends
- What is wrong: The guide form says leaving an email "guarantees a response", and the BEAM form says "We will email you when this one works". Publishing an answer or marking a request as shipped only changes the database. No email is sent and the owner is not reminded to write one. Once a question is accepted it also leaves the admin list, so the person's address is no longer shown anywhere.
- Location: components/signal-guide/submit-question-form.tsx:214 and :120; lib/email/guide-emails.ts:86; components/beam/beam-learn-form.tsx:107 and :207; app/admin/signal-guide/actions.ts:324 to :387; app/admin/beam/actions.ts:60 to :93; app/admin/signal-guide/submissions/page.tsx:28
- Evidence: Neither actions file imports or calls sendEmail. The list reads only rows where `.eq("status", "pending")`.
- How checked: code trace only
- Proposed fix: When a guide question with an email is accepted, send the published answer to that address after the save. Do the same when a BEAM request first becomes shipped. The smaller option is to soften the wording and show the address with a mail link on the "published" result.
- What the fix could break: Automatic emails could go out twice if a status is changed back and forth, so the send needs a "first time only" guard.
- Needs database change: no for the wording option; yes for a "replied at" column if the automatic send should be tracked
- Effort: medium
- Confidence: high on no automatic email; the owner may already reply by hand, which the code cannot show

### WF10-SEC-03
- Category: Security
- Severity: Medium
- Title: Contact messages are stored with a network fingerprint that can be undone
- What is wrong: Each contact or guide message is saved with a scrambled copy of the sender's internet address, next to their name and email. The scrambling uses no secret, so anyone holding the table could try every possible address and recover the real one. The BEAM form was fixed for exactly this reason, and this older form was not. The privacy page does not mention storing this with a message.
- Location: app/api/guide/submit/route.ts:42 to :44 and :150; app/api/beam/learn/route.ts:49 to :62; lib/rate-limit-actor.ts:69; supabase/migrations/0079_signal_guide_global_and_submissions.sql:54; app/privacy/page.tsx:182
- Evidence: `createHash("sha256").update(getTrustedClientIp(req))` has no salt. The BEAM route's own comment says an unsalted hash of an address "is reversible".
- How checked: code trace only
- Proposed fix: Use hashClientIp(req, "guide-submit") for new rows, clear the old values, and add a sentence to the privacy page. If WF10-SEC-01 is fixed with the shared limiter, the column could stop being filled at all.
- What the fix could break: Rows from before the change no longer match new ones, so a limit that still counts rows would forget the last ten minutes once.
- Needs database change: yes, a one-time update to clear the old ip_hash values
- Effort: small
- Confidence: high, the code and the project's own comment agree; only someone with database access could use it

### WF10-WF-03
- Category: Write flow
- Severity: Medium
- Title: Contact messages are kept forever, and answered ones cannot be found or deleted in the admin
- What is wrong: Names, emails and messages from the contact, guide and BEAM forms have no end date. The privacy page lists how long most things are kept but says nothing about these. Accepted and denied messages vanish from the admin list, so if someone asks for their message to be deleted the owner would have to do it in the database. Deleting an account removes only the link to the account, not the name or email in the message.
- Location: supabase/migrations/0079_signal_guide_global_and_submissions.sql:46 to :53; supabase/migrations/0197_beam_learning_requests.sql:35 to :43; app/admin/signal-guide/submissions/page.tsx:28; app/admin/signal-guide/actions.ts:294; app/privacy/page.tsx:658 to :724
- Evidence: A search for guide_question_submissions in app, lib and scripts finds no cleanup job. The account link is `on delete set null`.
- How checked: code trace only
- Proposed fix: Choose a period, for example 12 months after a message is handled, and delete older rows in the nightly cleanup. State it on the privacy page. Add an "answered and denied" view with a delete button.
- What the fix could break: Old messages would no longer be there to look back on.
- Needs database change: no for a cleanup done from code; the first run deletes old rows
- Effort: medium
- Confidence: high on the missing cleanup and the hidden rows; a manual habit outside the code cannot be seen

### WF10-WF-04
- Category: States and resilience
- Severity: Medium
- Title: If the message list fails to load, the owner is told there is nothing waiting
- What is wrong: The guide questions page and the BEAM requests page ignore a failed database read. They then show "No pending questions right now" or "Nothing waiting", which looks the same as an empty inbox. The waiting counts on both admin landing pages do the same and show zero. A real message could be missed, more so if its email also failed.
- Location: app/admin/signal-guide/submissions/page.tsx:25 and :42; app/admin/beam/requests/page.tsx:24 and :40; app/admin/signal-guide/page.tsx:20 and :34; app/admin/beam/page.tsx:43, :44 and :71
- Evidence: `const { data: rows } = await admin` followed by `(rows ?? []).map(...)`. The error is never read.
- How checked: code trace only
- Proposed fix: Read the error too, and show an alert such as "The messages could not be loaded. Reload to try again." On the counts, show "Not available" in place of 0.
- What the fix could break: Nothing expected.
- Needs database change: no
- Effort: small
- Confidence: high, the error is dropped in each place

### WF10-WF-05
- Category: Write flow
- Severity: Low
- Title: A failed email about a new message is not recorded anywhere the owner looks
- What is wrong: When a contact message arrives, the owner email is tried once and the result is thrown away. If the email service is down or refuses the message, the visitor still sees "Message sent" and the only trace is a server log line. The message is safe in the admin list, but that list is two pages deep. The typed address is also used as the reply address and is only loosely checked, so an odd one might get the owner's copy refused.
- Location: app/api/guide/submit/route.ts:178 to :208; app/api/beam/learn/route.ts:240 to :263; lib/email/send.ts:104 to :111; lib/guide/validate.ts:67
- Evidence: `await Promise.allSettled(tasks);` with no look at the results, although sendEmail returns ok true or false.
- How checked: code trace only
- Proposed fix: Check the owner email's result and try once more without the reply address if it was refused. Show the number of waiting messages on the main admin page.
- What the fix could break: A retry could send a second copy if the first was in fact accepted but timed out.
- Needs database change: no
- Effort: small
- Confidence: high that the result is ignored; medium on the refused reply address, which depends on the email service

### WF10-SEC-04
- Category: Security
- Severity: Low
- Title: A crafted email address can add hidden recipients to the owner's reply
- What is wrong: The admin pages turn the visitor's email into a click-to-write link without cleaning it. The email check allows characters such as a question mark, so a visitor could type an address that also fills in a blind copy, a subject or body text. If the owner clicks it and does not notice, his reply could be copied to someone else.
- Location: components/admin/guide-submissions-manager.tsx:96; components/admin/guide-submission-accept-form.tsx:101; components/admin/beam-requests-manager.tsx:104; lib/guide/validate.ts:67; lib/beam/validate.ts:18
- Evidence: The link is built as `mailto:${sub.email}`, and the check `/^[^\s@]+@[^\s@]+\.[^\s@]+$/` accepts an ending like "?bcc=name%40example.com".
- How checked: code trace only
- Proposed fix: Refuse the characters ? & % # , ; and angle brackets in the domain part of both email checks, and wrap the address in encodeURIComponent in the three links.
- What the fix could break: Very little. Encoding the @ sign is allowed in these links, but it is worth one click in the owner's mail app.
- Needs database change: no
- Effort: small
- Confidence: high that the link accepts it; what the mail app then shows varies

### WF10-WF-06
- Category: States and resilience
- Severity: Low
- Title: One failed read can hide the page guide for everybody for minutes
- What is wrong: When the guide content cannot be read, the site treats that as "this page has no guide" and tells the edge cache to keep that answer for five minutes, and to go on serving it for up to an hour while it refreshes. Visitors lose the Guide button, and with it the question form, until the cache turns over. The same cache means an entry the owner unpublishes can still be shown for a while.
- Location: lib/guide/queries.ts:52, :57, :64 and :83; app/api/guide/[pageKey]/route.ts:42 to :48; app/admin/signal-guide/actions.ts:37
- Evidence: `const { data: page } = await client` drops the error and `if (!page) return null;` follows. The route sends `s-maxage=300, stale-while-revalidate=3600` for null as well. The admin save refreshes only admin paths.
- How checked: code trace only
- Proposed fix: Throw on a read error in getPublishedGuideContent and have the route answer 503 with no-store. The launcher already stays hidden on a failed answer.
- What the fix could break: Any other caller of getPublishedGuideContent would need to handle the error.
- Needs database change: no
- Effort: small
- Confidence: high on the code; how often such a read fails is unknown

### WF10-WF-07
- Category: Write flow
- Severity: Low
- Title: Accepting the same question twice at once can publish it twice
- What is wrong: Accepting a question first checks that it is still waiting, then publishes the entry, then marks it accepted. Two tabs or two quick submissions can both pass the check and publish the same answer twice. If the last step fails, the owner is still told it worked, the question stays in the list, and it can be published again. Deny has no check at all, so an old tab can turn an accepted question into a denied one.
- Location: app/admin/signal-guide/actions.ts:341 to :349, :355, :370 to :382, and :299 to :302
- Evidence: The comment says the check "stops a stale review link", but the final update has only `.eq("id", submissionId)` and its failure is only logged.
- How checked: code trace only
- Proposed fix: Mark the row accepted first, only where status is still pending, and stop if no row changed. Then create the entry, and set the row back to pending if that fails. Add the same pending condition to deny.
- What the fix could break: If the server stops between the two steps, the question would be marked accepted with no entry.
- Needs database change: no
- Effort: small
- Confidence: high on the order of steps; unlikely in practice with one admin

### WF10-WF-08
- Category: Write flow
- Severity: Low
- Title: The admin says a BEAM request always shows the real question, and that is not always so
- What is wrong: The learning requests page tells the owner that the question shown is the one BEAM logged, "not text the submitter typed". When the question was not logged, or cannot be matched to the sender, the site saves the text sent with the form. A script can use that path to file any wording it likes, and the owner has no sign of which kind he is reading.
- Location: app/admin/beam/requests/page.tsx:67 to :69; app/api/beam/learn/route.ts:191 to :202
- Evidence: `let question = scrubQuestion(validated.value.question);` is kept whenever readLoggedQuestion returns nothing. The page does not read query_id.
- How checked: code trace only
- Proposed fix: Select query_id on the admin page and mark rows without one as "Not matched to a logged question". Correct the sentence at the top. Rows can also lose the link when the log is cleaned up, so the wording should allow for that.
- What the fix could break: Nothing.
- Needs database change: no
- Effort: small
- Confidence: high, the fallback is written out in the route

### WF10-WF-09
- Category: Write flow
- Severity: Low
- Title: Raising BEAM's question length in the admin does not take effect
- What is wrong: The admin can set the longest BEAM question anywhere from 40 to 500 characters. The chat box is fixed at 300, so a higher number changes nothing for visitors. The feedback form and the question log are also fixed at 300. A lower number does work, but the chat box still says 300 and the visitor learns the real limit only after sending.
- Location: components/admin/beam-settings-manager.tsx:187 to :191; components/beam/beam-chat.tsx:48, :102, :373 and :415; lib/beam/validate.ts:12 and :79; lib/beam/log.ts:28; supabase/migrations/0196_beam_queries.sql:37
- Evidence: `const MAX_LENGTH = 300;` in the chat, and `BEAM_QUESTION_MAX = DEFAULT_BEAM_SETTINGS.limits.maxQuestionLength` in the feedback check.
- How checked: code trace only
- Proposed fix: Cap the setting at 300 in the schema and the admin field, and pass the configured number to the chat box.
- What the fix could break: A stored value above 300 would fail the new check and BEAM would fall back to its defaults, which have it switched off. Check the saved value first.
- Needs database change: no, unless the saved value is above 300
- Effort: small
- Confidence: high, the fixed numbers are in the code

### WF10-WF-10
- Category: States and resilience
- Severity: Low
- Title: If the nightly cleanup of BEAM questions fails, nobody is told
- What is wrong: Logged BEAM questions are deleted after a set number of days, and the privacy page tells people 180. The nightly job ignores the error the database returns, so a cleanup that stopped working would look the same as one with nothing to do. The rate limit cleanup beside it has the same gap. The next block in the same file was written to avoid exactly this.
- Location: app/api/cron/recalculate-derived/route.ts:152 to :163 and :209 to :212; compare :192 to :195; app/privacy/page.tsx:232
- Evidence: `const { data } = await supabase.rpc("cleanup_beam_queries" as never, {` never reads the error, and a failed call of this kind returns an error and does not throw.
- How checked: code trace only
- Proposed fix: Read the error in each call and throw it inside the existing try block, as the neighboring block does, so it is at least logged.
- What the fix could break: Nothing. The failure is already caught and does not stop the job.
- Needs database change: no
- Effort: small
- Confidence: high, the error is not read
