Review of batch M-DATA-01-1: audit issues #84 and #85

Verdicts
- #84: not safe to ship until finding 1 is fixed. The sentence itself is true and correctly gated.
- #85: safe to ship as built.

Findings

1. #84, should fix. components/rankings/rankings-view.tsx, around lines 408 to 416, and lib/rankings/faq.ts:147-150.
   The owner asked to "say on the page" that these boards use the regular values. The sentence is only
   inside a closed FAQ item, below a board of up to 500 rows, under a question that does not hint at it
   ("Why do best ball redraft 1QB PPR rankings differ from other formats?"). A best ball drafter who reads
   only the title and the table still thinks the prices are adjusted, which is the harm the brief describes.
   This is a judgment on the owner's note: the brief's proposed fix, read alone, asks only for the
   sentence to be replaced, and that was done.
   Change: export the test from faq.ts as a small function, for example
   usesRegularValues(sourceSlug, formatSlug), and use it in both places. In rankings-view.tsx, when it is
   true, render the same two sentences as a visible paragraph directly under the "rankings-board-heading"
   h2, in the muted text style already used there. Build the text in one shared function so the paragraph
   and the FAQ answer cannot differ. Keep the FAQ sentence. No new feature, no value change.
   Another builder has this file open, so sequence the edit after theirs.

2. #84, minor. lib/rankings/faq.ts:151.
   The answer now says the board uses the regular redraft values, then ends "Switch format ... and the
   whole board reprices", which is false for a switch to the regular twin. The brief names only the
   boom-or-bust sentence, so this is outside its literal scope, but the new sentence creates the
   contradiction inside one answer. Change: when copiedValues is true, end with
   "Switch format with the Values button in the site header." and leave the ending alone otherwise.

3. #84, minor, outside this change. lib/guides/fantasy-football-terms.ts:177-182.
   The Best Ball entry says boom players "are worth more here than anywhere else" and links to
   /rankings/bestball-ppr-std. The statement is about the format, not our values. Record it as a follow-up.

4. #85, minor, no change needed. lib/calculate-trends.ts:354 and lib/seed-rankings.ts:190.
   Trends rank on market value (value minus formula_offset) and the board ranks on published value.
   One FF Beacon player per format has an offset on the latest day, so 4 to 9 players per format have a
   current rank in the trend job that differs from the displayed rank, by 8 places at most. Both ends of
   the movement figure use market value, so this creates no false movement. The code comments state it is
   deliberate.

What was checked for #84
- True for all three boards. Read-only query: 0 of 416, 0 of 416 and 0 of 702 FF Beacon values differ from
  the regular twin. The stored league types are redraft, redraft and dynasty, so the word chosen is right.
- FF Beacon is the only source whose supported list includes a best ball format. A reader who prefers
  another source falls through to FF Beacon, and the code tests the resolved source, not the requested one.
- TE premium boards are excluded, because their transform is te_premium and not identity.
- The name shown is the registry display_name. The slug is used only for the test.
- The FAQ structured data is built from the same array, so it matches.
- The page intro and meta description make no best ball value claim.

What was checked for #85
- Today's rank and every earlier rank (7, 30 and 90 days) come from the one sort that was changed, so both
  ends use the same order. The comparator is identical to lib/seed-rankings.ts:190.
- Simulated on production data, read-only, with the new order for the latest capture: 0 rank differences
  from the stored board for all DynastyProcess, FantasyCalc and KTC formats. FF Beacon differs only as in
  finding 4. Today's stored trends, from the old code, disagree with the board for 326 of 572
  DynastyProcess and 245 of 687 FF Beacon players on dynasty-ppr-sflex.
- Player ids are unique within a day's bucket (the job removes duplicates), so no tie remains. value is
  typed as a number and is not null here; a null offset is treated as 0. No day in the last 60 has two
  captures for one source and format, so that choice does not add movement either.
- rankings-table.tsx only displays the stored rank_change_30d. seed-rankings.ts already had the tie-break.
  No edit is needed in either. lib/brief-desk/bundle.ts uses the same function and gets the fix.
- Output shape is unchanged. No cache key bump is needed: the board cache is keyed on the nightly
  generated_at and is tagged for the nightly route.
- The builder is right that no manual step is needed. /api/cron/recalculate-derived is in vercel.json, runs
  runSeedRankings and then runCalculateTrends, and recomputes all past-day ranks from history. The wrong
  figures stay on the site until the first run after the deploy.

Tests
- npx vitest run on the two new files plus calculate-trends-staleness.test.ts: 3 files, 16 tests passed.
- eslint on the five files: clean. npx tsc --noEmit -p .: clean, no errors in any file.
- By reading, not by running with the fix removed (this review was read-only): the tie test fails without
  the tie-break, because the old order gives b, c, a then a, b, c. The three best ball cases fail without the
  new sentence. The second tie test passes either way, as intended: it guards real movement.
- Not checked in a browser.
