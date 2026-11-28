-- Migration 0383: account sign-up records, login events and league access suspension
--
-- What this backs
--   The computed league pages need a free account (lib/league-locked-pages.ts),
--   so the next thing a scraper can do is create throwaway accounts. These two
--   tables record, quietly and on the server only, what the site saw when an
--   account was created and how it has used league pages since, so a fake or
--   abusive account can be recognized later by an admin (/admin/system/accounts)
--   or by an assistant querying the tables. Nothing here blocks anybody. The
--   one switch with an effect is suspended_at, which an admin sets by hand and
--   which closes league pages only.
--
--   No raw IP address is ever stored. The address columns hold the same salted
--   SHA-256 the league page budget and the rate limiter key on
--   (lib/league-view-gate.ts, lib/rate-limit-actor.ts), as bare hex. Prefix it
--   with 'ip:' to match a rate limit ledger key.
--
--   account_signup_records
--     ONE ROW PER ACCOUNT, updated in place. Sign-up signals (method, email
--     domain, hashed address, country, network number, user agent, the form's
--     trap field and timing), the last login, running league page counters and
--     the suspension. The league ids an account has opened are kept in a text
--     array capped at 60, so distinct_leagues stops at 60 (read it as "60 or
--     more") while league_views_total keeps counting.
--     email_disposable is null until the app has checked the domain against its
--     list (lib/account-tracking/disposable-email-domains.ts). A row created
--     here in SQL, from auth.users alone, starts null.
--   account_login_events
--     A bounded log for "show me recent logins". At most one row per account
--     per minute, and the league-view-alerts cron deletes rows older than 90
--     days on every run.
--
--   backfill_account_signup_records(p_user_ids, p_limit)
--     Creates the missing record for each given account (or for up to p_limit
--     accounts that have none) from what auth already knows: created_at, the
--     provider, whether a password is set, the email domain and
--     last_sign_in_at. Address fields stay null. Returns how many it created.
--   ensure_account_signup_record(...)
--     Creates the record if missing, then fills in sign-up signals that are
--     STILL NULL. It never overwrites a value. Request signals are only stored
--     for an account created in the last hour, because for an older account
--     they describe today's visit and not the sign-up.
--   record_account_login(...)
--     Bumps login_count and last_login_* and adds one login event (skipped when
--     the account already has one in the last minute).
--   add_account_league_activity(p_batch)
--     Adds a batch of league page activity, one element per account, in a
--     single call: views, cap refusals and the league ids opened. The app
--     buffers in memory and calls this at most every 30 seconds per server
--     instance, never once per page view.
--   account_emails(p_user_ids)
--     Email addresses for the accounts on one admin page. This is the only way
--     the admin page reads auth.users, and it is service role only.
--
-- Access matrix (both tables are internal)
--   anon          : none
--   authenticated : none
--   service_role  : ALL (server code only: the auth callback, the login server
--                   actions, the league page recorder, the league-view-alerts
--                   cron and the admin page)
--   client writes : BLOCKED
--
--   All five functions: EXECUTE for service_role only. Revoked from public,
--   anon and authenticated BY NAME, because a bare revoke from public leaves
--   Supabase's own grants to anon and authenticated in place.
--
-- Rollback note (no down migration ships):
--   drop function if exists public.account_emails(uuid[]);
--   drop function if exists public.add_account_league_activity(jsonb);
--   drop function if exists public.record_account_login(uuid, text, text, text, integer, text);
--   drop function if exists public.ensure_account_signup_record(uuid, boolean, text, text, integer, text, boolean, integer);
--   drop function if exists public.backfill_account_signup_records(uuid[], integer);
--   drop table if exists public.account_login_events;
--   drop table if exists public.account_signup_records;

-- ---------------------------------------------------------------------------
-- One row per account
-- ---------------------------------------------------------------------------

create table if not exists public.account_signup_records (
  user_id uuid primary key references auth.users(id) on delete cascade,
  signup_at timestamptz not null,
  signup_method text not null default 'unknown'
    check (signup_method in ('password', 'magic_link', 'google', 'discord', 'unknown')),
  email_domain text,
  -- Null until the app has checked the domain against its list.
  email_disposable boolean,
  -- Salted SHA-256 of the address, hex. Never the address.
  signup_address_hash text,
  signup_country text,
  signup_network_number integer,
  signup_user_agent text,
  -- The hidden field on the sign-up form. Null when the form did not report.
  trap_filled boolean,
  seconds_to_submit integer,
  -- Accounts created from the same hashed address (or network number) in the
  -- 24 hours up to this sign-up, this one included. Computed once, when the
  -- address is first stored.
  same_address_accounts_24h integer,
  same_network_accounts_24h integer,
  last_login_at timestamptz,
  last_login_method text,
  last_login_address_hash text,
  last_login_country text,
  last_login_network_number integer,
  login_count integer not null default 0 check (login_count >= 0),
  league_views_total integer not null default 0 check (league_views_total >= 0),
  -- Views in the 24 hours after signup_at.
  league_views_first_day integer not null default 0 check (league_views_first_day >= 0),
  -- cardinality(league_ids_seen), so it stops at 60.
  distinct_leagues integer not null default 0 check (distinct_leagues >= 0),
  league_ids_seen text[] not null default '{}',
  cap_refusals integer not null default 0 check (cap_refusals >= 0),
  last_league_view_at timestamptz,
  suspended_at timestamptz,
  suspended_by uuid references auth.users(id) on delete set null,
  suspended_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists account_signup_records_signup_at_idx
  on public.account_signup_records (signup_at desc);

create index if not exists account_signup_records_address_idx
  on public.account_signup_records (signup_address_hash, signup_at)
  where signup_address_hash is not null;

-- The league page gate reads only the suspended ids, once a minute per server
-- instance.
create index if not exists account_signup_records_suspended_idx
  on public.account_signup_records (user_id)
  where suspended_at is not null;

alter table public.account_signup_records enable row level security;

drop policy if exists account_signup_records_service_role_all
  on public.account_signup_records;
create policy account_signup_records_service_role_all
  on public.account_signup_records
  for all
  to service_role
  using (true)
  with check (true);

revoke all on table public.account_signup_records from public, anon, authenticated;

comment on table public.account_signup_records is
  'One row per account: what the site saw at sign-up (method, email domain, salted address hash, country, network number, user agent, form trap and timing), the last login, running league page counters and an admin-set league access suspension. Advisory only, except suspended_at. No raw IP address. Service-role only. Admin page at /admin/system/accounts.';

-- ---------------------------------------------------------------------------
-- Recent logins
-- ---------------------------------------------------------------------------

create table if not exists public.account_login_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  occurred_at timestamptz not null default now(),
  method text not null,
  address_hash text,
  country text,
  network_number integer,
  user_agent text
);

create index if not exists account_login_events_occurred_at_idx
  on public.account_login_events (occurred_at desc);

create index if not exists account_login_events_user_id_idx
  on public.account_login_events (user_id, occurred_at desc);

alter table public.account_login_events enable row level security;

drop policy if exists account_login_events_service_role_all
  on public.account_login_events;
create policy account_login_events_service_role_all
  on public.account_login_events
  for all
  to service_role
  using (true)
  with check (true);

revoke all on table public.account_login_events from public, anon, authenticated;

comment on table public.account_login_events is
  'Bounded log of sign-ins: at most one row per account per minute, pruned to 90 days by the league-view-alerts cron. Address is a salted hash, never the address. Service-role only.';

-- ---------------------------------------------------------------------------
-- Create missing records from what auth already knows
-- ---------------------------------------------------------------------------

create or replace function public.backfill_account_signup_records(
  p_user_ids uuid[] default null,
  p_limit integer default 500
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 500), 1), 2000);
  v_created integer := 0;
