Build report: L-WF10-1 (guide questions and contact email)

#1335 Accepting the same question twice: ALREADY FIXED, no change
Proof in app/admin/signal-guide/actions.ts (fixed in b86d51e1):
- :381 the destination page is checked before the row is claimed.
- :388-396 the row moves to accepted only where status is pending; no row means stop.
- :411-422 a failed insert sets the row back to pending with resolved_at null, and says
  when that also fails.
- :425-431 resolved_entry_id is a second update. A failure is logged, and the handled list
  (app/admin/signal-guide/submissions/page.tsx) shows "Accepted <date>, no linked answer.
  Check the guide on that page..." for that row.
- :315-320 deny has the pending condition.
- actions.test.ts already covers the rollback, the double accept and deny.

#1334 Failed owner email (BEAM part left out)
- app/api/guide/submit/route.ts: the owner email result is checked. When the visitor gave
  an address and the service answered with a 4xx "Resend error", it is sent once more
  without the reply address (so it falls back to the owner's own). No retry after a
  timeout, a 5xx or a missing key. The visitor's address is still in the email body.
- app/admin/page.tsx: new "Questions and messages" section under the hero with the count
  of pending rows and a link to the list.
- lib/email/send.ts was not edited: the status is already in the error string. The file
  has another builder's change in it.
- lib/guide/validate.ts is covered under #1118.
- New visible sentences:
  "Inbox"
  "Questions and messages"
  "Nothing is waiting."
  "<n> waiting."
  "The waiting questions and messages could not be counted."
  "Open questions and messages"

#1118 Hidden recipients in the reply link (BEAM files left out)
- New lib/mailto.ts: mailtoHref(address, subject?) encodes each side of the @ and keeps
  the @ literal.
- components/admin/guide-submissions-manager.tsx (two links) and
  guide-submission-accept-form.tsx use it.
- lib/guide/validate.ts: ? & % # , ; < > are refused in the domain. The two verifiers
  disagree about ? and & before the @; I took the second (some real addresses use them),
  since the encoding is what stops the attack. The error sentence is unchanged.

DATABASE STEP: none.

Tests
- New: lib/mailto.test.ts, lib/guide/validate.test.ts.
- Added cases: app/api/guide/submit/route.test.ts (retry rules),
  app/admin/overview-read-failed.test.tsx (count and failed count).
- vitest on lib/mailto, lib/guide, app/api/guide, app/admin/signal-guide, the overview
  test and the submissions manager test: 22 files, 240 tests passed.
- eslint on the changed files: clean.
- tsc: two errors, both in lib/commerce/deliverables.test.ts (not touched here).

Noticed, not fixed
- lib/on-the-clock/report-validate.ts:20 has the same loose email pattern. I found no
  mailto link for it in that feature.
- app/admin/orders/[order_id]/page.tsx:249 builds mailto:${customer.email} without
  encoding. It is an account address, not free text from a form.
