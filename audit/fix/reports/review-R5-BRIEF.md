Review R5-BRIEF: shorter Brief in the playoffs, and one Super Bowl edition
Reviewed 2026-12-30. No source file edited, no SQL that writes.

VERDICT: approve with fixes. 0 high, 2 medium, 2 low.
With the state Sleeper returns today, both owner decisions work as asked. Finding 1 should be fixed before February 2027. Finding 2 is older than this piece. Finding 3 is a one-line copy fix that shows in the Super Bowl edition.

FINDINGS

1. MEDIUM. lib/brief-desk/cadence.ts:159-173 and lib/relays/week.ts:154-159. The early season change is only handled when Sleeper also sends a new season_start_date.
   coveringSeason returns the state unchanged when season_start_date is missing, and resolveCadence takes the "no calendar" branch before calling it.
   Failure case (run through the real code): state { season: "2027", season_type: "off", season_start_date: null } on February 16, 2027 gives phase off, February 1 to 16, slug offseason-fantasy-football-news-2027-02-16. No Super Bowl edition is offered. That is the bug the owner decision removes, and it happens silently. The same result comes from { season: "2026", season_type: "off", season_start_date: null }. The week override returns nothing either (periodForWeek needs a start date), and Relays posted then are filed as off-season.
   Second form: { season: "2027", season_start_date: "2026-09-09" } (label moved, date not yet) gives slug super-bowl-fantasy-football-news-injuries-2027 and season 2027, so stats would be read from the wrong season.
   The spec (Part 6) accepts the null case and says "the February check below covers it", but Part 8 has no such check. Whether Sleeper ever sends either form is not known; today it sends 2026 and 2026-09-09.
   Fix: before the null branch, when season_type is "off", season is a year and the start date is missing, use usualSeasonStart(season) as the calendar, then coveringSeason. When the date's year differs from season, take the season from the date. Do the same in the week override and assignRelayWeek. Add tests for both forms. At the least, add "read Sleeper's state on February 15 and 16" to the later checks.

2. MEDIUM, older than this piece. lib/brief-desk/cadence.ts:250 with lib/brief-desk/bundle.ts:156. The off-season label follows Sleeper's season, and the "already has an edition" check filters on that label.
   Failure case: the March 1, 2027 edition is published as season 2026. Sleeper moves to 2027 on March 5. On Tuesday March 9 the same period (February 16 to March 1) resolves as season 2027, loadPeriodEditions finds nothing, and a second edition for the same dates is drafted. The slug does not stop it, because the first one took the title the owner picked. The owner would still have to approve it.
   The spec chose to keep today's labels, so the builder followed it. The first off-season period is new and falls in the weeks when the change is likely.
   Fix: drop the season filter in loadPeriodEditions and match on period_end alone (each close is a unique instant). Labels and slugs stay as they are.

3. LOW, visitor-facing. lib/brief-desk/datasets.ts:779. The injury timeline footnote prints "counted from week 22" in the Super Bowl edition. This one is reachable: the block is required in season and prints its footnote (injury-timeline.tsx:281). The stored instructions tell the writer never to say "week 22".
   Fix: `${weekPhrase(currentWeek)}`, giving "counted from the Super Bowl". Other weeks are unchanged.

4. LOW, tests. No test covers finding 1, finding 2 or the footnote in finding 3. instructions-seed.test.ts proves the seed equals the md5 but not that the SQL produces it. I checked that by hand (below), so no change is needed there unless the SQL is edited.

THE OTHER "WEEK N" FOOTNOTES
- games.ts:574 and :599 (bench figures): not reachable for week 22. The highest graded week stored for 2025 and 2026 is 18.
- games.ts:434 (projected branch) and :697 (projection report title): not reachable while no playoff projection is stored. The 2024 and 2025 projections stop at week 18.
- relays-covered.tsx:39 and the Relay badge "Out, Week 22": the Relay's own week number, consistent with weeks 19 to 21. Relays from February 9 to 16 now show it where they showed none before. Correct, but the page calls the same week "Super Bowl" elsewhere.
Changing the unreachable ones to weekPhrase in the same edit is optional.

