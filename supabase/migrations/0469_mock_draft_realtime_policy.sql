-- Who may listen to a mock draft room's private live channel (mock draft plan
-- section 7.1 and docs/mock-draft/research/realtime-and-limits.md). Additive.
--
-- Access matrix
--   realtime.messages, topic mock-draft:{room id}
--     anon: none
--     authenticated: select, for an open room they may be in, unless suspended
--     authenticated insert: none, so a browser can never forge an event
--     service_role and the database functions: all (they bypass RLS)
--   mock_draft_topic_open()
--     anon: none   authenticated: execute   service_role: none
--
-- mock_draft_topic_open keeps EXECUTE for authenticated. It is the one exception to
-- the rule that mock draft functions are service role only: a policy runs its
-- functions as the member who is joining, and without the grant nobody could join.
-- It takes no argument and reads the topic Realtime sets, so a direct call has no
-- topic, returns false and tells the caller nothing.
--
-- It fails closed: false for a missing or closed room, an unknown status, a topic
-- that is not a room, no signed-in member, or a suspended one. When the room is for
-- seated members only, it needs a seat or the room owner, in the lobby too.
--
-- On The Clock listens to postgres_changes on public channels. That does not read
-- realtime.messages, so this policy does not touch it.
--
-- Never run ALTER TABLE on realtime.messages: it belongs to Supabase.

create function public.mock_draft_topic_open()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
  and exists (
    select 1
    from public.mock_draft_rooms r
    where r.status in ('lobby', 'live', 'paused', 'complete')
      and r.closed_at is null
      and r.id = case
        when realtime.topic() ~ '^mock-draft:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
        then substr(realtime.topic(), 12)::uuid
      end
      and (
        r.watch = 'anyone'
        or r.owner_id = auth.uid()
        or exists (
          select 1
          from public.mock_draft_seats s
          where s.room_id = r.id
            and s.member_id = auth.uid()
        )
      )
  )
  and not exists (
    select 1
    from public.account_signup_records a
    where a.user_id = auth.uid()
      and a.suspended_at is not null
  )
$$;

revoke all on function public.mock_draft_topic_open() from public, anon, authenticated, service_role;
grant execute on function public.mock_draft_topic_open() to authenticated;

comment on function public.mock_draft_topic_open() is
  'Used by the policy on realtime.messages. True when the signed-in member may listen to the mock draft room named by the current Realtime topic. Must stay executable by authenticated.';

-- Receive events, and see who is present.
create policy mock_draft_messages_select on realtime.messages
  for select to authenticated
  using (
    extension in ('broadcast', 'presence')
    and (select public.mock_draft_topic_open())
  );
