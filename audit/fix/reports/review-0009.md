Review of audit issue 9: roster rates from recently refreshed leagues

VERDICT

The migration is safe to apply as written. The page code is safe to ship once finding 1 is fixed, because the new wording contradicts itself on the page. Findings 2 to 5 are small and can go in the same change. No high severity findings.

FINDINGS, MOST SEVERE FIRST

1. Medium. The page says the leagues skew toward dynasty and then prints a number showing most are not.
Files: components/waiver-wire/board-rail.tsx lines 265 to 268, and app/waiver-wire/[week]/page.tsx line 228.
Scenario: after the first rebuild the rail reads "so they skew toward dynasty (180 of the 395 are dynasty) and they are not a sample of Sleeper as a whole." 180 of 395 is 46 percent, a minority. The page has no Sleeper-wide figure to support the word skew. The FAQ repeats the claim, and it also goes into the page's FAQ structured data. The verifier note in the brief asked for this sentence to be rechecked.
Change in board-rail.tsx: replace the text from "Those leagues are ones readers" up to "Sleeper as a whole." with:
Those leagues are ones readers connected themselves{population ? `, and ${population.dynastyTotal} of the ${population.total} are dynasty` : ""}. They are not a random sample of Sleeper.
Change in the FAQ: replace the last sentence with:
Those leagues are ones readers connected themselves, so they are not a random sample of Sleeper.

2. Low. An empty board states a window it does not know.
Files: lib/waiver-wire/load.ts line 273 (emptyBoard sets rosterRatesWindowDays to null) and components/waiver-wire/board-rail.tsx line 265.
Scenario: the week's projections have not landed, or the board read failed. Both pages still show the method rail in season. Null is read as "no age limit", so the rail says "Each league is counted as it was last refreshed, and some rosters are weeks old." while the stored rates really use 21 days.
Change in board-rail.tsx: print the window sentence only when the rates were read:
{board.rosterRatesComputedAt ? `${rosterWindowSentence(board.rosterRatesWindowDays)} ` : ""}

3. Low. The masthead line can go out of date.
File: lib/waiver-wire/availability-words.ts line 18.
Scenario: once 25 leagues of the next season exist, the nightly job stops rebuilding the old season (lib/waiver-wire/roster-rates.ts line 76). A weekly page still showing the old season would say "refreshed in the last 21 days" about a count that is months old. The rail and FAQ sentence is worded correctly, because it counts back from the last rebuild.
Change: return `refreshed within ${windowDays} days of the count`, and update the expected text in availability-words.test.ts line 7.

4. Low. A Long Shot setting above 75 can now switch off its roster rates.
Files: supabase/migrations/0409_roster_rates_recent_leagues.sql line 33 and lib/long-shot/rates.ts lines 30 to 43.
Scenario: the admin page accepts a minimum league count from 1 to 100,000. Set it to 300 and today's 1,218 non-dynasty leagues pass, but the new 215 do not. Only season 2026 has rows, so no season qualifies and every roster rate is treated as 0. No settings row is stored today, so the default of 50 applies and nothing breaks now.
Change: add to the help text in app/admin/long-shot/long-shot-settings-manager.tsx line 178: "Keep this at 75 or lower: the nightly count uses recently refreshed leagues and guarantees only that many."

5. Low. The FAQ can lose the league count.
File: app/waiver-wire/[week]/page.tsx line 228.
Scenario: if the first player on the board is rostered in none of the counted leagues, he has no row, and the FAQ says "measured from the leagues" with no number. The masthead and rail already search for the first row that has one. This is older code, slightly more likely with a smaller sample.
Change: use board.rows.find((r) => r.rosterRate)?.rosterRate?.total in place of board.rows[0]?.rosterRate?.total.

STEPS STILL TO DO WHEN SHIPPING

- After applying the migration, regenerate lib/database.types.ts. It does not have window_days yet, and the project rules require it.
- Then run npm run calculate:roster-rates, or wait for the nightly job. Until a rebuild runs, the old counts stay with an empty window, and the pages correctly say some rosters are weeks old. Boards are cached for up to an hour.

PRODUCTION TEST

