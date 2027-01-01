# MD-T093 security fixes

No database migration, no data changed.

## Fixed

- M1 (the part with no migration).
  - Lobby: 10 teams taken every 10 minutes, per member and room (the reviewer's limit).
  - The reviewer's limit alone does not stop a removed member coming straight back, so
    there is one addition. When the owner opens another member's team, a note is written
    to rate_limit_hits (bucket mock-draft-removed:{room}, key user:{id}). takeSeat refuses
    that member any team in that room for 10 minutes, lobby, live or paused, so they
    cannot restart a clock either. Opening your own team writes no note. Removing them
    again starts the 10 minutes again.
- L1: actorName and readOwner drop an account name with a blocked word, or any account
  name while the list cannot be read.
- L2: a muted member cannot set a team name (rename is refused, take drops it). Clearing
  it still works. Also covered: a muted member with no account name cannot change their
  typed draft name, which is the same hole by another field.
- L3: a page load that has shown a draft card never loads the Google library.
- L4: room codes are masked in client error reports and in the address Speed Insights
  sends (including ?from=). Google Analytics still records them by design; the privacy
  page now says so while mock drafts are on. Page date unchanged.
- M2: no data changed. /admin/mock-draft now warns, as an alert in flare ink, while the
  saved settings have mock drafts on and no blocked words.

## The permanent "stay out" (not built, needs the owner's yes)

- Migration: add removed_at timestamptz to mock_draft_member_views. Replace
  mock_draft_vacate_seat so p_action 'open' sets it for the removed member (the owner
  removing themself excepted). Replace mock_draft_claim_seat to answer a new refusal,
  removed_by_owner, when it is set.
- Code: add removed_by_owner and its sentence to DATABASE_MESSAGES in
  lib/mock-draft/server/results.ts, regenerate lib/database.types.ts, and drop the
  10 minute note (noteRemovedFromSeat, removedLately).
- If the room should also offer "let them back in", that is one more control and function.
- Owner's question: does removing someone keep them out of that room for good?

## Waiting for the owner

- Fill the blocked words list at /admin/mock-draft before the push (M2, launch list MD-T121).
- The permanent stay out question above.

## Left as it is

- A staff board publisher's account name (board list, and "by {name}" on the list order)
  is not run through the word filter. Publishers are chosen by the owner.

## Files

- lib/mock-draft/server/limits.ts, seats.ts, names.ts, access.ts, read-room.ts,
  room-service.test.ts
- components/google-analytics-library.tsx and .test.tsx
- components/measured-speed-insights.tsx and .test.tsx
- lib/client-errors/diagnostics.ts and diagnostics.test.ts
- app/privacy/page.tsx and page.test.tsx
- app/admin/mock-draft/mock-draft-settings-manager.tsx, and new
  mock-draft-settings-manager.test.tsx (another agent also edited the manager during this
  task; both changes are in the file)
- docs/mock-draft/reports/MD-T093-security-fix.md

## Checks

- Every new test failed before its fix. The server tests were written after the code and
  checked by switching the new guards off for one run, then restoring them.
- eslint on the files above: clean.
- vitest on the folders in the brief plus client-errors, analytics, guard and naming:
  1,125 passed, 8 skipped, 1 failed. The failure is not from this task:
  lib/draft-grading/guard.test.ts, because app/draft-card/[token]/page.tsx now calls
  spokenGrade (not touched here; the guard allows it in three other files).
- tsc: 1 error, not from this task: components/mock-draft/md-t093-accessibility.test.tsx
  imports NotYetButton, which player-parts does not export yet.
- Not verified: nothing was clicked in a running room or the admin page.
