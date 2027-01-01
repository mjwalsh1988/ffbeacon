# MD-T104 build report: past injury history

Not run for real. player_injury_reports is empty until the lead runs the
backfill after review. Until then the build counts 2026 only, as today.

## Run order for the lead

1. npx tsx --env-file=.env.local scripts/backfill-player-injury-reports.ts
2. npm run build:injury-history

package.json was not in my files, so the backfill has no npm alias.

## Facts

Verified:

- License: LICENSE.md in nflverse/nflverse-data is Creative Commons Attribution
  4.0 International. The repository gives no attribution wording of its own. The
  license asks for the creator, the license name with its link, and a note that
  the data was changed.
- Files, all four downloaded, CSV:
  - .../releases/download/injuries/injuries_2024.csv (6,215 rows) and _2025.csv
    (6,068)
  - .../releases/download/weekly_rosters/roster_weekly_2024.csv (46,579) and
    _2025.csv (46,849)
- Report columns: season, game_type, team, week, gsis_id, position, names,
  report and practice injuries, report_status, practice_status. 2024 also has
  date_modified, 2025 has season_type.
- Roster columns used: gsis_id, sleeper_id, week, game_type, birth_date, status,
  status_description_abbr. 17 weeks per team, so bye weeks have no row.
- Published key to the short statuses (nflreadr dictionary_roster_status): RES
  reserve list, PUP unable to perform, SUS suspended, DEV practice squad, CUT,
  EXE exempt, INA inactive, RET retired.

NOT verified: there is no published key to the numbered codes (R01, R04 and so
on). nflreadr describes the column only as "A code corresponding to a particular
NFL status". The meanings below are read from the players who carry each code:

| Code (with status RES) | Read as | Evidence | Counts |
| --- | --- | --- | --- |
| R01 | injured reserve | 8,355 weeks; McCaffrey 2024, Burrow 2025 | yes |
| R48 | designated to return | Burrow 2025 weeks 11 and 12, after R01 | yes |
| R04 | unable to perform | Chubb and Hockenson early 2024 | yes |
| R05 | non-football injury | Pearsall, Brooks, Hines 2024, Mixon 2025 | yes |
| R27 | non-football illness | reports say Illness; Edwards-Helaire, Lloyd | no |
| R47, R49 | designated to return from R27 | Barmore, Edwards-Helaire | no |
| R40 | suspended | Rice 2025, Jameson Williams 2024 | no |
| R33 | suspended by club | Diontae Johnson, De'Vondre Campbell 2024 | no |
| R03 | did not report | Haason Reddick 2024 | no |
| R06 | left team | Okorafor 2024, Aiyuk 2025 | no |
| R02 | retired (status RET) | Kelce, Donald 2024 | no |
| any other | other reserve | too few to read | no |

A code counts only while the status is RES. A released or activated player keeps
the old code for a week (CUT with R01, ACT with R48).

## Decisions where the brief was silent

- Out on the weekly report counts, except when every reason given starts "Not
  injury related" (34 rows with only such a reason). Out through illness counts,
  because our 2026 Out status cannot tell illness apart either.
- R27, R47 and R49 do not count unless the player is also listed Out. That
  leaves out 103 player weeks, 14 players, 15 weeks at QB, RB, WR or TE. To
  count them, add the two names to INJURY_RESERVE in weekly-reports.ts and run
  both scripts again.
- The table has a row for every report entry and every reserve week, so
  suspensions have a row with the flag false. A changed rule never leaves an
  old row behind.
- The table has no row for a healthy week. The build adds a healthy week for
  each game played, so a healthy regular is not called "Limited history".
- Our own 2024 and 2025 statuses are never read. A snapshot season of our own no
  longer takes a place in the window.
- A link is passed over when the name and birth date are both different. It
  caught one wrong id upstream: Sam Hartman linked to Richard Gouraige in
  history_players. That row is still wrong there (Long Shot data, not touched).

## Match rate

- Ranked now at QB, RB, WR or TE: 611 players. 518 are in the files. The other
  93 are all 2026 rookies.
- Skill players with a report entry or reserve week: 457 of 458 in 2024 (Wayne
  Ruby has no match, 0 weeks missed), 493 of 493 in 2025.
