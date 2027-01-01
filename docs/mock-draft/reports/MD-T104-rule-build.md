# MD-T104 rule change: High risk level (plan 21.3 item 10, choice A)

## Changed

- lib/injury-history/levels.ts: level 3 is missed time in all three seasons, or
  missed time in at least two seasons with highRiskGames or more games in total.
  Default total is 16 (was 12). Header and field comments updated.
- lib/injury-history/levels.test.ts: the 12 and 11 total test is replaced by
  tests for one long absence (17, and 17 plus 1), 16 against 15 in two seasons,
  three seasons with 6, and the default of 16. The existing cap tests are
  unchanged and pass. Three new tests failed before the change. The 6 game test
  already passed, since that part of the rule did not change.
- lib/mock-draft/settings-rules.ts: help line for the high risk number now reads
  "This many games missed in total, with missed time in at least two of the last
  three seasons. Missed time in all three counts whatever the total." The default
  comes from levels.ts.
- No change needed in build.ts (does not restate the rule), injury-words.ts,
  injury-section.tsx or app/admin/mock-draft (none states the old rule).

## Decision where the brief was silent

"At least two seasons" is fixed at 2. It does not follow the admin setting for
Repeat injuries. So an admin who sets that to 1 still cannot make one long
absence High risk.

## Database

mock_draft_settings, row global, injury.highRiskGames: before 12, after 16. One
update of that key only. repeatSeasons 2 and minGamesPerSeason 2 unchanged.

## Dry run (nothing written)

- All players: 3,644. None 3,070, level 2 314, level 3 260, limited history 1,332.
- Ranked players (697): 102 Repeat injuries, 71 High risk. Matches the reviewer.
- Christian McCaffrey: no history level. De'Von Achane: no history level.
- Rashee Rice: level 3 (13 in 2024, 3 in 2025, 2 in 2026).
- Mike Evans: level 3 (3 in 2024, 9 in 2025, 4 in 2026).

Games missed are listed as 2024, 2025, 2026.

Level 2, first twenty: Ja'Tavion Sanders (1, 4, 10), Jaxson Dart (2025 2, 2026
13), Malik Nabers (2, 13, 0), Ben Skowronek (7, 0, 8), Luke McCaffrey (0, 8, 7),
Matt Prater (13, 2), Anthony Richardson Sr. (4, 11, 0), Carson Wentz (0, 10, 4),
Tyquan Thornton (0, 3, 11), Lamar Jackson (0, 4, 10), Puka Nacua (5, 1, 7),
Xavier Legette (1, 2, 10), Jaylin Lane (2025 2, 2026 11), Michael Penix Jr.
(0, 8, 5), Elijah Arroyo (2025 4, 2026 9), Rashid Shaheed (11, 0, 2), Taysom
Hill (9, 4), Roschon Johnson (2, 10, 1), Dontayvion Wicks (0, 3, 9), Tyler
Goodson (0, 6, 6).

Level 3, first twenty: Jonathon Brooks (14, 17, 9), Brevin Jordan (15, 17, 7),
Erick All Jr. (8, 17, 9), Deshaun Watson (10, 17, 5), MarShawn Lloyd (10, 17, 4),
Trey Benson (3, 13, 15), Kurtis Rourke (2025 17, 2026 13), James Conner (1, 14,
15), Ricky Pearsall (6, 8, 15), Ty Chandler (0, 14, 15), Tip Reiman (0, 13, 15),
Bub Means (9, 17, 2), Case Keenum (2024 17, 2026 10), J.J. McCarthy (17, 7, 3),
Christian Kirk (9, 4, 14), Tank Dell (3, 17, 7), Isiah Pacheco (10, 3, 13),
Jalen McMillan (3, 13, 9), Aidan O'Connell (5, 10, 9), Luke Musgrave (9, 0, 15).

## Checks

- npx tsc --noEmit -p . clean.
- npx eslint --max-warnings 0 on the three changed files: clean.
- npx vitest run lib/injury-history, settings-store, settings-rules,
  injury-words, components/mock-draft/injury and app/admin/mock-draft: 9 files,
  235 passed.

## For the lead

- supabase/migrations/0456_mock_draft_settings.sql line 52 still seeds
  highRiskGames 12, so a fresh database would get the old total. Outside my
  files. Change it to 16 there, or in a later migration.
- The real build was not run. Saved levels follow the new rule after the next
  build.
