Reviewed: 36 files, 10045 lines. Skipped: nothing in the assigned list. Read only in part (the sections that touch this flow): lib/league-power-pulse.ts, lib/power-pulse/playoffs.ts, lib/league-relay/relay.ts, app/admin/league-relay/actions.ts, app/tools/trade-calculator/import-actions.ts, lib/manager-pulse/capture.ts, components/league-sync-all.tsx, the league page files under app/leagues, lib/league-footprint-sync.test.ts. Not opened: the matchup slate writer (lib/league-matchups.ts), the ranking, WAR and ledger calculators, and migrations 0263, 0264 and 0267 beyond a search. Foreign keys were read from the migrations, not checked against the live database.

## Flow map

1. Opening any league page can import or re-sync a league. The page claims a view budget first (lib/league-view-gate.ts:159, called for example at app/leagues/[league_id]/page.tsx:196), then runs the first half of the sync (app/leagues/[league_id]/page.tsx:242). Signed-out readers can do this on the public pages. Page titles and link previews never sync (lib/league-reader.ts:100).
2. The Sync button on the league list posts to app/api/leagues/[league_id]/sync/route.ts:40. Open to guests. Checks: id shape (line 45), a custom header (line 51), suspended account (line 57), a per-visitor key made on the server (line 66). The slot is claimed in lib/league-on-demand-sync.ts:228 through the function in supabase/migrations/0168_league_sync_attempts.sql:89.
3. The Refresh control (lib/use-league-refresh.ts:36) posts to app/api/leagues/[league_id]/refresh/route.ts:49. Open to guests. Only a league already stored can be refreshed (line 84). Two limits: 4 a minute per caller (line 96) and one a minute per league (line 110). It forces a full sync (line 135).
4. Sync all (components/league-sync-all.tsx:140) posts to app/api/leagues/bulk-sync/route.ts:46. Signed in only. The league list comes from Sleeper for the saved handle, never from the request (lines 68 and 114). One press per 12 hours, enforced under a lock in supabase/migrations/0172_league_bulk_sync_queue.sql:195. The worker drains the jobs (lib/league-bulk-sync.ts:888, app/api/cron/league-sync-worker/route.ts:95 and :110, both behind the cron secret).
5. Other ways in: trade import (app/tools/trade-calculator/import-actions.ts:416 and :549), the tools that refresh leagues already stored (lib/league-on-demand-sync.ts:88), picking a league in FAAB or Who Should I Start (lib/sleeper-leagues/sync-member-league.ts:107), the relay job (lib/league-relay/relay.ts:248), an admin adding a community league (app/admin/league-relay/actions.ts:156) and Manager Pulse jobs (lib/league-bulk-sync.ts:504).
6. First half of a sync, pulseLeagueCore (lib/league-pulse.ts:447). It reads the stored row and stops if that read fails (line 488). It answers from the stored copy when the league is frozen, under 60 minutes old, or settled (line 504). Otherwise it marks the league as syncing (line 539) and asks Sleeper for the league (line 562).
7. The league row is saved while still marked as syncing (line 652). Then rosters, members, traded picks and drafts are requested, and a failed request is kept apart from an empty answer (lines 671 to 701). If any failed, nothing below the league row is written and the league is marked as an error (line 703).
8. Rosters, members and drafts are saved together (line 752). Rows Sleeper no longer lists are deleted (lines 1843, 1875 and 1911), never on an empty list. Only then is the league stamped complete (line 828). The rule "complete only after the child rows are saved" holds on this path.
9. Second half, pulseLeagueDerived (line 998): transactions, playoff brackets and draft picks (line 1360), rankings, and Power Pulse. A past season whose final capture lands in full is frozen for good (line 1556).
10. Sleeper says the league does not exist. Only a literal null answer counts (lib/sleeper.ts:125 and :337). Timeouts, throttling, server errors and error pages count as "failed" and never lead to a deletion (lib/league-pulse.ts:589).
11. First such answer: the time is recorded (lib/league-removal.ts:156). A second one at least an hour later, with no successful sync between, deletes the league (lines 87 to 94 and 191).
12. The maintenance job runs every 30 minutes (vercel.json:173). It rechecks up to 25 such leagues a run (lib/league-maintenance.ts:119) and resets syncs stuck for 30 minutes (line 70).
13. Deletion removes draft picks, the draft cache and declined suggestions, closes waiting jobs, then deletes the league row, and the database deletes everything attached to it (lib/league-removal.ts:197 to 216).

