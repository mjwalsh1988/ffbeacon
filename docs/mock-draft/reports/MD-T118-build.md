# MD-T118 build: rebuilder floor and ceiling in the random deal

Plan section 21.4 item 21.

## How it works

- A mode may declare dealLimits { min, max } (lib/mock-draft/cpu-modes/types.ts).
  Rebuilder declares min 1, max 3. No other mode declares any.
- dealCpuModes (lib/mock-draft/cpu-plans.ts) deals shuffled runs as before, passes
  over a mode at its max, then fills mins in list order. Teams set by hand count
  toward both and are never changed. One computer team: no limits.
- If every dealable mode is at its max, the max gives way so each team gets a mode.
- start-room.ts now deals from the computer seats read just before the start (it
  dealt for a room of random teams before, and could not see the owner's choices).

## Decisions

- The limits stay in the profile file, not on the admin tuning page. Making them
  tunable needs new rules, a min not above max check, and lobby words built from
  the stored numbers, which is more than a small change.
- The limits sit on the mode object, not inside profile, so they are not frozen
  into room weights. The dealt modes are stored on the seats at the start.
- The landing page and the lobby said modes are spread evenly. Both now add a
  sentence about the limits, built from the mode list (dealLimitNote). The setup
  form sentence was still true and is unchanged.
- scripts/mock-draft-cpu-sim.ts deals through resolveRoomCpu, so no change.

## Applied to the database

- Migration 0479_mock_draft_start_checks_computer_teams, applied. Replaces
  mock_draft_int_start with the same arguments. An optional p_options.computerPlans
  (teams per plan) makes the start answer settings_moved when a seat was taken or
  left after the deal. start-room already retries that once. Without the key the
  function behaves as before.
- Before: the live body matched 0477. After: the live body matches 0479 (md5),
  search_path is empty, acl is postgres only.
- Rolled-back test on a temporary room: stale computerPlans gave settings_moved,
  matching gave ok, no key gave ok, resolved modes were as sent. No row left.
- No type changes, so lib/database.types.ts is untouched.

## Files

- supabase/migrations/0479_mock_draft_start_checks_computer_teams.sql (new)
- lib/mock-draft/cpu-plans.ts and cpu-plans.test.ts
- lib/mock-draft/cpu-modes/types.ts, rebuilder.ts, index.ts
- lib/mock-draft/server/start-room.ts and room-service.test.ts
- components/mock-draft/computer-explainer.tsx and .test.tsx
- components/mock-draft/lobby/plan-select.tsx

## Checks

- npx tsc --noEmit -p . : clean.
- npx eslint on the touched files: clean.
- vitest on lib/mock-draft, app/admin/mock-draft, components/mock-draft,
  app/api/mock-draft and the guard, naming and migration tests: 130 files, 2637
  passed, 8 skipped.

## Not verified

- No browser check and no real room start (another agent was using the dev server).
