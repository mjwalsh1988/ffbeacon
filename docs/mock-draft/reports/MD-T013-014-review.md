# MD-T013 and MD-T014 review

Findings are numbered. Each says its pass. F1 to F3 should be fixed before the
task is closed.

## Pass 1: implementation

### F1. Medium. A role change and its audit row are not one transaction

lib/permissions/roles-store.ts, createRole, updateRole, deleteRole,
setMemberRole.

Ruling: writing the audit row first is a sound order without a transaction, but
it is not acceptable as the finished design. Failure cases:

- The audit row goes in, then the function is cut off or the database is
  unreachable. The change never happens and the "_failed" row, which needs the
  same database, is not written either. The history states a change that did
  not happen.
- updateRole saves the name, then the permission delete fails. The history
  says "role.update" and "role.update_failed", while half of it did apply and
  the permission being taken away is still held.
- createRole saves the role and the permission insert fails. The role exists,
  the history says it failed.

Fix: an additive migration with one function per change (SQL at the end).
Use SECURITY INVOKER, not SECURITY DEFINER: the only caller is the service
role, which already has every grant on the four tables, so definer rights add
nothing. Execute is still revoked from public, anon and authenticated by name.
The store then parses the input as today, calls the function, and maps the
answer to the existing plain messages. The "_failed" rows go away.

### F2. Medium. A change to a role that has just gone can be reported as saved

lib/permissions/roles-store.ts:266, 353, 413.

An update or delete that matches zero rows returns no error in PostgREST.
Case: the role is deleted in a second tab between findRole and the update, and
the edit adds no permission. The form says "Saved" and the history has a
"role.update" for a role that does not exist. A double delete or double remove
records two changes for one. The delete count has the same gap: a member can be
given the role between the count and the delete, so the confirmed count is
checked but not held.

Fix: F1 fixes all of these (row lock, and an answer of "missing" or
"unchanged"). The FOR UPDATE lock in role_delete also blocks a new grant, whose
foreign key check needs a key share lock on the same row. Without F1, add
.select("id") to each role write (.select("role_id") on user_roles) and treat
an empty result as NO_ROLE.

### F4. Low. Some refusals give the wrong message

- lib/permissions/roles-store.ts:418. Two tabs grant the same role at once: the
  second gets a duplicate key error and says "The change was not saved. Try
  again", though the member has the role. A role deleted midway (23503) gets
  the same text. Fix: map 23505 to "already has this role" and 23503 to
  NO_ROLE, or use F1.
- lib/permissions/role-input.ts:46. A custom role sent with order -5 is told
  "from 0 to 9999", then with 0 is told "1 or higher". Fix: say in the field
  help that 0 is kept for Admin, and in the message that other roles start at 1.
- role-form.tsx:213. Staff accepts 0, although CUSTOM_ORDER says 0 is kept for
  Admin. Staff at 0 ties with Admin and only the alphabetical slug tie-break
  puts Admin first. Fix: allow 0 for the admin slug only, form and server.

### F5. Low. Two roles can have the same name

lib/permissions/roles-store.ts, createRole and updateRole. Only the slug is
unique. A second role named "Staff" makes two identical options in the accounts
list and two identical "Delete the Staff role" buttons, and a screen reader
cannot tell them apart. Fix: refuse a name another role uses, ignoring case,
with "Another role already has that name."

### F6. Low. The accounts page counts members of every role and discards it

app/admin/system/accounts/page.tsx:103 calls listRoles, which runs one count
query per role. Only id and name are used, and one failed count hides role
controls for every account. Fix: add listRoleOptions (id, name, in badge order)
and use it there.

### F7. Low. A new role can be given a badge that never shows

app/admin/system/roles/role-form.tsx. Badge style and text are asked for, but
no badge appears unless "Show the badge for this role beside the member's
name" is ticked, and it starts unticked. Fix: help text under Badge style,
tied with aria-describedby: "The badge shows only when the badge permission
below is ticked."

### F8. Low. No test covers the server actions

app/admin/system/roles/actions.ts and accounts/role-actions.ts have no tests;
the neighboring accounts actions do. Fix: test that each action does not call
the store when requireAdmin redirects, and that the actor id comes from the
session. Also add a store test for a failed permission write in updateRole,
and for the custom role order 0 refusal there.

## Pass 2: security

No findings that need a fix. Rulings asked for:

- The brief says validate, then requireAdmin. The code calls requireAdmin
  first, as the neighboring actions do. Keep it: a signed-out caller learns
  nothing about the input rules, and there is no rate limit slot to protect.
- Role ids and account ids are checked for shape and existence. An unknown
  account is refused by the foreign key. Unlisted permission keys are refused
  by the zod check. Extra form fields are dropped and is_system is set by the
  server. No code path reviewed writes user_preferences.
