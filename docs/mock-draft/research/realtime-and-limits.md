# Realtime and platform limits (MD-T002, MD-T003)

Researched and tested 2026-12-30 (Eastern) against project
cilvpyivysjxpxbudkfa. Installed client: supabase-js and realtime-js 2.105.4.
Corrected the same day from the review in
docs/mock-draft/reports/MD-T002-review.md.

Verdict: use a private Broadcast channel per room, as plan section 7.1 says.
The main step still unproven is a real signed-in member joining over a
websocket (see "Unproven").

## Rules every builder must follow

1. The policy helper keeps EXECUTE for `authenticated` and returns false for a
   suspended member. Binds MD-T039.
2. Room status is lobby, live, paused or complete, the plan's values. Closed is
   not a status: it is a `closed_at timestamptz` column on `mock_draft_rooms`,
   null while the room is open. The helper fails closed: it needs a status on
   the allow-list and a null `closed_at`. Binds the rooms table migration (in
   MD-T030 to MD-T037), MD-T038, MD-T039 and MD-T041.
3. Members get no INSERT policy for broadcast. The only insert policy names
   `presence`. Binds MD-T039.
4. `realtime.send` swallows errors, so a commit does not prove an event went
   out. The commit function refuses a null room id before sending (MD-T038).
   The browser also runs a slow version check every 20 to 30 s while visible
   (MD-T052).
5. Access is fixed at join and re-checked only when the token is refreshed. A
   closed room, or a member who may no longer be there, is told by a `state`
   event and by the server refusing state. Never put anything in a payload
   that such a member must not see. Binds MD-T038, MD-T041 and MD-T052.
6. Await the removal of an old channel before creating one for the same topic.
   Binds MD-T052.
7. Build a new channel after CLOSED. Stop polling on every SUBSCRIBED. Binds
   MD-T052.
8. Remove the channel and clear room state on SIGNED_OUT or a change of user.
   Binds MD-T052.
9. A late state response never overwrites newer events: compare versions.
   Binds MD-T052, and MD-T041 returns the version with the state.
10. The server issues the presence key, but the browser chooses what it really
    sends. Never trust a presence key or presence state from the browser.
    Binds MD-T041 and MD-T052.
11. The room uuid is a secret. Never put it in a URL, a share image, an
    analytics event or a page served to a signed-out visitor. Binds MD-T041
    and MD-T052.
12. The message quota is counted per receiver. Binds MD-T038 and MD-T052: send
    no events the room does not need.
13. Every channel sets `private: true`, and a test asserts it. Binds MD-T052.

## Things that change the plan

1. The policy helper must be executable by `authenticated`. Plan section 15
   and agent-rules.md say to revoke it from authenticated. Tested: with that
   revoke the policy fails with 42501 "permission denied for function", so no
   member could join. The helper below takes no argument and reads
   `realtime.topic()`, so it takes no caller-supplied room id. With an empty
   topic it returned false.
2. `realtime.send` never raises, except for a canceled query or a failed
   assertion. It catches every other error and logs the warning
   `WarnSendingBroadcastMessage`. The pick still commits and no event goes out.
   So an event proves a commit, but a commit does not prove an event. A
   statement timeout inside the send aborts the whole commit, which is the safe
   outcome. A null topic is swallowed too (tested: no error), so a null room id
   loses the event silently. The commit function must check that the room id is
   not null before sending.
3. Because of point 2, a version gap is only noticed when a later event
   arrives. If the last event is lost, nothing shows it. The room needs a slow
   version check (suggested: every 20 to 30 s while visible) as well as the
   gap check, the reconnect check and the deadline tick.
4. `realtime.messages` is split into daily partitions. The docs say a
   websocket client connecting creates them and `realtime.send` does not. With
   no partition for the day, the insert fails and point 2 hides it. On this
   project partitions existed about three days ahead of the last socket
   connection, as seen on 2026-12-30. An empty room moved by the worker may
   therefore log warnings; no one is listening, and the next visitor loads
   state, so nothing is lost.
