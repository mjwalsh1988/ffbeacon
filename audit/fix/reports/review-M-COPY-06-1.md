Review, batch M-COPY-06-1 (#179 to #188)

Verdicts
- #179: safe to ship as built
- #180: not safe until findings 1 and 2 are fixed
- #181: safe to ship as built
- #182: safe to ship as built
- #183: safe to ship as built
- #184: safe to ship as built
- #185: safe to ship as built
- #186: safe to ship as built (finding 3 is a note for #104)
- #187: safe to ship as built
- #188: safe to ship as built

No blocking findings.

Findings

1. #180, should fix. app/leagues/[league_id]/matchups/page.tsx:649 and 698.
The owner asked for the meaning in the visible caption. The builder put it in the Panel helper, a plain paragraph above the table with no tie to it (components/dashboard-panel.tsx:89). The table's own caption is still hidden and was cut to "Every team by strength of schedule." A screen reader user who jumps to the table no longer hears "Rank 1 is the hardest", which the old hidden caption said.
Fix: make the ready caption visible and give the meaning only there, so it is said once.
- Line 685: helper={ready ? undefined : SOS_HELPER[board.sosState]}
- Remove "ready" from SOS_HELPER and type it as Record<Exclude<ScheduleBoard["sosState"], "ready">, string>. Test board.sosState directly in the helper expression so TypeScript narrows it: helper={board.sosState === "ready" ? undefined : SOS_HELPER[board.sosState]}
- Replace the caption with:
  <caption className={ready ? "pb-3 text-left text-[15px] leading-relaxed text-ink-muted" : "sr-only"}>
    {ready ? (
      <>
        <span className="sr-only">Every team by strength of schedule. </span>
        Left is opponent points per week in games to come. Played is the rank of the schedule so far. Rank 1 is the hardest.
      </>
    ) : (
      the existing season-over text, unchanged
    )}
  </caption>

2. #180, should fix. Same file, lines 767 to 771 and 782 to 785.
The column headings now carry the full names, but every cell still repeats them in hidden text. Moving down a column or across a row in table mode reads "Left: opponent points per week, games left, 108.2 opponent points per remaining week" and "Played: rank of the schedule already played, 3rd hardest schedule played so far".
Fix: drop the hidden suffix from the Left cell, leaving <span>{fmtPoints(row.remainingPoints)}</span>, and shorten the Played suffix to <span className="sr-only">{" "}hardest</span>. Remove the comment at 762 to 765, which explains the suffix.

3. #186, minor, no change needed in this batch. app/leagues/[league_id]/matchups/[week]/[roster_id]/page.tsx:610.
The prop is week >= playoffWeekStart. The page header at line 568 also requires a league that is not chopped. What shows today is true either way, because the playoff branch gives no reason. If #104 later adds "has a bye or is out of the bracket" to this branch, a chopped league would be told it has a bracket. #104 must pass the header's full rule (its verifier note says the same) and decide what a chopped league reads.

4. #180 and #186, minor, test gaps.
Nothing tests the strength of schedule table's caption or headings, and nothing tests that the matchup page passes the right playoffs value. MatchupTable's two branches are tested. SosPanel is a private function in the page file, so a test needs it exported or moved. I would not hold the batch for this.

Checked, nothing wrong found
- #179: the columns match the table header in both picks states. Top three and bottom three are marked in words on every position cell (components/power-rankings-row.tsx:290). The verifier's "odds or playoff result" wording is used.
- #180 truth: Left is the stored average of opponents' points in remaining games. Played ranks the average actual score of opponents already faced. Both rank highest first, so rank 1 is hardest in both (lib/league-schedule/insights.ts:72, lib/power-pulse/engine.ts:958). The hidden ": full name" span follows a pattern already used in the project, and each heading is read once. The season-over caption is unchanged, as the verifier asked.
- #181: text matches the audit wording. The helper is gone and the link back stays. The title still says "roster {n}", which the brief does not cover.
- #182, #183: text matches the verifier's and the audit's wording. The no-season version reads as a sentence. The notice shows only when no weeks are stored.
- #184: one name in both states, aria-checked carries the state, and both visible labels are inside the name. The test checks behavior, not only the string.
- #185: compared the old and new snapshots in a script. They are identical once the list labels are masked. Eight labels changed, all to the approved names.
- #186: the page is the only caller of MatchupTable. The prop is required, so a new caller cannot forget it. The share images and the "unpaired" panel still give the odd-number reason. #104 names the table and the two image routes. It does NOT name the "unpaired" panel in schedule-empty.tsx. No page renders that kind today, so no reader sees it, but the builder's report is wrong to place it under #104.
- #187: both button names start with the visible words. The verifier says the table row link in league-results.tsx is a different control this fix does not touch, and leaves changing it as an option. Its visible text is the league name, which is inside its spoken name, so voice control works. Leaving it is within the brief.
- #188: the lookup page only reads. The help text id is unchanged.
- Focus, tap targets, heading order and live regions: nothing in this change alters them.

Checks run
- vitest on components/league-schedule, components/league-overview-toggles.test.tsx and app/tools/league-pulse: 12 files, 78 tests passed.
- eslint on the touched files: clean.
- tsc: one error, outside this change: lib/calculate-projection-accuracy.ts(451,38), 'unfinishedFrom' is possibly null.
- Not checked in a browser. The fit in the 340 px rail is still unseen.
