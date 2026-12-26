# Build report M-Z02-1-1

All four issues were still present and are built. None was fixed by earlier work.

## 261: a failed bookmark read is not "none saved"

Wrong: readBookmarks returned [] on any failure, and the actions, the manage page
and the desktop page state passed it on as the real list.

Changed:
- lib/bookmarks/load.ts: new readBookmarksStrict (null on failure, and when the
  user cannot be identified). readBookmarks stays and wraps it. loadBookmarkState
  now uses the strict read, so a failed desktop read is "not loaded" (the bar is
  quietly absent and the sheet fetches on a press) and is never stored as empty.
- app/actions/bookmarks.ts: list answers ok:false; add and move refuse without
  writing; a failed follow-up read after a good write returns ok:true with
  bookmarks null; a failed bar preference read returns barEnabled null and is no
  longer treated as "on". Delete skips the reindex when the list cannot be read.
- lib/bookmarks/types.ts: bookmarks and barEnabled are nullable on success.
- components/bookmarks/store.ts (publishActionResult), use-bookmark-actions.ts,
  use-bookmark-target.ts, bookmarks-manager.tsx: apply the known change when the
  list could not be read back.
- app/my-beacon/bookmarks/page.tsx: shows the failure in place of the manager.

New sentences:
- "Your bookmarks could not be loaded. Please try again."
- "Your bookmarks could not be loaded. Reload the page to try again."
- "<name> added to your bookmarks. Reload the page to see it in the list."

Tests: app/actions/bookmarks.unread.test.ts, lib/bookmarks/load.strict.test.ts,
app/my-beacon/bookmarks/page.test.tsx, the last two cases in
components/bookmarks/bookmarks-launcher.test.tsx. bookmarks.reorder.test.ts now
mocks the strict read.

## 262: the phone sheet tries again

Wrong: one failed load blocked every later load, a press included.

Changed: ensureLoaded takes force; only the header button's onClick uses it
(hover, focus and touch stay blocked, one request is still shared). The sheet has
a "Try again" button, which stays mounted while it works; on success focus moves
to the first bookmark or the Manage link.

Tests: components/bookmarks/bookmarks-launcher.test.tsx.

## 263: site search says when it failed

Wrong: the route answered 200 with empty lists on a failed lookup, and the box
never checked res.ok.

Changed: app/api/search/route.ts adds failed: { players, articles } and answers
503 when both fail. components/site-search.tsx checks res.ok, shows and
announces the failure, never shows "No matches" then, still lists tools and
results that did load, and has a "Try again" button that returns focus to the box.

New sentences:
- "Search is not answering right now. Try again."
- "Player search is not answering right now. Try again."
- "Article search is not answering right now. Try again."

Tests: app/api/search/route.test.ts, components/site-search.test.tsx.

## 324: homepage width and highlight controls removed

Wrong: the homepage draws neither, yet admin offered both and a preview.

Changed: app/admin/site-layout/site-layout-manager.tsx lost the width menu, the
highlight switch and color menu and both grid previews; help text, the match
announcement and page.tsx's description are corrected. Stored width and
highlight are untouched and still save. packRows, cardSpan and gridTracks and
their tests are kept (now used only by tests).

Checked: the homepage numbers every card, with or without a tag, so the old "with
no tag the card shows its position number" was wrong.

New admin sentences:
- "With no tag, nothing is shown beside this card's title."
- "The cards in the homepage Tools section, in reading order. The homepage numbers
  each card in this order. The tag is the small square label beside a card's title."
- "The homepage cards now match the main menu order. Tags are unchanged."
- "The order of the main menu and its Tools submenu, the order of the all tools
  page, and the homepage tool cards: their order and which tag each one carries."

Tests: app/admin/site-layout/site-layout-manager.test.tsx.

## Checks

- npx vitest run over app/actions/bookmarks, lib/bookmarks, components/bookmarks,
  app/my-beacon/bookmarks, app/api/search, components/site-search,
  app/admin/site-layout, lib/site-layout, app/suspended-actions.test.ts,
  lib/account-tracking/suspension-coverage.test.ts: the first run passed all but
  the 5 site-search cases (test harness lacked cancelAnimationFrame); after that
  fix, site-search, bookmarks components and site-layout passed (11 of 11).
