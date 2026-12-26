Second review, batch M-Z11-3-1 (audit 68, 312, 311)

VERDICT: pass, ready to commit. All ten earlier findings are applied. No high or medium
findings. 2 low, both optional.

FINDINGS

1. Low (accessibility). components/player-profile/trades-tab.tsx:143-155. When the trades
   read fails on the Trades tab, the alert stands alone with no "Trades" heading, so the
   page has its h1 and nothing else to move to by heading. It is the one tab that does not
   keep its heading. The code is unchanged from HEAD and not in this batch.
   Fix: wrap it in the same Panel (eyebrow "Market", title "Trades").

2. Low (accessibility). overview-tab.tsx:273 and defender-tabs.tsx:182. The failed headline
   is a bare sentence, without the "Latest headline" kicker and labelled section that
   QuickNews has. QuickNews has no real heading in its own empty state either, so no
   heading is lost, and the sentence names what failed.
   Fix: keep the QuickNews section and kicker, and put the sentence inside it.

1. EARLIER FINDINGS
- 1 (community page): applied. getActiveFormatsStrict is caught as its own state, and an
  unread published list no longer answers for an unpublished default. Both cases are tested.
- 2 (defender bye): applied. With the slate unread, a past week with no stat row and no
  projection is "unchecked", shown as "Week could not be loaded". A week with a projection
  is still "Did not play", which is right: a projection means his team played. Tested.
- 3 (headings): applied for the depth chart, defender game log, This week and the whole
  defender Statistics tab.
- 4 (role="status" on LoadFailed): removed.
- 5 (Statistics, stats read failed): applied. No panel when he has no projections, otherwise
  "The stats behind the weekly projections card".
- 6 (empty dl): applied. 7 (no format or source list): valueFailed is set. 8 (Beacon Brief
  tab): applied. 9 (scoring selector with no data): applied.
- 10 (tests): added for each. Sidebar indentation and the loader comment are corrected.

2. app/rankings/community/page.tsx, BY STATE
- Real data: the tables, real counts, index, canonical to the bare URL for the default
  format or to ?format= for another.
- Truly not enough people (the format row was read): "Not enough people ranking ... yet"
  with the counts, noindex, no canonical.
- Published list unread:
  - bare URL and the resolved format is not published: "could not be loaded just now",
    figures "Not available", index, no canonical.
  - the resolved format is published: its table, index, no canonical.
  - a format named in the address that was read and is below the threshold: the "not enough
    people" page with noindex. That is a true answer, since its own row was read.
  - no format in the picker is labelled "(not enough boards yet)".
- Format list unread: "The community rankings for this format could not be loaded just now",
  "Not available", no picker, index, no canonical.
- Format row unread: the same sentence with the format named, index, no canonical.
- Boards (the player list) unread: the same sentence, the true counts from the format row,
  index, canonical kept.
No failed read gives noindex or "not enough people".

3. PLAYER PAGE, RENDERED WITH EACH READ FAILING
The batch's own tests read the element tree and do not render the page. I rendered the real
page to HTML from a temporary test outside the project: a running back and a linebacker, 7
tab and position pairs, no failure, each read failing alone, and all failing together.
- Every case rendered with no server error, one h1 and no skipped heading level.
- Each failed section keeps its heading, except in findings 1 and 2.
- With everything failing, no "No value", "No trades", "No games", "Did not play" or zero
  appears. The linebacker page still says "No market value", which is always true.
- robots is unchanged: a running back inherits the site's setting, a defender stays
  noindex, follow as before.
- Status code: section reads are caught inside the streamed body, after found or not found
  is decided, so a section failure cannot change the 200. This is from the code and the
  error-free render, not from a live HTTP response.
- notFound() is called only when the player row is missing (or the database rejects the slug
  as text). A failed player read throws, so it is an error and not a 404.
- Defenders: lib/player-profile/defender.ts and the defender components read no pts column.
  Points come from the stat line through lib/idp.

4. lib/relays/load.ts AND beacon-brief-tab.tsx
Why: earlier finding 8. A failed read returned [] and the tab said no report mentions him.
Safe: only loadRelaysForPlayer changed, and beacon-brief-tab.tsx is its only caller. The
feed, permalink, RSS, home page and edition readers use other functions in the file, all
unchanged. The tab catches the error. Commit both files together: load.ts without the tab
change would turn a failed read into an error page.
lib/relays/threads.ts and lib/relays/write.ts are also modified, but by another batch.

5. SHARED FILES (M-Z10-2-1)
overview-tab.tsx and overview-sidebar.tsx are each coherent. trades is null only on a failed
read, and "trades ?? []" goes only to the pick outcome lookup. The only status region left
in the sidebar is the one trades sentence, which renders once, so nothing announces twice.
Commit order is still as in the first review: M-Z10-2-1 first or together with this batch.

CHECKS
- tsc: clean.
- vitest, default reporter, all the areas named: 51 files, 527 passed.
- The temporary render test: 39 passed.
- eslint on the batch's areas: clean.
- No source file was edited and nothing was written to the database.

NOT CHECKED
- Browser, screen reader, build, full suite, a live HTTP status or a real outage.
