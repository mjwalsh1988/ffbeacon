Spec R5-BRIEF: shorter Brief in the playoffs, and one Super Bowl edition
Written 2026-12-30. Design only, nothing changed. Line numbers are as of commit d13f8598.
Build this as written. No design choice is left to the builder. No owner question is open.

OWNER DECISIONS THIS IMPLEMENTS (open-owner-decisions.md, items 25 and 26)
- Playoff editions: minimum 1,500 words, and the stored instructions no longer demand a projection report in the playoffs.
- "one": nothing new on February 9, 2027, one Super Bowl edition on February 16, 2027.

PART 1. HOW IT WORKS TODAY

There is no cron for editions. A cloud routine (scripts/brief-desk/prompt.md) runs on Tuesday and again on Wednesday. It calls GET /api/brief-desk/bundle, writes the edition from the bundle's `instructions`, and posts it to POST /api/brief-desk/drafts. Which edition is due is decided by code alone.

- Calendar: lib/brief-desk/cadence.ts:129-215 resolveCadence. Week N opens on Tuesday at 9 AM Eastern (bd_run_weekday 2, bd_run_hour_et 9 in beacon_settings) and closes a week later. Anchor: Sleeper's season_start_date, through seasonWeekOpen in lib/relays/week.ts:87.
- Playoff edition: phase "post" when the closed week is over 18 (cadence.ts:169 and :231). LAST_POST_SEASON_WEEK is 22 (lib/relays/week.ts:33).
- Word limits: WORD_RANGES in lib/brief-desk/validate-draft.ts:125-128, applied at :415-417 as hard errors. "in_season" (3,000 to 5,500) covers phases pre, regular and post.
- Projection report: the validator only asks for the block when the bundle built the dataset (validate-draft.ts:379-400), and a playoff bundle does not build it (lib/brief-desk/game-data.ts:500-502). Only the stored text still demands it.
- Stored instructions: beacon_settings, key bd_brief_instructions, category brief_desk. Read live 2026-12-30: 8,078 characters, md5 fc30d3d3a7a2310f8cad7f1f2fbbd9a5, byte for byte equal to BRIEF_INSTRUCTIONS_SEED in lib/brief-desk/instructions-seed.ts. There is no owner edit to preserve.

Checked dates, season 2026. Sleeper state: season 2026, season_start_date 2026-09-09. Sleeper playoff schedule: rounds on Jan 17, 24, 31 and the Super Bowl on Feb 14, 2027. ESPN agrees on the Super Bowl date. nfl_game_odds holds regular weeks only so far; playoff rows arrive in January.

  Edition closes (Tue 9 AM ET)   Week   Covers                              Phase
  Jan 12                         18     last regular week                   regular
  Jan 19                         19     wild card                           post
  Jan 26                         20     divisional                          post
  Feb 2                          21     conference championships            post
  Feb 9                          22     Feb 2 to 9, no game (the bug)       post
  Feb 16                         none   off-season Feb 1 to 16, no scores   off (the bug)

So the January 12 edition is a regular one and keeps 3,000 words. The first edition the new minimum touches is January 19.

PART 2. THE NEW RULES

R1. Word limits by phase: post is 1,500 to 5,500. pre and regular stay 3,000 to 5,500. off stays 1,200 to 2,500. The key is phase === "post", never a date.
R2. The stored instructions say the same, and drop the projection section and block when the bundle has no projection_report dataset.
R3. Week 22 is the Super Bowl edition. It is one period of two weeks: weekOpen(22) to weekOpen(24). Weeks 1 to 21 are unchanged.
R4. In the window between weekOpen(23) and weekOpen(24) (Feb 9 to 16) the most recent closed period is still week 21. Its edition exists, so the bundle answers due false, "this period already has an edition published", next close Feb 16. That is the skip. If week 21 was rejected or never arrived, the desk may still write week 21 in that window, the same catch-up every week has.
R5. Week 22 stays the current closed period until the first off-season close that is at least 7 days after weekOpen(24). In 2027 that is March 1. A rejected Super Bowl edition can be redrafted until then.
R6. That first off-season period starts exactly at weekOpen(24), so it neither repeats Super Bowl news nor leaves a gap. No February 1 to 16 off-season edition exists any more.
R7. If Sleeper moves its state to the next season right after the Super Bowl, the calendar still finds the season that is ending (coveringSeason below). Without this, an early flip would remove the Super Bowl edition, and the admin override could not rescue it because it compares season labels.
R8. No year or date is hardcoded. Prototype run over seasons 2020 to 2032: weekOpen(22) to weekOpen(24) ended between Feb 10 and Feb 16 every time, always the Tuesday after the Super Bowl for the 18-week seasons. The 2027 season gives an edition on Feb 15, 2028.

