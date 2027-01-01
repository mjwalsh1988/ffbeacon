# MD-T104 review: past injury history

Do not run the real backfill before H1 is fixed. No code was changed by this
review, and nothing was written to the database.

## Findings

### H1 (high) Game-day inactives are missed in 2024 and 2025 but counted in 2026

lib/injury-history/weekly-reports.ts, isMissedThroughInjury (line 83).

A player listed Questionable or Doubtful on Friday and made inactive on game day
keeps "Questionable" in the report file. Our own 2026 statuses change to Out for
the same player. Measured by running the 2024 and 2025 rule over the 2026 files,
QB, RB, WR and TE, weeks 1 to 15, not played:

- Questionable and inactive: 80 of 82 weeks are "Out" in our own statuses.
- Doubtful and inactive: 20 of 21 are "Out".

So one table would count the same absence in 2026 and not in the years before. It
drops 196 skill player weeks in 2024 (1,508 counted) and 130 in 2025 (1,881).

Failure case: Tee Higgins missed 5 games in 2024. The card would say 0, and he
would read as 0, 2, 2. Also wrong: Kenneth Walker 2024 (2, should be 6), Kyler
Murray 2025 (9, should be 12), A.J. Brown 2024 (1, should be 4), George Kittle and
Christian Watson (no flag at all).

Fix: also count a week when the report status is Questionable or Doubtful, the
roster status is INA, and the reason is not "Not injury related". The build
already removes a week the player played. This does not break the plan's "Questionable
does not count": the player was ruled out in the end. Add tests for inactive,
active and personal reason. Update the header comment.

### M1 (medium) The approved rule calls one long absence High risk

lib/injury-history/levels.ts line 155. See "Thresholds" below. This changes the
approved rule, so the owner decides.

### M2 (medium) parseInjuryThresholds has no upper limits

lib/injury-history/levels.ts line 180. The admin form limits the three values
(lib/mock-draft/settings-rules.ts lines 95 to 97) but the reader does not. A
settings row holding minGamesPerSeason 100 or repeatSeasons 3 is used as it is:
no season ever counts, or level 2 can never be reached. Fix: the default applies
above 18 for minGamesPerSeason, above 2 for repeatSeasons and above 54 for
highRiskGames. Test each limit and one above it.

### L1 (low) RES with code A01 is an injured reserve placement

weekly-reports.ts, RESERVE_CODES. 17 weeks in 2024 and 14 in 2025. It is the week
a player goes on injured reserve, before the code catches up: 29 of the 31 have R01
the week after. All 8 rows we can match in 2026 are IR in our statuses, and
NFL.com lists Kenneth Walker (2024), Tyus Bowser, Taven Bryan and Justice Hill as
Reserve/Injured. 26 already count through an Out report. Fix: map A01 to
injured_reserve (only reached when the status is RES). The other five gain one week
(Remigio, Cornelius, Josh Butler, Cam Sims, Akayleb Evans; Evans was inactive, not on
reserve, the week after).

### L2 (low) A personal absence worded differently counts as an injury

weekly-reports.ts line 79. The test wants the text "Not injury related". One row
reads only "personal matter" (Devin White, 2024 week 4). Fix: match
/^(not injury related|personal)/i.

### L3 (low) A half-finished backfill is read as a full season

backfill-reports.ts line 173. If batch 20 of 43 fails, the nightly job reads
whatever is there: every 2024 row and part of 2025, or part of 2024. Players in the missing
part show 0 games missed. Fix: none in code needed. In the run order, say that a
failed backfill is run again at once, and that the build is not run until it
prints "Done".

### L4 (low) The editorial policy names nflverse for rosters only

app/editorial-policy/page.tsx line 218. A reader looking for the source of the
injury table finds only "Historical rosters in the games". Fix, after that
sentence's first clause: "Historical rosters in the games, and the 2024 and 2025
injury history on player cards, come from the nflverse data releases".

### L5 (low) Suspended weeks in 2026 can count, outside this task

