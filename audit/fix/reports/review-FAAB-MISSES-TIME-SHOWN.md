Review of FAAB-MISSES-TIME-SHOWN

VERDICT
Pass after fixes. The rule is right and no bid moves. One finding needs a fix: how a shown-only line reads.

FINDINGS

1. Medium. A shown-only line reads as if the bid was lowered.
   lib/faab/signals.ts lines 157 to 172, shown by components/faab/signal-list.tsx lines 28 to 56.
   What a reader sees for Malik Willis: under the heading "What moved it", a red down arrow, "Misses time",
   and "Played only 58% of the weeks he was projected or ruled out for. Points you cannot start are points
   you did not buy." The heading, the arrow and the last sentence all say the bid came down. The only
   sign that it did not is a missing percentage. A screen reader user gets the heading and the sentence
   and nothing that corrects them.
   The builder compared it with "Boom or bust" and the ceiling line. Those use the neutral dash, and
   "Boom or bust" says it widens the range. The season line in lib/faab/market.ts line 311 is also
   neutral and says it does not move the number. This is the only player line that is red and moves nothing.
   Ruling: yes, a reader is misled.
   Smallest fix, in availabilitySignal only. The heading, the label, the trigger and the bid stay as they are:
     detail: movesBid
       ? `${share} Points you cannot start are points you did not buy.`
       : `${share} This does not change the suggested bid.`,
     tone: movesBid ? "bad" : "neutral",
   Exact sentence for Willis: "Played only 58% of the weeks he was projected or ruled out for. This does
   not change the suggested bid."
   Test: signals.test.ts line 164 must expect tone "neutral" for the shown-only line and the new sentence.
   Add that a line that does move the bid keeps tone "bad" and the old sentence.

2. Low, optional. The comment at components/faab/signal-list.tsx line 8 ("Every reason the number moved") is no
   longer exact. No reader sees it.

WHAT WAS CHECKED

Method: the real loadPlayerOutlook and calculateLeagueFaab ran on live rows, once with signals.ts from HEAD
and once with the working tree. Both runs shared the same stored reads. Every non-GET request was blocked,
and none was attempted. The week was set to an earlier one because today's week, 16, is past the
calculator's last regular week, so nothing is priced there.

(1) Bids are identical.
- No league, redraft-ppr-std: 878 offense, kickers and team defenses at week 12, and 1,868 defenders at
  week 14. That is 2,746 players. Each was priced as a standard and as a chopped league, which gave 2,960
  priced ladders. Bids that differ: 0. Any other outlook field that differs: 0.
  The market win curve was left out of this pricing. It does not read these signals.
- One 12-team FAAB league (fe63a602) at week 10: 351 players tried, 222 priced, 76 with a bid above $0,
  15 of those among the players who gain the line. The whole report except the signal list was compared.
  Reports that differ: 0.
- A second league (7da427f2): 122 reports, 0 differ. Every suggested bid there was $0, so it is weak evidence.
- Not compared live: league mode in a chopped league. The teams tried were already chopped. It uses the same
  combinedMultiplier, and a multiplier of exactly 1 cannot change it.

(2) Named players, source sleeper.
- Malik Willis gains the line at 58%, multiplier 1.
- Jimmy Horn Jr. keeps the line at 71% and his discount, 0.9871.
- Josh Allen and Amon-Ra St. Brown have no line.
- 414 players gain the line (178 offense and kickers, 236 defenders). Nobody loses it. All 87 existing
  lines are unchanged. Everyone who gains it has at least one ruled-out week.

(3) Order. All other lines keep their order for every player compared. A new line sorts below every line that
moves or widens the bid and above the ceiling line. No risk count or badge reads these signals.

(4) Missing or failed read. Neither creates nor removes a line, by code and by test. The signals are built per
request and are not cached, so a failure is not stored.

(5) Source and cache. Both reads of the accuracy table name the one resolved source, the same scoring key and
the blended row. No cached shape changed, so no key needs a new version.

(6) Both callers pass the same three fields to the one buildSignals. The all-leagues check goes through
calculateLeagueFaab.

Accessibility and mobile: the line is real text in a list, and the arrow is hidden from screen readers. On a phone it
sits in the "More detail" disclosure, reachable by keyboard. Finding 1 is the only gap. Read from the code,
not checked in a browser.

CHECKS RUN
- npm run typecheck: clean.
- eslint on the five changed files: clean.
- Tests for lib/faab, components/faab, app/tools/faab and shown-availability: 53 files, 729 passed.
- The new tests against HEAD's signals.ts: 2 fail, as they should (one in each test file).
- Full suite and build not run.

The database was only read. No code was changed.
