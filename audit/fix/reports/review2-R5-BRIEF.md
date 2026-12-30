Second review R5-BRIEF: the fixes for review-R5-BRIEF.md
Reviewed 2026-12-30. No source file edited, no SQL that writes.

VERDICT: approve. 0 high, 0 medium, 1 low (older than this piece, due in 2028).

THE FOUR FINDINGS
1. Fixed. calendarState (lib/relays/week.ts) fills in a missing start date when Sleeper says "off", and takes the season from the date when the two disagree. resolveCadence, the week override and the dated path of assignRelayWeek all go through it.
2. Fixed. loadPeriodEditions (lib/brief-desk/bundle.ts) matches on period_end alone.
3. Fixed. The injury footnote reads "counted from the Super Bowl" for week 22 and "counted from week 21" for week 21.
4. Fixed. Tests cover the broken states in cadence and Relay weeks, the period_end match and the footnote. The week override is tested only with a complete state; the broken states reach it through the same coveringSeason call.

NEW FINDING
1. LOW, not caused by this piece. lib/brief-desk/cadence.ts, the "start" of the first pre-season period (about line 236). When the first pre-season close falls on the 1st or 16th, the period starts and ends at the same instant.
   Failure case: Tuesday August 1, 2028, 9 AM Eastern gives a pre-season period from August 1 to August 1, so an edition is due with no news in it and July 16 to August 1 has no edition of its own. The expression is unchanged from the committed code. It does not happen in 2026, 2027, 2029 or 2030.
   Fix, any time before 2028: when that close equals the period's end, start at the close before it.

CALLERS OF lib/relays/week.ts WITH A COMPLETE STATE
- calendarState is called only by coveringSeason and assignRelayWeek.
- coveringSeason is called by resolveCadence, periodForOffSeasonClose, periodForOverride and assignRelayWeek.
- assignRelayWeek is called by lib/relays/write.ts:466 and scripts/backfill-relays.ts:357.
- curate.ts imports only a type. validate-draft.ts imports only a type. slug.ts, period.ts, the drafts route and the admin Editions page import only LAST_POST_SEASON_WEEK (slug.ts a type as well).
Proof: for Sleeper's current state calendarState returns the same object, so every later comparison and value is what it was before the fix. I also ran the committed assignRelayWeek against the new one every three hours from June 1, 2026 to July 15, 2027. The only differences are the 56 samples from February 9 to 16, 2027, which move from off-season to week 22 as designed.

THE TUESDAY WALK, 2026-12-29 TO 2027-03-09
- Complete state (season 2026, 2026-09-09): every week, date, slug, title and next close is the same as in the first review.
- "off" with no start date, season 2027 or 2026, and season 2027 with the 2026 date: the same weekly results. February 9 offers nothing new. February 16 gives week 22, February 2 to 16, super-bowl-fantasy-football-news-injuries-2026, "Super Bowl Fantasy Football News and Injuries (2026)".
- The reverse mismatch (season 2026 with the 2027 date) gives the same.
- In these repaired states the off-season edition from March 1 is labeled 2027. With a complete 2026 state it is labeled 2026. Dates and slug are the same, and finding 2's fix means the label cannot cause a second edition.
- "post" with no start date still declares no period and says why. That is the existing rule, nothing wrong is published, and it is not one of the two broken states.

CAN period_end ALONE HIDE AN EDITION THAT IS DUE
No. I collected every period the code offers, day by day, from July 2026 to June 2031: 192 distinct end times, and none is shared by two different periods. The old season filter could only separate rows with the same end and a different label, which are the same close filed twice. The database holds 16 editions with 16 distinct end times.

CHECKS
- npx vitest run lib/brief-desk lib/relays lib/beacon-brief components/brief-desk: 53 files, 1,255 passed, 1 todo.
- npx tsc --noEmit -p . is clean. npx eslint lib/relays lib/brief-desk is clean.

COULD NOT CHECK
- What Sleeper will really send after the Super Bowl.