begin
  insert into public.account_signup_records
    (user_id, signup_at, signup_method, email_domain, last_login_at)
  select
    u.id,
    u.created_at,
    case
      when u.raw_app_meta_data ->> 'provider' in ('google', 'discord')
        then u.raw_app_meta_data ->> 'provider'
      when u.raw_app_meta_data ->> 'provider' = 'email'
        and coalesce(u.encrypted_password, '') <> '' then 'password'
      when u.raw_app_meta_data ->> 'provider' = 'email' then 'magic_link'
      else 'unknown'
    end,
    nullif(left(lower(split_part(coalesce(u.email, ''), '@', 2)), 255), ''),
    u.last_sign_in_at
  from auth.users u
  where u.created_at is not null
    and (p_user_ids is null or u.id = any (p_user_ids))
    and not exists (
      select 1 from public.account_signup_records r where r.user_id = u.id
    )
  order by u.created_at asc
  limit v_limit
  on conflict (user_id) do nothing;

  get diagnostics v_created = row_count;
  return v_created;
end;
$$;

revoke all on function public.backfill_account_signup_records(uuid[], integer)
  from public, anon, authenticated;
grant execute on function public.backfill_account_signup_records(uuid[], integer)
  to service_role;

comment on function public.backfill_account_signup_records(uuid[], integer) is
  'Creates the missing account_signup_records row for the given accounts, or for up to p_limit accounts (clamped to 1 through 2000) that have none, from auth.users: created_at, provider, email domain, last_sign_in_at. Address fields stay null. Returns the number created. Idempotent. service_role EXECUTE only.';

