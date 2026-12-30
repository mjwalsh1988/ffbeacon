R5-SEARCH-HIGHLIGHT: solid highlight on search suggestions

WHAT CHANGED
One shared treatment in app/globals.css: a solid ink fill with ground-colored text.
- .ss-option-active: the listbox option the script tracks (keyboard or mouse).
- .ss-option-hover: a plain suggestion button under the pointer or keyboard focus.
Text utilities inside the row are outranked so names, teams and icons turn ground colored.
Position tags keep their own colors; a tag with no fill is backed with the ground, and
every tag gets a ground border. The bg-wash headshot fallback keeps its own colors.
In forced colors the active option gets a 2 px outline.
No behavior, markup, ARIA or copy changes. No visitor-facing sentences changed.

SEARCH SUGGESTION LISTS FOUND
1. app/tools/who-should-i-start/start-sit-picker.tsx (was bg-wash)
2. app/tools/trade-calculator/asset-autocomplete.tsx (was bg-wash)
3. app/my-beacon/rankings/[boardId]/add-player-combobox.tsx (was bg-wash)
4. components/free-agent-finder-panel.tsx (was bg-wash)
5. components/site-search.tsx (was bg-wash)
6. components/faab/player-combobox.tsx (already bg-ink, now the shared class)
7. components/player-guess-combobox.tsx (already bg-ink, now the shared class)
8. components/player-picker.tsx: plain buttons, not a listbox (was hover:bg-wash)

Not changed: components/admin/deliverable-editor.tsx uses a native datalist, which the
browser draws. aria-selected elsewhere is on tabs, not suggestions.

CONTRAST (from the token values in app/globals.css)
Night: ink #EDEEE9, ground #121019, wash #212028, field #0B0A10.
- Text on the fill: 16.2.
- Fill against neighbors: ground 16.2, wash 13.8, field 16.9.
Day: ink #111312, ground #EDEEE9, wash #E0E1DC, field #FFFFFF.
- Text on the fill: 16.0 (18.7 inside the day form box, where the ground token is white).
- Fill against neighbors: ground 16.0, wash 14.2, white field 18.7.
The old bg-wash highlight was 1.17 at night and 1.13 by day.
The difference is one of lightness, so it does not depend on hue.

TESTS
- New components/search-highlight.test.ts: every file with role="option" uses the shared
  class, the picker uses the hover class, and the CSS rule exists.
- components/faab/player-combobox-highlight.test.tsx: the active option, and only it,
  carries the class.
- components/player-guess-combobox.test.tsx: two assertions now name the shared class in
  place of bg-ink.

CHECKS
- vitest on the search box, start sit, trade calculator, free agent and rankings tests:
  51 files, 429 tests passed.
- eslint on changed files: clean.
- tsc: one error in a file not touched here,
  app/api/og/blueprint/[league_id]/[roster_id]/card.tsx(113,16).
- Tailwind compile of globals.css emits the new rules.
- Not viewed in a browser.

DATABASE STEP: none. DASHBOARD STEP: none. OWNER QUESTION: none.

NOTICED, NOT FIXED
- app/admin/league-relay/community-league-manager.tsx lists search hits as rows with
  buttons. It has no highlighted suggestion, so it was left as is.

Review fixes

1. Player picker focus: the focused row has a 3 px ground-colored ring inside the fill
   (.ss-option-hover:focus-visible). A hovered row has no ring.
2. Who Should I Start: a picked player that is active now has ss-option-active and no
   dimming. The word "picked" and aria-disabled stay. Picked rows that are not active are
   dimmed as before.
3. Position tags: a tag with no fill (WR, K, DEF, DL, LB) is now written and bordered in the
   ground color on the fill, so dashed, dotted and double edges show. This departs from the
   review's suggestion: an ink border would be invisible on an ink row. Filled tags keep
   their colors inside a ground border.
4. components/search-highlight.test.ts also checks the descendant color rule, the focus
   ring, the forced-colors outline and the picked-and-active class.
5. Added to the list of search suggestion lists, both now using .ss-option-hover:
   9. app/guides/fantasy-football-terms/glossary-classroom.tsx (glossary search results)
   10. components/league-switcher.tsx (league filter list)

Contrast of what is new (night / day)
- Focus ring, ground on the ink fill: 16.2 / 16.0 (18.7 in the day form box).
- Unfilled tag text and border on the fill: 16.2 / 16.0.
- Picked and active row text: 16.2 / 16.0.
- Glossary and league switcher rows: text on fill 16.2 / 16.0. Fill against neighbors:
  ground 16.2 / 16.0, white field 18.7 by day, night field 16.9.

Checks: vitest 29 files, 230 tests passed. eslint and tsc clean. Not viewed in a browser.