- All skill players on any weekly roster: 24 of 996 have no match in 2024 and 45
  of 972 in 2025. None is ranked. They are:
  - 2024: Scotty Washington, E.J. Perry, Samson Nacua, Rod Williams, Cephus
    Johnson III, Jarveon Howard, Hayden Hatten, TaMerik Williams, Dimitri
    Stanley, Isaac Rex, Gavin Hardison, Wayne Ruby, Dylan Leonard, Xavier White,
    Jaxon Janke, Luke Benson, Sam Hartman, Jacob Warren, Devron Harper, Hamze
    El-Zayat, Markese Stepp, Devin Carter, Kairee Robinson, Devon Garrison
  - 2025: Scotty Washington, Pokey Wilson, Gunnar Oakes, Jarveon Howard, Sam
    Hartman, Ajou Ajou, Tyler Neville, Mac Dalena, Elijah Young, Jahmal Banks,
    Kayron Lynch-Adams, A.J. Henning, Cam Camper, John Copenhaver, Darius
    Lassiter, Tyler Kahmann, Landon Parker, Blayne Taylor, Jamoi Mayes, Rashod
    Owens, Payton Thorne, Oscar Cardenas, Dymere Miller, Daniel Jackson, Garrett
    Greene, Jordan Bly, Jerjuan Newton, Jermaine Terry, Robert Lewis, Micah
    Bernard, Moochie Dixon, Taylor Elgersma, Ketron Jackson Jr., Key'Shawn Smith,
    Kisean Johnson, T.J. Sheffield, Nate McCollum, Mitch Van Vooren, Ife Adeyi,
    Nay'Quan Wright, Shane Watts, Roderick Daniels Jr., Phil Lutz, Ernie Koy,
    Layne Pryor

## Backfill dry run

    2024: 10462 of 10656 player weeks matched to a player, 5668 of them missed through injury.
      players 1583 of 1609, QB, RB, WR and TE 457 of 458.
      no match: Wayne Ruby, WR, 0 weeks missed
    2025: 10633 of 10772 player weeks matched to a player, 6256 of them missed through injury.
      players 1592 of 1611, QB, RB, WR and TE 493 of 493.
    Spot checks (weeks listed as missed through injury, played or not):
      Christian McCaffrey. 2024: 12 (2, 3, 4, 5, 6, 7, 8, 14, 15, 16, 17, 18). 2025: 0 (none)
      Nick Chubb. 2024: 9 (1, 2, 3, 4, 5, 6, 16, 17, 18). 2025: 0 (none)
      Dak Prescott. 2024: 9 (10, 11, 12, 13, 14, 15, 16, 17, 18). 2025: 0 (none)
      Joe Burrow. 2024: 0 (none). 2025: 9 (3, 4, 5, 6, 7, 8, 9, 11, 12)
      Malik Nabers. 2024: 2 (5, 6). 2025: 13 (5, 6, 7, 8, 9, 10, 11, 12, 13, 15, 16, 17, 18)
      Jonathon Brooks. 2024: 13 (1, 2, 3, 4, 5, 6, 7, 8, 9, 15, 16, 17, 18). 2025: 17 (1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 15, 16, 17, 18)
      T.J. Hockenson. 2024: 7 (1, 2, 3, 4, 5, 7, 8). 2025: 2 (17, 18)
      Stefon Diggs. 2024: 9 (9, 10, 11, 12, 13, 15, 16, 17, 18). 2025: 0 (none)
      Rashee Rice. 2024: 13 (5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18). 2025: 3 (16, 17, 18)
      Kirk Cousins. 2024: 0 (none). 2025: 0 (none)
    Dry run, nothing written. 21095 rows would be upserted.

The metadata is about 23 MB in total. Rice's six suspended weeks in 2025 are not
counted.

## Build dry run, 2024 and 2025 read from the files

    2026: 1286 players with a status, 1134 changed during the season, 5783 games missed.
    2025: 947 players with a status, 690 changed during the season, 6256 games missed.
    2024: 886 players with a status, 651 changed during the season, 5664 games missed.
    Dry run, nothing written. 3644 players, 7273 season rows, 0 old summaries cleared.
      history level: none 2976, level 2 172, level 3 496. Limited history: 1332.

