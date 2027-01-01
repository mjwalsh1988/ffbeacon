# MD-T104 rule review: High risk level (plan 21.3 item 10)

No high or medium findings. Five low findings. None changes a saved level, so
none blocks the rebuild. No code was changed and nothing was written to the
database.

## Findings

### L1 (low) A fresh database still gets 12

- supabase/migrations/0456_mock_draft_settings.sql line 52.
- The seed holds highRiskGames 12, and a stored value beats the code default of
  16. The builder reported this too. The live row reads 16.
- Case: a new database built from the migrations gives Malik Nabers (2, 13, 0)
  High risk.
- Fix: a later numbered migration that sets the key to 16 only where it is
  still 12. Do not edit 0456, which is already applied.

### L2 (low) The admin help says "This many", the rule is "this many or more"

- lib/mock-draft/settings-rules.ts line 97.
- Case: with 16 in the box, an admin can read it as exactly 16.
- Fix: "This many games or more missed in total, with missed time in at least two
  of the last three seasons. Missed time in all three counts whatever the total."

### L3 (low) No test holds the fixed two-season minimum

- lib/injury-history/levels.test.ts lines 59 to 63 and 82 to 87.
- The one-absence tests use the default settings, where repeatSeasons is also 2.
  The changed-settings test tries (3, 0, 0) with a total of 8, which is under the
  total anyway.
- Case: if levels.ts line 160 used thresholds.repeatSeasons in place of
  HIGH_RISK_MIN_SEASONS, every test would still pass, and an admin who set
  repeatSeasons to 1 would make one long absence High risk.
- Fix: add seasons(17, 0, 0) with repeatSeasons 1 and highRiskGames 8, expecting 2.

### L4 (low) A small total removes the Repeat injuries flag

- lib/mock-draft/settings-rules.ts line 97, range 1 to 54.
- Two counted seasons always hold at least twice minGamesPerSeason games.
- Case: at the standard 2 games a season, a total of 4 or less makes every
  two-season player High risk, and nobody can be Repeat injuries.
- Fix: refuse a total that is not more than twice minGamesPerSeason, or say so in
  the help line.

### L5 (low) Documents and one test still show the old rule

- docs/mock-draft/design-spec.md line 910 and lib/mock-draft/injury-words.test.ts
  line 69 show High risk by total with 13 games. At the standard settings that
  player is now Repeat injuries. Fix: use 16 or more, such as 0, 14, 2.
- docs/mock-draft/mock-draft-plan.md lines 949 and 972 still say 12 or more.
  Section 21.3 replaces them, but a reader who opens 12.15 or 12.16 alone gets the
  old rule. Fix, by the lead: point both lines to 21.3 item 10.

## Checks made

- git diff shows nothing for these files because they are not tracked yet. They
  were read in full.
- Boundaries, read in the code and matched to tests: 15 against 16, one season of
  17, 17 plus 1, three seasons of 2, and a season with 1 missed game. A single
  missed game does not count its season but does add to the total (13, 2, 1 is 16
  and High risk). That is the literal reading of "games missed in total".
- Caps of 18, 2 and 54 are the same in levels.ts and settings-rules.ts.
- The build reads the stored settings on every run and passes them to the rule.
  The script restates no numbers.
- Stored setting, read only: highRiskGames 16, repeatSeasons 2,
  minGamesPerSeason 2.
- High risk by the two-season path reads "Missed 23 games to injury over the last
  3 seasons." That is true, and it does not claim every season. "Each of the last
  3 seasons" is used only when all three count.
- npx vitest run lib/injury-history: 5 files, 126 passed.
- Dry run, nothing written: 3,644 players, 314 at level 2, 260 at level 3. Of 697
  ranked players, 102 and 71. Same figures and names as the builder's report.
- It read 2024 and 2025 from the loaded table (10,462 and 10,633 rows), and the
  check that both loads finished passed.
- Saved now: 2,520 players from 2026 only, none with a history level. The rebuild
  clears no old summary.

## The forty names

- All forty follow the rule on the figures printed.
- High risk: the names fit, such as Brooks, Watson, Lloyd, Conner, Dell, Pearsall,
  Pacheco and Kirk. J.J. McCarthy (17, 7, 3) missed time in all three.
- Repeat injuries: the names fit. Nabers (2, 13, 0), Dart (2, 13) and Sanders
  (1, 4, 10) are at 15 games, one short of High risk. That is where the owner's
  line falls, not an error.
- Puka Nacua's 7 games in 2026 may include 3 suspended weeks (L5 in
  MD-T104-review.md). He is Repeat injuries with or without them.
- The 2024 and 2025 figures were judged from memory. The 2026 figures were only
  checked against the rule, not against an outside source.
