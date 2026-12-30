Review of R5-SEARCH-HIGHLIGHT

VERDICT: fix two medium findings, then ship. The seven listboxes get a strong, readable
highlight. The gaps are the player picker's focus ring and already picked players in Who
Should I Start. 0 high, 2 medium, 3 low.

FINDINGS

1. Medium. app/globals.css:560 with components/player-picker.tsx:521.
   The focus ring disappears on the new fill, and hover looks the same as focus.
   The button uses focus-visible:-outline-offset-2, so 2 of the ring's 3 px are drawn over
   the row, which is now ink. Ring against fill: night #EEF23B on #EDEEE9 is 1.03 to 1, day
   #5A1EF5 on #111312 is 2.61 to 1. Before, it sat on the ground at 15.62 and 6.13. Only a
   1 px outer sliver is left, and the list's overflow-hidden clips it at the sides.
   Failure: in Trade Ideas, type a name, Tab to the first match and rest the mouse on the
   third. Two identical solid rows show, and nothing clear says which one Enter will press.
   Fix: give the focused row a visible inset ring in the ground color, with a selector that
   outranks the offset utility:
   .ss-option-hover.ss-option-hover:focus-visible { outline-color: rgb(var(--c-ground));
   outline-offset: -5px; }
   That ring is 16 to 1 on the fill, and a hovered row does not have it.

2. Medium. app/tools/who-should-i-start/start-sit-picker.tsx:571-577.
   An already picked player gets no highlight when active. isPicked is tested first, so the
   row only gets opacity-40, while nextComboboxIndex still stops on it and
   aria-activedescendant points at it. This was so before the change, but it is the owner's
   complaint in the picker the owner named.
   Failure: add a player, search the same name, press Down. The picked row is active for a
   screen reader and no row on screen is marked, in forced colors as well.
   Fix: when isPicked and isActive, use "cursor-not-allowed ss-option-active" without the
   opacity. The visible word "picked" and aria-disabled still say it cannot be chosen.
   Keep opacity-40 for picked rows that are not active. No behavior change is needed.

3. Low. app/globals.css:569-578.
   Tags lose their border pattern in an active row. The border and the backing both become
   the ground color, so dashed (K, DEF), dotted (LB), double (DL) and plain (WR) tags look
   alike. components/position-chip.tsx says positions differ by fill or border as well as
   letters. The letters stay readable, so no information is lost.
   Failure: site search, highlight a kicker, and the dashed edge is gone.
   Fix: set the ground border only on the filled tags. For unfilled tags keep the ground
   backing and set the border to ink with background-clip: padding-box, or accept it.

4. Low. components/search-highlight.test.ts:28-33.
   No test covers the rule that recolors text inside the row (globals.css:564-568). Five
   lists now depend on it, because their names and meta text keep text-ink and
   text-ink-subtle.
   Failure: delete that rule and every test still passes, while player names become ink on
   ink (1 to 1) and team text falls to 2.07 at night and 2.68 by day.
   Fix: assert the descendant rule and its color: inherit, and the forced-colors outline.

5. Low. Two lists that narrow as you type still use the faint wash, and the build report
   does not mention them:
   - app/guides/fantasy-football-terms/glossary-classroom.tsx:117 (glossary results, links)
   - components/league-switcher.tsx:367 (league filter, links, hover and focus wash)
   Neither is a player list or a listbox, so they may be outside the owner's request.
   Fix: apply .ss-option-hover after finding 1 is fixed, or record them as left out. The
   glossary rows set text-on-field, which the shared rule already overrides.

CONFIRMED FROM THE CODE
- Every role="option" list has the class: start sit, trade calculator, rankings add player,
  free agent finder, site search, FAAB, player guess (Signal Scout and Long Shot). The
  player picker has the hover class. Admin player searches are buttons run by a Search
  press, with no highlighted row. The deliverable editor uses a native datalist.
- Theme tokens only, no radius, and both editions resolve through the root tokens.
- Contrast, recomputed from the tokens:
  Text on fill: night 16.17, day 16.00, day form box 18.65.
  Fill against neighbors: night ground 16.17, wash 13.83, field 16.91; day ground 16.00,
  wash 14.19, white 18.65.
- Names, position, team, detail text, rank figures, injury words and icons inherit the
  ground color, so they get the text ratios above. The doubled class outranks the text
  utilities. Filled tags keep their own pairs: violet 7.15, lamp 15.46, flare 6.09, and
  wash 13.83 night, 14.19 day. The headshot fallback keeps its own wash and colors.
- In the listboxes, focus stays on the input and its ring is untouched. Mouse enter moves
  the same active index, so only one row has the solid fill.
- Forced colors: the active listbox option gets a 2 px outline.
- The diffs change class names only. No role, id, aria attribute, handler or copy changed.
- The FAAB test checks the class on the element aria-activedescendant names, and only
  there. The two edited player guess assertions are equal in strength to the old ones.
- vitest on the three highlight test files: 25 passed. eslint on eight of the changed
  files: clean.

NOT CHECKED
- Nothing was viewed in a browser, in either edition or in Windows high contrast.
- tsc was not run. The build report names one error, in the Blueprint share card.
- The other test files the build report lists were not rerun.

NOTICED, NOT PART OF THIS PIECE
- components/free-agent-finder-panel.tsx:561: the floating results list has no background
  class, so page content can show through the rows that are not highlighted.