-- ---------------------------------------------------------------------------
-- Ensure the record, and fill sign-up signals that are still null
-- ---------------------------------------------------------------------------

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

  select r.signup_at, r.signup_address_hash, r.signup_network_number
    into v_signup_at, v_current_address, v_current_network
    from public.account_signup_records r
   where r.user_id = p_user_id;
  -- No such account. Dropped, not raised: the caller has nothing to do with an
  -- error.
  if not found then
    return;
  end if;

  -- Request signals describe the sign-up only when the account is new. For an
  -- older account first seen now, they describe today's visit, so they are
  -- left out and the sign-up fields stay null.
  v_fresh := v_signup_at > now() - interval '1 hour';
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
       and r.signup_at > v_signup_at - interval '24 hours'
       and r.signup_at <= v_signup_at;
  end if;
  if v_current_network is null and v_network is not null then
    select count(*) + 1 into v_same_network
      from public.account_signup_records r
     where r.signup_network_number = v_network
       and r.user_id <> p_user_id
       and r.signup_at > v_signup_at - interval '24 hours'
       and r.signup_at <= v_signup_at;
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
  'Creates the account_signup_records row for one account if it is missing, then fills sign-up signals that are still null and never overwrites a value. Request signals are stored only for an account created in the last hour. Counts same-address and same-network sign-ups in the prior 24 hours when the address or network is first stored. An unknown account is ignored. service_role EXECUTE only.';

-- ---------------------------------------------------------------------------
-- One login
-- ---------------------------------------------------------------------------

