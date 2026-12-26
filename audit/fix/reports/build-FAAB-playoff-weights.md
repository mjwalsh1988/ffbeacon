FAAB playoff weight rule (audit #148, approved by the owner)

Not committed. No migration, no database write.

What was built
- New lib/faab/playoff-weights.ts: reads the stored winners bracket and settings (through loadLeague, loadRosters and playoffStates), decides alive, bye, eliminated, over or unknown, and weighs the weeks.
- Alive: the current round counts 1, the next round 0.5, every later round 0.25 (the last two times the existing playoff week weight setting). With one week rounds that is next week half, then a quarter. Both weeks of a two-week round count the same.
- Bye (first round only): this round counts 0, the next game counts in full.
- Eliminated or playoffs over, redraft: every rung is the league minimum, headline "Bid the minimum", no dump, no reasons list.
- Eliminated or over, dynasty or keeper: priced exactly as before.
- Unknown (no bracket, a finished round unscored, round count not matching the settings): priced as before, on this week only, and the page says so. A failed league read still fails the whole bid.
- Chopped leagues and regular season weeks are unchanged. So is a site with the playoff value setting off.
- The superflex quarterback emergency looks at the first week that counts, so it works on a bye.

Where the sentence shows
It opens the bid explanation at the top of the card (both the FAAB tool and League Waivers) and replaces the old "priced on this week only" notice. On the FAAB tool it is also added to the screen reader announcement and to each row of the all-leagues list. League Waivers shows it but does not add it to its announcement: that is components/faab/waivers-panel.tsx, outside this batch. One line there would fix it.

New sentences ("This team" and "this team's" for a looked-up team; N is the week)
- "Your team is still in the playoffs. This bid counts the current round in full and gives later rounds less weight, because they may not be reached."
- "Your team is in the last playoff round. This bid counts the weeks left in it."
- "Your team has a playoff bye, so this week does not count. The bid starts with the next game and gives the rounds after it less weight." (ends after "next game." when that game is the final)
- "Your team is out of the playoffs, so this claim cannot change the season. Bid the league minimum if you still want him."
- "Your team is out of the playoffs. The bid counts his dynasty value and your lineup for week N." (dynasty; "your lineup for week N only" with no dynasty value)
- "This league's playoffs are over, so this claim cannot change the season. Bid the league minimum if you still want him." (and the dynasty form)
- "We could not read this league's playoff bracket, so this bid is not priced for the playoffs. It counts your lineup for week N only." (dynasty: "It counts his dynasty value and your lineup for week N.")
- Headline: "Bid the minimum"

Choices to check
- "A quarter for each week after that" is read as a quarter for every later round, not halving again.
- An eliminated dynasty team keeps today's pricing, which still includes this week's lineup gain and can still trigger the empty-the-budget range.
- Rivals are still modeled on this week, eliminated rivals included.

Checks
- vitest on lib/faab, app/tools/faab, components/faab, lib/league-waivers: 651 passed, then the calculation file again, 31 passed. Regular season figures were captured before the change and match.
- eslint clean. tsc: no errors in these files; four errors in app/leagues/[league_id]/game-plan/page.tsx belong to other work.
- Not checked in a browser or with a screen reader.

Files
lib/faab/playoff-weights.ts (new), lib/faab/league-faab.ts, lib/faab/ladder.ts, lib/faab/types.ts, lib/faab/league-faab.calculation.test.ts, app/tools/faab/league-panel.tsx

Review fixes (review-FAAB-playoff-weights.md)

- 1: missed and eliminated teams are settled before any "results are late" test. A finished round with no winners is read off final stored scores (loadCompletedResults, called only when needed; a failed read throws). A tie or missing score gives "Sleeper has not posted the results of the last playoff round yet, so this bid is not priced for the playoffs. It counts ..." A team is called alive only when no open finished game could be its own, so a bye team stays alive.
- 2: eliminated or finished dynasty and keeper teams are priced on dynasty value only ("Your team is out of the playoffs. This bid counts his dynasty value only."). With no value: "Your team is out of the playoffs and we have no dynasty value for him. Bid the league minimum if you still want him." Choice to check: the recommended bid equals his dynasty worth for both goals, with no win chance. The rival price comes from this week's lineups, so using it would have let a big week change the bid.
- 3: the swap for a team still playing is built only on weeks with weight above zero.
- 4: LeagueRow has hasPlayoffs (lib/power-pulse/load.ts, the one file outside the FAAB folders). "This league has no playoffs set in Sleeper. This bid counts your lineup for week N only."
- 5: the Waivers panel announces the sentence.
- 6: a done season shows one figure: no goal choice, no other-goal line, no "range is wide" or "roster upgrade alone" notice.
- 7: the every-league list shows the sentence on bench-only rows.
- 8: "Your team is out of the playoffs, so this claim cannot win you the title." ("This team ... win it the title"; "This league's playoffs are over, ...").
- 9: the admin playoff weight no longer touches the half and quarter.
- 10: not built. Owner question: late in the playoffs, should teams already out stop raising the expected price (and, on a bye, should rivals be judged from the next game)?

Checks: vitest lib/faab, app/tools/faab, components/faab, lib/league-waivers, lib/power-pulse: 71 files, 926 passed, plus components/faab/one-bid.test.ts (3). tsc clean, eslint clean. Not checked in a browser or screen reader. No commits.

Second review fixes

- 1 (lib/faab/playoff-weights.ts): "We do not have the results of the last playoff round yet, so this bid is not priced for the playoffs. It counts your lineup for week 16 only." (dynasty: "It counts his dynasty value and your lineup for week 16.")
- 2 (lib/faab/ladder.ts): an eliminated dynasty or keeper bid is never under the league minimum, starter or not (capped at the money left).
- 3 (ladder.ts): when the richest rival's money is known, both bids are at most that plus 1, or the league minimum if higher. Walk-away stays at his worth.
- 4 (components/faab/bid-result.tsx): no "Who else wants him" table on a one-figure card.
- 5 (ladder.ts): when the money left is the limit: "On dynasty value he is worth more than the 12 FAAB you have left. We have no estimate of what rivals will pay for him." (looked-up team: "the 12 FAAB this team has left"). Also in components/faab/bid-hero.tsx: a one-figure card no longer shows "Worth up to X FAAB to you. Above that, let him go.", which would have repeated the false sentence. This removes that line from redraft minimum cards too.
- 6 (bid-result.tsx): no win chance chart and no "What he adds to your team" on a one-figure card.
- 7 (lib/faab/league-faab.ts): with the dynasty value setting off, dynasty and keeper teams that are out get the redraft sentence: "Your team is out of the playoffs, so this claim cannot win you the title. Bid the league minimum if you still want him."
- 8 (components/faab/one-bid.test.ts): the source pattern test for the goal choice is replaced by renders of BidResult. The two other source pattern tests (every-league row, waivers announcement) stay.

Tests added in lib/faab/league-faab.calculation.test.ts and one-bid.test.ts. vitest lib/faab, components/faab, app/tools/faab: 47 files, 672 passed. tsc clean. eslint on the changed files clean. app/tools/faab/league-panel.tsx not edited. Not checked in a browser or with a screen reader. No commits, no SQL.

Noticed, not fixed: a redraft team that is out can still see "The top rival bid is most likely between X and Y FAAB." on its minimum card (bid-hero.tsx, from ladder.rivalTop).

Third review fixes

- 1 (components/faab/bid-result.tsx): a one-figure card draws no "What moved it" list.
- 2 (lib/faab/league-load.ts): loadPlayerValues and loadEliteValue throw on a failed read. Nothing is cached. The bid shows the existing "Something went wrong pricing that bid. Try again." and the every-league row "We could not read this league just now. Try again in a moment." In lib/league-lineups/data.ts a failed value read no longer passes as no values: the page loads, names no cut, and says "We could not read player values, so no cuts are suggested. Reload the page to try again."
- 3 (lib/faab/ladder.ts): no rival range on redraft minimum cards. The win chance stays.
- 4 (ladder.ts, league-faab.ts, types.ts, playoff-weights.ts, bid-view.ts, bid-hero.tsx, bid-actions.tsx, app/tools/faab/league-panel.tsx): on a one-figure card where the minimum is more than the money left, the headline is "Not enough FAAB left" and the text is "This league's minimum bid is 5 FAAB and you have 2 left, so you cannot claim him." (looked-up team: "... and this team has 2 left, so this team cannot claim him."). No bid figure is shown, spoken, copied or shared, including the every-league row. The playoff sentence drops its advice: "Your team is out of the playoffs, so this claim cannot win you the title.", "Your team is out of the playoffs.", or "Your team is out of the playoffs and we have no dynasty value for him." Not said when we hold nothing on the team's money.
- 5 (ladder.ts): when the rival cap set the bid, "The richest rival has 12 FAAB left, so 13 is enough." or "The richest rival has 0 FAAB left, so the league minimum is enough." replaces the "no estimate" sentence.

Checks: vitest lib/faab, components/faab, app/tools/faab, lib/league-lineups, lib/league-waivers, lib/start-sit/lineups-parity.test.ts: 61 files, 846 passed. tsc clean, eslint clean. No browser or screen reader check. No commits, no SQL.

Noticed, not fixed: cards that are not one-figure still show Math.min(minimum, money left), a bid Sleeper would refuse when the minimum is higher (older behavior, outside this finding's recommended fix).

Unaffordable minimum on every card (closes the item noticed above)

- One rule, cannotBidSentence in lib/faab/ladder.ts. buildLadder calls it, so league, looked-up, chopped and manual cards all pass through it. The manual rank and value estimate, which does not use the ladder, calls the same function (app/tools/faab/manual-result.tsx).
- Headline "Not enough FAAB left", text "This league's minimum bid is 5 FAAB and you have 2 left, so you cannot claim him." (looked-up team: "... this team has 2 left, so this team cannot claim him."). The manual estimate shows and announces "Not enough FAAB left. This league's minimum bid is 1 FAAB and you have 0 left, so you cannot claim him."
- No bid figure, goal choice, rival table, chart, lineup gain, signal list, reasons, bid notices, copy or share. The every-league row shows the sentence in place of the figure (MultiLeagueList is now exported for its test).
- No minimum or a minimum of 0 is unaffected. An unknown budget (no roster row, or no published budget and none given) is not treated as 0.
- Playoff sentence on these cards appears only when the team is out or the playoffs are over.

Checks: vitest lib/faab, components/faab, app/tools/faab, lib/league-lineups, lib/league-waivers, lineups parity: 62 files, 852 passed. tsc clean, eslint clean on lib/faab, components/faab, app/tools/faab. New test file app/tools/faab/league-panel-rows.test.ts. No browser check. No commits, no SQL.
