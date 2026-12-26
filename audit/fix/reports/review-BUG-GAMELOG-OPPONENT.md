# Review: BUG-GAMELOG-OPPONENT

Reviewed 2026-12-26. Read-only selects. No source file or row was changed.

## Verdict

PASS AFTER FIXES. The Bijan Robinson case is fixed, and every played week keeps its own team and opponent. But 116 players who changed teams now get a false game and false team changes on their new team's bye week. Fix findings 1 to 3 before the push.

Findings: 1 high, 2 medium, 5 low.

## Findings

### 1. HIGH. A traded player's bye week shows his old team's game, and the change line invents two moves
lib/player-profile/team-weeks.ts:10 and 33, lib/player-profile/game-log.ts:128 to 147, lib/player-profile/defender.ts:199 to 229 and 385, overview-game-log.tsx:158, stats-tab.tsx:207.

The feed writes no new projection row for a bye week. When a player moves before his new team's bye, the row his old team had for that week stays. The code trusts any stored projection team, even when the stat rows on both sides name another team.

Live, 2026, sleeper rows: 118 such weeks across 116 players, 91 of them QB, RB, WR, TE or K. All 118 fall on the bye of the team he was on.

What the new code shows:

- Joe Milton, week 10: "DAL", opponent SF, "no stats recorded". He was on PHI in weeks 9 and 11, and PHI was on bye. The line reads "Changed teams from DAL to PHI after Week 5. Changed teams from PHI to DAL after Week 9. Changed teams from DAL to PHI after Week 10."
- Jeffery Simmons (defender), week 10: "TEN", opponent JAX, "Did not play". CHI was on bye. The line claims CHI to TEN after Week 9 and back after Week 10.
- Same pattern in the stored rows, not run through the code: Marvin Harrison and Kayshon Boutte week 8, J.J. McCarthy week 8, Jacoby Brissett week 13, Will Levis week 13, Joey Porter week 14.

For an offensive player whose current team was the one on bye, the old code said "Bye week", so this is a regression there. It breaks the owner's rules on false byes, wrong-team games and unsupported moves.

Fix, in two parts:

a. Pass stat rows and projection rows to storedTeams separately. Drop a projection row's team when the nearest stat rows before and after it name the same team and the projection names another:
```ts
export function storedTeams(projections: readonly Row[], stats: readonly Row[]) {
  const played = new Map<number, string>();
  for (const r of stats) if (r.team) played.set(r.week, r.team);
  const weeks = [...played.keys()].sort((a, b) => a - b);
  const out = new Map(played);
  for (const r of projections) {
    if (!r.team || played.has(r.week)) continue;
    const before = played.get(weeks.filter((w) => w < r.week).pop() ?? -1);
    const after = played.get(weeks.find((w) => w > r.week) ?? -1);
    if (before && before === after && r.team !== before) continue;
    out.set(r.week, r.team);
  }
  return out;
}
```
b. In buildPendingWeeks and buildDefenderWeeks, ignore a projection row whose team is not the team chosen for the week, for its opponent and for the bye test. Otherwise the stale opponent (JAX for Simmons) still blocks the bye. In buildDefenderWeeks drop its projected line too. In stats-tab.tsx, opponentFor (line 121) should use the same team for the week.

Add a test for each log: stat rows PHI in weeks 9 and 11, a DAL projection row in week 10, PHI on bye. Expect a bye, team PHI and no change line.

### 2. MEDIUM. Weeks he missed are listed after the weeks he played, so the season is out of order
components/player-profile/game-log-table.tsx:214 and 297.

The table prints all stat rows, then all other weeks. A.J. Dillon's rows render as 1, 2, 3, 4, 12, 13, 14, 15, 16, 5, 6, 7, 8, 9, 10, 11, 17, 18. His CAR weeks sit under his PHI weeks, which makes the move hard to follow. Brian Robinson's weeks 7 and 8 come after week 15. Byes already did this, but the change adds many more such rows, and the Team column now makes the order matter. The defense log is in order.

Fix: build one list of `{ week, row }` from both arrays, sort it by week and render each entry with its existing row markup. Test the rendered week order.

### 3. MEDIUM. A free agent is shown on his old team for games still to come
lib/player-profile/team-weeks.ts:33 to 40.

The feed keeps the old team on a released player's rows. Aaron Rodgers has no team today and his last stat row is week 11, but weeks 16 to 18 show "PIT" with CAR, TEN and BAL and "not played yet". 276 players with no team have such rows (188 offense, 88 defense). Before the change those opponents were mostly "-"; now the page states a game for a team he is not on.

Fix: in the current season, when players.team is null, a week after his last stat row whose game is not over has no team. Show "No team" in the Team cell and "Not on record" in the opponent cell, with no bye. Weeks already over can keep the stored team, as the release date is not known. The builders need `now` and a flag that tells "free agent today" from "finished season", because both pass currentTeam as null. The projection cards (stats-tab.tsx:140) need the same rule.

If the owner prefers the last team here, record that as the decision.

