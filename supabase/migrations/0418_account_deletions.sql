-- Migration 0418: the record of an account deletion, and no writes from an
-- account that is gone.
--
-- account_deletions
--   One row per deleted account, written by lib/account-deletion/delete-account.ts
--   before anything is cleared. It says that a deletion happened, when, which admin
--   did it, and how far it got. It also lets an admin finish one whose last pass
--   failed, when the account itself can no longer be read.
--   No email address and no name. The order ids are there only so the last pass can
--   find the order files. They are emptied when the deletion finishes, because an
--   order must not stay tied to the old account id.
--   account_id has no foreign key: the account it names is gone.
--
-- Access matrix
--   account_deletions   anon           : none
--                       authenticated  : none
--                       service_role   : ALL (the admin delete page and action)
--   account_is_active() : grants unchanged from 0393 (authenticated, service_role)
--
-- account_is_active()
--   The restrictive policies of 0393 and 0403 ask it before every write through the
--   API, photo uploads included. A session token stays valid for a while after its
--   account is deleted, so the function now also answers no when the account does not
--   exist. It tells a caller only about the caller's own account, as before.
--
-- Additive. Apply BEFORE the code deploys: the delete page needs the table. The code
-- that is live now does not use it, and every live account gets the same answer.

create table if not exists public.account_deletions (
  account_id uuid primary key,
  admin_id uuid references auth.users(id) on delete set null,
  state text not null default 'started'
    check (state in ('started', 'finished', 'last_pass_failed')),
  -- The step that failed last, in plain words. Null when none has.
  failed_step text,
  order_ids uuid[] not null default '{}',
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

create index if not exists account_deletions_admin_id_idx
  on public.account_deletions (admin_id);

alter table public.account_deletions enable row level security;

drop policy if exists account_deletions_service_role_all on public.account_deletions;
create policy account_deletions_service_role_all
  on public.account_deletions
  for all
  to service_role
  using (true)
  with check (true);

revoke all on table public.account_deletions from public, anon, authenticated;
grant all on table public.account_deletions to service_role;

comment on table public.account_deletions is
  'One row per account deletion: the old account id, the admin, when, and whether it finished. No email address or name. Order ids only until it finishes. Service role only.';

create or replace function public.account_is_active()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from auth.users
    where id = (select auth.uid())
  )
  and not exists (
    select 1
    from public.account_signup_records
    where user_id = (select auth.uid())
      and suspended_at is not null
  );
$function$;

-- Supabase keeps a named grant unless each role is revoked by name.
revoke execute on function public.account_is_active() from public, anon, authenticated;
grant execute on function public.account_is_active() to authenticated, service_role;
