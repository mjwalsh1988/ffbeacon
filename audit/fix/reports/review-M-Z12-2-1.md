Review M-Z12-2-1 (audit 73, 74, 158, 159, and the guide part of 295)

VERDICT: fix before commit. All four issues are built and the failed-read work is sound, but
two new sentences are not true today (findings 1 and 2) and one kept sentence now contradicts
the paragraph above it (finding 3). No high findings. 3 medium, 5 low. Copy edits only for the
three mediums.

FINDINGS

1. Medium. #158. app/guides/how-ff-beacon-works/page.tsx, ValuesSection, about line 430.
   "values across the site follow it ... Tools that give a verdict on a trade are the
   exception."
   Trade tools are not the only exception. These also always use FF Beacon values:
   - FAAB calculator: app/tools/faab/actions.ts:814 and 908, calculator-data.ts:82
   - a league's Waivers page: app/leagues/[league_id]/waivers/page.tsx:151
   - On The Clock: lib/on-the-clock/board-loader.ts:55 and following
   - Game Plan: app/leagues/[league_id]/game-plan/page.tsx:230
   Failure case: a reader on KTC opens the FAAB calculator. Its own notice says the result
   uses FF Beacon values, not KTC. The guide says only trade tools do that.
   Fix: "Pick the one you trust in the site header and values across the site follow it, league
   power rankings included. Tools that tell you what to do use FF Beacon values, whichever
   source you pick. That covers the Trade Calculator, Trade Ideas, the FAAB calculator and On
   The Clock." Keep the calculator link. Update page.test.ts, which matches the old wording.
   The narrow claim I was asked to confirm, that the Trade Calculator and Trade Ideas always
   use FF Beacon, is true: lib/signal-check/values.ts:85 and 136,
   app/actions/trade-finder.ts:354 and 554, trade-ideas/page.tsx:345.

2. Medium. #73. lib/guides/faab-all-in.ts, allInRuleText.
   "It raises your walk-away line, the most it says to pay, to at least ..."
   The walk-away line is not the most the calculator says to pay. The "Make sure I win" goal
   may bid up to goal.sureMaxOverWorthPct over it (25 by default, and the saved row has no goal
   key, so 25 is live): lib/faab/ladder.ts:454-460.
   Failure case: a 100 budget, all of it left, walk-away 70. The sure bid can be up to 88.
   Fix: "It raises your walk-away line, the most it says he is worth to you, to at least 70
   percent of your full season budget, ..."

3. Medium. #158. how-ff-beacon-works/page.tsx, the draft pick paragraph.
   The builder removed the sentence saying verdict tools use FF Beacon for players and picks,
   and kept "A draft pick is priced by your value source when that source has a value for it.
   Where it does not, the pick is priced by FF Beacon, and trade tools say so."
   Trade tools never price a pick from the reader's source: they pass FF Beacon in, and
   lib/pick-pricing.ts:46 then has no fallback to report. Their notice is about the whole
   result, not a pick that fell back. The paragraph reads as if a KTC reader's pick is priced
   by KTC in the Trade Calculator.
   Fix: end the paragraph "Where it does not, the pick is priced by {pickSource.display_name}.
   Trade tools price every pick from FF Beacon."

4. Low. #73. faab-all-in.ts. The figures leave out two cases.
   - Manual mode with low need uses 55 to 75, so "at least 70 percent" is not true there.
   - Chopped leagues never use this rule (worthPctOverride, ladder.ts:347-353), while the
     guide's chopped section says "Everything above still applies."
   Fix: make the last sentence "Without a league connected, the range follows the need you
   pick, and for Starter you need now it is 85 to 100 percent." Add "Chopped leagues do not use
   this rule."

5. Low. #73. lib/faab/settings.ts, loadFaabSettings. A failed settings read returns the
   defaults with no log, and memoises them for 60 seconds. The guide now prints them as the live
   rule. Harmless today because saved and default are the same. It would be wrong during an
   outage once an admin changes them. Fix: log the error there. The function predates the batch,
   and another batch is editing this file, so pass it on.

