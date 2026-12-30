R5-BRIEF: shorter Brief in the playoffs, and one Super Bowl edition
Built 2026-12-30 from audit/fix/reports/spec-R5-BRIEF.md. Not committed. Migration not applied.

WHAT CHANGED
- lib/relays/week.ts: POST_SEASON_CLOSE_INDEX, usualSeasonStart, coveringSeason; week 22 covers two calendar weeks; a post is still filed to the ending season after Sleeper moves on.
- lib/brief-desk/cadence.ts: weekEnd and firstOffSeasonClose; nothing new on February 9, 2027; week 22 is current from February 16 until March 1; the first off-season period starts February 16; overrides follow the same windows.
- lib/brief-desk/bundle.ts: a week override resolves against the covering season.
- lib/brief-desk/slug.ts: the Super Bowl title, slug and required prefix.
- lib/brief-desk/period.ts: weekTitle and weekPhrase; periodLabel uses weekTitle.
- lib/brief-desk/games.ts, datasets.ts: the helpers at the strings the spec lists.
- lib/brief-desk/validate-draft.ts: playoff word range 1,500 to 5,500.
- lib/brief-desk/instructions-seed.ts: the five text changes (8,776 characters, md5 1206589d394b54d3476c5de030cb0814).
- components/brief-desk/blocks/game-cards.tsx: two sentences.
- app/api/brief-desk/drafts/route.ts, app/admin/brief-desk/editions/page.tsx: "(Super Bowl)" suffix.
- supabase/migrations/0436_brief_desk_playoff_instructions.sql (new).

VISITOR-FACING TEXT (season 2026 shown)
Title: "Super Bowl Fantasy Football News and Injuries (2026)"
Slug: super-bowl-fantasy-football-news-injuries-2026 (required prefix super-bowl-)
Label: "Super Bowl". Chip: "Super Bowl, 2026".
Dataset strings for week 22 only:
- "Super Bowl, game by game"
- "Super Bowl fantasy lines by game"
- "No projection is published for the Super Bowl."
- "Super Bowl in numbers"
- "Top RB scorers, the Super Bowl (PPR)" (same form for each position)
- "Super Bowl box scores, ranked by PPR points. Half PPR and standard totals are shown beside them."
- "Super Bowl lines for the players in this edition"
- "Super Bowl box scores for the players the period's Relays name. A player missing from the table has no box score for the week." (the defender sentence after it is unchanged)
- "Top PPR scorer, the Super Bowl"
- "Super Bowl at a glance"
Game cards, every edition:
- "Nobody in this game gained value in the days this edition covers."
- "Nobody in this game lost value in the days this edition covers."
Admin and routine:
- "2026, week 22 (Super Bowl)" (ready-for-review email)
- "2026 week 22 (Super Bowl)" (Editions page)
- "word count N is under the playoff minimum of 1500"
- "word count N is over the playoff maximum of 5500"

STORED INSTRUCTIONS (AI prompt, editable in admin)
The five replacements are exactly Part 4 A to E of the spec.

DATABASE STEP
1. Deploy the code first (before Tuesday January 19, 2027, 9 AM Eastern; owner target January 12).
2. After the deploy and before January 19, run:
   select md5(value #>> '{}') from beacon_settings where key = 'bd_brief_instructions';
   Expect fc30d3d3a7a2310f8cad7f1f2fbbd9a5.
3. Apply 0436. One row changes. The same query should then give 1206589d394b54d3476c5de030cb0814.
The migration stops and writes nothing if the text was edited since 2026-12-30. No types to regenerate. No new row count to record. The live md5 was not re-read by this build; the spec read it on 2026-12-30.

DASHBOARD STEP
None.

LATER CHECKS
- January 19, 2027: the week 19 edition has game cards and no projection section.
- Monday February 15, 2027, after 09:00 UTC:
  select count(*) from player_stats where season = 2026 and season_type = 'post' and week = 4;
  Expect about 150. If it is 0, run before Tuesday 9 AM Eastern:
  npm run sync:stats -- --season 2026 --season-type post --week 4
  Also confirm nfl_game_odds has a season 2026 post week 4 row. Running the sync again about a week later picks up late corrections.

TESTS
Added: cadence (Jan 12 to Mar 16, 2027 with both Sleeper states, season 2027, overrides), relays week, slug, validate-draft word limits, edition-metadata chip labels, playoff-weeks week 22 bundle, new instructions-seed.test.ts, new override-season.test.ts.
npx vitest run lib/brief-desk lib/relays lib/beacon-brief components/brief-desk: 53 files, 1247 passed, 1 todo.
npx tsc --noEmit -p .: clean. npx eslint on the changed files: clean.
The migration SQL itself was not run.

DEPARTURES
- cadence.ts now imports PRE_SEASON_WEEKS from lib/relays/week.ts in place of its own copy (same value, 6).
- The override test is in its own file, override-season.test.ts, because failed-reads.test.ts mocks the calendar.
- Spec test case 5 asserts season "2026" for weekly periods only. The first off-season periods keep today's label, which is "2027" when Sleeper has already moved on.

NOTICED, NOT FIXED
Two bench footnotes in games.ts and the injury timeline note in datasets.ts still build "week N" from the number. The spec left them out. The bench ones need league grades for week 22, which leagues do not play.

Review fixes
From audit/fix/reports/review-R5-BRIEF.md, all four applied.
1. lib/relays/week.ts: new calendarState, used by coveringSeason and assignRelayWeek. When Sleeper says "off" with no season_start_date, the usual start for that season stands in. When the start date's year differs from the season value, the date names the season. lib/brief-desk/cadence.ts now resolves the covering season before its "no calendar" branch, so the week override gets the same rule. The February 16 edition is offered and named 2026 in all three forms. A complete state behaves as before. In the two incomplete forms, off-season period labels now follow the calendar rollover.
2. lib/brief-desk/bundle.ts: an existing edition is matched on period_end alone.
3. lib/brief-desk/datasets.ts: the injury footnote says "counted from the Super Bowl" for week 22. Other weeks are unchanged.
4. Tests added in cadence, relays week, datasets and override-season.
Checks: the four targeted folders, 53 files, 1255 passed, 1 todo. tsc and eslint clean.
The "Noticed, not fixed" note above no longer includes the injury timeline footnote.
5. From review2-R5-BRIEF.md (older than this piece): when the first pre-season handover close lands on that period's own end (Tuesday August 1, 2028), the period now starts at the close before it, July 16. lib/brief-desk/cadence.ts, with a test in cadence.test.ts that walks every day from 2026 through 2032, twice-monthly and monthly, checking each period has a length and starts where the last one ended. Targeted folders: 53 files, 1257 passed, 1 todo. tsc and eslint clean.
