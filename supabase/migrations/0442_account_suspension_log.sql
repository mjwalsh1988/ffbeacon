-- A history of suspensions (audit 1612). Lifting one clears suspended_at,
-- suspended_by and suspended_reason on account_signup_records, so without this
-- nothing says the account was ever suspended.
--
-- Access matrix
--   account_suspension_log    anon: none   authenticated: none   service_role: all
--   set_account_suspension()  anon: none   authenticated: none   service_role: execute
--
-- Rows are deleted with the account.

create table if not exists public.account_suspension_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  action text not null check (action in ('suspend', 'lift')),
  admin_user_id uuid references auth.users(id) on delete set null,
  reason text,
  created_at timestamptz not null default now()
);

create index if not exists account_suspension_log_user_idx
  on public.account_suspension_log (user_id, created_at desc);
create index if not exists account_suspension_log_admin_idx
  on public.account_suspension_log (admin_user_id);

alter table public.account_suspension_log enable row level security;
create policy account_suspension_log_service_role_all on public.account_suspension_log
  for all to service_role using (true) with check (true);
revoke all on table public.account_suspension_log from anon, authenticated;

comment on table public.account_suspension_log is
  'Service role only. Each suspension and each lift: who, when and why. A lift row has no reason; the suspend row before it does.';

-- Suspensions in force today, so lifting one does not lose it.
insert into public.account_suspension_log (user_id, action, admin_user_id, reason, created_at)
select r.user_id, 'suspend', r.suspended_by, r.suspended_reason, r.suspended_at
  from public.account_signup_records r
 where r.suspended_at is not null
   and not exists (
     select 1 from public.account_suspension_log l where l.user_id = r.user_id
   );

-- The change and its log row in one step, so neither happens alone. Returns
-- false when there is no record for the account.
create or replace function public.set_account_suspension(
  p_user_id uuid,
  p_suspend boolean,
  p_reason text,
  p_admin_id uuid
) returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_was_suspended boolean;
begin
  select suspended_at is not null into v_was_suspended
    from public.account_signup_records
   where user_id = p_user_id
     for update;
  if not found then return false; end if;

  update public.account_signup_records
     set suspended_at = case when p_suspend then now() end,
         suspended_by = case when p_suspend then p_admin_id end,
         suspended_reason = case when p_suspend then p_reason end,
         updated_at = now()
   where user_id = p_user_id;

  -- Lifting an account that is not suspended changes nothing worth recording.
  if p_suspend or v_was_suspended then
    insert into public.account_suspension_log (user_id, action, admin_user_id, reason)
    values (
      p_user_id,
      case when p_suspend then 'suspend' else 'lift' end,
      p_admin_id,
      case when p_suspend then p_reason end
    );
  end if;
  return true;
end;
$$;

revoke all on function public.set_account_suspension(uuid, boolean, text, uuid)
  from public, anon, authenticated;
grant execute on function public.set_account_suspension(uuid, boolean, text, uuid)
  to service_role;
