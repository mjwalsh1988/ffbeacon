Build report: issue #28 (highlighted player name disappears in the game search list)

Status: built. Not committed. Not checked in a browser. Not yet reviewed.

What the issue was
In the shared player search box (Signal Scout, Long Shot, Long Shot demo) the
highlighted row is filled with ink, and the player's name inside it was also set
to ink, so the name could not be seen. The position and team text used the
subtle ink color on the same fill.

Files changed
- components/player-guess-combobox.tsx
- components/player-guess-combobox.test.tsx
- audit/fix/reports/build-0028.md (this report)

What was done
- The name no longer sets its own color, so it takes the row's color.
- The position and team line takes the row's color when the row is highlighted
  and stays subtle on every other row.
- The row and position line colors now come from one exported pure function,
  optionTone, so they can be tested (the project has no DOM test library and
  the list is closed in a static render).
- A ruled-out row is never styled as highlighted, as before.

What was checked
- Both text-ink and bg-ink resolve to the same token, as the brief says.
- The missing-photo placeholder has its own wash background, so it does not
  depend on the row color. Team logos are decorative images.
- The other highlighted search list, components/faab/player-combobox.tsx,
  already switches its inner colors correctly. No change there.
- No database check or change. No SQL.

Behavior changes the owner will see
The player's name, position and team are now readable on the highlighted
suggestion in Signal Scout, Long Shot and the Long Shot demo. No new
visitor-facing sentences. Nothing changes for screen reader users.

Deviations
- progress.md was not edited: the orchestrator writes those entries per commit
  and other work is in progress in this tree. Proposed entry:
  AUDIT-FIX-NN | completed | Highlighted name shows in game search (2026-12-25)
       | Audit #28. Not checked in a browser.
- No review sub-agents run. Per audit/HANDOFF.md the Opus review comes next.

Related, not fixed (same file, separate briefs)
#171 (Enter can submit a result from the previous search), #322 (rate limit
message promises a search that never runs), #1298 (Long Shot keeps an old
pick).

After review (audit/fix/reports/review-0028.md)
- Finding 1: the highlighted row has an outline in forced-colors mode.
- Finding 2: a mounted test checks that the highlighted row paints no ink text.
- Finding 3: the chosen row in the format and source menus no longer takes the
  hover fill, so its text stays readable under the pointer.
- Finding 4: in the chosen source row, "(changes format)" and the tooltip no
  longer set their own color.
- Finding 5: not done, as instructed.
- More files changed: components/format-toggle.tsx,
  components/source-toggle.tsx, components/same-page-controls.test.tsx.
- Checks after these changes: 30 tests passed in
  player-guess-combobox.test.tsx, same-page-controls.test.tsx and
  header-value-toggles.test.tsx; typecheck passed; eslint clean on the five
  changed files.

Check results before review
- npx vitest run components/player-guess-combobox.test.tsx: 8 passed
- npm run typecheck: passed
- npx eslint on the two changed files: no errors, no warnings
- verify:idp-invariant: not run, no League Pulse loader or engine touched
