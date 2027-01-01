# MD-T002 and MD-T003 review findings

Reviewed file: docs/mock-draft/research/realtime-and-limits.md (called "the
document"). Line numbers are from that file. Evidence is marked as tested
(rolled back on the live project), docs, or client source (node_modules,
2.105.4).

## High

### 1. A suspended member can join a room and read its live chat and picks

Lines 65 to 81. Tested: the helper checks only the room id and status, so any
signed-in account that has the room id is let in. Section 14 says a suspended
member is refused, but a suspension does not sign the account out
(lib/account-tracking/suspension.ts, header), so its token still works.

Failure case: a member is suspended for abusive chat. The routes refuse them,
but their open tab, or a new join with the saved room id, still receives
every chat line, and each token refresh is approved again.

Correction: replace the helper body with this. It was tested in a rolled-back
block: member in a live room true, suspended member false, closed room false.

```sql
select exists (
    select 1
    from public.mock_draft_rooms r
    where r.status in ('lobby', 'live', 'paused', 'complete')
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
```

Also state in the document: any other signed-in member who has the room id can
receive. That matches plan 12.1, which has no per-room member list. The room
id is therefore a secret: never put it in a URL, a share image, an analytics
event or a page served to a signed-out visitor.

### 2. When the join effect runs again, the sample leaves the room with no live feed and no polling

Lines 125 to 145. Client source: `channel(topic)` returns the existing channel
while the old one is still leaving. `subscribe()` then does nothing, because
the channel is not in the closed state, and never calls its callback. The old
leave then finishes and removes the channel.

Failure case: React strict mode, signing in again, or leaving and re-entering
the same room quickly. The room looks normal and receives nothing, and
`startPolling()` never runs. On the Clock avoids this by putting a counter in
the channel name. That is not possible here, because the policy matches the
exact name.

Correction: replace "cleanup: void supabase.removeChannel(channel)" with a rule
that the hook keeps the promise from `removeChannel` at module level per topic
and awaits it before calling `channel()` for that topic. Then check `canceled`
again. Start a join timer in the hook too: no status within 10 s means poll.

### 3. After a token expires the channel is closed for good, and the sample never rejoins

Lines 122 to 142. The document says a no-argument `setAuth()` keeps automatic
refresh working. That is only true until the first auth event.
- supabase-js itself calls `setAuth(token)` on SIGNED_IN and TOKEN_REFRESHED,
  which sets the manual flag. The heartbeat then stops fetching tokens.
- auth-js stops its refresh timer while the tab is hidden.
- Docs (Realtime protocol): expiry sends a `system` error followed by
  `phx_close`. The client source clears its rejoin timer on close, so there
  is no automatic rejoin. CHANNEL_ERROR and TIMED_OUT do retry.

Failure case: a member leaves the room tab in the background past the token's
expiry. The channel reports CLOSED. With the sample, that tab polls forever.

Correction: replace the last two sentences of the paragraph at line 120 with
the facts above, and add these rules for the hook:
- CLOSED while not canceled: poll, then build a new channel (await `setAuth()`,
  `channel()`, `subscribe()`) with backoff, and at once when the tab becomes
  visible.
- CHANNEL_ERROR or TIMED_OUT: poll and let the client retry.
- SUBSCRIBED can fire more than once. Each time: stop polling, `track`,
  refetch state. The sample never stops polling.

### 4. Signing out does not end the feed

Not covered. Client source: on SIGNED_OUT supabase-js calls `setAuth()`, which
falls back to the publishable key. Docs: the server silently ignores tokens
that start with `sb_`. The old member token stays in force on the open channel
until it expires.

Failure case: a member signs out on a shared computer with the room open in
another tab. That tab keeps showing live chat.

Correction: add "The hook listens for SIGNED_OUT and for a change of user id,
removes the channel, clears room state and shows the signed-out notice."

## Medium

### 5. "status <> 'closed'" fails open

Line 75. The plan's statuses are lobby, live, paused and complete. If the rooms
migration uses text and records closing another way, no room ever counts as
closed. Tested: a `complete` room is still open to any signed-in account.

Correction: use the allow-list in finding 1. Say that MD-T039 must test a room
closed by the real close action, and that if closing is stored in a column
such as `closed_at`, the helper must also require it to be null.

### 6. Point 5 is wrong about removing a member

Lines 31 to 35. The cache claim is right (docs: checked at join and on each new
token). The document says a removed member is cut off when their token
refreshes. The recommended policy never looks at the member, so a refresh
approves them again and they can rejoin at any time. The plan has no "remove a
person from the room" action, only opening a seat and muting.

Correction: replace with "Closing a room or suspending an account takes effect
at the next join or token refresh, so an open socket can keep receiving for up
to the token lifetime. Opening a seat or muting a member never stops them
receiving."

Also correct "Access is checked at join": the read check happens at join, the
write check at the first message sent, which here is the first `track`
(docs, Realtime reports).

### 7. The state refetch can undo newer picks

Line 139. `refetchState()` runs while events are arriving, and the document
gives no merge rule.

Failure case: the state response is read at version 40, the event for 41
arrives and is applied, then the response for 40 lands and overwrites it. The
player shows as available again until the next event or slow check.

Correction: add "Drop a state response whose version is lower than the local
version. Hold events that arrive before the first state, then apply those with
a higher version. Ignore an event whose version is not higher than the local
one. A gap triggers one state request at a time."

### 8. Presence identity can be forged, not only presence state

Lines 104 and 147. The browser also chooses `presence.key`. Being issued by the
server does not protect it: everyone in the room can read every key, so a
member can join under another member's key and appear as them.

Correction: at line 104 say "The presence key and the presence state are both
chosen by the browser." Add "Nothing on the server may use presence. Autopick,
nobody-present and auto-pause use `last_seen_at` from the heartbeat route."

### 9. Monthly quota and price are missing, and the message count is one short

Lines 167 to 169. Docs: a broadcast counts as one message sent plus one per
receiver, so a pick with 16 tabs is 17. Pro includes 5 million messages a
month, then $2.50 per million, and 500 peak connections, then $10 per 1,000.
With the spend cap off, overage is billed.

Correction: add those figures. Add "320 picks with 16 tabs is about 5,400
messages before chat and presence, so 5 million is roughly 900 such drafts a
month." Change "about 16" to 17. Mark "rolling average over a minute" as
unsourced: neither the limits page nor the error code page says it.

## Low

### 10. "realtime.send never raises" needs two additions

Line 18. Confirmed from the live function source: the insert is wrapped in
`EXCEPTION WHEN OTHERS THEN RAISE WARNING`. In Postgres, OTHERS does not catch
a canceled query or a failed assertion, so a statement timeout inside the send
still aborts the whole commit, which is the safe outcome.

A null topic is swallowed as well (tested: no error), so a null room id loses
the event silently.

Correction: say "never raises, except for a canceled query or a failed
assertion". Add "The commit function must check that the room id is not null
before sending."

### 11. The partition date is out of date

Lines 28 to 30. Partitions now exist through 2027-01-03. The rule itself is
right (docs). "No one is listening, so nothing is lost" is right for an empty
room, because the next visitor loads state.

Correction: replace the date with "about three days ahead of the last socket
connection, as seen on 2026-12-30".

### 12. A third extension value exists

Line 50. Docs describe a `persistence` extension for messages a client asks to
store. The recommended insert policy already refuses it, because it names
`presence` only.

Correction: add it to line 50, with "never widen the insert policy to cover it".

### 13. The warning about public access needs its reason

Line 36. The advice is right for this project. The docs recommend turning
public access off to enforce private channels, so a later reader may do that.

Correction: add "While it is on, anyone with the publishable key can open a
public channel with the room's name. It cannot reach private members: docs say
a private broadcast reaches only private channels. A test must assert that the
hook always sets `private: true`." The docs do not settle client sends from a
public channel, so keep line 229 as not proven.

### 14. Broadcast replay is not mentioned

Docs: private channels can replay stored database broadcasts (`since`, up to
100 messages, supabase-js 2.74 or later).

Correction: add one line saying it exists and is not used, because the state
request already closes gaps and has no 100-message ceiling.

### 15. The worker section leaves out two limits

Lines 173 to 187. Checked and correct: `maxDuration = 300` on the worker, none
higher under app/, 45 cron entries, the lease of pass budget plus 30 s, and
the Vercel plan limits.

Correction: add
- "`after()` shares the route's duration limit (Vercel docs). The pick and tick
  routes must set `maxDuration` and stop chaining computer picks before it."
- "The league worker's pass budget defaults to 280 s, so its lease runs 310 s,
  past the 300 s kill. If a pass is killed, nothing else can take the lease
  until it expires. For the mock draft use a budget near 240 s and a short
  lease that is renewed during the pass, so a killed worker does not leave
  empty rooms stopped for minutes."

### 16. The sample imports the Supabase client statically

Line 126. On the Clock loads it with a dynamic import to keep it out of first
load (PERF-T031), and plan section 16 sets a 250 kB target.

Correction: use `await import("@/lib/supabase/client")` in the sample, with a
`canceled` check after it.

## Still unproven, for MD-T039

- Everything in the document's "Not proven" list.
- Findings 2, 3 and 4 come from the client source and docs, not from a live
  socket. MD-T039 or the hook task should test each with a real member: re-run
  the effect, let a token expire in a hidden tab, and sign out in another tab.

## Tests run for this review

Two DO blocks that ended in a raised error, so everything rolled back. One of
them set `suspended_at` on a real account row inside the block. A check
afterwards found no leftover table, function, policy or suspension.
