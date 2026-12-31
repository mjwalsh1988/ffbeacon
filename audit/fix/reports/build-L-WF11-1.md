Build report L-WF11-1 (#1338, #1339)

#1338 Failed reads shown as empty lists

Read-only database check (counts only): 37 bookmarks on 14 accounts (most 17, cap 40),
44 saved trades on 4 accounts (most 40, cap 100), 2 draft trackers, 156 picks on one.
No saved trade row is missing a required top-level field or has an unknown one (nested
fields were not checked). Owner select policies exist on all four tables. The stored
lists are there; nothing is lost.

Already fixed before this batch, nothing changed:
- Draft room: lib/draft-tracker/store.ts throws on a failed tracker or pick read, and
  app/my-beacon/draft-tracker/error.tsx replaces the board (commit cba81ee2).
- Saved trades: loadSavedTrades returns null and listSavedSuggestions says they could
  not be loaded (lib/trade-finder-saves.ts, app/actions/trade-finder.ts, commit 87fe2de1).
- Bookmarks: readBookmarks stays quiet, readBookmarksStrict returns null, add and move
  refuse on an unread list, and a change whose reread fails keeps the bar
  (components/bookmarks/store.ts publishActionResult; commit d39322e0). The brief asks
  actions to return an error on a failed reread; the code instead reports the write that
  did happen, which I left as is.

Built: loadSavedKeys (the Save marks and Saved count) still read a failure as [].
It now returns null, logs it, and components/trade-finder.tsx keeps the marks it holds.
Files: lib/trade-finder-saves.ts, app/actions/trade-finder.ts, components/trade-finder.tsx.
On a first page load with a failed read the marks are still blank, with no message.

#1339 Shared trade links

New or changed visitor-facing text:
- Import panel: "Nothing from your league is public unless you create a share link. The
  link shows the trade summary and both team names, or usernames where a team has no name."
- Under the order button, guests only: "Ordering creates a public link to this trade that
  anyone can open. A link made while signed out cannot be turned off."
- Share page, the member who made the link: "You made this link. Anyone who has it can see
  this trade." Button "Turn off this link".
- Dialog title "Turn off this link?", button "Turn off link", text: "Anyone who opens it
  will get a page not found, including where you have already posted it. You cannot turn
  it back on. A preview picture that was already shared may still show for up to a day.
  A Trade Review you ordered keeps its own copy of the trade."
- After: "This link is turned off. Anyone who opens it now gets a page not found."
- Errors: "We could not turn off this link. Please try again." / "Sign in to turn off this
  link." / "We could not find a link of yours to turn off." / "We could not confirm that
  this link was turned off. Check your connection, then reload the page. If this page
  still opens, try again."

The verifier's checks:
- Write is service role, matched on public_share_id and the session user_id; suspended
  accounts are refused. No migration (0448 not used).
- lib/commerce/context.ts:53: a private row can still be ordered on by its owner, not by
  anyone else holding the link. An order keeps its own copy, but the share link stored on
  it stops opening.
- The preview picture route caches s-maxage=3600, stale-while-revalidate=86400; the
  dialog says so. Guest links have no owner and cannot be removed.

The button is only on the share page itself (no list of saved links exists on the site).

Files: app/tools/trade-calculator/share-link-actions.ts (new),
app/tools/trade-calculator/share-link-actions.test.ts (new),
app/tools/trade-calculator/v/[shareId]/turn-off-link.tsx (new),
app/tools/trade-calculator/v/[shareId]/page.tsx (small addition beside another builder's
metadata edit), app/tools/trade-calculator/sleeper-import-panel.tsx,
components/commerce/trade-review-offer.tsx, components/trade-builder/open-trade-builder.tsx.

Tests
Added: turnOffShareLink (owner match, guest, bad id, no row, failed write), suspended
refusal case, guest note in open-builder-characterization.tsx, loadSavedKeys failure,
held Save marks in trade-finder.choices.test.tsx. No component test for turn-off-link.tsx
or the page's ownership read. Not checked in a browser or with a screen reader.
Related vitest run: 85 files, 861 passed, then trade-finder.choices rerun 32 passed.
eslint clean on changed files. tsc: only two errors, both in
lib/commerce/deliverables.test.ts (another builder's file).

Noticed, not fixed
- Public links stay up after account deletion (lib/account-deletion/delete-account.ts
  keeps shared rows with user_id null). The verifier leaves this to the owner.
- The "Create share link" button lets a guest make a link that cannot be turned off.

Review fixes

1. components/trade-finder.tsx keeps whether the saved keys were ever read (a failed
first load or search answer sets it, any answer with keys or a loaded Saved list clears
it). While unread: no Saved count, a removal never says none are left, and the Save
button is described by this new line:
"Your saved marks could not be loaded, so a trade you saved before may not show as
saved. Press Saved to load them."
2. Import panel: "Importing a trade does not create a public link. If you create a share
link, it shows the trade summary and both team names, or usernames where a team has no
name." (Not the review's "This trade is not public": a stored league's own pages may
show the trade.)
3. Share box (trade-result.tsx): "Send this link to your league. Anyone who opens it sees
the trade summary, with the team names or usernames on an imported trade."
4. shareTurnedOff in lib/commerce/context.ts. The member order sheet hides "Open this
verdict in Signal Check" and the admin order page hides "Share page" when the row is
private or gone. Admin "Saved" then reads "Share link turned off". A failed read keeps
the stored link. Admin page edits: the trade panel and one import line only.
5. turnOffShareLink claims "signal-check-share-off" (10 per 60 seconds) after the id,
session and suspension checks, before the write. Refusal (also used when the limit cannot
be read): "We could not turn off this link right now. Wait a minute, then try again."

Also added v/[shareId]/turn-off-link.test.tsx, with tests for findings 1, 4 and 5.
Checks: tsc clean, eslint clean on changed files, vitest 72 files 822 passed, then
context, order-sheet, turn-off-link and admin order page 43 passed. Not checked in a
browser or with a screen reader. The order pages' wiring has no page-level test.
