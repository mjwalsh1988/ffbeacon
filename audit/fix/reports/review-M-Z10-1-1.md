# Review: M-Z10-1-1 (audit 301, 139, 299, 300, 138)

Verdict: all five issues do what their briefs ask. No bid formula changed and nothing in
e22db31b was undone. Fix findings 1 and 2 before the commit; 3 to 6 are small.

High 0, medium 2, low 4.

## Findings

1. Medium. app/tools/faab/manual-result.tsx:200-232 and 318-324, shown at
   components/faab/bid-result.tsx:149-171. A failed market read has no retry, and its
   message is easy to miss.
   - The new sentence says "Check your connection and try again." and the rate limit
     sentence says "Slow down a moment and try that again.", but there is nothing to press.
   - Both are pushed into `notices`, which BidResult draws inside the "More detail"
     disclosure. That is closed under 1024 px. liveMessage (bid-view.ts:179) never reads
     notices, so a screen reader is not told either.
   - Failure case: on a phone, pick a player, turn on Superflex, lose the connection for a
     second. The bid returns with no chance to win and no visible or spoken reason. The
     effect depends on [cellKey, outlook], so nothing reads again while the setup stands.
   - Can a member get stuck? Not fully. They still get a bid, and the read runs again after
     a change to a setting that changes the market situation (and back), a new player, or a
     reload. Nothing tells them that. For the setup they really have, they are stuck
     without the chance to win.
   - Fix: hold the failure beside the card, outside the disclosure, with a "Try again"
     button (ss-btn, min-h-11). Add a marketAttempt counter to the effect's dependencies
     and raise it on press; the effect already clears the failure first. Keep the button
     mounted and aria-disabled during the read, as the reserve retry above it does, so
     focus is not lost, and move focus to resultRef when it goes. Add the failure to
     liveSummary after the bid sentence. Drop cellError from `notices` so it is not shown
     twice. The "We have not built the market read yet" answer can keep the same button;
     it does no harm.

2. Medium, there before this batch. app/tools/faab/league-panel.tsx:1020-1031. The newest
   every-league answer is shown but not announced when a one-league bid is on screen.
   - The region says `view` before `allRows`, and `announcement` before both. The
     every-league button moves into the bid card once there is a report, so this is the
     normal path, not a rare one.
   - Failure case: price one bid, then press "Check this bid in all 5 of my leagues". The
     reader hears "Working on it.", then the old one-league bid again, and never that the
     list arrived. If they pressed Copy bid first, `announcement` still holds "Copied" and
     they hear nothing at all, because only a new report clears it.
   - Fix: clear `announcement` when priceOne and priceAll start, and remember which answer
     landed last (for example a `lastAnswer` state of "one" or "all", set beside setReport
     and setAllRows). Say that one. Add a test for the list arriving with a report open.
   - Not in the text of #139, but it is the "newest answer is announced" half of the check
     this review was asked to make.

3. Low. league-panel.tsx:654 and 688. When a late answer is dropped the reader is told
   nothing. Swap players while the first is being priced: the button still reads "Pricing"
   and the region still says "Working on it." for the old player, then both go quiet with
   no bid. It can read as the new player being priced and failing. Fix: on a drop caused by
   a new player or league, announce one line such as "That was for the last player. Press
   Price this bid again."

4. Low. manual-result.tsx:242. A chopped reader who cannot reach the league minimum now
   waits for the market read before "Not enough FAAB left" appears, though that answer needs
   no market price. The result is right once the read lands or fails. Fix: skip
   marketPending when cannotBidSentence(minBid, remaining) is not null, in the view and in
   readingMarket.

5. Low. app/tools/faab/manual-result-announce.test.tsx:179. "answers with a warning when
   the connection drops" never checks for a warning. It passes if the catch sets any
   message. Fix: assert the sentence (noticesSeen, or the page text after finding 1), and
   test the retry.

6. Low. app/tools/faab/season-options.test.ts covers five months at midday on the 15th.
   It does not cover the turn of the year or of March in Eastern time. Fix: add
   2027-01-01T02:00Z (still December 31 Eastern, expect 2026, 2025) and 2027-03-01T17:00Z
   (expect 2027, 2026), and run all twelve months.

## Confirmed from the code

Bid figures
- No change to buildLadder, buildMarket, components/faab or the pricing in actions.ts from
  this batch (the lib/faab/priors-read.ts and settings.ts edits in the tree are another
  batch's). The manual card's inputs are the same, apart from which market price is used:
  now the one for the setup on screen, or none. That is the fix #300 asked for.
- cannotBid, oneBid, the fallback's "Not enough FAAB left" and the playoff note are intact.

139
- A slower earlier request cannot overwrite a newer one: both requests take a new number at
  the press and check it before any state or analytics call. A new player, a new list and a
  different highlighted league raise it, including the highlight set from the page address.
  A format, source or account change clears the player, which raises it too.
- I found no path where the newest answer is the one dropped by mistake. Changing the
  highlight to another league and back does drop a bid in flight; the reader presses again.
- The every-league answer is rightly not dropped on a highlight change.
- The busy state clears when a dropped answer lands.

299
- "Try again" really reloads: loadAttempt is in the effect's dependencies, so the sync and
  the free agent read both run again. It is raised only in the error state, so a loaded
  league never loses its player. The button stays mounted and focusable. The league is
  remembered only when the retry succeeds, and only on the reader's own list.
- The changed sentences also reach the league Waivers page, which has its own Try again.

300
- An old price is never used: the price is looked up by the current key during render, and
  a failure is matched to its key. While reading there is no bid, no "could not read"
  sentence and no faab_result event, and the note is on screen and announced once.
- A chosen goal survives the wait.

138
- January and February of year Y: Y-1, Y-2, Y. March to December: Y, Y-1. January 2027
  gives 2026, 2025, 2027. No hardcoded year.
- The calendar year is Eastern. The March rollover in lib/nfl-season.ts uses server time
  (UTC on Vercel), so it turns over a few hours early on the last evening of February. The
  brief's verifier accepted that, and the list is still consistent at that moment. The
  December 31 evening case is right.
- Both callers are server pages, and connectSleeperLeagues accepts any four digit season.

301
- All three pages: the refusal check runs before the sync (Waivers has its switch before
  that, as decided). "failed" gives LeagueLoadError, not found only when Sleeper says so,
  otherwise the stored row. A row whose first sync never finished gives the retry page.
- A stored copy passes cached true, so no page tells the derived pass to resync, and
  Waivers schedules none. The masthead's last updated text comes from last_pulsed_at.
- The ledger refresh on Decisions reads stored rows and throws on a failed read, so an
  outage cannot cache a bad ledger through it.
- This also covers the Decisions part of #1225.

Checks run: vitest on app/tools/faab, sync-failure.test.tsx and derive-after-pages.test.ts,
15 files, 168 tests passed. tsc clean. eslint clean on the batch files. No guard test
touched. Copy is ASCII and theme tokens only.

## Not checked

- A browser, a phone width or a screen reader.
- A real Sleeper outage. The outage path was read and is covered by mocked tests only.