Answer to the main question: an ordinary Sleeper outage (timeouts, errors, throttling, error pages) cannot delete a league. The remaining risk is Sleeper wrongly answering "no such league" for over an hour. See WF08-WF-02.

What holds up: the claim functions can be run only by the server (0134, 0168, 0172, 0277), the visitor key is never read from the request, the Sync all league list is re-derived on the server, and a failed database read is not mistaken for a new league.

## Manual test steps

These all write to the production database.

1. Open a league that has not been opened for over an hour. Writes the league, rosters, members, drafts, transactions, rankings and Power Pulse rows. Sends nothing.
2. During the playoffs, open a league's Power Pulse page more than 12 hours after its last calculation, and check whether teams already knocked out are shown as knocked out. Same writes as step 1. This checks WF08-WF-01.
3. With a league more than an hour old, open its Personal Team Review page first and then its Transactions page. Check whether a move made in the last hour is listed. Same writes as step 1. This checks WF08-WF-03.
4. Press Refresh on a league twice within a minute. The first press writes a full sync and one refresh record. The second should be refused.
5. Press Sync on an unsynced league in the league list, then press another straight away. Writes one full sync and one slot record. The second should be held back.
6. Press Sync all once. Writes one request row and one job row per league, then a full sync per league. It uses up the 12 hour slot.
7. To check deletion, make a throwaway Sleeper league, open it on the site, delete it on Sleeper, and wait at least an hour and a half after the next view. Records a first sighting, then deletes that one league. Do not try this with a real league.

## Findings

### WF08-WF-01
- Category: Write flow
- Severity: High
- Title: Every league sync erases the stored playoff results, and Power Pulse is then calculated without them
- What is wrong: Each time a league syncs, its stored Sleeper details are replaced whole, which also throws away the playoff brackets saved with them. The brackets are fetched again a few steps later, but Power Pulse runs at the same time and normally reads the league before they are back. In the playoffs that means teams already knocked out can be shown as still alive with title chances, and that answer can stay for up to 12 hours.
- Location: lib/league-pulse.ts:638, lib/league-pulse.ts:654, lib/league-pulse.ts:1179, lib/league-pulse.ts:1447, lib/league-pulse.ts:1462, lib/league-pulse.ts:1261, lib/league-power-pulse.ts:619, lib/power-pulse/load.ts:357, lib/power-pulse/playoffs.ts:264
- Evidence: The league save writes `metadata: league as unknown as ...` over the column that holds `brackets`. No migration puts a trigger on the leagues table that would keep them. The capture and Power Pulse start together in one Promise.all (line 1179), and the capture walks transactions from Sleeper before it fetches brackets (line 1447, then 1462), while Power Pulse loads the league row first (lib/league-power-pulse.ts:619). With no bracket, `facts.eliminated` is empty, so every team in the field gets the status "alive". After the title game the same gap skips the "season is decided" branch (lib/league-power-pulse.ts:731), so the stored final order can be rescored by simulation. This happens when a sync and a due Power Pulse calculation fall on the same visit, which is the normal case for the first visit of the day.
- How checked: code trace only
- Proposed fix: When saving the league row, carry the stored brackets forward: `metadata: { ...league, ...(storedBrackets ? { brackets: storedBrackets } : {}) }`, read from the row already loaded at line 475. To use brand new results as well, run the bracket step before Power Pulse once the playoffs have started.
- What the fix could break: A league whose playoffs are reset would show the old bracket until the next successful fetch. Running the bracket step first adds one Sleeper round trip before Power Pulse in the playoffs.
- Needs database change: no
- Effort: small
- Confidence: high, the overwrite and the ordering are explicit in the code; the exact timing on the live site was not observed

