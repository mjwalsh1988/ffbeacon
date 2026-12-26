Verdict: safe to commit. Nothing regresses and no failed read can overwrite or delete bookmarks. Finding 1 leaves part of #263 unfixed and should be fixed before #263 is called closed.

Counts: 0 high, 1 medium, 6 low.

# Findings

1. Medium. #263 is not closed for defenders. lib/player-search.ts:305-311 (searchFantasyPlayers, the "ranked+idp" branch), reached from app/api/search/route.ts:98.
   Scenario: the player_idp_seasons read (or the depth chart read) in idpRelevantPlayerIdSet fails while the other reads work. The catch returns an empty set, every defender match is filtered out, the route sends failed.players false, and a reader who types a defender's name is told "No matches". That is the false claim #263 is about. The builder listed it under "Noticed, not fixed".
   Fix: add an optional `onPartialFailure?: () => void` to the options of searchFantasyPlayers, call it in that catch, and pass `onPartialFailure: () => { playersFailed = true; }` from the route. Offensive results are still returned and still listed. Compute the 503 from a separate flag set only in the route's own catch, or a partial player failure plus an article failure would throw away the offensive results. Add a route test and a player-search test.

2. Low. A failed preference read is still "bar on" on the server-rendered path. lib/nav-viewer.ts:59-74 reads only `data`; lib/bookmarks/load.ts:51 and app/my-beacon/bookmarks/page.tsx:62 pass the result on.
   Scenario: a member who turned the bar off opens the manage page while the user_preferences read fails and the bookmarks read works. The switch says "Bookmark bar is on" and the bar appears. The stored setting is not changed. #261 names this fault for barPreference, which is fixed; this is the same fault in another file and it predates the batch.
   Fix: in nav-viewer return `bookmarksBarEnabled: null` on error and have the manage page show "could not be read" for the switch; or record it as a follow-up, since the viewer is shared by the header and layout.

3. Low. The sentence "<name> added to your bookmarks. Reload the page to see it in the list." is not visible. app/my-beacon/bookmarks/bookmarks-manager.tsx:382-386 sets it in the sr-only status span at line 473.
   Scenario: the add works and the read back fails. The form clears, the list does not change, and a sighted member sees no sign that it worked and no instruction to reload.
   Fix: show that status span (text-sm text-ink-muted) when the list could not be read back. Keep it sr-only for the normal case, where the list itself grows.

4. Low. A suspended reader still gets [] from the strict read. lib/bookmarks/load.ts:98.
   Scenario: a suspended member on a desktop with the bar off opens the header sheet and reads "Nothing saved yet", because the store was seeded with [] as a loaded list. On a phone the same member hears the suspension message. This predates the batch, but the strict reader's own comment promises null for anything other than a real answer.
   Fix: return null there. readBookmarks still returns [] through its wrapper, so load.test.ts is unaffected, and the sheet then asks listBookmarks, which gives the suspension message.

5. Low. A second failure can mark a list that is missing a row as loaded. components/bookmarks/use-bookmark-actions.ts:112-116 with components/bookmarks/store.ts:133.
   Scenario: an add succeeds and its read back fails (store: old list, loaded false). The member then moves another row on the manage page and that read back fails too. The optimistic publish set loaded true, so the store keeps a list without the new bookmark as complete until a reload. Nothing in the database is wrong.
   Fix: publish the optimistic move with `loaded: before?.loaded ?? true`.

6. Low. Test gaps.
   - components/bookmarks/bookmarks-launcher.test.tsx mocks BookmarkLink without data-row-link, so the focus move after Try again is not tested.
   - components/site-search.test.tsx does not assert that focus returns to the search box on Try again.
   - No Site Layout test saves a card with a stored width and highlight and checks both are sent unchanged.
   Fix: pass data-row-link and assert document.activeElement in the first; assert activeElement in the second; in the third render a layout with width 1.5 and highlight "green", change a tag, press Save layout, and check the argument to saveSiteLayoutAction.

7. Low. Stale comments and dead exports.
   - app/actions/bookmarks.ts:18 says every action returns the whole list; it can now be null.
   - lib/site-layout/order.ts and components/tool-badge.tsx still mention the admin preview.
   - CARD_ACCENT_CLASSES, CARD_WIDTH_CLASSES, CARD_WIDTH_LABELS, HIGHLIGHT_LABELS and TONE_TO_HIGHLIGHT have no user left.
   Fix: correct the comments and remove the five unused exports. Keep the stored fields, CARD_WIDTHS and HIGHLIGHT_COLORS, which parsing uses.

# What was checked and holds

#261
- Add and move refuse before any write when the list is unread. Delete removes only the named row and skips the position rewrite. No action writes a list sent by the browser. Every action gets the caller from the session, and every write is scoped by user_id.
- A good write followed by a failed read is reported as a success.
- Manage page, sheet, desktop state, save button and move all use the strict read. There is no unread count for bookmarks anywhere.
- On a desktop with the bar on, a failed read means no bar and no message. The brief allows this. Hover or focus on the save button asks again, and pressing it on a page already saved adds nothing and changes no name.

#262
- Only a click forces a retry. A tap shares one request. The button has a name and a 44 px height, stays mounted while it works, and the alert is inserted again after a second failure, so it should be announced again.

#263
- res.ok is checked. The visible sentence is outside the live region, so the state is announced from one place, once per settled query. It is cleared while typing. Focus goes to the box before the button is removed. Nothing is hidden at small widths.
- The route validates before it searches. It has no rate limit slot, by a decision recorded in its header comment that predates this batch, and the batch does not change that. Failures are not cached: the route sets no cache headers, the box keeps no cache, and memoTtl drops a rejected read.
- The added field is safe: components/site-search.tsx is the only caller found.

#324
- Nothing on the site draws width or highlight; only parsing and tests still read them. The form edits cards by spreading the stored card, and save sends the whole settings object, so both values survive a tag change, a move and a save. "Load the shipped layout" followed by a save does replace them, as it did before.
- What the owner will notice: the Card width menu, the Highlight border switch, its color menu and both previews are gone from each homepage card, leaving Up, Down and Tag. The stored layout has League Pulse at half a row with a green highlight and Trade Calculator at half a row. Those values stay stored, and the homepage looks the same as before.

Copy: the new sentences follow the copy rules. No guard or naming test is in this batch.

# Checks run

- vitest on the batch's folders: 14 files, 122 tests passed. suspended-actions and suspension-coverage: 40 passed.
- eslint on the batch's files: clean.
- tsc: errors only in app/leagues/[league_id]/game-plan/page.tsx, outside this batch.
- One read-only select on site_layout_settings.
- Not checked in a browser or with a screen reader.
