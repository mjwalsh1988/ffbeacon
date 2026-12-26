Build report: audit issue 9, waiver wire rostered percentages

STATUS

Built, with review findings 1 to 5 applied. The migration is not applied by the builder. Nothing was written to the database and nothing was committed.

WHAT IT WAS

The nightly refresh_player_roster_rates counted every stored roster however old, so most of each rostered percentage came from leagues not refreshed in over a month.

FILES CHANGED

- supabase/migrations/0409_roster_rates_recent_leagues.sql (new)
- lib/waiver-wire/availability-words.ts (new)
- lib/waiver-wire/availability-words.test.ts (new)
- components/waiver-wire/board-rail.test.tsx (new)
- components/waiver-wire/board-rail.tsx
- lib/waiver-wire/load.ts
- lib/waiver-wire/load.test.ts
- lib/waiver-wire/types.ts
- app/waiver-wire/[week]/page.tsx
- app/waiver-wire/page.tsx
- app/admin/long-shot/long-shot-settings-manager.tsx

DESIGN

- A league counts if leagues.last_pulsed_at (stamped only after a successful sync) is within the window. The same leagues make both the count and the total.
- Windows in order: 21, 45, 90, 180 days, then no limit. A window needs 200 leagues, of which 75 are not dynasty. The last step has no minimum.
- New column player_roster_rates.window_days (null means no limit).
- The app reads the rates with select("*"), so it works before and after the migration. Board cache key is now waiver-board-v6.

REVIEW FINDINGS APPLIED

1. The rail and FAQ no longer say the leagues skew toward dynasty.
2. The rail prints the window sentence only when the rates were read.
3. The line under the league count is now worded back from the count.
4. The Long Shot setting help says to keep the minimum at 75 or lower.
5. The FAQ takes the league count from the first board row that has one.

Tests added: the rail's dynasty sentence and the unread-rates case (finding 2).

CHECKED (read-only, season 2026)

- At 21 days: 395 leagues (180 dynasty, 215 not), against 1,742 (524 and 1,218) before.
- The reviewer ran the migration and refresh in a rolled-back transaction: window 21, 1,655 rows, 534 ms. Details in review-0009.md.
- Only other reader of player_roster_rates is lib/long-shot/rates.ts. No saved long_shot_settings row, so its minimum is 50.

BEHAVIOR CHANGES

- After the rebuild: percentages, board membership, order, bids and reasons shift. Leagues measured drops from about 1,742 to about 395.
- Long Shot difficulty tiers for new questions will shift.
- A player on no roster in the counted leagues shows "No data".

AFTER-APPLY STEPS

1. Apply supabase/migrations/0409_roster_rates_recent_leagues.sql with apply_migration. Safe while the old code is live.
2. Regenerate lib/database.types.ts (it lacks window_days).
3. Run npm run calculate:roster-rates, or select public.refresh_player_roster_rates(2026);, or wait for the nightly job.
4. Check:
   select season, window_days, max(leagues_total), max(redraft_total), count(*) from public.player_roster_rates group by 1,2 order by 1 desc;
   Expect season 2026: window 21, about 395 and 215.
5. Boards are cached for up to an hour.

VISITOR-FACING SENTENCES

Method rail and week page FAQ, when a window applies:
"Only leagues refreshed in the 21 days before the last rebuild are counted."

Method rail and week page FAQ, when no window applies (the FAQ only when rates exist):
"Each league is counted as it was last refreshed, and some rosters are weeks old."

Under Leagues measured on both pages, when a window applies:
"refreshed within 21 days of the count"

Method rail:
"Those leagues are ones readers connected themselves, and 180 of the 395 are dynasty. They are not a random sample of Sleeper."
With no board rows: "Those leagues are ones readers connected themselves. They are not a random sample of Sleeper."

Week page FAQ:
"Those leagues are ones readers connected themselves, so they are not a random sample of Sleeper."

Admin, Long Shot settings help (added):
"Keep this at 75 or lower: the nightly count uses recently refreshed leagues and guarantees only that many."

NOT DONE

- progress.md not updated (other agents are editing the tree).
- No build run and no browser check.
- The offseason board still says its leagues "lean dynasty". It is a different read, not roster rates, and was left.

CHECKS

- npx vitest run lib/waiver-wire components/waiver-wire app/waiver-wire lib/long-shot app/admin/long-shot: 38 files, 289 tests passed.
- npm run typecheck: passed.
- npx eslint on the changed TypeScript files: clean.
- verify:idp-invariant: not run, no League Pulse loader or engine touched.