The edition:
- Title: Super Bowl Fantasy Football News and Injuries (2026)
- Slug: super-bowl-fantasy-football-news-injuries-2026, required prefix super-bowl-
- The number in both is the season, as in every other edition.
- Label on the page, listing, share image and Discord card: Super Bowl. Chip: Super Bowl, 2026.
- Stored week 22, phase post, cadence weekly. Stats and lines come from playoff round 4: storedWeek("post", 22) is already 4, so lib/nfl-playoff-weeks.ts does not change.
- Covers Feb 2 to Feb 16, 2027: Relays by source_posted_at, card value moves by period start and end. Value mover tables still cover seven days (change_7d), which their notes already say.

PART 3. FILES AND FUNCTIONS TO CHANGE

3.1 lib/relays/week.ts
Add beside LAST_POST_SEASON_WEEK and correct its comment (19 to 21 are the first three rounds; 22 is the Super Bowl and covers two calendar weeks):

    /** The Super Bowl is played two weeks after the conference championships, so week 22 is two calendar weeks long and closes when this window opens. */
    export const POST_SEASON_CLOSE_INDEX = LAST_POST_SEASON_WEEK + 2;

    /** The Thursday after Labor Day. Only its Tuesday matters, and that holds when the league opens on the Wednesday. */
    export function usualSeasonStart(year: number): string {
      const firstWeekday = new Date(Date.UTC(year, 8, 1)).getUTCDay();
      const laborDay = 1 + ((8 - firstWeekday) % 7);
      return `${year}-09-${String(laborDay + 3).padStart(2, "0")}`;
    }

    /**
     * The state of the season an instant falls in. Sleeper may name the next season as soon as the
     * Super Bowl is over; until that season's pre-season opens, the calendar is still the last one's.
     */
    export function coveringSeason<T extends NflStateLike>(state: T, at: number, boundary: WeekBoundary = DEFAULT_WEEK_BOUNDARY): T {
      const own = state.season_start_date ? seasonWeekIndexAt(state.season_start_date, at, boundary) : null;
      const year = Number(state.season);
      if (own === null || own >= 1 - PRE_SEASON_WEEKS || !Number.isInteger(year)) return state;
      return { ...state, season: String(year - 1), season_start_date: usualSeasonStart(year - 1) };
    }

It must return the same object when nothing changes (callers compare by identity).

assignRelayWeek (:147): stay on the existing path except:
- When the state has a start date and the timestamp is valid, compute `const cal = coveringSeason(state, posted, boundary)`. If cal !== state, let m be the week index of `posted` on cal's start date. If m is 1 or more and m < POST_SEASON_CLOSE_INDEX, return { season: cal.season, week: Math.min(m, LAST_POST_SEASON_WEEK), phase: m <= REGULAR_SEASON_WEEKS ? "regular" : "post", preSeasonWeek: null }. Otherwise fall through to today's code, so July and March answers keep their labels.
- Line 172: test n < POST_SEASON_CLOSE_INDEX and return week Math.min(n, LAST_POST_SEASON_WEEK).
Relays posted Feb 9 to 16 then carry week 22 and no longer read as off-season. No stored Relay needs changing.

3.2 lib/brief-desk/cadence.ts
- Header comment: add the two-week Super Bowl period and the first off-season start.
- Add two helpers:
  weekEnd(startDate, settings, week): weekOpen(POST_SEASON_CLOSE_INDEX) for LAST_POST_SEASON_WEEK, else weekOpen(week + 1).
  firstOffSeasonClose(startDate, settings): weekLater = easternAddDaysAt(weekOpen(POST_SEASON_CLOSE_INDEX), 7, settings.runHourEt); c = offSeasonCloses(weekLater, settings); return c.close === weekLater ? weekLater : c.next.
