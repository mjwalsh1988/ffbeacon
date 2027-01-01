# MD-T104 rule fix: low findings L2 to L5

## Changed

- L2: lib/mock-draft/settings-rules.ts help line now reads "This many games or
  more missed in total, ...".
- L3: lib/injury-history/levels.test.ts has a test that one long absence with
  repeatSeasons 1 and highRiskGames 8 is level 2, not 3.
- L4: lib/mock-draft/settings-rules.ts refuses a High risk total of twice the
  season minimum or less (4 or less at the standard 2). Test in
  lib/mock-draft/settings-store.test.ts.
- L5: example in docs/mock-draft/design-spec.md and the test in
  lib/mock-draft/injury-words.test.ts now use 16 games. The two "12 or more"
  lines in docs/mock-draft/mock-draft-plan.md carry a bracketed note pointing to
  section 21.3 item 10.

## Decisions

- The refusal applies only when repeatSeasons is 2. At 1, a player with one
  counted season can still get Repeat injuries, so the flag is not removed.
- It is checked only when the change includes the injury section, so a bad
  stored pair does not block unrelated saves.

## Checks

- npx eslint on the four code files: clean.
- npx vitest run lib/injury-history lib/mock-draft/injury-words.test.ts
  lib/mock-draft/settings-store.test.ts: 7 files, 187 passed.

## Waiting for the morning

- L1: a fresh database is still seeded with highRiskGames 12
  (supabase/migrations/0456_mock_draft_settings.sql line 52). It needs a new
  numbered migration that sets 16 only where the value is still 12. Not written,
  as briefed.