5. The read check happens at join, the write check at the first message sent,
   which here is the first `track`. Both are cached for the connection and run
   again on each new token. Closing a room or suspending an account takes
   effect at the next join or token refresh, so an open socket can keep
   receiving for up to the token lifetime. Opening a seat or muting a member
   never stops them receiving. The plan has no action that removes a person
   from a room. On close, send a `state` event that says the room is closed,
   have the state route refuse it, and have the browser leave.
6. Do not turn off "Allow public access" in the Realtime settings. On the
   Clock uses a channel without `private: true`, and it would be refused. The
   Supabase docs recommend turning it off to enforce private channels, which
   does not suit this project. While it is on, anyone with the publishable key
   can open a public channel with the room's name. It cannot reach private
   members: the docs say a private broadcast reaches only private channels. A
   test must assert that the hook always sets `private: true`.

## Who can receive

Any signed-in member who is not suspended and has the room id can receive on
an open room. That matches plan 12.1, which has no per-room member list. The
room id is therefore a secret (rule 11).

## Database facts (live project)

- `realtime.send(payload jsonb, event text, topic text, private boolean
  default true) returns void`. Not SECURITY DEFINER. It inserts into
  `realtime.messages` with extension `broadcast`, and adds an `id` to an
  object payload that has none. The insert is wrapped in
  `EXCEPTION WHEN OTHERS THEN RAISE WARNING`.
- `realtime.topic() returns text` exists. It reads the `realtime.topic`
  setting and gives null when empty.
- `realtime.messages`: RLS on, zero policies, owned by
  `supabase_realtime_admin`. Never write ALTER TABLE on it: the docs say it
  fails with "must be owner". CREATE POLICY works as postgres (tested).
- `realtime.messages.extension` is `broadcast` or `presence`. The docs also
  describe `persistence`, for messages a client asks to store. The insert
  policy below already refuses it. Never widen the insert policy to cover it.
- `postgres` and `service_role` bypass RLS. A SECURITY DEFINER function with
  an empty search_path, called as service_role, stored its message (tested).
- Database broadcasts are stored for up to 72 hours, then the partition is
  dropped. The largest test payload stored was 190 bytes.
- Private channels can replay stored database broadcasts (`since`, up to 100
  messages, supabase-js 2.74 or later). Not used: the state request already
  closes gaps and has no 100-message ceiling.

## Recommended SQL for MD-T039

Needs `mock_draft_rooms (id uuid primary key, status text, closed_at
timestamptz)` first, and the existing `account_signup_records`.

What was tested in rolled-back transactions: the helper body below without the
`closed_at` line (member in a live room true, suspended member false, closed
room false), and the policies, under proof names with an earlier
text-comparison form of the helper. The `closed_at` line has not been run.
MD-T039 must test a room closed by the real close action. If the rooms
migration records closing another way, the helper must test that instead, and
must still fail closed.

```sql
create function public.mock_draft_topic_open()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.mock_draft_rooms r
    where r.status in ('lobby', 'live', 'paused', 'complete')
      and r.closed_at is null
      and r.id = case
        when realtime.topic() ~ '^mock-draft:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
        then substr(realtime.topic(), 12)::uuid
      end
  )
  and auth.uid() is not null
  and not exists (
    select 1
    from public.account_signup_records a
    where a.user_id = auth.uid()
      and a.suspended_at is not null
  )
$$;

revoke execute on function public.mock_draft_topic_open() from public, anon, authenticated;
-- Required: a policy runs its functions as the member who is joining.
grant execute on function public.mock_draft_topic_open() to authenticated;

-- Receive picks and chat, and see who is present.
create policy mock_draft_messages_select on realtime.messages
  for select to authenticated
  using (
    extension in ('broadcast', 'presence')
    and (select public.mock_draft_topic_open())
  );

-- Announce own presence. No broadcast insert policy, so no forged events.
create policy mock_draft_presence_insert on realtime.messages
  for insert to authenticated
  with check (
    extension = 'presence'
    and (select public.mock_draft_topic_open())
  );
```