- eslint on the changed files: clean.
- tsc: errors only in app/leagues/[league_id]/game-plan/page.tsx, not part of this
  batch (another builder's change in this tree).

## Files changed

app/actions/bookmarks.ts
app/actions/bookmarks.reorder.test.ts
app/actions/bookmarks.unread.test.ts (new)
app/admin/site-layout/page.tsx
app/admin/site-layout/site-layout-manager.tsx
app/admin/site-layout/site-layout-manager.test.tsx (new)
app/api/search/route.ts
app/api/search/route.test.ts (new)
app/my-beacon/bookmarks/bookmarks-manager.tsx
app/my-beacon/bookmarks/page.tsx
app/my-beacon/bookmarks/page.test.tsx (new)
components/bookmarks/bookmarks-launcher.tsx
components/bookmarks/bookmarks-launcher.test.tsx (new)
components/bookmarks/store.ts
components/bookmarks/use-bookmark-actions.ts
components/bookmarks/use-bookmark-target.ts
components/site-search.tsx
components/site-search.test.tsx (new)
lib/bookmarks/load.ts
lib/bookmarks/load.strict.test.ts (new)
lib/bookmarks/types.ts

## DATABASE STEP

None.

## Owner questions

None that block. For information: the width and highlight controls are gone from
Site Layout. If you want those settings back, the homepage would have to use them.

## Not checked

No browser or screen reader pass. Full test suite and build not run.

## Noticed, not fixed

- lib/player-search.ts swallows a failed defender relevance read, so a search for
  a defender can still say no matches in that one case.
- Comments in components/tool-badge.tsx and lib/site-layout/order.ts still mention
  the admin preview. CARD_ACCENT_CLASSES no longer has a user outside its file.

## Review fixes

1. searchFantasyPlayers takes onPartialFailure and calls it when the defender
   check fails. The route reports the player part as failed, still lists what
   loaded, and answers 503 only when both lookups returned nothing. Tests:
   lib/player-search.partial.test.ts, app/api/search/route.test.ts.
2. getNavViewer returns bookmarksBarEnabled null on a failed preference read.
   The manage page shows "Your bookmark bar setting could not be read. Reload
   the page to try again." in place of the switch. Elsewhere no bar is drawn and
   the header button shows at every width. Test: lib/nav-viewer.test.ts,
   lib/bookmarks/load.strict.test.ts.
3. The "Reload the page to see it in the list." message is visible in the one
   status element when the list could not be read back. No separate test (the
   manage form has no harness test).
4. The strict read returns null for a suspended account. Test in
   load.strict.test.ts.
5. An optimistic move keeps loaded false when the list was already incomplete.
   Test in bookmarks-launcher.test.tsx.
6. Focus after Try again is asserted in the sheet and the search box, and
   site-layout-manager.save.test.tsx checks width 1.5 and a green highlight
   survive a save.
7. Comments corrected. CARD_ACCENT_CLASSES, CARD_WIDTH_CLASSES,
   CARD_WIDTH_LABELS, HIGHLIGHT_LABELS and TONE_TO_HIGHLIGHT had no importer and
   are removed.

Checks: targeted vitest, 28 files and 282 tests, one failure in the new save
test (harness lacked two DOM classes), fixed and rerun green. tsc and eslint
clean. No browser or screen reader pass.

Noticed, not fixed: app/api/players/search (Free Agent Finder) does not pass
onPartialFailure, so a failed defender check is still silent there.

### Second round: the other defender check callers

The "Noticed, not fixed" Free Agent Finder item above is now fixed, with the
other callers that had the same fault. Nothing here caches a search answer.

- app/api/players/search: returns partial true when the defender check fails.
- components/free-agent-finder-panel.tsx: shows and announces the failure, also
  for a route error or lost connection, never "No matches" then.
- app/my-beacon/rankings/[boardId]/add-player-combobox.tsx: the same.
- app/api/breakdown/search and app/tools/who-should-i-start/start-sit-picker.tsx:
  the same.
- app/tools/who-should-i-start/page.tsx: a typed name whose lookup failed is left
  out, not passed to the board as unknown, and the page says so.
- Checked and left alone: rankings/idp page (says it could not be loaded), the
  profile IDP rank line (omits the line), custom rankings and community builds
  (throw), relay player initials (lookup_failed).

New sentences (lib/player-search-messages.ts and the page):
- "Player search is not answering right now. Try again."
- "Defender search is not answering right now. Try again."
- "Some players could not be looked up just now, so a name may be missing from
  this comparison. Reload the page to try again."

Finding 3 test: app/my-beacon/bookmarks/bookmarks-manager.test.tsx (the sentence
is in one element that is not sr-only).

Tests: lib/player-search.callers.test.ts,
components/free-agent-finder-panel-search-failed.test.tsx, page-reader.test.tsx.
The add-player box and start/sit picker changes have no component test.
Targeted vitest: 40 files passed apart from 2 new page cases (test helper), fixed
and rerun green. tsc and eslint clean. No browser or screen reader pass.