THE CALENDAR, RUN THROUGH resolveCadence
Stored settings: Tuesday, 9 AM Eastern, monthly off. Sleeper's live start date: 2026-09-09. Run at 9:05 AM each Tuesday. Words are minimum to maximum.
- 2026-12-29: week 16, Dec 22 to Dec 29, regular, 3,000 to 5,500, "Week 16 Fantasy Football News and Injuries (2026)", week-16-fantasy-football-news-injuries-2026
- 2027-01-05: week 17, Dec 29 to Jan 5, regular, 3,000 to 5,500, same pattern with 17
- 2027-01-12: week 18, Jan 5 to Jan 12, regular, 3,000 to 5,500, same pattern with 18
- 2027-01-19: week 19, Jan 12 to Jan 19, playoffs, 1,500 to 5,500, "Playoffs Week 19 Fantasy Football News and Injuries (2026)", playoffs-week-19-fantasy-football-news-injuries-2026
- 2027-01-26: week 20, Jan 19 to Jan 26, playoffs, 1,500 to 5,500, same pattern with 20
- 2027-02-02: week 21, Jan 26 to Feb 2, playoffs, 1,500 to 5,500, same pattern with 21, next close Feb 16
- 2027-02-09: still week 21 with the same period end, so "already has an edition" and nothing new
- 2027-02-16: week 22, Feb 2 to Feb 16, playoffs, 1,500 to 5,500, "Super Bowl Fantasy Football News and Injuries (2026)", super-bowl-fantasy-football-news-injuries-2026, next close Mar 1
- 2027-02-23: still week 22, nothing new
- 2027-03-02: off-season, Feb 16 to Mar 1, 1,200 to 2,500, provisional slug offseason-fantasy-football-news-2027-03-01
- 2027-03-09: same period as March 2, nothing new
Season 2027: Jan 11, 2028 is week 18; Jan 18, Jan 25 and Feb 1 are weeks 19 to 21; Feb 8 offers nothing new; Feb 15 is the Super Bowl edition (Feb 1 to Feb 15, slug ending 2027); Mar 7 is off-season, Feb 15 to Mar 1.
Hour by hour from January to July for seasons 2020 to 2026, with Sleeper on the ending season and on the next one (with a start date): no gap and no overlap. The spec's calendar is right.

CONFIRMED
- Live data: nfl_game_odds holds 16 regular games each for weeks 17 and 18 and no playoff rows yet, so the playoff dates come from the spec. Super Bowl stats are stored as round 4 (151 rows for 2024, 152 for 2025), which week 22 reads. The odds sync asks ESPN for weeks 4 and 5 and drops the Pro Bowl.
- week.ts callers: assignRelayWeek is called only by lib/relays/write.ts:466 and scripts/backfill-relays.ts:357. seasonWeekOpen and seasonWeekIndexAt are unchanged. For a live post in weeks 1 to 21 coveringSeason returns the same object and the old path runs. One side effect: a backfilled post from a past season now gets that season's real week where it got "off-season" before. That is more correct, and no live path does it.
- Reruns: an edition in review or published blocks a second one. A rejected week 22 can be redrafted until March 1. A week 22 override before February 16 is refused as not closed. An override for a past week keeps its old window, and still works after Sleeper changes season when the start date is present.
- A week 21 draft already in review or published blocks February 9. If week 21 was rejected or never arrived, February 9 may still produce week 21, never a new period.
- Addresses: the 16 stored editions (weeks 1 to 16) keep their slugs and titles, which are stored and not recomputed. No article slug starts with super-bowl or playoffs. The season in the slug keeps later years apart, and the validator refuses a taken slug.
- Migration 0436: live md5 is fc30d3d3a7a2310f8cad7f1f2fbbd9a5 (8,078 characters), which is what the guard expects. The five replacements run read-only on the live row give 1206589d394b54d3476c5de030cb0814 (8,776 characters), equal to the seed by its test. An edited or missing row raises an error and writes nothing. A second run returns early. Only bd_brief_instructions is written.
- I read the whole prompt with the replacements in place. No sentence still demands a projection report or 3,000 words in the playoffs. Items 4c, 5, 8 and 11 agree. "The model projects 11.2 points next week" in item 3 is only an example of naming a figure. scripts/brief-desk/prompt.md says nothing about length or projections.
- Release order is safe either way for January 12: that edition is phase regular and its limits and blocks do not change. Applying 0436 before the code matters only from January 19, when the old validator would refuse a short edition.
- Nothing new in the prompt is hardcoded outside the seed, and the live run reads the stored row strictly.
- Word limits are enforced in validateDraft, which the drafts route runs. No admin page states a minimum outside the stored instructions, which are true for both phases after 0436.
- The new sentences are plain ASCII, American English and free of the banned phrasing. The two game card sentences are true for one-week and two-week editions, since card moves use the period's start and end.
- No toLocale call or unzoned date format was added.
- Tests were only added to; none was weakened and no guard test is in this piece. npx vitest run lib/brief-desk lib/relays components/brief-desk: 28 files, 703 passed, 1 todo. tsc is clean and eslint on the piece's files is clean.

COULD NOT CHECK
- What Sleeper will really send after the Super Bowl (finding 1).
- Whether Super Bowl stats arrive on their own. The 09:00 UTC stats job skips when Sleeper says "off". The builder's February 15 check and command cover this, and the draft would carry a "no box score" warning.
- The migration as a real write, and a real playoff bundle, since no 2026 playoff rows exist yet.
- The playoff kickoff dates against ESPN or Sleeper; I relied on the spec for them.
