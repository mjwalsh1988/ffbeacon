Review of issue 2: a league opened before its draft can stay without Power Pulse

VERDICT
Safe to ship. No blocking or high findings. There are four low findings and one existing bug outside this diff. Findings 1 to 3 are worth applying first because they are small. None of them changes what a reader sees.

FINDINGS, MOST SEVERE FIRST

1. Low. No model test covers the guard that keeps a finished league out of the reopen rule.
Where: lib/league-power-pulse.test.ts line 980, "leaves a finished, frozen league alone however recently it synced". The guard is lib/league-power-pulse.ts line 428.
Scenario: that test sets frozen_at, so the function returns false at line 424 and never reaches line 428. If someone later removes "!finishedThisSeason", the test still passes. A finished, unfrozen community league with a "no published schedule" verdict and an open week would then be recalculated on every 15 minute relay tick. The code is right today. Only the protection is missing. The equivalent guard in powerPulseIsOwed is tested (the "complete" row in lib/league-on-demand-sync.test.ts line 150).
Exact change: add this test in the same describe block. I traced it by reading and did not run it.

  it("leaves a finished league with an open week alone when only a sync has happened", async () => {
    const { client } = makeFakeClient({
      leaguesRow: {
        ...settled("no published schedule", after),
        status: "complete",
        power_pulse_detail: "no published schedule [settled season=2026 week=17 playoffStart=15]",
        last_scored_leg: 17,
      },
      matchupRows: [{ week: 17, sleeper_roster_id: 1, points: 50, is_final: false }],
    });
    expect(
      await powerPulseIsStale(
        client, LEAGUE_ROW_ID, 2026, 15,
        vi.fn().mockResolvedValue(17), async () => "v1", after,
      ),
    ).toBe(false);
  });

2. Low. The reason strings match today, but the code that writes them does not use the new constants.
Where: lib/league-power-pulse.ts lines 752, 772 and 915 write the literals. Lines 94 and 95 define the constants that the helper and the classifier read.
Scenario: someone rewords the literal at line 772. The verdict then classifies as "skipped", so it retries after 15 minutes and is not stuck. The harm is limited, but the reopen rule silently stops applying.
Exact change: line 752 becomes "skipped: NO_SCHEDULE_REASON,". Line 772 becomes "skipped: DRAFT_PENDING_REASON,". In line 915 replace the literal with NO_SCHEDULE_REASON.

3. Low. The helper comment understates the cost and who pays it.
Where: lib/league-power-pulse.ts lines 202 to 204, "It costs an undrafted league one recheck per resync."
Scenario: one recheck is not always one Sleeper request (counts are below). The rule also has no draft status test, so it covers an in-season league whose stored weeks have no pairings, which reaches "no published schedule" at line 915. That league would repeat the player, projection and accuracy loads after each resync. No 2026 league with stored matchups has that shape today. The rule itself should stay as it is, because an in-season league with no schedule should also be rechecked.
Exact change: replace the last sentence of the comment with "Each resync allows one recheck: one Sleeper request while no slate is stored, and the volatile weeks (three in the preseason) once one is. It applies to any unfinished league with one of these two verdicts, drafted or not."

4. Low, existing, outside this diff. A failed probe is followed by the other 17 requests.
Where: lib/league-matchups.ts lines 448 to 462.
Scenario: a recheck of a league with no stored slate probes week 1 and Sleeper does not answer. The code records the failure, then still asks for weeks 2 to 18. That is 18 requests, not counting any retries inside the Sleeper client, for a result the caller discards as "incomplete schedule fetch". This fix makes rechecks more common, so the path is reached more often. It needs the core sync to have succeeded just before, so it should be rare.
Exact change, if wanted: in the "probe === null" branch add "targets = [];" after "failed.push(probeWeek);". Any test that expects the remaining weeks to be fetched after a failed probe would need checking. I would file this separately and not hold issue 2 for it.

5. Existing, already approved as issue 1201. The Power Pulse page can show the status from before the recalculation. The builder's note is real.
Where: app/leagues/[league_id]/power-pulse/page.tsx. The status and detail are read at line 159, passed down at lines 300 and 301, and used at lines 476 to 479. The recalculation runs later, at line 647.
Scenario: a league that was settled as "no published schedule" drafts, and a reader opens the page.
- If the run succeeds, the rankings show and the old status is never used.
- If the run ends as skipped or error, the reader sees "No schedule to project yet" on that view. A reload shows the right message.
- While the league is still before its draft with rosters or schedule missing, the pre-draft notice shows and the status is not used.
Issue 1201 (audit/FINDINGS.md line 21523) covers this exactly. It is in the APPROVE list in audit/DECISIONS.txt and names issue 2 as touching the same file. Leave it to 1201.
Exact change for 1201:
- In getPulseData, after view is computed, add:

    const { data: verdict } =
      readiness.preDraft || view
        ? { data: null }
        : await createAdminClient()
            .from("leagues")
            .select("power_pulse_status, power_pulse_detail")
            .eq("id", leagueRowId)
            .maybeSingle();
    return { readiness, view, verdict };

