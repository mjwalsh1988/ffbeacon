-- One function per role change, so the change and its role_audit row are
-- written together or not at all (mock draft plan section 11.6). Also refuses
-- two roles with the same name, ignoring case.
--
-- Access matrix (execute)
--   role_create, role_update, role_delete, member_role_set
--     anon: none   authenticated: none   service_role: yes
-- SECURITY INVOKER: service_role already holds every grant it needs.
--
-- Errors raised, mapped to messages in lib/permissions/roles-store.ts
--   P0002  the role no longer exists
--   FB001  the account already has the role
--   FB002  the account no longer has the role
--   FB003  a system role cannot be deleted
--   23505  the slug, or the name (roles_name_lower_key), is taken
--   23503  the account does not exist

create unique index if not exists roles_name_lower_key
  on public.roles (lower(btrim(name)));

create or replace function public.role_create(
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

create or replace function public.role_update(
  p_actor uuid, p_role uuid, p_slug text, p_name text, p_description text,
  p_badge_style text, p_badge_label text, p_sort_order integer,
  p_permissions text[]
) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_old public.roles%rowtype;
  v_keys text[];
begin
  select * into v_old from public.roles r where r.id = p_role for update;
  if not found then
    raise exception 'That role no longer exists' using errcode = 'P0002';
  end if;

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
end;
$$;

-- Returns how many members held the role. The role is deleted only when that
-- equals p_confirmed_members.
create or replace function public.role_delete(
  p_actor uuid, p_role uuid, p_confirmed_members integer
) returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  v_old public.roles%rowtype;
  v_keys text[];
  v_members integer;
begin
  -- Also holds off a new grant, whose foreign key check needs this row.
  select * into v_old from public.roles r where r.id = p_role for update;
  if not found then
    raise exception 'That role no longer exists' using errcode = 'P0002';
  end if;
  if v_old.is_system then
    raise exception 'A system role cannot be deleted' using errcode = 'FB003';
  end if;

  select count(*) into v_members
    from public.user_roles ur where ur.role_id = p_role;
  if v_members is distinct from p_confirmed_members then
    return v_members;
  end if;

  select coalesce(array_agg(rp.permission_key order by rp.permission_key), '{}')
    into v_keys
    from public.role_permissions rp where rp.role_id = p_role;

  delete from public.roles r where r.id = p_role;

  insert into public.role_audit (actor_user_id, action, role_id, detail)
  values (p_actor, 'role.delete', p_role, jsonb_build_object(
    'slug', v_old.slug, 'name', v_old.name,
    'permissions', to_jsonb(v_keys), 'members', v_members));
  return v_members;
end;
$$;

create or replace function public.member_role_set(
  p_actor uuid, p_user uuid, p_role uuid, p_grant boolean
) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_slug text;
  v_name text;
begin
  select r.slug, r.name into v_slug, v_name
    from public.roles r where r.id = p_role for key share;
  if not found then
    raise exception 'That role no longer exists' using errcode = 'P0002';
  end if;

  if p_grant then
    insert into public.user_roles (user_id, role_id, granted_by)
    values (p_user, p_role, p_actor)
    on conflict (user_id, role_id) do nothing;
    if not found then
      raise exception 'The account already has this role' using errcode = 'FB001';
    end if;
  else
    delete from public.user_roles ur
     where ur.user_id = p_user and ur.role_id = p_role;
    if not found then
      raise exception 'The account no longer has this role' using errcode = 'FB002';
    end if;
  end if;

  insert into public.role_audit
    (actor_user_id, action, role_id, target_user_id, detail)
  values (
    p_actor,
    case when p_grant then 'member_role.add' else 'member_role.remove' end,
    p_role, p_user, jsonb_build_object('slug', v_slug, 'name', v_name));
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