The presence key and the presence state are both chosen by the browser. The
server issues each member a key, but nothing forces the browser to use it, and
everyone in the room can read every key, so a member can join under another
member's key and appear as them. Use presence only for "is a tab open". Names,
badges and seats come from the server. Nothing on the server may use presence.
Autopick, nobody-present and auto-pause use `last_seen_at` from the heartbeat
route.

Sending, inside the function that commits the change:

```sql
if p_room_id is null then
  raise exception 'mock draft room id is required';
end if;

perform realtime.send(
  jsonb_build_object('v', v_version, 'pick_no', v_pick_no),
  'pick',
  'mock-draft:' || p_room_id::text,
  true
);
```

## Client join code

`private: true` is required. `setAuth()` must finish before the join, or the
join goes out as anon. On the Clock already does this
(app/tools/on-the-clock/on-the-clock-client.tsx, line 2328). Load the Supabase
client with a dynamic import, as On the Clock does, to keep it out of first
load (PERF-T031; plan section 16 sets a 250 kB target).

Token facts:

- Call `setAuth()` with no argument. That does not keep automatic refresh
  working for the life of the page: supabase-js itself calls `setAuth(token)`
  on SIGNED_IN and TOKEN_REFRESHED, which sets the manual flag, and the
  heartbeat then stops fetching tokens.
- auth-js stops its refresh timer while the tab is hidden.
- When the token expires the server sends a `system` error and then
  `phx_close` (docs, Realtime protocol). The client clears its rejoin timer on
  close, so there is no automatic rejoin. CHANNEL_ERROR and TIMED_OUT do
  retry.
- On SIGNED_OUT supabase-js calls `setAuth()`, which falls back to the
  publishable key. The server silently ignores tokens that start with `sb_`,
  so the member's old token stays in force on the open channel until it
  expires.

Rules for the hook:

- `channel(topic)` returns the existing channel while the old one is still
  leaving, and `subscribe()` on it does nothing and never calls its callback.
  Keep the promise from `removeChannel` at module level per topic, await it
  before calling `channel()` for that topic, then check `canceled` again. This
  covers React strict mode, signing in again and a quick leave and re-entry. A
  counter in the channel name is not possible, because the policy matches the
  exact name.
- No status within 10 s of joining: poll.
- CLOSED while not canceled: poll, then build a new channel (await
  `setAuth()`, `channel()`, `subscribe()`) with backoff, and at once when the
  tab becomes visible.
- CHANNEL_ERROR or TIMED_OUT: poll and let the client retry.
- SUBSCRIBED can fire more than once. Each time: stop polling, `track`,
  refetch state.
- Listen for SIGNED_OUT and for a change of user id: remove the channel, clear
  room state and show the signed-out notice.
- When the state route refuses the room (closed, or the member may no longer
  be there), leave: stop polling, remove the channel and say why. A `state`
  event that says the room is closed does the same.

The sample below follows these rules. It has not been run.

