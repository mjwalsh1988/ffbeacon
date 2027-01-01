# MD-T093 implementation review

Findings only. No high findings. Accessibility and security are in their own reports.

For finding 1, one rule at a time was broken in a scratch copy and the tests run again. The first
four changes, lastChance and NONE_YET were run against all of lib/mock-draft except server/. Leans
and lastCall were run against the cpu, starter-need and simulation tests only.

## Medium

1. The round 4 auto pick rules can be taken out and their own tests still pass.
   Files: lib/mock-draft/cpu.ts lines 386 (isHoard), 547 (hurry), 656 (SETTLE_SHARE in
   leastChance), 657 to 666 (lastChance); lib/mock-draft/cpu-lineups.test.ts line 308 and the
   test "leaves a room with several roster shapes".
   What is wrong, by change made:
   - isHoard removed: every test passes.
   - The late settle (`late ? SETTLE_SHARE : 1`) set to 1: every test passes.
   - The pastTwoFromTeam check in lastChance removed: every test passes.
   - hurry set to 1 everywhere, so superflex and tight end premium get no head start: every test
     passes. starter-need.test.ts only ever passes hurry 1.
   - Team leans not handed to the roster shape (`leans: undefined`): every test passes.
   - The whole lastChance step turned off: one test fails, and it is "never reaches for a player
     worth far less", not the test written for the rule.
   - lastCall, and NONE_YET set to 1: only "almost never holds three at one position from one NFL
     team" fails. That is a side effect, not a check of the rule.
   Failure case: someone edits or drops the hoard rule. A team can again take a second spare tight
   end while another team has no starter, and the gate stays green.
   Cause: in the rooms the "hoards" test drafts, the hoard rule never decides a pick that the test
   looks at. Where two start, the test also asks only that every team has somebody, while the rule
   asks for every required starter. Its `latest` rounds (11 and 12) hold with lastChance off too.
   Fix: add one direct test for each.
   - Hoard: one chooseCpuPick call where the lineup starts one tight end, the team holds two,
     another team holds none, and a tight end is the best player left. Expect another position.
     Then give the other team one and expect the tight end. If no board can show a difference, the
     older spare rules already cover it, so delete isHoard and someTeamShort.
   - lastChance, late settle and pastTwoFromTeam: one built board each, where the rule changes the
     pick, with the expected pick named.
   - hurry: runningOutOf with TE 1 and with TE at tePremiumTeNudge on a board where only the second
     is due.
   - NONE_YET: runningOutOf with need 2 and have 0, against have 1, on the same board.
   - Leans: in the shapes test, compare the same rooms with positionLean at 0 and expect more
     shapes with it on, or test the wiring with one seat whose TE lean is above the threshold.
   Then repeat the changes above and check that each named test fails.

## Low

2. The start does not check the lineup against the computer weights it is about to freeze.
   File: lib/mock-draft/server/start-room.ts, buildAndStart.
   lineupProblem runs when the room is made or its settings are edited, with the admin numbers of
   that moment. The start freezes the admin numbers of now.
   Failure case, reproduced: a superflex room with 1 K and 1 DEF is made while "Last rounds where
   kickers and defenses are taken" allows it. An admin sets that to 1. The room starts, and all 12
   computer teams finish with an empty starting spot. lineupProblem does refuse the same lineup
   with the new number.
   Fix: in buildAndStart, before buildPool, run lineupProblem(lineup, rounds, isSuperflex,
   mergeCpuWeights(kind.cpuProfile, settings.cpuWeights)) and answer invalid_input with its
   message, so the owner can change the lineup in the lobby.

3. One test bound sits on the true average, so it has no margin.
   File: lib/mock-draft/cpu-lineups.test.ts, "takes tight ends sooner when the lineup starts two",
   the by-144 line.
   The bound went from 2 to 1.5. Over 100 drafts the real gap is 1.55. The by-96 bound (2 against
   2.45) and the by-168 bound (4 against 4.41) have room. The change is explained and matches what
   the drafter now does, so it does not hide a fault, but this line can fail from any small change
   to the synthetic pool or the seed.
   Fix: lower it to 1, and write the three measured gaps in the comment.

