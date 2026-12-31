Review report: L-DATA-01-1 (rankings hub and boards)

Verdict: pass with two low findings. All four briefs are met. Both findings are FAQ sentences in lib/rankings/faq.ts.

Findings

1. Low, lib/rankings/faq.ts:200 (question 6, "Who is rising and falling in value right now?").
   On a capped view the answer counts only the 500 rows shown but says "Of the N players on this board". The same FAQ now says the full board is larger, so the page gives two different boards.
   Failure case: /rankings/dynasty-ppr-sflex on FF Beacon, all positions. It says 495 players on this board have a full 30 days. The board has 688 players and 668 of them do. The biggest faller is also the biggest of the top 500 only (-94.3% against -95.3% on the full board).
   Fix: when cappedTotal is not null, say "Of the N players in this top 500 with a full 30 days of history" (number from rows.length), and scope the climber and faller to the same group. Add a test for the capped and uncapped wording.

2. Low, lib/rankings/faq.ts:186 and :188 (question 5).
   "Nothing here is hand-ranked" is not true for FF Beacon while a hand adjustment is live. The claim is older than this unit, but the new capped sentence repeats it, and FF Beacon dynasty boards are where that sentence mostly shows.
   Failure case: FF Beacon dynasty-ppr-sflex. The rank 8 player's newest row has value 8,776 and formula_offset -975 (market 9,751), so a hand adjustment lowers his value and can move his rank.
   Fix: drop the clause in both branches, for example "The board is free to read with no account needed." Keep the rest. If the owner wants the claim kept, limit it to sources other than FF Beacon.

Confirmed
- #1031: already fixed. app/rankings/page.tsx:135 says "30-day movement". No seven-day claim in app/rankings, app/api/og, lib/llms, app/my-beacon/page.tsx, app/author or the terms guide.
- #487: "Top 500 of 699" is one template string, so one text node. It shows only with no position chosen and more than 500 players. Both numbers come from the rows and the full list. The full list is read with fetchAllRows in ordered pages, so it is not capped at 1,000. A failed read shows no count.
- #487: every ranked player on every source and format has one of the six filter positions (read-only query), so "Pick a position to see everyone" holds.
- #486: high and low are the market range plus the newest row's offset. The newest row is always inside the 30-day window (the stale gate is at most 10 days), so low <= current <= high for every player. Change, volatility, rank and data points are untouched. Offsets are whole numbers and zero for every outside source. The stored range is wrong today for one row on each of 6 FF Beacon formats, and corrects at the next trend run.
- #1032: the first board row holds the highest value on all 24 source and format pairs. The clause is dropped when the value is missing. No source name or scale is hardcoded.
- The FAQPage data and the visible FAQ are built from the same array.
- Tests: 7 files, 63 tests passed (faq, calculate-trends-ties, components/rankings, rankings-formats, locale-guard). No guard test changed.

Not checked
- No browser pass. tsc and eslint were not rerun.

Noticed, outside this unit
- On a position view the heading still says "Every ranked player, in one sortable view." It did before this change, and the brief covers the all-positions view only.