```ts
// Module level: the channel removal still in flight for each topic.
const removals = new Map<string, Promise<unknown>>();

// Inside the hook.
useEffect(() => {
  const topic = `mock-draft:${roomId}`;
  let canceled = false;
  let attempt = 0;
  let supabase: ReturnType<
    typeof import("@/lib/supabase/client").createClient
  > | null = null;
  let channel: RealtimeChannel | null = null;
  let joinTimer: number | undefined;
  let retryTimer: number | undefined;
  let stopAuthListener: (() => void) | undefined;

  const dropChannel = () => {
    window.clearTimeout(joinTimer);
    if (!supabase || !channel) return;
    const old = channel;
    channel = null; // its late CLOSED status is now ignored
    removals.set(topic, supabase.removeChannel(old));
  };

  const stop = () => {
    canceled = true;
    window.clearTimeout(retryTimer);
    stopPolling();
    dropChannel();
  };

  const join = async () => {
    if (!supabase) {
      const { createClient } = await import("@/lib/supabase/client");
      if (canceled) return;
      if (!supabase) {
        supabase = createClient();
        const { data } = supabase.auth.onAuthStateChange((event, session) => {
          if (event === "SIGNED_OUT" || (session && session.user.id !== userId)) {
            stop();
            onSignedOut(); // clears room state and shows the notice
          }
        });
        stopAuthListener = () => data.subscription.unsubscribe();
      }
    }
    await removals.get(topic);
    if (canceled) return;
    await supabase.realtime.setAuth();
    if (canceled || channel) return;

    const next = supabase.channel(topic, {
      config: { private: true, presence: { key: memberKey } },
    });
    channel = next;
    for (const event of ROOM_EVENTS) {
      next.on("broadcast", { event }, ({ payload }) => applyEvent(event, payload));
    }
    next.on("presence", { event: "sync" }, () => setPresent(next.presenceState()));
    joinTimer = window.setTimeout(startPolling, 10_000);
    next.subscribe((status) => {
      if (canceled || channel !== next) return;
      window.clearTimeout(joinTimer);
      if (status === "SUBSCRIBED") {
        attempt = 0;
        stopPolling();
        void next.track({ online: true });
        void refetchState();
        return;
      }
      startPolling();
      if (status === "CLOSED") {
        dropChannel();
        const delay = Math.min(30_000, 1000 * 2 ** attempt++);
        retryTimer = window.setTimeout(() => void join(), delay);
      }
    });
  };

  const onVisible = () => {
    if (document.visibilityState !== "visible" || canceled || channel) return;
    window.clearTimeout(retryTimer);
    void join();
  };
  document.addEventListener("visibilitychange", onVisible);
  void join();

  return () => {
    document.removeEventListener("visibilitychange", onVisible);
    stopAuthListener?.();
    stop();
  };
}, [roomId, userId, memberKey]);
```

`startPolling` and `stopPolling` must be safe to call twice. `memberKey` is a
seat or member key from the server, not an email or user id. Everyone in the
room can read it.

### Merging state and events

`refetchState()` runs while events are arriving, so compare versions:

- Drop a state response whose version is lower than the local version.
- Hold events that arrive before the first state, then apply those with a
  higher version.
- Ignore an event whose version is not higher than the local one.
- A gap triggers one state request at a time.

Without this, a state read at version 40 can land after the event for 41 and
show a drafted player as available again.

## Supabase limits

Plan: Pro, spend cap off, Small compute, from the owner's record of
2026-12-01. The tools do not show the plan, so it was not confirmed today.
The dashboard can also hold lower values than the plan allows; not checked.

| Limit | Free | Pro |
| --- | --- | --- |
| Concurrent connections | 200 | 10,000 |
| Messages per second | 100 | 2,500 |
| Channel joins per second | 100 | 2,500 |
| Channels per connection | 100 | 100 |
| Presence messages per second | 20 | 1,000 |
| Presence calls per client per 30 s | 5 | 5 |
| Presence keys per object | 10 | 10 |
| Broadcast payload | 256 KB | 3,000 KB |

- A broadcast counts as one message sent plus one per receiver. One pick in a
  room with 16 tabs is 17 messages, so 2,500 a second is roughly 150 such
  events a second across the whole site. That the rate is a rolling average
  over a minute is unsourced: neither the limits page nor the error code page
  says it.
- Pro includes 5 million messages a month, then $2.50 per million, and 500
  peak connections, then $10 per 1,000 (docs). With the spend cap off, overage
  is billed.
- 320 picks with 16 tabs is about 5,400 messages before chat and presence, so
  5 million is roughly 900 such drafts a month.
- Call `track` once per join. More than 5 calls in 30 s closes the channel.
- Each join and each token refresh costs one policy check in the database.

