MD-T010, T011, T012 review: findings

No high findings.

1. Medium. lib/permissions/check.ts:146-160 (resolveMemberBadge). Badge order disagrees with plan 11.5.
   - Wrong: is_admin is only consulted when no held role shows a badge.
   - Failure: the owner (is_admin true) also holds Staff (sort 10). The badge says Staff. It should say Admin (sort 0).
   - Fix: count is_admin as holding the Admin role, then take the lowest sort_order. Change loadAdminRoleBadge to loadAdminRole, returning the roles row including slug and sort_order, or a built-in fallback of slug admin, name Admin, mark_full, label Admin, sort_order 0 when the read fails, finds no row, or has an unknown badge style. Then:

```ts
const [held, isAdmin] = await Promise.all([loadUserRoles(userId), loadIsAdminFor(userId)]);
const shown: Omit<RoleRow, "role_permissions">[] = held.filter((role) =>
  role.role_permissions.some((p) => p.permission_key === "members.show_badge"),
);
if (isAdmin && !shown.some((role) => role.slug === "admin")) shown.push(await loadAdminRole());
const [first] = shown.sort(
  (a, b) => a.sort_order - b.sort_order || a.slug.localeCompare(b.slug),
);
return first ? toBadge(first) : null;
```

   Update the doc comment above the function. Add tests: is_admin plus Staff gives Admin; is_admin plus a custom role sorted below the Admin row's number gives the custom role (the plain sort_order rule); the same Admin result when the roles read fails.

2. Medium. supabase/migrations/0454_roles_and_permissions.sql:37. Ruling: yes, the database should protect system roles, in a new additive migration.
   - Wrong: is_system is only a label. Every writer uses the service role, so RLS stops nothing, and a delete cascades to role_permissions and user_roles.
   - Failure: a bug or a missed check in the roles screen deletes Staff. Every staff member silently loses the role and the grants cannot be restored. Renaming the admin slug makes the badge lookup by slug 'admin' miss the row, so edits to the Admin badge stop showing.
   - Fix (next free migration number). Name, description, badge, sort_order and permissions stay editable:

```sql
create or replace function public.roles_protect_system()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.is_system then
      raise exception 'A system role cannot be deleted';
    end if;
    return old;
  end if;
  if new.is_system is distinct from old.is_system then
    raise exception 'The system flag on a role cannot be changed';
  end if;
  if old.is_system and new.slug is distinct from old.slug then
    raise exception 'The slug of a system role cannot be changed';
  end if;
  return new;
end;
$$;
revoke all on function public.roles_protect_system() from public, anon, authenticated;
create trigger roles_protect_system
  before update or delete on public.roles
  for each row execute function public.roles_protect_system();
```

   Verify inside one begin/rollback call. The admin screen should still refuse first with a readable message.

3. Medium. lib/permissions/check.test.ts:21-58. The tests do not cover several failure paths, or whose data is read.
   - Wrong: the mock only returns error objects. Nothing ever throws, getUser never returns an error, and getIsAdmin never rejects. The mock's eq() ignores its arguments and there is one global role list.
   - Failure: removing the try/catch in hasPermission, dropping the error test in loadSessionUserId, or filtering user_roles by the wrong column or id would leave all 15 tests green. The last would give one member another member's roles.
   - Fix: key mock rows by the id passed to eq(), assert the column is user_id, and test two members with different roles. Add cases for: the admin client throwing, getUser returning an error, getUser throwing (hasPermission is false, requirePermission redirects to login), and getIsAdmin rejecting.

4. Low. lib/permissions/check.ts:14. The admin client comes from the unguarded module.
   - Wrong: lib/supabase/admin.ts says app code imports createAdminClient from there, behind server-only. check.ts takes it from lib/supabase/server.ts. The next/headers import there still blocks a client bundle, so this is a missing explicit guard and not a leak.
   - Fix: import createAdminClient from "@/lib/supabase/admin" and createClient from "@/lib/supabase/server". Mock both paths in the test.

5. Low. lib/permissions/check.ts:17-32. BADGE_STYLES and MemberBadge live in a server-only module.
   - Failure: the roles form (client) needs the list of styles for its picker. Importing the BADGE_STYLES value from check.ts pulls next/headers into the browser bundle and the build fails, or the list gets copied and drifts.
   - Fix: move BADGE_STYLES, BadgeStyle, MemberBadge and isBadgeStyle to lib/permissions/badges.ts, which is safe for client code. Add a test that the list matches the check constraint in 0454.

6. Low. lib/permissions/check.ts:8 and its cache() wrappers. "Cached per request" is not true everywhere.
   - Wrong: React cache() remembers results only while server components render. In a route handler it is a plain call. It cannot leak between members: the by-user functions are keyed by user id, and the session one is scoped to one render.
   - Failure: a mock draft route calling hasPermission for three keys repeats the session, flag and role reads three times.
   - Fix: correct the header comment to say so, and have routes check once and pass the answer down.

7. Low. supabase/migrations/0454_roles_and_permissions.sql:39. roles.updated_at never changes.
   - Wrong: there is no trigger, though public.set_updated_at() exists and is used on other tables (0345, 0350).
   - Failure: a role edited in the admin screen keeps its creation time unless every writer remembers to set it.
   - Fix: in the migration for finding 2, add: create trigger roles_set_updated_at before update on public.roles for each row execute function public.set_updated_at();

8. Low. supabase/migrations/0454_roles_and_permissions.sql:36. A custom role can outrank Admin.
   - Failure: a custom role saved with sort_order -1, or with 0 and a slug before "admin", wins over Admin once finding 1 is fixed.
   - Fix: in the same migration, add: alter table public.roles add constraint roles_custom_sort_order_check check (is_system or sort_order >= 1); No live row breaks it. The two rows are both system roles.

Checks run
- npx tsc --noEmit -p . : pass. npx eslint lib/permissions : pass. npx vitest run lib/permissions : 15 passed.
- Live, read only: RLS on for all four tables, one service_role policy each, no anon, authenticated or public table grants, constraints, foreign keys, indexes and seeds match the file.
- The builder's unverified item: the embedded select user_roles -> roles -> role_permissions is accepted by the live API (200, no rows, since nobody holds a role). The roles -> role_permissions part returned both seeded roles with the right keys.

Not checked
- No write test was run. The builder's begin/rollback denial test was not repeated; the missing grants were confirmed instead.
- The SQL and code in the fixes above have not been run.