6. Low. #74. fantasy-football-draft-guide/page.tsx. When the list of boards or format_configs
   cannot be read, activeFormat is undefined, so the masthead chip and "The short version" print
   a slug: "come off the board in redraft-ppr-std". The format picker also disappears with no
   word. The fallback is old, but this is the failure path the batch set out to make honest.
   Fix: use "your format" in the sentence, drop the chip, and show "The format list could not be
   loaded just now." in place of the picker when boardFormats.failed.

7. Low. #74. No test renders either page with a failed read. The loader tests are good, but
   removing the failed prop's use in BoardSection, or the market.failed branches in the FAAB
   guide, would leave every test green. Fix: one test per page.

8. Low, outside the batch's files, same false claim as #158.
   - app/about/page.tsx:396-397 and 402-403: "Pick the one you trust and every page follows it,
     including the trade grades and the league power rankings."
     Should say: "Pick the one you trust and values across the site follow it, league power
     rankings included. Trade grades and other tools that tell you what to do always use FF
     Beacon values."
     The panel helper at line 387 also needs a change: "You pick the source and the format. The
     rest of the site follows that choice." Should say: "You pick the source and the format for
     the values you browse."
   - lib/llms/llms-full-txt.ts:150: "every value on the site follows it". Not in the builder's
     report. Same correction.

CONFIRMED

#73
- The budget meant is the full season budget. ladder.ts:225 dollarsFromPct takes the percent of
  totalBudget and then caps it at the money left. The builder is right, and the old "of what
  you have left" was wrong.
- The live faab_calculator_settings row has no leagueDump, marginal or goal key, so 12, 7, 70 to
  90, 85 to 100 and the floor of 5 are the live values. The row's older "dump" block (medium 75
  to 95) drives only the fallback for a player with no projection, not this rule.
- League mode always uses the medium range. The 90 is a sliding floor and a higher worth wins,
  so "keeps the higher figure" is true. "Starter you need now" is the form's exact label
  (faab-form.tsx:61). The rule-off wording is true and has no figures.
- The guide names two of the four triggers. It does not say they are the only ones.

#74
- Both guides are force-dynamic, so there is no static page to hold a failure.
- The market read throws inside unstable_cache, so a failure is never stored. The draft board
  reads are not cached.
- On failure the table cells say "Not loaded", the masthead counts say "Not loaded", and no zero
  or "Nothing measured yet" is shown. The "How much to bid" paragraph is left out, which claims
  nothing false. Errors are logged.
- The other callers of loadPriorCellsCached get the same result as before, and it still never
  throws.

#295
- Done by this batch. The page now says "This list could not be loaded just now. Reload the page
  to try again." in place of "That is a real answer, not a missing one." The real-answer
  sentence shows only when the read worked. It means the same as the brief's wording, so no
  change is needed. Both loaders return a failed flag, and the written guide still shows. The
  guide is the only consumer left.

#159
- Wording only. No file in lib/projections, lib/start-sit or lib/calculate-defense-splits.ts
  changed. lib/power-pulse/settings.ts has a change in the tree from another batch, not reviewed
  here.
- The default for WR and QB is 0. The live settings row holds only DB 0, DL 0.33 and LB 0, so WR
  and QB are 0 live. The stored multipliers for 2025 and 2026 are exactly 1 for every WR and QB
  row, while RB runs from 0.957 to 1.054.
- The reason given is true: the measured means are -0.011 for QB and -0.065 for WR.

Checks
- vitest on lib/draft-value, the new test files and the playoffs guide test: 109 of 109 passed.
  tsc clean. eslint clean on the batch's files.
- Copy rules: ASCII punctuation, no stock phrases, no contrast frames found in the new
  sentences. No guard test was touched.
- lib/draft-value/build.test.ts also has a change in the tree that this build report does not
  name (a market snapshot date failure test). Settle which commit owns it.

NOT CHECKED
- Not opened in a browser or with a screen reader. The failure branches were read, not rendered.