- The account id sent to MemberRoles is already shown on that card.

## Pass 3: accessibility

### F3. Medium. Focus and the error are lost when a failed change removes the row

roles-list.tsx:30, role-form.tsx:92, member-roles.tsx:43.

Every action revalidates the page on failure too, which can remove the control
in use, but focus is moved only on success. Cases, each with the role or grant
already removed in another tab:

- Press Remove on an account: the row disappears and focus is lost with it. The
  message is in a region that stays, but the reader has lost their place.
- Confirm a delete: same, the role's entry and button disappear.
- Save an edit: the whole entry goes, including the form's own status region,
  so the error may never be announced and focus is lost.

Fix: in RolesList and MemberRoles move focus to the heading on failure when the
refreshed list no longer has the item. Pass RoleForm an onGone callback (or
return a "missing" code) so RolesList puts the message in its own status region
and focuses its heading. Drop "Reload the page" from these messages, since the
page has already refreshed.

### F9. Low. Edit forms do not say which role they belong to

role-form.tsx:110. With two roles open for editing, moving by form field reads
"Role name", "Badge style" and the same checkboxes twice. Only the save button
names the role. Fix: aria-label on the form, "Edit the Staff role" or "New
role", and include the role name in the fieldset legends when editing.

### F10. Low. Saving is not announced in the role form

role-form.tsx:259. While saving, the button reads "Saving to Staff" and the
status region is empty, unlike the other two components, which announce it.
Fix: put "Saving." in the status region while pending and keep the button name
unchanged.

### F11. Low. A fast double press on Delete role runs the delete twice

roles-list.tsx:24. ConfirmDialog waits 180 ms before calling onConfirm and does
not block a second press, and remove() does not check for a delete in progress.
The second call fails with "That role no longer exists", so a reader can hear
an error after a delete that worked. Fix: a ref guard at the top of remove().

### F12. Low. Copy

- roles-list.tsx:108. With no members the dialog says "0 members have this
  role. Deleting it removes it from them." Fix: "No members have this role.
  This cannot be undone."
- role-form.tsx:150. "Short code" is never explained. Fix: start the help with
  what it is, such as "A fixed name the site uses for this role."

## Checks

- npx eslint on lib/permissions and the admin files: clean.
- npx vitest run lib/permissions: 4 files, 44 passed.
- npx tsc --noEmit -p .: 28 errors, all in lib/mock-draft test files, none in
  the files reviewed.
- Read-only query on the live database: the triggers and order constraint of
  0455 and the four service role policies of 0454 are in place. None of the
  functions proposed below exist, and no test role was left behind.

## Unfinished

- The SQL below has not been run. I sent a trial of it once to the live
  project, wrapped in begin and rollback. The call waited for a person to
  confirm it and expired after 10 minutes, which is what held this review up.
  I did not resend it when told to resend expired requests, because the same
  message limits me to read-only queries and the trial creates functions and
  inserts rows before rolling back. Whoever applies the migration should test it.
- No browser or screen reader pass. The accessibility findings are from
  reading the code.
- Not compared with an admin CRUD page outside the accounts folder. The house
  pattern comparison was against the neighboring accounts screens.

## Proposed migration for F1 (not applied, not tested)

It creates functions only. role_update, role_delete and member_role_set contain
delete statements that run when an admin uses the screen, so the lead should
decide whether it waits for the owner. After applying, regenerate types.

