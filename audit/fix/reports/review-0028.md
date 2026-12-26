Review report: issue #28 (highlighted player name disappears in the game search list)

Verdict: safe to ship as it is. The defect is fixed in both editions and
nothing changed for screen readers. No blocking findings. Findings 1 and 2 are
small and worth adding to this commit. Findings 3 to 5 are outside this change.
Method: code trace and computed ratios. Not viewed in a browser.

FINDINGS IN THE REVIEWED FILES

1. Low to medium, was there before this change. In forced-colors mode
(Windows contrast themes) the highlighted row looks like every other row.
File: components/player-guess-combobox.tsx, line 100.
Scenario: a sighted keyboard player with a contrast theme on presses Down. The
browser replaces bg-ink and text-ground with system colors, so the name is
readable but nothing shows which player Enter will pick. DOM focus stays in
the input, so there is no focus outline on the row either.
Exact change: make the active row string
"cursor-pointer bg-ink text-ground forced-colors:outline forced-colors:outline-2 forced-colors:outline-offset-[-2px]"
This is the pattern already used in components/donate/donate-form.tsx:203. The
new test uses toContain("bg-ink text-ground"), so it still passes.
No issue covering this was found in audit/FINDINGS.md.

2. Low. The test does not protect the name, which was the actual bug.
File: components/player-guess-combobox.test.tsx, lines 51-55;
components/player-guess-combobox.tsx, line 322.
Scenario: someone puts className="text-ink" back on the name span. The name is
invisible again and all 8 tests still pass, because the test reads only what
optionTone returns. The title "sets no text color inside the ink-filled
highlighted option" claims more than it checks. The position line and the row
fill are really covered.
Exact change: add one mounted test that types a query, waits for the results,
finds the option with aria-selected="true" and asserts that no span inside
the name and position text has a class starting with "text-ink". The build
report is right that there is no DOM library, but the repo does have an
in-memory DOM for this: app/tools/trade-calculator/characterization-dom.ts and
characterization-harness.ts (mount, type, tick, allByRole). If that is more
than wanted here, rename the test to "gives the position line no color of its
own on the highlighted option".

OUTSIDE THIS CHANGE, NOT BLOCKING

3. Medium, by code trace. Near-invisible text in the format and source menus.
Files: components/format-toggle.tsx:204-205 with 292;
components/source-toggle.tsx:254-255 with 385.
Scenario: open either menu and point at the option already chosen. Its classes
are bg-ink text-ground plus hover:bg-wash. The hover rule has the higher
specificity, so the fill becomes wash while the text stays ground: 1.17 to 1
at night, 1.13 to 1 by day.
Exact change: take hover:bg-wash out of itemClass and use
isSelected ? "bg-ink text-ground" : "text-ink hover:bg-wash"
No issue covering this was found.

4. Low to medium, by code trace. The same kind of defect as #28 in the source
menu.
File: components/source-toggle.tsx:396 and 409.
Scenario: the chosen source does not provide the current format. Its row is
filled ink, but "(changes format)" is text-accent (1.03 to 1 at night, 2.61 by
day) and the note shown on hover or focus is text-ink-muted (1.48 at night,
1.85 by day). It was not confirmed how often a page reaches that state.
Exact change: drop both color classes when isSelected is true.
No issue covering this was found. #707 is near it but changes wording only.

5. Low. Five other search lists mark the highlighted row with bg-wash only,
which is 1.17 to 1 at night and 1.13 by day against the ground. Their text is
readable, so this is not the #28 defect, but the highlight is hard to see.
app/my-beacon/rankings/[boardId]/add-player-combobox.tsx:231,
app/tools/trade-calculator/asset-autocomplete.tsx:245,
app/tools/who-should-i-start/start-sit-picker.tsx:559,
components/free-agent-finder-panel.tsx:541, components/site-search.tsx:519.
No issue covering this was found.

CONTRAST, COMPUTED FROM app/globals.css (4.5 to 1 needed)

None of the three users of this box places it in a .band or .ss-form-box in
the files read, so the plain edition tokens apply.

Highlighted row, name and position line, ground on ink:
- night 16.17, day 16.00. Pass.
- Before the fix: name 1.00 in both; position line 2.07 night, 2.68 day.
Normal row, on ground:
- name, ink: night 16.17, day 16.00. Pass.
- position line, ink-subtle: night 7.82, day 5.97. Pass.
Hovered row that is not highlighted, on wash:
- name: night 13.83, day 14.19. Pass.
- position line: night 6.69, day 5.29. Pass.
Ruled-out row, 50 percent opacity, on ground:
- name: night 4.72, day 3.39.
- position line and the "Ruled out" tag: night 2.82, day 2.15.
- WCAG exempts inactive controls and this did not change, so it is not a
  failure. The tag is faint by day.
Highlighted fill against a normal row: 16 to 1 or better, a clear indicator.

OTHER CHECKS

- Hover against keyboard: pointing at a row makes it the active one, so both
  get the same ink fill. If the pointer rests on a row and the arrow keys move
  on, that row falls back to the wash hover and stays readable. The active
  string has no hover class, so it does not have the finding 3 problem.
- Selected option: there is no separate selected state. aria-selected follows
  the highlight, and choosing a player closes the list.
- Ruled-out option: never gets the ink fill, even if it were the active index.
  The arrows, the pointer and the first highlight all skip it. Same as before.
- Photo placeholder: has its own wash background and ink-muted icon, so the
  row fill does not affect it. Photos and team logos are decorative.
- ARIA: role combobox, listbox and option, aria-expanded, aria-controls,
  aria-activedescendant, aria-selected, aria-disabled and the live status are
  not touched by the diff. Text and element order are the same. No change for
  screen readers.
- Tokens: ink, ground, wash and ink-subtle all come from tailwind.config.ts.
  No hardcoded color.
- Other lists with an ink-filled highlighted option: only
  components/faab/player-combobox.tsx:363. Its name, position, injury and rank
  text already follow the row, so it does not have the defect. #141 covers a
  different highlight bug there. #28 is the only approved issue for this
  defect, and no other combobox has it.

CHECKS RUN

- npx vitest run components/player-guess-combobox.test.tsx: 8 passed.
- npm run typecheck: passed.
