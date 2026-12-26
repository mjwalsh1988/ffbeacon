Issue #36 build report

Files changed
- app/admin/beacon-brief/actions.ts: deleteSource checks the id is a uuid, takes an exact head count of relays joined through news_ingestions, and deletes only when the count is exactly 0. requireAdmin stays first.
- components/admin/beacon-brief/sources-manager.tsx: new confirmation wording; failures go to a role="alert" paragraph and successes to role="status"; focus returns to the Delete button after the action, or goes to the Sources heading if the row is gone.
- app/admin/beacon-brief/actions.test.ts (new)
- components/admin/beacon-brief/sources-manager.test.tsx (new)

Admin-facing sentences (the panel puts "Failed: " before the refusals)
- Delete source "NAME"? This removes the source and its stored post history. A source that produced Relays cannot be deleted; deactivate it instead.
- This source was not deleted. 1 Relay came from it, and deleting it would remove that published page. Use Deactivate instead.
- This source was not deleted. N Relays came from it, and deleting it would remove those published pages. Use Deactivate instead.
- Could not check whether this source has Relays, so it was not deleted. Try again.
- That source was not found.

Tests: 7 passed (6 action, 1 component).
- Action: zero count deletes (and the query shape is checked); 1 and 12 refuse; count error refuses; null count refuses; bad id refuses before any query.
- Component: refusal is in the alert, confirmation says a source with Relays cannot be deleted, focus is back on Delete.

Checks
- eslint on the four files: clean.
- tsc: passed after the source edits. A later run, after a test-only edit, failed with one error in components/rankings/rankings-view.tsx(287) (sourceSlug missing). That file is not part of this task; it was being edited by someone else in the working tree. No error was reported in the files above.
- Live read-only check: the count query returned all 2285 Relays for the one real source and 0 for a made-up id.

Not done
- Not checked in a browser. Full test suite and build not run (as instructed).
- A Relay created between the count and the delete would still be removed. Closing that needs a database change.

Review fixes
- Finding 1: focus after a delete now checks document.body.contains(button), so it goes to the Sources heading when the row is gone.
- Finding 2: added the delete success test. It and the new toggle test failed on the old code and pass now.
- Finding 3: a failed delete returns "The source could not be deleted. Try again." and logs the database message with console.error. Test added; it failed before the change.
- Finding 4: the ref is now pressedButton and Deactivate/Activate sets it too. Test added: focus returns to the toggle and only the status region has the result.
- Finding 5: no change.
- Checks: the two test files, 10 passed. eslint on the four files, clean. tsc has one error outside these files: lib/calculate-projection-accuracy.ts(451). Not checked in a browser.