- resolveCadence: keep the null and no-start-date branches as they are. After them set `const cal = coveringSeason(nflState, at, boundaryOf(settings))` and read startDate and season from cal from there on. Then:
  In-season branch (replaces :166-175): `if (n >= 2 && at < firstOffSeasonClose(startDate, settings))`
    closedWeek = n <= LAST_POST_SEASON_WEEK ? n - 1 : n < POST_SEASON_CLOSE_INDEX ? LAST_POST_SEASON_WEEK - 1 : LAST_POST_SEASON_WEEK
    period = weekOpen(closedWeek) to weekEnd(closedWeek), phase as now
    nextClose = n < LAST_POST_SEASON_WEEK ? weekOpen(n + 1) : n < POST_SEASON_CLOSE_INDEX ? weekOpen(POST_SEASON_CLOSE_INDEX) : firstOffSeasonClose
    reason = `week ${closedWeek} closed`, as now
  Pre-season branch: unchanged.
  Off-season branch (:207-214): start is weekOpen(POST_SEASON_CLOSE_INDEX) when close === firstOffSeasonClose, else previous. Season label: cal === nflState && n > 1 ? season : seasonForInstant(at). This keeps today's labels.
- periodForWeek (:221): end is weekEnd(week). Everything else as now.
- periodForOffSeasonClose (:235): resolve cal at the close instant. When cal has a start date and weekOpen(1) <= close < firstOffSeasonClose, return null: that date belongs to a weekly edition. When close === firstOffSeasonClose, start at weekOpen(POST_SEASON_CLOSE_INDEX). Keep the season label as it is.

3.3 lib/brief-desk/bundle.ts
- periodForOverride (:133): add a `now: Date` argument and pass it from buildBundle (:872). For a week override, use `const cal = coveringSeason(state, now.getTime(), { runWeekday: settings.runWeekday, runHourEt: settings.runHourEt })`, return null when override.season !== cal.season, and call periodForWeek(cal, ...). For a period_end override keep today's check against state.season.
- Nothing else. The memo key already holds the period start and end.

3.4 lib/brief-desk/slug.ts
In all three functions, before the general post case, when phase is post and week === LAST_POST_SEASON_WEEK:
- slug `super-bowl-fantasy-football-news-injuries-${season}`
- title `Super Bowl Fantasy Football News and Injuries (${season})`
- required prefix `super-bowl-`
Update the header comment.

3.5 lib/brief-desk/validate-draft.ts
- WORD_RANGES gets a third key: playoffs: [1500, 5500]. Type Record<"in_season" | "playoffs" | "off_season", ...>. Extend the comment: a late round has two games or one, so 3,000 words means padding.
- Length check: range = phase === "post" ? "playoffs" : inSeason ? "in_season" : "off_season"; word = "playoff" | "in-season" | "off-season" in the two existing error sentences. New admin and routine sentences: "word count N is under the playoff minimum of 1500" and "word count N is over the playoff maximum of 5500".
- REQUIRED_IN_SEASON_BLOCKS does not change.

3.6 lib/brief-desk/period.ts and the words a reader sees
Add, using LAST_POST_SEASON_WEEK:

    /** "Week 19" at the start of a label; the last playoff week is the Super Bowl. */
    export function weekTitle(week: number): string   -> "Super Bowl" or `Week ${week}`
    /** "week 19" inside a sentence. */
    export function weekPhrase(week: number): string  -> "the Super Bowl" or `week ${week}`

