Review L-WF05-1: admin orders, emails and files

Verdict: pass with 4 low findings. All six briefs are met. No high or medium finding.

Findings

1. Low, components/admin/attachment-uploader.tsx:56, 93 to 102 and 121. Remove does not
   clear retryFor, and onChange passes retryFor even when its row is gone. Case: press
   Retry on a file, cancel the file window, press Remove on that file, then attach a new
   file. The label now reads "Attach a file" and "Stop retrying" is not shown (both follow
   retryName), but the upload still goes to the removed row and answers "That file was not
   found." The second try works. This is the hidden retry mode #1317 asked to end.
   Fix: upload(file, retryName ? retryFor : null), and clear retryFor in remove when the
   removed id is the one being retried.

2. Low (accessibility, WCAG 2.4.3), components/admin/new-order-form.tsx:86 to 109 and 253.
   "Create a second order anyway" is removed the moment it is pressed, because create()
   clears duplicateOf. Keyboard focus falls to the page body. On success the page changes,
   but when the create fails the owner hears the alert with focus lost at the top of the
   page. Fix: when a create started from that button fails, move focus to the error
   paragraph (tabIndex -1 and a ref).

3. Low, app/api/orders/[order_id]/files/[deliverable_id]/route.ts:39. The 503 page always
   links to /my-beacon/orders/{id} as "Back to your order". The admin opens files through
   this same route (components/admin/deliverable-editor.tsx:320), and that page loads by
   owner only (loadOrderForOwner, then notFound), so for the admin the link is a 404 and
   the order is not theirs. Fix: when isAdmin and not the owner, link to
   /admin/orders/{id} with "Back to the order". The sign-in redirect stays as it is, since
   it is made before anything is known about the reader.

4. Low (tests). Three rules would still pass their tests if broken:
   - app/admin/orders/resend-email.test.ts: only E7 "card" is shown to be allowed. A rule
     that always refused E2, E5, E6, E7 "not-found", E9 or E10 would pass. Nothing checks
     that a failed event with a different extra stays unmarked, or that a receipt resend
     marks every failed receipt event.
   - app/admin/orders/complimentary-order.test.ts: the mock ignores every filter, so the
     duplicate check could drop the customer, league or roster filter unnoticed.
   - attachment-uploader has no test for the retry arguments or "Stop retrying".
   Fix: add an allowed case per template, a two-event marking case, a receipt marking case,
   an assertion on the filters used, and an uploader retry test (with finding 1's case).

Confirmed from the code
- File route: ownership or admin is still checked before a signed link is made; a customer
  still needs a published, ready file. A foreign or missing file is a 404. The signed-out
  redirect comes before any table read, so it does not show whether a file exists.
- No open redirect: next is built only from an order id that passed the hex and hyphen
  check, the login host is the request's own, and the login form runs next through
  safeRedirectPath. The order id in the 503 HTML passed the same check, so no injection.
- Failed reads and a missing storage link answer 503 with no-store.
- Duplicate check: filtered by customer, product, complimentary, league and roster, inside
  10 minutes, canceled orders left out. A different customer, team, league or product is
  not blocked, and the same one goes through on confirmation. Only team reviews can be made
  here, so league and roster name the subject. An order that was made but not marked paid
  is still caught. A failed check creates nothing.
- Every changed action calls requireAdmin first and validates its input.
- Resend rules follow the verifier: E2, E5, E6, E7 (card while unpaid), E9 and E10.
  "Not received" clears customer_reported_paid_at before its email, so refusing E6 and E7
  once the customer reports again does not block a true E7. The original status is kept, and
  the failed-delivery reads use status, so resentAt does not disturb them.
- Customer timeline: hides only failed and skipped messages; the admin view still shows all
  with their state. A resend of a typed message marks the matching row sent. The order's
  visible events are not filtered.
- Note: saved on the created event, and sendReceipt looks for a note and not an object.
- Retry: name compared after the same cleaning, type compared, both on the server.
- lib/signal-scout/streaks.ts holds one import and one displayedDailyStreak: the incident
  in the build report left no damage there.
- No migration, guard test or allow list touched. Copy is plain ASCII and true.

Checks
- vitest on the unit's areas plus order-pages-auth, suspension-coverage and
  lost-connection-review: all passed.
- lib/signal-scout/round-engine.test.ts has 7 failures ("supabase.rpc is not a function",
  migration 0447 work). Another unit's, in progress.
- tsc: errors only in lib/league-relay/post.ts and
  lib/would-you-rather/discord-ingest.test.ts, both outside this unit.

Not checked
- Nothing was run in a browser or against the live database.