### WF08-WF-02
- Category: Write flow
- Severity: Medium
- Title: A wrong "no such league" answer from Sleeper lasting over an hour would permanently delete live leagues
- What is wrong: Ordinary outages are safe, but if Sleeper wrongly answered "this league does not exist" for more than an hour, every league checked at both ends of that window would be deleted. Nothing checks whether Sleeper is giving that answer for all leagues at once, and nothing caps or announces deletions. Synced data could be fetched again, but the activity log, Would You Rather votes, community league setup and members' saved Game Plan choices could not.
- Location: lib/league-removal.ts:87, lib/league-removal.ts:191, lib/league-removal.ts:216, lib/league-maintenance.ts:119, lib/league-pulse.ts:578, lib/sleeper.ts:127, lib/sleeper.ts:337, supabase/migrations/0403_game_plan_choices.sql:30
- Evidence: The delete decision uses only one league's own two sightings: `if (now - since < LEAGUE_REMOVAL_CONFIRM_MS) return "wait"; return "delete";`. The maintenance job deletes up to 25 a run, every 30 minutes, and any page view or queue job can delete too, with no total limit. There is no check against a league known to exist. Game Plan choices were added after the module's list of what gets deleted was written (lib/league-removal.ts:19 to 27), and they cascade with the league.
- How checked: code trace only
- Proposed fix: Before any deletion, look up one league that is known to exist (for example one synced in the last hour) and stop if Sleeper says that one is missing too. Lengthen the wait from one hour to a few days, cap deletions per day, and email the owner when the cap is reached. A softer option is to hide the league first and delete it 30 days later.
- What the fix could break: Leagues that really are gone would stay visible longer and use a few more Sleeper requests. The hide-first option needs a new column and a filter on league reads.
- Needs database change: no for the check, the longer wait and the cap; yes for hiding first
- Effort: small
- Confidence: high on the code path, low on how likely it is, because no such Sleeper fault is on record here

### WF08-WF-03
- Category: Write flow
- Severity: Medium
- Title: Opening the Draft, Waivers or Personal Team Review page first leaves transactions and playoff results missing for up to an hour
- What is wrong: These three pages run only the first half of a league sync. That half marks the league as fresh for 60 minutes and drops the stored playoff brackets, and nothing on those pages runs the second half that fetches transactions and brackets. Every other page then trusts the "fresh" mark, so recent moves and the champion can be missing for up to an hour.
- Location: app/leagues/[league_id]/draft/page.tsx:66, app/leagues/[league_id]/waivers/page.tsx:57, app/leagues/[league_id]/review/page.tsx:59, lib/league-pulse.ts:828, lib/league-pulse.ts:1182, lib/trade-builder/resolve-calculator-league.ts:129
- Evidence: A search finds no pulseLeagueDerived call in those three page files. The second half only goes to Sleeper `if (syncs && !league.frozen_at)`, and `syncs` is false for the next page because the league now reads as cached. The trade calculator's own comment describes the problem: "the core half alone drops the stored playoff brackets and leaves transactions an hour behind". The same gap appears if a request is cut off between the two halves. The Draft and Waivers pages sit behind admin switches, and this review did not check whether those are on.
- How checked: code trace only
- Proposed fix: In pulseLeagueDerived, decide whether to pull from the stored stamps, not only from the caller's flag: pull when capture_completed_at is missing or older than last_pulsed_at. That also heals an interrupted sync. Keeping the brackets as in WF08-WF-01 fixes the other half.
- What the fix could break: A league whose capture keeps failing would try again on every page view, so it needs a short retry gap, such as the 15 minute one Power Pulse uses.
- Needs database change: no
- Effort: small
- Confidence: high, the call sites and the gate are both explicit