```sql
-- One function per role change, so the change and its role_audit row are
-- written together or not at all (mock draft plan section 11.6).
--
-- Access matrix (execute)
--   role_create, role_update, role_delete, member_role_set
--     anon: none   authenticated: none   service_role: yes
-- SECURITY INVOKER: service_role already holds every grant it needs.

create function public.role_create(
  p_actor uuid, p_slug text, p_name text, p_description text,
  p_badge_style text, p_badge_label text, p_sort_order integer,
  p_permissions text[]
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_id uuid;
begin
  insert into public.roles
    (slug, name, description, badge_style, badge_label, sort_order, is_system)
  values
    (p_slug, p_name, p_description, p_badge_style, p_badge_label, p_sort_order, false)
  returning id into v_id;

  insert into public.role_permissions (role_id, permission_key)
  select v_id, k from unnest(p_permissions) as k;

  insert into public.role_audit (actor_user_id, action, role_id, detail)
  values (p_actor, 'role.create', v_id, jsonb_build_object(
    'slug', p_slug, 'name', p_name, 'description', p_description,
    'badge_style', p_badge_style, 'badge_label', p_badge_label,
    'sort_order', p_sort_order, 'permissions', to_jsonb(p_permissions)));
  return v_id;
end;
$$;

-- Answers 'ok' or 'missing'.
create function public.role_update(
  p_actor uuid, p_role uuid, p_slug text, p_name text, p_description text,
  p_badge_style text, p_badge_label text, p_sort_order integer,
  p_permissions text[]
) returns text
language plpgsql security invoker set search_path = '' as $$
declare
  v_old public.roles%rowtype;
  v_keys text[];
begin
  select * into v_old from public.roles r where r.id = p_role for update;
  if not found then return 'missing'; end if;

  select coalesce(array_agg(rp.permission_key order by rp.permission_key), '{}')
    into v_keys
    from public.role_permissions rp where rp.role_id = p_role;

  update public.roles r
     set slug = p_slug, name = p_name, description = p_description,
         badge_style = p_badge_style, badge_label = p_badge_label,
         sort_order = p_sort_order
   where r.id = p_role;

  delete from public.role_permissions rp
   where rp.role_id = p_role and rp.permission_key <> all (p_permissions);
  insert into public.role_permissions (role_id, permission_key)
  select p_role, k from unnest(p_permissions) as k
  on conflict (role_id, permission_key) do nothing;

  insert into public.role_audit (actor_user_id, action, role_id, detail)
  values (p_actor, 'role.update', p_role, jsonb_build_object(
    'before', jsonb_build_object(
      'slug', v_old.slug, 'name', v_old.name,
      'description', v_old.description, 'badge_style', v_old.badge_style,
      'badge_label', v_old.badge_label, 'sort_order', v_old.sort_order,
      'permissions', to_jsonb(v_keys)),
    'after', jsonb_build_object(
      'slug', p_slug, 'name', p_name, 'description', p_description,
      'badge_style', p_badge_style, 'badge_label', p_badge_label,
      'sort_order', p_sort_order, 'permissions', to_jsonb(p_permissions))));
  return 'ok';
end;
$$;

-- Answers 'ok', 'missing', 'system' or 'count_changed'.
create function public.role_delete(
  p_actor uuid, p_role uuid, p_confirmed_members integer
) returns text
language plpgsql security invoker set search_path = '' as $$
declare
  v_old public.roles%rowtype;
  v_keys text[];
  v_members integer;
begin
  -- Also holds off a new grant, whose foreign key check needs this row.
  select * into v_old from public.roles r where r.id = p_role for update;
  if not found then return 'missing'; end if;
  if v_old.is_system then return 'system'; end if;

  select count(*) into v_members
    from public.user_roles ur where ur.role_id = p_role;
  if v_members is distinct from p_confirmed_members then
    return 'count_changed';
  end if;

  select coalesce(array_agg(rp.permission_key order by rp.permission_key), '{}')
    into v_keys
    from public.role_permissions rp where rp.role_id = p_role;

  delete from public.roles r where r.id = p_role;

  insert into public.role_audit (actor_user_id, action, role_id, detail)
  values (p_actor, 'role.delete', p_role, jsonb_build_object(
    'slug', v_old.slug, 'name', v_old.name,
    'permissions', to_jsonb(v_keys), 'members', v_members));
  return 'ok';
end;
$$;

-- Answers 'ok', 'missing' (no such role) or 'unchanged' (already held, or
-- already gone). An unknown account raises 23503.
create function public.member_role_set(
  p_actor uuid, p_user uuid, p_role uuid, p_grant boolean
) returns text
language plpgsql security invoker set search_path = '' as $$
declare
  v_slug text;
  v_name text;
begin
  select r.slug, r.name into v_slug, v_name
    from public.roles r where r.id = p_role for key share;
  if not found then return 'missing'; end if;

  if p_grant then
    insert into public.user_roles (user_id, role_id, granted_by)
    values (p_user, p_role, p_actor)
    on conflict (user_id, role_id) do nothing;
  else
    delete from public.user_roles ur
     where ur.user_id = p_user and ur.role_id = p_role;
  end if;
  if not found then return 'unchanged'; end if;

  insert into public.role_audit
    (actor_user_id, action, role_id, target_user_id, detail)
  values (
    p_actor,
    case when p_grant then 'member_role.add' else 'member_role.remove' end,
    p_role, p_user, jsonb_build_object('slug', v_slug, 'name', v_name));
  return 'ok';
end;
$$;

revoke execute on function public.role_create(uuid, text, text, text, text, text, integer, text[]) from public, anon, authenticated;
revoke execute on function public.role_update(uuid, uuid, text, text, text, text, text, integer, text[]) from public, anon, authenticated;
revoke execute on function public.role_delete(uuid, uuid, integer) from public, anon, authenticated;
revoke execute on function public.member_role_set(uuid, uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.role_create(uuid, text, text, text, text, text, integer, text[]) to service_role;
grant execute on function public.role_update(uuid, uuid, text, text, text, text, text, integer, text[]) to service_role;
grant execute on function public.role_delete(uuid, uuid, integer) to service_role;
grant execute on function public.member_role_set(uuid, uuid, uuid, boolean) to service_role;
```