- In PowerPulseBody take verdict from getPulseData and pass "status={verdict ? verdict.power_pulse_status : powerPulseStatus}" and "detail={verdict ? verdict.power_pulse_detail : powerPulseDetail}" to PowerPulseEmptyState. The early values stay as the fallback when the second read fails.

WHAT I CHECKED

The reopen rule and looping
- The rule is right and does not loop. refreshPowerPulse stamps power_pulse_attempted_at at line 616, before the calculation and on every path that recalculates. In a normal sync the core stamps last_pulsed_at first, so the attempt is later. A recheck that reaches the same verdict therefore stays closed until the next resync.
- Two servers overlapping can cause one extra recheck, not a repeating one.
- If the database refuses the attempt stamp, the next view rechecks. That lasts only as long as the write keeps failing.

Cost per recheck, in Sleeper requests
- "No published schedule" with nothing stored: 1 request, the week 1 probe.
- "Draft pending with empty rosters": a slate is already stored, so there is no probe. It asks for the current week and the next two, plus any missing week and any recent unsettled past week. That is 3 requests in the preseason with a full slate stored, and usually up to 6 in midseason.
- The first run that finds a newly published schedule costs 18, once.
- The NFL week lookup is shared in memory and can add 1 when that memory has expired.
- The brief's figure of one request per resync is right only for the first reason.

Community leagues and the relay
- The relay resyncs the core with force, then runs the derived pass without force. An undrafted community league would therefore be rechecked once per 15 minute tick: at most about 96 requests a day for the first reason, or about 288 for the second in the preseason.
- Page views between ticks add nothing, because the tick's own recheck stamps the attempt after its sync.
- Each tick already spends at least 5 core requests on the league, rosters, members, traded picks and drafts. All of these requests go through the shared Sleeper budget. I consider the cost acceptable.
- There is one community league today. It is in its postseason with an "ok" verdict, so the present extra cost is zero.

Sync all and the Sync button
- Sync all (lib/league-bulk-sync.ts line 509 on) runs the core and then the unforced derived pass, so it gets the new rule with no change.
- The Sync button on a fresh copy recalculates only when a sync happened after the last attempt, for example one made by a page that runs only the core. The query now selects the status and detail columns that the check needs.

Finished leagues
- A complete league of the same season is unaffected in both places. The finished check runs first, and the new line is skipped for it.
- powerPulseIsOwed does not compare the season. That is harmless, because a stored league row keeps its season.

Failed Sleeper reads
- A failed read is not stored as settled. A failed week gives "incomplete schedule fetch", which is "skipped". An unknown NFL week is also "skipped". A database failure in the matchup sync is "error". None of these clears the cache on its own, except that an unknown week still runs the existing cleanup of old bracket rows for chopped leagues.

The deviation
- Accepting either last_pulsed_at or rostersChangedAt is sound. The core stamps the roster change just before last_pulsed_at, so the second test is normally redundant. It helps when the last_pulsed_at write fails after the roster stamp landed. It cannot loop, because the next attempt is later than both.
- powerPulseIsOwed passes only last_pulsed_at. That is fine, because a league whose pulse stamp failed is still marked as syncing and does not read as fresh.

Stored rows (read-only queries)
- 17 leagues hold one of the two verdicts. All are "no published schedule", all are 2026 leagues in pre_draft with no stored weeks.
- 3 of the 17 have synced since their attempt, so they recheck on their next derived pass. The other 14 recheck after their next resync.

The new tests
- The tests for drafting while the week stays at 1, for a roster change alone, and for the Sync button's reopened rows exercise the new behavior and would fail without the fix. That is from reading; I did not revert the code to prove it.
- "Stays settled when nothing has synced" is a useful guard but would also pass on the old code. The frozen league test has the gap in finding 1.

COMMANDS RUN
- npx vitest run on the two test files: 77 passed.
- npm run typecheck: clean.
- npm run verify:idp-invariant: exit code 0, "every sampled ordinary league is identical".
- Not run: lint, build, the full test suite, a browser check.
