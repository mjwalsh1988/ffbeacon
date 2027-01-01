# MD-T046 fix: mock draft settings review

14 of 15 findings fixed. Finding 11 is open (its file is another agent's).

## By finding

1. announce-lines.ts and settings.ts build position nouns from positionNounMap
   with short: ["DEF"]. Wording unchanged, lib/site.test.ts passes.
2. With no field to focus, the reason is announced. With a field error the short
   "... not saved. Try again." stays and focus goes to the field.
3. The "all three chances" error is shown once above the three boxes. All three
   have aria-invalid and aria-describedby, and focus moves to the first.
4. The result shows beside whichever Save button was pressed (save-result.tsx,
   visible text only). The one announcer speaks it once. The old failure line at
   the top is gone.
5. New weights maxRookiePicksInARow (default 3, 1 to 10) and lineupGraceRounds
   (default 3, 0 to 10), on the page under Roster limits. The two constants are
   gone from cpu.ts. chooseCpuPick's API is unchanged.
6. chat.messagesPerRoom, default 40, 1 to 1000, counted over chat.windowSeconds.
   The per-member default stays 8. No migration.
7. A save is refused when the weights would block the standard lineup (1QB or
   superflex) in a 10 round draft. The message names the limit.
8. getMockDraftSettings logs an error for unusable stored values. New field
   blockedWordsUnreadable (not stored) is true when the list is not a list, the
   row is broken or the read failed.
9. Hidden characters are removed before spaces are collapsed.
10. Header and field comments say blocked words are literal text.
12. Seasons for the repeat injuries flag: maximum is now 2.
13. A rookie year box with unreadable text is refused before saving. The range is
    last year to two years ahead, and the help line states it.
14. The field groups moved to cpu-help.ts, with cpu-help.test.ts checking that
    every rule has help and exactly one group.
15. Comment corrected.

## Open: finding 11

lib/injury-history/levels.ts parseInjuryThresholds still accepts any whole number
from 1 up. That folder was off limits. Fix: cap minGamesPerSeason at 18,
repeatSeasons at 2 (now the NUMBER_RULES maximum) and highRiskGames at 54.

## For later builders

- Blocked words are matched as literal text. Never compile a line into a RegExp
  without escaping it.
- In API routes call getMockDraftSettings once per request and read
  feature.enabled from it.
- The chat route must refuse messages when blockedWordsUnreadable is true, and
  enforce both chat.messagesPerMember and chat.messagesPerRoom.

## Files

- lib/mock-draft: announce-lines.ts, settings.ts, cpu.ts, cpu.test.ts,
  cpu-weights.ts, settings-rules.ts, settings-store.ts, settings-store.test.ts
- app/admin/mock-draft: mock-draft-settings-manager.tsx,
  settings-number-field.tsx, blocked-words-form.tsx, cpu-help.ts,
  cpu-help.test.ts (new), save-result.tsx (new)

## Checks

- npx tsc --noEmit -p . : one error, in lib/injury-history/backfill-reports.ts
  line 157 (another agent's file, mid-edit).
- npx eslint lib/mock-draft app/admin/mock-draft: clean.
- npx vitest run lib/site.test.ts lib/mock-draft app/admin guard naming: 74 files,
  898 tests passed, simulation.test.ts included.

## Unverified

No browser or screen reader pass, and no live save.