### WF08-WF-04
- Category: Write flow
- Severity: Medium
- Title: A past season can be frozen for good with its playoff winner missing after one failed request
- What is wrong: The last capture of a finished season fetches the winners and losers brackets separately. If the winners request fails and the losers one works, the step still counts as a success and the league is frozen forever. The champion is then missing from that league's history, and even a forced refresh cannot bring it back.
- Location: lib/league-pulse.ts:1698, lib/league-pulse.ts:1701, lib/league-pulse.ts:1735, lib/league-pulse.ts:1463, lib/league-pulse.ts:1556, lib/league-pulse.ts:506, lib/league-footprint-sync.test.ts:629
- Evidence: The step returns failure only when both requests failed: `if (Object.keys(patch).length === 0) return false;`. Its comment says an earlier stored bracket covers the gap, but the league save moments before erased it (WF08-WF-01). The test for this case supplies a stored losers bracket that the fake database never overwrites, so it passes without showing the real behavior. A frozen league answers from the stored copy even when forced.
- How checked: code trace only
- Proposed fix: Return success only when each bracket was either fetched now or is still present in the stored copy. Make the test's fake league save replace the stored details, as the real one does.
- What the fix could break: A league whose losers bracket always fails would never be marked complete or frozen, and would be retried on later views.
- Needs database change: no for the fix; yes to repair any league already frozen without a winners bracket
- Effort: small
- Confidence: high on the logic; how many leagues are affected was not checked

### WF08-WF-05
- Category: Write flow
- Severity: Medium
- Title: Sync all reports a league as done when Sleeper failed to answer for it
- What is wrong: When Sleeper returns the league but not its rosters, members, picks or drafts, the sync keeps the old data and flags a failure. The Sync all worker ignores that flag, marks the league done and does not retry. The member is told it synced, sees old rosters, and has spent the 12 hour slot. The community league job ignores the same flag and records the sync as ok.
- Location: lib/league-bulk-sync.ts:509, lib/league-bulk-sync.ts:514, lib/league-pulse.ts:725, lib/league-relay/relay.ts:248, lib/league-relay/relay.ts:270, lib/league-on-demand-sync.ts:131
- Evidence: The worker checks only `if (!core.ok)` and then returns `{ ok: true }`. For a stored league the failure comes back as `ok: true` with `syncFailed` set (lib/league-pulse.ts:726 and :738). The single Sync button handles it correctly: `if (core.syncFailed) return temporaryFailure();` (lib/league-on-demand-sync.ts:293). refreshStaleLeagues also counts such a league as refreshed.
- How checked: code trace only
- Proposed fix: In syncOneLeague, return `{ ok: false, error: core.syncFailed }` when it is set, so the normal three tries apply. Do the same check in the relay and in refreshStaleLeagues.
- What the fix could break: During a Sleeper wobble more jobs will retry and some will end as failed, so the page will report failures it now hides.
- Needs database change: no
- Effort: small
- Confidence: high, the flag is never read in those files

### WF08-WF-06
- Category: Security
- Severity: Medium
- Title: The public Sync button's address has no overall limit, so it sidesteps the protection on league pages
- What is wrong: League pages have a site-wide limit for signed-out visitors, added after two crawls took the database down in November. The public sync address does the same heavy work, or more, but limits only each visitor. Someone using many internet addresses could start a full import from each one at once, and every league imported this way is stored.
- Location: app/api/leagues/[league_id]/sync/route.ts:40, app/api/leagues/[league_id]/sync/route.ts:51, app/api/leagues/[league_id]/sync/route.ts:66, lib/league-on-demand-sync.ts:228, lib/league-view-gate.ts:9, lib/league-view-gate.ts:80, app/api/leagues/[league_id]/refresh/route.ts:96
- Evidence: The only claim is try_claim_league_sync, with one row per visitor key. The page gate's own notes say a rule keyed on an address "does not hold against a caller that rotates both", and cap all signed-out league views at `ANON_SITE_MAX = 50` per five minutes. The custom header check stops other websites, not a script. Refresh has the same gap, though it covers only stored leagues, at 4 a minute per caller and one a minute per league. The FAAB and Who Should I Start pickers share the sync slot.
- How checked: code trace only
- Proposed fix: Add a shared claim for signed-out callers in syncLeagueOnDemand, using claimRateLimitSlot with its existing sharedKey option, for example 30 signed-out syncs every five minutes across the site. Claim it only when a sync is really needed, and do the same on Refresh.
- What the fix could break: On a very busy day signed-out visitors could be told to wait or sign in. Signed-in members would not be affected.
- Needs database change: no
- Effort: small
- Confidence: medium, the code has no shared limit, but Vercel firewall or bot rules outside the repository may reduce the risk

