# MD-T046 build: mock draft settings

## Files

Created
- lib/mock-draft/settings-rules.ts (pure: shape, defaults, ranges, parse, change check)
- lib/mock-draft/settings-store.ts (server only: getMockDraftSettings, isMockDraftEnabled,
  readMockDraftSettingsForEdit, updateMockDraftSettings)
- lib/mock-draft/settings-store.test.ts
- app/admin/mock-draft/page.tsx, actions.ts, mock-draft-settings-manager.tsx,
  settings-number-field.tsx, blocked-words-form.tsx, cpu-help.ts

Changed
- lib/admin-settings-row.ts: "mock_draft_settings" added to SettingsTable
- lib/nav-tree.ts: "Mock Draft Settings" entry after On The Clock Settings (spec 18.3
  gives the menu entry to MD-T062; do not add it twice)
- lib/injury-history/build.test.ts: one test for saved thresholds

## Injury thresholds (item 3)

No code change was needed. lib/injury-history/build.ts already reads
mock_draft_settings.injury with code defaults, and both the script and the cron step
go through it. A failed read stops the run rather than using defaults.

## Decisions where the plan was silent

- Owner decision: retention.pausedRoomHours, default 72, "Close a paused room after
  (hours)". The seeded row has no such key; the code default covers it. No migration,
  no missing column.
- Both limits.lobbyIdleHours (close a waiting room) and retention.unusedRoomHours
  (remove a room with no picks) are on the page, both default 24.
- Ranges are in NUMBER_RULES in settings-rules.ts. Rookie year 2020 to 2100. Blocked
  words: 1000 lines, 60 characters each, saved in lower case without repeats.
- Only computer pick numbers that differ from the code defaults are stored.
- One invalid field takes its default and leaves the switch as stored. The feature is
  off when the row is missing, not an object, unreadable, or feature.enabled is not
  the boolean true.
- The settings form and the words form are separate saves on one row, each keeping
  what the other owns, with the updated_at check.
- No links to /admin/mock-draft/reports (MD-T073) because that page does not exist
  yet. Whoever builds it adds the link.

## For the builders of rooms, chat and cleanup

Read settings through getMockDraftSettings(): limits.openRoomsPerMember,
limits.lobbyIdleHours, retention.pausedRoomHours, retention.unusedRoomHours,
retention.chatDays, chat.*, blockedWords, rookieClassYear, cpuWeights (override) or
weights (merged over defaults). Nothing outside the injury build reads these yet, so
the 72 hour close takes effect only once the cleanup uses it.

There is no per-room chat ceiling setting (plan 13.1 names a ceiling, no number).

## Checks

- npx tsc --noEmit -p . : clean
- npx eslint on the files above: clean
- npx vitest run (settings-store, lib/injury-history, nav-tree, admin-settings-row,
  sync-weekly-projections route, scanning tests): 483 passed, 1 failed.

The failure is lib/site.test.ts "finds no second map from position codes to English
nouns", naming lib/mock-draft/announce-lines.ts and lib/mock-draft/settings.ts. Both
belong to other tasks and were not touched here. They need fixing before the gate.

## Unverified

- No browser or screen reader pass on /admin/mock-draft.
- No live read or write of the settings row.