### 4. LOW. One failed slate read can still produce a false bye for a traded defender
lib/player-profile/defender.ts:388 to 396 and 229.

When one team's slate fails and the other loads, the failed team gets an empty slate while slateWeeks is filled from the other. Any week of the failed team with no row then reads "Bye week". I reproduced it with Simmons's data, the TEN slate failed and the week 2 row removed: "TEN, Bye week". The result is not cached, so it lasts one view.

Fix: only call slates.set for a team whose read did not fail, for player.team too. A missing slate already claims no bye. Add a test.

### 5. LOW. The defense log does not say its schedule could not load
components/player-profile/defender-scoring.tsx:384, defender-tabs.tsx:211 and 332.

slateUnavailable only stops caching; no component reads it. Past weeks say "Week could not be loaded", but a coming week can say "Not on record", which is a different claim.

Fix: pass data.slateUnavailable to DefenderGameLog, print the sentence the offense log uses and show "Could not load" where the opponent is missing.

### 6. LOW. The notes over the table are out of line with the page
components/player-profile/game-log-team.tsx:32, game-log-table.tsx:381.

Panel bodies have no side padding, so px-4 indents these lines 16 px past the panel title and the season picker. On a phone the table text itself lines up with the page edge.

Fix: remove px-4 from both.

### 7. LOW. The offense table has no caption
components/player-profile/game-log-table.tsx:177.

The scroll region has a name, but the table does not. The defense table has an sr-only caption. This was so before the change.

Fix: add `<caption className="sr-only">` with the same caption text.

### 8. LOW. Test gaps and a comment
- Nothing renders DefenderGameLog, so dropping its Team column or change line would fail no test.
- Nothing checks that stats-tab.tsx and overview-game-log.tsx pass teamChanges and scheduleFailed. Both are optional, so typecheck would not catch it either. Make them required.
- weekly-stats.tsx:47 to 51 still says a finished season has a row for every game his team played. Daniel Jones, 2021, has no rows for weeks 13 to 15.
- defender-tabs.tsx:332 to 337 is indented wrongly.

## Live checks

I ran the real functions on rows copied from the live tables, with all 272 games of 2026.

- Stored against scheduled opponent: 33,660 stat rows for 2026, 0 disagreements, 0 with no team, 0 in a week the schedule gives that team no game. No page row disagrees with the schedule.
- Bijan Robinson: week 16 ATL v TB, week 11 bye, 17 NO, 18 CAR.
- Healthy Atlanta player who also missed weeks (Brian Robinson): weeks 7 SF and 8 TB, week 11 bye, 16 TB.
- Changed teams, all played weeks unchanged:
  - A.J. Dillon: weeks 6 to 11 show CAR games, week 5 is CAR's bye, 17 and 18 are PHI. Line: CAR to PHI after Week 12.
  - Keenan Allen: week 4 IND v WAS. IND to SF after Week 9.
  - Daniel Jones: week 12 ATL v MIN. IND to ATL after Week 11.
  - Brandon Aiyuk: week 8 is SF's bye. SF to WAS after Week 11.
  - Kirk Cousins (LV to MIN after Week 9) and Josh Downs (IND to KC after Week 9): right.
  - Joe Milton: wrong, finding 1.
- Defenders: Jessie Bates is right (week 10 JAX v TEN, ATL to JAX after Week 9). Jeffery Simmons is wrong, finding 1.
- Rookie with no stat rows (Terrelle Smith, WAS): 17 games and the week 7 bye.
- No team and no rows: every week says "Not on record", no bye.
- Free agent: finding 3.
- Past season: stat rows only, each with its own team and opponent. The schedule table holds 2026 only, so a game he missed with no stat row stays absent, as before. Sampled weeks 1 and 9 of 2020, 2023 and 2025 have no missing team or opponent.

## Confirmed

- Failed read: marked failed, not cached, no bye claimed, and the page says so on the offense log.
- Cache keys: season-schedule-v2, weekly stats v2 and defender v3 cover every changed shape.
- Performance: no query per row. The defense page adds one paged read per extra team.
- Spacing: every header has a floor width and stays on one line, figures are right aligned with tabular numbers, no column is hidden, and the table scrolls in its own named, focusable region.
- Accessibility: header cells have scope, the team code is one text node, the logo has empty alt text.
- Copy: ASCII, American English, no claim of a trade. Theme tokens only. The midnight kickoff test uses Eastern time.
- BUG-DEPTH-ROLE: nothing here breaks it. Its props and its own cache key are intact.

## Checks run

- npm run typecheck: clean.
- eslint on the changed game log files, lib/player-profile and components/player-profile: clean.
- Tests for lib/player-profile, lib/season-schedule, lib/game-day, components/player-profile and app/players: 25 files, 201 passed.

## Not checked

- The running site, a screen reader, 360 px, day and night, npm run build and the full suite. Layout was judged from the classes.
- The fixes above were not built or run.
- The ffbeacon projection source was not checked for finding 1.
