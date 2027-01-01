-- Roles, the permissions each role carries, who holds which role, and a record
-- of every change (mock draft plan section 11).
--
-- Permission keys are the typed list in lib/permissions/keys.ts. The database
-- only checks their shape; the application refuses a key that is not listed.
-- user_preferences.is_admin (migrations 0018 and 0133) stays the owner flag and
-- is not stored here: nothing in these tables can grant it.
--
-- Access matrix
--   roles              anon: none   authenticated: none   service_role: all
--   role_permissions   anon: none   authenticated: none   service_role: all
--   user_roles         anon: none   authenticated: none   service_role: all
--   role_audit         anon: none   authenticated: none   service_role: all
--
-- Deleting an account removes its roles. The audit rows stay, with the account
-- reference cleared. role_audit.role_id has no foreign key so that the history
-- of a deleted role survives it.

create table if not exists public.roles (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique
    check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 2 and 40),
  name text not null check (char_length(btrim(name)) between 1 and 40),
  description text not null default '' check (char_length(description) <= 200),
  badge_style text not null check (
    badge_style in (
      'mark_full',
      'mark_outline',
      'tag_violet',
      'tag_lamp',
      'tag_flare',
      'tag_outline'
    )
  ),
  badge_label text not null check (char_length(btrim(badge_label)) between 1 and 20),
  sort_order integer not null default 100,
  is_system boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.role_permissions (
  role_id uuid not null references public.roles(id) on delete cascade,
  permission_key text not null
    check (
      permission_key ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$'
      and char_length(permission_key) <= 64
    ),
  primary key (role_id, permission_key)
);

create table if not exists public.user_roles (
  user_id uuid not null references auth.users(id) on delete cascade,
  role_id uuid not null references public.roles(id) on delete cascade,
  granted_by uuid references auth.users(id) on delete set null,
  granted_at timestamptz not null default now(),
  primary key (user_id, role_id)
);

create index if not exists user_roles_role_idx
  on public.user_roles (role_id);
create index if not exists user_roles_granted_by_idx
  on public.user_roles (granted_by);

create table if not exists public.role_audit (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  action text not null
    check (action ~ '^[a-z_]+(\.[a-z_]+)*$' and char_length(action) <= 64),
  role_id uuid,
  target_user_id uuid references auth.users(id) on delete set null,
  detail jsonb not null default '{}'::jsonb
);

create index if not exists role_audit_created_idx
  on public.role_audit (created_at desc, id);
create index if not exists role_audit_actor_idx
  on public.role_audit (actor_user_id);
create index if not exists role_audit_target_idx
  on public.role_audit (target_user_id);

alter table public.roles enable row level security;
create policy roles_service_role_all on public.roles
  for all to service_role using (true) with check (true);
revoke all on table public.roles from anon, authenticated;
grant all on table public.roles to service_role;

alter table public.role_permissions enable row level security;
create policy role_permissions_service_role_all on public.role_permissions
  for all to service_role using (true) with check (true);
revoke all on table public.role_permissions from anon, authenticated;
grant all on table public.role_permissions to service_role;

alter table public.user_roles enable row level security;
create policy user_roles_service_role_all on public.user_roles
  for all to service_role using (true) with check (true);
revoke all on table public.user_roles from anon, authenticated;
grant all on table public.user_roles to service_role;

alter table public.role_audit enable row level security;
create policy role_audit_service_role_all on public.role_audit
  for all to service_role using (true) with check (true);
revoke all on table public.role_audit from anon, authenticated;
grant all on table public.role_audit to service_role;

comment on table public.roles is
  'Service role only. Named roles and the badge each one shows. System roles ship with the site.';
comment on table public.role_permissions is
  'Service role only. The permission keys a role carries, from lib/permissions/keys.ts.';
comment on table public.user_roles is
  'Service role only. Which members hold which role, and who granted it.';
comment on table public.role_audit is
  'Service role only. Who changed a role or a grant, when, and what changed.';

-- The two system roles.
insert into public.roles
  (slug, name, description, badge_style, badge_label, sort_order, is_system)
values
  ('admin', 'Admin', 'Runs FF Beacon.', 'mark_full', 'Admin', 0, true),
  ('staff', 'Staff', 'Helps run FF Beacon.', 'mark_outline', 'Staff', 10, true)
on conflict (slug) do nothing;

insert into public.role_permissions (role_id, permission_key)
select r.id, k.permission_key
  from public.roles r
  join (
    values
      ('admin', 'mock_draft.publish_board'),
      ('admin', 'mock_draft.moderate_chat'),
      ('admin', 'mock_draft.manage_rooms'),
      ('admin', 'members.show_badge'),
      ('staff', 'members.show_badge'),
      ('staff', 'mock_draft.publish_board'),
      ('staff', 'mock_draft.moderate_chat')
  ) as k(slug, permission_key) on k.slug = r.slug
on conflict (role_id, permission_key) do nothing;
