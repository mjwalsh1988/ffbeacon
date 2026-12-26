Batch M-DATA-01-1: audit issues #84 and #85

#84 Best ball boards are copies (wording step only, per owner)
- lib/rankings/faq.ts: removed the boom-or-bust sentence. New input sourceSlug. When the
  source is ffbeacon and the board is an "identity" copy in
  lib/beacon/derived-formats.ts, the answer to "Why do ... rankings differ from other
  formats?" says so. If a real best ball board replaces the copy, the sentence drops.
- components/rankings/rankings-view.tsx: passes sourceSlug.
- lib/beacon/derived-formats.ts: not changed. The three formats stay listed (verifier).
- New visitor-facing sentences, quoted exactly ({source} is the display name):
  "{source} does not adjust values for best ball. This board uses the regular redraft values."
  "{source} does not adjust values for best ball. This board uses the regular dynasty values."
- Test: lib/rankings/faq.test.ts (new, 5 cases).

#85 Tied values show false rank movement
- lib/calculate-trends.ts: the daily ranking now breaks ties by player_id, matching
  lib/seed-rankings.ts. lib/brief-desk/bundle.ts uses the same function and gets it too.
- components/rankings-table.tsx and lib/seed-rankings.ts: no change needed, not edited.
- Test: lib/calculate-trends-ties.test.ts (new, 2 cases).
- After deploy: nothing has to be run by hand. Past-day ranks are recomputed from history
  on every run, so the next nightly /api/cron/recalculate-derived run rewrites
  player_value_trends. To correct it sooner: npm run calculate:trends (writes to the
  database, not run by me).
- No cache key change (stored shape is the same). No DATABASE STEP.

Checks
- npx vitest run lib/rankings lib/calculate-trends: 10 files, 112 tests passed.
- npx tsc --noEmit -p .: clean.
- npx eslint on the five changed or new source files: clean.
- Not checked in a browser. Full suite and build not run (builder rules).
- One slip: the vitest command was run with a "cd ... &&" prefix, against the
  one-command rule. No effect on files.

Noticed, not fixed
- The new sentence is in the FAQ answer only, inside its disclosure (where the old claim
  was). Nothing near the board masthead says it.
- The same answer ends "Switch format with the Values button in the site header and the
  whole board reprices." Switching from a best ball board to its regular twin changes
  no values.
- lib/guides/fantasy-football-terms.ts (Best Ball entry) says boom players "are worth
  more here". It describes the format, but links to /rankings/bestball-ppr-std.
- The board ranks on published value while trends rank on market value (value minus
  formula_offset), so FF Beacon ranks with a manual offset can differ between the two.

Review fixes

Findings 1 and 2 of review-M-DATA-01-1.md applied. #85 unchanged.
- lib/rankings/faq.ts: exports usesRegularValues (the check) and regularValuesSentence
  (the one copy of the sentence). The FAQ uses both.
- components/rankings/regular-values-note.tsx (new), rendered under the board heading
  in components/rankings/rankings-view.tsx: a visible paragraph at every width, only when
  the check is true. text-ink-muted, no new colors.
- Exact new sentences on the three copied FF Beacon boards ({source} is the display name):
  Paragraph, redraft boards: "{source} does not adjust values for best ball. This board uses the regular redraft values."
  Paragraph, dynasty board: "{source} does not adjust values for best ball. This board uses the regular dynasty values."
  FAQ answer now ends with the same two sentences, then: "Switch format with the Values button in the site header."
  Other boards' FAQ ending is unchanged.
- Control name: at lg and up the header button shows "Values: <source>", so the sentence
  is right there. Below lg the header button reads "Change" (the line beside it says
  "<source> values"), and the drawer under Menu also has the control. So "Values button"
  is not accurate on phones. That wording predates this change on every board and was kept.
- Tests: components/rankings/regular-values-note.test.tsx (new), one case added to
  lib/rankings/faq.test.ts. npx vitest run lib/rankings components/rankings: 112 passed.
  eslint on the five files: clean. npx tsc: one error, in
  lib/calculate-projection-accuracy.ts(451), a file this batch did not touch.
- Not checked in a browser. The note test renders the component, not the whole page.
