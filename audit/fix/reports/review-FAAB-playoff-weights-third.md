VERDICT: the eight second-review findings are fixed and the caps are sound, but fix findings 1 to 3 below before commit. 0 high, 2 medium, 3 low.

FINDINGS

1. MEDIUM. A one-figure card still says things moved the bid that did not.
   components/faab/bid-result.tsx:160, components/faab/signal-list.tsx:28 and 46-51, lib/faab/league-faab.ts:1735.
   "More detail" (open by default on a wide screen) still draws "What moved it" with every player and market signal. On a
   one-figure card none of them moves the bid: it is the league minimum, or the dynasty value alone.
   Case: a redraft team is out, minimum 0, and 3 of 11 rivals would start him. The top says "Bid 0 FAAB". The detail says
   "Other teams want him too, 17% to the bid" and "3 of 11 rosters would start him. Expect company." For a dynasty team
   the top says "This bid counts his dynasty value only", and the detail can say "Misses time, 8% off the bid".
   This is the same kind of contradiction as second-review finding 4, in a part that finding did not name.
   Fix: do not draw SignalList when view.oneBid is true, and leave signals out of the test that decides whether to draw
   "More detail" in that case. Give the test card in one-bid.test.ts one signal and add a "What moved it" row to its it.each.

2. MEDIUM. A failed value read becomes "we have no dynasty value for him" and a minimum bid.
   lib/faab/league-load.ts:545-558 (loadPlayerValues) and 836-838 (loadEliteValue), used at lib/faab/league-faab.ts:1538.
   Both functions drop the Supabase error. A failure gives an empty map or null, so dynastyValuePct is null.
   The swallowed error is older than this piece. The harm is new: before, the bid lost only the dynasty part of its blend.
   Now an eliminated dynasty or keeper team moves from assetOnly to minimumOnly.
   Case: a player worth 40 to an eliminated dynasty team, and the player_value_trends read times out. The card says
   "Your team is out of the playoffs and we have no dynasty value for him. Bid the league minimum if you still want him."
   That is false, and the member loses the player. CLAUDE.md: a failed request is not an empty answer.
   Fix: take error from the three reads and throw, as loadLeagueMoney in the same file does. loadPlayerValues is also
   called by lib/league-lineups/data.ts:509, so check that caller handles a throw, or catch it there. Add a test for each
   failed read.

3. LOW, fix before commit. The rival range on the redraft minimum card (the builder's open item).
   lib/faab/ladder.ts:570, components/faab/bid-hero.tsx:84.
   See question 3 below.
   Fix: rivalTop: assetOnly || minimumOnly ? null : (input.rivalTop ?? null). Add an assertion to the test "bids the
   minimum for an eliminated redraft team" that ladder.rivalTop is null.

4. LOW. When the league minimum is more than the money left, the card gives a bid Sleeper will refuse.
   lib/faab/ladder.ts:383, 384, 421-424 and 508.
   Case: minimum 5, 2 left, eliminated. Every rung is 2, under "Bid the minimum" and "Bid 2 FAAB". With minimum 1 and 0
   left it is "Bid 0 FAAB". In redraft the sentence also says "Bid the league minimum if you still want him", which the
   team cannot do.
   The figure is older than this piece: every other path also uses Math.min(minBid, budget). The headline and the sentence
   are new. No figure can be right here, so the answer has to be in words.
   Fix: when minBid > budget on a one-figure card, use a headline such as "Not enough FAAB left" and the explanation "This
   league's minimum bid is 5 FAAB and you have 2 left, so you cannot claim him." Use the team words for a looked-up team,
   and leave the "Bid the league minimum" sentence out. This can be a follow-up.

5. LOW. The capped dynasty bid does not say why it is below his worth.
   lib/faab/ladder.ts:515.
   Case: worth 40, richest rival holds 12. The card says "Bid 13 FAAB", then "worth up to 40 FAAB to you. We have no
   estimate of what rivals will pay for that." Each sentence is true, but the reason for 13 is only in "The money in the
   room" further down.
   Fix: when the rival cap set the bid, replace the last sentence with "The richest rival has 12 FAAB left, so 13 is
   enough." When the league minimum set it instead (richest rival + 1 is under the minimum), say "The richest rival has 0
   FAAB left, so the league minimum is enough." Optional.

QUESTION 1. ARE THE EIGHT FIXED

1. Yes. playoff-weights.ts:204. The sentence is true for an old copy, a tie and a missing score.
2. Yes, for a starter and for a bench player. The one exception is a minimum above the money left (finding 4).
3. Yes. ladder.ts:421-425. Both goals get the same capped figure and the walk-away stays at his worth.
4. Yes for the rival table, which was the finding. The signal list has the same problem (finding 1).
5. Yes, for an own team and a looked-up team. The test uses worth before the budget is applied.
6. Yes. The chart and the lineup gain are gone from both kinds of one-figure card.
7. Yes. With the setting off, dynastyValuePct is null, the bid is the minimum and the redraft sentence shows.
8. Yes. BidResult is rendered with oneBid true and false, and each check is shown to fail on the ordinary card.

QUESTION 2. THE CAPS, READ BRANCH BY BRANCH

- Money left 0, minimum 0: bid 0, "Bid the minimum". Right.
- Money left 0 or 2 with a higher minimum: never over the money left, but under the minimum (finding 4).
- Rivals all at 0: the bid is 1, or the minimum if higher, or his worth if that is lower. Right.
- One rival: the same rule on that rival's money. Right.
- Rival budgets unknown, or no rivals: richestRivalBudget is null, no cap, bid is his worth up to the money left.
- Rival richer than the member: the cap does not bind and the bid stays at or under the money left.
- League budget 0 or not published: the total falls back to at least 1 and nothing divides by zero. A bid cannot pass the
  money left.
- Worth under the minimum: the bid is raised to the minimum and the headline is "Bid the minimum".
- Looked-up team: same figures, and the new sentences use "this team".
- Redraft, and dynasty with the setting off: minimum only. The rival cap does not run.
- Chopped leagues and the regular season: neither flag can be set, so none of the new caps run.
- The odd-number nudge is skipped for one-figure bids, so it cannot push one past a cap.
- Removing "Worth up to X. Above that, let him go." loses nothing a member needs. The dynasty explanation gives his worth
  in words, and on a minimum card the line repeated the bid.
- Apart from findings 1, 2 and 4, I found no false sentence, and no null shown as 0.

QUESTION 3. THE RIVAL RANGE ON A REDRAFT MINIMUM CARD

Yes, a member would read it as a contradiction. The card can say "Bid 0 FAAB" and "this claim cannot win you the title", then
"The top rival bid is most likely between 8 and 15 FAAB." The range is not false, but it invites a higher bid the card has
just advised against. The rival table and the chart are already gone from this card, so this line is the last of that set.
Fix it before commit with the one-line change in finding 3. Keep the win chance beside the bid: it tells the member honestly
that a minimum bid may lose, without suggesting another figure.

CHECKS

vitest on lib/faab, components/faab and app/tools/faab: 47 files, 672 passed. tsc clean. The edge cases above were read from
the code, not run as new tests. No SQL was run and no source file was changed. Not checked in a browser or with a screen reader.
Eliminated teams counting as rivals was left out, as asked.
