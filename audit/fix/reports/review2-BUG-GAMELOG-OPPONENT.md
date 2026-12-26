# Second review: BUG-GAMELOG-OPPONENT

Reviewed 2026-12-26. Read-only selects. No source file or row was changed.

## Verdict

PASS AFTER FIXES. All eight first-review findings are fixed. The owner's played-week rule holds for every player checked. The fix for finding 1 left one real error: four live players show their old or other team's game in a week the stored row names correctly. Fix finding 1 below before the push.

New findings: 0 high, 1 medium, 4 low.

## First-review findings

1. HIGH, old team's game on the new team's bye: FIXED for the reported cases. Joe Milton week 10 is "PHI, Bye week" with one line (DAL to PHI after Week 5). Jeffery Simmons week 10 is "CHI, Bye week" with one line (TEN to CHI after Week 7). The fix has a side effect, new finding 1.
2. MEDIUM, week order: FIXED. Every rendered log was in week order.
3. MEDIUM, free agent: FIXED. Aaron Rodgers weeks 12 to 15 keep PIT; 16 to 18 say "No team" and "Not on record". See new finding 3 for a failed schedule.
4. LOW, failed slate read: FIXED. A failed team gets no slate entry (defender.ts:421 to 433), and a test covers it.
5. LOW, defense log schedule sentence: FIXED. Printed, with "Could not load", and tested.
6. LOW, indented notes: FIXED. px-4 is gone from both.
7. LOW, caption: FIXED. The offense table has an sr-only caption.
8. LOW, tests and comments: FIXED. DefenderGameLog is rendered in a test, both offense tabs are tested to pass the notes, and the props are required on the tables.

## New findings

### 1. MEDIUM. A row that names the new team correctly is thrown away when an old row follows it
lib/player-profile/team-weeks.ts:49 to 58.

The "both sides agree" test compares a row with its neighbors before stale rows are removed. When a player joins a team the week before its bye, his correct row sits between two old-team weeks, one of them stale, so the correct row is dropped.

Live, 4 players, one week each:

- Odell Beckham Jr., week 5: shows NYG against WAS. The stored row says MIN, who played NO.
- Kaytron Allen, week 5: shows WAS against NYG. The stored row says MIA, who played CIN.
- Jack Kiser (defender), week 5: shows JAX against PHI, "Did not play". The stored row says CIN, who played MIA.
- Shane Buechele, week 12: shows BUF against KC. The stored row says IND, who played NYG.

This breaks owner rule 2. Fix: remove the rows that fall on the next team's bye first, then apply the "both sides agree" test to what is left. Replace the body of storedTeams with:

```ts
  const played = byWeek(stats);
  const out = byWeek(stats, byWeek(projections));
  // Bye leftovers go first, so they cannot outvote a correct row beside them.
  for (const agree of [false, true]) {
    const all = new Map(out);
    for (const [week, team] of all) {
      if (played.has(week)) continue;
      const { before, after } = neighbors(week, all);
      const next = after ?? context.currentTeam;
      const stale = agree
        ? !!before && before === after && team !== before
        : !!before && !!next && next !== team && context.hasBye(next, week);
      if (stale) out.delete(week);
    }
  }
  return out;
```

I ran this on a copy outside the project. Those four weeks were the only rows that changed, and the 193 tests in lib/player-profile and components/player-profile passed. Add a test: stat rows NYG in week 3 and MIN in week 7, projection rows NYG 4, MIN 5, NYG 6, MIN bye in week 6. Expect NYG, MIN, MIN bye.

### 2. LOW. With no stored rows in a long gap, the new team's bye can appear in the middle of old-team weeks
lib/player-profile/team-weeks.ts:79.

teamForWeek returns the next team for its bye week even when he is not seen on that team until several weeks later. The weeks after the bye then go back to the old team, so the log reads old team, new team's bye, old team.

No 2026 log that a reader can open shows it today. Seven 2026 players have the pattern, but they are linemen and a punter with no projection rows, and the page adds no missing weeks for them. The defense log always builds 18 weeks, so it is open to it. I reproduced it with Andre Carter II's 2025 stat rows and his projection rows left out: week 12 "MIA, Bye week", weeks 13 and 14 DET.

Fix: return afterWeek from neighbors, and change line 79 to:

```ts
  if (next && (afterWeek === null || afterWeek === week + 1) && context.hasBye(next, week)) return next;
```

Run on the copy together with finding 1: the pattern was gone, no log a reader can open changed, and the same 193 tests passed.

### 3. LOW. When the schedule fails, a free agent's finished weeks say "No team"
lib/player-profile/game-log.ts:142 to 155.

With no kickoff times, no week counts as over. Aaron Rodgers weeks 12 to 15 then say "No team", though it is only unknown. It lasts until the schedule read works.

Fix: in the row pushed at line 154, use `noTeam: !schedule.failed`. The cells then read "Not on record" and "Could not load".

### 4. LOW. A finished season's missed game is read out as "not played yet"
components/player-profile/game-log-table.tsx:314 to 319.