### WF08-WF-07
- Category: Write flow
- Severity: Medium
- Title: Manager Pulse treats a league captured mid-season as final once that season is over
- What is wrong: Manager Pulse skips a past-season league if it was ever fully captured, even if that was in week 5. When the next season starts, a league nobody reopened after that is never fetched again for these reports. The manager's record, trades and finish for that year would then rest on part of a season, with nothing to say so.
- Location: lib/manager-pulse/freshness.ts:19, lib/manager-pulse/freshness.ts:40, lib/manager-pulse/capture.ts:272, lib/league-bulk-sync.ts:548, lib/league-pulse.ts:1552
- Evidence: A season below the current one counts as settled, and the next check is `if (isSettledLeagueSeason(state, currentSeason)) return false;`. But capture_completed_at is stamped on every complete pull during a live season (lib/league-pulse.ts:1552), so it does not mean the season had ended. The stamp for a finished past season is frozen_at, and neither the freshness rule nor the capture query reads it (lib/manager-pulse/capture.ts:254).
- How checked: code trace only
- Proposed fix: Add frozen_at to the state the rule reads. For a past season, capture is needed until frozen_at is set. For a current season marked complete, require a capture made after the league finished.
- What the fix could break: The first reports after the change would queue more leagues and could use up members' report budgets sooner. A past league that can never be captured in full would be queued on every report, so it needs a limit on tries.
- Needs database change: no
- Effort: small
- Confidence: high on the rule, medium on reach, because the one-time backfill script may already have frozen the older seasons

### WF08-WF-08
- Category: Write flow
- Severity: Low
- Title: When a sync stops halfway, setting and roster changes are lost from the activity log and rankings can stay old for a day
- What is wrong: The league's new settings are saved before its rosters are fetched, and rosters, members and drafts are saved side by side. If a later step fails, the next sync compares Sleeper with data that is already new and sees no change. A scoring or roster change can then go unrecorded in the activity log, and the rankings may not be recalculated until their 24 hour limit.
- Location: lib/league-pulse.ts:652, lib/league-pulse.ts:703, lib/league-pulse.ts:752, lib/league-pulse.ts:804, lib/league-pulse.ts:809, lib/league-pulse.ts:861
- Evidence: The league row is upserted at line 654. The failure returns at lines 718 to 739 and 768 to 785 come before both the rosters_changed_at stamp (line 815) and recordLeagueChanges (line 861). The next run builds its "before" picture from the row already overwritten (line 563).
- How checked: code trace only
- Proposed fix: Fetch the rosters, members, picks and drafts before saving the league row, so a failed request changes nothing. In the save-failure branch, also stamp rosters_changed_at.
- What the fix could break: A first-time import would create its row slightly later. The order of the writes is covered by existing tests that would need to be checked.
- Needs database change: no
- Effort: medium
- Confidence: high on the ordering; it needs a failure to land at the same time as a change, so it should be rare

### WF08-WF-09
- Category: Security
- Severity: Low
- Title: A failed save shows raw database error text to visitors on the league page
- What is wrong: If saving a league's rosters, members or drafts fails, the exact database message is stored on the league and printed at the top of its public page. Visitors would see internal table names and wording that means nothing to them. The same text can be read through the public data interface, because the leagues table is open to everyone.
- Location: lib/league-pulse.ts:758, lib/league-pulse.ts:763, lib/league-pulse.ts:1988, app/leagues/[league_id]/page.tsx:383, app/leagues/[league_id]/page.tsx:388, supabase/migrations/0019_leagues.sql:42
- Evidence: The stored text is `Saving the league failed: ${(err as Error).message}`, where the message is `rosters upsert failed: ${error.message}`. The page prints `Last refresh failed: {league.pulse_error}`. The on-demand sync avoids this on purpose (lib/league-on-demand-sync.ts:305).
- How checked: code trace only
- Proposed fix: Store a fixed sentence such as "Saving the league failed" and keep the detail in the server log. On the page, show one plain sentence and not the stored text.
- What the fix could break: Nothing for visitors. The owner would look in the server logs for the detail.
- Needs database change: no
- Effort: small
- Confidence: high, the text is passed straight through