2026 is unchanged from the MD-T100 fix report (5,783). In 2024, 4 weeks fell away
because the player played that week.

Of the 697 players a value source ranks now, 63 (9 percent) reach level 2 and 116
(17 percent) reach level 3. The run took 35 seconds from this machine,
file downloads included.

Level 2, twenty of 63 (games missed 2024, 2025, 2026; a dash is no data):

- Dontayvion Wicks 0, 2, 9. Kendrick Bourne 4, 0, 7. J.K. Dobbins 4, 7, 0. Cade
  Stover 2, 8, 1. Jonathan Mingo 0, 7, 4. Cam Skattebo -, 9, 2. George Holani 0,
  6, 5. Taysom Hill 7, 4, -. Tucker Kraft 0, 9, 2. Darren Waller -, 8, 3. Grant
  Calcaterra 0, 2, 8. Brandin Cooks 7, 0, 3. T.J. Hockenson 7, 2, 1. Jordan
  Mason 5, 1, 4. David Montgomery 3, 0, 7. Tyler Goodson 0, 3, 6. Justice Hill
  2, 7, 0. Mecole Hardman 5, 4, 0. Tutu Atwell 0, 6, 3. Cedric Tillman 5, 4, 0.

Level 3, twenty of 116:

- Brevin Jordan 15, 17, 7. Jonathon Brooks 13, 17, 9. Erick All 8, 17, 9. Deshaun
  Watson 10, 17, 5. Kurtis Rourke -, 17, 13. James Conner 1, 14, 15. MarShawn
  Lloyd 9, 17, 4. Trey Benson 2, 13, 15. Ty Chandler 0, 14, 15. Tip Reiman 0, 13,
  15. Ricky Pearsall 6, 7, 15. Bub Means 9, 17, 2. Case Keenum 17, -, 10.
  Christian Kirk 9, 4, 14. Tank Dell 3, 17, 7. Isiah Pacheco 10, 3, 13. J.J.
  McCarthy 17, 5, 3. Luke Musgrave 9, 0, 15. Jelani Woods 17, 1, 5. Jalen
  McMillan 1, 13, 9.

One season can be enough for level 3: 12 or more missed games in one year, with
two seasons of data, passes the 12-game threshold (Jelani Woods 17, 1, 5). That is the rule as approved, not changed here.

## Credit line

app/terms/page.tsx section 7, beside the weather credit, which already meets the
same license: "Injury reports and roster status for the 2024 and 2025 seasons
come from nflverse, licensed under CC BY 4.0. We changed the data by counting the
games each player missed to injury." nflverse and CC BY 4.0 are links. The
page's Effective date was not changed. Not seen in a browser.

For the lead: app/editorial-policy/page.tsx line 218 names nflverse for
historical rosters in the games. It is still true but does not mention injuries.
I left it, because the brief allows one location.

## Migration

0470_player_injury_reports applied. In pg_policies:
player_injury_reports_select_public (SELECT, anon and authenticated) and
player_injury_reports_service_role_all (ALL, service_role). RLS is on. anon and
authenticated have select and no insert, update or delete grant. These are
catalog checks; no live anon request was made.

## Files

- supabase/migrations/0470_player_injury_reports.sql (new)
- lib/injury-history/weekly-reports.ts, report-files.ts, backfill-reports.ts (new)
- lib/injury-history/weekly-reports.test.ts, backfill-reports.test.ts (new)
- lib/injury-history/build.ts, build.test.ts
- scripts/backfill-player-injury-reports.ts (new)
- scripts/build-player-injury-history.ts
- app/terms/page.tsx
- lib/database.types.ts (regenerated)

Three existing build tests used 2024 and 2025 as seasons of our own statuses.
They now use 2026 to 2028, with the same expectations.

## Checks

- npx tsc --noEmit -p . clean.
- npx eslint --max-warnings 0 on every file above except the generated types and
  the SQL: clean.
- npx vitest run lib/injury-history, the cron route test and both named guard
  files: 142 passed. The other tests that scan migrations, scripts or table
  names, with lib/injury-history again: 808 passed.

## Unverified

- The real backfill and the real build with these seasons.
- The numbered codes, as said above.
- The cron path with three counted seasons.

## Waiting for the owner

No SQL.