A player whose newest projections are from 2025 still gets rows for projected 2025 weeks with no stat row. There is no 2025 schedule, so the kickoff is unknown and a screen reader hears "not played yet" for a game played last year. Live: 6 players, 14 weeks. The words are older than this change, but the build report says finished weeks are now right.

Fix: treat a season before the current one as over: `season < Number(currentNflSeason()) || isGameOver(p.kickoffAt, now)`.

### 5. LOW. Two tidy-ups
- components/player-profile/depth-chart-card.tsx:6: the comment reads "the role.Teammate"; a space is missing.
- components/player-profile/game-log-table.tsx:222 to 300: the body of `if (entry.played)` is not indented, and line 301 is a JSX style comment inside plain code. Use a normal comment.

## Move inside a bye gap (the builder's open question)

The log shows the new team's bye. Example: Devin Duvernay, ARI stat row in week 12, BAL in week 14, week 13 "BAL, Bye week". An old-team row in that week proves nothing, because the feed leaves one whether or not he had moved. I think the bye is the least wrong choice: the source normally writes a stat row for each rostered player, inactive ones included, so having none for the old team's game suggests he had left. It cannot be proved, and some rostered players do have weeks with no row. The change line stays true either way, since it only names the last week on record.

## Live checks

How it was run: the real buildPendingWeeks, buildDefenderWeeks, toGameRow and teamNotes, with both real tables rendered to HTML and read back cell by cell. Input was live sleeper projection rows, stat rows and all 272 games. The defense loader itself was not run; its slates were rebuilt from the same live rows and agree with the schedule in every team week.

583 logs were checked: 235 players with stat rows for two or more teams, every free agent at a fantasy position with 2026 rows, others whose projection rows or team today differ, and the named cases.

- Weeks whose shown team or opponent differs from the stat row: 0.
- Byes shown in a week with a stat row: 0.
- Byes shown when the shown team had a game: 0.
- Unplayed weeks whose opponent is not the shown team's scheduled one: 0.
- Blank team or opponent cells: 0. Weeks out of order: 0.
- Byes among the 235: none 40, one 161, two 32, three 2. This includes linemen, who get no missing-week rows on the page, so it is not the builder's count of 192.

Named cases:

- Kirk Cousins: LV weeks 1 to 9 (MIA, LAC, NO, KC, NE, BUF, LAR, NYJ, SF), MIN 10 to 15 (GB, SF, ATL, CAR, NE, DET), then WAS (today), NYJ, CHI. 18 games, no bye, one change line after Week 9.
- Bijan Robinson: week 16 ATL against TB, week 11 bye.
- No bye: Daniel Jones, Josh Downs, Keenan Allen, Cody White, Von Miller, Jessie Bates.
- One bye: A.J. Dillon, Audric Estime, Bub Means, Jaret Patterson.
- Two byes: Kendre Miller, Xavier Smith, Marquez Valdes-Scantling, Riley Patterson.
- Moved twice or more: Audric Estime (NO, MIN, CLE, NO), Jason Brownlee (NYG, TEN, LV), Josiah Deguara (four teams, no bye), Natrone Brooks (four teams, three byes).
- Defenders who moved: Simmons, Bates and Miller are right. Kiser is finding 1.
- Rookie with no stat rows, Terrelle Smith: 17 WAS games and the week 7 bye.
- 2025: Adam Thielen has a stat row for each of his 16 games, week 18 included, and one line (MIN to PIT after Week 12). Past seasons are built from stat rows alone when newer projections exist.
- Postseason rows exist for 2025, and both loaders read regular season rows only, so none reach the log.

For later: 2025 projection rows were backfilled and name the wrong team for 242 players. None of them reaches an unplayed week a reader can see today, but a finished season's team should come from stat rows only.

## Rechecked

- Semantics: named, focusable scroll region, captions, column and row header scope, one text node per team code.
- Mobile: no column is hidden. Team and Opp are the second and third columns, ahead of every figure.
- Theme tokens only, and no non-ASCII character in components/player-profile or the tracked lib files.
- Queries: none per row. The defense log adds one paged read per extra team.
- Cache keys: schedule v2, weekly stats v2, defender v4, depth chart v2. Failed reads are not cached. Findings 1 and 2 need no new key if they ship in the same push.
- Tests fail without the change: with the stale-row rules removed, 3 tests fail (two in game-log-moves, one in defender). No current test catches findings 1 to 4.
- BUG-DEPTH-ROLE: its tests pass, and the role, status and ranker strip props are wired through both tabs and the masthead.

## Checks run

- npm run typecheck: clean.
- eslint on the changed files: clean.
- Tests for lib/player-profile, lib/season-schedule, lib/game-day, components/player-profile and app/players: 26 files, 217 passed.
- Depth role, ranker strip, breakdown and injury reserve tests: 12 files, 212 passed.

## Not checked

- The running site, a screen reader, 360 px, day and night, npm run build and the full suite. Layout was judged from the classes.
- The ffbeacon projection rows, which name a different team from the sleeper rows in 161 weeks of 2026.
- How many 2025 defense logs show finding 2.