Not a fault of MD-T104, and 2026 is not to be changed here. The roster file has
Puka Nacua suspended (R40) for 3 weeks of 2026, while our own status says IR. He
gets 7 games missed in 2026. If the roster file is right, it is 4. No other
skill player is affected. Under the approved rule this alone makes him
High risk (13 games). Under the rule recommended below he is level 2 either way.

## 1. The reserve codes

No published key exists. The nflreadr dictionaries describe only the short
statuses (RES, PUP, SUS and so on). Three independent checks were made instead:

- NFL.com's reserve list pages, July to December of both years, matched by name
  (some rows appear twice). Every row marked "Reserve/Injured" that is on a
  reserve list in the files is R01 (442) or A01 (8). "Suspended By Commissioner"
  is R40 (8 rows; 2 rows for Sam Williams show R01 later). "Retired" is R02
  (12 of 12).
- The 2026 files against our own weekly statuses, every position.
- Well known cases read from the files.

| Code | Read as | 2026 check | Confidence |
| --- | --- | --- | --- |
| R01 | injured reserve | 2,538 IR, 7 Questionable, 1 Out | confirmed |
| R48 | injured reserve, designated for return | 346 of 346 IR | confirmed |
| R04 | unable to perform | 198 of 198 PUP | confirmed |
| R05 | non-football injury | 38 of 38 PUP | good |
| R40 | suspended | 20 Sus, 3 IR (Nacua) | confirmed |
| R33 | suspended by club | 3 of 3 Sus | good |
| R02 | retired | not in 2026 rows | confirmed by NFL.com |
| R49 | illness, designated for return | 14 PUP, one player | unsure |
| R27, R47 | illness | nothing to compare | known names only |

No counted code needs to be dropped. R49 is not counted, and that is the safe side:
8 weeks in 2024 and none in 2025.

Not turned into injuries, checked by name: suspended (Rice weeks 1 to 6 of 2025,
Jameson Williams 2024, Addison, Metcalf, Chase, Garoppolo, Derwin James, Doubs by
his club), commissioner exempt (Zay Jones, Judkins), illness list (Barmore,
Mayer, Edwards-Helaire), released with an old R01 code (Valdes-Scantling), practice
squad, retired (Donald), holdout (Reddick). R48 is not only the return window:
Matt Milano has it from week 1 of 2024. The code comment is still true.

## 2. Thresholds

### Why 116 and not 32

The earlier estimate covered only players projected to score in week 16. The
builder counted all 697 ranked players. On the projected group the current code
gives 40 at level 2 and 31 at level 3, which matches 37 and 32. Of the 116, 85
have no week 16 projection and 62 have a current injury status. There is no
counting error in the 116 beyond H1.

With H1 fixed, the approved rule gives 78 at level 2 and 122 at level 3 (18
percent). Of those 122, 27 missed time in only one season. Examples: McCaffrey
13, 0, 0. Achane 0, 1, 12. Braelon Allen 0, 13, 0. Tyreek Hill 0, 13. Najee
Harris 0, 14, 1.

### The builder's names

- Level 3, twenty: all belong except two. Jelani Woods (17, 1, 5) and J.J.
  McCarthy (17, 5, 3) lean on one lost year, but both missed time again after it,
  so High risk is fair. The list looks right because it is sorted by most games
  missed. The wrong ones are lower down, and better known: McCaffrey, Achane,
  Braelon Allen.
- Level 2, twenty: all are fair. Kraft and Skattebo are one long absence plus two
  games, which is what "Repeat injuries" says. The weakest are players who only
  just qualify, such as Chuba Hubbard (2, 2, 0).

### Recommendation

Level 3 when either is true:

- missed time in all three seasons, or
- missed time in at least two seasons and 16 or more games in total.

Level 2 is unchanged: missed time in two of three seasons. Settings: games that
make a season count 2, seasons for level 2 is 2, total for level 3 is 16 (now 12).

Counts below include the H1 fix, 697 ranked players, then the 200 best ranked:

| Rule | Level 2 | Level 3 | Top 200, level 2 | Top 200, level 3 |
| --- | --- | --- | --- | --- |
| Approved (12) | 78 | 122 | 32 | 27 |
| Two seasons and 12 | 78 | 95 | 32 | 22 |
| Two seasons and 16 (recommended) | 102 | 71 | 40 | 14 |
| Approved rule, 18, no code change | 111 | 62 | 44 | 10 |
| 3 games a season, two seasons and 16 | 50 | 58 | 17 | 12 |

Without the H1 fix the recommended rule gives 86 and 60.

- High risk (games missed 2024, 2025, 2026): Rashee Rice 13, 3, 2. Mike Evans 3, 9, 4.
  Davante Adams 3, 3, 9. Tee Higgins 5, 2, 2. A.J. Brown 4, 1, 11. Terry McLaurin 0, 7,
  10. Kyler Murray 0, 12, 4. Ricky Pearsall 6, 8, 15. Jonathon Brooks 14, 17, 9.
  Tank Dell 3, 17, 7. Jayden Reed 0, 10, 13. Brandon Aiyuk 10, 13, 0. Chris Godwin
  10, 8, 1. Isiah Pacheco 10, 3, 13. David Njoku 6, 5, 6. James Conner 1, 14, 15.
- Repeat injuries: Malik Nabers 2, 13, 0. Puka Nacua 5, 1, 7. Lamar Jackson 0,
  4, 10. Jayden Daniels 0, 10, 2. Jalen Hurts 2, 0, 10. Brock Bowers 0, 5, 4. Kenneth
  Walker 6, 0, 3. Brock Purdy 2, 8, 1. George Kittle 2, 6, 0. Nico Collins 5, 1, 2.
  Bucky Irving 0, 7, 2. Tucker Kraft 0, 9, 2. T.J. Hockenson 7, 2, 1.
- No history flag, only "Hurt now" while hurt: McCaffrey, Achane, Braelon Allen,
  Tyreek Hill, Najee Harris. The card's table still shows the games.

From the approved rule, 71 stay High risk, 24 move to level 2 and 27 lose the
history flag.

Why not the others: at 12 games, Nabers, Daniels and Hurts are High risk for one long
absence and two more games. Three games a season removes the flag from
Higgins, Purdy, Kittle and Collins. The total of 18 needs no code and does stop a
single lost season (17 games at most), but one lost season plus one missed game
would still reach it, and McLaurin, Murray and A.J. Brown drop out.

If the owner agrees, the fixer changes:

- levels.ts line 155: `seasonsMissed >= HISTORY_SEASONS || (seasonsMissed >= 2 &&
  gamesMissedTotal >= thresholds.highRiskGames)`. Use the fixed number 2, not
  repeatSeasons, which an admin can set to 1. Also the header, the default (16)
  and the tests.
- lib/mock-draft/settings-rules.ts line 97: the help text must say that the total
  needs missed time in two seasons.
- The saved settings row holds 12 and beats the default in code. It must be
  updated to 16 as well, in admin or by SQL.
- Plan 12.16 wording, by the lead. injury-words.ts needs no change.

Counts for rules other than the approved one come from a scratch script outside the
repo that uses the project's own loader and build in dry run, because the build
script takes no threshold values. The approved row matched the builder's dry run
exactly before H1 was applied.

## 4. The credit

The terms line meets CC BY 4.0: creator, link to the source, license name with
link, and a note that the data was changed. It is plain ASCII, and section 7 (third parties) is the
right place, next to the weather credit. It stays true after H1. The only gap is L4.

## Checks

- npx tsc --noEmit -p . clean. npx eslint --max-warnings 0 on the files clean.
- npx vitest run lib/injury-history: 5 files, 117 passed.
- Backfill dry run and build dry run: same figures as the builder's report.
- Live catalog: RLS on, the two policies as written, anon and authenticated have
  SELECT only, both indexes present, 0 rows. No migration, policy, grant, naming
  or metadata finding.
- Only the two scripts and the build import the file reader. No scheduled job
  does. Requests carry a generic client name only.

## Unverified

- A live anon request to the table (catalog checked only).
- The real write path of the backfill.
- Meanings of R27, R47 and R49, and L5's true reason for Nacua's three weeks.