4. The drift figures in the test comment are from before round 4.
   File: lib/mock-draft/simulation.test.ts lines 48 to 52.
   I ran it again at 200 drafts a format. The 28.5 bound is honest: all Balanced now measures 2.8,
   8.7, 23.9, and 1.2 times 23.9 is 28.7. Competitor is now 8.6, 19.2, 36.5, where the comment says
   9.0, 21.5, 36.3, so its p90 bound of 26 is more than 1.2 times the figure and looser than the
   comment claims.
   Fix: put the new figures in the comment and lower the win_now p90 bound to 23.5.

5. A mode slug is still written by hand in a live database function.
   File: supabase/migrations/0476_mock_draft_computer_modes.sql line 148,
   mock_draft_seats_forget_member: coalesce(cpu_weights ->> 'takeoverMode', 'balanced').
   Migration 0477 took the same fallback out of the start because it would hide a fault. Here it
   stays, for a room whose frozen weights have no takeoverMode.
   Failure case: the takeover mode is renamed or replaced. An older running room then gives a team
   that is left the slug 'balanced', which no longer exists. The drafter still falls back to the
   takeover mode, but the team shows an unknown mode.
   Fix: when the room is live or paused and the weights hold no takeoverMode, leave both plan
   columns as they are. Check first that no running room lacks the field, and that the seat checks
   allow it.

6. The start can miss a mode that is not offered when the room is changed while it starts.
   File: lib/mock-draft/server/start-room.ts, dropUnofferedModes.
   It reads the room again but uses access.seats, read before the lease, and the second attempt
   after settings_moved uses that same old list. resolveRoomCpu keeps any mode that exists, offered
   or not.
   Failure case: none today, because all three modes are offered in every format. Once a mode is
   limited to some formats, a mode set in that window starts in a room that does not offer it.
   Fix: in buildAndStart, call readSeatRows before dropUnofferedModes and pass the result in.

7. A failed settings read makes a live public draft card a 404.
   File: lib/mock-draft/server/share-card.ts, readPublicCard.
   Its header says a failed read throws, so a live card never reads as gone. getMockDraftSettings
   never throws: on a failure it gives the defaults with the feature off, and the card answers null.
   Failure case: a short database fault while a link preview is fetched. The preview service gets a
   404 and can keep it.
   Fix: read with readMockDraftSettingsForEdit(admin) here, and throw when ok is false.

8. One draft whose results are lost makes the cleanup job report a failure every day, for good.
   File: lib/mock-draft/server/cleanup.ts, findLostResults.
   It throws for every finished room with no results and no pool. The same comment says nothing can
   grade those rooms again, so the failure never clears and a new one looks the same as the old.
   Failure case: one pool is lost. The cron row fails daily from then on, and a real failure in the
   same job is easy to miss. No live room is in this state now.
   Fix: keep the count in the summary, and fail only for rooms that finished in the last 48 hours
   (LATE_POOL_HOURS).

9. Exports that only tests use.
   Files: lib/mock-draft/orderings.ts line 369 pruneQueue and line 375 firstAvailableQueued;
   lib/mock-draft/rookie-picks.ts line 68 nextRookiePickNumber and line 198 rookiePickOverallRank;
   lib/mock-draft/types.ts line 271 formatEntryId; lib/mock-draft/kinds/index.ts line 13
   listKindSlugs.
   Failure case: a fix goes into one of these and changes nothing on the site.
   Fix: delete each one with its tests.

10. Small leftovers.
    - components/mock-draft/md-t066-068-card-load.tsx and md-t066-068-lost-focus.ts are shipped
      files named after a task. Rename them card-load.tsx and lost-focus.ts and change the imports.
    - lib/mock-draft/draft-card.ts line 187: the first statement of draftCardDescription is on the
      same line as its opening brace. Put it on its own line.
    - lib/mock-draft/starter-need.ts lines 56 to 59 and 167 to 168 count players by seat again.
      heldBySeat in the same file does that. Use it in lastCallOf and scarcityOf.
