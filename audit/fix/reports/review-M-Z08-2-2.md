Review of batch M-Z08-2-2: issues 122, 123, 125, 242, 285

VERDICT: not ready. One high finding in #125 must be fixed first. #122, #123, #242 and
#285 do what their briefs ask. 1 high, 2 medium, 5 low.

## Findings

1. HIGH. lib/breakdown/load-extras.ts:596-611 (markIdleThisWeek) with
   lib/breakdown/metrics.ts:147-160 (nextGameShare).
   A player who is ruled out counts as "playing this week", so he beats a player on bye.
   The projection sync stores an out player as a row with no opponent and 0 points. His
   team is on the slate, so onBye is false, `s.current` is set, and he satisfies "at least
   one compared player plays this week". The bye player then gets 0 and the out player
   gets 1 on Next Game and Next Matchup, half of the lens's weight. The builder's report
   says a row with no opponent is not counted as a game. That is true only for a player
   whose team is off the slate.
   Real case, stored week 11 rows of 2026: Brock Bowers (LV, Out, 0 points, no opponent)
   against Bijan Robinson (ATL, on bye). I ran the batch's loader and edge code on the
   stored points and slate, with neutral matchups and no reliability or league data:
   - This week, before: Bowers 21, Robinson 79.
   - This week, after: Bowers 76, Robinson 24, "Strong Edge" to Bowers. His cells read
     "0.0" and "Neutral".
   The verdict would say the player who is ruled out leads "for this week, driven by next
   game and next matchup". Weeks 5 to 14 each hold 136 to 167 such QB, RB, WR and TE rows
   on teams that do play, so this is a common pairing in bye weeks.
   Fix: count a player as playing only when his current row is a real game, for example
   `current && (current.opponent !== null || current.points > 0)`, and use that one test
   both for "someone plays this week" and for skipping the marking. A ruled out player is
   then idle too. When neither plays, consider counting neither row in the This week lens:
   falling back to the old comparison sets week 11 against week 12. Add both cases to
   this-week.test.ts. The existing no-opponent test has the player on bye, so it misses
   this. Choose the words for an out player with care: "No game projected this week" is
   acceptable, "On bye" is not.

2. MEDIUM. app/leagues/[league_id]/transactions/page.tsx:366.
   The league transactions page still calls analyzeLeagueTrades without throwOnReadError.
   A failed settings or rules read shows a default-settings grade as real, and a failed
   format read leaves trades ungraded with no word of the failure. The page already has
   the catch for it (failTrades, which says so on each row), so the fix is
   `throwOnReadError: true`. The brief asked to refuse "only runs and saves", so this is a
   gap in the brief as much as in the build. The builder's report does not list it.

3. MEDIUM, already deferred by the builder. lib/trade-finder-grade.ts:224 and 248.
   What a reader sees today on Trade Ideas and the trade evaluation:
   - settings read fails: a grade on default settings, shown as real. An admin's "off" is
     ignored.
   - rules read fails: a grade with no rules, shown as real.
   - format read fails (new with this batch, the shared format function now throws): no
     grade. The evaluation says "Signal Check has no second opinion on this deal, so the
     values above are the only pricing shown", which gives an outage as an answer.
   Fix: the strict flag on both loads, and words that tell "could not be read" from "no
   grade". Make sure a later batch really owns it.

4. LOW. app/admin/signal-check/regression-actions.ts:140 and 153.
   Same action, still not strict: a failed read of the cases returns ok with an empty
   list, and a failed format read reports "Format not supported." for each case. Fix: check
   the cases error, and pass `strict` to resolveFormat with its own message. Admin only.

5. LOW. lib/trade-builder/analyze-league-trade.ts:35-36.
   #242's early limit check is not in this copy. The values are still read before the
   pipeline refuses a side over the admin's limit. Cost is bounded: the caller's schema
   caps each side and every asset must be on the stored roster. Fix: the same two
   sideLimitError lines as run-manual.ts, before resolveFormat.

6. LOW, older than this batch. app/tools/trade-calculator/actions.ts:42-64.
   The hourly save slot is claimed before the admin limit is checked, so a guest who saves
   a trade that is one asset too long uses one of three saves for a refusal. A failed
   settings read costs one too. Moving the limit check ahead of the save claim fixes it.

7. LOW. Tests. No test pins `throwOnReadError: true` at relay.ts, would-you-rather/grade.ts,
   manager-pulse/load.ts or the trade picture route, nor the new catch on the Would You
   Rather page. Deleting any of these lines keeps the suite green. analyze-league-trade.ts
   has no failed-read test either.

8. LOW, already noted by the builder. app/api/og/breakdown/[a]/[b]/route.tsx passes
   tePremiumPerReception: 0, so the share picture and the page can score a tight end
   differently in a premium format. Give it an owner.

## Answers to the special questions