periodLabel (:47): return weekTitle(week). periodChipLabel follows. That covers the edition page, the listing, the share image and the Discord card.
Use the helpers at these dataset strings, no others:
- games.ts:286 `${weekTitle}, game by game`; :424 `${weekTitle} fantasy lines by game`; :593 `${weekTitle} in numbers`; :434 `No projection is published for ${weekPhrase}.`
- datasets.ts:412 `Top ${position} scorers, ${weekPhrase} (PPR)`; :415 and :458 `${weekTitle} box scores...`; :446 `${weekTitle} lines for the players in this edition`; :961 `, ${weekPhrase}`; :981 `${weekTitle} at a glance`
Every week but 22 must render exactly as today.
- components/brief-desk/blocks/game-cards.tsx:358 and :379 say "over the week", which is wrong for a two-week edition. Change for every edition to:
  "Nobody in this game gained value in the days this edition covers."
  "Nobody in this game lost value in the days this edition covers."
Leave components/brief-desk/relays-covered.tsx:39 alone: ", week 22" there is the Relay's own week.

3.7 Admin wording
- app/api/brief-desk/drafts/route.ts:161 (the ready-for-review email) and app/admin/brief-desk/editions/page.tsx:20: append " (Super Bowl)" when the week is LAST_POST_SEASON_WEEK. Results: "2026, week 22 (Super Bowl)" and "2026 week 22 (Super Bowl)".

3.8 lib/brief-desk/instructions-seed.ts
Make the five text changes in Part 4. The seed must equal the migrated row: 8,776 characters, md5 1206589d394b54d3476c5de030cb0814. Compute the md5 after editing.

Not changed: draft-schema.ts, override.ts, feed-params.ts and the admin Relays page (all allow 1 to 22), nfl-playoff-weeks.ts, game-data.ts, week-results.ts, the odds and stats syncs, scripts/brief-desk/prompt.md, the routine's schedule, database types.

PART 4. THE STORED INSTRUCTIONS AND MIGRATION 0436

Five replacements. Each "before" occurs exactly once in the live text (checked).

A. Item 4c
Before: Name the engine the dataset's source note names.
After: Name the engine the dataset's source note names. No projections are published for the playoffs: when the bundle has no projection_report dataset, leave out this section and its block and do not write about projections.

B. End of item 4, a new line before the line "   A section that only retells a relay is filler and is cut." (three leading spaces, like its neighbors)
Added: The Super Bowl edition (edition.week is 22) covers two weeks: the week with no game and the week of the Super Bowl. Write "the Super Bowl", never "week 22", and head its first section "The Super Bowl in numbers". The figures named change_7d still cover only the last seven days.

C. Item 5
Before: 5. LENGTH. 3,000 to 5,500 words in season, counting the game recaps, and 1,200 to 2,500 off-season.
After: 5. LENGTH. 3,000 to 5,500 words in season, 1,500 to 5,500 in the playoffs (edition.phase is "post"), both counting the game recaps, and 1,200 to 2,500 off-season. A playoff week has few games, so a playoff edition is shorter than the reference edition; do not pad it.

D. Item 8
Before: one projection_report block, one stat_tiles block
After: one projection_report block (only when the bundle has a projection_report dataset), one stat_tiles block

