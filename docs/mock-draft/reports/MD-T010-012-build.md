MD-T010, T011, T012 build report

Files created
- supabase/migrations/0454_roles_and_permissions.sql
- lib/permissions/keys.ts, keys.test.ts
- lib/permissions/check.ts, check.test.ts
- this report

Files changed
- lib/database.types.ts (regenerated: four new tables. The generic helper types at the end were also reformatted by the generator or prettier version; no meaning change.)

Database
- Migration applied as roles_and_permissions (saved as 0454 without the header being part of the applied SQL; statements are the same).
- pg_policies: one {table}_service_role_all policy per table, service_role only.
- begin/rollback test: anon and authenticated denied select and insert on all four tables; service_role allowed both. Nothing persisted (0 grants, 0 audit rows after).
- Seed verified: Admin (sort 0, mark_full, all four keys), Staff (sort 10, mark_outline, three keys).

Decisions where the plan was silent
- Badge style values: mark_full, mark_outline, tag_violet, tag_lamp, tag_flare, tag_outline.
- Limits: slug 2 to 40 lowercase with hyphens, name 40, description 200, badge label 20, permission key 64.
- role_audit columns: actor_user_id, created_at, action (lowercase dotted text, no fixed list), role_id (no foreign key, so history survives a deleted role), target_user_id, detail.
- System roles are not protected by the database from edit or delete. The roles admin screen (later task) must enforce that using is_system.
- Badge order: a role carrying members.show_badge wins; the Admin badge is the fallback for is_admin. So an owner account that also holds Staff shows Staff. Change in resolveMemberBadge if is_admin should always rank as the Admin role.
- The Admin badge for is_admin reads the admin role row, with a built-in fallback.
- Added requirePermissionForUser: no. Only hasPermission, requirePermission, hasPermissionForUser.
- requirePermission redirects like requireAdmin (login, or /my-beacon). API routes should use hasPermission.
- Checks do not look at account suspension; routes check that separately (plan section 14).

Checks
- npx tsc --noEmit -p . : pass
- npx eslint lib/permissions : pass
- npx vitest run lib/permissions : 15 passed

Unverified
- check.ts has not run against the live database (tests mock the client), including the embedded select user_roles -> roles -> role_permissions. It typechecks against the generated relationships.
- Full gate and build not run (lead's job).

Waiting for the owner
- Nothing.
