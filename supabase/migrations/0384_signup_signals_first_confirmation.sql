-- Migration 0384: sign-up signals are also kept at a late first confirmation
--
-- What this fixes
--   ensure_account_signup_record (migration 0383) stored request signals only
--   for an account created in the last hour. An email link creates the account
--   the moment the link is REQUESTED. Someone who asked for a link, left it,
--   and came back more than an hour later (with that link or a new one) was
--   past the hour by the time the site first saw them signed in, so the
--   address, country, network, user agent, trap field and form timing were all
--   dropped and the record stayed blank.
--
-- What changes
--   One function is replaced. Its signature, its grants and every other rule
--   are the same. Request signals are now stored when EITHER holds:
--     1. the account was created in the last hour (as before), or
--     2. the account's email was confirmed for the first time in the last
--        hour, and the account has never been seen signing in before that:
--        its record counts no sign-in, the last sign-in auth knows of (if any)
--        is within the hour, and the login log holds nothing older.
--   Case 2 is the completion of a sign-up that began earlier. The second half
--   of it keeps an established account out, whatever happens to its
--   confirmation time later.
--
--   Still true: only a null field is ever filled, and no value is overwritten.
--   The same-address and same-network counts look at the 24 hours before the
--   account was created in case 1, and the 24 hours before now in case 2,
--   because that is when the address was seen.
--
-- No table, column, policy or grant changes. Access stays service_role only.
--
-- Rollback note (no down migration ships):
--   re-run the ensure_account_signup_record definition from migration 0383.

create or replace function public.ensure_account_signup_record(
  p_user_id uuid,
  p_email_disposable boolean default null,
  p_address_hash text default null,
  p_country text default null,
  p_network_number integer default null,
  p_user_agent text default null,
  p_trap_filled boolean default null,
  p_seconds_to_submit integer default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_signup_at timestamptz;
  v_current_address text;
  v_current_network integer;
  v_login_count integer;
  v_last_login_at timestamptz;
  v_count_until timestamptz;
  v_fresh boolean;
  v_address text;
  v_country text;
  v_network integer;
  v_agent text;
  v_trap boolean;
  v_seconds integer;
  v_same_address integer;
  v_same_network integer;
begin
  if p_user_id is null then
    return;
  end if;

  perform public.backfill_account_signup_records(array[p_user_id], 1);

  select r.signup_at, r.signup_address_hash, r.signup_network_number,
         r.login_count, r.last_login_at
    into v_signup_at, v_current_address, v_current_network,
         v_login_count, v_last_login_at
    from public.account_signup_records r
   where r.user_id = p_user_id;
  -- No such account. Dropped, not raised: the caller has nothing to do with an
  -- error.
  if not found then
    return;
  end if;
  v_count_until := v_signup_at;

  -- Request signals describe the sign-up only while the sign-up is happening.
  -- For an established account first seen now, they describe today's visit, so
  -- they are left out and the sign-up fields stay null.
  v_fresh := v_signup_at > now() - interval '1 hour';
  if not v_fresh then
    -- An email link creates the account when the link is requested, which can
    -- be long before the link is followed. The sign-up is still happening when
    -- the email was first confirmed within the hour and the account has never
    -- been seen signing in before that.
    select coalesce(u.email_confirmed_at > now() - interval '1 hour', false)
      into v_fresh
      from auth.users u
     where u.id = p_user_id;
    -- A confirmation time can also be set afresh on an established account
    -- (an admin re-confirming it, say), and the login log only goes back 90
    -- days and is written best-effort. So the record itself must also show an
    -- account that has never been counted signing in and whose last sign-in
    -- known to auth, if any, is within the hour.
    v_fresh := coalesce(v_fresh, false)
      and v_login_count = 0
      and (v_last_login_at is null or v_last_login_at > now() - interval '1 hour')
      and not exists (
        select 1
          from public.account_login_events e
         where e.user_id = p_user_id
           and e.occurred_at <= now() - interval '1 hour'
      );
    -- The address is the one seen now, so the accounts beside it are counted
    -- in the 24 hours before now, not before the link was asked for.
    if v_fresh then
      v_count_until := now();
    end if;
  end if;
  if v_fresh then
    v_address := case when p_address_hash ~ '^[0-9a-f]{64}$' then p_address_hash end;
    v_country := case when p_country ~ '^[A-Z]{2}$' then p_country end;
    v_network := case when p_network_number > 0 then p_network_number end;
    v_agent := nullif(left(coalesce(p_user_agent, ''), 300), '');
    v_trap := p_trap_filled;
    v_seconds := case
      when p_seconds_to_submit is null then null
      else least(greatest(p_seconds_to_submit, 0), 86400)
    end;
  end if;

  if v_current_address is null and v_address is not null then
    select count(*) + 1 into v_same_address
      from public.account_signup_records r
     where r.signup_address_hash = v_address
       and r.user_id <> p_user_id
       and r.signup_at > v_count_until - interval '24 hours'
       and r.signup_at <= v_count_until;
  end if;
  if v_current_network is null and v_network is not null then
    select count(*) + 1 into v_same_network
      from public.account_signup_records r
     where r.signup_network_number = v_network
       and r.user_id <> p_user_id
       and r.signup_at > v_count_until - interval '24 hours'
       and r.signup_at <= v_count_until;
  end if;

  -- Every column keeps the value it has. Only a null is filled.
  update public.account_signup_records r
     set email_disposable = coalesce(r.email_disposable, p_email_disposable),
         signup_address_hash = coalesce(r.signup_address_hash, v_address),
         signup_country = coalesce(r.signup_country, v_country),
         signup_network_number = coalesce(r.signup_network_number, v_network),
         signup_user_agent = coalesce(r.signup_user_agent, v_agent),
         trap_filled = coalesce(r.trap_filled, v_trap),
         seconds_to_submit = coalesce(r.seconds_to_submit, v_seconds),
         same_address_accounts_24h = coalesce(r.same_address_accounts_24h, v_same_address),
         same_network_accounts_24h = coalesce(r.same_network_accounts_24h, v_same_network),
         updated_at = now()
   where r.user_id = p_user_id
     and (
       (r.email_disposable is null and p_email_disposable is not null)
       or (r.signup_address_hash is null and v_address is not null)
       or (r.signup_country is null and v_country is not null)
       or (r.signup_network_number is null and v_network is not null)
       or (r.signup_user_agent is null and v_agent is not null)
       or (r.trap_filled is null and v_trap is not null)
       or (r.seconds_to_submit is null and v_seconds is not null)
     );
end;
$$;

revoke all on function public.ensure_account_signup_record(uuid, boolean, text, text, integer, text, boolean, integer)
  from public, anon, authenticated;
grant execute on function public.ensure_account_signup_record(uuid, boolean, text, text, integer, text, boolean, integer)
  to service_role;

comment on function public.ensure_account_signup_record(uuid, boolean, text, text, integer, text, boolean, integer) is
  'Creates the account_signup_records row for one account if it is missing, then fills sign-up signals that are still null and never overwrites a value. Request signals are stored only for an account created in the last hour, or one whose email was first confirmed in the last hour and that has never been seen signing in before that. Counts same-address and same-network sign-ups in the prior 24 hours when the address or network is first stored. An unknown account is ignored. service_role EXECUTE only.';