E. Item 11 (it told the run to match the reference edition's length)
Before: its heading style, its recaps and its length.
After: its heading style, its recaps and, outside the playoffs, its length.

File: supabase/migrations/0436_brief_desk_playoff_instructions.sql. Data only. Header comment: what it does, "apply after the code is deployed", and the access matrix line "beacon_settings is unchanged (service role writes only)". The replace chain below was run read-only against the live row and gives exactly the new md5.

    do $migration$
    declare
      old_text text;
      new_text text;
    begin
      select value #>> '{}' into old_text
      from public.beacon_settings where key = 'bd_brief_instructions' for update;

      if md5(old_text) = '1206589d394b54d3476c5de030cb0814' then
        return; -- already applied
      end if;
      if old_text is null or md5(old_text) <> 'fc30d3d3a7a2310f8cad7f1f2fbbd9a5' then
        raise exception 'bd_brief_instructions was edited since 2026-12-30; make these changes by hand in /admin/brief-desk/settings';
      end if;

      new_text := replace(old_text,
        $a$Name the engine the dataset's source note names.$a$,
        $b$Name the engine the dataset's source note names. No projections are published for the playoffs: when the bundle has no projection_report dataset, leave out this section and its block and do not write about projections.$b$);
      new_text := replace(new_text,
        $a$   A section that only retells a relay is filler and is cut.$a$,
        $b$   The Super Bowl edition (edition.week is 22) covers two weeks: the week with no game and the week of the Super Bowl. Write "the Super Bowl", never "week 22", and head its first section "The Super Bowl in numbers". The figures named change_7d still cover only the last seven days.$b$
        || chr(10) || $b$   A section that only retells a relay is filler and is cut.$b$);
      new_text := replace(new_text,
        $a$5. LENGTH. 3,000 to 5,500 words in season, counting the game recaps, and 1,200 to 2,500 off-season.$a$,
        $b$5. LENGTH. 3,000 to 5,500 words in season, 1,500 to 5,500 in the playoffs (edition.phase is "post"), both counting the game recaps, and 1,200 to 2,500 off-season. A playoff week has few games, so a playoff edition is shorter than the reference edition; do not pad it.$b$);
      new_text := replace(new_text,
        $a$one projection_report block, one stat_tiles block$a$,
        $b$one projection_report block (only when the bundle has a projection_report dataset), one stat_tiles block$b$);
      new_text := replace(new_text,
        $a$its heading style, its recaps and its length.$a$,
        $b$its heading style, its recaps and, outside the playoffs, its length.$b$);

      if md5(new_text) <> '1206589d394b54d3476c5de030cb0814' then
        raise exception 'bd_brief_instructions: unexpected result, nothing written';
      end if;
      update public.beacon_settings
      set value = to_jsonb(new_text), updated_at = now()
      where key = 'bd_brief_instructions';
    end
    $migration$;

PART 5. ADMIN AND THE NEW MINIMUM
No new setting. The other word limits are constants in the validator, and this one joins them. The owner sees the figure in the editorial instructions at /admin/brief-desk/settings and sees each edition's word count on the Editions page. Editing the figure in the instructions alone does not change what the validator refuses, which is already true of the other limits. The projection wording stays fully editable there.

PART 6. EDGE CASES
- Rerun on Wednesday, or any day in Feb 9 to 16: not due, week 21 already has an edition.
- Rerun after the Super Bowl edition is in review or published: not due, until March 1.
- Rejected Super Bowl edition: due again with the rejection notes, until March 1.
- Super Bowl edition never published: the March 1 off-season period reaches back to the newest published edition (extendForRolledPeriods), so the news is still covered.
- Admin override season=2026&week=22 before Feb 16: "the override names a period that has not closed". After: the two-week period, even if Sleeper has moved to 2027.
- Override period_end=2027-02-16 or 2027-02-01: names no period.
- Backfilling any earlier week: same window as before. A backfill of a playoff week gets the 1,500 minimum.
- Off-season monthly switch on: the first off-season close is still March 1.
- Sleeper unreachable: no period is declared, as now.
- Sleeper's state with season_type "off" and no season_start_date: today's off-season fallback, unchanged. The field is present today; the February check below covers it.
- Super Bowl stats: the nightly stats sync at 09:00 UTC on Monday Feb 15 should store them. If Sleeper already says "off", the sync skips and the game card would be missing. Part 8 has the check and the command.

PART 7. TESTS TO ADD
Extend the existing files. Use season_start_date 2026-09-09 for the new cases and leave the existing ones as they are.
- lib/brief-desk/cadence.test.ts:
  1. Jan 12 is week 18 regular; Jan 19, Jan 26, Feb 2 are weeks 19, 20, 21, each 7 days.
  2. Feb 2 after the close: nextClose Feb 16. Feb 9 at 9:05 AM and Feb 10: period is week 21 with the same periodEnd as on Feb 2.
  3. Feb 16 at 8:59 AM is week 21. At 9:00 AM it is week 22, phase post, Feb 2 9 AM to Feb 16 9 AM, super-bowl slug, nextClose Mar 1.
  4. Feb 23: still week 22. Mar 2: phase off, Feb 16 to Mar 1. Mar 16: phase off, Mar 1 to Mar 16.
  5. Cases 2 to 4 give the same periodStart, periodEnd, week and phase when the state is { season: "2027", season_type: "off", week: 0, season_start_date: "2027-09-09" }, and the weekly periods carry season "2026".
  6. Season 2027 (start 2027-09-09): Feb 8, 2028 is week 21; Feb 15, 2028 is week 22; Mar 7, 2028 is off, Feb 15 to Mar 1.
  7. periodForWeek 22 is the two-week window. periodForOffSeasonClose: 2027-02-16 is null, 2027-03-01 starts Feb 16.
- lib/relays/week.test.ts: a post on Feb 12, 2027 is week 22 post; Feb 16 at 8:59 AM is week 22; Feb 16 at 9:00 AM is off with week null; the same with the 2027 state; usualSeasonStart for 2024, 2025 and 2027 gives 2024-09-05, 2025-09-04, 2027-09-09; coveringSeason returns the same object in season.
- lib/brief-desk/slug.test.ts: the three week 22 values; week 21 keeps the playoffs pattern; the title is at most 60 characters.
- lib/brief-desk/validate-draft.test.ts: a draft between 1,500 and 3,000 words passes the length check at phase post and fails at phase regular; under 1,500 at phase post gives the playoff sentence; phase pre keeps 3,000.
- lib/brief-desk/edition-metadata.test.ts: periodChipLabel("2026", 22, "post") is "Super Bowl, 2026"; week 21 is "Week 21, 2026".
- lib/brief-desk/playoff-weeks.test.ts: one week 22 bundle case against round 4 rows; card title "Super Bowl, game by game", note "No projection is published for the Super Bowl."
- New lib/brief-desk/instructions-seed.test.ts: seed md5 equals 1206589d394b54d3476c5de030cb0814 and appears in the 0436 file; the file is pure ASCII.
- An override test through buildBundle, following the mocks in failed-reads.test.ts: state season 2027, override 2026 week 22, now Feb 17, 2027, is not refused for its season.
Run: npx vitest run lib/brief-desk lib/relays lib/beacon-brief components/brief-desk

PART 8. DEPLOY ORDER AND CHECKS
1. Deploy the code before Tuesday January 19, 2027, 9 AM Eastern. The owner's target is January 12.
2. DATABASE STEP, after the deploy and before January 19: apply 0436. First run
   select md5(value #>> '{}') from beacon_settings where key = 'bd_brief_instructions';
   Expect fc30d3d3a7a2310f8cad7f1f2fbbd9a5. One row changes. Afterwards expect 1206589d394b54d3476c5de030cb0814. Applied before the code, a short playoff edition would be refused by the old minimum. Regular editions are not affected either way. No types to regenerate.
3. No dashboard step. The routine and its schedule stay as they are.
4. January 19: confirm the week 19 edition arrives with game cards and no projection section.
5. Monday, February 15, 2027, after 09:00 UTC:
   select count(*) from player_stats where season = 2026 and season_type = 'post' and week = 4;
   Expect about 150 (151 for 2024, 152 for 2025). If it is 0, run
   npm run sync:stats -- --season 2026 --season-type post --week 4
   before Tuesday 9 AM Eastern. Also confirm nfl_game_odds has a season 2026 post week 4 row. Running that sync again about a week later picks up late corrections, which the handoff already lists.

PART 9. WHAT A REVIEWER SHOULD VERIFY
- Walk Jan 12 to Mar 16, 2027 through resolveCadence with both Sleeper states. Periods must touch with no gap and no overlap, and Feb 9 must offer nothing new.
- Relay weeks and edition periods agree on every boundary, including Feb 9 and Feb 16.
- Every period from September to Feb 2 is identical to the old code, and so are the July, August and May cases in the existing tests.
- Off-season season labels did not change.
- The seed, the migration result and the md5 values agree. Line endings in the .sql file do not matter, because the one line break is chr(10).
- No year, date or month is hardcoded outside tests, apart from September in usualSeasonStart.
- Weeks 1 to 21 render the same strings as before, apart from the two game card sentences.
- No guard test was edited, and no other prompt or setting row was touched.

OWNER QUESTION
None. Two choices made here for the owner's information: the name "Super Bowl Fantasy Football News and Injuries (2026)", and the 5,500 word maximum staying as it is in the playoffs.