create or replace function public.record_account_login(
  p_user_id uuid,
  p_method text,
  p_address_hash text default null,
  p_country text default null,
  p_network_number integer default null,
  p_user_agent text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_method text := case
    when p_method in ('password', 'magic_link', 'google', 'discord') then p_method
    else 'unknown'
  end;
  v_address text := case when p_address_hash ~ '^[0-9a-f]{64}$' then p_address_hash end;
  v_country text := case when p_country ~ '^[A-Z]{2}$' then p_country end;
  v_network integer := case when p_network_number > 0 then p_network_number end;
  v_agent text := nullif(left(coalesce(p_user_agent, ''), 300), '');
begin
  if p_user_id is null then
    return;
  end if;

  perform public.backfill_account_signup_records(array[p_user_id], 1);

  update public.account_signup_records r
     set last_login_at = now(),
         last_login_method = v_method,
         last_login_address_hash = v_address,
         last_login_country = v_country,
         last_login_network_number = v_network,
         login_count = least(r.login_count::bigint + 1, 2147483647)::integer,
         updated_at = now()
   where r.user_id = p_user_id;
  -- No such account.
  if not found then
    return;
  end if;

  -- At most one event per account per minute, so a login loop cannot grow the
  -- log by more than 1,440 rows a day per account.
  if not exists (
    select 1
      from public.account_login_events e
     where e.user_id = p_user_id
       and e.occurred_at > now() - interval '60 seconds'
  ) then
    insert into public.account_login_events
      (user_id, method, address_hash, country, network_number, user_agent)
    values (p_user_id, v_method, v_address, v_country, v_network, v_agent);
  end if;
end;
$$;

revoke all on function public.record_account_login(uuid, text, text, text, integer, text)
  from public, anon, authenticated;
grant execute on function public.record_account_login(uuid, text, text, text, integer, text)
  to service_role;

comment on function public.record_account_login(uuid, text, text, text, integer, text) is
  'Records one sign-in: bumps login_count and last_login_* on the account record (creating the record if missing) and adds one account_login_events row unless the account has one in the last minute. An unknown account is ignored. service_role EXECUTE only.';

-- ---------------------------------------------------------------------------
-- A batch of league page activity
-- ---------------------------------------------------------------------------

create or replace function public.add_account_league_activity(p_batch jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  if p_batch is null or jsonb_typeof(p_batch) <> 'array' then
    return;
  end if;

  select array_agg(distinct (e.item ->> 'user_id')::uuid)
    into v_ids
    from jsonb_array_elements(p_batch) with ordinality e(item, n)
   where e.n <= 500
     and jsonb_typeof(e.item) = 'object'
     and (e.item ->> 'user_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  if v_ids is null then
    return;
  end if;

  -- An account with a long-lived session may never have passed the auth
  -- callback since this shipped. Its record is created here so its views count.
  perform public.backfill_account_signup_records(v_ids, 500);

  update public.account_signup_records r
     set league_views_total =
           least(r.league_views_total::bigint + i.views, 2147483647)::integer,
         league_views_first_day = case
           when now() < r.signup_at + interval '24 hours'
             then least(r.league_views_first_day::bigint + i.views, 2147483647)::integer
           else r.league_views_first_day
         end,
         cap_refusals = least(r.cap_refusals::bigint + i.refusals, 2147483647)::integer,
         league_ids_seen = m.merged,
         distinct_leagues = cardinality(m.merged),
         last_league_view_at = now(),
         updated_at = now()
    from (
      select distinct on ((e.item ->> 'user_id')::uuid)
             (e.item ->> 'user_id')::uuid as user_id,
             case when e.item ->> 'views' ~ '^[0-9]{1,6}$'
               then (e.item ->> 'views')::integer else 0 end as views,
             case when e.item ->> 'refusals' ~ '^[0-9]{1,6}$'
               then (e.item ->> 'refusals')::integer else 0 end as refusals,
             case when jsonb_typeof(e.item -> 'league_ids') = 'array'
               then e.item -> 'league_ids' else '[]'::jsonb end as league_ids
        from jsonb_array_elements(p_batch) with ordinality e(item, n)
       where e.n <= 500
         and jsonb_typeof(e.item) = 'object'
         and (e.item ->> 'user_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       order by (e.item ->> 'user_id')::uuid, e.n
    ) i
    join public.account_signup_records cur on cur.user_id = i.user_id
    cross join lateral (
      -- The ids already held keep their place, new ones follow in the order
      -- they were opened, and the list stops at 60.
      select coalesce(array_agg(d.id order by d.ord), '{}'::text[]) as merged
        from (
          select u.id, min(u.ord) as ord
            from (
              select t.id, t.n as ord
                from unnest(cur.league_ids_seen) with ordinality t(id, n)
              union all
              select j.id, 100000 + j.n
                from jsonb_array_elements_text(i.league_ids) with ordinality j(id, n)
               where j.n <= 60
                 and j.id ~ '^[0-9]{1,24}$'
            ) u
           group by u.id
           order by min(u.ord)
           limit 60
        ) d
    ) m
   where r.user_id = i.user_id
     and (i.views > 0 or i.refusals > 0);
end;
$$;

revoke all on function public.add_account_league_activity(jsonb)
  from public, anon, authenticated;
grant execute on function public.add_account_league_activity(jsonb)
  to service_role;

comment on function public.add_account_league_activity(jsonb) is
  'Adds a batch of league page activity to account_signup_records in one call. p_batch is an array of up to 500 objects: user_id, views, refusals and league_ids. First-day views are those within 24 hours of signup_at. The league id list is capped at 60, so distinct_leagues stops there while the view counts keep growing. Malformed elements are ignored. service_role EXECUTE only.';

-- ---------------------------------------------------------------------------
-- Email addresses for one admin page
-- ---------------------------------------------------------------------------

create or replace function public.account_emails(p_user_ids uuid[])
returns table (user_id uuid, email text)
language sql
stable
security definer
set search_path = ''
as $$
  select u.id, u.email::text
    from auth.users u
   where u.id = any (p_user_ids)
   limit 1000;
$$;

revoke all on function public.account_emails(uuid[])
  from public, anon, authenticated;
grant execute on function public.account_emails(uuid[])
  to service_role;

comment on function public.account_emails(uuid[]) is
  'Email addresses for up to 1000 given account ids, for the admin accounts page. Reads auth.users, so it is service_role EXECUTE only and is never called from a client.';
