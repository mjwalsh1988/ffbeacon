# MD-T013 and MD-T014 build report

## Files

Created:
- lib/permissions/role-input.ts (limits, types, zod check)
- lib/permissions/roles-store.ts (server-only reads, writes, audit)
- lib/permissions/roles-store.test.ts
- app/admin/system/roles/page.tsx, actions.ts, role-form.tsx, roles-list.tsx
- app/admin/system/accounts/role-actions.ts, member-roles.tsx

Changed:
- app/admin/system/page.tsx (Roles entry in the System Settings list, where the
  sibling pages are registered; lib/nav-tree.ts only lists /admin/system)
- app/admin/system/accounts/page.tsx (reads roles and who holds them)
- app/admin/system/accounts/accounts-table.tsx (renders MemberRoles in the
  details block, summary now says "Details, roles, ...")

## Decisions where the plan was silent

- Audit row is written before the change. If it cannot be written, nothing
  changes. If the change then fails, a second row "<action>_failed" is added.
  The writes are not one transaction (that would need a database function and
  a migration).
- Audit actions: role.create, role.update, role.delete, member_role.add,
  member_role.remove.
- Delete sends the member count shown in the dialog; the server refuses if it
  has changed.
- Custom roles need badge order 1 or higher (database rule). System roles
  accept 0.
- System roles: name, description, badge, order and permissions are editable;
  short code and delete are explained in words.
- Actions call requireAdmin first, then validate, then write, like the
  neighboring account actions. Validation is zod.
- Roles sit inside each account card's details block. An account with no
  account record is not in that list, so it cannot be given a role until it has
  one (the existing backfill button creates them).

## Checks

- npx tsc --noEmit -p . : clean
- npx eslint lib/permissions app/admin/system : clean (run before the final
  prettier pass, which changed layout only)
- npx vitest run on lib/permissions, app/admin/system, suspension-coverage,
  order-pages-auth, sleeper-handle guard, positional-war naming,
  reply-to-guard, league-links, league-open-link: 15 files, 573 passed
- lib/permissions rerun after formatting: 44 passed
- No guard test needed an allow-list entry.

## Unverified

- No browser or screen reader pass, and no run against the real database.

## Waiting for the owner

Nothing.