The first request expired waiting for permission. The coordinator then said the owner was ready to approve, and I requested it again. It ran as one call: begin, the migration, the refresh for 2026, the checks, rollback. The SQL statements were the migration's own, with its explanatory comments left out. A read afterward confirmed nothing was kept: no window_days column, the old function still live, 2,794 rows and 1,742 leagues as before.

- Window chosen: 21 days.
- Leagues counted: 395, of which 180 dynasty and 215 not. Before: 1,742, of which 524 and 1,218.
- Rows written: 1,655, all matched to a player. Before: 2,794. The 1,139 players who drop out were each rostered in 0.7 percent of leagues or fewer.
- Run time: 534 milliseconds, called as service_role.
- The nightly job calls the function through the API as service_role. That role has no statement limit of its own, so the connection role's 8 second limit applies. The run used about 7 percent of it. I did not time the widest fallback; it counts the same leagues the current function counts every night.

Rates before and after, all leagues:
- Harrison Wallace III: 13.5 to 55.9 percent
- Sean Tucker: 30.6 to 68.1 percent
- Tommy Tremble: 16.3 to 48.6 percent
- Patrick Mahomes: 91.2 to 85.6 percent
- Josh Allen: 95.6 to 98.5 percent

From a separate read-only query using the same rules: 5 players move from under 70 percent to 70 or over and leave the board pool, and 21 move the other way and become eligible. Leagues available by window, total then non-dynasty: 21 days 395 and 215; 45 days 728 and 462; 90 days 1,481 and 1,060; 180 days 1,739 and 1,218.

WHAT I CHECKED AND FOUND CORRECT

- Grants and security: the owner, security definer, search path and execute grants are identical to the live function. After the migration only postgres and service_role can execute it; anon and authenticated cannot. The table's two policies are untouched.
- Number: 0409 is the next free migration number.
- Order of release: the live code names its columns, so it keeps working if the migration goes first. The new code selects every column, so it works if the code goes first.
- Freshness signal: last_pulsed_at is right. lib/league-pulse.ts stamps it (line 854) only after rosters, members and drafts are saved. A failed fetch or save leaves the old stamp. All 395 counted leagues are marked complete.
- Minimums: 200 and 75 are sound. The 75 keeps Long Shot above its default of 50. At 200 leagues a rate near 50 percent is accurate to about 7 points either way, if the leagues were a random sample.
- Offseason: as refreshes slow down the window widens, and the last step has no minimum, so the table is not emptied. If no league has rosters, the stored rows are left alone.
- Week 1: leagues that have not drafted have empty rosters and are left out. A new season with few leagues falls through to counting all of them, as it does today. Between 25 and 200 leagues the rates are noisy, which is also true today.
- Missing rows: the waiver card and top pickup say "No data", and the written reason leaves the clause out. Neither shows zero. Long Shot uses 0 internally for a missing player to set difficulty, and falls back to its history score where it has one. Tiers are stored with each puzzle's answers, so the rebuild itself does not alter published puzzles.
- Cache: waiver-board-v6 covers the changed board shape. I found no other cache holding it in the files reviewed.
- Accessibility, from reading the code, not a browser: headings and lists are unchanged, each figure is one text node, and nothing new is hidden on mobile.
- Punctuation in the new text is plain ASCII.
- Tests: 287 passed in 37 files for the four folders. Typecheck passed. The new tests exercise the real loader and wording functions. No automated test covers the SQL or the rail's dynasty count; the production test above covers the SQL.

NEW VISITOR WORDING, AS BUILT

Rail and FAQ, when a window applies:
"Only leagues refreshed in the 21 days before the last rebuild are counted."

Rail and FAQ, when no window applies:
"Each league is counted as it was last refreshed, and some rosters are weeks old."

Under the Leagues measured figure on both pages, when a window applies:
"refreshed in the last 21 days"
With no window, the old text stays: "for availability" on the weekly page and "real synced rosters" on the main page.

Rail, changed sentence:
"Those leagues are ones readers connected themselves, so they skew toward dynasty (180 of the 395 are dynasty) and they are not a sample of Sleeper as a whole."
Finding 1 replaces this one with:
"Those leagues are ones readers connected themselves, and 180 of the 395 are dynasty. They are not a random sample of Sleeper."
