Reviewed: 105 files, 15101 lines. Skipped: nothing.

### Z03-2-PERF-01
- Category: Performance
- Severity: Low
- Title: Placing a team review order repeats the same lookups while the customer waits
- What is wrong: When someone orders a team review, the site loads the whole league's teams once to check the team is allowed, and loads the same teams again to fill in the order. For a customer who can use the Game Plan, it then loads them a third time, plus the details of every player in the league, to store their saved Game Plan choices, even when they have saved none. Two order counts also run one after the other. All of this finishes before the customer is sent to pay, so the button takes longer than it needs to.
- Location: lib/commerce/context.ts:110 and :140; lib/commerce/order-snapshot.ts:98-105; lib/commerce/orders.ts:573-585; called in turn from app/actions/commerce.ts:145, :159, :230 and :275; the third load is lib/league-blueprint/choices-store.ts:204 and :223
- Evidence: teamReviewRefusal and buildTeamReviewContext each run `await loadRosters(admin, league.id)`, and loadRosters (lib/power-pulse/load.ts:419) is a plain function with no cache that makes two database reads. storeChoices runs `const options = await loadChoiceOptions(admin, league, rosterId);` before it finds out at `if (choices.length === 0) return;` that there is nothing to save.
- How checked: code trace only
- Proposed fix: Have teamReviewRefusal hand its loaded rosters to buildTeamReviewContext as an optional argument. In storeChoices, return early when every saved list is empty, no direction is set and there are no passes. Run the two counts in countOpenOrders with Promise.all when both are needed.
- What the fix could break: Reusing the rosters means a team that changes in the moment between the two steps is stored as first read, which should not matter. The early return must check every kind of choice, or a saved choice could be left off the order.
- Needs database change: no
- Effort: small
- Confidence: high on the repeated reads, because each call is direct in the code; the time saved was not measured

### Z03-2-PERF-02
- Category: Performance
- Severity: Low
- Title: The hourly cleanup of abandoned uploads ignores the job's time limit and works one file at a time
- What is wrong: The hourly order job has a 45 second budget, and most of its steps stop when that time is spent. The step that clears abandoned file uploads is not told about the budget, and it makes up to two requests for each of up to 100 files, one after another. After a backlog it could use time meant for the membership work that runs next, which stops starting new rows 90 seconds into the run. Only the admin uploads these files, so a large backlog is unlikely.
- Location: lib/commerce/deliverables.ts:203-219 and :92-102; lib/commerce/maintenance.ts:293; the shared deadline is app/api/cron/order-maintenance/route.ts:18 and :40-48
- Evidence: maintenance.ts:293 calls `clearAbandonedUploads(admin, now)` with no clock, while the four steps above it pass `clock`. The loop awaits deleteDeliverable for each row, which makes a storage remove and then a row delete.
- How checked: code trace only
- Proposed fix: Remove the files in one storage call with all the paths, then delete the rows in one query by id. Passing the clock and checking it in the loop is the smaller alternative.
- What the fix could break: The count of cleared uploads would come from one delete instead of one per row. A failed batch would leave the whole batch for the next hour, where today only the failed row is left.
- Needs database change: no
- Effort: small
- Confidence: high on the behavior, low on it being noticed today, because it needs a backlog of abandoned uploads

### Z03-2-PERF-03
- Category: Performance
- Severity: Low
- Title: The Beacon Plus checkout sends a form-checking library to the browser for one small wording helper
- What is wrong: The Beacon Plus checkout form needs a helper that writes "1 hour" or "24 hours". It takes it from the settings file, which also builds the server's rules for checking settings with a library called zod. The browser is likely to download and run that library and those rules, although the form does not use them. This adds weight to a page where someone is about to pay.
- Location: components/membership/checkout-copy.ts:12 (used at :227-228), imported by components/membership/checkout-form.tsx:38; the source is lib/membership/default-settings.ts:17, :85-152 and :165; lib/commerce/intake.ts:10 has the same mix of client wording and zod
- Evidence: checkout-copy.ts has `import { hoursWords } from "@/lib/membership/default-settings";`, and that file starts with `import { z } from "zod";` and builds its rules as it loads. Bundlers normally keep such top-level calls because they cannot prove they have no side effects.
- How checked: code trace only
- Proposed fix: Move hoursWords to a small file with no zod import and point the client files at it. Move the question constants out of lib/commerce/intake.ts the same way. This is the same root cause as Z03-1-PERF-01, which covers the review checkout and payment panel, so fix them together.
- What the fix could break: Very little. Existing server imports keep working if the original files re-export the moved names.
- Needs database change: no
- Effort: small
- Confidence: medium, because the import chain is certain but no build was run, so the shipped size was not measured

### Z03-2-PERF-04
- Category: Performance
- Severity: Suggestion
- Title: The membership ad on league pages looks up the league and all its teams again
- What is wrong: While membership ads are switched on, a visitor who is not a member and has a Sleeper name set triggers extra lookups at the end of league pages that carry the ad. The site reads the league and its full teams just to check that the visitor's own team still has players. The ad loads separately, so it does not hold up the page, but it adds database work to many league views.
- Location: components/membership/league-plus-slot.tsx:28-56, called at :88; rendered from components/league-shell/league-shell.tsx:186-193
- Evidence: viewerHasNoGamePlan reads the league row, then runs `loadViewerCandidates(supabase, league.id)` and `loadRosters(createAdminClient(), league.id)`. That is five database reads, and the last two pairs both read the rosters and league_users tables. Only loadViewerCandidates is shared within a page view; loadRosters is not cached.
- How checked: code trace only
- Proposed fix: Wrap loadRosters in React cache() so a page that already loaded the teams with the same client and league shares the result. Alternatively, read only the player list and elimination week for this check.
- What the fix could break: A shared result would be stale if the same request saved new rosters after the first read, so check the sync path before caching loadRosters. The narrower read avoids that risk.
- Needs database change: no
- Effort: small
- Confidence: medium, because the reads are certain, but which league pages already load the same teams was not traced

Outside my piece:
- lib/membership/ad-state.ts:69-70 and components/membership/game-plan-ahead-notice.tsx:20-29 read a signed-in non-member's access periods again after getMembershipAccess has already read them. The cost is one small read each.