## Vercel limits

- `league-sync-worker` sets `maxDuration = 300`. No route or page under app/
  sets more than 300. The worker holds its lease for its pass budget plus 30 s.
- The league worker's pass budget defaults to 280 s, so its lease runs 310 s,
  past the 300 s kill. If a pass is killed, nothing else can take the lease
  until it expires.
- `after()` shares the route's duration limit (Vercel docs). The pick and tick
  routes must set `maxDuration` and stop chaining computer picks before it.
- vercel.json has 45 cron entries. The most frequent run every minute
  (`league-sync-worker`, `beacon-brief-worker`).
- Vercel docs: Hobby crons run once a day at most and fail to deploy
  otherwise. Pro allows one a minute. So the project is on Pro or Enterprise;
  Pro is the likely reading, not confirmed in the dashboard.
- Pro limits with Fluid compute: 300 s default, 800 s maximum (1,800 s in
  beta), 100 crons a project, one a minute with per-minute precision.
- For the mock draft worker: one cron a minute, `maxDuration = 300`, a pass
  budget near 240 s, the same self-wake, and a short lease that is renewed
  during the pass, so a killed worker does not leave empty rooms stopped for
  minutes. No limit change needed.
- Vercel now calls Cron Jobs a legacy feature that will move to Schedules.
  Nothing to do for this build.

## Proven

Policy rules, in rolled-back transactions on the live database, with the role,
claims and topic set by hand:

| Case | Result |
| --- | --- |
| authenticated reads, open room | allowed |
| authenticated reads, closed room, unknown room, other topic, empty topic | nothing returned |
| authenticated inserts broadcast, any topic | refused, 42501 |
| authenticated inserts presence, open room | allowed |
| authenticated inserts presence, any other topic | refused, 42501 |
| anon reads or inserts, any topic | nothing returned, refused |
| malformed uuid in the topic (helper only) | false, no error |
| suspended member, live room (helper only) | false |

Live delivery, with 16 separate service-role sockets on one private topic:

- All 16 joined in 0.87 to 1.0 s.
- 20 events sent in one transaction, then 2 single events, through
  `realtime.send`: each reached all 16 sockets exactly once and in order.
- The 16 sockets received a given event within 4 to 24 ms of each other.
- An event sent in a rolled-back transaction did not arrive.
- Delay from the database call to receipt: about 30 to 60 ms. This is an
  estimate. The raw figures were corrected by the 88 ms this machine's clock
  was behind a public time server.
- Same-clock check, sending through the REST endpoint: 129 to 221 ms from
  request to receipt, median 148 ms (80 receipts).
- An anon socket asking for the private topic was refused with
  "Unauthorized: You do not have permissions to read from this Channel topic".
  No policy existed at that moment.
- An anon socket on a public channel of the same name could connect but
  received none of the private events.

## Unproven

- A real member session joining over a websocket under the policy. It needs
  an auth user session, and creating users was not allowed. The 16 sockets
  used the service role, which bypasses RLS. MD-T039 should close this with
  the owner's own signed-in browser.
- The `closed_at` condition in the helper.
- The channel behavior behind the hook rules comes from the client source and
  docs, not from a live socket. MD-T039 or MD-T052 should test each with a
  real member: run the join effect again, let a token expire in a hidden tab,
  and sign out in another tab.
- The sample hook as a whole.
- Presence over a live socket, and token refresh during a draft.
- Whether an anon client on a public channel with the room's name can send
  something a private member receives. The docs do not settle client sends
  from a public channel. Not tested.
- Behavior at the plan limits. Section 16's load test covers that.

## Waiting for the owner

Nothing to drop. No policy, table, function or migration was left behind; a
check afterwards found none. 22 test rows remain in `realtime.messages` under
the topic `mock-draft-proof:44444444-4444-4444-8444-444444444444`. By the docs
they go when their daily partition is dropped, after 72 hours.
