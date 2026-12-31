Review: L-WF10-1 (guide questions and contact email)

Verdict: PASS. No findings (high 0, medium 0, low 0).

Findings
None.

Confirmed from the code
- #1335, already fixed as reported. app/admin/signal-guide/actions.ts: destination page
  checked before the claim (:381), claim only from pending with a stop on no row
  (:389-396), failed insert goes back to pending with resolved_at null and a failed
  rollback is told to the owner (:411-422), link step separate (:425-431), deny has the
  pending condition (:317-320). The handled list says "no linked answer" for a row whose
  link step failed (submissions/page.tsx:74). Tests cover the double accept, the rollback,
  the failed rollback and deny.
- #1334. The retry needs a typed address and the exact text "Resend error 4xx", which
  sendEmail returns only for an HTTP answer that was not ok. A timeout or network error is
  "send failed", a 5xx does not match, a missing key is skipped, and a success (also one
  with an unreadable body) is ok true. None of those retry, so no second copy. One retry at
  most. Leaving out replyTo falls back to the owner's address. No idempotency key is
  passed here, so the 409 branch another builder added in send.ts is not involved.
- Admin overview: counts pending rows, the same filter as the waiting list. An error or a
  null count is said in words, not shown as zero. Heading order, link name, focus style and
  44 px target are fine.
- #1118. All three guide links use mailtoHref. Addresses stored before the change are safe
  too, because the link does the encoding. Ran the check and the link code on crafted
  addresses:
  - Raw newline on either side of the @: refused by the check, and encoded by the link.
  - %0D%0A before the @: accepted, link has %250D%250A, one decode gives plain text.
    After the @: refused.
  - ? and & before the @: accepted, link has %3F and %26, so no header can start.
    After the @: refused.
  - %40 before the @: becomes %2540, so it does not decode to a second @.
  - Comma before the @: accepted, link has %2C. A second real address needs a second @,
    which the check refuses. Comma after the @: refused.
  - The subject is the only header in the link.
- Accepting ? and & before the @ follows the second verifier; the encoding is the control.
- BEAM parts left out as told. No guard test or allow list touched.

Checks run
- vitest on lib/mailto, lib/guide/validate, app/api/guide/submit, app/admin/signal-guide,
  the overview test and lib/email: 18 files, 166 tests passed.
- tsc: two errors, both in components/trade-finder.choices.test.tsx (:545, :546, name
  "find"), outside this unit.

Not checked
- What a real mail app shows for an encoded address. No live email was sent.

Outside the briefs, for the orchestrator
- app/admin/orders/[order_id]/page.tsx:249 still builds mailto:${customer.email} without
  encoding. mailtoHref would be a one line change. I did not check which addresses can
  reach that column.
