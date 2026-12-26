Issue #36 review

Verdict: not safe until finding 1 is fixed. The data protection itself is correct; the fault is keyboard focus after a successful delete.

1. Should fix (fix before commit). components/admin/beacon-brief/sources-manager.tsx:45
   Wrong: after a successful delete, focus is meant to go to the Sources heading, but the test is button.parentNode. React removes only the outer li from the list. The button stays attached to its own div inside that detached li, so parentNode is still set, focus() is called on a detached button and does nothing, and focus is lost to the body. The heading branch never runs. Found by reading the code and React's removal code, not in a browser.
   Change: use "if (document.body.contains(button)) button.focus(); else listHeading.current?.focus();". The fake page used by the test supports contains; it has no isConnected.

2. Should fix. components/admin/beacon-brief/sources-manager.test.tsx:52
   Wrong: only the refusal is tested, so finding 1 passes unnoticed.
   Change: add a success case. The deleteSource mock drops focus to the body and returns { ok: true }, and the test re-renders with sources={[]} in the same transition. Expect role=status to read "Source deleted.", role=alert to be empty, and focus on the h2 with id src-list. Confirm it fails with parentNode and passes with contains.

3. Minor. app/admin/beacon-brief/actions.ts:128
   Wrong: a failed delete still shows the raw database message. It is admin only, was there before, and matches the rest of the file.
   Change: return fail("The source could not be deleted. Try again.") and console.error the message.

4. Minor. components/admin/beacon-brief/sources-manager.tsx:250-263
   Wrong: the refusal sends the admin to Deactivate, but that button is also disabled while it runs and focus is not put back. This was there before.
   Change: rename the ref to pressedButton and set it to e.currentTarget in the Deactivate/Activate click as well.

5. Minor, no change in this task. app/admin/beacon-brief/actions.ts:109-127
   A Relay created between the count and the delete would still be removed. The builder disclosed this. Closing it needs a database change, for example a restrict rule on the Relay foreign key.

Checked and correct
- Count: run read-only against the live API. The real source returned 2285, matching SQL. A made-up id returned 0. The same query without the inner join returned 2285 for the made-up id, so the inner join is needed and works. There are two foreign keys between relays and news_ingestions, and the named one is the right one.
- Failures: a bad query returned a null count with an error object, which the code refuses. Neither an error nor a null count is read as zero.
- Cascades: confirmed in the live constraints, news_sources to news_ingestions to relays.
- Other paths: deleteSource is the only code that deletes a source. deleteFilteredPost also deletes ingestions, but only with status filtered, and no Relay currently hangs from a filtered ingestion.
- Auth and input: requireAdmin runs first, then the uuid check, then any query.
- Announcements: each outcome fills one live region only, so it is announced once. After a refusal, focus returns to Delete. Button names are unchanged and the buttons are 44px tall.
- Copy: the confirmation is true, in plain ASCII and American English.
- Action tests: the refusal tests would fail if the count check were removed. The fake cannot prove the join works; the test only pins the exact query text, so changing the join would fail it. The live run above is the real proof of the join.

Checks run: the two test files, 7 passed. eslint on the four files, clean. Not checked in a browser. Full suite, typecheck and build not run.
