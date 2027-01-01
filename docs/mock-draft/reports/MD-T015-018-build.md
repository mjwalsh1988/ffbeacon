# MD-T015 to MD-T018 build report

## Files

Created:
- components/member-name.tsx
- components/member-name.test.tsx
- components/long-shot/member-badge.test.tsx
- app/games/signal-scout/leaderboard-panel.test.tsx

Changed:
- lib/permissions/check.ts (resolveMemberBadges; the pick rule moved into a
  shared pickBadge so the single and batched lookups cannot differ)
- lib/permissions/check.test.ts
- lib/signal-scout/leaderboards.ts (rows and the your-rank row carry badge)
- lib/long-shot/leaderboards.ts (same)
- app/games/signal-scout/leaderboard-panel.tsx
- components/long-shot/board-row.tsx (BoardName removed, MemberName used)
- components/long-shot/podium.tsx

No new assets: public/img/ff-beacon-mark-96.png already exists.

## Where the brief and the spec differ

- Button variant: design spec sections 1 and 20 put it in its own file,
  components/mock-draft/member-name-button.tsx, owned by MD-T068. It calls
  openMember from card-host.tsx (MD-T054), which does not exist yet. It was
  not built.

## Decisions

- MemberName has one prop beyond the spec, truncate, so the Signal Scout row
  and the podium keep their ellipsis. A long name then cuts off and the badge
  wraps below it.
- resolveMemberBadges returns a Map holding only members who have a badge,
  reads in chunks of 100 ids, and returns an empty map on any failed read.
- The badge is not cached. Each leaderboard view adds one read of user_roles
  and one of user_preferences (plus the Admin role row when an admin is
  listed).
- Rows send badge as { style, label, roleName } or null. No user id is added.
  Nothing else in the payloads changed.
- Following spec section 1, names are now bold (Signal Scout rows were normal
  weight, or semibold for the reader; Long Shot names were semibold).

## Checks

- npx tsc --noEmit -p . : clean
- npx eslint on the touched files and components/long-shot: clean
- npx vitest run on check, member-name, components/long-shot, both
  leaderboards libs, film-room-guard, the Signal Scout panel test and the
  Signal Scout leaderboards route test: 8 files, 84 tests passed

## Unverified

- No browser check. To look at: the badge on the reader's own violet row (a
  violet tag has no visible edge there), and the podium with a long name.
- There are no guard.test.ts or naming.test.ts files under the Signal Scout or
  Long Shot folders; only lib/long-shot/film-room-guard.test.ts, which passed.

## Waiting for the owner

Nothing.