### WF08-WF-10
- Category: Write flow
- Severity: Low
- Title: Sync all has no limit on how many leagues one press can queue
- What is wrong: One press queues every league Sleeper lists for the saved username, with no maximum. A free account can save any Sleeper username, including one with hundreds of leagues, and each league is a full import. The queue takes turns between people, so others are not blocked outright, but the work and storage are not bounded.
- Location: app/api/leagues/bulk-sync/route.ts:129, app/api/leagues/bulk-sync/route.ts:141, lib/league-bulk-sync.ts:121, supabase/migrations/0172_league_bulk_sync_queue.sql:249
- Evidence: Neither the route, the helper nor the database function trims the list. The only limit is one press per account per 12 hours. The comments in lib/manager-pulse/capture.ts:242 show that Manager Pulse does cap a run (maxLeaguesPerRun). A handle with no leagues returns an error before any slot is claimed (route.ts:133), so that request can also be repeated freely, at one Sleeper call each.
- How checked: code trace only
- Proposed fix: Queue at most a fixed number, such as 100, and tell the member when the list was cut. Claim a small per-minute limit before the Sleeper call.
- What the fix could break: A member with more leagues than the cap would need a second press or single syncs for the rest.
- Needs database change: no
- Effort: small
- Confidence: medium, later migrations that touch the queue were searched and not read in full

### WF08-WF-11
- Category: Write flow
- Severity: Low
- Title: A slow sync that finishes late can free a slot that belongs to a newer sync
- What is wrong: The one-sync-at-a-time slot can be taken over after three minutes. If the first sync is still running and then finishes, it releases the slot even though a newer sync now holds it. The visitor can then have two syncs running at once. The database comment says this cannot happen.
- Location: supabase/migrations/0168_league_sync_attempts.sql:177, supabase/migrations/0168_league_sync_attempts.sql:173, lib/league-on-demand-sync.ts:40, lib/league-on-demand-sync.ts:315
- Evidence: The release matches only the visitor: `where actor_key = p_actor_key and released_at is null`. A slot taken over by a newer sync also has released_at null, so the old release clears it. It needs a sync that runs past 180 seconds.
- How checked: code trace only
- Proposed fix: Return the claim time, or a random token, from the claim function and require it in the release function.
- What the fix could break: The two functions and the caller must change together. Keep the old release function until the new code is live.
- Needs database change: yes
- Effort: small
- Confidence: high on the function, low on how often a sync runs that long

### WF08-WF-12
- Category: Write flow
- Severity: Low
- Title: An empty roster list from Sleeper marks a league as freshly synced with old or no teams
- What is wrong: If Sleeper answers with an empty roster list, the sync saves no rosters but still marks the league complete and fresh for an hour. A stored league keeps showing old teams as if they were current, and a new league is stored with no teams at all. A real league always has rosters, so an empty list is far more likely a bad answer.
- Location: lib/league-pulse.ts:1948, lib/league-pulse.ts:828, lib/league-pulse.ts:811, lib/league-pulse.ts:694
- Evidence: `if (rosters.length === 0) return [];` skips the save without an error, and the complete stamp follows. The empty list also differs from the stored one, so each such sync marks the rosters as changed and triggers a recalculation. The delete step is safe: it refuses to run on an empty list (line 1848).
- How checked: code trace only
- Proposed fix: Treat an empty roster list as a failed request when Sleeper's own league record says it has teams (total_rosters above zero).
- What the fix could break: A brand new league with no teams made yet, if Sleeper ever returns one, would show the retry message until it has rosters.
- Needs database change: no
- Effort: small
- Confidence: medium, the code path is clear, but whether Sleeper ever sends this was not checked
