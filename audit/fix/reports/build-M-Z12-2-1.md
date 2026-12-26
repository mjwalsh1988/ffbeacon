Build report M-Z12-2-1 (audit 73, 74, 158, 159). Not committed. No database writes.

#73 FAAB guide all-in rule: built
- app/guides/faab-strategy/page.tsx, new lib/guides/faab-all-in.ts. The paragraph, the playoff
  odds floor and the worked example's "all-in line" row now come from the live settings.
- Checked: saved faab_calculator_settings has no leagueDump key, so the live values are the
  defaults (12, 7, 70 to 90, floor 5). ladder.ts takes the range as a share of the FULL season
  budget, capped at money left, so the old "of what you have left" was also wrong.
- New sentences at default values:
  "The calculator has its own all-in rule. It raises your walk-away line, the most it says to
  pay, to at least 70 percent of your full season budget, and up to about 90 percent for the
  biggest upgrades, never more than you have left."
  "A player who is worth more than that on his own keeps the higher figure."
  "It flags the case on its own when a claim adds about 12 points of playoff odds, or about 7
  points a week to your lineup."
  "Without a league connected, if you pick Starter you need now, that range is 85 to 100
  percent."
- Rule switched off: "The calculator's all-in rule is switched off right now, so its walk-away
  line comes from what the player is worth to your team. When to go past that is your call."
  and "If your playoff odds are close to zero, I would not empty the budget."
- Example row when the line no longer sits above the example: "From about 70 percent to about
  78 percent. A real gain"

#74 failed reads shown as answers: built
- lib/faab/priors-read.ts: new loadPriorMarketCached returns { cells, failed } and logs.
  loadPriorCellsCached is unchanged for its callers and still never throws.
- lib/draft-value/guide-data.ts: per list failed flags, a failed flag on the board list read,
  errors logged.
- Both guide pages show the failure.
- New sentences: "The measured market could not be loaded just now. Reload the page to try
  again." Table cells "Not loaded". Draft guide: "This list could not be loaded just now.
  Reload the page to try again." Masthead counts read "Not loaded", never 0.

#158 value source and trade grades: built
- app/guides/how-ff-beacon-works/page.tsx. "Pick the one you trust in the site header and
  values across the site follow it, league power rankings included. Tools that give a verdict
  on a trade are the exception. The Trade Calculator and Trade Ideas always use FF Beacon
  values, whichever source you pick."
- Removed "and the Trade Calculator" from the list of things priced by the chosen source, and
  the repeated last sentence of the draft pick paragraph, which now ends "and trade tools say
  so."

#159 receiver matchup adjustment: built
- Same page. "By default receivers and quarterbacks get no matchup adjustment at all, because
  their matchup numbers did not hold up from one year to the next."
- Checked: the saved Power Pulse row holds only DB, DL and LB, merged over defaults, so WR and
  QB are 0 live.

Tests added
- lib/guides/faab-all-in.test.ts, lib/faab/priors-read-failure.test.ts,
  lib/draft-value/guide-data.test.ts, app/guides/how-ff-beacon-works/page.test.ts
- vitest on lib/guides, priors-read, lib/draft-value, app/guides, FAAB actions and waiver load:
  376 passed, 1 failed (my new test used the wrong settings key). Fixed, app/guides rerun:
  9 of 9 passed. eslint clean on my files. tsc: no errors in my files. Errors at the time in
  other builders' files: components/bottom-sheet.tsx, lib/home-content.test.ts,
  lib/lost-connection.test.tsx. Not checked in a browser or with a screen reader.

Noticed, not fixed
- app/about/page.tsx around lines 396 to 403 makes the same false claim as #158 ("every page
  follows it, including the trade grades").
- /waiver-wire and the FAAB tool's market stats still read a failed market read as empty.
- The guide names two of the four all-in triggers. A crowded wire and a lost superflex
  quarterback are not mentioned (same as before).
- lib/guides/published.ts update dates were not bumped for these three guides.
- An untracked edit.cjs sits in the repo root. It is not from this batch.
- The task's extra notes describe the Beacon Brief area; these four issues are all guides, and
  no Brief or Relay file was touched.

Review fixes (review-M-Z12-2-1.md, findings 1 to 8). These replace the matching sentences above.

1. How FF Beacon works: "Some places use FF Beacon values whichever source you pick: the Trade
   Calculator, Trade Ideas, trade grades, the FAAB calculator, a league's Waivers page, On The
   Clock and Game Plan." (A list checked against the code, in place of the reviewer's "tools that
   tell you what to do", which is broader than what was checked.)
2. FAAB guide: "It raises your walk-away line, the most it says he is worth to you, to at least
   70 percent of your full season budget, and up to about 90 percent for the biggest upgrades,
   never more than you have left."
3. Draft pick paragraph now ends: "Where it does not, the pick is priced by FF Beacon Values.
   Trade tools price every pick from FF Beacon values." (The first name is the source's live
   display name.)
4. "Without a league connected, the range follows the need you pick, and for Starter you need
   now it is 85 to 100 percent." and "Chopped leagues do not use this rule."
5. lib/faab/settings.ts loadFaabSettings now logs a failed read. One added line beside another
   batch's new function in the same file.
6. Draft guide: a missing format name reads "your format" and the chip is dropped. When the list
   of boards or formats cannot be read: "The format list could not be loaded just now."
7. New app/guides/faab-strategy/page.test.tsx and
   app/guides/fantasy-football-draft-guide/page.test.tsx render both pages with a failed read.
8. app/about/page.tsx (both branches): "Pick the one you trust and values across the site follow
   it, league power rankings included. Trade grades, the FAAB calculator, On The Clock and Game
   Plan always use FF Beacon values."
   lib/llms/llms-full-txt.ts: "The reader picks one in the site header and values across the site
   follow it. Trade grades, the FAAB calculator, On The Clock and Game Plan always use FF Beacon
   values."

About panel helper (app/about/page.tsx line 386) now reads: "You pick the source and the format
for the values you browse."

lib/draft-value/build.test.ts has a change in the tree that is not from this batch. It belongs to
M-Z09-2-2 (#294's test) and was not touched.

Checks: vitest on app/guides, lib/guides, lib/draft-value, lib/faab, app/about, lib/llms and
app/tools/faab, 970 of 970 passed. tsc clean. eslint clean. Not checked in a browser.
