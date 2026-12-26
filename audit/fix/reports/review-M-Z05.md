Verdict: safe to commit once findings 1, 2 and 3 are fixed. No blocker, no high, 3 medium, 7 low.

Review of M-Z05 (#239 45 276 277 104 202 105 46), 2026-12-26. Nothing edited, no SQL that writes.

What was run
- vitest on lib/og, lib/league-schedule, lib/league-share-card, lib/league-synced-page, app/leagues, components/league-schedule and components/commerce/dropped-connection: 40 files, 374 passed, no unhandled errors.
- eslint on the batch files: clean. tsc: the only errors are in app/tools/on-the-clock/on-the-clock-client.test.tsx (another builder).
- The matchup, tall matchup and team pictures were drawn from the builder's render test data and looked at.

MEDIUM

1. A failed first sync can now open as an empty league (#45)
   lib/league-synced-page.ts:32-46
   Scenario: nobody has opened the league before. Sleeper answers the league request, then times out on rosters. pulseLeagueCore (lib/league-pulse.ts:731-805) has already written the leagues row, and returns ok: false, "sleeper_failed", with the comment "A first sync has no stored copy to fall back on". syncedLeagueFrom then reads that just-written row and answers "ok". The team page says the team is not in the league, and the matchup page says "Sleeper has no games on file". Both are false. The same happens when the child writes fail (reason "error"). Transactions also uses this helper.
   Fix: in the fallback, after `league = data`, treat a row that never finished a sync as no row when the pulse failed: `if (!pulse.ok && league && !league.last_pulsed_at) return { status: "failed" as const };`. Add a test with stored = { id: "row", last_pulsed_at: null } expecting "failed", and give the existing stored row test a last_pulsed_at.
   Evidence on rarity: no live league has a null last_pulsed_at today, so this lasts only until the next good sync.

2. The two-week round sentences are false in two ordinary states (#105)
   lib/league-schedule/share-card.ts roundNote (about 298), lib/league-schedule/data.ts loadRound (about 950)
   a. Second week opened while the first is still being played or waits for its final. loadRound returns first: null for "not final" as well as "not stored" and "not the same pair". The page, both pictures and the spoken description say "The first week of this round is not on file, so no winner is shown". It is on file. Live data: 55 stored leagues have a two-week setting, and in the 2026 ones week 17 pairings are already stored while week 16 is not final.
   b. First week opened after the round is over. It says "First week of two, so there is no winner yet" forever, even once the second week is final.
   Fix: add a field to MatchupRound, for example `firstPending: boolean`, true when both rows exist, share a matchup_id and are not both final. In roundNote:
   - leg 1 and final: "First week of two. The round is decided on both weeks added together"
   - leg 2, first null, firstPending: "The first week of this round is not final yet"
   - leg 2, first null otherwise: keep the current sentence.
   Update the "there is no winner yet" test assertion to the new words, and add a test for the pending case in data.test.ts and share-card.test.ts.

3. A failed players read still draws a team with no players, kept for an hour (#46)
   lib/league-share-card.ts:173, through lib/league-view-data.ts:439-446
   Scenario: the players read errors. resolveSleeperPlayers drops the error unless throwOnError is passed (lib/sleeper-player-lookup.ts:135), and resolvePlayers does not pass it. The picture comes back 200 with "No QBs", "No RBs" and so on, cached with s-maxage=3600. This is the harm #46 describes. The value and rank reads beside it do throw.
   Fix: let resolvePlayers take an optional `options` argument and pass it to resolveSleeperPlayers; call it with `{ throwOnError: true }` from loadTeamShareCard only. Confirm the slug fallback pass honors the option too. Add "players" to the throwing test.

LOW

4. A forecast is called points (#105)
   app/leagues/[league_id]/matchups/[week]/[roster_id]/page.tsx SideSummary (about 951); matchup route SidePanel; share route TeamBlock; describeShareCard.
   Before the second week starts, `combined` is final first-week points plus this week's projection, and the page prints "210.0 points over both weeks".
   Fix: when results are not visible, say "projected over both weeks" in all four places.

5. The 503 fallback picture is not kept for 60 seconds (#46)
   app/api/og/team/[league_id]/[roster_id]/route.tsx, notFoundImage with 503.
   Vercel caches only 200, 404, 410, 301, 302, 307 and 308 (vercel.com/docs/cdn-cache), so every request during an outage is a fresh try. The request limit bounds it. Preview fetchers may also ignore a picture that comes with a 503.
   Fix: keep the 503 (it stops a chat app from keeping an error picture) but send "no-store" for it and correct the comment and the report. If a visible fallback matters more, answer 200 with s-maxage=60.

6. The unpaired panel still says "odd number of teams" (#104, carried rule)
   components/league-schedule/schedule-empty.tsx:133-153
   The "unpaired" kind is not rendered by any page today, so no visitor sees it. The carried rule named this panel and the builder listed it as not fixed. The builder's note that the pages "still explain" it this way is wrong.
   Fix: delete the "unpaired" kind and its branch (and the UserMinus import), or use unpairedReason with a playoffs prop.

7. A tie over two weeks can be named a win by a rounding error (#105)
   lib/league-schedule/share-card.ts decidingScore
   Adding two decimals such as 90.12 + 80.34 can differ from an equal total in the last binary digit, giving "ahead by 0.0". The board (data.ts roundTotalOf) has the same habit.
   Fix: round each sum to two decimals before comparing: Math.round(x * 100) / 100.

8. An unknown source is redirected permanently (#239)
   lib/og/picture-request.ts:46
   If a source is switched off for a day, a browser or crawler that saw the 308 keeps sending that address to the default picture after the source is back. The leaderboards routes do the same, so this is consistent.
   Fix: optional. Use 307 when the only difference is an inactive source name.

9. Two stale comments
   - app/leagues/[league_id]/teams/[roster_id]/page.tsx:142-143 still says Sleeper answers a missing league and an outage the same way. The new helper tells them apart.
   - app/leagues/[league_id]/page.tsx WeekLeadersSection comment says "A failure renders nothing". A failed derived pass or candidate read now shows the failed panel.
   Fix: correct both.

10. The render test does not cover the changed failure and text states
   lib/og/picture-render.test.ts checks only status and byte size, so nothing asserts which reason the pictures print or that a chopped league gets the non-playoff one.
   Fix: one test per route that captures the element passed to ImageResponse, for playoff and chopped views of an unpaired team.

PER ISSUE

#239: done.
- Caller key: resolveRateLimitActorKey, user id or a salted hash of the trusted address. No plain address is stored.
- Order: path check, source list (memoized 60 s), redirect, limit, then reads. Correct.
- Cached pictures never reach the route, so they do not count. The 429 has no-store and Vercel does not cache a 429.
- Old links: every address the site builds is already in the canonical order (source, then picks) and draws directly. Older ones with extra text redirect. The tall picture still refuses a query with 400, as before.
- Preview fetchers: 60 fresh draws a minute for each address. Refusal needs 60 different uncached pictures from one fetcher address in a minute. Unlikely, not impossible for a shared fetcher.
- A signed-in caller whose session refreshes inside the route gets a set-cookie, and that one response is not cached. The other limited picture routes already behave this way.
- Brand: FF Beacon only.

#45: done on all five pages, apart from finding 1. not_found is a 404, "not_found_unconfirmed" and failures use the stored row. Format still comes from resolveLeagueContext. The overview page was not in the brief and still shows the retry state for any failed sync, even with a stored league.

#276: done. All changed pages are force-dynamic, guardPanel stores nothing, and notFound and redirect pass through. The panel error has a real h2 that the in-page skip links can land on. error.tsx has one h1, role="alert", and a Retry button that reloads. Signed-out standings and the Positional WAR card are caught by error.tsx only, as the builder says.

#277: done.

#104: one function, one rule (week >= playoff start and not chopped) in the header, lineup table and both pictures.
- 11-team league, 6 in the playoffs, starting week 15. Week 15, seed 1: all four say "This team has a bye or is out of the bracket this week." Week 9, the team left over: all four say "Sleeper paired this roster with nobody this week."
- Chopped league, 11 teams left, week 15, unpaired team: all four say "Sleeper paired this roster with nobody this week."
- Chopped league where the opponent was chopped earlier: the table gives no reason and the chopped notice explains it.

#202: done. All weeks are read light, one week heavy, together when the week is known. An error on the heavy read throws when it is needed.

#105: the rule matches the board. Findings 2, 4 and 7 are about words and rounding.

#46: totals and prices are null and drawn as "No value", which fits the tiles and the player row. Finding 3 remains.

Mobile, times, figures: no data is hidden at small sizes, each new figure is one text node, and no new times are shown.
Copy: the new sentences are plain and use ASCII. Findings 2 and 4 are the ones that can be false.
Tests: matchup-copy.test.tsx was changed to the new sentences and still asserts both cases; none weakened. No guard or naming test was edited.

COLLISION WITH M-Z04
- app/leagues/[league_id]/transactions/page.tsx (M-Z04) now imports getSyncedLeague from this batch's lib/league-synced-page.ts. Commit M-Z05 first, or the M-Z04 commit does not build alone.
- No file holds hunks from both batches. transactions/page.tsx, transactions/load-failure.test.tsx and lineups/page.tsx are not this batch.

THE dropped-connection ERRORS
components/commerce/dropped-connection.test.tsx belongs to the commerce batch M-Z03-A. On submit React builds a FormData from the form, and the test's fake form is not a real one, so it threw. That file now stubs FormData and passes with no unhandled errors. Nothing in M-Z05 caused it.

ONLY A BROWSER OR A PASTED LINK CAN CONFIRM
- Discord, X, iMessage and Slack show the league, team and matchup pictures, including an address with extra text that redirects.
- Vercel serves a second request for the same picture from its cache (x-vercel-cache: HIT).
- A screen reader announces a failed panel usefully when it streams in, and the league error page when it replaces a loaded page.
- A long team name beside the longer "scored, projected, both weeks" line on the tall picture.
- A real two-week round on the matchup page at phone width.
