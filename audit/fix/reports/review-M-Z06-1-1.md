Verdict: CHANGES NEEDED. All six issues are addressed and no critical or high fault was found. Two medium and two low findings: the three league pages should use the shared sync helper, and the WAR table leaves out starters in most leagues.

## Findings

1. Medium. #279 built a second (third and fourth) copy of the shared sync helper, and the copies are weaker.
   - Where: app/leagues/[league_id]/game-plan/page.tsx:95-112, positional-war/page.tsx:59-76, power-pulse/page.tsx:63-80. The shared version is getSyncedLeague in lib/league-synced-page.ts, committed in 9a9f2ac8 and used by leaderboards, matchups, matchup, team, transactions and (through syncedLeagueFrom) review.
   - Failure: a first sync writes the league row and then stops before the teams or the completion stamp are saved. The next view retries, Sleeper is down, and the sync returns sleeper_failed. The shared helper sees last_pulsed_at is null and shows the retry page. Positional WAR and Power Pulse open the half-saved league as if it were stored. Game Plan catches this only when no team at all was saved, so a partly saved league still opens. The copies also drop the error from the stored-row read, so nothing is logged. Production has 0 leagues with a null last_pulsed_at today (read-only query), so this is rare.
   - Fix: delete the three local helpers and import getSyncedLeague from "@/lib/league-synced-page" (the metadata test needs that name). Its missing status is "not_found", so `if (synced.status !== "ok") notFound();` still works. In Game Plan remove syncFailed and the extra teams check, and change the league prop type to match. Keep the leagueError check on Power Pulse. In sync-failure.test.tsx add last_pulsed_at to the `stored` row, and add a case where it is null and the page is LeagueLoadError.

2. Medium, needs the owner. The table leaves out starters in most leagues, and the note does not send the reader to them.
   - Where: components/league-war/positional-war-panel.tsx:142 (cap), :200 and the preview rows; components/league-war/summary.ts buildTruncationNote.
   - The new wording is true, so #106 as written is fixed. The builder's "some leagues" understates it. Of 1,590 leagues with a stored 2026 curve, 1,137 (72 percent) start more than 36 at some position (receiver 1,133, running back 540) and 1,564 start more than 25. The stored curve already reaches the last starter in every row checked, so the missing rows need no new calculation.
   - See the owner question.

3. Low. The admin alert can say "Nothing was changed" straight after a successful save.
   - Where: app/admin/league-blueprint/page.tsx and app/admin/power-pulse/page.tsx, the alert text.
   - Failure: the save action calls revalidatePath on the same page, so the answer carries a fresh render. If the save lands and that render's strict read fails, the form and its "Saved." line are replaced by an alert saying nothing was changed.
   - Fix: drop that sentence: "The saved settings could not be read, so the form is not shown. Reload the page to try again." No test pins the removed sentence.

4. Low. The upgrade-read test does not prove the fix order.
   - Where: app/leagues/[league_id]/positional-war/upgrade-read.test.tsx.
   - It proves the two reads use different clients, which is the key of React cache(), so the fix is sound. The builder disclosed the limit. No change required.

## Checks asked for

- #203: correct. Waiting picture: "public, max-age=60, s-maxage=300". Curve read error: "no-store", and logged. No long pin from our headers. How long Discord keeps its own copy is outside our control and was not tested.
- The limit of 60 drawings a minute does NOT apply to this route, and 9a9f2ac8 never added it here. refuseOverPictureLimit is used only by the league, team and two matchup picture routes. #1075 (batch L-Z06-1-1) covers the WAR route's unlimited addresses. Its fix is a redirect plus a digits-only id, so that batch should also call refuseOverPictureLimit. The failed league read drawn as "League not found" is #404, same batch. Neither belongs here.
- #278: correct. The strict loaders skip the memo, throw on an error and give defaults only when no row exists. With no form there is nothing to save. The alert gives the reason and the retry.
- #204: correct, and no premium data is exposed. The change is on Positional WAR, which needs an account, not on Game Plan. The admin client is used on the server only, after refuseLeagueView, and only position names go to the browser from that read. The upgrade action still checks sign-in, suspension, team and rate limits on the server. The Game Plan lock (loadGamePlanReader, canOpenGamePlan) is unchanged and still runs on the server.
- #47: correct. Redirects pass through, the error is reported, edits stay, and the message lands in an existing role="status" line. Retry is the same named button (ss-btn). No focus handling changed.
- Other pages with the #279 fault, confirmed in code: Decisions, Lineups and Waivers are #301 (batch M-Z10-1-1). Trade Ideas is #283 (batch M-Z08-1-1), where the verifier prefers the retry page to old rosters. Both are approved and scheduled. Leave them out of this batch, and have both use lib/league-synced-page.ts.
- Invariants: no change to what is computed or cached, no new WAR label, no pts column read. A failed sync passes cached true, so derived work is not told the league was resynced. League format still comes from resolveLeagueContext.
- No new time display. New copy is plain ASCII.
- No guard.test.ts or naming.test.ts file is changed.

## Commands

- npx vitest run on the admin settings, app/leagues, OG war, league-war, power-pulse settings and shared helper tests: 29 files, 276 tests passed.
- npx tsc --noEmit -p . : clean.
- npm run verify:idp-invariant: "every sampled ordinary league is identical" (20 sampled). Power Pulse and Positional WAR were skipped for at least some of the defensive leagues because no regular season weeks remain.
- Not checked in a browser or with a screen reader.

## Owner question

The Positional WAR chart and its table both stop at the 36th player at each position (25th in the preview). In about 7 of 10 leagues, more players than that start at receiver or running back, so real starters appear in neither place.

Choices:
- A. Keep both short, with the honest note (built now).
- B. Keep the chart at 36 so it stays readable, and let the table on the full page run to the last starter at each position. The note then says the table has the rest, and the preview points to the full page.
- C. Draw both the chart and the table to the last starter. The chart gets crowded in deep leagues.

My pick: B. Choice A does not meet the project rule that data is never hidden: the table is how a screen reader user reads the chart, and the note tells them starters are missing with nowhere to find them. The figures are already stored. The built note is true and can ship while the owner decides. B is a follow-up build: the chart, scatterplot, table and trade value lookup share one cap today, some defensive positions run past 200 starters, and the table would need its own limit and paging.