1. #123 does not change trade grades. The premise in the task is wrong.
   The change is only in loadReliabilityWeeks, which feeds the Reliability tab and the
   recent form chart on the player cards. Nothing in lib/signal-check,
   lib/league-signal-check.ts, lib/trade-builder or lib/trade-finder-grade.ts imports the
   Breakdown. Signal Check has no tight end premium step: it reads the stored value for the
   format. Two saved TE premium trades (Dynasty PPR SF TEP), worked by hand:
   - Josh Allen 10000 for Bijan Robinson 9803: 197 / 19803 = 1.0%. Stored margin 1. The
     same before and after.
   - Blake Corum 2098 and Tank Dell 946 (3044) for Bhayshul Tuten 3694 plus the stored
     value adjustment 1515.22 (5209.22): 2165.22 / 8253.22 = 26.2%. Stored margin 26.2. The
     same before and after.
   No stored grade is stale and no key needs a bump for #123.
   What does move, week 11 of 2026 in PPR with a 0.5 premium:
   - Amon-Ra St. Brown (WR): projected 22.65 becomes 19.30, actual 17.2 becomes 14.7.
   - Chase Brown (RB): projected 17.04 becomes 14.98, actual 11.1 becomes 8.6.
   - Trey McBride (TE): 16.05 and 19.3, unchanged.
   The new figures equal the stored PPR points, which is the correction the brief asks for.
   No verdict moves: beat rate comes from the stored accuracy table.

2. #285, caller by caller.
   - run-manual.ts and analyze-league-trade.ts: every read is inside the try. A failure
     returns "Something went wrong analyzing that trade. Please try again." and nothing is
     saved. The draft room still offers a retry, because the sentence ends in "try again."
   - import-actions.ts: the same sentence for settings, before any slot or Sleeper call.
     A failed rules or board read reaches the catch, whose sentence has no "try again".
   - pipeline.ts: the limit sentence moved into sideLimitError and is unchanged.
   - load-calculator-league.ts: a throw becomes "That league could not be read. Try again
     in a moment." with the manual calculator still open. Settings are read only when the
     league has no exact format.
   - relay.ts: safe. claimAndSend catches the throw before anything is sent, deletes only
     its own unsent claim and returns "retry", which is not counted as an error. The loop
     goes on to the next trade. Past the retry window the row closes as "error" and nothing
     is posted. The later impact model grades without the strict flag, but the writeup does
     not use that grade. The admin preview shows an error for the whole preview.
   - would-you-rather: growPool catches its own throw, so the page and the "next" route
     keep serving the pool. The page's round load shows "The next trade did not load. Try
     again." Both routes return server_error from their catch. The Discord post returns an
     error before it claims the hour. No default-settings grade is stored for a day now.
   - manager-pulse/load.ts: the existing catch leaves out that league's trades and counts
     them as failed, so the report says so.
   - trade picture: a 503 picture in words, with no-store.
   No page that used to work becomes an error page. The trade calculator page and the trade
   guide still use the defaults, as the verifier asked.

3. #242: in run-manual.ts the order is parse and 200 ceiling, suspended check, slot,
   settings, admin limit, then format and values. The draft room checks the limit before
   its slot. The ceiling is still first in the calculator, league trade and trade impact
   entry points, and the draft room meets it in parseManualTradeInput. Exceptions are
   findings 5 and 6.

4. #125 with one real pair, James Cook (19.58, week 11 against MIA) and Bijan Robinson (on
   bye, 19.6 in week 12), same inputs as finding 1:
   - This week: 50 to 50 before. Now 88 to 12 for Cook: next game 1.000 x 0.515, matchup
     1.000 x 0.242, opportunity 0.500 x 0.182, per game 0.477 x 0.061. The sum is 0.877.
     Real pages have more rows, so the gap is smaller there.
   - Win now: 50 to 50 before and after. The two rows drop out and the other weights
     renormalize to 1.
   - Dynasty: identical, both rows weigh 0 there.
   - Robinson's cells read "On bye", with "Next game: Week 12 vs MIN, 19.6 points". The 0
     is used for scoring only and is never drawn.
   The pair and group calculations agree. The 2026 bye weeks hold 26 to 30 teams on the
   slate, at or above the 26 the bye check needs. A failed slate read falls back to "No
   game projected this week".

5. #122: there was one old copy here, a plain length comparison. On 3000 stored rosters the
   old rule said 2339 were full and the new one says 2001. All 338 changes are teams with
   reserve or taxi players and an open active spot. None went from open to full. The one
   difference by design: a league with no roster slots stored is now "not full" where the
   old rule said "full". The cached league answer keeps its shape and expires in five
   minutes, so no key bump is needed.

6. Foreign hunks: none in the files the report names. lib/memo-ttl.ts, lib/source.ts and
   app/tools/who-should-i-start are changed in the tree by others and were not reviewed.

## Checks
- Tests, default reporter: the six folders asked for, 69 files, 941 passed. Also Manager
  Pulse load, the trade picture, the Would You Rather page and the draft room actions, 85
  passed.
- tsc: no errors in the whole tree. ESLint on the batch's folders and files: clean.
- Punctuation, American English and new visitor text: fine. No guard test touched, no
  migration, no color or time code.

## Not checked
- No browser or screen reader. "No game projected this week" is a long string for a narrow
  table cell.
- Finding 1 was reproduced with stored points through the real loader, with the database
  client, week and matchup data stubbed. It was not run on a live page: byes are over.
- The relay retry was read in code and is covered by post.test.ts. No cron was run.
