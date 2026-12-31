Review L-WF11-1 (#1338, #1339)

Verdict: approve after small fixes. The turn-off action is secure. 0 high, 1 medium, 4 low.

Findings

1. Medium. components/trade-finder.tsx:315, 823-849, 1334. (#1338) A failed read of the saved keys on
   first load still becomes [] in the component, and the screen then says something false.
   Failure case: a member with 40 saved trades opens Trade Ideas, loadSavedKeys returns null, the
   state is []. They save trade B, then press Remove on it without opening the Saved tab. The list
   is still null, so "left" comes from the key list, which is empty, and the reader hears "Removed.
   You have no saved trades left." Saved trades also show an unmarked Save button and the Saved tab
   shows no count, with nothing saying why.
   Fix: keep a "keys were never read" state (starts true when initial.savedKeys is null, cleared by
   any answer with keys, and by openSaved, which can set the keys from the list it loads). While it
   is set, say only "Removed from your saved trades." and show one plain line that the saved marks
   could not be loaded. A search answer with null keys and none ever read must set it as well. Test
   the save then remove case with initial.savedKeys null.

2. Low. app/tools/trade-calculator/sleeper-import-panel.tsx:867. New sentence "Nothing from your
   league is public unless you create a share link" is not true for a league that is stored on
   FF Beacon: its overview page, app/leagues/[league_id]/page.tsx:740, shows rosters to signed-out
   readers.
   Fix: limit it to the import: "This trade is not public unless you create a share link. The link
   shows the trade summary and both team names, or usernames where a team has no name."

3. Low. app/tools/trade-calculator/trade-result.tsx:113. (#1339 first wording point) When the link
   is made, the box beside it still says "It shows only the trade summary, nothing private." The
   import panel uses this component, so an imported trade shows this claim above the corrected
   sentence, which says the link carries both team names. It is the claim the issue is about.
   Fix: "Send this link to your league. Anyone who opens it sees the trade summary, with the team
   names on an imported trade." Update the exact text in open-builder-characterization.tsx:560.

4. Low. components/commerce/order-sheet.tsx:494 and app/admin/orders/[order_id]/page.tsx:464. The
   verifier's note that the share link stored on an order stops opening was reported but not
   handled. Failure case: a member orders on a public link, turns the link off, opens the order and
   presses "Open this verdict in Signal Check": page not found. The admin page also still says
   "Public share link". Anyone else who ordered from that link gets the same dead link.
   Fix: hide the link when the row is no longer public (read is_public by share id on the server),
   or, as the smaller step, add to the dialog that the link on an order stops working too.

5. Low. app/tools/trade-calculator/share-link-actions.ts:22. No rate limit slot is claimed.
   CLAUDE.md says validate, claim, then work. The exposure is small: signed-in only, one indexed
   update of the caller's own row, and saveSuggestion, removeSavedSuggestion and the bookmark
   actions claim none either. Fix if wanted: claimRateLimitSlot after the id, session and
   suspension checks and before the write, with a "try again later" message and a test.

Confirmed from the code
- Ownership: the user id comes from auth.getUser(), and the service role update matches both
  public_share_id and user_id, so a guessed id, a guest row (null user_id) and another member's
  row all match nothing. The button is drawn only after an owner read under RLS.
- Suspended accounts are refused through suspendedRefusal, with a case in
  app/suspended-actions.test.ts and the coverage test passing.
- A turned-off link: the page checks is_public and gives page not found. The picture route answers
  "Verdict not found" with 404. Cached pictures can last up to a day, which the dialog says.
- lib/commerce/context.ts: a private row can still be ordered on by its owner only.
- Dialog: ConfirmDialog traps Tab, closes on Escape and returns focus. Success moves focus to the
  result sentence, failure is a role="alert", and the button is at least 44 px high.
- Trade builder edits are needed: open-trade-builder.tsx only passes the guest note to the offer,
  sleeper-import-panel.tsx changes one sentence, and the characterization file gains one
  assertion. No builder behavior changed. The guest note is linked by aria-describedby and is
  absent for members. The import needs a session, so it has no guest order.
- Already fixed parts of #1338 are really fixed: draft tracker reads throw (lib/draft-tracker/
  store.ts), readBookmarksStrict returns null and readBookmarks stays quiet (lib/bookmarks/
  load.ts), and a write whose reread fails keeps the bar (components/bookmarks/store.ts).
- page.tsx metadata changes belong to another builder and were not reviewed.

Checks
- tsc: no error in components/trade-finder.choices.test.tsx; the two reported at 545 and 546 are
  gone. Three errors remain in other builders' files: lib/league-relay/post.ts:64 and
  lib/would-you-rather/discord-ingest.test.ts:212 and 223.
- eslint on the unit's files: clean.
- vitest: 38 files, 465 passed; then 11 files, 141 passed.

Not checked
- No browser or screen reader pass. There is no component test for turn-off-link.tsx or for the
  page's owner read.
- The builder's database counts were not run again.
