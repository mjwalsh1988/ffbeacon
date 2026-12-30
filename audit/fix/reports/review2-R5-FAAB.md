Second review R5-FAAB: the review fixes, and the count on the share image

VERDICT: ready to release. All six findings are fixed, no bid figure moved, and the count in the share link is acceptable. 0 high, 0 medium, 2 low (both optional).
Checked 2026-12-30, NFL week 17, on the working tree and on live data (reads only).

FINDINGS

1. LOW. The "top rival bid" lines still leave teams out without saying so.
   Where: components/faab/bid-hero.tsx (last paragraph) and components/faab/win-chance-chart.tsx:120-122.
   Case: league 143973ec, Tyrone Tracy Jr. The simulated top rival bid is 0 at the middle, upper and top marks, so the card says "The top rival bid is most likely between 0 and 0 FAAB." and the chart says "The most likely top rival bid is 0 to 0." Ten teams, one of them holding 300, are not in that figure. The caveat in the explanation names "this price and the chance to win", not this figure.
   The caveat sits on the same card, close to the hero line, so nobody is badly misled.
   Fix: when market.rivalsOut is above 0, write "The top bid from the teams we count is most likely between X and Y FAAB." in both places.

2. LOW. The share route accepts a pair of values the page never writes: k=chopped with out above 0 (app/api/og/faab/params.ts:103-109).
   Case: "&k=chopped&out=10" draws a "Chopped league" tag beside "not counting 10 teams out of the playoffs". A chopped league has no playoffs.
   Fix: refuse out above 0 when k is chopped, with the same "Invalid teams out", and one test.

THE SIX FINDINGS FROM THE FIRST REVIEW
I priced the same 57 redraft, 4 keeper and 6 dynasty leagues again and scanned the headline, explanation, notices, reasons and signals of all 171 redraft cards. Every one has teams left out, and 84 have a team that cannot be placed. None contradicts itself, none calls an unplaced team "still in the playoffs", none says "Nobody else", none has a non-ASCII character. The caveat is in the explanation of all but the 3 "Not enough FAAB left" cards, which show no bid.
1. Fixed. League 03d497aa, Justin Jefferson, now reads: "We do not have the results of the last playoff round yet. This bid counts your lineup for week 17 only. 6 teams are out of the playoffs. They can still bid, but this price and the chance to win do not count them." and "5 rivals that may still be in the playoffs would start him too, so expect company."
2. Fixed. The caveat is in the explanation, inside the bid band, outside any disclosure and with no breakpoint class. League 143973ec still says 0 and 65 percent, now with "10 teams are out of the playoffs..." and "0 should win him against the teams we count." The live region and the copied text add "not counting 10 teams out of the playoffs" right after the chance, so the stated chance says whom it leaves out.
3. Fixed, for the signal label and the headline.
4. Fixed. League 046b63d3: "9 other teams are out of the playoffs. They can still bid, but the chance to win does not count them."
5. Fixed. Week 18 says "Most fantasy playoffs are over, so this bid counts week 18 only."
6. Fixed. The hint is true for every allowed setting, including 18, where no week follows.

NO BID MOVED
- Against my own run of the first build: 199 rows, all identical in value, make sure, walk away, win chance, rival counts, budgets and the "empty the clip" mark.
- The five moved rows are leagues 127d34fa (3) and 05c3a08f (2). The first build shows the same five moves between its 14:49 run and my run at about 15:05, with no code change behind them. The league rows were updated at 14:50 and 15:01 Eastern, and four teams went from unknown to placed. So stored data is the cause. In 05c3a08f the harness also picked a different team, which is why the budget differs.
- The diff agrees: apart from words, the only new value is rivalsUnsure, and no price reads it.

THE TWO ADDITIONS
- All-leagues list: true and wanted. That row shows the chance with no explanation under it, so without the clause it had the problem of finding 2. It uses the same function as the live region, and adds nothing when no team is left out.
- "Little competition": true in every branch that reaches it. It needs at least 95 percent of simulated auctions with no other bid, teams left out, and an interested count that is not zero or is unknown because the rival check is off. "No playoff team needs him" would be false or unproven there. With the current settings I expect it to be rare, and no card in my run showed it.
- "One playoff team might want him" and its "possible" form are true too.

THE SHARE IMAGE
- A number from the link is acceptable. The route already takes the bid, walk-away, budget, win chance and league kind from the link and derives none of them. Only the player's name, position, team and photo come from the database. A forged link can already show any bid and any chance, so a forged count adds no new kind of false claim.
- It cannot be abusive. The value must be digits only, 0 to 99, and it is printed as a number inside a fixed sentence. No text from the link reaches the picture. An empty, signed, decimal, wordy or 100 value gets a 400, and the tests cover those.
- Do not re-derive it on the server. That would need the league in the link, which this route refuses on purpose for privacy, and a full bid calculation for each picture. The count does not name a league or a team.
- Leaving it out is the safer direction to check: a stripped "out" gives the bare chance the picture showed before.
- Unchanged: parameters are checked first and out is checked last, then the request slot is claimed (og_faab, 20 a minute, refuses when it cannot be read), then the player is read. Links with no team left out are the same as before.
- Existing before this piece: the player read ignores its error, so a failed read draws "Player not found" with a 60 second cache. Not made worse here.
- route.test.ts pins the list of accepted parameters. "out" was added with a reason. It is a count, so the rule the test protects still holds.

ACCESSIBILITY AND WORDS
- The rival table keeps its caption and headers. Each new clause is plain text in the paragraph it belongs to, no figure is drawn twice, and nothing is hidden at a breakpoint. The live region still speaks one sentence. The picture's new line is in the ink color at 32 px.
- The new sentences are plain ASCII, American English and free of the banned phrasing.

CHECKS
- npx vitest run on lib/faab, components/faab, app/tools/faab, app/admin/faab and app/api/og/faab: 57 files, 855 tests, all pass.
- npx tsc --noEmit: no errors. npx eslint on the same folders and scripts/faab-calibrate.ts: clean.
- No test was weakened. The changed expectations follow the new words.

NOT CHECKED
- The live page in a browser or with a screen reader.
- The rendered picture. I read its code and its test; the builder says they looked at one.
- verify:idp-invariant was not run again. These changes are words and the share link.
